import { bitAt, bitCount, cutAt, geometry } from './mesh.js'
import { brush } from './project.js'

// A partial bit is the intersection of its unit box and its cut planes.
// Move the planes with the cell, including the bore or any later carving.
// No bit outside the sample is ever added, even if a plane extends past it.
export function sampleCell(bits, from, to) {
  const moved = new Map()
  function translate(cut) {
    if (!cut) return cut
    if (!moved.has(cut)) {
      const copy = cut.holes
        ? { solid: translate(cut.solid), holes: cut.holes.map(translate) }
        : cut.map((v, i) => (i < 3 ? v - from[i] + to[i] : v))
      moved.set(cut, copy)
    }
    return moved.get(cut)
  }
  return (i, j, k) => {
    const x = from[0] + i,
      y = from[1] + j,
      z = from[2] + k
    // null skips empty space, undefined means a full bit.
    if (bitAt(bits, x, y, z) == null) return null
    return translate(cutAt(bits, x, y, z))
  }
}

export function pickShape(
  bits,
  cell,
  size,
  base = cell.map((v) => Math.floor(v / size) * size),
) {
  if (bitAt(bits, ...cell) == null) return
  const origin = [0, 0, 0]
  const copy = brush(new Map(), origin, size, 0xffffff, 'Place', null, {
    sample: sampleCell(bits, base, origin),
  })
  if (!copy.size) return
  if (!copy.cuts && bitCount(copy) === size ** 3) return { bits: copy }
  const scale = 1 / size
  const mesh = geometry(copy)
    .scale(scale, scale, scale)
    .translate(-0.5, -0.5, -0.5)
  return { bits: copy, mesh }
}
