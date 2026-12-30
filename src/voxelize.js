import { profilePoints, validCylinder } from './cylinder.js'
import { bitAt, bitId, EMPTY, key, subIndex } from './mesh.js'
import { sampleTile } from './paint.js'
import { coverage, dimensions, orientations, rampPlanes } from './ramp.js'
import { groupCells } from './project.js'

const epsilon = 1e-5
const tooLarge = 'Model too large to voxelize at 1 bit. Try a smaller group.'

// GLB vertices are relative to the node pivot. Recover the grid phase for
// objects centered on half bits without moving the pivot or its children.
function gridShift(points, axis) {
  const fractions = new Map()
  for (const p of points) {
    const f = Math.round((Math.round(p[axis]) - p[axis]) * 10000) / 10000
    const offset = f === -0.5 ? 0.5 : f
    fractions.set(offset, (fractions.get(offset) ?? 0) + 1)
  }
  for (const [f, count] of fractions) if (count > points.length / 2) return f
  return 0
}

function pack(bits, x, y, z, color, cut) {
  const id = key(x >> 1, y >> 1, z >> 1)
  let cell = bits.get(id)
  if (!Array.isArray(cell)) {
    cell = Array(8).fill(cell ?? EMPTY)
    bits.set(id, cell)
  }
  cell[subIndex(x, y, z)] = color
  if (cut) (bits.cuts ??= new Map()).set(bitId(x, y, z), cut)
}

// Keep an exact ramp when a triangle describes an integer-grid incline.
function incline(tri, normal) {
  const axes = [0, 1, 2].filter((i) => Math.abs(normal[i]) > epsilon)
  if (axes.length !== 2) return
  const [axis, run] = axes
  const low = [],
    size = []
  for (let i = 0; i < 3; i++) {
    const values = tri.map((p) => p[i])
    const min = Math.min(...values),
      max = Math.max(...values)
    low.push(Math.floor(min + epsilon))
    size.push(Math.ceil(max - epsilon) - low[i])
  }
  if (
    size.some((s) => s < 1 || s > 1024) ||
    size[0] * size[1] * size[2] > 16000000
  )
    return
  const dir = orientations.findIndex(
    (o) =>
      o.axis === axis &&
      o.run === run &&
      o.sign === Math.sign(normal[axis]) &&
      o.way === Math.sign(normal[run]),
  )
  const stamp = [...low, 1, size[axis], dir, size[run], size[3 - axis - run]]
  const [plane] = rampPlanes(stamp)
  if (tri.every((p) => Math.abs(plane.distance(...p)) < epsilon * plane.length))
    return stamp
}

// Match repeated side panels of exported octagons and 16-sided rims. The
// projected edge fixes scale and center. Require a ring of matching panels
// before restoring curved cuts, so a single bevel remains a plain slope.
const profiles = [2, 3].map((profile) => [profile, profilePoints(1, profile)])
function collectRound(rings, tri, normal, color) {
  const axis = normal.findIndex((n) => Math.abs(n) < epsilon)
  if (axis < 0) return
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3
  if (Math.abs(normal[u]) < epsilon || Math.abs(normal[v]) < epsilon) return
  const z = tri.map((p) => p[axis]),
    low = Math.min(...z),
    length = Math.max(...z) - low
  if (
    !Number.isInteger(low) ||
    !Number.isInteger(length) ||
    length < 1 ||
    length > 1024
  )
    return
  const a = tri[0],
    b = tri.find((p) => Math.abs(p[u] - a[u]) > epsilon)
  if (!b) return
  for (const [profile, points] of profiles)
    for (let i = 0; i < points.length; i++) {
      const [x, y] = points[i],
        [s, t] = points[(i + 1) % points.length]
      if (Math.abs(s - x) < epsilon || Math.abs(t - y) < epsilon) continue
      const width = Math.round((b[u] - a[u]) / (s - x))
      if (
        width < 2 ||
        width > 384 ||
        Math.abs((t - y) * width - (b[v] - a[v])) > epsilon ||
        Math.abs((s - x) * width - (b[u] - a[u])) > epsilon
      )
        continue
      const start = []
      start[axis] = low
      start[u] = Math.round(a[u] - width * x)
      start[v] = Math.round(a[v] - width * y)
      if (
        Math.abs(start[u] + width * x - a[u]) > epsilon ||
        Math.abs(start[v] + width * y - a[v]) > epsilon
      )
        continue
      const stamp = [...start, width, length, axis, profile]
      if (!validCylinder(stamp)) continue
      const hole = normal[u] * (t - y) < 0
      const key = stamp.join() + hole
      if (!rings.has(key)) rings.set(key, { stamp, hole, edges: new Map() })
      rings.get(key).edges.set(i, { a, b, color })
    }
}

