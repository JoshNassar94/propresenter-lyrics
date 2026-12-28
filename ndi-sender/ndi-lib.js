// Finds the NDI runtime on this machine (macOS or Windows). NDI_LIB overrides the search.

const fs = require('node:fs');
const path = require('node:path');

function candidates() {
  if (process.platform === 'win32') {
    const dll = process.arch === 'ia32' ? 'Processing.NDI.Lib.x86.dll' : 'Processing.NDI.Lib.x64.dll';
    const programs = process.env.ProgramFiles || 'C:\\Program Files';
    return [
      path.join(__dirname, 'vendor', dll),
      // Set by the NDI Tools / NDI runtime installers to the folder that holds the DLL.
      ...['NDI_RUNTIME_DIR_V6', 'NDI_RUNTIME_DIR_V5'].filter((v) => process.env[v]).map((v) => path.join(process.env[v], dll)),
      // Usual folders, for a terminal opened before the install (it doesn't see the variables yet).
      path.join(programs, 'NDI', 'NDI 6 Runtime', 'v6', dll),
      path.join(programs, 'NDI', 'NDI 6 Tools', 'Runtime', dll),
      path.join(programs, 'NDI', 'NDI 5 Runtime', 'v5', dll),
      path.join(programs, 'NDI', 'NDI 5 Tools', 'Runtime', dll),
    ];
  }
  return [
    path.join(__dirname, 'vendor', 'libndi.dylib'),                  // bundled into the built app
    '/usr/local/lib/libndi.dylib',                                   // NDI Tools / NDI runtime
    '/Library/NDI SDK for Apple/lib/macOS/libndi.dylib',              // NDI SDK
    '/Applications/NDI Video Monitor.app/Contents/Frameworks/libndi.dylib',
  ];
}

function findNdiLib() {
  const paths = [process.env.NDI_LIB, ...candidates()].filter(Boolean);
  const found = paths.find((p) => fs.existsSync(p));
  if (found) return found;
  const file = process.platform === 'win32' ? 'Processing.NDI.Lib.x64.dll' : 'libndi.dylib';
  throw Object.assign(new Error(`NDI runtime not found. Install NDI Tools (ndi.video/tools) or set NDI_LIB to the full path of ${file}.\nLooked in:\n  ` + paths.join('\n  ')), { code: 'NO_NDI' });
}

module.exports = { findNdiLib };
