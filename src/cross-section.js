import { cylinderSpec } from './cylinder.js'
import { brush } from './project.js'
import { geometry } from './mesh.js'

// Build only a single unit layer. The real brush scales the same cross section
// in all directions. This keeps the previews cheap even at a 16-bit step.
export function sectionBits(diameter, profile, omit = [], axis = 1) {
  const cylinder = cylinderSpec(1, diameter, axis, profile, 1, omit)
  return brush(new Map(), [0, 0, 0], 1, 0xffffff, 'Place', null, {
    extent: cylinder.dims,
    cylinder,
  })
}
export function hasSection({ diameter, params, skip }) {
  return (
    sectionBits(
      diameter,
      params[3],
      [...skip].map((n) => [Math.floor(n / diameter), n % diameter]),
    ).size > 0
  )
}
// Measure the remaining cap once per edit. Whole rows can be cut away
// from a sideways stamp, moving the contact surface inside its original box.
const masks = new WeakMap()
export function sectionInsets({ diameter, profile, omit }) {
  const cached = masks.get(omit)
  if (cached?.diameter === diameter && cached.profile === profile)
    return cached.insets
  const points = sectionPreview(diameter, profile, omit).triangles.flat()
  const insets = [0, 1].map((i) => {
    const values = points.map((p) => p[i])
    return [Math.min(...values), diameter - Math.max(...values)]
  })
  masks.set(omit, { diameter, profile, insets })
  return insets
}
export function sectionMesh(round) {
  const { diameter, axis, profile, omit, length } = round
  const mesh = geometry(sectionBits(diameter, profile, omit, axis), true)
  const scale = [1, 1, 1]
  scale[axis] = length
  mesh.scale(...scale)
  mesh.center()
  return mesh
}
export function sectionPreview(diameter, profile, omit) {
  const bits = sectionBits(diameter, profile, omit)
  const mesh = geometry(bits, true)
  const { position, normal } = mesh.attributes
  const triangles = []
  for (let i = 0; i < position.count; i += 3)
    if (normal.getY(i) > 0.999)
      triangles.push(
        [0, 1, 2].map((j) => [position.getX(i + j), position.getZ(i + j)]),
      )
  mesh.dispose()
  return { bits, triangles, count: position.count / 3 }
}
