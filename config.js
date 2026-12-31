// Worship Lyrics: settings.
// Any value here can also be overridden from the URL, which is handy for OBS/vMix:
//   index.html?mock=1
//   index.html?host=192.168.1.20&port=50001&fontSize=6vh&background=%23000000
window.LYRICS_CONFIG = {
  // ProPresenter connection (ProPresenter > Settings > Network > "Enable Network", note the port)
  host: '127.0.0.1',
  port: 57807,
  // 'auto'   = try ProPresenter directly, then fall back to the bundled proxy (serve.mjs)
  // 'direct' = browser talks straight to ProPresenter
  // 'proxy'  = go through serve.mjs (avoids any CORS problems)
  connection: 'auto',
  useStream: true,      // use POST /v1/status/updates streaming (polling always runs alongside as a safety net)
  pollMs: 100,          // slide_index polling interval

  // Mock mode (no ProPresenter needed)
  mock: false,
  mockIntervalMs: 3000, // auto-advance speed in mock mode (0 = manual only, use arrow keys)

  // Typography
  fontFamily: '"Inter", "Helvetica Neue", Helvetica, Arial, sans-serif',
  fontWeight: 800,
  fontSize: '5.5vh',
  lineHeight: 1.18,
  letterSpacing: '-0.015em',
  textAlign: 'left',          // left | center | right
  textTransform: 'none',      // none | uppercase
  maxWidth: '84vw',
  paddingX: '8vw',
  slideGap: '0.85em',         // space between slides in the column
  anchor: 0.5,                // where the active slide sits vertically (0 = top, 0.5 = middle, 1 = bottom)

  // Colors
  background: 'transparent',  // 'transparent' for OBS/vMix keying, or e.g. '#000000' for NDI/room screens
  activeColor: '#ffffff',
  aboveColor: '#ffffff',      // previous (already sung) slides
  belowColor: '#ffffff',      // upcoming slides
  textShadow: '0 2px 24px rgba(0,0,0,0.35)', // 'none' to disable

  // Previous slides (above the current one)        // Upcoming slides (below it)
  aboveCount: 2,          // how many stay visible     belowCount: see below
  aboveOpacity: 0.38,     // brightness of the nearest one (0..1)
  aboveFade: 0.32,        // each further slide is this much dimmer (0.32 = 32% dimmer)
  aboveMinOpacity: 0,     // never dimmer than this
  blurPx: 2,              // blur of the nearest one; grows for slides further away
  aboveScale: 0.96,       // size relative to the current slide
  belowCount: 3,
  belowOpacity: 0.5,
  belowFade: 0.12,
  belowMinOpacity: 0.32,
  belowBlurPx: 0.6,
  belowScale: 0.96,

  // Visual style: 'column' (scrolling list), or a style from effects/: 'space' (3D camera path), 'tunnel' (zoom tunnel), …
  // A style's own settings are named fx.style.<style>.<setting>; the two that ship with the app use the names below.
  style: 'column',
  spacePerspective: 110, // camera lens for the 3D styles: smaller = more dramatic depth (vh)
  // 3D space
  spaceDepth: 55,        // distance between lines, going into the screen (vh)
  spaceSpread: 24,       // how far lines swing left and right (vw)
  spaceRise: 24,          // how much lower each line sits than the one before (vh)
  spaceTurn: 14,         // how much lines turn to face different ways (degrees)
  spaceRoll: 2,          // how much lines tilt (degrees)

  // Zoom tunnel
  tunnelDepth: 160,      // distance between lines along the tunnel (vh)
  tunnelDrop: 22,        // each line sits this much lower, so the next one shows below the current (vh)
  tunnelTwist: 0,        // each line turns this much around the tunnel (degrees)

  // Per-song looks: a line "look: <preset name>" (or "look: tunnel") in any slide's notes in ProPresenter
  // switches to that preset from the settings page while the song is live. false = always use the main look.
  songLooks: true,

  // Rendering: 'auto' picks 'lite' inside ProPresenter's Web element (no blur/mask/scale, which it
  // can't draw smoothly) and 'full' in normal browsers. Force with 'full' or 'lite'.
  effects: 'auto',

  // Motion
  scrollMs: 520,                          // base duration of the column move
  easing: 'cubic-bezier(0.22, 0.8, 0.26, 1)',

  // Going from one slide's words to the next: 'scroll' (change along with the scroll), 'crossfade' (shift the
  // focus: brightness, sharpness and size all change in crossfadeMs, whatever the scroll speed) or 'build' (play the builds below here too)
  slideChange: 'scroll',
  crossfadeMs: 600,
  // More than two slides away (back to a chorus): 'scroll' past everything in between, or 'fade' out and in
  longJump: 'scroll',
  // The song's title: 'line' (scrolls away like any slide) or 'card' (stands alone, then fades out before the
  // song builds in). Title slides are the ones at the very start whose group or label matches titlePattern.
  titleChange: 'line',
  // On a title card the first line is the title and the lines under it are the credits. Sizes compare to the lyrics.
  titleSize: 1.2,
  creditSize: 0.5,
  creditOpacity: 0.75,
  titlePattern: '^(title|judul|intro)$',

  // A small note above the first slide of each verse, chorus and bridge, from its group name in ProPresenter:
  // 'off', 'id' (Bait 2, Refrein) or 'group' (the group name as it is). Size compares to the lyrics.
  sectionNotes: 'off',
  noteSize: 0.4,
  noteOpacity: 0.7,

  // Text build-in / build-out: how the words arrive when lyrics appear (start of a song, after a blank slide
  // or a clear), and leave when they end. With slideChange: 'build' they also play on every slide; the build-out
  // then plays while the next slide builds in (ProPresenter only tells us once the slide has changed).
  // Effects are files in effects/ (see effects/README.md); an effect's own settings are named fx.<in|out>.<effect>.<setting>.
  buildIn: 'none',       // none, or an effect: fade | rise | reveal | swell | …
  buildOut: 'none',      // none, or an effect: fade | blur | …
  buildInMs: 400,        // how long each piece takes
  buildOutMs: 400,
  buildBy: 'word',       // word | line: the pieces that move one after another (reveal always goes by line)
  buildStagger: 35,      // delay between one piece and the next (ms)

  // Blank slides (no words): 'hide' skips them; 'space' leaves an empty gap in the scroll, so when a
  // blank slide is live the sung lines move up and nothing sits on the current-slide spot
  blankSlides: 'hide',
  blankHeight: '2em',    // height of that gap ('space' only), relative to the text size

  // Which ProPresenter slides to hide
  hideEmptySlides: true,
  hideDisabledSlides: true,
  hideGroupPattern: '^(title|blank)$',   // regex (case-insensitive) on the group name
  hideLabelPattern: '^(title|blank)$',   // regex (case-insensitive) on the slide label
  skipFirstSlide: false,                 // set true if your songs start with an unlabeled title slide

  // When the operator lands on a hidden slide (blank/title):
  //   'dim'  = keep position, dim everything   'hold' = keep last slide highlighted
  onHiddenSlide: 'dim',
  // When ProPresenter is cleared (no active slide): 'fade' the whole column out, or 'hold'
  onClear: 'fade',

  telemetry: false,      // true = report frame timing to serve.mjs (diagnostics)
  showStatus: false,     // small connection badge (also enabled with ?debug=1). Keep off for broadcast.
};
