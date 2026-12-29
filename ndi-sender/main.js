// Worship Lyrics NDI sender: renders the lyrics page in an offscreen Chromium window and sends
// it as an NDI source, so ProPresenter can take it in without OBS.
//
//   npm start                                  -> NDI source "<MACHINE> (Lyrics)", 1920x1080, 60 fps
//   npm start -- --name "Lyrics" --fps 30 --width 3840 --height 2160 --url "http://localhost:8080/?style=space"
//
// It starts the repo's serve.mjs itself when nothing is answering at --url on this machine.
// `npm run build` packages it as "Worship Lyrics.app" on a Mac, or as a Windows installer (see build.js).
//
// The control window (panel.html) shows the state and holds the few settings the app itself has.
// Closing it leaves the feed running; the menu bar / notification area icon opens it again.
//
// How it stays smooth (the same approach as OBS's browser source + NDI plugin):
//   - Chromium renders the page on the GPU, offscreen, and hands over each new frame.
//   - A send loop on its own thread (send-worker.js) sends each frame the moment Chromium finishes
//     it, so the output follows the page's own frame clock, and repeats the last frame while the
//     page is still.

const { app, BrowserWindow, Tray, Menu, nativeImage, shell, dialog, powerSaveBlocker, ipcMain, screen } = require('electron');
const { Worker } = require('node:worker_threads');
const { fork } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const util = require('node:util');
const vm = require('node:vm');
const os = require('node:os');
const fs = require('node:fs');
const propresenter = require('./propresenter');
const strings = require('./strings');

/* ---------------------------------------------------------------- options */

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  if (i > -1 && process.argv[i + 1] !== undefined) return process.argv[i + 1];
  const env = process.env['LYRICS_NDI_' + name.toUpperCase()];
  return env !== undefined ? env : fallback;
}
const OPT = {
  url: arg('url', 'http://localhost:8080/'),
  name: arg('name', 'Lyrics'),   // ProPresenter sees "<this Mac's name> (Lyrics)"; same name OBS used
  width: Number(arg('width', 1920)),
  height: Number(arg('height', 1080)),
  fps: Number(arg('fps', 60)),
  capture: arg('capture', 'texture'),   // 'texture' (GPU; falls back to bitmap where it can't be used) or 'bitmap'
  verbose: process.argv.includes('--verbose'),
};
const pageUrl = new URL(OPT.url);
const WINDOWS = process.platform === 'win32';
// Where the built app keeps its settings, saved look and log. It opens without a terminal, so what
// it would print goes to log.txt.
const DATA_DIR = path.join(app.getPath('appData'), 'Worship Lyrics');
fs.mkdirSync(DATA_DIR, { recursive: true });
const LOG_FILE = path.join(DATA_DIR, 'log.txt');
let logStream = null;
function log(...a) {
  console.log('[lyrics-ndi]', ...a);
  if (logStream) logStream.write(`${new Date().toISOString()} ${util.format(...a)}\n`);
}

// Texture mode needs the platform's own way to read a GPU texture; the other mode works everywhere.
function loadTextureReader() {
  if (process.platform === 'darwin') { const { copySurface } = require('./iosurface'); return (h, ...a) => copySurface(h.ioSurface, ...a); }
  if (process.platform === 'win32') { const { copySurface } = require('./d3d11'); return (h, ...a) => copySurface(h.ntHandle, ...a); }
  throw new Error('only available on macOS and Windows');
}
let copyTexture = null;
if (OPT.capture === 'texture') {
  try { copyTexture = loadTextureReader(); }
  catch (e) { log(`texture capture can't be used (${e.message}); using bitmap capture`); OPT.capture = 'bitmap'; }
}

// One page pixel = one output pixel, even on a Retina Mac.
app.commandLine.appendSwitch('force-device-scale-factor', '1');
// Keep animations at full speed although the window is never on screen.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');

