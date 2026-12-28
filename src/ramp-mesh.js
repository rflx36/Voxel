import { ShapeUtils, Vector2 } from 'three'
import { rampPlanes } from './ramp.js'

const eps = 1e-8
export function square(u, v) {
  return [
    new Vector2(u, v),
    new Vector2(u + 1, v),
    new Vector2(u + 1, v + 1),
    new Vector2(u, v + 1),
  ]
}

// Clip a convex cell face to a half-space. Plane intersections are shared by
// both sides of a cell boundary, including fractional intersections on tall ramps.
export function clip(poly, dist) {
  const out = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length]
    const s = dist(a),
      t = dist(b)
    if (s >= -eps) out.push(a)
    if (s * t < 0 && Math.abs(s) > eps && Math.abs(t) > eps)
      out.push(a.clone().lerp(b, s / (s - t)))
  }
  return out
}
export function sidePatch(a, at, u, v, own, other) {
  const p = []
  p[a] = at
  function dist(r, q) {
    p[(a + 1) % 3] = q.x
    p[(a + 2) % 3] = q.y
    return r.distance(...p)
  }
  let poly = square(u, v)
  if (own)
    for (const plane of rampPlanes(own))
      poly = clip(poly, (q) => dist(plane, q))
  if (!other) return [poly]
  const exposed = []
  for (const plane of rampPlanes(other)) {
    exposed.push(clip(poly, (q) => -dist(plane, q)))
    poly = clip(poly, (q) => dist(plane, q))
  }
  return exposed
}
export function inclinePatch(r, point, plane) {
  const { projection, drive, u, v, intercept, shear } = plane
  const level = (q) => intercept + shear * (drive === u ? q.x : q.y)
  const above = (q) => level(q) - point[projection]
  let patch = clip(clip(square(point[u], point[v]), above), (q) => 1 - above(q))
  const p = []
  for (const other of rampPlanes(r))
    if (other !== plane)
      patch = clip(patch, (q) => {
        p[u] = q.x
        p[v] = q.y
        p[projection] = level(q)
        return other.distance(...p)
      })
  return patch
}

// Cancel interior edges before triangulating the union. A plane can span
// several different brushes, and may acquire holes after a carve.
export function triangulatePatches(patches, emit) {
  const nodes = new Map(),
    edges = new Map()
  const intern = (p) => {
    const k = Math.round(p.x * 1e7) + ',' + Math.round(p.y * 1e7)
    if (!nodes.has(k)) nodes.set(k, p)
    return nodes.get(k)
  }
  let area = 0
  for (const poly of patches) {
    area += ShapeUtils.area(poly)
    let a = intern(poly.at(-1))
    for (const point of poly) {
      const b = intern(point)
      if (a !== b) {
        if (edges.get(b)?.delete(a)) {
          if (!edges.get(b).size) edges.delete(b)
        } else {
          if (!edges.has(a)) edges.set(a, new Set())
          edges.get(a).add(b)
        }
      }
      a = b
    }
  }
  const outer = [],
    holes = []
  const fallback = () => {
    for (const p of patches)
      for (let i = 2; i < p.length; i++) emit(p[0], p[i - 1], p[i])
  }
  while (edges.size) {
    const start = edges.keys().next().value
    const ring = []
    let p = start
    do {
      const next = edges.get(p)
      if (!next) return fallback()
      let q = next.values().next().value
      if (next.size > 1 && ring.length) {
        // At a diagonal point contact, take the leftmost turn.
        const dir = p.clone().sub(ring.at(-1))
        let best = -Infinity
        for (const candidate of next) {
          const v = candidate.clone().sub(p)
          const turn = Math.atan2(dir.cross(v), dir.dot(v))
          if (turn > best) {
            best = turn
            q = candidate
          }
        }
      }
      ring.push(p)
      next.delete(q)
      if (!next.size) edges.delete(p)
      p = q
    } while (p !== start)
    const corners = ring.filter((b, i) => {
      const a = ring[(i + ring.length - 1) % ring.length],
        c = ring[(i + 1) % ring.length]
      return (
        Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) > eps
      )
    })
    const size = ShapeUtils.area(corners)
    if (size > eps) outer.push({ ring: corners, size, holes: [] })
    else if (size < -eps) holes.push(corners)
  }
  outer.sort((a, b) => a.size - b.size)
  for (const hole of holes) {
    // The tip of a wedge can touch the outline at just one vertex.
    // Test an edge midpoint to avoid classifying that tip as outside.
    const p = hole[0].clone().lerp(hole[1], 0.5)
    const owner = outer.find(({ ring }) => {
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i],
          b = ring[j]
        if (
          a.y > p.y !== b.y > p.y &&
          p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
        )
          inside = !inside
      }
      return inside
    })
    if (!owner) return fallback()
    owner.holes.push(hole)
  }
  const triangles = []
  let total = 0
  for (const { ring, holes } of outer) {
    const pts = ring.concat(...holes)
    for (const ids of ShapeUtils.triangulateShape(ring, holes)) {
      const tri = ids.map((i) => pts[i])
      total += ShapeUtils.area(tri)
      triangles.push(tri)
    }
  }
  if (Math.abs(total - area) > eps * patches.length) return fallback()
  for (const tri of triangles) emit(...tri)
}
