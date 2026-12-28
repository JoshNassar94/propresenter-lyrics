// Builds "Worship Lyrics.app", self-contained, into ndi-sender/dist/, plus a zip to copy to
// another Mac.
//
//   npm run build              -> for this Mac's processor
//   npm run build -- x64       -> for Intel Macs
//   npm run build -- universal -> for both (twice the size)
//   npm run build -- win       -> the Windows app and its installer (see build-win.js)
//
// Inside the app:
//   site/      the lyrics page and serve.mjs, copied from the repo
//   site/settings.seed.json   the look saved on this Mac, used on a Mac that has none yet
//   vendor/    the NDI runtime (libndi.dylib) and its license file

const { packager } = require('@electron/packager');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const repo = path.resolve(__dirname, '..');
const SITE_FILES = ['index.html', 'settings.html', 'settings-fr.js', 'config.js', 'mock-data.js', 'serve.mjs', 'fonts', 'LICENSE'];
const NDI_LIB = process.env.NDI_LIB || '/usr/local/lib/libndi.dylib';
const arch = process.argv[2] || process.arch;

const site = path.join(__dirname, 'site');
const vendor = path.join(__dirname, 'vendor');

function stage() {
  for (const d of [site, vendor]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); }
  for (const f of SITE_FILES) fs.cpSync(path.join(repo, f), path.join(site, f), { recursive: true });
  if (fs.existsSync(path.join(repo, 'settings.json'))) fs.copyFileSync(path.join(repo, 'settings.json'), path.join(site, 'settings.seed.json'));
  if (!fs.existsSync(NDI_LIB)) throw new Error(`NDI runtime not found at ${NDI_LIB}. Install NDI Tools, or set NDI_LIB.`);
  fs.copyFileSync(fs.realpathSync(NDI_LIB), path.join(vendor, 'libndi.dylib'));
  const license = path.join(path.dirname(NDI_LIB), 'libndi_licenses.txt');
  if (fs.existsSync(license)) fs.copyFileSync(license, path.join(vendor, 'libndi_licenses.txt'));
}

(async () => {
  if (arch === 'win' || process.platform === 'win32') return require('./build-win')(repo, SITE_FILES);
  stage();
  try {
    const [out] = await packager({
      dir: __dirname,
      name: 'Worship Lyrics',
      executableName: 'Worship Lyrics',
      appBundleId: 'local.worship-lyrics.ndi',
      platform: 'darwin',
      arch,
      out: path.join(__dirname, 'dist'),
      overwrite: true,
      asar: false,                                   // koffi and libndi load from real files
      ignore: [/^\/dist($|\/)/, /^\/tools($|\/)/, /^\/build(-win)?\.js$/, /^\/installer\.nsi$/],
      extendInfo: {
        LSUIElement: true,                           // menu-bar app: no Dock icon
        NSAppSleepDisabled: true,                    // never App Nap: it's a live video source
      },
    });
    const app = path.join(out, 'Worship Lyrics.app');
    // Renaming the app and adding files breaks Electron's own signature, and macOS calls a copied
    // app with a broken signature "damaged". Sign the finished app again (ad hoc: no Apple ID).
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app]);
    execFileSync('codesign', ['--verify', '--deep', '--strict', app]);
    console.log(`built ${app}`);
    // ditto keeps the app's symlinks and signatures intact (a Finder-style zip of an app).
    const zip = path.join(__dirname, 'dist', `Worship Lyrics-${arch}.zip`);
    fs.rmSync(zip, { force: true });
    execFileSync('ditto', ['-c', '-k', '--keepParent', app, zip]);
    console.log(`zipped ${zip} (${Math.round(fs.statSync(zip).size / 1e6)} MB)`);
  } finally {
    fs.rmSync(site, { recursive: true, force: true });
    fs.rmSync(vendor, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e.message || e); process.exit(1); });
