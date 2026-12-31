import { Quaternion, Vector3, Matrix4 } from 'three'
import { hierarchy, worldPose, relativePose, vec, quat, degrees } from './hierarchy.js'
import { groupCells, hasGeometry, liveBits, save, load } from './project.js'
import { bitAt, key, unpack, EMPTY, subIndex, geometry } from './mesh.js'
import { readSurface, validSurface } from './surface.js'
import { cutTransform, turnCuts } from './pick-shape.js'
import { voxelize } from './voxelize.js'

export const policies = ['Block overlap', 'Fill empty', 'Replace']
export function snapshot(groups, index) {
  const map = new Map(),
    branch = []
  for (const i of hierarchy(groups).order) {
    const g = groups[i]
    if (i !== index && !map.has(g.parent)) continue
    const next = { ...g, parent: map.get(g.parent) }
    if (i === index) {
      next.rotation = worldPose(groups, i).rotation
      next.position = [0, 0, 0]
      next.visible = true
    }
    map.set(i, branch.push(next) - 1)
  }
  if (!branch.some(hasGeometry))
    throw Error('Build something in this group first')
  const name = branch[0].name
  return { name, data: save({ name, groups: branch }, 0) }
}

export function openSnapshot(entry) {
  return { ...entry, groups: load(entry.data).groups }
}

// The same clockwise Y convention as the slope and cylinder tools.
export function turn(axis) {
  return new Quaternion().setFromAxisAngle(
    new Vector3().setComponent(axis, 1),
    ((axis === 1 ? -1 : 1) * Math.PI) / 2,
  )
}
const orientations = [{ q: new Quaternion(), steps: [] }]
for (const { q, steps } of orientations)
  for (let i = 0; i < 3; i++) {
    const next = turn(i).multiply(q)
    if (!orientations.some((o) => Math.abs(o.q.dot(next)) > 1 - 1e-10))
      orientations.push({ q: next, steps: [...steps, i] })
  }

// Preserve custom pivots and empty joints that already have descendants.
export function freshPresetGroup(groups, index) {
  const g = groups[index]
  return (
    !g.bits.size &&
    !g.surface &&
    !groups.some((child) => child.parent === index) &&
    ![...g.rotation, ...g.position, ...g.pivot].some(Boolean)
  )
}

export function poseFor(groups, preset, hit, turns, align, snap = false) {
  // Snap the aimed anchor in world space before converting to the parent grid.
  const point = hit.world.clone()
  if (snap) point.round()
  const target = groups[hit.index],
    frame = worldPose(groups, hit.index)
  const root = preset.groups[0],
    worldRotation = turns.clone().multiply(quat(root))
  if (align)
    worldRotation.premultiply(
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), hit.normal),
    )
  if (
    (hit.onGround || target.parent != null) &&
    freshPresetGroup(groups, hit.index)
  ) {
    return {
      index: hit.index,
      first: true,
      q: new Quaternion(),
      origin: new Vector3(),
      world: point,
      worldRotation,
    }
  }
  const inverse = quat(frame).invert()
  const q = inverse.clone().multiply(worldRotation).normalize()
  const grid = orientations.find((o) => Math.abs(o.q.dot(q)) > 1 - 1e-12)
  const pivot = vec(root.pivot).applyQuaternion(q)
  const origin = point
    .sub(vec(frame.position))
    .applyQuaternion(inverse)
    .add(vec(target.pivot))
    .sub(pivot)
  // Snap the geometry, so half-bit pivots keep their original grid phase.
  if (liveBits(root).size) origin.round()
  const at = origin.clone().add(pivot).sub(vec(target.pivot))
  return {
    index: hit.index,
    q,
    grid,
    origin,
    at,
    worldRotation,
    world: at.clone().applyQuaternion(quat(frame)).add(vec(frame.position)),
  }
}

function transformSurface(surface, q, origin) {
  return {
    ...surface,
    points: surface.points.map((p) =>
      vec(p).applyQuaternion(q).add(origin).toArray(),
    ),
  }
}
function joinSurface(a, b) {
  if (!a) return b
  const faces = b.faces.map((f) => {
    const copy = f.slice()
    for (let i = 0; i < 3; i++) copy[i] += a.points.length
    if (copy.length === 17) copy[10] += a.tiles?.length ?? 0
    return copy
  })
  const tiles = [...(a.tiles ?? []), ...(b.tiles ?? [])]
  return {
    points: a.points.concat(b.points),
    faces: a.faces.concat(faces),
    tiles: tiles.length ? tiles : undefined,
  }
}

