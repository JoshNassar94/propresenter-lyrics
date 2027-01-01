#!/usr/bin/env node
// Tiny zero-dependency server: serves this folder and proxies ProPresenter's API,
// so the page never runs into browser CORS limits.
//
//   node serve.mjs              -> http://localhost:8080
//   node serve.mjs --port 9000
//
// Proxy route: /pp/<host>:<port>/v1/...  ->  http://<host>:<port>/v1/...
// (The page builds this from host/port in config.js, so there is only one place to set them.)
//
// Look settings (edited at /settings.html) are saved to settings.json next to this file:
//   GET  /settings.js          -> window.LYRICS_SAVED = {...}, window.LYRICS_PRESETS = {...}   (loaded by index.html at startup)
//   GET  /api/settings         -> { look, presets }
//   PUT  /api/settings         -> save { look, presets }, push the new look to every open lyrics page
//   GET  /effects/index.js     -> loads every effect and style: effects/*.js, plus effects/ in the data folder
//   GET  /api/settings/events  -> server-sent events: a 'look' and a 'presets' event per save

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const argPort = process.argv.indexOf('--port');
const PORT = Number(argPort > -1 ? process.argv[argPort + 1] : process.env.PORT || 8080);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
};

/* ---------------------------------------------------------------- saved look settings */

// LYRICS_DATA_DIR moves it elsewhere (the NDI sender app keeps it in ~/Library/Application Support).
const DATA_DIR = process.env.LYRICS_DATA_DIR || ROOT;
fs.mkdirSync(DATA_DIR, { recursive: true });
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

