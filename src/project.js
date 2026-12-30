import { BORE, isCylinder, validCylinder } from './cylinder.js'
import { pipeAt, carveWall } from './pipe.js'
import { subtractCut } from './ramp-mesh.js'
import { validSurface } from './surface.js'
import {
  coverage,
  dimensions,
  orientations,
  isClip,
  validClip,
} from './ramp.js'
import { key, unpack, BLOCK, EMPTY, subIndex, bitAt } from './mesh.js'
import { hierarchy } from './hierarchy.js'
export { vec, quat, anchor } from './hierarchy.js'

export function group(name, bits = new Map(), pivot = [0, 0, 0]) {
  return {
    name,
    bits,
    position: pivot,
    pivot,
    rotation: [0, 0, 0],
    visible: true,
  }
}
// Subtract a copied cavity only when the result can be represented by the
// existing solid-minus-cuts format. Never erase the entire bounding cell.
function carveFragment(previous, fragment, p, cache) {
  if (JSON.stringify(previous) === JSON.stringify(fragment)) return null
  const [hole] = fragment.holes
  if (fragment.holes.length !== 1) return previous
  if (!previous && !fragment.solid) return hole
  if (hole[8] !== BORE) return previous
  if (!cache.has(hole)) cache.set(hole, { bore: hole })
  return carveWall(cache.get(hole), fragment.solid ? 1 : 2, previous, p)
}

export function brush(
  bits,
  base,
  size,
  color,
  mode,
  ramp = null,
  region = null,
) {
  if (ramp) {
    base = ramp.slice(0, 3)
    size = ramp[3]
  }
  const extent =
    region?.extent ?? (ramp ? dimensions(ramp) : [size, size, size])
  if (base.some((v, i) => v < -64000 || v + extent[i] > 64000)) return bits
  const changed = new Map()
  const tiles = region?.direction != null || region?.cylinder ? new Map() : null
  const round = region?.cylinder
  const tileSize = round?.dims ?? [size, size, size]
  const params = round?.params ?? [size, size, region?.direction]
  const sample = region?.sample
  const cuts = ramp || tiles || sample || bits.cuts ? new Map(bits.cuts) : null
  const carving = mode === 'Carve'
  const differences =
    carving && (ramp || tiles || sample) ? new WeakMap() : null
  for (let i = 0; i < extent[0]; i++)
    for (let j = 0; j < extent[1]; j++)
      for (let k = 0; k < extent[2]; k++) {
        const x = base[0] + i,
          y = base[1] + j,
          z = base[2] + k
        const id = key(x >> 1, y >> 1, z >> 1),
          slot = subIndex(x, y, z)
        const cell = bits.get(id)
        const old = Array.isArray(cell) ? cell[slot] : (cell ?? EMPTY)
        if (carving && old === EMPTY) continue
        // All clipped bits in a tile reference one immutable shape.
        const fragment = sample?.(i, j, k)
        if (fragment === null) continue
        // A copied plane can begin outside the sampled box. Keep its
        // translated origin inside the project file's coordinate range.
        if (fragment && base.some((v) => v < -64000 + 1024)) {
          const planes = fragment.holes
            ? [fragment.solid, ...fragment.holes]
            : [fragment]
          if (
            planes.some(
              (r) => r && (r[0] < -64000 || r[1] < -64000 || r[2] < -64000),
            )
          )
            return bits
        }
        let piece = fragment ?? ramp
        if (round?.skip.size) {
          const p = [i, j, k]
          const a = Math.floor(p[round.u] / size) % round.diameter
          const b = Math.floor(p[round.v] / size) % round.diameter
          if (round.skip.has(a * round.diameter + b)) continue
        }
        if (tiles) {
          const a = i - (i % tileSize[0]),
            b = j - (j % tileSize[1]),
            c = k - (k % tileSize[2])
          const tile = (a * extent[1] + b) * extent[2] + c
          if (!tiles.has(tile))
            tiles.set(tile, [base[0] + a, base[1] + b, base[2] + c, ...params])
          piece = tiles.get(tile)
        }
        const shape = fragment ? 1 : piece ? coverage(piece, x, y, z) : 0
        // The bounding box outside the polygon is not part of the brush.
        if (piece && !shape && (carving || round || region?.keepOccupied))
          continue
        const wall = round?.thickness ? pipeAt(piece, x, y, z) : undefined
        if (wall === null) continue
        if (region?.keepOccupied && !carving && old !== EMPTY) continue
        if (
          region &&
          !sample &&
          mode === 'Place' &&
          !region.replace &&
          old !== EMPTY
        )
          throw Error(
            'Occupied bit at [' +
              [x, y, z].join(', ') +
              ']. Move the piece or specify replace:true.',
          )
        if (!piece) {
          if (
            mode === 'Place'
              ? !region?.replace && old !== EMPTY && !cuts?.has(id * 8 + slot)
              : old === EMPTY
          )
            continue
          if (mode === 'Paint' && old === color) continue
        }
        let value =
          carving || (piece && !shape)
            ? EMPTY
            : (region?.colorAt?.(x, y, z) ?? color)
        if (cuts && mode !== 'Paint') {
          if (wall && !carving) {
            cuts.set(id * 8 + slot, shape === 1 ? wall.both : wall.inner)
          } else if (carving && (shape === 1 || wall)) {
            if (!differences.has(piece)) differences.set(piece, new Map())
            const index = id * 8 + slot
            const previous = cuts.get(index)
            const remainder = fragment?.holes
              ? carveFragment(
                  previous,
                  fragment,
                  [x, y, z],
                  differences.get(piece),
                )
              : wall
                ? carveWall(wall, shape, previous, [x, y, z])
                : subtractCut(
                    previous,
                    piece,
                    [x, y, z],
                    differences.get(piece),
                  )
            if (remainder === previous) continue
            if (remainder) {
              cuts.set(index, remainder)
              value = old
            } else cuts.delete(index)
          } else if (shape === 1) cuts.set(id * 8 + slot, piece)
          else cuts.delete(id * 8 + slot)
        }
        let parts = changed.get(id)
        if (!parts) {
          parts = Array.isArray(cell) ? cell.slice() : Array(8).fill(old)
          changed.set(id, parts)
        }
        parts[slot] = value
      }
  if (!changed.size) return bits
  const result = new Map(bits)
  for (const [id, parts] of changed) {
    const v = parts[0]
    if (!parts.every((c) => c === v)) result.set(id, parts)
    else if (v === EMPTY) result.delete(id)
    else result.set(id, v)
  }
  if (cuts?.size) result.cuts = cuts
  return result
}
export const blank = () => ({
  name: 'Untitled',
  groups: [
    group('Block 01', brush(new Map(), [0, 0, 0], BLOCK, 0xe1dbd6, 'Place'), [
      BLOCK / 2,
      BLOCK / 2,
      BLOCK / 2,
    ]),
  ],
})