const bounds = new WeakMap()
function bitBounds(bits) {
  if (bounds.has(bits)) return bounds.get(bits)
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  for (const id of bits.keys()) {
    const p = unpack(id)
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], 2 * p[i])
      hi[i] = Math.max(hi[i], 2 * p[i] + 2)
    }
  }
  const box = { lo, hi }
  bounds.set(bits, box)
  return box
}

// Away from the project limits a preview needs only the collision result.
// A packed source cell covers at most eight destination cells.
function quickCheck(source, dest, matrix, offset, policy) {
  const { lo, hi } = bitBounds(source)
  const other = bitBounds(dest)
  let apart = false
  for (let i = 0; i < 3; i++) {
    const axis = [0, 1, 2].find((j) => matrix[i + j * 4])
    const positive = matrix[i + axis * 4] > 0
    const start = offset[i] + (positive ? lo[axis] : -hi[axis])
    const end = offset[i] + (positive ? hi[axis] : -lo[axis])
    // Shared cut stamps may extend 1024 bits past the occupied area.
    if (start < -62976 || end > 62976) return
    if (start >= other.hi[i] || end <= other.lo[i]) apart = true
  }
  if (apart || policy === 2) return true
  // On an even grid, full cells stay packed through every quarter turn.
  if (offset.some((v) => v % 2)) return
  for (const [id, cell] of source) {
    const [x, y, z] = unpack(id)
    const a =
      offset[0] / 2 +
      Math.min(0, matrix[0], matrix[4], matrix[8]) +
      matrix[0] * x +
      matrix[4] * y +
      matrix[8] * z
    const b =
      offset[1] / 2 +
      Math.min(0, matrix[1], matrix[5], matrix[9]) +
      matrix[1] * x +
      matrix[5] * y +
      matrix[9] * z
    const c =
      offset[2] / 2 +
      Math.min(0, matrix[2], matrix[6], matrix[10]) +
      matrix[2] * x +
      matrix[6] * y +
      matrix[10] * z
    const old = dest.get(key(a, b, c))
    if (old == null) {
      if (policy === 1) return true
      continue
    }
    if (Array.isArray(old) || Array.isArray(cell)) return
    if (policy === 0) throw Error('Overlap · choose Fill empty or Replace')
  }
  if (policy === 0) return true
}

// Grid turns are signed axis permutations. Rotate clipping planes along
// with the bits, including cuts whose original stamps extend past the part.
function mergeBits(source, dest, grid, origin, policy, commit, remaining) {
  const matrix = new Matrix4()
    .makeRotationFromQuaternion(grid.q)
    .elements.map(Math.round)
  const offset = origin.toArray()
  const shifts = offset.map(
    (v, i) => v + Math.min(0, matrix[i], matrix[i + 4], matrix[i + 8]),
  )
  const quick = !commit && source.size * 8 <= remaining
  if (quick && source.size && quickCheck(source, dest, matrix, offset, policy))
    return { added: 0, changed: true, bits: dest }
  const changes = new Map()
  const rotations = grid.steps.map((axis) => turnCuts(0, axis))
  const shift = cutTransform((r) => {
    const next = r.map((v, i) => (i < 3 ? v + offset[i] : v))
    if (next.slice(0, 3).some((v) => Math.abs(v) > 64000))
      throw Error('Cut outside the grid')
    return next
  })
  const cuts = commit && (dest.cuts || source.cuts) ? new Map(dest.cuts) : null
  for (const [id, cell] of source) {
    const [a, b, c] = unpack(id)
    for (let i = 0; i < 8; i++) {
      const color = Array.isArray(cell) ? cell[i] : cell
      if (color === EMPTY) continue
      const u = 2 * a + (i & 1),
        v = 2 * b + ((i >> 1) & 1),
        w = 2 * c + (i >> 2)
      const x = shifts[0] + matrix[0] * u + matrix[4] * v + matrix[8] * w
      const y = shifts[1] + matrix[1] * u + matrix[5] * v + matrix[9] * w
      const z = shifts[2] + matrix[2] * u + matrix[6] * v + matrix[10] * w
      if (Math.min(x, y, z) < -64000 || Math.max(x, y, z) >= 64000)
        throw Error('Preset outside the project grid')
      if (bitAt(dest, x, y, z) != null) {
        if (policy === 0) throw Error('Overlap · choose Fill empty or Replace')
        if (policy === 1) continue
      }
      const k = key(x >> 1, y >> 1, z >> 1),
        slot = subIndex(x, y, z)
      if (!changes.has(k)) {
        const old = dest.get(k)
        changes.set(
          k,
          !commit
            ? null
            : Array.isArray(old)
              ? old.slice()
              : Array(8).fill(old ?? EMPTY),
        )
      }
      if (commit) changes.get(k)[slot] = color
      let cut = source.cuts?.get(id * 8 + i)
      if (cut) {
        for (const rotate of rotations) cut = rotate(cut)
        cut = shift(cut)
        cuts?.set(k * 8 + slot, cut)
      } else cuts?.delete(k * 8 + slot)
    }
  }
  let added = 0
  for (const k of changes.keys()) if (!dest.has(k)) added++
  if (!commit || !changes.size)
    return { added, changed: !!changes.size, bits: dest }
  const bits = new Map(dest)
  for (const [k, parts] of changes)
    bits.set(k, parts.every((c) => c === parts[0]) ? parts[0] : parts)
  if (cuts?.size) bits.cuts = cuts
  return { added, changed: true, bits }
}

