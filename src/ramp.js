import { isCylinder, cylinderSize, cylinderPlanes } from './cylinder.js'
import { BufferGeometry, Float32BufferAttribute } from 'three'

// Each wedge has a signed rise axis and a perpendicular downhill axis.
// IDs 0-3 keep the original upright +X, +Z, -X, -Z save format.
export const orientations = []
for (const axis of [1, 0, 2])
  for (const sign of [1, -1])
    for (const way of [1, -1])
      for (const run of [0, 1, 2])
        if (run !== axis) orientations.push({ axis, sign, run, way })

// A corner wedge is the intersection of two perpendicular inclines.
// The second run is the oriented cross product, so turns preserve handedness.
export const cornerOffset = orientations.length
orientations.push(...orientations.map((o) => ({ ...o, corner: true })))
export function cornerRun({ axis, run, way, sign }) {
  return {
    run: 3 - axis - run,
    way: sign * way * ((axis + 1) % 3 === run ? 1 : -1),
  }
}

export function rotateWedge(id, around = 1) {
  const { axis, sign, run, way } = orientations[id]
  const turn = (a, s) => {
    if (a === around) return [a, s]
    const next = 3 - around - a
    // Preserve R's clockwise +X to +Z turn.
    const positive = (a === (around + 1) % 3) !== (around === 1)
    return [next, positive ? s : -s]
  }
  const [a, b] = turn(axis, sign),
    [c, d] = turn(run, way)
  return orientations.findIndex(
    (o) =>
      o.axis === a &&
      o.sign === b &&
      o.run === c &&
      o.way === d &&
      o.corner === orientations[id].corner,
  )
}

// A clipped bit stores outward unit normals and plane offsets relative to
// its own origin. Translating a selection only changes the three coordinates.
export const isClip = (r) =>
  Array.isArray(r) && r.length === 5 && r[3] === 'clip'
export function validClip(r) {
  return (
    isClip(r) &&
    r.slice(0, 3).every(Number.isSafeInteger) &&
    Array.isArray(r[4]) &&
    r[4].length > 0 &&
    r[4].length <= 32 &&
    r[4].every(
      (q) =>
        Array.isArray(q) &&
        q.length === 4 &&
        q.every(Number.isFinite) &&
        Math.abs(Math.hypot(q[0], q[1], q[2]) - 1) < 1e-6 &&
        Math.abs(q[3]) < 2,
    )
  )
}
function clipPlanes(r) {
  return r[4].map(([x, y, z, d]) => {
    const normal = [x, y, z]
    const projection = normal
      .map(Math.abs)
      .indexOf(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)))
    const u = (projection + 1) % 3,
      v = (projection + 2) % 3
    const drive = Math.abs(normal[u]) >= Math.abs(normal[v]) ? u : v
    const offset = d + x * r[0] + y * r[1] + z * r[2]
    return {
      normal,
      length: 1,
      projection,
      u,
      v,
      drive,
      intercept: offset / normal[projection],
      shear: -normal[drive] / normal[projection],
      crossShear: -normal[3 - projection - drive] / normal[projection],
      distance: (a, b, c) => offset - a * x - b * y - c * z,
      low: Math.min(0, x) + Math.min(0, y) + Math.min(0, z),
      high: Math.max(0, x) + Math.max(0, y) + Math.max(0, z),
      density: 4,
    }
  })
}
export function heightAt(plane, x, y) {
  const { drive, u, intercept, shear, crossShear = 0 } = plane
  return (
    intercept +
    (drive === u ? shear * x + crossShear * y : shear * y + crossShear * x)
  )
}

export function dimensions(r) {
  if (isClip(r)) return [1, 1, 1]
  if (isCylinder(r)) return cylinderSize(r)
  const size = [r[3], r[3], r[3]]
  const { axis, run } = orientations[r[5]]
  size[axis] = r[4]
  // Older projects have square footprints. Extended ramps store both runs.
  size[run] = r[6] ?? r[3]
  size[3 - axis - run] = r[7] ?? r[3]
  return size
}