// One copy per NDI source name (two different names, e.g. two outputs, can run side by side).
// On Windows the built app and npm start don't share a folder: if both run, the window says the name is in use.
const instance = OPT.name.replace(/[^\w.-]+/g, '_');
app.setPath('userData', WINDOWS && app.isPackaged ? path.join(DATA_DIR, 'instances', instance) : path.join(app.getPath('appData'), 'worship-lyrics-ndi', instance));
if (WINDOWS) app.setAppUserModelId('WorshipLyrics.App');   // also the name of its "start with Windows" entry
// --quit closes the copy that is already running (the installer uses it before replacing files).
const primary = app.requestSingleInstanceLock() && !process.argv.includes('--quit');
if (!primary) { log(`"${OPT.name}" is already running, or --quit`); app.exit(0); }
if (primary && app.isPackaged) {
  try { if (fs.statSync(LOG_FILE).size > 1e6) fs.renameSync(LOG_FILE, LOG_FILE + '.old'); } catch { /* no log yet */ }
  logStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });
  logStream.on('error', () => { logStream = null; });   // a full disk must not stop the feed
}
app.on('second-instance', (_e, argv) => (argv.includes('--quit') ? app.quit() : showPanel()));

/* ---------------------------------------------------------------- ProPresenter's address */

// The page gets ProPresenter's address in its URL. It comes from --url if given there, else from the
// control window: found automatically (the default) or typed in. Kept in app.json.
const PREFS_FILE = path.join(DATA_DIR, 'app.json');
const HOST = /^[A-Za-z0-9.\-]{1,253}$/;   // what serve.mjs accepts in its proxy path
const validPort = (p) => Number.isInteger(p) && p > 0 && p < 65536;
// Until something is chosen in the control window, config.js decides, as it does for the page itself.
function configAddress() {
  const file = [path.join(__dirname, 'site', 'config.js'), path.join(__dirname, '..', 'config.js')].find((f) => fs.existsSync(f));
  const window = {};
  try { vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window }, { timeout: 1000 }); } catch (e) { log('config.js not read:', e.message); }
  const { host, port } = window.LYRICS_CONFIG || {};
  return { host: typeof host === 'string' && HOST.test(host) ? host : '127.0.0.1', port: validPort(Number(port)) ? Number(port) : propresenter.DEFAULT_PORT };
}
const isLocal = (host) => ['localhost', '127.0.0.1', '[::1]'].includes(host);
const config = configAddress();
let prefs = { mode: isLocal(config.host) ? 'auto' : 'manual', host: config.host, port: config.port, language: '' };   // language: '' = the computer's
try {
  const p = JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8'));
  if (HOST.test(p.host) && validPort(p.port)) prefs = { mode: p.mode === 'manual' ? 'manual' : 'auto', host: p.host, port: p.port, language: strings[p.language] ? p.language : '' };
} catch { /* first start */ }
// The language picked in the Windows installer: taken over once, then changed in the control window.
const INSTALLED_LANGUAGE = path.join(__dirname, 'language.txt');
function takeInstalledLanguage() {
  try {
    const lang = fs.readFileSync(INSTALLED_LANGUAGE, 'utf8').trim();
    if (lang === 'fr' || lang === 'en') { prefs.language = lang; savePrefs(); }
    fs.rmSync(INSTALLED_LANGUAGE);
  } catch { /* none: the usual case */ }
}
function savePrefs() {
  try { fs.writeFileSync(PREFS_FILE + '.tmp', JSON.stringify(prefs, null, 2)); fs.renameSync(PREFS_FILE + '.tmp', PREFS_FILE); }
  catch (e) { log('settings not saved:', e.message); }
}

const q = pageUrl.searchParams;
// A page served by another computer follows that computer's config.js.
const fixedAddress = q.has('port') || q.has('host') || q.has('mock') || !isLocal(pageUrl.hostname);
const pp = {
  connected: false, version: '',
  host: q.get('host') || (prefs.mode === 'manual' ? prefs.host : '127.0.0.1'),
  port: Number(q.get('port')) || prefs.port,
};
function setPageAddress() {
  if (fixedAddress) return;
  q.set('host', pp.host); q.set('port', pp.port);
}
setPageAddress();

