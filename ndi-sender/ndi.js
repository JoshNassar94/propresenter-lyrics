// Minimal NDI sender, calling the NDI runtime (libndi.dylib, or Processing.NDI.Lib.x64.dll on
// Windows) directly through koffi. No native module to compile, so it keeps working across Electron upgrades.
//
// Only the handful of NDI calls we need: create a sender, send BGRA video frames, count receivers.

const koffi = require('koffi');
const { findNdiLib } = require('./ndi-lib');

const libPath = findNdiLib();
const lib = koffi.load(libPath);

const SendCreate = koffi.struct('NDIlib_send_create_t', {
  p_ndi_name: 'const char *',
  p_groups: 'const char *',
  clock_video: 'bool',
  clock_audio: 'bool',
});

const VideoFrame = koffi.struct('NDIlib_video_frame_v2_t', {
  xres: 'int',
  yres: 'int',
  FourCC: 'uint32_t',
  frame_rate_N: 'int',
  frame_rate_D: 'int',
  picture_aspect_ratio: 'float',
  frame_format_type: 'int',
  timecode: 'int64_t',
  p_data: 'uint8_t *',
  line_stride_in_bytes: 'int',
  p_metadata: 'const char *',
  timestamp: 'int64_t',
});

const NDIlib_initialize = lib.func('bool NDIlib_initialize()');
const NDIlib_version = lib.func('const char *NDIlib_version()');
const NDIlib_send_create = lib.func('void *NDIlib_send_create(const NDIlib_send_create_t *p_create_settings)');
const NDIlib_send_destroy = lib.func('void NDIlib_send_destroy(void *p_instance)');
const NDIlib_send_send_video_v2 = lib.func('void NDIlib_send_send_video_v2(void *p_instance, const NDIlib_video_frame_v2_t *p_video_data)');
const NDIlib_send_get_no_connections = lib.func('int NDIlib_send_get_no_connections(void *p_instance, uint32_t timeout_in_ms)');

const Source = koffi.struct('NDIlib_source_t', { p_ndi_name: 'const char *', p_url_address: 'const char *' });
const FindCreate = koffi.struct('NDIlib_find_create_t', { show_local_sources: 'bool', p_groups: 'const char *', p_extra_ips: 'const char *' });
const NDIlib_find_create_v2 = lib.func('void *NDIlib_find_create_v2(const NDIlib_find_create_t *p_create_settings)');
const NDIlib_find_wait_for_sources = lib.func('bool NDIlib_find_wait_for_sources(void *p_instance, uint32_t timeout_in_ms)');
const NDIlib_find_get_current_sources = lib.func('const NDIlib_source_t *NDIlib_find_get_current_sources(void *p_instance, _Out_ uint32_t *p_no_sources)');
const NDIlib_find_destroy = lib.func('void NDIlib_find_destroy(void *p_instance)');

// Names of the NDI sources visible on the network, e.g. "MACHINE (Lyrics)". Blocks up to waitMs.
function listSources(waitMs = 1500) {
  NDIlib_initialize();
  const finder = NDIlib_find_create_v2({ show_local_sources: true, p_groups: null, p_extra_ips: null });
  try {
    const end = Date.now() + waitMs;
    while (Date.now() < end && NDIlib_find_wait_for_sources(finder, Math.max(1, end - Date.now())));
    const n = [0];
    const ptr = NDIlib_find_get_current_sources(finder, n);
    return n[0] ? koffi.decode(ptr, koffi.array('NDIlib_source_t', n[0])).map((s) => s.p_ndi_name) : [];
  } finally {
    NDIlib_find_destroy(finder);
  }
}

const fourcc = (s) => s.charCodeAt(0) | (s.charCodeAt(1) << 8) | (s.charCodeAt(2) << 16) | (s.charCodeAt(3) << 24);
const FOURCC_BGRA = fourcc('BGRA') >>> 0;
const FRAME_FORMAT_PROGRESSIVE = 1;
const TIMECODE_SYNTHESIZE = 9223372036854775807n; // INT64_MAX: let NDI fill in the timecode

// Chromium hands us premultiplied alpha; NDI wants straight alpha. On macOS, Accelerate's vImage
// converts a 1080p frame in well under a millisecond.
function vImageUnpremultiply() {
  const accel = koffi.load('/System/Library/Frameworks/Accelerate.framework/Frameworks/vImage.framework/vImage');
  koffi.struct('vImage_Buffer', { data: 'uint8_t *', height: 'size_t', width: 'size_t', rowBytes: 'size_t' });
  const convert = accel.func('long vImageUnpremultiplyData_RGBA8888(const vImage_Buffer *src, const vImage_Buffer *dest, uint32_t flags)');
  return (buf, width, height) => {
    const b = { data: buf, height, width, rowBytes: width * 4 };
    const err = convert(b, b, 0);
    if (err) throw new Error('vImageUnpremultiplyData_RGBA8888 failed: ' + err);
  };
}

// Everywhere else, the same conversion in plain JavaScript: color = color * 255 / alpha, rounded.
// Fully clear and fully opaque pixels (most of a lyrics frame) need no work; the rest look the
// result up in a table with one 256-entry row per alpha value.
function jsUnpremultiply() {
  const table = new Uint8Array(256 * 256);
  for (let a = 1; a < 256; a++) for (let c = 0; c < 256; c++) table[(a << 8) | c] = Math.min(255, Math.floor((c * 255 + (a >> 1)) / a));
  return (buf, width, height) => {
    const px = new Uint32Array(buf.buffer, buf.byteOffset, width * height);   // 0xAARRGGBB
    for (let i = 0; i < px.length; i++) {
      const p = px[i];
      const a = p >>> 24;
      if (a === 0 || a === 255) continue;
      const row = a << 8;
      px[i] = (a << 24) | (table[row | ((p >>> 16) & 255)] << 16) | (table[row | ((p >>> 8) & 255)] << 8) | table[row | (p & 255)];
    }
  };
}

const unpremultiply = process.platform === 'darwin' ? vImageUnpremultiply() : jsUnpremultiply();

class NdiSender {
  // clockVideo: NDI paces the sends to the frame rate (each send blocks until the frame's slot).
  // Leave it off when the caller already sends on a steady clock of its own.
  constructor({ name, fps = 60, clockVideo = false }) {
    if (!NDIlib_initialize()) throw new Error('NDIlib_initialize failed (CPU not supported?)');
    this.fps = fps;
    this.instance = NDIlib_send_create({ p_ndi_name: name, p_groups: null, clock_video: clockVideo, clock_audio: false });
    if (!this.instance) throw new Error('NDIlib_send_create failed');
  }

  // Sends one BGRA (straight alpha) frame. Returns once NDI has taken the frame (and, with
  // clockVideo, once the next one is due), so the buffer can be reused straight away.
  sendVideo(buf, width, height) {
    NDIlib_send_send_video_v2(this.instance, {
      xres: width, yres: height, FourCC: FOURCC_BGRA,
      frame_rate_N: this.fps * 1000, frame_rate_D: 1000,
      picture_aspect_ratio: width / height, frame_format_type: FRAME_FORMAT_PROGRESSIVE,
      timecode: TIMECODE_SYNTHESIZE, p_data: buf, line_stride_in_bytes: width * 4,
      p_metadata: null, timestamp: 0n,
    });
  }

  connections() { return this.instance ? NDIlib_send_get_no_connections(this.instance, 0) : 0; }

  destroy() {
    if (this.instance) NDIlib_send_destroy(this.instance);
    this.instance = null;
  }
}

module.exports = { NdiSender, unpremultiply, listSources, ndiVersion: () => NDIlib_version(), libPath };
