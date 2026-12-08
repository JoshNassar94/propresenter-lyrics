// Reads the pixels of an IOSurface (the GPU texture Chromium hands over in shared-texture mode).
// macOS's IOSurface C API, called through koffi.

const koffi = require('koffi');

const io = koffi.load('/System/Library/Frameworks/IOSurface.framework/IOSurface');
const kIOSurfaceLockReadOnly = 1;

// IOSurfaceRef is a pointer; passing it as an integer keeps the calls simple.
const IOSurfaceLock = io.func('int IOSurfaceLock(uintptr_t buffer, uint32_t options, void *seed)');
const IOSurfaceUnlock = io.func('int IOSurfaceUnlock(uintptr_t buffer, uint32_t options, void *seed)');
const IOSurfaceGetBaseAddress = io.func('uintptr_t IOSurfaceGetBaseAddress(uintptr_t buffer)');
const IOSurfaceGetBytesPerRow = io.func('size_t IOSurfaceGetBytesPerRow(uintptr_t buffer)');
const IOSurfaceGetWidth = io.func('size_t IOSurfaceGetWidth(uintptr_t buffer)');
const IOSurfaceGetHeight = io.func('size_t IOSurfaceGetHeight(uintptr_t buffer)');

// Electron doesn't allow JS views onto native memory, so libc's memcpy copies the pixels straight
// from the surface into our (shared) buffer.
const libc = koffi.load('/usr/lib/libSystem.B.dylib');
const memcpy = libc.func('void *memcpy(void *dst, uintptr_t src, size_t n)');

// handle: the Buffer Electron gives as textureInfo.handle.ioSurface (it holds the IOSurfaceRef).
function surfaceRef(handle) {
  return handle.length >= 8 ? handle.readBigUInt64LE(0) : BigInt(handle.readUInt32LE(0));
}

// Copies a width x height region of 4-byte pixels into dest (tightly packed). Returns false if
// the surface couldn't be read or is smaller than asked.
function copySurface(handle, dest, width, height) {
  const ref = surfaceRef(handle);
  if (IOSurfaceGetWidth(ref) < width || IOSurfaceGetHeight(ref) < height) return false;
  if (IOSurfaceLock(ref, kIOSurfaceLockReadOnly, null) !== 0) return false;
  try {
    const stride = BigInt(IOSurfaceGetBytesPerRow(ref));
    const base = BigInt(IOSurfaceGetBaseAddress(ref));
    if (!base) return false;
    const rowBytes = width * 4;
    if (stride === BigInt(rowBytes)) memcpy(dest, base, rowBytes * height);
    else for (let y = 0; y < height; y++) memcpy(dest.subarray(y * rowBytes, (y + 1) * rowBytes), base + BigInt(y) * stride, rowBytes);
    return true;
  } finally {
    IOSurfaceUnlock(ref, kIOSurfaceLockReadOnly, null);
  }
}

module.exports = { copySurface };