let ppTimer = null, ppRound = 0;
async function watchProPresenter() {
  clearTimeout(ppTimer);
  const round = ++ppRound;                     // a newer call (address changed) replaces this one
  let found = null;
  try {
    if (prefs.mode === 'auto' && !fixedAddress) found = await propresenter.find(prefs.port, config.port);
    else { const version = await propresenter.probe(pp.host, pp.port); found = version && { port: pp.port, version }; }
  } catch (e) { log('looking for ProPresenter failed:', e.message); }
  if (round !== ppRound || quitting) return;
  if (found) {
    if (found.port !== pp.port) {
      pp.port = prefs.port = found.port;
      savePrefs(); setPageAddress(); if (win) loadPage();
    }
    pp.version = String(found.version.host_description || 'ProPresenter');
  }
  if (!!found !== pp.connected) log(found ? `ProPresenter found at ${pp.host}:${pp.port} (${pp.version})` : 'ProPresenter is not answering');
  pp.connected = !!found;
  sendState();
  ppTimer = setTimeout(watchProPresenter, 5000);
}

/* ---------------------------------------------------------------- lyrics server */

let server = null;

function ping(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode < 500); });
    req.setTimeout(1500, () => req.destroy());
    req.on('error', () => resolve(false));
  });
}

// Which lyrics server to run, and where it keeps the saved look:
//   - the built app: its own copy of the page in site/, with the look in
//     ~/Library/Application Support/Worship Lyrics (seeded from the look saved where it was built)
//   - npm start: the repo folder above this one, with the look in the repo's settings.json
//   - LYRICS_ROOT overrides the folder in both cases
function serverSetup() {
  const bundled = path.join(__dirname, 'site');
  const root = process.env.LYRICS_ROOT || (fs.existsSync(path.join(bundled, 'serve.mjs')) ? bundled : path.join(__dirname, '..'));
  const script = path.join(root, 'serve.mjs');
  if (!fs.existsSync(script)) return null;
  if (root !== bundled) return { script, env: {} };
  const settings = path.join(DATA_DIR, 'settings.json');
  const seed = path.join(bundled, 'settings.seed.json');
  if (!fs.existsSync(settings) && fs.existsSync(seed)) { fs.copyFileSync(seed, settings); log('saved look: started from the one built into the app'); }
  return { script, env: { LYRICS_DATA_DIR: DATA_DIR } };
}

function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.listen(port, () => s.close(() => resolve(true)));
  });
}

// On Windows the built app always uses its own copy of the page. If another program has port 8080, it
// takes the next free one. (On a Mac it uses a server already running there, as before.)
let ownPort = false;
async function pickPort() {
  if (!WINDOWS || !app.isPackaged || process.argv.includes('--url') || process.env.LYRICS_NDI_URL) return;
  for (let port = 8080; port < 8100; port++) if (await portFree(port)) { pageUrl.port = port; ownPort = true; return; }
  log('ports 8080 to 8099 are all in use');
}

