import {
  DataTexture,
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three'

export const CHECKER = 0
export const CLAY_WIRE = 5
export const modeNames = [
  'Checker',
  'Shaded',
  'Flat color',
  'Clay',
  'Wireframe',
  'Clay + Wire',
]

// One repeat spans two bits. The mip chain filters subpixel checks in distant views.
const side = 8
const pixels = new Uint8Array(side * side * 4)
for (let y = 0; y < side; y++) {
  for (let x = 0; x < side; x++) {
    const light = x < side / 2 === y < side / 2
    const value = light ? 255 : 0
    pixels.set([value, value, value, 255], (y * side + x) * 4)
  }
}
export const checker = new DataTexture(pixels, side, side)
checker.name = 'One-bit checker'
checker.wrapS = checker.wrapT = RepeatWrapping
checker.colorSpace = SRGBColorSpace
checker.magFilter = NearestFilter
checker.minFilter = LinearMipmapLinearFilter
checker.generateMipmaps = true
checker.needsUpdate = true

// Project the two axes tangent to the face. Shift odd layers by half a
// repeat so each bit has the same shade on all its exposed sides.
export function checkerUV(p, axis, sign, out) {
  const layer = p[axis] - (sign > 0 ? 1 : 0)
  out.push((p[(axis + 1) % 3] + (layer & 1)) / 2, p[(axis + 2) % 3] / 2)
}

// Placement ghosts and held blocks use unit cubes, unlike the editable meshes.
export function mapBrush(cube, size, parity = 0) {
  if (cube.userData.size === size && cube.userData.parity === parity) return
  const { position, normal, uv } = cube.attributes
  const coords = []
  for (let i = 0; i < position.count; i++) {
    const p = [],
      n = []
    for (let j = 0; j < 3; j++) {
      p.push((position.getComponent(i, j) + 0.5) * size)
      n.push(normal.getComponent(i, j))
    }
    const axis = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)))
    checkerUV(p, axis, n[axis], coords)
    coords[2 * i] += parity / 2
  }
  uv.array.set(coords)
  uv.needsUpdate = true
  Object.assign(cube.userData, { size, parity })
}
