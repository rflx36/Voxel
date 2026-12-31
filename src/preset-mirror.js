import { key, unpack } from './mesh.js'
import { cornerRun, dimensions, isClip, orientations, rampPlanes } from './ramp.js'
import { BORE, isCylinder } from './cylinder.js'
import { cutTransform } from './pick-shape.js'

// A reflection reverses handedness. For a corner, exchange its two runs
// so that the implied second slope still points downhill on the right side.
function mirrorCut(cut, axis) {
  const next = cut.slice()
  next[axis] = -cut[axis] - dimensions(cut)[axis]
  if (Math.abs(next[axis]) > 64000) throw Error('Mirrored cut outside the grid')
  if (isClip(cut)) {
    next[4] = cut[4].map((plane) => {
      const p = plane.slice()
      p[axis] = -p[axis] || 0
      p[3] -= plane[axis]
      return p
    })
  } else if (isCylinder(cut)) {
    if (cut[8] >= 0) {
      const planes = rampPlanes([...cut.slice(0, 8), BORE])
      const n = planes[cut[8]].normal.slice()
      n[axis] = -n[axis]
      next[8] = planes.findIndex(({ normal }) =>
        normal.every((v, i) => Math.abs(v - n[i]) < 1e-7),
      )
      if (next[8] < 0) throw Error('Cannot mirror this pipe boundary')
    }
  } else {
    const o = orientations[cut[5]]
    const { run, way } = o.corner ? cornerRun(o) : o
    const rise = o.axis === axis ? -o.sign : o.sign
    const downhill = run === axis ? -way : way
    next[5] = orientations.findIndex((v) =>
      v.axis === o.axis && v.sign === rise && v.run === run &&
      v.way === downhill && v.corner === o.corner,
    )
    if (o.corner && cut.length === 8) {
      next[6] = cut[7]
      next[7] = cut[6]
    }
  }
  return next
}

// Reflect [x, x+1] to [-x-1, -x]. Packed 2x2x2 cells stay packed,
// with just one subcell address bit flipped, even at negative coordinates.
function mirrorBits(bits, axis) {
  if (!bits?.size) return bits
  const mask = 1 << axis
  const mirrorId = (id) => {
    const p = unpack(id)
    p[axis] = -1 - p[axis]
    if (Math.abs(p[axis]) > 32000) throw Error('Mirrored bits outside the grid')
    return key(...p)
  }
  const out = new Map()
  for (const [id, cell] of bits)
    out.set(mirrorId(id), Array.isArray(cell) ? cell.map((_, i) => cell[i ^ mask]) : cell)
  if (bits.cuts) {
    out.cuts = new Map()
    const reflect = cutTransform((r) => mirrorCut(r, axis))
    for (const [id, cut] of bits.cuts) {
      const slot = (id & 7) ^ mask
      out.cuts.set(mirrorId(Math.floor(id / 8)) * 8 + slot, reflect(cut))
    }
  }
  return out
}

function reverseFace(face) {
  // Swap the last two corners, including both checker and paint UV pairs.
  const f = [face[0], face[2], face[1], ...face.slice(3)]
  for (const i of face.length === 17 ? [6, 7, 13, 14] : [6, 7]) {
    f[i] = face[i + 2]
    f[i + 2] = face[i]
  }
  return f
}

export function mirrorGroups(groups, axis) {
  if (axis == null) return groups
  const reflect = (p) => p.map((v, i) => i === axis ? -v || 0 : v)
  return groups.map((g, i) => ({
    ...g,
    bits: mirrorBits(g.bits, axis),
    build: mirrorBits(g.build, axis),
    pivot: reflect(g.pivot),
    position: i ? reflect(g.position) : g.position,
    // Keep the equipped frame. For every child, S R S negates the
    // two Euler angles perpendicular to the reflection axis.
    rotation: i ? g.rotation.map((v, j) => j === axis ? v : -v || 0) : g.rotation,
    surface: g.surface && {
      ...g.surface,
      points: g.surface.points.map(reflect),
      faces: g.surface.faces.map(reverseFace),
    },
  }))
}