// After a mesh edit the original map is a restore point only. A fresh
// voxel map in the same local space handles subsequent brush strokes.
const emptyBits = new Map()
export const liveBits = (g) => (g.surface ? (g.build ?? emptyBits) : g.bits)
// GLB surfaces have editable triangles without an original voxel map.
export const hasGeometry = (g) =>
  !!(g.build?.size || (g.surface ? g.surface.faces.length : g.bits.size))
export const groupCells = (g) => g.bits.size + (g.build?.size ?? 0)
const runs = new WeakMap()
function encode(bits) {
  if (runs.has(bits)) return runs.get(bits)
  const data = []
  for (const k of [...bits.keys()].sort((a, b) => a - b)) {
    const n = data.length,
      color = bits.get(k)
    if (n && data[n - 3] + data[n - 2] === k && data[n - 1] === color)
      data[n - 2]++
    else data.push(k, 1, color)
  }
  runs.set(bits, data)
  return data
}
export function save(scene, active = scene.active) {
  // Repeated local planes share one lossless entry across the project.
  // The owning bit already provides the origin when we reopen the file.
  const clips = [],
    indices = new Map()
  const encodeShape = (shape) => {
    if (shape?.holes)
      return {
        solid: encodeShape(shape.solid),
        holes: shape.holes.map(encodeShape),
      }
    if (!isClip(shape)) return shape
    const key = JSON.stringify(shape[4])
    if (!indices.has(key)) indices.set(key, clips.push(shape[4]) - 1)
    return indices.get(key)
  }
  function encodeCuts(bits) {
    if (bits.cuts)
      return Array.from(bits.cuts, ([id, cut]) => [id, encodeShape(cut)])
  }
  return JSON.stringify({
    version: 2,
    name: scene.name,
    active,
    groups: scene.groups.map((g) => ({
      ...g,
      build: g.build
        ? {
            bits: encode(g.build),
            cuts: encodeCuts(g.build),
          }
        : undefined,
      bits: encode(g.bits),
      cuts: encodeCuts(g.bits),
    })),
    clips: clips.length ? clips : undefined,
  })
}
// A v1 cell already represents the same volume as one uniform 2³ cell.
export function upgradeCoordinates(g) {
  g.position = g.position.map((v) => v * 2)
  g.pivot = g.pivot.map((v) => v * 2)
}
export function load(data) {
  const doc = JSON.parse(data)
  function check(value) {
    if (!value) throw Error('Invalid or oversized Voxel project')
  }
  const name = (n) =>
    typeof n === 'string' && n.trim().length && n.length <= 100
  check(
    (doc.version === 1 || doc.version === 2) &&
      name(doc.name) &&
      Array.isArray(doc.groups) &&
      doc.groups.length > 0 &&
      doc.groups.length <= 256,
  )
  const isColor = (c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff
  let count = 0
  function decode(data, storedCuts) {
    check(Array.isArray(data) && data.length % 3 === 0)
    const bits = new Map()
    for (let i = 0; i < data.length; i += 3) {
      const k = data[i],
        n = data[i + 1],
        c = data[i + 2]
      check(
        Number.isSafeInteger(k) &&
          Number.isInteger(n) &&
          n > 0 &&
          (isColor(c) ||
            (doc.version === 2 &&
              Array.isArray(c) &&
              c.length === 8 &&
              c.every((v) => v === EMPTY || isColor(v)) &&
              c.some((v) => v !== EMPTY))),
      )
      const [x, y, z] = unpack(k)
      check(
        Math.min(x, y, z) >= -32000 &&
          Math.max(x + n - 1, y, z) <= 32000 &&
          (count += n) <= 2000000,
      )
      for (let j = 0; j < n; j++) bits.set(k + j, c)
    }
    if (storedCuts != null) {
      check(
        doc.version === 2 &&
          Array.isArray(storedCuts) &&
          storedCuts.length <= bits.size * 8,
      )
      const cuts = new Map(),
        shapes = new Map()
      for (const item of storedCuts) {
        check(Array.isArray(item) && item.length === 2)
        const [id, stored] = item
        check(Number.isSafeInteger(id))
        const p = unpack(Math.floor(id / 8)).map(
          (v, i) => v * 2 + ((id >> i) & 1),
        )
        check(bitAt(bits, ...p) != null)
        const readStamp = (r) => {
          if (Number.isSafeInteger(r)) {
            check(Array.isArray(doc.clips) && r >= 0 && r < doc.clips.length)
            r = [...p, 'clip', doc.clips[r]]
          }
          if (isClip(r)) {
            check(
              validClip(r) &&
                p.every((v, i) => v === r[i]) &&
                coverage(r, ...p) === 1,
            )
            return r
          }
          check(
            Array.isArray(r) &&
              (r.length === 6 || r.length === 8 || isCylinder(r)) &&
              r.every(Number.isSafeInteger),
          )
          const descriptor = r.join()
          if (shapes.has(descriptor)) r = shapes.get(descriptor)
          else shapes.set(descriptor, r)
          const [x, y, z, w, h, d] = r
          check(
            (isCylinder(r)
              ? validCylinder(r)
              : [1, 2, 4, 8, 16].includes(w) &&
                h >= w &&
                h <= 1024 &&
                d >= 0 &&
                d < orientations.length &&
                (r.length === 6 ||
                  (r[6] >= w &&
                    r[7] >= w &&
                    r[6] <= 1024 &&
                    r[7] <= 1024 &&
                    h * r[6] * r[7] <= 16000000))) &&
              [x, y, z].every((v) => Math.abs(v) <= 64000),
          )

          const extent = dimensions(r)
          check(
            p.every((v, i) => v >= r[i] && v < r[i] + extent[i]) &&
              coverage(r, ...p) === 1,
          )
          return r
        }
        let r
        if (Array.isArray(stored) || Number.isSafeInteger(stored))
          r = readStamp(stored)
        else {
          check(Array.isArray(stored?.holes) && stored.holes.length > 0)
          const solid = stored.solid === null ? null : readStamp(stored.solid)
          const holes = stored.holes.map(readStamp)
          const key = JSON.stringify([solid, ...holes])
          if (!shapes.has(key)) shapes.set(key, { solid, holes })
          r = shapes.get(key)
        }
        cuts.set(id, r)
      }
      if (cuts.size) bits.cuts = cuts
    }
    return bits
  }
  for (const g of doc.groups) {
    check(g.locked === undefined || typeof g.locked === 'boolean')
    check(g.surface === undefined || validSurface(g.surface))
    check(name(g.name) && typeof g.visible === 'boolean')
    for (const v of [g.position, g.pivot, g.rotation])
      check(
        Array.isArray(v) &&
          v.length === 3 &&
          v.every((x) => Number.isFinite(x) && Math.abs(x) < 1e7),
      )
    g.bits = decode(g.bits, g.cuts)
    delete g.stamps
    delete g.cuts
    if (g.build !== undefined) {
      check(g.surface && g.build && doc.version === 2)
      g.build = decode(g.build.bits, g.build.cuts)
    }
    if (doc.version === 1) upgradeCoordinates(g)
  }
  hierarchy(doc.groups)
  delete doc.clips
  doc.version = 2
  return doc
}
