import { z } from 'zod'
import { group, anchor, liveBits, groupCells, brush } from './project.js'
import { bitAt, bitCount, cutAt, BLOCK, unpack, EMPTY } from './mesh.js'
import { cornerOffset, rotateWedge } from './ramp.js'

const vector = z.array(z.number().min(-1000000).max(1000000)).length(3)
const at = z
  .array(z.int().min(-64000).max(63999))
  .length(3)
  .describe('Local minimum XYZ corner, in bits. Y is up.')
const positive = z.array(z.int().min(1).max(128000)).length(3)
const name = z.string().trim().min(1).max(100)
const ref = z
  .union([name, z.int().min(0).max(255)])
  .describe('Exact unique name or zero-based group index from inspect.')
const target = { group: ref.optional() }
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/)
const piece = {
  ...target,
  at,
  shape: z.enum(['cube', 'wedge', 'corner_wedge']),
  size: z
    .union([1, 2, 4, 8, 16].map((n) => z.literal(n)))
    .optional()
    .describe('Edge in bits. Default 16.'),
  rotation: z
    .array(z.int().multipleOf(90).min(-3600).max(3600))
    .length(3)
    .optional()
    .describe(
      'Local X, Y, Z turns in degrees, applied in order like editor keys X, R, Z.',
    ),
  color: color.optional(),
  replace: z
    .boolean()
    .optional()
    .describe(
      'Explicitly overwrite the box including the empty portion of every wedge. Default false.',
    ),
}
const region = {
  ...target,
  at,
  extent: positive.describe('Width, height and depth in bits.'),
}
export const commandSchema = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('group.create'),
    name,
    position: vector.optional(),
  }),
  z.strictObject({ op: z.literal('group.select'), group: ref }),
  z.strictObject({ op: z.literal('group.delete'), group: ref }),
  z.strictObject({
    op: z.literal('group.anchor'),
    ...target,
    at: vector.describe('Local pivot in bits. Preserves world geometry.'),
  }),
  z.strictObject({
    op: z.literal('group.move'),
    ...target,
    position: vector.describe('Absolute world position of the anchor in bits.'),
  }),
  z.strictObject({
    op: z.literal('group.rotate'),
    ...target,
    rotation: vector.describe(
      'Absolute XYZ Euler angles in degrees around the anchor.',
    ),
  }),
  z.strictObject({ op: z.literal('place'), ...piece }),
  z.strictObject({
    op: z.literal('fill'),
    ...piece,
    count: positive.describe(
      'Repetitions of the selected piece along X,Y,Z, not bit dimensions.',
    ),
  }),
  z.strictObject({ op: z.literal('delete'), ...region }),
  z.strictObject({ op: z.literal('paint'), ...region, color }),
])
export const batchSchema = z.array(commandSchema).min(1).max(512)
export const example = [
  { op: 'group.create', name: 'Gate', position: [32, 0, 0] },
  {
    op: 'fill',
    shape: 'cube',
    at: [0, 0, 0],
    size: 8,
    count: [5, 3, 1],
    color: '#A3B5D8',
  },
  { op: 'delete', at: [8, 0, 0], extent: [24, 16, 8] },
  {
    op: 'fill',
    shape: 'wedge',
    at: [8, 24, 0],
    size: 8,
    count: [3, 1, 1],
    rotation: [0, 90, 0],
    color: '#EF8797',
  },
  {
    op: 'place',
    shape: 'corner_wedge',
    at: [0, 24, 0],
    size: 8,
    rotation: [0, 180, 0],
    color: '#FFBC88',
  },
  {
    op: 'place',
    shape: 'corner_wedge',
    at: [32, 24, 0],
    size: 8,
    rotation: [0, 90, 0],
    color: '#FFBC88',
  },
  { op: 'group.anchor', at: [20, 0, 4] },
  { op: 'group.rotate', rotation: [0, 30, 0] },
]

function lookup(groups, ref, active) {
  if (ref === undefined) return active
  if (typeof ref === 'number') {
    if (!groups[ref]) throw Error('Unknown group index ' + ref)
    return ref
  }
  const i = groups.findIndex((g) => g.name === ref)
  if (i < 0) throw Error('Unknown group ' + ref)
  if (groups.some((g, j) => i !== j && g.name === ref))
    throw Error('Ambiguous group name. Use its index.')
  return i
}
const zero = () => [0, 0, 0]
function orient(c) {
  if (c.shape === 'cube') return null
  let id = c.shape === 'corner_wedge' ? cornerOffset : 0
  for (const [axis, degrees] of (c.rotation ?? zero()).entries()) {
    const turns = (((degrees / 90) % 4) + 4) % 4
    for (let j = 0; j < turns; j++) id = rotateWedge(id, axis)
  }
  return id
}

