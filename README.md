# Worship Lyrics: a scrolling lyrics view driven by ProPresenter 7

This page shows the whole song in one column. The live slide is centered, bright and sharp. Lines above fade away, and lines below stay dimmed but readable. When the operator changes slides in ProPresenter, the column eases to the new slide. That works forward, backward, or back to a repeated chorus.

## Files

| File | What it is |
|---|---|
| `index.html` | The whole app (one page, no build step) |
| `config.js` | Settings: ProPresenter host and port, font, size, colors, fade, motion, which slides to hide |
| `settings.html` | The look editor, with a live preview (served by `serve.mjs`) |
| `settings.json` | The look saved from `settings.html`. It's created on the first save and holds only the values that differ from `config.js` |
| `mock-data.js` | Two sample songs (original test lyrics) for mock mode |
| `serve.mjs` | Optional zero-dependency Node server. It serves the page and proxies ProPresenter's API, which avoids browser CORS blocks |
| `tools/fake-propresenter.mjs` | A fake ProPresenter API for testing the real network path without ProPresenter |
| `ndi-sender/` | Worship Lyrics.app: a menu-bar app that sends the page to ProPresenter as NDI, without OBS. It's self-contained, so it can be copied to another Mac (see [NDI sender app](#ndi-sender-app-no-obs)) |

## Quick start

1. In ProPresenter: **Settings → Network → Enable Network**. Note the port.
2. Put that host and port in `config.js`, or pass them in the URL (`?host=192.168.1.20&port=50001`).
3. Run the server (Node 18+):
   ```bash
   node serve.mjs
   ```
4. Open `http://localhost:8080/`. Add `?debug=1` to see a connection badge while you set it up.

Mock mode needs no ProPresenter: open `http://localhost:8080/?mock=1`. It plays through two songs, including a title slide, a backward jump to the first chorus, a disabled slide and a blank. Keys: `←/→` step, `0–9` jump to a slide, `c` chorus, `b` blank, `x` clear, `n` next song, `space` pause or resume.

## Styles

Pick one in the settings page under **Style**, or with `?style=` in the URL. All styles follow ProPresenter live, including jumps back to a chorus and skipped slides.

| Style | What it looks like |
|---|---|
| `column` | The whole song in one scrolling column (the original look) |
| `space` | Lines float along a path in 3D depth. The camera glides and turns to each new slide, previous lines sweep past the camera, and upcoming ones wait in the distance. Uses the browser's own 3D, so there are no extra libraries |
| `tunnel` | Zoom tunnel: each line starts small in the distance and the camera flies forward to it. The line you just sang flies past the camera |

Each 3D style has its own settings (3D space: depth, swing, drop, turn and tilt; tunnel: distance, drop and twist), and both share the camera lens. The previous and upcoming slide settings apply to every style.

## Per-song looks (from slide notes)

Each song can have its own look. In ProPresenter, add this line to the notes of any slide in the song. The title slide is a good place:

```
look: Tunnel Night
```

When that song goes live, the screens switch to the settings-page preset called **Tunnel Night**. They switch during the crossfade between songs, so nobody sees the change. Songs without a tag use the main look.

- **Preset names:** save a preset on the settings page with **Save as…**, then use its name in the notes. Capital letters don't matter.
- **Style only:** `look: tunnel`, `look: space` or `look: column` keeps the main look and only changes the style. That works with no preset at all. (If a preset has the same name, the preset wins.)
- **Other notes:** the tag can share the notes with anything else. Only the `look:` line is read, and the audience never sees notes.
- **A wrong name** (no preset or style by that name) falls back to the main look and logs a warning in the page's console.
- **URL settings still win.** An output opened with `?style=column` stays in the column style, even for a tagged song.
- **Editing the look while a tagged song is live:** the screens keep showing that song's preset. Changes to the main look appear on the next song without a tag. To change a song's look, load its preset, edit it and save it again under the same name.
- **Turning it off:** set `songLooks: false` in `config.js`, or add `?songLooks=0` to an output's URL.

The second song in mock mode, *Steady Ground*, is tagged `look: tunnel` as an example.

## Changing the look (settings page)

Open `http://localhost:8080/settings.html`. From another computer on the network, use this Mac's address in place of `localhost`. The page has controls for:

- font, weight, size, line height, letter spacing, case and alignment
- gap between slides, side margin, line width, and where the active line sits on screen
- current slide color and background (transparent or solid)
- drop shadow: softness, strength, offset and color
- previous and upcoming slides, each with the same set of settings: how many show, color, brightness, extra fade per slide, minimum brightness, blur and size. **Copy from upcoming** / **Copy from previous** makes one side match the other in a click
- blank slides: hide them (the screen dims while one is live), or leave an empty space of a set height in the scroll, so the sung lines move up and the current-slide spot is empty
- scroll speed

With **Live** on (the default), every change reaches the screens as you drag: the NDI sender app or OBS browser source, the NDI feed into ProPresenter, and any other open lyrics page. They restyle in place, without reloading or losing their place in the song. Turn **Live** off to experiment in the preview only, then click **Apply to output** (or **Revert**).

