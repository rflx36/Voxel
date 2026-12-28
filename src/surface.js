import {
  BufferGeometry,
  Float32BufferAttribute,
  Vector3,
  Color,
  Quaternion,
  Euler,
  MathUtils,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { geometry } from './mesh.js'
import { checkerUV } from './checker.js'

const vec = (p) => new Vector3(...p)
export const snap = (v, step) => Math.round(v / step) * step || 0
export const edgeKey = (a, b) => (a < b ? a + ':' + b : b + ':' + a)

// Indexed positions carry connectivity. Color and UVs stay on triangle corners
// so a shared vertex can still straddle a texture seam.
export function readSurface(g) {
  const { position, color, uv } = g.attributes
  const points = [],
    faces = [],
    ids = new Map()
  for (let i = 0; i < position.count; i += 3) {
    const face = [],
      tex = []
    for (let j = i; j < i + 3; j++) {
      const p = new Vector3().fromBufferAttribute(position, j).toArray()
      const key = p.join()
      if (!ids.has(key)) {
        ids.set(key, points.length)
        points.push(p)
      }
      face.push(ids.get(key))
      tex.push(uv.getX(j), uv.getY(j))
    }
    faces.push([
      ...face,
      new Color().fromBufferAttribute(color, i).getHex(),
      ...tex,
    ])
  }
  return { points, faces }
}
export function validSurface(s) {
  return (
    s &&
    Array.isArray(s.points) &&
    Array.isArray(s.faces) &&
    s.points.length <= 3000000 &&
    s.faces.length <= 2000000 &&
    s.points.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 3 &&
        p.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e7),
    ) &&
    s.faces.every(
      (f) =>
        Array.isArray(f) &&
        f.length === 10 &&
        f.every((v, i) =>
          i < 3
            ? Number.isInteger(v) && v >= 0 && v < s.points.length
            : i === 3
              ? Number.isInteger(v) && v >= 0 && v <= 0xffffff
              : Number.isFinite(v) && Math.abs(v) < 1e8,
        ),
    )
  )
}
// Keep triangle order stable for picking, GLB export and component edits.
export function groupGeometry(g, merged = false) {
  if (!g.surface) return geometry(g.bits, merged)
  const surface = surfaceGeometry(g.surface)
  if (!g.build?.size) return surface
  const blocks = geometry(g.build)
  const combined = mergeGeometries([surface, blocks])
  combined.computeBoundingBox()
  surface.dispose()
  blocks.dispose()
  return combined
}

export function surfaceGeometry({ points, faces }) {
  const g = new BufferGeometry(),
    pos = [],
    uv = [],
    rgb = []
  for (const f of faces) {
    const color = new Color(f[3])
    for (let j = 0; j < 3; j++) {
      pos.push(...points[f[j]])
      uv.push(f[4 + 2 * j], f[5 + 2 * j])
      rgb.push(color.r, color.g, color.b)
    }
  }
  for (const [name, arr] of Object.entries({ position: pos, uv, color: rgb }))
    g.setAttribute(name, new Float32BufferAttribute(arr, name === 'uv' ? 2 : 3))
  g.computeVertexNormals()
  g.computeBoundingBox()
  return g
}

export function edges(f) {
  return [
    [f[0], f[1]],
    [f[1], f[2]],
    [f[2], f[0]],
  ]
}
export function faceNormal({ points, faces }, id) {
  const [a, b, c] = faces[id].slice(0, 3).map((i) => vec(points[i]))
  return b.sub(a).cross(c.sub(a)).normalize()
}
export function region(surface, id) {
  const normal = faceNormal(surface, id)
  const links = new Map()
  surface.faces.forEach((face, i) => {
    if (normal.dot(faceNormal(surface, i)) < 0.999999) return
    for (const [a, b] of edges(face)) {
      const key = edgeKey(a, b)
      if (!links.has(key)) links.set(key, [])
      links.get(key).push(i)
    }
  })
  const result = new Set([id])
  for (const i of result)
    for (const [a, b] of edges(surface.faces[i]))
      for (const other of links.get(edgeKey(a, b)) || []) result.add(other)
  return [...result]
}

