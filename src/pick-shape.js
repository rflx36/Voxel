import { bitAt, cutAt } from './mesh.js'
import { coverage, dimensions, cornerOffset, orientations } from './ramp.js'
import {
  cylinderAtCut,
  isCylinder,
  validCylinder,
  crossAxes,
  maxDiameter,
} from './cylinder.js'
import { pipeAt } from './pipe.js'

const hints = new WeakMap()
export const readHints = (bits) => hints.get(bits)
export const writeHints = (bits, stamps) => hints.set(bits, stamps)
const sizes = [16, 8, 4, 2, 1]
const inside = (point, base, extent) =>
  point.every((v, i) => v >= base[i] && v < base[i] + extent[i])

// Merged geometry loses the grid step. Keep a compact hint per placement
// or tiled fill, never per bit. Editing paint must not affect the brush.
export function recordBrush(
  bits,
  result,
  base,
  extent,
  size,
  round,
  ramp,
  direction,
  mode,
  skipped,
) {
  if (mode === 'Paint') {
    if (hints.has(bits)) hints.set(result, hints.get(bits))
    return
  }
  let stamps = hints.get(bits) ?? []
  if (mode === 'Carve' && !round && !ramp) {
    stamps = stamps.filter((entry) => {
      const r = entry.brush ?? entry
      return !base.every(
        (v, i) => v <= r[i] && v + extent[i] >= r[i] + r[i + 3],
      )
    })
  }
  if (mode === 'Place') {
    const record = [...base, ...extent, size]
    if (round)
      record.push(...round.params.slice(0, 4), round.thickness, ...round.skip)
    else if (ramp || direction != null)
      record.push(...(ramp ? ramp.slice(4) : [size, direction]))
    stamps = [...stamps, skipped.length ? { brush: record, skipped } : record]
  }
  if (stamps.length && result.size) hints.set(result, stamps)
}

export function validStamp(entry) {
  if (Array.isArray(entry)) return validBrush(entry)
  if (
    !Array.isArray(entry?.skipped) ||
    entry.skipped.length % 2 ||
    !validBrush(entry.brush)
  )
    return false
  const volume = entry.brush[3] * entry.brush[4] * entry.brush[5]
  return entry.skipped.every(
    (n, i, a) =>
      Number.isSafeInteger(n) && n >= 0 && n <= volume && (!i || n > a[i - 1]),
  )
}

function validBrush(r) {
  if (
    !Array.isArray(r) ||
    r.length < 7 ||
    r.length > 12 + maxDiameter ** 2 ||
    !r.every(Number.isSafeInteger) ||
    !sizes.includes(r[6])
  )
    return false
  const extent = r.slice(3, 6)
  if (!extent.every((v, i) => v > 0 && r[i] >= -64000 && r[i] + v <= 64000))
    return false
  if (r.length === 9 || r.length === 11) {
    if (!orientations[r[8]]) return false
    const dims = dimensions([0, 0, 0, ...r.slice(6)])
    return (
      dims.every((v, i) => v >= r[6] && v <= 1024 && extent[i] % v === 0) &&
      dims.reduce((a, b) => a * b) <= 16000000
    )
  }
  if (!extent.every((v) => v % r[6] === 0)) return false
  if (r.length === 7) return true
  const [, , , , , , size, width, length, axis, profile, t] = r
  const d = width / size
  return (
    r.length >= 12 &&
    Number.isInteger(d) &&
    d >= 2 &&
    d <= maxDiameter &&
    length % size === 0 &&
    validCylinder([0, 0, 0, width, length, axis, profile]) &&
    extent.every((v, i) => v % (i === axis ? length : width) === 0) &&
    t >= 0 &&
    2 * t < width &&
    r.slice(12).every((n) => n >= 0 && n < d * d)
  )
}

function cylinder(r, size, skip = []) {
  const diameter = r[3] / size
  return {
    slot: 10,
    size,
    round: {
      diameter,
      length: r[4] / size,
      axis: r[5],
      profile: r[6],
      hollow: !!r[7],
      thickness: r[7] || 1,
      omit: skip.map((n) => [Math.floor(n / diameter), n % diameter]),
    },
  }
}

function atStamp(entry, p) {
  const record = entry.brush ?? entry
  if (!inside(p, record, record.slice(3, 6))) return
  if (entry.skipped) {
    const [x, y, z] = p.map((v, i) => v - record[i])
    const n = (x * record[4] + y) * record[5] + z
    for (let i = 0; i < entry.skipped.length && entry.skipped[i] <= n; i += 2)
      if (n < entry.skipped[i + 1]) return
  }
  const size = record[6]
  if (record.length === 7) return { slot: 0, size }
  if (record.length === 9 || record.length === 11) {
    const dims = dimensions([0, 0, 0, ...record.slice(6)])
    const origin = p.map((v, i) => v - ((v - record[i]) % dims[i]))
    return fromCut([...origin, ...record.slice(6)], p)
  }
  const [width, length, axis, profile, t, ...skip] = record.slice(7)
  const [u, v] = crossAxes[axis],
    d = width / size
  const base = p.map(
    (a, i) => a - ((a - record[i]) % (i === axis ? length : width)),
  )
  const stamp = [...base, width, length, axis, profile]
  if (t) stamp.push(t, -1)
  const cell = (i) => Math.floor((p[i] - base[i]) / size)
  if (
    skip.includes(cell(u) * d + cell(v)) ||
    !coverage(stamp, ...p) ||
    (t && pipeAt(stamp, ...p) === null)
  )
    return
  return cylinder(stamp, size, skip)
}

function fromCut(cut, p) {
  const round = cylinderAtCut(cut)
  const r = round ?? cut?.solid ?? cut
  if (!Array.isArray(r) || !inside(p, r, dimensions(r)) || !coverage(r, ...p))
    return
  if (!isCylinder(r))
    return {
      slot: r[5] >= cornerOffset ? 9 : 8,
      size: r[3],
      direction: r[5],
      slopeShape: r.slice(3),
    }
  if (r[7] && pipeAt(r, ...p) === null) return
  const size = [1, 2, 4, 8, 16].find(
    (n) =>
      r[3] % n === 0 &&
      r[4] % n === 0 &&
      r[3] / n >= 2 &&
      r[3] / n <= maxDiameter,
  )
  if (size) return cylinder(r, size)
}

function fullCube(bits, p, size) {
  const [x, y, z] = p.map((v) => Math.floor(v / size) * size)
  for (let i = x; i < x + size; i++)
    for (let j = y; j < y + size; j++)
      for (let k = z; k < z + size; k++)
        if (bitAt(bits, i, j, k) == null || cutAt(bits, i, j, k)) return false
  return true
}

export function pickShape(bits, p) {
  if (bitAt(bits, ...p) == null) return
  const stamps = hints.get(bits) ?? []
  const cut = cutAt(bits, ...p)
  const direct = fromCut(cut, p)
  if (direct?.slopeShape) return direct
  for (let i = stamps.length - 1; i >= 0; i--) {
    const match = atStamp(stamps[i], p)
    if (!match) continue
    if (!cut || (match.round && direct?.round)) return match
  }
  if (direct) return direct
  // A flat wedge side or the center of a cylinder cap has no cut.
  // Look up the matching boundary, including on legacy projects.
  if (bits.cuts) {
    const seen = new Set()
    for (const c of bits.cuts.values()) {
      if (seen.has(c)) continue
      seen.add(c)
      const shape = fromCut(c, p)
      if (shape) return shape
    }
  }
  return { slot: 0, size: sizes.find((n) => fullCube(bits, p, n)) ?? 1 }
}