async function ensureServer() {
  if (!pageUrl.protocol.startsWith('http')) return;
  if (!ownPort && await ping(pageUrl.origin + '/config.js')) return log('using the lyrics server already running at', pageUrl.origin);
  if (!isLocal(pageUrl.hostname)) return log('lyrics server at', pageUrl.origin, 'is not answering yet; will keep retrying');
  const port = pageUrl.port || '80';
  log('starting serve.mjs on port', port);
  const setup = serverSetup();
  if (!setup) return log('serve.mjs not found; start it yourself (node serve.mjs in the repo folder) or set LYRICS_ROOT');
  if (setup.env.LYRICS_DATA_DIR) log('saved look is kept in', setup.env.LYRICS_DATA_DIR);
  server = fork(setup.script, ['--port', port], {
    cwd: path.dirname(setup.script),
    env: { ...process.env, ...setup.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  for (const s of [server.stdout, server.stderr]) s.on('data', (d) => log('server:', String(d).trimEnd()));
  server.on('error', (e) => log('serve.mjs could not start:', e.message));
  server.on('exit', (code) => {
    server = null;
    if (quitting) return;
    log('serve.mjs exited', code, '; restarting');
    setTimeout(ensureServer, 2000);
  });
  for (let i = 0; i < 50 && !(await ping(pageUrl.origin + '/config.js')); i++) await new Promise((r) => setTimeout(r, 100));
}

/* ---------------------------------------------------------------- render */

// Two frame slots: the page writes into one while the send thread reads the other, so a frame is
// never dropped because both happened at once. ctrl: [published slot, stop flag, seq slot 0,
// seq slot 1, frame counter]. A slot's seq is odd while it's being written.
const PUB = 0, STOP = 1, SEQ0 = 2, COUNT = 4;
const bytes = OPT.width * OPT.height * 4;
const slots = [new SharedArrayBuffer(bytes), new SharedArrayBuffer(bytes)];   // premultiplied BGRA
const slotBufs = slots.map((b) => Buffer.from(b));
const ctrl = new Int32Array(new SharedArrayBuffer(5 * 4));
let worker = null;
let win = null;
let tray = null;
let sending = false;                           // the NDI source exists
let paints = 0, paintMs = 0, sizeWarned = false, formatLogged = false, sendError = null;
let status = { sendFps: 0, late: 0, torn: 0, receivers: 0 };

// Puts a new page frame into the free slot and publishes it to the send thread.
// fill(dest) writes premultiplied BGRA into dest and returns false if it couldn't.
function publish(fill) {
  const t0 = performance.now();
  const w = 1 - Atomics.load(ctrl, PUB);       // the slot the send thread isn't reading
  Atomics.add(ctrl, SEQ0 + w, 1);              // odd: writing
  let ok = false;
  try { ok = fill(slotBufs[w]); }
  finally { Atomics.add(ctrl, SEQ0 + w, 1); }  // even: complete
  if (!ok) return;
  Atomics.store(ctrl, PUB, w);
  Atomics.add(ctrl, COUNT, 1);
  Atomics.notify(ctrl, COUNT);                 // wake the send thread
  paints++;
  paintMs += performance.now() - t0;
}

function wrongSize(width, height) {
  if (width === OPT.width && height === OPT.height) return false;
  if (!sizeWarned) log(`page drew ${width}x${height}, expected ${OPT.width}x${OPT.height}; skipping those frames`);
  sizeWarned = true;
  return true;
}

// GPU texture mode (the default, like OBS's browser source): Chromium hands over each frame as an
// IOSurface (macOS) or a D3D11 texture (Windows). We copy its pixels out and give the texture straight back.
// If that keeps failing, bitmap mode takes over so the feed never stays blank.
let textureFailures = 0;
function onTexturePaint(e) {
  const tex = e.texture;
  if (!tex) return;
  try {
    const info = tex.textureInfo;
    if (info.widgetType !== 'frame' || wrongSize(info.codedSize.width, info.codedSize.height)) return;
    if (!formatLogged) {
      log(`texture frames: ${info.pixelFormat}, ${info.codedSize.width}x${info.codedSize.height}`);
      if (info.pixelFormat !== 'bgra') log(`warning: expected bgra texture frames, got ${info.pixelFormat}; colors may be off (try --capture bitmap)`);
      formatLogged = true;
    }
    let ok = false;
    try { publish((dest) => (ok = copyTexture(info.handle, dest, OPT.width, OPT.height))); }
    catch (err) { if (!textureFailures) log('texture frame not read:', err.message); }
    textureFailures = ok ? 0 : textureFailures + 1;
    if (textureFailures) setTimeout(retryOrFallBack, 20);
  } finally {
    tex.release();
  }
}

// Not called from the paint event itself: invalidate() can paint again before it returns.
function retryOrFallBack() {
  if (quitting || !textureFailures || OPT.capture !== 'texture') return;
  if (textureFailures < 10) return win.webContents.invalidate();   // even if the page is still
  log('texture capture is not working; switching to bitmap capture');
  OPT.capture = 'bitmap';
  loadPage();
}

// Bitmap mode: Chromium copies each frame into memory for us (slower; drops more frames).
function onBitmapPaint(_e, _dirty, image) {
  const { width, height } = image.getSize();
  if (wrongSize(width, height)) return;
  publish((dest) => { image.toBitmap().copy(dest, 0, 0, bytes); return true; });
}

function createWindow() {
  win = new BrowserWindow({
    width: OPT.width, height: OPT.height, show: false, frame: false, transparent: true,
    backgroundColor: '#00000000', useContentSize: true,
    // Without a minimum, a window larger than the computer's screen is shrunk to fit it.
    minWidth: OPT.width, minHeight: OPT.height,
    webPreferences: {
      offscreen: OPT.capture === 'texture' ? { useSharedTexture: true, sharedTexturePixelFormat: 'argb' } : true,
      backgroundThrottling: false, contextIsolation: true, sandbox: true,
    },
  });
  win.webContents.setFrameRate(OPT.fps);
  win.webContents.on('paint', OPT.capture === 'texture' ? onTexturePaint : onBitmapPaint);
  win.webContents.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;   // -3: replaced by a newer load
    log('page failed to load:', desc, `(${code}); retrying in 2 s`);
    setTimeout(loadPage, 2000);
  });
  win.webContents.on('render-process-gone', (_e, d) => {
    log('page renderer stopped:', d.reason, '; reloading');
    setTimeout(loadPage, 500);
  });
  win.webContents.on('console-message', (e) => { if (OPT.verbose) log('page:', e.message); });
  win.loadURL(pageUrl.href).catch(() => {});   // did-fail-load tries again
}

// Loads the page (again), always in a new window: a second load in the same offscreen window loses the
// transparent background, so the feed would turn solid white. The last frame stays on air meanwhile.
function loadPage() {
  if (quitting) return;
  if (win && !win.isDestroyed()) win.destroy();
  createWindow();
}

function startWorker() {
  worker = new Worker(path.join(__dirname, 'send-worker.js'), {
    workerData: { name: OPT.name, fps: OPT.fps, width: OPT.width, height: OPT.height, slots, ctrlBuf: ctrl.buffer },
  });
  worker.on('message', (m) => {
    if (m.error) { if (m.error !== sendError) log(m.error); sendError = m.error; return refreshTray(); }
    if (m.ok) { sending = true; if (sendError) log('NDI source is up'); sendError = null; return refreshTray(); }
    status = m; refreshTray();
  });
  worker.on('error', (e) => { log('send thread failed:', e && e.stack || e); });
  worker.on('exit', () => {   // restart unless we're quitting
    worker = null; sending = false;
    if (!quitting) { log('send thread stopped; restarting'); setTimeout(startWorker, 1000); }
  });
}

/* ---------------------------------------------------------------- control window */

let T = strings.en;                            // the app's texts; the real language is known once Electron is ready
const fill = strings.fill;
let panel = null;

function setLanguage() {
  const lang = prefs.language || strings.pick(app.getLocale());
  T = { ...strings[lang], lang };
  if (!WINDOWS) T.closeNote = T.closeNoteMac;
}

const canStartup = WINDOWS && app.isPackaged;
const STARTUP = { path: process.execPath, args: ['--hidden'] };
const startsWithWindows = () => canStartup && app.getLoginItemSettings(STARTUP).openAtLogin;

// NDI announces the source under the computer's name, in capitals on Windows.
const machine = () => { const n = os.hostname().split('.')[0]; return WINDOWS ? n.toUpperCase() : n; };
const appState = () => ({
  pp,
  ndi: { up: sending, error: !!sendError, name: OPT.name, source: `${machine()} (${OPT.name})`, receivers: status.receivers, width: OPT.width, height: OPT.height },
  connection: { mode: fixedAddress ? 'url' : prefs.mode, host: pp.host, port: pp.port },
  startup: startup, canStartup,
});
let startup = false;
let lastState = '';
function sendState() {
  if (!panel || !panel.isVisible()) { lastState = ''; return; }
  const s = appState(), key = JSON.stringify(s);
  if (key !== lastState) panel.webContents.send('panel:state', s);
  lastState = key;
}

function showPanel() {
  if (!app.isReady()) return;
  if (!panel) {
    const height = Math.min(700, screen.getPrimaryDisplay().workAreaSize.height - 40);
    panel = new BrowserWindow({
      width: 560, height, useContentSize: true, show: false, resizable: true, maximizable: false, title: 'Worship Lyrics',
      minWidth: 480, minHeight: 320, backgroundColor: '#16181c', autoHideMenuBar: true,
      ...(WINDOWS ? { icon: path.join(__dirname, 'icons', 'app.ico') } : {}),
      webPreferences: { preload: path.join(__dirname, 'panel-preload.js'), contextIsolation: true, sandbox: true },
    });
    panel.removeMenu();
    panel.on('close', (e) => { if (!quitting) { e.preventDefault(); panel.hide(); } });
    panel.on('show', sendState);
    panel.once('ready-to-show', () => panel.show());
    panel.webContents.on('will-navigate', (e) => e.preventDefault());
    panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    panel.loadFile(path.join(__dirname, 'panel.html'));
    return;
  }
  if (panel.isMinimized()) panel.restore();
  panel.show(); panel.focus();
}

const openLook = () => shell.openExternal(`${pageUrl.origin}/settings.html?lang=${T.lang}`);

ipcMain.handle('panel:start', () => ({ strings: T, state: appState() }));
ipcMain.handle('panel:startup', (_e, on) => {
  if (!canStartup) return;
  app.setLoginItemSettings({ openAtLogin: !!on, ...STARTUP });
  startup = startsWithWindows();
  lastState = ''; sendState();
});
ipcMain.handle('panel:language', (_e, lang) => {
  if (lang !== 'fr' && lang !== 'en') return;
  prefs.language = lang; savePrefs(); setLanguage();
  if (tray) refreshTray();
  panel.webContents.reload();
});
ipcMain.handle('panel:connection', (_e, c) => {
  if (fixedAddress || !c) return false;
  if (c.mode === 'manual') {
    if (!HOST.test(c.host) || !validPort(c.port)) return false;
    prefs = { ...prefs, mode: 'manual', host: c.host, port: c.port };
  } else prefs = { ...prefs, mode: 'auto', host: '127.0.0.1' };
  savePrefs();
  const before = `${pp.host}:${pp.port}`;
  pp.host = prefs.host; pp.port = prefs.port;
  if (`${pp.host}:${pp.port}` !== before) { pp.connected = false; setPageAddress(); if (win) loadPage(); }
  sendState();
  watchProPresenter();
  return true;
});
ipcMain.on('panel:action', (_e, name) => {
  if (name === 'look') openLook();
  if (name === 'reload') loadPage();
  if (name === 'quit') app.quit();
});

/* ---------------------------------------------------------------- menu bar / notification area */

// macOS shows the state as text in the menu bar. Windows can only show a picture next to the clock,
// so there the state is the icon's color, and the text goes in its tooltip and at the top of its menu.
const TEXT_TRAY = !WINDOWS;
const trayIcon = (state) => path.join(__dirname, 'icons', `tray-${state}.ico`);
let trayState = null, trayMenuOpen = false;

function createTray() {
  tray = new Tray(TEXT_TRAY ? nativeImage.createEmpty() : trayIcon('idle'));
  if (!TEXT_TRAY) tray.on('click', showPanel);   // a right click opens the menu
}

let lastPaintCount = Date.now();
function refreshTray() {
  const now = Date.now();
  const paintFps = Math.round(paints / ((now - lastPaintCount) / 1000));
  const copyMs = paints ? (paintMs / paints).toFixed(1) : '0';
  paints = 0; paintMs = 0; lastPaintCount = now;
  const { sendFps, late, torn, receivers } = status;
  if (OPT.verbose || late) log(`sending ${sendFps} fps, page drew ${paintFps} fps (${copyMs} ms per frame copy), ${receivers} receiver(s)` + (late ? `, ${late} late` : '') + (torn ? `, ${torn} retried` : ''));
  sendState();
  if (!tray) return;
  const title = sendError ? 'NDI ⚠' : receivers ? `NDI ● ${receivers}` : 'NDI ○';
  if (TEXT_TRAY) {
    tray.setTitle(title);
    tray.setToolTip(`${OPT.name}: ${fill(T.nReceivers, receivers)}`);
  } else {
    const state = sendError ? 'error' : receivers ? 'live' : 'idle';
    if (state !== trayState) tray.setImage(trayIcon(state));
    trayState = state;
    const detail = sendError ? T.nameUsed : receivers ? fill(T.nReceivers, receivers) : T.nobody;
    tray.setToolTip(`${title}  ${OPT.name}: ${detail}`);
    if (trayMenuOpen) return;                  // don't replace the menu while someone is using it
  }
  const menu = Menu.buildFromTemplate([
    ...(TEXT_TRAY ? [] : [{ label: title, enabled: false }]),
    { label: T.openApp, click: showPanel },
    { type: 'separator' },
    { label: fill(T.source, OPT.name), enabled: false },
    ...(sendError ? [{ label: '⚠ ' + fill(T.nameUsedLong, OPT.name), enabled: false }] : []),
    { label: fill(T.format, OPT.width, OPT.height, OPT.fps), enabled: false },
    { label: fill(T.receivers, receivers, sendFps), enabled: false },
    { label: fill(T.page, pageUrl.href), enabled: false },
    { type: 'separator' },
    { label: T.openLook, click: openLook },
    { label: T.reload, click: loadPage },
    ...(app.isPackaged ? [{ label: T.openLog, click: () => shell.openPath(LOG_FILE) }] : []),
    { type: 'separator' },
    { label: T.quit, click: () => app.quit() },
    { type: 'separator' },
    { label: T.ndiMark, click: () => shell.openExternal('https://ndi.video/') },
  ]);
  menu.on('menu-will-show', () => { trayMenuOpen = true; });
  menu.on('menu-will-close', () => { trayMenuOpen = false; });
  tray.setContextMenu(menu);
}

/* ---------------------------------------------------------------- start / stop */

// Without the NDI runtime there is nothing to send with: say so, and offer the download.
async function loadNdi() {
  for (;;) {
    try { return require('./ndi'); }
    catch (e) {
      log(e.stack || e.message);
      if (e.code !== 'NO_NDI') { dialog.showErrorBox('Worship Lyrics', `${T.noStart}\n\n${e.message || e}`); return null; }
      const { response } = await dialog.showMessageBox({
        type: 'warning', title: 'Worship Lyrics', message: T.noNdiTitle, detail: `${T.noNdi}\n\n${String(e.message || e).split('\n')[0]}`,
        buttons: [T.download, T.retry, T.quit], defaultId: 0, cancelId: 2, noLink: true,
      });
      if (response === 2) return null;
      if (response === 0) shell.openExternal('https://ndi.video/tools/');
    }
  }
}

app.whenReady().then(async () => {
  if (!primary) return;
  takeInstalledLanguage();
  setLanguage();
  const ndi = await loadNdi();
  if (!ndi) return app.exit(1);
  if (app.dock) app.dock.hide();
  // A menu-bar app with no visible window is a prime App Nap target: macOS would throttle its
  // timers and rendering to a crawl. A video source has to run at full speed.
  powerSaveBlocker.start('prevent-app-suspension');
  log(`${ndi.ndiVersion()} (${ndi.libPath})`);
  // Two sources with one name on one Mac clash (typically OBS still sending "Lyrics").
  const clash = ndi.listSources(1500).find((n) => n.endsWith(`(${OPT.name})`) && n.split(' (')[0].toLowerCase() === os.hostname().split('.')[0].toLowerCase());
  if (clash) log(`warning: "${clash}" is already on the network (OBS still sending it?). This feed starts as soon as that one stops, or pass --name to use another name.`);
  await pickPort();
  await ensureServer();
  startWorker();
  log(`sending "${OPT.name}" at ${OPT.width}x${OPT.height}, ${OPT.fps} fps, from ${pageUrl.href}`);
  createWindow();
  createTray();
  startup = startsWithWindows();
  refreshTray();
  watchProPresenter();
  if (WINDOWS && !process.argv.includes('--hidden')) showPanel();
});

app.on('window-all-closed', (e) => e.preventDefault());   // a menu-bar app: keep running

// Let the send thread finish its frame and close the NDI source before exiting.
let quitting = false;
app.on('before-quit', (e) => {
  if (quitting) return;
  quitting = true;
  e.preventDefault();
  if (server) server.kill();
  if (!worker) return app.exit(0);
  Atomics.store(ctrl, STOP, 1);
  Atomics.notify(ctrl, COUNT);
  const done = () => {
    if (!WINDOWS) return app.exit(0);
    // The NDI source is closed by now. A normal exit then takes over 10 seconds on Windows, during which
    // the app can't be opened again, so end the process outright.
    if (tray) tray.destroy();                   // or its icon stays until the mouse passes over it
    const kill = () => process.kill(process.pid, 'SIGKILL');
    if (logStream) { logStream.end('', kill); setTimeout(kill, 300); } else kill();
  };
  worker.once('exit', done);
  setTimeout(done, 1000);
});
// Never stop on a modal error box: an unattended video source should log and keep sending.
process.on('uncaughtException', (e) => log('error:', e && e.stack || e));
process.on('SIGTERM', () => app.quit());
process.on('SIGINT', () => app.quit());