function applyBrush(g, c, budget) {
  const map = liveBits(g),
    size = c.size ?? BLOCK
  const place = c.op === 'place' || c.op === 'fill'
  const count = c.count ?? [1, 1, 1]
  const extent = c.extent ?? count.map((n) => n * size)
  if (c.at.some((v, i) => v + extent[i] > 64000))
    throw Error('Region extends beyond the project grid')
  const volume = extent.reduce((a, b) => a * b)
  if ((budget.visits += volume) > 2097152)
    throw Error('More than 2,097,152 bit visits. Split the batch.')
  const direction = place ? orient(c) : null
  if (direction != null && (budget.wedges += volume / size ** 3) > 8192)
    throw Error('More than 8,192 wedge tiles. Split the batch.')
  const mode = place ? 'Place' : c.op === 'delete' ? 'Carve' : 'Paint'
  const tint = parseInt((c.color ?? '#e1dbd6').slice(1), 16)
  const bits = brush(map, c.at, size, tint, mode, null, {
    extent,
    direction,
    replace: c.replace === true,
  })
  if (bits === map) return g
  return g.surface
    ? { ...g, build: bits.size ? bits : undefined }
    : { ...g, bits }
}

export function execute(snapshot, input) {
  const parsed = batchSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0],
      [n, ...path] = issue.path
    const label =
      n == null
        ? 'Batch'
        : 'Command ' + (n + 1) + (path.length ? ' · ' + path.join('.') : '')
    throw Error(label + ' — ' + issue.message)
  }
  const groups = snapshot.doc.groups.slice()
  let active = snapshot.active
  const budget = { visits: 0, wedges: 0 }
  for (const [n, c] of parsed.data.entries()) {
    try {
      if (c.op === 'group.create') {
        if (groups.length >= 256) throw Error('Group limit reached')
        if (groups.some((g) => g.name === c.name))
          throw Error('Group already exists: ' + c.name)
        active =
          groups.push({ ...group(c.name), position: c.position ?? zero() }) - 1
        continue
      }
      const i = lookup(groups, c.group, active),
        g = groups[i]
      if (c.op === 'group.select') {
        active = i
        continue
      }
      if (g.locked) throw Error('Group is locked: ' + g.name)
      switch (c.op) {
        case 'group.delete':
          if (groups.length === 1)
            throw Error('Create another group before deleting the last group')
          groups.splice(i, 1)
          if (active > i) active--
          active = Math.min(active, groups.length - 1)
          break
        case 'group.anchor':
          groups[i] = anchor(g, c.at)
          if (groups[i].position.some((v) => Math.abs(v) >= 1e7))
            throw Error('Anchor outside project range')
          break
        case 'group.rotate':
          groups[i] = { ...g, rotation: c.rotation }
          break
        case 'group.move':
          groups[i] = { ...g, position: c.position }
          break
        default:
          groups[i] = applyBrush(g, c, budget)
          if (groups.reduce((sum, item) => sum + groupCells(item), 0) > 2000000)
            throw Error('Project limit reached')
      }
    } catch (e) {
      throw Error('Command ' + (n + 1) + ' (' + c.op + ') — ' + e.message)
    }
  }
  return { doc: { ...snapshot.doc, groups }, active }
}

// Report occupied local bit bounds so agents can attach a piece at maxExclusive.
const boundsCache = new WeakMap()
function bounds(bits) {
  if (!bits.size) return null
  if (boundsCache.has(bits)) return boundsCache.get(bits)
  const min = [Infinity, Infinity, Infinity],
    maxExclusive = min.map((x) => -x)
  for (const [id, cell] of bits) {
    const pos = unpack(id)
    const mixed = Array.isArray(cell)
    for (let i = 0; i < (mixed ? 8 : 1); i++) {
      if (mixed && cell[i] === EMPTY) continue
      for (let axis = 0; axis < 3; axis++) {
        const value = pos[axis] * 2 + ((i >> axis) & 1)
        min[axis] = Math.min(min[axis], value)
        maxExclusive[axis] = Math.max(
          maxExclusive[axis],
          value + (mixed ? 1 : 2),
        )
      }
    }
  }
  const result = { min, maxExclusive }
  boundsCache.set(bits, result)
  return result
}

export const inspectSchema = z.strictObject({
  ...target,
  points: z.array(at).max(256).optional(),
})
export function describe({ doc, active }, query = {}) {
  const { group: target, points } = inspectSchema.parse(query)
  const index = lookup(doc.groups, target, active)
  const map = liveBits(doc.groups[index])
  return {
    name: doc.name,
    active,
    bitsPerBlock: BLOCK,
    groups: doc.groups.map((g, index) => ({
      index,
      name: g.name,
      locked: !!g.locked,
      visible: g.visible,
      position: g.position,
      anchor: g.pivot,
      rotation: g.rotation,
      bits: bitCount(liveBits(g)),
      bounds: bounds(liveBits(g)),
      meshFaces: g.surface?.faces.length ?? 0,
    })),
    ...(points
      ? {
          sampleGroup: index,
          samples: points.map((at) => {
            const tint = bitAt(map, ...at),
              cut = cutAt(map, ...at)
            return {
              at,
              color:
                tint == null ? null : '#' + tint.toString(16).padStart(6, '0'),
              ...(cut
                ? {
                    shape: cut[5] >= cornerOffset ? 'corner_wedge' : 'wedge',
                    origin: cut.slice(0, 3),
                    orientation: cut[5],
                  }
                : {}),
            }
          }),
        }
      : {}),
  }
}
