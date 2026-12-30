import { ShapeUtils, Vector2 } from 'three'
import { rampPlanes, boundaryPlanes, heightAt } from './ramp.js'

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
// Split a face into disjoint portions inside and outside a convex stamp.
// Only the portion still inside all earlier planes needs the next clip.
function partition(polys, shape, dist, outside) {
  if (!shape) return polys
  const inside = []
  for (let poly of polys) {
    for (const plane of rampPlanes(shape)) {
      const d = (q) => dist(plane, q)
      if (poly.every((q) => d(q) >= -eps)) continue
      if (!poly.some((q) => d(q) > eps)) {
        outside?.push(poly)
        poly = []
        break
      }
      if (outside) outside.push(clip(poly, (q) => -d(q)))
      poly = clip(poly, d)
    }
    if (poly.length >= 3) inside.push(poly)
  }
  return inside
}

function exclude(polys, hole, dist) {
  const out = []
  partition(polys, hole, dist, out)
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
  let polys = partition([square(u, v)], own?.holes ? own.solid : own, dist)
  for (const hole of own?.holes ?? []) polys = exclude(polys, hole, dist)
  if (!other) return polys
  // The neighbor hides the face except where its own holes open onto it.
  const exposed = []
  let covered = partition(
    polys,
    other.holes ? other.solid : other,
    dist,
    exposed,
  )
  for (const hole of other.holes ?? []) {
    const rest = []
    exposed.push(...partition(covered, hole, dist, rest))
    covered = rest
  }
  return exposed
}
export function inclinePatch(r, point, plane) {
  const { projection, u, v } = plane
  const level = (q) => heightAt(plane, q.x, q.y)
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

// An incline can be split into several patches by later strokes. Clip the
// cutter wall to the original material, and the original faces to the holes.
export function inclinePatches(r, point, plane) {
  const shape = plane.source ? r.holes[plane.index] : r.holes ? r.solid : r
  const patch = inclinePatch(shape, point, plane.source ?? plane)
  if (patch.length < 3 || ShapeUtils.area(patch) <= eps) return []
  if (!r.holes) return [patch]
  const { projection, drive, u, v, intercept, shear } = plane
  const p = []
  const dist = (pl, q) => {
    p[u] = q.x
    p[v] = q.y
    p[projection] = heightAt(plane, q.x, q.y)
    return pl.distance(...p)
  }
  const coplanar = (pl) =>
    pl.projection === projection &&
    pl.drive === drive &&
    Math.abs(pl.intercept - intercept) < eps &&
    Math.abs(pl.shear - shear) < eps &&
    Math.abs((pl.crossShear ?? 0) - (plane.crossShear ?? 0)) < eps
  let polys = [patch]
  if (plane.source && r.solid) {
    if (rampPlanes(r.solid).some(coplanar)) return []
    polys = partition(polys, r.solid, dist)
  }
  for (const [i, hole] of r.holes.entries()) {
    if (i === plane.index) continue
    const shared = rampPlanes(hole).find(coplanar)
    if (shared) {
      const sameSide = shared.normal[projection] * plane.normal[projection] > 0
      // Keep the first of two overlapping walls, or an exterior face
      // merely touched from outside. Opposing interior walls disappear.
      if (plane.source ? !sameSide && i > plane.index : !sameSide) continue
    }
    polys = exclude(polys, hole, dist)
  }
  return polys
}

// The divergence theorem in unit-cell coordinates. For a projected polygon
// its signed volume contribution is area times plane offset divided by three.
function volume(cut, p) {
  let sum = 0
  for (let a = 0; a < 3; a++) {
    const polys = sidePatch(
      a,
      p[a] + 1,
      p[(a + 1) % 3],
      p[(a + 2) % 3],
      cut,
      null,
    )
    for (const poly of polys) sum += ShapeUtils.area(poly)
  }
  for (const plane of boundaryPlanes(cut)) {
    const { projection, u, v, normal } = plane
    const height =
      (heightAt(plane, p[u], p[v]) - p[projection]) *
      Math.sign(normal[projection])
    for (const poly of inclinePatches(cut, p, plane))
      sum += ShapeUtils.area(poly) * height
  }
  return sum / 3
}

// Called only on the partial bits of a cutter. A second pass over the same
// cut must not create phantom solids or unnecessary undo steps.
export function subtractCut(old, stamp, p, cache) {
  if (old === stamp || old?.holes?.some((h) => h.join() === stamp.join()))
    return old
  if (old && !old.holes && old.join() === stamp.join()) return null
  let next = cache.get(old)
  if (!next) {
    next = {
      solid: old?.holes ? old.solid : (old ?? null),
      holes: [...(old?.holes ?? []), stamp],
    }
    cache.set(old, next)
  }
  if (!old) return next
  const left = volume(next, p)
  if (left <= eps) return null
  return left >= volume(old, p) - eps ? old : next
}

// Cancel interior edges before triangulating the union. A plane can span
// several different brushes, and may acquire holes after a carve.
export function triangulatePatches(patches, emit, onFailure) {
  const nodes = new Map(),
    edges = new Map()
  const intern = (p) => {
    const k = Math.round(p.x * 1e7) + ',' + Math.round(p.y * 1e7)
    if (!nodes.has(k)) nodes.set(k, p)
    return nodes.get(k)
  }
  function link(a, b) {
    if (a !== b) {
      if (edges.get(b)?.delete(a)) {
        if (!edges.get(b).size) edges.delete(b)
      } else {
        if (!edges.has(a)) edges.set(a, new Set())
        edges.get(a).add(b)
      }
    }
  }
  let area = 0
  for (const poly of patches) {
    area += ShapeUtils.area(poly)
    let a = intern(poly.at(-1))
    for (const point of poly) {
      const b = intern(point)
      link(a, b)
      a = b
    }
  }
  // A clipped bit can meet a full edge partway along it, even without
  // a carve. Split both sides at the same points to cancel the seam.
  // Each patch fits in one projected bit, so only inspect nearby endpoints.
  if (edges.size > 1) {
    const nearby = new Map()
    const bucket = (x, y) => x + y * 131072
    for (const p of edges.keys()) {
      const key = bucket(Math.floor(p.x), Math.floor(p.y))
      if (!nearby.has(key)) nearby.set(key, [])
      nearby.get(key).push(p)
    }
    const pending = []
    for (const [a, ends] of edges)
      for (const b of ends) {
        const dx = b.x - a.x,
          dy = b.y - a.y
        const length = Math.hypot(dx, dy)
        const split = []
        for (
          let x = Math.floor(Math.min(a.x, b.x));
          x <= Math.floor(Math.max(a.x, b.x));
          x++
        )
          for (
            let y = Math.floor(Math.min(a.y, b.y));
            y <= Math.floor(Math.max(a.y, b.y));
            y++
          ) {
            for (const p of nearby.get(bucket(x, y)) ?? []) {
              if (p === a || p === b) continue
              const u = p.x - a.x,
                v = p.y - a.y,
                t = u * dx + v * dy
              if (
                t > 0 &&
                t < length * length &&
                Math.abs(dx * v - dy * u) < eps * length
              )
                split.push(p)
            }
          }
        if (split.length) pending.push([a, b, split])
      }
    for (const [a, b] of pending) {
      const ends = edges.get(a)
      ends.delete(b)
      if (!ends.size) edges.delete(a)
    }
    for (const [a, b, split] of pending) {
      let prev = a
      for (const p of split.sort(
        (p, q) => a.distanceToSquared(p) - a.distanceToSquared(q),
      )) {
        link(prev, p)
        prev = p
      }
      link(prev, b)
    }
  }
  const outer = [],
    holes = []
  const fallback = () => {
    if (onFailure) return onFailure()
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
    // An exposed island inside a hole (such as a pipe bore) may touch
    // that midpoint. Only a larger contour can contain the hole.
    const holeArea = -ShapeUtils.area(hole)
    const owner = outer.find(({ ring, size }) => {
      if (size <= holeArea) return false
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
  for (const { ring, holes, size } of outer) {
    const pts = ring.concat(...holes)
    const expected = holes.reduce(
      (sum, hole) => sum + ShapeUtils.area(hole),
      size,
    )
    // Ear clipping can miss a sliver when bridges between aligned holes
    // coincide. Retry from a perpendicular direction using the same vertices.
    const start = triangles.length
    let covered
    for (const rotate of [false, true]) {
      triangles.length = start
      covered = 0
      const project = (loop) =>
        rotate ? loop.map((p) => new Vector2(p.y, -p.x)) : loop
      for (const ids of ShapeUtils.triangulateShape(
        project(ring),
        rotate ? holes.map(project) : holes,
      )) {
        const tri = ids.map((i) => pts[i])
        covered += ShapeUtils.area(tri)
        triangles.push(tri)
      }
      if (Math.abs(covered - expected) <= eps * pts.length) break
    }
    if (Math.abs(covered - expected) > eps * pts.length) return fallback()
    total += covered
  }
  if (Math.abs(total - area) > eps * patches.length) return fallback()
  for (const tri of triangles) emit(...tri)
}
