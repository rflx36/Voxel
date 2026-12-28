// Minimal browser APIs for the Three.js binary exporter under node --test.
// The exporter writes raw RGBA DataTextures. Encode genuine PNG bytes to test
// the embedded colors and UV coordinates without a native canvas dependency.
import { crc32, deflateSync } from 'node:zlib'
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
globalThis.ImageData = class {
  constructor(data, width, height) {
    Object.assign(this, { data, width, height })
  }
}
function uint(n) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(n)
  return bytes
}
function chunk(name, bytes) {
  const data = Buffer.concat([Buffer.from(name), bytes])
  return Buffer.concat([uint(bytes.length), data, uint(crc32(data))])
}
globalThis.OffscreenCanvas = class {
  getContext() {
    return this
  }
  putImageData(image) {
    this.image = image
  }
  async convertToBlob({ type }) {
    if (type !== 'image/png') throw Error(type)
    const { data, width, height } = this.image
    const stride = width * 4
    const raw = Buffer.alloc((stride + 1) * height)
    for (let i = 0; i < height; i++)
      raw.set(data.subarray(i * stride, (i + 1) * stride), 1 + i * (stride + 1))
    return new Blob(
      [
        Buffer.from('89504e470d0a1a0a', 'hex'),
        chunk(
          'IHDR',
          Buffer.concat([
            uint(width),
            uint(height),
            Buffer.from([8, 6, 0, 0, 0]),
          ]),
        ),
        chunk('IDAT', deflateSync(raw)),
        chunk('IEND', Buffer.alloc(0)),
      ],
      { type },
    )
  }
}
