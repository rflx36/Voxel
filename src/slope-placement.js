import { bitAt, cutAt } from './mesh.js'
import { coverage, dimensions, orientations, rampPlanes } from './ramp.js'

// Accept a stack only if the area being reshaped is a complete support or
// the intact previous wedge. Never refill carved holes or consume other pieces.
function matches(bits, base, extent, expected) {
  for (let i = 0; i < extent[0]; i++)
    for (let k = 0; k < extent[2]; k++)
      for (let j = 0; j < extent[1]; j++) {
        const x = base[0] + i,
          y = base[1] + j,
          z = base[2] + k
        const kind =
          bitAt(bits, x, y, z) == null ? 0 : cutAt(bits, x, y, z) ? 1 : 2
        if (typeof expected === 'number') {
          if (kind !== expected) return false
        } else {
          if (kind !== coverage(expected, x, y, z)) return false
          if (kind === 1 && cutAt(bits, x, y, z).join() !== expected.join())
            return false
        }
      }
  return true
}
// The two downhill directions of a corner can grow independently.
function extend(r, size, axis, sign) {
  const next = r.slice(),
    o = orientations[r[5]]
  if (sign < 0) next[axis] -= size
  if (axis === o.axis) next[4] += size
  else {
    if (next.length === 6) next.push(r[3], r[3])
    next[axis === o.run ? 6 : 7] += size
  }
  const extent = dimensions(next)
  if (extent[axis] > 1024 || extent[0] * extent[1] * extent[2] > 16000000)
    return
  return next
}

// Shift places an independent wedge flush with the local incline. Find
// the highest point (or furthest downhill point) under this brush footprint.
function adjacent(bits, previous, base, size, direction, axis, sign) {
  const o = orientations[previous[5]],
    extent = dimensions(previous)
  const start = base.slice(),
    planes = rampPlanes(previous)
  const contact = start.map((v, i) => {
    if (i === axis) return 0
    const lo = Math.max(v, previous[i]),
      hi = Math.min(v + size, previous[i] + extent[i])
    if (hi <= lo) return NaN
    if (i === o.axis) return o.sign > 0 ? lo : hi
    const slope = planes.find((p) => p.run === i)
    if (slope) return slope.way > 0 ? lo : hi
    const other = orientations[direction]
    return (i === other.run ? other.way : other.sign) > 0 ? lo : hi
  })
  if (!contact.every(Number.isFinite)) return
  let limit = Infinity
  for (const plane of planes) {
    const coefficient = Math.abs(plane.normal[axis]) * plane.length
    if (coefficient > 0)
      limit = Math.min(limit, plane.distance(...contact) / coefficient)
    else if (plane.distance(...contact) < 0) return
  }
  // A fractional gap would leave a floating brush.
  if (Math.abs(limit - Math.round(limit)) > 1e-6) return
  contact[axis] = sign * Math.round(limit)
  start[axis] = contact[axis] - (sign < 0 ? size : 0)
  const candidate = [...start, size, size, direction]
  if (!rampPlanes(candidate).every((p) => p.distance(...contact) >= 0)) return
  if (!matches(bits, start, [size, size, size], 0)) return
  // A carve may have removed the exact bit that would support this placement.
  for (let mask = 0; mask < 8; mask++) {
    const q = contact.map((v, i) => v - ((mask >> i) & 1))
    if (q.some((v, i) => v < previous[i] || v >= previous[i] + extent[i]))
      continue
    if (
      bitAt(bits, ...q) != null &&
      (!cutAt(bits, ...q) ||
        rampPlanes(cutAt(bits, ...q)).every((p) => p.distance(...contact) >= 0))
    )
      return candidate
  }
}

// Reuse the fit check while the cursor travels over a large incline.
const lastPlan = new WeakMap()
export function planSlope(
  bits,
  base,
  size,
  direction,
  merge,
  againstBase,
  previous,
  axis = orientations[direction].axis,
  sign = orientations[direction].sign,
) {
  if (previous) {
    if (!merge || direction !== previous[5])
      return adjacent(bits, previous, base, size, direction, axis, sign)
    const key = [...previous, size, axis, sign].join()
    const cached = lastPlan.get(bits)
    if (cached?.key === key) return cached.result
    const extent = dimensions(previous)
    const extension = previous.slice(0, 3)
    extension[axis] += sign > 0 ? extent[axis] : -size
    const extra = extent.slice()
    extra[axis] = size
    const next = extend(previous, size, axis, sign)
    const result =
      next &&
      matches(bits, extension, extra, 0) &&
      matches(bits, previous, extent, previous)
        ? next
        : undefined
    lastPlan.set(bits, { key, result })
    return result
  }
  const cube = [size, size, size]
  if (!matches(bits, base, cube, 0)) return
  if (merge && againstBase) {
    const support = base.slice()
    support[axis] -= sign * size
    if (matches(bits, support, cube, 2))
      return extend([...support, size, size, direction], size, axis, sign)
  }
  return [...base, size, size, direction]
}
