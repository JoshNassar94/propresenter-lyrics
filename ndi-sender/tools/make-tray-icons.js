// Draws the notification-area icons used on Windows (../icons/tray-*.ico) and the app's own (../icons/app.ico):
//
//   node tools/make-tray-icons.js
//
// The icons are already in the repo; run this only after changing the drawing. Each .ico holds one
// drawing per display scaling (100 % to 300 %), so Windows never has to stretch a small one.

const fs = require('node:fs');
const path = require('node:path');

const SIZES = [16, 20, 24, 32, 40, 48];
const APP_SIZES = [16, 24, 32, 48, 64, 128, 256];
const SS = 8;                                  // samples per pixel, each way
const WHITE = [255, 255, 255];

// Shapes are given on a 16x16 grid. Each is a rounded rectangle: x, y, width, height, radius.
const lyrics = [[3, 4, 7, 1.5, 0.75, 0.6], [3, 7, 10, 2, 1, 1], [3, 10.5, 7, 1.5, 0.75, 0.6]];
const bang = [[7, 3, 2, 6.5, 0.8, 1], [7, 11, 2, 2, 0.8, 1]];
const ICONS = {
  idle: { tile: [92, 104, 122], marks: lyrics },        // grey: nobody is receiving
  live: { tile: [22, 148, 72], marks: lyrics },         // green: ProPresenter is receiving
  error: { tile: [200, 88, 0], marks: bang },           // orange "!": the NDI name is in use
};

function inside([x, y, w, h, r], px, py) {
  if (px < x || px > x + w || py < y || py > y + h) return false;
  const dx = Math.max(x + r - px, 0, px - (x + w - r));
  const dy = Math.max(y + r - py, 0, py - (y + h - r));
  return dx * dx + dy * dy <= r * r;
}

// Returns straight-alpha BGRA, top row first.
function draw({ tile, marks }, size) {
  const out = Buffer.alloc(size * size * 4);
  // Whole-pixel edges keep the lines sharp at 16 px.
  const snapped = marks.map(([x, y, w, h, r, a]) => {
    const s = size / 16, x0 = Math.round(x * s), y0 = Math.round(y * s);
    return [x0, y0, Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), Math.min(r * s, Math.round(h * s) / 2), a];
  });
  const back = [0, 0, size, size, size * 0.2];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let cover = 0; const sum = [0, 0, 0];
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
      const px = x + (i + 0.5) / SS, py = y + (j + 0.5) / SS;
      if (!inside(back, px, py)) continue;
      cover++;
      const mark = snapped.find((m) => inside(m, px, py));
      const a = mark ? mark[5] : 0;
      for (let c = 0; c < 3; c++) sum[c] += tile[c] + (WHITE[c] - tile[c]) * a;
    }
    if (!cover) continue;
    const o = (y * size + x) * 4;
    out[o] = Math.round(sum[2] / cover);
    out[o + 1] = Math.round(sum[1] / cover);
    out[o + 2] = Math.round(sum[0] / cover);
    out[o + 3] = Math.round((cover / (SS * SS)) * 255);
  }
  return out;
}

// One .ico entry: BITMAPINFOHEADER, pixels bottom row first, then an all-zero 1-bit mask (the
// alpha channel does the masking).
function entry(pixels, size) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);            // pixels + mask
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const rows = [];
  for (let y = size - 1; y >= 0; y--) rows.push(pixels.subarray(y * size * 4, (y + 1) * size * 4));
  return Buffer.concat([header, ...rows, Buffer.alloc(Math.ceil(size / 32) * 4 * size)]);
}

function ico(icon, sizes = SIZES) {
  const images = sizes.map((s) => entry(draw(icon, s), s));
  const dir = Buffer.alloc(6 + 16 * images.length);
  dir.writeUInt16LE(1, 2);                     // type: icon
  dir.writeUInt16LE(images.length, 4);
  let offset = dir.length;
  images.forEach((img, i) => {
    const o = 6 + 16 * i;
    dir[o] = dir[o + 1] = sizes[i] & 255;   // 256 is written as 0
    dir.writeUInt16LE(1, o + 4);
    dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(img.length, o + 8);
    dir.writeUInt32LE(offset, o + 12);
    offset += img.length;
  });
  return Buffer.concat([dir, ...images]);
}

const outDir = path.join(__dirname, '..', 'icons');
fs.mkdirSync(outDir, { recursive: true });
for (const [name, icon] of Object.entries(ICONS)) {
  const file = path.join(outDir, `tray-${name}.ico`);
  fs.writeFileSync(file, ico(icon));
  console.log('wrote', file);
}
const appFile = path.join(outDir, 'app.ico');
fs.writeFileSync(appFile, ico({ tile: [38, 92, 190], marks: lyrics }, APP_SIZES));
console.log('wrote', appFile);
