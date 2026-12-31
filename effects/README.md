# Effects and styles

Each `.js` file in this folder adds one or more build-ins, build-outs or styles (how the lines are laid out in 3D). There is no list to update.

- **Install:** put the file here, then reload the lyrics page (menu bar → **Reload Lyrics Page**) and the settings page. A build appears under **Text build-in / build-out** and a style under **Style**, with its own settings.
- **Remove:** delete the file and reload. Looks that used it show the lyrics without that effect, or in the scrolling column if it was a style. Its saved settings are kept, so putting the file back restores them.
- **In the installed app:** use `~/Library/Application Support/Worship Lyrics/effects/`. No rebuild is needed, and app updates leave it alone. A file with the same name as a built-in one replaces it.

An effect is code that runs inside the lyrics page. Only install files you trust, and try them in mock mode (`?mock=1`) before a service.

## Writing a build-in or build-out

```js
LyricsEffects.register({
  id: 'tilt',                 // lowercase letters, digits, dashes. Saved in looks, so don't rename it later
  kind: 'in',                 // 'in' (words arrive) or 'out' (words leave)
  name: 'Tilt',               // shown on the settings page
  params: {                   // optional: each becomes a control, and is passed to motion()
    angle: { label: 'Angle', type: 'range', min: 0, max: 45, step: 1, default: 8, suffix: '°', tip: 'How far it leans.' },
  },
  motion: ({ params }) => ({
    start: { transform: `rotate(${params.angle}deg)` },
    middle: [{ at: 0.4, progress: 0.6, transform: `rotate(${params.angle / 2}deg)` }],
  }),
});
```

An effect that only makes sense on whole lines can add `by: 'line'`. Both builds then go line by line.

`motion(info)` runs once for each word (or line) and describes how it moves. Everything it returns is optional:

| Part | Meaning |
|---|---|
| `start` | Where the piece begins. Build-in only, and only when it wasn't on screen yet |
| `middle` | Steps on the way. `at` is the time (between 0 and 1). `progress` is how far the brightness has got (0 to 1) |
| `end` | Where the piece finishes. Build-out only, and only when it leaves the screen completely |

`start`, `middle` and `end` can set `transform`, `filter` and `clipPath` (a mask; use `inset(…)`, as `reveal.js` does). Use `em` for distances, so they follow the text size.

`info` holds `params`, `index` and `count` (which piece this is, out of how many), `appears` (it starts invisible) and `vanishes` (it ends invisible).

A `select` setting takes `options: [['value', 'Label'], …]` and a `default` that is one of the values.

The page takes care of the rest: brightness, time and delay, clicks in the middle of an animation, song changes, clearing, and putting the text back exactly in place. Text that already shows dimly always starts from where it is, so it can't jump.

If an effect fails while running, that build becomes a plain fade. If its file has a mistake in it, it isn't installed and the others still load. The page's console says why. An effect that loops forever will still freeze the page.

`blur()` is the heaviest thing to draw; keep it small. In a URL, an effect's setting is `fx.<in|out>.<id>.<setting>`, for example `?buildIn=tilt&fx.in.tilt.angle=20`.

## Writing a style

A style says where each line sits. The page does the rest: the camera flight, brightness, blur, size, fading lines before they pass the camera, and jumps.

```js
LyricsEffects.register({
  id: 'zigzag', kind: 'style', name: 'Zigzag',
  tip: 'lines sit left and right in turn.',        // optional, added to the help on the settings page
  params: {
    width: { label: 'Width', type: 'range', min: 0, max: 50, step: 1, default: 20, suffix: 'vw' },
  },
  place: (i, { params, vw, vh }) => ({
    x: vw(params.width) * (i % 2 ? 1 : -1),
    y: vh(20) * i,
    z: -vh(50) * i,
    turn: i % 2 ? -20 : 20,
  }),
});
```

`place(i, info)` returns the middle of line `i` (0 is the first). Leave out what you don't need:

| Part | Meaning |
|---|---|
| `x`, `y`, `z` | Position in px: right, down and toward the viewer (deeper lines have a smaller `z`) |
| `turn`, `tilt`, `roll` | Rotation in degrees: left or right, up or down, and like a wheel |

The camera always ends up straight in front of the live line, so that line is centered and upright however it is placed. `info` holds `params`, `count` (how many lines) and `vw()` / `vh()`, which turn a percentage of the screen into px.

The page moves lines further apart where a tall slide would otherwise run into the next one. Lines less than one row apart are left alone, so a style can still stack them on purpose.

`place` runs often and must give the same answer for the same line, so don't use random numbers or the time.

Lines that come toward the camera fade out on the way. Add `fadeWithin: ({ params, vh }) => px` to make them disappear sooner.

If a style fails, or its file is gone, the lyrics show in the scrolling column. In a URL its settings are `fx.style.<id>.<setting>`. The two built-in styles use `key` to keep their older setting names from `config.js`; new styles don't need it. In slide notes, `look: zigzag` works like the built-in styles.
