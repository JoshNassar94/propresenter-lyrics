// Reads the pixels of a D3D11 shared texture (the GPU texture Chromium hands over in shared-texture
// mode on Windows). Direct3D 11's COM API, called through koffi: a COM object starts with a pointer
// to its table of functions, so each method is called by its position in that table (d3d11.h order).
//
// The texture can't be read directly: the GPU copies it into a "staging" texture the CPU may read.

const koffi = require('koffi');

const d3d11 = koffi.load('d3d11.dll');
const memcpy = koffi.load('msvcrt.dll').func('void *memcpy(void *dst, uintptr_t src, size_t n)');

koffi.struct('D3D11_TEXTURE2D_DESC', {
  Width: 'uint32_t', Height: 'uint32_t', MipLevels: 'uint32_t', ArraySize: 'uint32_t', Format: 'uint32_t',
  SampleCount: 'uint32_t', SampleQuality: 'uint32_t',
  Usage: 'uint32_t', BindFlags: 'uint32_t', CPUAccessFlags: 'uint32_t', MiscFlags: 'uint32_t',
});
koffi.struct('D3D11_MAPPED_SUBRESOURCE', { pData: 'uintptr_t', RowPitch: 'uint32_t', DepthPitch: 'uint32_t' });

const D3D11CreateDevice = d3d11.func('int32_t D3D11CreateDevice(void *adapter, int32_t driverType, void *software, uint32_t flags, const uint32_t *levels, uint32_t levelCount, uint32_t sdkVersion, _Out_ void **device, _Out_ uint32_t *level, _Out_ void **context)');
const DRIVER_TYPE_HARDWARE = 1, CREATE_DEVICE_BGRA_SUPPORT = 0x20, SDK_VERSION = 7;
const FEATURE_LEVEL_11_1 = 0xb100, FEATURE_LEVEL_11_0 = 0xb000;
const USAGE_STAGING = 3, CPU_ACCESS_READ = 0x20000, MAP_READ = 1;

// method(position, signature) -> (object, ...args) => result
function method(position, signature) {
  const type = koffi.proto(signature);
  return (object, ...args) => {
    const table = koffi.decode(object, 'void *');
    return koffi.call(koffi.decode(table, position * koffi.sizeof('void *'), 'void *'), type, object, ...args);
  };
}
const QueryInterface = method(0, 'int32_t D3dQueryInterface(void *self, const uint8_t *iid, _Out_ void **out)');
const Release = method(2, 'uint32_t D3dRelease(void *self)');
const CreateTexture2D = method(5, 'int32_t D3dCreateTexture2D(void *device, const D3D11_TEXTURE2D_DESC *desc, void *initial, _Out_ void **texture)');
const OpenSharedResource1 = method(48, 'int32_t D3dOpenSharedResource1(void *device1, uintptr_t handle, const uint8_t *iid, _Out_ void **resource)');
const GetDesc = method(10, 'void D3dGetDesc(void *texture, _Out_ D3D11_TEXTURE2D_DESC *desc)');
const Map_ = method(14, 'int32_t D3dMap(void *context, void *resource, uint32_t subresource, uint32_t mapType, uint32_t flags, _Out_ D3D11_MAPPED_SUBRESOURCE *mapped)');
const Unmap = method(15, 'void D3dUnmap(void *context, void *resource, uint32_t subresource)');
const CopyResource = method(47, 'void D3dCopyResource(void *context, void *dst, void *src)');

// Interface ids, in memory order.
const iid = (s) => {
  const h = s.replace(/-/g, '');
  const b = Buffer.from(h, 'hex');
  return Buffer.concat([b.subarray(0, 4).reverse(), b.subarray(4, 6).reverse(), b.subarray(6, 8).reverse(), b.subarray(8)]);
};
const IID_ID3D11Device1 = iid('a04bfb29-08ef-43d6-a49c-a9bdbdcbe686');
const IID_ID3D11Texture2D = iid('6f15aaf2-d208-4e89-9ab4-489535d34f9c');

function check(hr, what) {
  if (hr < 0) throw new Error(`${what} failed: 0x${(hr >>> 0).toString(16)}`);
}

let device = null, device1 = null, context = null;
function open() {
  const dev = [null], ctx = [null], level = [0];
  check(D3D11CreateDevice(null, DRIVER_TYPE_HARDWARE, null, CREATE_DEVICE_BGRA_SUPPORT, [FEATURE_LEVEL_11_1, FEATURE_LEVEL_11_0], 2, SDK_VERSION, dev, level, ctx), 'D3D11CreateDevice');
  const dev1 = [null];
  check(QueryInterface(dev[0], IID_ID3D11Device1, dev1), 'ID3D11Device1');
  device = dev[0]; context = ctx[0]; device1 = dev1[0];
}

let staging = null, stagingKey = '';
function stagingFor(desc) {
  const key = `${desc.Width}x${desc.Height}/${desc.Format}`;
  if (key === stagingKey) return staging;
  if (staging) Release(staging);
  staging = null; stagingKey = '';
  const out = [null];
  check(CreateTexture2D(device, {
    Width: desc.Width, Height: desc.Height, MipLevels: 1, ArraySize: 1, Format: desc.Format, SampleCount: 1, SampleQuality: 0,
    Usage: USAGE_STAGING, BindFlags: 0, CPUAccessFlags: CPU_ACCESS_READ, MiscFlags: 0,
  }, null, out), 'CreateTexture2D');
  staging = out[0]; stagingKey = key;
  return staging;
}

// handle: the Buffer Electron gives as textureInfo.handle.ntHandle (it holds the HANDLE; Electron
// closes it). Copies a width x height region of 4-byte pixels into dest (tightly packed). Returns
// false if the texture is smaller than asked; throws if Direct3D refuses.
function copySurface(handle, dest, width, height) {
  if (!device) open();
  const tex = [null];
  check(OpenSharedResource1(device1, handle.readBigUInt64LE(0), IID_ID3D11Texture2D, tex), 'OpenSharedResource1');
  try {
    const desc = {};
    GetDesc(tex[0], desc);
    if (desc.Width < width || desc.Height < height) return false;
    const target = stagingFor(desc);
    CopyResource(context, target, tex[0]);
    const m = {};
    check(Map_(context, target, 0, MAP_READ, 0, m), 'Map');   // waits until the GPU has finished the copy
    try {
      const rowBytes = width * 4, base = BigInt(m.pData), stride = BigInt(m.RowPitch);
      if (m.RowPitch === rowBytes) memcpy(dest, base, rowBytes * height);
      else for (let y = 0; y < height; y++) memcpy(dest.subarray(y * rowBytes, (y + 1) * rowBytes), base + BigInt(y) * stride, rowBytes);
    } finally {
      Unmap(context, target, 0);
    }
    return true;
  } finally {
    Release(tex[0]);
  }
}

module.exports = { copySurface };