// Ramps are immutable. Use an integer half-space for clipping and occupancy,
// and a projection along the dominant normal for UVs and the precision grid.
const planes = new WeakMap()
export function rampPlanes(r) {
  if (planes.has(r)) return planes.get(r)
  if (isCylinder(r) || isClip(r)) {
    const result = isClip(r) ? clipPlanes(r) : cylinderPlanes(r)
    planes.set(r, result)
    return result
  }
  const o = orientations[r[5]]
  const result = [makePlane(r, o)]
  if (o.corner) result.push(makePlane(r, { ...o, ...cornerRun(o) }))
  planes.set(r, result)
  return result
}
// A partially carved bit keeps its original solid (null for a full bit)
// and the convex stamps subtracted from it. Cavity normals point inward.
export function boundaryPlanes(r) {
  if (!r.holes) return rampPlanes(r)
  if (!planes.has(r)) {
    const list = r.solid ? [...rampPlanes(r.solid)] : []
    r.holes.forEach((hole, index) => {
      for (const source of rampPlanes(hole)) {
        list.push({
          ...source,
          normal: source.normal.map((x) => -x),
          source,
          index,
        })
      }
    })
    planes.set(r, list)
  }
  return planes.get(r)
}

export function containsPoint(r, p) {
  const solid = r.holes ? r.solid : r
  return (
    (!solid || rampPlanes(solid).every((pl) => pl.distance(...p) >= -1e-7)) &&
    !r.holes?.some((h) => rampPlanes(h).every((pl) => pl.distance(...p) > 1e-7))
  )
}

function makePlane(r, o) {
  const w = dimensions(r)[o.run],
    h = r[4]
  const { axis, sign, run, way } = o
  const coefficients = [0, 0, 0]
  coefficients[axis] = sign * w
  coefficients[run] = way * h
  const offset =
    sign * w * r[axis] + way * h * r[run] + ((sign + way) * w * h) / 2
  const length = Math.hypot(w, h)
  const normal = coefficients.map((v) => v / length)
  const projection = h === w ? Math.min(run, axis) : h > w ? run : axis
  const drive = projection === run ? axis : run
  const plane = {
    length,
    run,
    way,
    normal,
    projection,
    drive,
    u: (projection + 1) % 3,
    v: (projection + 2) % 3,
    intercept: offset / coefficients[projection],
    shear: -coefficients[drive] / coefficients[projection],
    distance: (x, y, z) =>
      offset - coefficients[0] * x - coefficients[1] * y - coefficients[2] * z,
    low: Math.min(0, sign * w) + Math.min(0, way * h),
    high: Math.max(0, sign * w) + Math.max(0, way * h),
  }
  return plane
}

export function coverage(r, x, y, z) {
  let kind = 2
  for (const plane of rampPlanes(r)) {
    const distance = plane.distance(x, y, z)
    if (distance <= plane.low) return 0
    if (distance < plane.high) kind = 1
  }
  return kind
}

// A unit wedge centered on the brush, used for the first-person hand.
export function wedge(d) {
  const shape = new BufferGeometry(),
    position = [],
    uv = []
  const { axis, sign, run, way } = orientations[d]
  const base = sign > 0 ? 0 : 1
  const second = orientations[d].corner ? cornerRun(orientations[d]) : null
  for (let a = 0; a < 3; a++)
    for (const sign of [-1, 1]) {
      const b = (a + 1) % 3,
        c = (a + 2) % 3
      const corners = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([u, v]) => {
        const p = []
        p[a] = sign > 0 ? 1 : 0
        p[b] = u
        p[c] = v
        let fraction = way > 0 ? 1 - p[run] : p[run]
        if (second)
          fraction = Math.min(
            fraction,
            second.way > 0 ? 1 - p[second.run] : p[second.run],
          )
        p[axis] = base + (p[axis] - base) * fraction
        return p
      })
      if (
        second &&
        a === axis &&
        corners[0][axis] === base &&
        corners[2][axis] === base
      )
        corners.push(corners.shift())
      for (const ids of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        const tri = ids.map((i) => corners[i])
        if (new Set(tri.map((p) => p.join())).size < 3) continue
        if (sign < 0) tri.reverse()
        for (const p of tri) {
          position.push(...p.map((x) => x - 0.5))
          uv.push(p[b], p[c])
        }
      }
    }
  shape.setAttribute('position', new Float32BufferAttribute(position, 3))
  shape.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  shape.computeVertexNormals()
  return shape
}