// Only these config keys can be changed from the settings page. The limits only stop nonsense
// (wrong types, negative sizes); the settings page decides what is sensible.
const COLOR = /^(transparent|#[0-9a-f]{3,8}|rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+\s*)?\))$/i;
const LENGTH = /^-?\d*\.?\d+(px|em|rem|vh|vw|%)?$/;
const num = (lo, hi) => (v) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const str = (re) => (v) => typeof v === 'string' && re.test(v.trim());
const ALLOWED = {
  fontFamily: str(/^[\w\s"',.\-]{1,200}$/),
  fontWeight: num(1, 1000),
  fontSize: str(LENGTH), lineHeight: num(0, 20), letterSpacing: str(LENGTH),
  textAlign: str(/^(left|center|right)$/), textTransform: str(/^(none|uppercase|lowercase|capitalize)$/),
  maxWidth: str(LENGTH), paddingX: str(LENGTH), slideGap: str(LENGTH), anchor: num(-1, 2),
  background: str(COLOR), activeColor: str(COLOR), inactiveColor: str(COLOR), aboveColor: str(COLOR), belowColor: str(COLOR),
  textShadow: str(/^(none|[\w\s().,#%\-]{1,200})$/),
  aboveCount: num(0, 1000), belowCount: num(0, 1000), aboveOpacity: num(0, 1), belowOpacity: num(0, 1),
  aboveFade: num(0, 1), belowFade: num(0, 1), aboveMinOpacity: num(0, 1), belowMinOpacity: num(0, 1),
  blurPx: num(0, 500), belowBlurPx: num(0, 500), aboveScale: num(0, 10), belowScale: num(0, 10),
  scrollMs: num(0, 60000),
  buildIn: str(/^[a-z][a-z0-9-]{0,39}$/), buildOut: str(/^[a-z][a-z0-9-]{0,39}$/), buildBy: str(/^(word|line)$/),
  slideChange: str(/^(scroll|crossfade|build)$/), crossfadeMs: num(0, 10000),
  longJump: str(/^(scroll|fade)$/), titleChange: str(/^(line|card)$/),
  sectionNotes: str(/^(off|id|group)$/), noteSize: num(0.1, 5), noteOpacity: num(0, 1),
  titleSize: num(0.1, 5), creditSize: num(0.1, 5), creditOpacity: num(0, 1),
  buildInMs: num(0, 10000), buildOutMs: num(0, 10000), buildStagger: num(0, 5000),
  blankSlides: str(/^(hide|space)$/), blankHeight: str(LENGTH),
  style: str(/^[a-z][a-z0-9-]{0,39}$/),
  tunnelDepth: num(0, 5000), tunnelDrop: num(-500, 500), tunnelTwist: num(-180, 180),
  spaceDepth: num(0, 1000), spaceSpread: num(-500, 500), spaceRise: num(-500, 500), spaceTurn: num(-180, 180),
  spaceRoll: num(-180, 180), spacePerspective: num(1, 5000),
};

// Settings that belong to an effect or style. The effect's own file knows their meaning; here only the shape is checked.
const EFFECT_KEY = /^fx\.(in|out|style)\.[a-z][a-z0-9-]{0,39}\.[a-zA-Z]\w{0,39}$/;
const effectValue = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && /^[\w .,#%\-]{0,60}$/.test(v));

function cleanLook(look) {
  const out = {};
  if (!look || typeof look !== 'object') return out;
  // older settings files: one shared size, and a previous-slide fade on a different scale
  look = Object.assign({}, look);
  if (typeof look.inactiveScale === 'number') { look.aboveScale ??= look.inactiveScale; look.belowScale ??= look.inactiveScale; }
  if (typeof look.fadeStrength === 'number' && look.aboveFade === undefined) look.aboveFade = +(look.fadeStrength * 0.45).toFixed(3);
  for (const [k, v] of Object.entries(look)) if (ALLOWED[k] ? ALLOWED[k](v) : EFFECT_KEY.test(k) && effectValue(v)) out[k] = typeof v === 'string' ? v.trim() : v;
  return out;
}

function readSettings() {
  try {
    const s = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    const presets = {};
    for (const [name, look] of Object.entries(s.presets || {})) presets[String(name).slice(0, 60)] = cleanLook(look);
    return { look: cleanLook(s.look), presets };
  } catch { return { look: {}, presets: {} }; }
}

function writeSettings(s) {
  const tmp = SETTINGS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, SETTINGS_FILE);   // atomic: a crash never leaves half a file
}

const listeners = new Set();
function broadcast(saved) {
  // presets first: a page showing a song with a look tag needs them before it re-applies the look
  const msg = `event: presets\ndata: ${JSON.stringify(saved.presets)}\n\nevent: look\ndata: ${JSON.stringify(saved.look)}\n\n`;
  for (const res of listeners) res.write(msg);
}

function settingsRoute(req, res, url) {
  const json = (code, body) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  if (url.pathname === '/settings.js') {
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
    const { look, presets } = readSettings();
    const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
    return res.end(`window.LYRICS_SAVED = ${js(look)};\nwindow.LYRICS_PRESETS = ${js(presets)};\n`), true;
  }
  if (url.pathname === '/api/settings/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write(': connected\n\n');
    listeners.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    res.on('close', () => { clearInterval(ping); listeners.delete(res); });
    return true;
  }
  if (url.pathname !== '/api/settings') return false;
  if (req.method === 'GET') return json(200, readSettings()), true;
  if (req.method === 'PUT') {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 200000) req.destroy(); });
    req.on('end', () => {
      let body;
      try { body = JSON.parse(b); } catch { return json(400, { error: 'bad JSON' }); }
      const presets = {};
      for (const [name, look] of Object.entries(body.presets || {}).slice(0, 50)) presets[String(name).slice(0, 60)] = cleanLook(look);
      const saved = { look: cleanLook(body.look), presets };
      try { writeSettings(saved); } catch (e) { return json(500, { error: e.message }); }
      broadcast(saved);
      json(200, saved);
    });
    return true;
  }
  res.writeHead(405); res.end(); return true;
}

/* ---------------------------------------------------------------- effects and styles */

// Built-in effects sit next to this file. Extra ones go in effects/ in the data folder, so they survive
// app updates; a file there with the same name as a built-in one replaces it.
const EFFECT_DIRS = [...new Set([path.join(DATA_DIR, 'effects'), path.join(ROOT, 'effects')])];
const EFFECT_FILE = /^[\w-]{1,60}\.js$/;
if (DATA_DIR !== ROOT) fs.mkdirSync(EFFECT_DIRS[0], { recursive: true });

function effectFiles() {
  const names = new Set();
  for (const dir of [...EFFECT_DIRS].reverse()) {      // built-in first, so extra effects can replace them
    try { for (const f of fs.readdirSync(dir).sort()) if (EFFECT_FILE.test(f) && f !== 'index.js') names.add(f); } catch {}
  }
  return [...names];
}

function effectsRoute(req, res, url) {
  const m = url.pathname.match(/^\/effects\/([^/]+\.js)$/);
  if (!m) return false;
  const send = (code, body) => { res.writeHead(code, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); res.end(body); return true; };
  // one script tag per file, so a file with a mistake in it can't stop the others from loading
  if (m[1] === 'index.js') return send(200, effectFiles().map((f) => `document.write('<script src="/effects/${f}"><\\/script>');`).join('\n') + '\n');
  if (!EFFECT_FILE.test(m[1])) return send(404, '');
  for (const dir of EFFECT_DIRS) try { return send(200, fs.readFileSync(path.join(dir, m[1]))); } catch {}
  return send(404, '');
}

function proxy(req, res, host, port, rest) {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks);
    const headers = { accept: '*/*' };
    if (body.length) { headers['content-type'] = req.headers['content-type'] || 'application/json'; headers['content-length'] = body.length; }
    const up = http.request({ host, port, path: rest, method: req.method, headers }, (ur) => {
      res.writeHead(ur.statusCode || 502, {
        'content-type': ur.headers['content-type'] || 'application/json',
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
        'x-accel-buffering': 'no',
      });
      res.flushHeaders();
      ur.on('data', (d) => res.write(d));     // pass streaming chunks straight through
      ur.on('end', () => res.end());
      ur.on('aborted', () => res.destroy());  // ProPresenter quit mid-stream: drop the browser side too
      ur.on('error', () => res.destroy());
      ur.on('close', () => { if (!res.writableEnded) res.destroy(); });
    });
    up.setTimeout(0);
    up.on('error', (e) => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' });
      res.end('ProPresenter unreachable: ' + e.message);
    });
    res.on('close', () => up.destroy());
    up.end(body);
  });
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const m = url.pathname.match(/^\/pp\/([A-Za-z0-9.\-]+):(\d{1,5})(\/(?:v1\/.*|version))$/);
  if (m) return proxy(req, res, m[1], Number(m[2]), m[3] + url.search);
  if (url.pathname.startsWith('/pp/')) { res.writeHead(400); return res.end('bad proxy path'); }
  if (settingsRoute(req, res, url)) return;
  if (effectsRoute(req, res, url)) return;
  if (url.pathname === '/telemetry' && req.method === 'POST') {   // frame-timing reports from ?telemetry=1
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { console.log('[telemetry]', b.slice(0, 2000)); res.writeHead(204); res.end(); });
    return;
  }

  let file = decodeURIComponent(url.pathname);
  if (file.endsWith('/')) file += 'index.html';
  const full = path.join(ROOT, path.normalize(file));
  if (!full.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`Worship Lyrics: http://localhost:${PORT}/`);
  console.log(`  mock mode:  http://localhost:${PORT}/?mock=1`);
  console.log(`  settings:   http://localhost:${PORT}/settings.html`);
});