function restoreRounds(rings, lo, dims, stride, votes, colors, cuts, budget) {
  for (const { stamp, hole, edges } of rings.values()) {
    if (edges.size < (stamp[6] === 3 ? 9 : 6)) continue
    const axis = stamp[5],
      u = (axis + 1) % 3,
      v = (axis + 2) % 3
    if (
      dimensions(stamp).some(
        (n, i) => stamp[i] < lo[i] || stamp[i] + n > lo[i] + dims[i],
      )
    )
      continue
    const inner = { solid: null, holes: [stamp] }
    for (const { a, b, color } of edges.values()) {
      const p = []
      for (
        let x = Math.floor(Math.min(a[u], b[u]));
        x < Math.max(a[u], b[u]);
        x++
      ) {
        p[u] = x
        for (
          let y = Math.floor(Math.min(a[v], b[v]));
          y < Math.max(a[v], b[v]);
          y++
        ) {
          p[v] = y
          p[axis] = stamp[axis]
          if (coverage(stamp, ...p) !== 1) continue
          if ((budget.visits += stamp[4]) > 72000000) throw Error(tooLarge)
          for (let j = 0; j < stamp[4]; j++) {
            const id =
              (x - lo[u]) * stride[u] +
              (y - lo[v]) * stride[v] +
              (stamp[axis] + j - lo[axis]) * stride[axis]
            if (!votes[id]) colors[id] = color
            votes[id] |= 8
            const previous = cuts.get(id)
            if (hole)
              cuts.set(
                id,
                previous?.length === 7
                  ? { solid: previous, holes: [stamp] }
                  : inner,
              )
            else
              cuts.set(
                id,
                previous?.holes
                  ? { solid: stamp, holes: previous.holes }
                  : stamp,
              )
          }
        }
      }
    }
  }
}

