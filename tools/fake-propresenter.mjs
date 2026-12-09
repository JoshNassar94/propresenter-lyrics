#!/usr/bin/env node
// Fake ProPresenter 7 API for testing the real network code path without ProPresenter.
// Implements the endpoints the page uses, in the shapes from the official OpenAPI spec:
//   GET  /version
//   GET  /v1/presentation/active
//   GET  /v1/presentation/slide_index
//   GET  /v1/presentation/{uuid}
//   GET  /v1/status/slide     (live and next slide text)
//   POST /v1/status/updates   (chunked; each update is a JSON object followed by CRLF CRLF)
// It sends no CORS headers (like a strict server), so the page has to use serve.mjs in 'auto' mode.
//
//   node tools/fake-propresenter.mjs [--port 1025] [--step-ms 2500] [--arrangement]
//
// --arrangement acts like a song with an arrangement selected that leaves out its Title group:
// ProPresenter then counts slides in the arrangement, so its slide number no longer matches the
// position in the presentation's groups (the real-world cause of 'highlights one slide ahead').

import http from 'node:http';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = {}; ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'mock-data.js'), 'utf8'), ctx);
const songs = ctx.LYRICS_MOCK_SONGS;

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? Number(process.argv[i + 1]) : d; };
const PORT = arg('--port', 1025);
const STEP = arg('--step-ms', 2500);
const ARRANGED = process.argv.includes('--arrangement');

// flat slide list (groups in order) and the arrangement's order of flat indexes
const flatSlides = (s) => s.presentation.groups.flatMap((g) => g.slides.map((sl) => ({ ...sl, group: g.name })));
const arrangement = (s) => flatSlides(s).map((_, i) => i).filter((i) => !ARRANGED || !/^title$/i.test(flatSlides(s)[i].group));

let song = 0, step = 0, cleared = false;
const subscribers = new Set();
const pres = () => songs[song].presentation;
const active = () => ({ presentation: cleared ? null : pres() });
const liveFlat = () => songs[song].script[step];
// ProPresenter's number counts the arrangement (a slide outside it is reported by its nearest earlier one)
const arrIndex = () => { const a = arrangement(songs[song]); let k = 0; a.forEach((f, i) => { if (f <= liveFlat()) k = i; }); return k; };
const slideIndex = () => ({
  presentation_index: cleared ? null : { index: arrIndex(), presentation_id: pres().id },
});
const statusSlide = () => {
  if (cleared) return { current: { text: '', notes: '', uuid: '' }, next: { text: '', notes: '', uuid: '' } };
  const all = flatSlides(songs[song]), a = arrangement(songs[song]);
  const cur = all[liveFlat()], nxt = all[a[arrIndex() + 1]];
  return { current: { text: cur.text, notes: '', uuid: 'cur' }, next: { text: nxt ? nxt.text : '', notes: '', uuid: 'next' } };
};

function broadcast(url, data) {
  for (const s of subscribers) if (s.urls.has(url)) s.res.write(JSON.stringify({ url, data }) + '\r\n\r\n');
}

setInterval(() => {
  const changedSong = step >= songs[song].script.length - 1;
  if (changedSong) { song = (song + 1) % songs.length; step = 0; } else step++;
  console.log(`slide -> ${pres().id.name} #${liveFlat()} (reported as ${arrIndex()})`);
  if (changedSong) broadcast('presentation/active', active());
  broadcast('presentation/slide_index', slideIndex());
}, STEP);

const json = (res, obj) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (req.method === 'GET' && p === '/version')
    return json(res, { name: 'Fake ProPresenter', platform: 'mac', os_version: '0', host_description: 'ProPresenter 7 (fake)', api_version: 'v1' });
  if (req.method === 'GET' && p === '/v1/presentation/active') return json(res, active());
  if (req.method === 'GET' && p === '/v1/presentation/slide_index') return json(res, slideIndex());
  if (req.method === 'GET' && p === '/v1/status/slide') return json(res, statusSlide());
  const m = p.match(/^\/v1\/presentation\/([^/]+)$/);
  if (req.method === 'GET' && m) {
    const s = songs.find((x) => x.presentation.id.uuid === decodeURIComponent(m[1]));
    if (!s) { res.writeHead(404); return res.end(); }
    return json(res, s.presentation);
  }
  if (req.method === 'POST' && p === '/v1/status/updates') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let urls = [];
      try { urls = JSON.parse(body); } catch { res.writeHead(400); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json', 'transfer-encoding': 'chunked' });
      const sub = { res, urls: new Set(urls) };
      subscribers.add(sub);
      // send current state immediately, like chunked endpoints do
      if (sub.urls.has('presentation/active')) res.write(JSON.stringify({ url: 'presentation/active', data: active() }) + '\r\n\r\n');
      if (sub.urls.has('presentation/slide_index')) res.write(JSON.stringify({ url: 'presentation/slide_index', data: slideIndex() }) + '\r\n\r\n');
      res.on('close', () => subscribers.delete(sub));
    });
    return;
  }
  res.writeHead(404); res.end();
}).listen(PORT, () => console.log(`Fake ProPresenter API on http://127.0.0.1:${PORT}`));
