// Effects: the registry for text build-ins, build-outs and styles (how the lines are laid out in 3D).
// Each one lives in its own file in effects/ and calls
// LyricsEffects.register({...}). See effects/README.md for how to write one.
//
// The page (index.html) owns the hard parts: when an effect plays, brightness, clicks that land
// mid-animation, the camera, song changes and clean-up. A build only describes how a piece of text
// moves; a style only says where each line sits.
// Loaded by index.html and settings.html, after config.js and before the effects themselves.
window.LyricsEffects = (() => {
  'use strict';
  const NAME = /^[a-z][a-z0-9-]{0,39}$/, PARAM = /^[a-zA-Z]\w{0,39}$/;
  const effects = { in: new Map(), out: new Map(), style: new Map() };
  const broken = new Set();
  const OPEN_MASK = 'inset(-0.5em)';
  const paramKey = (kind, id, name) => `fx.${kind}.${id}.${name}`;
  // the look setting a param is stored in: its own fx.… name, or an existing config.js setting (`key`)
  const keyOf = (def, name) => def.params[name].key || paramKey(def.kind, def.id, name);

  /** Add an effect. A bad one is refused with a console message; the others keep working. */
  function register(def) {
    try {
      if (!def || !effects[def.kind]) throw new Error('kind must be "in", "out" or "style"');
      if (!NAME.test(def.id || '') || def.id === 'none' || def.id === 'column') throw new Error('id must be lowercase letters, digits and dashes (not "none" or "column")');
      const main = def.kind === 'style' ? 'place' : 'motion';
      if (typeof def[main] !== 'function') throw new Error(`${main} must be a function`);
      const params = Object.entries(def.params || {});
      for (const [name, p] of params) {
        if (!PARAM.test(name)) throw new Error(`bad setting name "${name}"`);
        if (p.key && !(p.key in window.LYRICS_CONFIG)) throw new Error(`setting "${name}": there is no "${p.key}" in config.js`);
        if (p.key) p.default = window.LYRICS_CONFIG[p.key];
        const ok = p.type === 'select' ? Array.isArray(p.options) && p.options.some(([v]) => v === p.default)
          : p.type === 'range' && [p.min, p.max, p.default].every(Number.isFinite);
        if (!ok) throw new Error(`setting "${name}" needs type range (min, max, default) or select (options, default)`);
      }
      // an effect's settings are ordinary look settings, so presets, per-song looks and the URL work on them
      for (const [name, p] of params) window.LYRICS_CONFIG[keyOf(def, name)] = p.default;
      effects[def.kind].set(def.id, def);        // the same id again replaces the earlier one
      return true;
    } catch (e) {
      console.warn(`[lyrics] effect "${def && def.id}" not installed: ${e.message}`);
      return false;
    }
  }

  /** The installed effect chosen for `kind`, or null (none chosen, or its file was removed). */
  const get = (kind, id) => effects[kind].get(id) || null;
  const list = (kind) => [...effects[kind].values()];

  function paramsFor(def, config) {
    const out = {};
    for (const [name, p] of Object.entries(def.params || {})) {
      const v = config[keyOf(def, name)];
      const ok = p.type === 'select' ? p.options.some(([o]) => o === v) : Number.isFinite(v);
      out[name] = ok ? v : p.default;
    }
    return out;
  }

  /**
   * Keyframes for one piece. `from` = { opacity, transform, filter } on screen now, `to` = target brightness.
   * The first and last frames are set here, never by the effect, so no effect can make text jump
   * or leave it bent, blurred, masked or invisible. No effect (null), or one that throws, is a plain fade.
   */
  function frames(def, from, to, info, config) {
    const list = def ? motionFrames(def, from, to, info, config) : [from, { opacity: to, transform: 'none', filter: 'none' }];
    // a mask can only animate to another mask, so the ends get one that is wider than the text and its shadow
    if (list.some((f) => f.clipPath)) for (const i of [0, list.length - 1]) list[i] = Object.assign({ clipPath: OPEN_MASK }, list[i]);
    return list;
  }
  function motionFrames(def, from, to, info, config) {
    const first = Object.assign({}, from), last = { opacity: to, transform: 'none', filter: 'none' };
    const appears = def.kind === 'in' && from.opacity < 0.05, vanishes = def.kind === 'out' && to < 0.02;
    const id = def.kind + ':' + def.id;
    if (broken.has(id)) return [first, last];
    try {
      const m = def.motion(Object.assign({ appears, vanishes, params: paramsFor(def, config) }, info)) || {};
      const look = (f) => Object.fromEntries(['transform', 'filter', 'clipPath'].filter((k) => typeof f[k] === 'string').map((k) => [k, f[k]]));
      if (appears && m.start) Object.assign(first, look(m.start));
      if (vanishes && m.end) Object.assign(last, look(m.end));
      const middle = (m.middle || []).map((f) => {
        if (!(f.at > 0 && f.at < 1)) throw new Error('middle frames need "at" between 0 and 1');
        const frame = Object.assign({ offset: f.at }, look(f));
        if (Number.isFinite(f.progress)) frame.opacity = from.opacity + (to - from.opacity) * Math.max(0, Math.min(1, f.progress));
        return frame;
      }).sort((a, b) => a.offset - b.offset);
      return [first, ...middle, last];
    } catch (e) {
      broken.add(id);
      console.warn(`[lyrics] effect "${def.id}" (${def.kind}) failed, using a plain fade:`, e);
      return [first, last];
    }
  }

  /**
   * Where every line sits in a style, and the camera view of each: [{ line, cam, z }], plus `fadeWithin`
   * (px: how close to the camera a passed line has faded out). The camera is worked out here as the exact
   * reverse of the line's position, so the live line always lands on its spot facing the viewer, whatever
   * the style does. Returns null if the style fails; the page then uses the scrolling column.
   */
  function places(def, count, info, config, sizes) {
    if (broken.has('style:' + def.id)) return null;
    try {
      const ctx = Object.assign({ count, params: paramsFor(def, config) }, info);
      const spots = Array.from({ length: count }, (_, i) => {
        const p = Object.assign({ x: 0, y: 0, z: 0, turn: 0, tilt: 0, roll: 0 }, def.place(i, ctx));
        for (const k of ['x', 'y', 'z', 'turn', 'tilt', 'roll']) if (!Number.isFinite(p[k])) throw new Error(`${k} of line ${i} is not a number`);
        return p;
      });
      if (sizes) makeRoom(spots, sizes, info.perspective);
      const lines = spots.map((p) => {
        return {
          line: `translate3d(${p.x}px, ${p.y}px, ${p.z}px) rotateY(${p.turn}deg) rotateX(${p.tilt}deg) rotateZ(${p.roll}deg)`,
          cam: `rotateZ(${-p.roll}deg) rotateX(${-p.tilt}deg) rotateY(${-p.turn}deg) translate3d(${-p.x}px, ${-p.y}px, ${-p.z}px)`,
          z: p.z,
        };
      });
      const near = def.fadeWithin ? def.fadeWithin(ctx) : Infinity;
      return { lines, fadeWithin: near > 0 ? near : Infinity };
    } catch (e) {
      broken.add('style:' + def.id);
      console.warn(`[lyrics] style "${def.id}" failed, using the scrolling column:`, e);
      return null;
    }
  }
  /**
   * Styles space the lines evenly, which suits slides of two or three rows. Where a taller slide would run
   * into its neighbour, move everything after it further along. Lines that a style puts less than one row
   * apart overlap on purpose (depth keeps them apart), so those stay where they are.
   * `sizes`: per line { h, note, row } in px, or null for a line that is never shown next to another.
   */
  function makeRoom(spots, sizes, perspective) {
    let push = 0, prevY = spots.length ? spots[0].y : 0;
    for (let i = 1; i < spots.length; i++) {
      const a = sizes[i - 1], b = sizes[i], dy = spots[i].y - prevY;
      prevY = spots[i].y;
      if (a && b && Math.abs(dy) >= b.row) {
        const note = (dy > 0 ? b : a).note;        // a section note sits above its slide
        // a deeper line is drawn closer to the live one; only tall slides are corrected for that, so the
        // usual look of a style stays as it was designed
        const deeper = perspective > 0 && Math.max(a.h, b.h) > 3.2 * b.row ? Math.max(0, spots[i - 1].z - spots[i].z) / perspective : 0;
        const need = (a.h * (1 + deeper) + b.h) / 2 + Math.max(note + b.row * 0.1, b.row * 0.4);
        push += Math.sign(dy) * Math.max(0, need - Math.abs(dy));
      }
      spots[i].y += push;
    }
  }
  /** The style to draw with, or null for the scrolling column (chosen, not installed, or failed). */
  const style = (id) => (broken.has('style:' + id) ? null : get('style', id));

  return { register, get, list, frames, places, style, paramKey, keyOf };
})();