function voxelizeGroup(g, budget) {
  const { surface, build, ...next } = g
  const bits = (next.bits = new Map())
  if (build) {
    for (const [id, cell] of build)
      bits.set(id, Array.isArray(cell) ? cell.slice() : cell)
    if (build.cuts) bits.cuts = new Map(build.cuts)
  }
  const shift = [0, 1, 2].map((i) => (build ? 0 : gridShift(surface.points, i)))
  next.pivot = g.pivot.map((v, i) => v + shift[i])
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity]
  const points = surface.points.map((p) =>
    p.map((value, i) => {
      let v = value + shift[i]
      if (Math.abs(v - Math.round(v)) < epsilon) v = Math.round(v)
      lo[i] = Math.min(lo[i], Math.floor(v))
      hi[i] = Math.max(hi[i], Math.ceil(v))
      return v
    }),
  )
  if (lo.some((v, i) => v < -64000 || hi[i] > 64000))
    throw Error('Mesh outside the voxel grid')
  const dims = hi.map((v, i) => Math.max(1, v - lo[i]))
  const volume = dims[0] * dims[1] * dims[2]
  if (volume > 8000000 || (budget.volume += volume) > 24000000)
    throw Error(tooLarge)
  const stride = [1, dims[0], dims[0] * dims[1]]
  const votes = new Uint8Array(volume)
  const colors = new Uint32Array(volume)
  const distance = new Float32Array(volume).fill(Infinity)
  const cuts = new Map()
  if (surface.faces.length > 500000) throw Error(tooLarge)
  const rings = new Map()
  const triangles = surface.faces.map((face) => {
    const tri = [points[face[0]], points[face[1]], points[face[2]]]
    const [a, b, c] = tri
    const normal = [0, 1, 2].map((i) => {
      const u = (i + 1) % 3,
        v = (i + 2) % 3
      return (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v])
    })
    const paint =
      face.length === 17 ? [surface.tiles[face[10]], ...face.slice(11)] : null
    collectRound(rings, tri, normal, face[3])
    return { tri, normal, paint, color: face[3], stamp: incline(tri, normal) }
  })

  // Rasterize the triangles into three sets of parallel rays. Each ray
  // samples the actual paint UV at the intersection, not a triangle average.
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3,
      v = (axis + 2) % 3
    const rays = new Map()
    let hits = 0
    for (const { tri, normal, paint, color, stamp } of triangles) {
      const det = normal[axis]
      if (Math.abs(det) < 1e-10) continue
      const [a, b, c] = tri
      const x0 = Math.floor(Math.min(a[u], b[u], c[u])),
        x1 = Math.ceil(Math.max(a[u], b[u], c[u]))
      const y0 = Math.floor(Math.min(a[v], b[v], c[v])),
        y1 = Math.ceil(Math.max(a[v], b[v], c[v]))
      if ((budget.samples += (x1 - x0) * (y1 - y0)) > 32000000)
        throw Error(tooLarge)
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          // A tiny consistent offset resolves rays through shared diagonals.
          const dx = x + 0.50000013 - a[u],
            dy = y + 0.50000031 - a[v]
          const t = (dx * (c[v] - a[v]) - dy * (c[u] - a[u])) / det
          const s = ((b[u] - a[u]) * dy - (b[v] - a[v]) * dx) / det
          if (t < 0 || s < 0 || t + s > 1) continue
          const depth =
            a[axis] + t * (b[axis] - a[axis]) + s * (c[axis] - a[axis])
          const id = (x - lo[u]) * stride[u] + (y - lo[v]) * stride[v]
          let ray = rays.get(id)
          if (!ray) rays.set(id, (ray = []))
          if (rays.size > 300000 || ++hits > 1000000 || ++budget.hits > 6000000)
            throw Error(tooLarge)
          ray.push({
            depth,
            sign: Math.sign(det),
            color: paint ? sampleTile(paint, 1 - t - s, t, s) : color,
          })
          if (stamp) {
            const p = []
            p[u] = x
            p[v] = y
            p[axis] = Math.floor(depth)
            if (
              dimensions(stamp).every(
                (size, i) => p[i] >= stamp[i] && p[i] < stamp[i] + size,
              ) &&
              coverage(stamp, ...p) === 1
            )
              cuts.set(id + (p[axis] - lo[axis]) * stride[axis], stamp)
          }
        }
    }
    for (const [id, ray] of rays) {
      ray.sort((a, b) => a.depth - b.depth)
      const put = (z, hit, flag) => {
        const index = id + (z - lo[axis]) * stride[axis]
        const d = Math.abs(z + 0.5 - hit.depth)
        votes[index] |= flag
        if (d < distance[index]) {
          colors[index] = hit.color
          distance[index] = d
        }
      }
      let winding = 0
      for (let i = 0; i < ray.length; i++) {
        const a = ray[i],
          b = ray[i + 1]
        winding += a.sign
        // A lone surface still needs a one-bit skin, even on an open mesh.
        const skin =
          hi[axis] === lo[axis]
            ? lo[axis]
            : Math.floor(a.depth - a.sign * epsilon)
        if (skin >= lo[axis] && skin < lo[axis] + dims[axis]) put(skin, a, 8)
        if (!b || !winding) continue
        const start = Math.ceil(a.depth - 0.5),
          end = Math.ceil(b.depth - 0.5)
        if ((budget.visits += end - start) > 72000000) throw Error(tooLarge)
        for (let z = start; z < end; z++)
          put(z, z + 0.5 - a.depth < b.depth - z - 0.5 ? a : b, 1 << axis)
      }
    }
  }
  restoreRounds(rings, lo, dims, stride, votes, colors, cuts, budget)
  // Interior cells need two independent rays. Isolated open triangles
  // contribute a skin but cannot flood an entire column.
  for (let i = 0; i < volume; i++) {
    const mask = votes[i]
    if (!mask || (!(mask & 8) && !(mask & (mask - 1)))) continue
    const x = lo[0] + (i % dims[0]),
      y = lo[1] + (Math.floor(i / dims[0]) % dims[1]),
      z = lo[2] + Math.floor(i / stride[2])
    if (build && bitAt(build, x, y, z) != null) continue
    pack(bits, x, y, z, colors[i], cuts.get(i))
    if (bits.size + budget.cells > 2000000) throw Error('Project limit reached')
  }
  for (const [id, cell] of bits)
    if (Array.isArray(cell) && cell.every((c) => c === cell[0]))
      bits.set(id, cell[0])
  if (!votes.some(Boolean) || !bits.size)
    throw Error('Mesh is smaller than a bit. Keep it as a mesh or enlarge it.')
  return next
}

export function voxelize(doc, index = null, cells = 0) {
  const budget = { volume: 0, samples: 0, hits: 0, visits: 0, cells }
  const groups = doc.groups.map((g, i) => {
    const convert =
      (index == null || i === index) && g.surface?.faces.length && !g.locked
    const result = convert ? voxelizeGroup(g, budget) : g
    budget.cells += groupCells(result)
    if (budget.cells > 2000000) throw Error('Project limit reached')
    return result
  })
  return { ...doc, groups }
}
