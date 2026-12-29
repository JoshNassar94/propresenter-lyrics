// Finds ProPresenter's network API, so nobody has to look up or type its port.
//
// On Windows: list the TCP ports the running ProPresenter listens on, and ask each one for /version.
// (Elsewhere only the known ports are tried.)

const http = require('node:http');
const path = require('node:path');
const { execFile } = require('node:child_process');

const DEFAULT_PORT = 57807;                   // the port the setup guide asks for

// Resolves to ProPresenter's /version answer, or null if something else (or nothing) is there.
function probe(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    let req;
    const end = (v) => { clearTimeout(timer); resolve(v); if (req) req.destroy(); };
    const timer = setTimeout(() => end(null), timeoutMs);
    try {
      req = http.get({ host, port, path: '/version', agent: false }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { body += d; if (body.length > 20000) end(null); });
        res.on('error', () => end(null));
        res.on('end', () => {
          try { const v = JSON.parse(body); end(res.statusCode === 200 && v && (v.api_version || v.host_description) ? v : null); }
          catch { end(null); }
        });
      });
      req.on('error', () => end(null));
    } catch { end(null); }
  });
}

const run = (exe, args) => new Promise((resolve) => {
  const file = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', exe);
  execFile(file, args, { windowsHide: true, timeout: 8000, maxBuffer: 8 << 20 }, (err, out) => resolve(err ? '' : String(out)));
});

// tasklist /FO CSV /NH: "ProPresenter.exe","1234","Console","1","500 000 K"
function parseTasklist(text) {
  return new Set([...text.matchAll(/^"ProPresenter[^"]*","(\d+)"/gim)].map((m) => m[1]));
}
// netstat -ano -p TCP. The state column is translated ("LISTENING", "À L'ÉCOUTE"…), so a listening
// port is recognized by its empty remote address instead.
function parseNetstat(text, pids) {
  const ports = [...text.matchAll(/^\s*TCP\s+\S+:(\d+)\s+0\.0\.0\.0:0\s.*?(\d+)\s*$/gm)].filter((m) => pids.has(m[2])).map((m) => Number(m[1]));
  return [...new Set(ports)];
}

async function listeningPorts() {
  if (process.platform !== 'win32') return [];
  const pids = parseTasklist(await run('tasklist.exe', ['/FO', 'CSV', '/NH']));
  return pids.size ? parseNetstat(await run('netstat.exe', ['-ano', '-p', 'TCP']), pids) : [];
}

// Looks on this computer: the given ports first (the last one that worked, the one in config.js), then the ports ProPresenter has open.
async function find(...ports) {
  const known = [...new Set([...ports, DEFAULT_PORT].filter(Boolean))];
  for (const port of known) { const version = await probe('127.0.0.1', port); if (version) return { port, version }; }
  const open = (await listeningPorts()).filter((p) => !known.includes(p));
  const found = await Promise.all(open.map(async (port) => ({ port, version: await probe('127.0.0.1', port) })));
  return found.find((f) => f.version) || null;
}

module.exports = { find, probe, parseTasklist, parseNetstat, DEFAULT_PORT };