// For a tilted grid, use the editor's clipped-bit converter. Cache the
// expensive rotation separately from the integral translation at the cursor.
const tilted = new WeakMap()
function rotatedBits(bits, q) {
  const old = tilted.get(bits)
  if (old && Math.abs(old.q.dot(q)) > 1 - 1e-12) return old.bits
  const mesh = geometry(bits, true)
  try {
    mesh.applyQuaternion(q)
    const surface = readSurface(mesh)
    const g = { bits: new Map(), build: new Map(), surface, pivot: [0, 0, 0] }
    const output = voxelize({ groups: [g] }).groups[0].bits
    tilted.set(bits, { q, bits: output })
    return output
  } finally {
    mesh.dispose()
  }
}

export function placePreset(groups, preset, pose, policy, commit = true) {
  const { index, q, grid, origin, at } = pose
  const target = groups[index],
    [root, ...children] = preset.groups
  if (!hierarchy(groups).visible[index] || target.locked)
    throw Error('Choose a visible, unlocked group')
  if (groups.length + children.length > 256) throw Error('Group limit reached')
  if (pose.first) {
    if (
      [...groups, ...preset.groups].reduce((n, g) => n + groupCells(g), 0) >
      2000000
    )
      throw Error('Project limit reached')
    const next = groups.slice()
    next[index] = {
      ...root,
      name: target.name,
      locked: target.locked,
      parent: target.parent,
      ...relativePose(groups, target.parent, {
        position: pose.world.toArray(),
        rotation: degrees(pose.worldRotation.clone()),
      }),
    }
    for (const g of children)
      next.push({
        ...g,
        parent: g.parent === 0 ? index : groups.length + g.parent - 1,
      })
    return next
  }
  const source = liveBits(root)
  const remaining =
    2000000 - [...groups, ...children].reduce((n, g) => n + groupCells(g), 0)
  const { added, changed, bits } = mergeBits(
    grid || !source.size ? source : rotatedBits(source, q),
    liveBits(target),
    grid ?? orientations[0],
    origin,
    policy,
    commit,
    remaining,
  )
  if (!changed && !children.length && !root.surface?.faces.length)
    throw Error('No empty bits here')
  if (added > remaining) throw Error('Project limit reached')
  let surface = target.surface
  if (root.surface?.faces.length) {
    surface = joinSurface(surface, transformSurface(root.surface, q, origin))
    if (!validSurface(surface)) throw Error('Mesh exceeds project limits')
  }
  const next = groups.slice()
  next[index] = surface
    ? {
        ...target,
        surface,
        bits: target.surface ? target.bits : new Map(),
        build: bits,
      }
    : { ...target, bits }
  for (const g of children) {
    if (g.parent !== 0) {
      next.push({ ...g, parent: groups.length + g.parent - 1 })
      continue
    }
    const position = vec(g.position).applyQuaternion(q).add(at).toArray()
    if (position.some((v) => Math.abs(v) >= 1e7))
      throw Error('Child outside the project range')
    next.push({
      ...g,
      parent: index,
      position,
      rotation: degrees(q.clone().multiply(quat(g))),
    })
  }
  return next
}
