import { bitAt, bitId, EMPTY, key, subIndex } from './mesh.js'
import { sampleTile } from './paint.js'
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

// Split a polygon across a grid plane. Both halves use the very same
// intersection vertices so independently movable pieces meet without a seam.
function split(poly, distance) {
  const low = [],
    high = []
  let a = poly.at(-1),
    s = distance(a)
  for (const b of poly) {
    const t = distance(b)
    if ((s > 1e-9 && t < -1e-9) || (s < -1e-9 && t > 1e-9)) {
      const k = s / (s - t)
      const p = a.map((n, i) => n + (b[i] - n) * k)
      low.push(p)
      high.push(p)
    }
    if (t <= 1e-9) low.push(b)
    if (t >= -1e-9) high.push(b)
    a = b
    s = t
  }
  return [low, high]
}

// Bisect at integer coordinates instead of testing the triangle's whole
// bounding volume. A diagonal strip only visits cells that it touches.
function* pieces(tri) {
  const stack = [tri]
  while (stack.length) {
    const poly = stack.pop()
    const p = []
    for (let axis = 0; axis < 3; axis++) {
      let min = Infinity,
        max = -Infinity
      for (const q of poly) {
        min = Math.min(min, q[axis])
        max = Math.max(max, q[axis])
      }
      const lo = Math.floor(min + 1e-8),
        hi = Math.ceil(max - 1e-8)
      if (hi - lo > 1) {
        const at = Math.floor((lo + hi) / 2)
        for (const side of split(poly, (q) => q[axis] - at))
          if (side.length >= 3) stack.push(side)
        break
      }
      p.push(lo)
    }
    if (p.length === 3) yield { poly, p }
  }
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const reverse = (q) => q.map((x) => -x)
const distance = (q, p) => dot(q, p) - q[3]
const stamp = (p, planes) => [...p, 'clip', planes]

// A convex bit is the intersection of its local face planes. At an inside
// corner, remove the convex void instead. For mixed corners, partition only
// that one cell into solid and empty regions along its actual triangle planes.
function fragment(p, faces) {
  const planes = []
  for (const { q } of faces) {
    if (!planes.some((r) => r.every((n, i) => Math.abs(n - q[i]) < 1e-7)))
      planes.push(q)
    if (planes.length > 32)
      throw Error('Too many surface layers within one bit. Try a larger model.')
  }
  if (
    planes.length === 1 ||
    planes.every((q) =>
      faces.every((f) => f.poly.every((x) => distance(q, x) < 1e-7)),
    )
  )
    return stamp(p, planes)
  if (
    planes.every((q) =>
      faces.every((f) => f.poly.every((x) => distance(q, x) > -1e-7)),
    )
  )
    return { solid: null, holes: [stamp(p, planes.map(reverse))] }
  const holes = []
  function partition(polys, path) {
    const q = polys[0].q
    const inside = [],
      outside = []
    for (const face of polys) {
      if (face.poly.every((v) => Math.abs(distance(q, v)) < 1e-7)) continue
      const [a, b] = split(face.poly, (v) => distance(q, v))
      if (a.length >= 3) inside.push({ q: face.q, poly: a })
      if (b.length >= 3) outside.push({ q: face.q, poly: b })
    }
    if (path.length >= 32 || holes.length > 32)
      throw Error('Too many cuts inside one bit.')
    if (inside.length) partition(inside, [...path, q])
    const front = [...path, reverse(q)]
    if (outside.length) partition(outside, front)
    else holes.push(stamp(p, front))
  }
  partition(faces, [])
  return { solid: null, holes }
}

// Sample texture coordinates at the clipped polygon's centroid. Even a
// sliver that misses all three center rays gets a color and its own bit.
function paintFragment(poly, tri, normal, paint, color, axis) {
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3
  let area = 0,
    x = 0,
    y = 0
  const o = poly[0]
  for (let j = 2; j < poly.length; j++) {
    const a = poly[j - 1],
      b = poly[j]
    const w = Math.abs(
      (a[u] - o[u]) * (b[v] - o[v]) - (b[u] - o[u]) * (a[v] - o[v]),
    )
    area += w
    x += w * (a[u] + b[u] + o[u])
    y += w * (a[v] + b[v] + o[v])
  }
  if (area < 1e-10) return
  if (paint) {
    const [a, b, c] = tri
    const dx = x / (3 * area) - a[u],
      dy = y / (3 * area) - a[v]
    const t = (dx * (c[v] - a[v]) - dy * (c[u] - a[u])) / normal[axis]
    const s = ((b[u] - a[u]) * dy - (b[v] - a[v]) * dx) / normal[axis]
    color = sampleTile(paint, 1 - t - s, t, s)
  }
  return { area, color }
}

function* voxelizeGroup(g, budget) {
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
  if (surface.faces.length > 500000) throw Error(tooLarge)
  const fragments = new Map()
  const triangles = []
  let processed = 0
  for (const face of surface.faces) {
    if (processed++ % 128 === 0)
      yield (0.55 * (processed - 1)) / surface.faces.length
    const tri = face.slice(0, 3).map((i) => points[i])
    const [a, b, c] = tri
    const normal = [0, 1, 2].map((i) => {
      const u = (i + 1) % 3,
        v = (i + 2) % 3
      return (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v])
    })
    const length = Math.hypot(...normal)
    if (length < 1e-10) continue
    const axis = normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)))
    const paint =
      face.length === 17 ? [surface.tiles[face[10]], ...face.slice(11)] : null
    const color = face[3]
    triangles.push({ tri, normal, paint, color })
    const n = normal.map((v) => v / length)
    const flat =
      Number.isInteger(a[axis]) && a[axis] === b[axis] && b[axis] === c[axis]
    for (const { poly, p } of pieces(tri)) {
      if (++budget.pieces > 3000000) throw Error(tooLarge)
      if (budget.pieces % 2048 === 0)
        yield (0.55 * (processed - 1)) / surface.faces.length
      const sample = paintFragment(poly, tri, normal, paint, color, axis)
      if (!sample) continue
      // Grid-aligned panels belong to the bit on the solid side only.
      if (flat && normal[axis] > 0 && hi[axis] !== lo[axis]) p[axis]--
      if (p.some((v, i) => v < lo[i] || v >= lo[i] + dims[i])) continue
      const id =
        p[0] - lo[0] + (p[1] - lo[1]) * stride[1] + (p[2] - lo[2]) * stride[2]
      if (!flat) {
        const local = poly.map((q) => q.map((v, i) => v - p[i]))
        const q = [...n, dot(n, local[0])]
        if (!fragments.has(id)) fragments.set(id, [])
        const list = fragments.get(id)
        if (list.length >= 256 || ++budget.fragments > 400000)
          throw Error(tooLarge)
        list.push({ q, poly: local })
      }
      votes[id] |= 8
      if (-sample.area < distance[id]) {
        distance[id] = -sample.area
        colors[id] = sample.color
      }
    }
  }
  // Only use winding to find enclosed interior bits and their nearest paint.
  // Surface occupancy and cuts were determined by 3D intersection above.
  for (let axis = 0; axis < 3; axis++) {
    yield 0.55 + axis * 0.1
    const u = (axis + 1) % 3,
      v = (axis + 2) % 3
    const rays = new Map()
    let hits = 0
    for (const { tri, normal, paint, color } of triangles) {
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
          if ((++budget.work & 32767) === 0) yield 0.55 + axis * 0.1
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
        }
    }
    for (const [id, ray] of rays) {
      if ((++budget.work & 8191) === 0) yield 0.6 + axis * 0.1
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
        if (!b || !winding) continue
        const start = Math.ceil(a.depth - 0.5),
          end = Math.ceil(b.depth - 0.5)
        if ((budget.visits += end - start) > 72000000) throw Error(tooLarge)
        if ((budget.visits & 32767) < end - start) yield 0.6 + axis * 0.1
        for (let z = start; z < end; z++)
          put(z, z + 0.5 - a.depth < b.depth - z - 0.5 ? a : b, 1 << axis)
      }
    }
  }
  // Interior cells need two independent rays. Isolated open triangles
  // contribute a skin but cannot flood an entire column.
  for (let i = 0; i < volume; i++) {
    if (i % 32768 === 0) yield 0.85 + (0.14 * i) / volume
    const mask = votes[i]
    if (!mask || (!(mask & 8) && !(mask & (mask - 1)))) continue
    const x = lo[0] + (i % dims[0]),
      y = lo[1] + (Math.floor(i / dims[0]) % dims[1]),
      z = lo[2] + Math.floor(i / stride[2])
    if (build && bitAt(build, x, y, z) != null) continue
    const faces = fragments.get(i)
    pack(
      bits,
      x,
      y,
      z,
      colors[i],
      faces ? fragment([x, y, z], faces) : undefined,
    )
    if ((++budget.work & 4095) === 0) yield 0.85 + (0.14 * i) / volume
    if (bits.size + budget.cells > 2000000) throw Error('Project limit reached')
  }
  for (const [id, cell] of bits) {
    if ((++budget.work & 16383) === 0) yield 0.99
    if (Array.isArray(cell) && cell.every((c) => c === cell[0]))
      bits.set(id, cell[0])
  }
  if (!votes.some(Boolean) || !bits.size)
    throw Error('Mesh is smaller than a bit. Keep it as a mesh or enlarge it.')
  return next
}

