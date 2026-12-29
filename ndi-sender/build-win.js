// Builds the Windows app and its installer into ndi-sender/dist/ (called by build.js):
//
//   npm run build -- win       -> dist/Worship Lyrics-win32-x64/  and  dist/Worship-Lyrics-Setup.exe
//
// Works from Windows, macOS or Linux. The installer needs NSIS (makensis) on the PATH, or its full path in
// MAKENSIS; without it you still get the app folder.
//
// The NDI runtime isn't included (the app asks for NDI Tools if it's missing). To include it, check that
// NDI's license allows your use, then set NDI_LIB to the full path of Processing.NDI.Lib.x64.dll.

const { packager } = require('@electron/packager');
const { execFileSync, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const dist = path.join(__dirname, 'dist');
const stage = path.join(dist, 'stage');
const FILES = ['main.js', 'propresenter.js', 'strings.js', 'panel.html', 'panel.js', 'panel-preload.js', 'send-worker.js',
  'ndi.js', 'ndi-lib.js', 'd3d11.js', 'icons', 'package.json', 'package-lock.json'];
const LOCALES = ['en-US.pak', 'en-GB.pak', 'fr.pak'];   // Chromium's own texts; the app has only these languages

// Follows the relative require() calls of a file and throws if one of them is missing.
function checkRequires(file, seen = new Set()) {
  if (seen.has(file)) return;
  seen.add(file);
  if (!/\.c?js$/.test(file)) return;
  for (const [, to] of fs.readFileSync(file, 'utf8').matchAll(/require\(['"](\.{1,2}\/[^'"]+)['"]\)/g)) {
    const base = path.resolve(path.dirname(file), to);
    const hit = [base, base + '.js', base + '.cjs', base + '.json', path.join(base, 'index.js')].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
    if (hit) checkRequires(hit, seen);
    else if (!/\.node$/.test(to)) throw new Error(`${file} needs ${to}, which isn't in the app`);
  }
}

module.exports = async function buildWindows(repo, siteFiles) {
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  for (const f of FILES) fs.cpSync(path.join(__dirname, f), path.join(stage, f), { recursive: true });
  for (const f of siteFiles) fs.cpSync(path.join(repo, f), path.join(stage, 'site', f), { recursive: true });
  if (fs.existsSync(path.join(repo, 'settings.json'))) fs.copyFileSync(path.join(repo, 'settings.json'), path.join(stage, 'site', 'settings.seed.json'));
  if (process.env.NDI_LIB) fs.cpSync(process.env.NDI_LIB, path.join(stage, 'vendor', 'Processing.NDI.Lib.x64.dll'));
  // koffi's compiled part differs per system: fetch the Windows one, whatever this computer is.
  execSync('npm ci --omit=dev --os=win32 --cpu=x64 --no-audit --no-fund', { cwd: stage, stdio: 'inherit' });

  const { version } = require('./package.json');
  const [out] = await packager({
    dir: stage, name: 'Worship Lyrics', executableName: 'Worship Lyrics', platform: 'win32', arch: 'x64',
    electronVersion: require('electron/package.json').version,
    out: dist, overwrite: true, prune: false,
    asar: false,                                      // koffi and serve.mjs load from real files
    icon: path.join(__dirname, 'icons', 'app.ico'),
    ignore: [/^\/node_modules\/koffi\/(vendor|doc)($|\/)/, /^\/node_modules\/koffi\/src\/.*\.(cc|c|hh|h|S|asm|inc)$/, /^\/package-lock\.json$/],
    win32metadata: { CompanyName: 'Worship Lyrics', ProductName: 'Worship Lyrics', FileDescription: 'Worship Lyrics', InternalName: 'Worship Lyrics', OriginalFilename: 'Worship Lyrics.exe' },
  });
  fs.rmSync(stage, { recursive: true, force: true });
  // koffi loads its compiled part only on Windows, but its JavaScript must be complete: check that here,
  // or a missing file would only show once installed.
  checkRequires(path.join(out, 'resources', 'app', 'node_modules', 'koffi', 'index.cjs'));
  for (const f of fs.readdirSync(path.join(out, 'locales'))) if (!LOCALES.includes(f)) fs.rmSync(path.join(out, 'locales', f));
  // Electron's own license takes the name LICENSE in the app folder; keep both.
  fs.copyFileSync(path.join(repo, 'LICENSE'), path.join(out, 'LICENSE-Worship-Lyrics.txt'));
  console.log(`built ${out}`);

  const setup = path.join(dist, 'Worship-Lyrics-Setup.exe');
  const define = (k, v) => `-D${k}=${v}`;
  const args = ['-V2', '-INPUTCHARSET', 'UTF8', define('VERSION', version), define('APP_DIR', out), define('OUT_FILE', setup),
    define('ICON', path.join(__dirname, 'icons', 'app.ico')), path.join(__dirname, 'installer.nsi')];
  try { execFileSync(process.env.MAKENSIS || 'makensis', args, { stdio: 'inherit' }); }
  catch (e) {
    if (e.code !== 'ENOENT') throw e;
    return console.log('makensis not found: no installer. Install NSIS (nsis.sourceforge.io), or copy the app folder as it is.');
  }
  console.log(`built ${setup}`);
};
