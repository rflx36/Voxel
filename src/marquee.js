import { bitAt, bitCount } from './mesh.js'
import { sampleCell } from './pick-shape.js'
import { anchor, brush, group, groupCells, liveBits } from './project.js'

// Sample only occupied bits. Reuse the shape copier to translate each shared
// clipping plane exactly once, including bores and later cuts.
function transfer(source, destination, { base, extent }, offset) {
  const to = base.map((v, i) => v + offset[i])
  if (
    to.some(
      (v, i) => !Number.isSafeInteger(v) || v < -64000 || v + extent[i] > 64000,
    )
  )
    throw Error('Selection outside the project grid')
  const result = brush(destination, to, 1, 0, 'Place', null, {
    extent,
    sample: sampleCell(source, base, to),
    replace: true,
    colorAt: (x, y, z) =>
      bitAt(source, x - offset[0], y - offset[1], z - offset[2]),
  })
  if (result === destination && offset.some(Boolean))
    throw Error('Cut outside the project grid')
  return result
}

export function selectRegion(groups, region) {
  const { index, base, extent } = region
  const g = groups[index]
  if (g.locked) throw Error('Unlock this group to edit it')
  const offset = [0, 0, 0]
  const bits = transfer(liveBits(g), new Map(), region, offset)
  if (!bits.size)
    throw Error('No editable voxels here · choose another To corner')
  const center = base.map((v, i) => v + extent[i] / 2)
  return {
    index,
    base,
    extent,
    center,
    bits,
    count: bitCount(bits),
    offset,
    action: '',
  }
}

export function suggestedName(groups, index) {
  const names = new Set(groups.map((g) => g.name.toLowerCase()))
  const stem = groups[index].name.slice(0, 90).trimEnd() + ' part'
  let name = stem
  for (let n = 2; names.has(name.toLowerCase()); n++) name = stem + ' ' + n
  return name
}

export function applyRegion(groups, selection, name) {
  const { index, base, extent, center, offset, bits, action } = selection
  const g = groups[index]
  if (g.locked) throw Error('Unlock this group to edit it')
  const next = groups.slice()
  let active = index
  let left = brush(liveBits(g), base, 1, 0, 'Carve', null, { extent })
  if (action === 'move') {
    if (!offset.some(Boolean)) throw Error('Move at least one bit')
    // Remove the source first so moves may overlap their own original area.
    left = transfer(bits, left, selection, offset)
  } else if (action === 'separate') {
    if (groups.length >= 256) throw Error('Group limit reached')
    if (!name?.trim() || name.trim().length > 100)
      throw Error('Enter a group name up to 100 characters')
    const part = group(name.trim(), bits, g.pivot)
    part.position = g.position
    part.rotation = g.rotation
    if (g.parent != null) part.parent = g.parent
    active = next.push(anchor(part, center)) - 1
  } else throw Error('Choose Move or Separate')
  next[index] = g.surface
    ? { ...g, build: left.size ? left : undefined }
    : { ...g, bits: left }
  if (next.reduce((total, item) => total + groupCells(item), 0) > 2000000)
    throw Error('Project limit reached')
  return { groups: next, active }
}