function* convert(doc, index, cells) {
  const budget = {
    work: 0,
    volume: 0,
    samples: 0,
    hits: 0,
    visits: 0,
    pieces: 0,
    fragments: 0,
    cells,
  }
  const selected = doc.groups.map((g, i) =>
    (index == null || i === index) && !g.locked
      ? (g.surface?.faces.length ?? 0)
      : 0,
  )
  const total = selected.reduce((a, b) => a + b, 0)
  const groups = []
  let done = 0
  for (const [i, g] of doc.groups.entries()) {
    let result = g
    if (selected[i]) {
      const steps = voxelizeGroup(g, budget)
      while (true) {
        const step = steps.next()
        if (step.done) {
          result = step.value
          break
        }
        yield {
          name: g.name,
          pieces: budget.pieces,
          fraction: (done + step.value * selected[i]) / total,
          stage:
            step.value < 0.55
              ? 'Slicing surfaces'
              : step.value < 0.85
                ? 'Finding interiors'
                : 'Placing bits',
        }
      }
      done += selected[i]
    }
    budget.cells += groupCells(result)
    if (budget.cells > 2000000) throw Error('Project limit reached')
    groups.push(result)
  }
  yield { fraction: 1, stage: 'Preparing scene', name: doc.name }
  return { ...doc, groups }
}

export function voxelize(doc, index = null, cells = 0) {
  const steps = convert(doc, index, cells)
  let step
  do step = steps.next()
  while (!step.done)
  return step.value
}

// Yield the main thread between bounded batches, including inside one large mesh.
export async function voxelizeAsync(doc, index, cells, progress, signal) {
  const steps = convert(doc, index, cells)
  let last = -Infinity
  for (;;) {
    signal.throwIfAborted()
    const step = steps.next()
    if (step.done) return step.value
    if (performance.now() - last >= 12 || step.value.fraction === 1) {
      progress(step.value)
      await new Promise((resolve) => setTimeout(resolve, 0))
      last = performance.now()
    }
  }
}
