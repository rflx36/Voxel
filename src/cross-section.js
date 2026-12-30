import { cylinderSpec, OUTER } from './cylinder.js'
import { brush } from './project.js'
import { geometry, bitAt } from './mesh.js'

// Preview just one logical layer. Convert the bore to cell units so that
// even a 1-bit wall on a 384-bit brush only needs a 24 by 24 preview.
export function sectionBits(
  diameter,
  profile,
  omit = [],
  axis = 1,
  size = 1,
  thickness = 0,
) {
  const cylinder = cylinderSpec(1, diameter, axis, profile, 1, omit)
  if (thickness) {
    cylinder.thickness = thickness / size
    cylinder.params.push(cylinder.thickness, OUTER)
  }
  return brush(new Map(), [0, 0, 0], 1, 0xffffff, 'Place', null, {
    extent: cylinder.dims,
    cylinder,
  })
}
export function hasSection({ diameter, params, skip, size, thickness }) {
  return (
    sectionBits(
      diameter,
      params[3],
      [...skip].map((n) => [Math.floor(n / diameter), n % diameter]),
      1,
      size,
      thickness,
    ).size > 0
  )
}
const masks = new WeakMap()
export function sectionInsets({ diameter, profile, omit, size, thickness }) {
  const cached = masks.get(omit)
  const key = [diameter, profile, size, thickness].join()
  if (cached?.key === key) return cached.insets
  const points = sectionPreview(
    diameter,
    profile,
    omit,
    size,
    thickness,
  ).triangles.flat()
  const insets = [0, 1].map((i) => {
    const values = points.map((p) => p[i])
    return [Math.min(...values), diameter - Math.max(...values)]
  })
  masks.set(omit, { key, insets })
  return insets
}
export function sectionMesh(round) {
  const {
    diameter,
    axis,
    profile,
    omit,
    length,
    size = 1,
    thickness = 0,
  } = round
  const mesh = geometry(
    sectionBits(diameter, profile, omit, axis, size, thickness),
    true,
  )
  const scale = [1, 1, 1]
  scale[axis] = length
  mesh.scale(...scale)
  // Keep the rotation axis at the original cap center even when a cut
  // removes an entire side of the cylinder.
  const center = [diameter / 2, diameter / 2, diameter / 2]
  center[axis] = length / 2
  mesh.translate(-center[0], -center[1], -center[2])
  return mesh
}
export function sectionPreview(
  diameter,
  profile,
  omit,
  size = 1,
  thickness = 0,
) {
  const bits = sectionBits(diameter, profile, omit, 1, size, thickness)
  const cells = new Set()
  for (let x = 0; x < diameter; x++)
    for (let z = 0; z < diameter; z++) {
      if (bitAt(bits, x, 0, z) != null) cells.add(x * diameter + z)
    }
  const mesh = geometry(bits, true)
  const { position, normal } = mesh.attributes
  const triangles = []
  for (let i = 0; i < position.count; i += 3)
    if (normal.getY(i) > 0.999)
      triangles.push(
        [0, 1, 2].map((j) => [position.getX(i + j), position.getZ(i + j)]),
      )
  mesh.dispose()
  return { bits, cells, triangles, count: position.count / 3 }
}