export function selectedVertices(surface, kind, selection) {
  if (kind === 'Vertex') return [...selection]
  return [
    ...new Set(
      selection.flatMap((i) =>
        kind === 'Edge'
          ? i.split(':').map(Number)
          : surface.faces[i].slice(0, 3),
      ),
    ),
  ]
}

function sideTriangle(points, a, b, c, color) {
  const n = faceNormal({ points, faces: [[a, b, c]] }, 0).toArray()
  const axis = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)))
  const uv = []
  for (const i of [a, b, c]) checkerUV(points[i], axis, Math.sign(n[axis]), uv)
  return [a, b, c, color, ...uv]
}

// Edges are derived from live faces. Re-indexing on deletion removes unused
// points and the diagonal shared by two deleted triangles.
export function deleteFaces(surface, selection) {
  const removed = new Set(selection)
  const points = [],
    faces = [],
    ids = new Map()
  surface.faces.forEach((f, i) => {
    if (removed.has(i)) return
    const face = f.slice()
    for (let j = 0; j < 3; j++) {
      const v = f[j]
      if (!ids.has(v)) {
        ids.set(v, points.length)
        points.push(surface.points[v])
      }
      face[j] = ids.get(v)
    }
    faces.push(face)
  })
  return { points, faces }
}

export const rotation = (angles) =>
  new Quaternion().setFromEuler(new Euler(...angles.map(MathUtils.degToRad)))
export function transformSurface(
  source,
  kind,
  selection,
  op,
  delta,
  pivot,
  basis,
  step,
) {
  if (!selection.length || !delta.every(Number.isFinite)) return source
  if (op === 'Delete')
    return kind === 'Face' ? deleteFaces(source, selection) : source
  if (
    (op === 'Extrude' && kind !== 'Face') ||
    (op === 'Rotate' && kind === 'Vertex')
  )
    return source
  const chosen = selectedVertices(source, kind, selection)
  const center = vec(pivot),
    axes = rotation(basis)
  const turn = axes
    .clone()
    .multiply(rotation(delta))
    .multiply(axes.clone().invert())
  const points = source.points.slice(),
    faces = source.faces.slice()
  const duplicates = new Map()
  const boundary = new Map(),
    rim = new Set()
  if (op === 'Extrude') {
    for (const i of selection) {
      const f = faces[i]
      for (const [a, b] of edges(f)) {
        const key = edgeKey(a, b)
        if (!boundary.delete(key)) boundary.set(key, [a, b, f[3]])
      }
    }
    for (const [a, b] of boundary.values()) {
      rim.add(a)
      rim.add(b)
    }
  }
  let changed = false
  for (const i of chosen) {
    const start = vec(points[i])
    const end =
      op === 'Rotate'
        ? start.clone().sub(center).applyQuaternion(turn).add(center)
        : start.clone().add(vec(delta))
    const moved = end.toArray().map((v) => snap(v, step))
    if (moved.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7))
      return source
    if (!start.equals(vec(moved))) changed = true
    if (op === 'Extrude' && rim.has(i)) {
      duplicates.set(i, points.length)
      points.push(moved)
    } else points[i] = moved
  }
  if (!changed) return source
  if (op === 'Extrude') {
    for (const i of selection) {
      const f = faces[i]
      faces[i] = [
        ...f.slice(0, 3).map((j) => duplicates.get(j) ?? j),
        ...f.slice(3),
      ]
    }
    for (const [a, b, color] of boundary.values()) {
      const c = duplicates.get(b),
        d = duplicates.get(a)
      faces.push(
        sideTriangle(points, a, b, c, color),
        sideTriangle(points, a, c, d, color),
      )
    }
  }
  // Avoid introducing collapsed triangles or zero-area extrusion walls.
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i]
    if (
      f === source.faces[i] &&
      points[f[0]] === source.points[f[0]] &&
      points[f[1]] === source.points[f[1]] &&
      points[f[2]] === source.points[f[2]]
    )
      continue
    if (!faceNormal({ points, faces }, i).lengthSq()) return source
  }
  return { points, faces }
}
