import { bitAt, bitCount, cutAt, geometry } from './mesh.js'
import { brush } from './project.js'
import { dimensions, rampPlanes, rotateWedge, isClip } from './ramp.js'
import { BORE, isCylinder } from './cylinder.js'

// A partial bit is the intersection of its unit box and its cut planes.
// Move the planes with the cell, including the bore or any later carving.
// No bit outside the sample is ever added, even if a plane extends past it.
export function cutTransform(transform) {
  const moved = new Map()
  return function apply(cut) {
    if (!cut) return cut
    if (!moved.has(cut)) {
      const copy = cut.holes
        ? { solid: apply(cut.solid), holes: cut.holes.map(apply) }
        : transform(cut)
      moved.set(cut, copy)
    }
    return moved.get(cut)
  }
}

export function sampleCell(bits, from, to) {
  const translate = cutTransform((cut) =>
    cut.map((v, i) => (i < 3 ? v - from[i] + to[i] : v)),
  )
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
  return fragment(copy, size)
}

function fragment(copy, size) {
  if (!copy.size) return
  if (!copy.cuts && bitCount(copy) === size ** 3) return { bits: copy }
  const scale = 1 / size
  const mesh = geometry(copy)
    .scale(scale, scale, scale)
    .translate(-0.5, -0.5, -0.5)
  return { bits: copy, mesh }
}

// In each turn the positive A axis goes to B, and B goes to negative A.
// R follows the editor's clockwise Y convention. Work entirely in the
// copied cell's local grid, including cut origins outside its bounds.
export function turnCuts(size, axis) {
  const a = axis === 1 ? 0 : (axis + 1) % 3
  const b = 3 - axis - a
  return cutTransform((r) => {
    const next = r.slice()
    next[a] = size - r[b] - dimensions(r)[b]
    next[b] = r[a]
    if (isClip(r)) {
      next[4] = r[4].map((q) => {
        const plane = q.slice()
        plane[a] = -q[b]
        plane[b] = q[a]
        plane[3] -= q[b]
        return plane
      })
      return next
    }
    if (!isCylinder(r)) {
      next[5] = rotateWedge(r[5], axis)
      return next
    }
    if (r[5] !== axis) next[5] = 3 - r[5] - axis
    // A carved pipe may store one particular strip of its rim. Find
    // that same boundary by its rotated inward-facing normal.
    if (r[8] >= 0) {
      const bore = (cut) => rampPlanes([...cut.slice(0, 8), BORE])
      const { normal } = bore(r)[r[8]]
      next[8] = bore(next).findIndex(
        ({ normal: n }) =>
          Math.abs(n[axis] - normal[axis]) < 1e-7 &&
          Math.abs(n[a] + normal[b]) < 1e-7 &&
          Math.abs(n[b] - normal[a]) < 1e-7,
      )
    }
    return next
  })
}

export function rotateCell(copy, size, axis) {
  if (!copy.mesh) return copy
  const a = axis === 1 ? 0 : (axis + 1) % 3
  const b = 3 - axis - a
  const rotate = turnCuts(size, axis)
  const bits = brush(new Map(), [0, 0, 0], size, 0xffffff, 'Place', null, {
    sample(i, j, k) {
      // Inverse-map the destination bit, then rotate its clipping planes.
      const p = [i, j, k]
      const oldA = p[b]
      p[b] = size - 1 - p[a]
      p[a] = oldA
      if (bitAt(copy.bits, ...p) == null) return null
      return rotate(cutAt(copy.bits, ...p))
    },
  })
  return fragment(bits, size)
}