- **Undo/Redo:** use the buttons, ⌘Z and ⇧⌘Z (or Ctrl+Z and Ctrl+Y). Dragging a slider counts as one step.
- **Defaults:** each section has its own **Defaults** button, and **All defaults** resets everything. Both ask first, and both can be undone.
- **Presets:** **Save as…** stores the current values under a name, and **Load** brings them back.
- **Help:** hover over any setting, or its **?**, for what it does.
- **Any value:** sliders cover the usual range. To go further, type into the number box next to a slider; the slider stretches to match.

Which setting wins: `config.js` < saved look (or the song's [preset from its slide notes](#per-song-looks-from-slide-notes)) < URL parameters. A value set in an output's URL always beats the settings page, for that output only.

Fonts must be installed on the computer running OBS. In Chrome or Edge, **List fonts on this computer** adds every installed font to the menu. Anyone who can reach port 8080 can change the look, so keep the server on a trusted network.

## OBS, vMix and NDI

- **OBS:** add a Browser Source with URL `http://localhost:8080/`, sized to your canvas (for example 1920×1080). The default background is transparent, so the lyrics key over your video.
- **vMix:** add a Web Browser input with the same URL.
- **NDI / room screens:** run the [NDI sender app](#ndi-sender-app-no-obs), which needs no OBS. Or send an OBS scene out over NDI, or use vMix's NDI output. For a screen that needs a solid background, use for example `http://localhost:8080/?background=%23000000`.
- Every `config.js` setting can be set in the URL. That lets each output use its own look, for example a stream overlay at `?fontSize=4.5vh&textShadow=none` and a room screen at `?background=%23000&textAlign=center`.

## ProPresenter API used (checked against the official OpenAPI spec)

The spec is at https://openapi.propresenter.com/ (the raw file is `swagger.json`).

| Purpose | Endpoint | Response shape |
|---|---|---|
| Active presentation and all slide text | `GET /v1/presentation/active` | `{ presentation: { id:{uuid,name,index}, groups:[{ name, color, slides:[{ enabled, notes, text, label, color, size }] }], has_timeline, presentation_path, destination } }` |
| Active slide index | `GET /v1/presentation/slide_index` | `{ presentation_index: { index, presentation_id:{uuid,name,index} } \| null }` |
| A specific presentation | `GET /v1/presentation/{uuid}` | Same presentation object as above |
| Change notifications | `POST /v1/status/updates` with body `["presentation/active","presentation/slide_index"]` | A long-lived chunked response. Each update is `{ "url": "...", "data": <same shape as that GET> }` followed by CRLF CRLF (needs ProPresenter 7.9.1 or newer) |
| Reachability / version | `GET /version` | |

How the page uses them:
- It opens one `status/updates` stream for both topics and also does one GET of each on connect.
- When the index's `presentation_id.uuid` changes, it loads that presentation and rebuilds the column with a short crossfade.
- The slide index is flat across all groups' slides in order. Each index maps to a visible line, so any jump animates to the right place.
- It also polls `slide_index` every `pollMs` (200 ms, about 2 ms per request) alongside the stream. Whichever sees a change first wins, and repeated failures trigger a reconnect.
- Why both: on ProPresenter 22.1 (tested 2026-12-07) the `status/updates` and `?chunked=true` streams send the initial state but then drop or delay later slide changes. Polling makes slide following reliable. ProPresenter 22.1 also sends CORS headers, so `connection: 'auto'` connects directly and `serve.mjs` is only needed to serve the page.
- If streaming isn't available (older ProPresenter, or it fails twice), the page polls `slide_index` every `pollMs` instead.
- Each `GET` endpoint also takes `?chunked=true` and `?sse` for per-endpoint streaming. The page uses the aggregate `status/updates` endpoint, because browsers cap the number of open connections.

## Hidden slides

Hidden from the column:
- Empty slides
- Disabled slides
- Slides whose group or label matches `^(title|blank)$`
- The first slide, if `skipFirstSlide: true` (for songs whose title slide has no group or label)

When the operator lands on a hidden slide, the column holds at the nearest earlier line and dims everything (`onHiddenSlide: 'dim'`, or `'hold'` to keep the last line lit). When ProPresenter is cleared, the column fades out (`onClear`).

## Connection modes

`connection: 'auto'` (the default) first tries ProPresenter directly from the browser. If the browser blocks that (no CORS headers), it falls back to `serve.mjs`'s `/pp/<host>:<port>/…` proxy. Opening `index.html` as a file works for mock mode. For live mode, serve it with `serve.mjs` so the proxy is available.

## Testing without ProPresenter

```bash
node tools/fake-propresenter.mjs --port 1025 --step-ms 2000
```
```bash
node serve.mjs
```
Then open `http://localhost:8080/?host=127.0.0.1&port=1025&debug=1`.

## Showing it on ProPresenter's screens (NDI)

ProPresenter's Web element was too choppy for this page. With the original effects it measured 3 to 9 fps, and with the lighter mode about 9 to 18. A real browser renders the page instead, and ProPresenter brings it in as live video over NDI. There are two ways to send that NDI feed: the NDI sender app in this repo (no OBS needed), or OBS.

### NDI sender app (no OBS)

`ndi-sender/` is a small menu-bar app. It renders the lyrics page in a hidden Chromium window and sends it straight out as an NDI source with a transparent background.

1. **NDI runtime** (to build): the build copies `/usr/local/lib/libndi.dylib` into the app. NDI Tools or the DistroAV install below puts it there. To use another copy, set `NDI_LIB` to its path.
2. **Install** (once, Node 18+):
   ```bash
   cd ndi-sender && npm install
   ```
3. **Quit OBS** (or turn off its **DistroAV NDI Output** filter). Both send a source called `Lyrics`, and two sources with one name on one Mac clash. The app warns you if it finds one already running.
4. **Build the app:**
   ```bash
   cd ndi-sender && npm run build
   ```
   This makes `ndi-sender/dist/Worship Lyrics-darwin-arm64/Worship Lyrics.app`, and `Worship Lyrics-arm64.zip` next to it. Double-click the app to start it, or drag it to Applications first. It has no window and no Dock icon, only a menu bar item. To start it at login, add it in **System Settings → General → Login Items**.

   It sends `<MACHINE> (Lyrics)` at 1920×1080, 60 fps: the same name OBS used, so ProPresenter's **Input 3: Lyrics NDI** picks it up with no changes. If OBS is still sending `Lyrics`, the app waits and takes over the moment OBS stops. If nothing is running on port 8080, the app starts its own lyrics server.

   The app is self-contained. It carries its own copy of the page and server, the NDI runtime, and the look saved on the Mac it was built on. The built app keeps its look in `~/Library/Application Support/Worship Lyrics/settings.json`, not in the repo. (When a `node serve.mjs` from the repo is already running on port 8080, the app uses that server and the repo's `settings.json` instead.) Rebuild after changing the page or `config.js`.

   While working on the code, `npm start` in `ndi-sender/` runs it without building.

An **NDI ○** item appears in the menu bar. It turns into **NDI ● 1** while ProPresenter is receiving, and its menu shows the frame rate, opens the settings page, reloads the lyrics page, and quits. Changes from the settings page reach the NDI feed live, as they did with OBS.

Options go after `npm start --`, for example `npm start -- --url "http://localhost:8080/?style=space" --fps 30`. For the built app, use `open "Worship Lyrics.app" --args --fps 30`:

| Option | Default | What it does |
|---|---|---|
| `--url` | `http://localhost:8080/` | The page to send. Add URL settings here, such as `?style=tunnel` |
| `--name` | `Lyrics` | NDI source name. Use different names to run more than one sender |
| `--width`, `--height` | `1920`, `1080` | Output size in pixels |
| `--fps` | `60` | Frame rate |
| `--capture` | `texture` | `texture` takes frames straight from the GPU. `bitmap` is a slower fallback |
| `--verbose` | off | Logs the frame rate every 2 seconds, plus the page's console |

**Moving to another Mac:** copy `Worship Lyrics-arm64.zip` over and double-click it to unzip. The new Mac needs no OBS, NDI install, Node or repo.
- **First launch:** the app isn't notarized by Apple, so macOS blocks the first launch. Open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to Worship Lyrics. This happens once.
- **ProPresenter's port:** the page connects to ProPresenter on port `57807` (from `config.js`). Set the same port in ProPresenter on the new Mac (**Settings → Network**), or start the app with `--url "http://localhost:8080/?port=NNNN"`.
- **ProPresenter's input:** add an NDI video input for `<NEW MACHINE> (Lyrics)` (alpha type: Straight), as in step 3 of the OBS setup below.
- **Intel Macs:** build with `npm run build -- x64`, or `npm run build -- universal` for one app that runs on both.

How it stays smooth: Chromium renders the page on the GPU and hands over each frame as a GPU texture, as OBS's browser source does. A separate thread sends each frame the moment it's ready, so the output follows the page's own frame clock and never beats against a second one. In tests at 1080p60 the 3D styles had at most one held frame in 15 seconds (an independent 60 Hz send clock gave 100 or more). `node tools/ndi-probe.js "Lyrics"` in `ndi-sender/` measures any NDI source the same way.

### OBS

1. **NDI runtime and OBS plugin:** install them with
   `brew tap distroav/tap && brew trust distroav/tap && brew install --cask distroav/tap/distroav`.
2. **OBS:** the scene **Lyrics NDI** holds a 1920×1080 Browser source at `http://localhost:8080/`. The scene's **DistroAV NDI Output** filter sends it as NDI source `<MACHINE> (Lyrics)`, separately from OBS's program output.
3. **ProPresenter:** **Settings → Inputs → Video Inputs** has **Input 3: Lyrics NDI** (alpha type: Straight). The **Lyrics View** prop holds a full-screen Video Input object set to that input. The **Lyrics View look** turns off the Slide layer and turns on Props for both audience screens.

The NDI frame rate follows OBS's canvas, which is set in OBS under **Settings → Video → Common FPS Values**.
OBS's browser is Chromium, so the page keeps its full blur and fade effects there. `effects: 'auto'` only switches to the lighter mode inside ProPresenter's own Web element.
