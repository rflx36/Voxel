import {
  Color,
  DataTexture,
  Float32BufferAttribute,
  NearestFilter,
  SRGBColorSpace,
  Triangle,
  Vector3,
} from 'three'
import { sampleTile } from './paint.js'

const padding = 4
const maxSize = 4096

export class CleanUVError extends Error {}

// The optimized mesh is triangle soup. Reconstruct connectivity from positions
// alone so old paint seams and changes of color can't split a flat panel.
function panels(source) {
  const { position, normal } = source.attributes
  const count = position.count / 3
  const roots = new Int32Array(count)
  const points = new Map()
  const edges = new Map()
  const p = new Vector3(),
    n = new Vector3(),
    other = new Vector3()
  function root(i) {
    while (roots[i] !== i) {
      roots[i] = roots[roots[i]]
      i = roots[i]
    }
    return i
  }
  function vertex(i) {
    const key = p.fromBufferAttribute(position, i).toArray().join()
    if (!points.has(key)) points.set(key, points.size)
    return points.get(key)
  }
  for (let i = 0; i < count; i++) {
    roots[i] = i
    const ids = [vertex(3 * i), vertex(3 * i + 1), vertex(3 * i + 2)]
    for (let j = 0; j < 3; j++) {
      const a = ids[j],
        b = ids[(j + 1) % 3]
      if (a === b) continue
      const key = Math.min(a, b) * position.count + Math.max(a, b)
      // Only join pairs that traverse the edge in opposite directions.
      const face = a < b ? i + 1 : -i - 1
      const prev = edges.get(key)
      if (prev == null) edges.set(key, face)
      else if (typeof prev === 'number' && prev * face < 0)
        edges.set(key, [Math.abs(prev) - 1, i])
      else edges.set(key, 0) // stacked or non-manifold faces
    }
  }
  for (const pair of edges.values()) {
    if (!Array.isArray(pair)) continue
    const a = root(pair[0]),
      b = root(pair[1])
    if (a === b) continue
    n.fromBufferAttribute(normal, a * 3).normalize()
    other.fromBufferAttribute(normal, b * 3).normalize()
    if (n.dot(other) > 1 - 1e-9) roots[b] = a
  }
  const groups = new Map()
  for (let i = 0; i < count; i++) {
    const id = root(i)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(i)
  }
  return groups.values()
}

// Orthonormal axes preserve area on inclines. Image rows go down in glTF.
function project(source, faces, coords) {
  const { position, normal } = source.attributes
  const n = new Vector3().fromBufferAttribute(normal, 3 * faces[0]).normalize()
  const u =
    Math.abs(n.y) > 0.99999
      ? new Vector3(0, 0, -Math.sign(n.y)).cross(n).normalize()
      : new Vector3(0, 1, 0).cross(n).normalize()
  const v = u.clone().cross(n)
  const p = new Vector3()
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const face of faces) {
    for (let i = 3 * face; i < 3 * face + 3; i++) {
      p.fromBufferAttribute(position, i)
      const x = p.dot(u),
        y = p.dot(v)
      coords[2 * i] = x
      coords[2 * i + 1] = y
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  return { source, faces, coords, left, top, right, bottom }
}

// One bit maps to one pixel across every visible mesh. A shelf contains only
// disjoint padded rectangles, including for identical or single-color parts.
function pack(charts) {
  let area = 0
  for (const c of charts) {
    c.w = Math.ceil(c.right - c.left) + 2 * padding
    c.h = Math.ceil(c.bottom - c.top) + 2 * padding
    area += c.w * c.h
  }
  charts.sort((a, b) => b.h - a.h || b.w - a.w)
  for (let size = 64; size <= maxSize; size *= 2) {
    if (area > size * size) continue
    let x = 0,
      y = 0,
      row = 0
    for (const c of charts) {
      if (x + c.w > size) {
        x = 0
        y += row
        row = 0
      }
      if (c.w > size || y + c.h > size) {
        y = Infinity
        break
      }
      c.x = x
      c.y = y
      row = Math.max(row, c.h)
      x += c.w
    }
    if (y + row <= size) return size
  }
  throw new CleanUVError(
    'Clean UV exceeds 4096 px. Hide some groups and export in batches.',
  )
}

function pixel(data, i, rgb) {
  data[i] = rgb >> 16
  data[i + 1] = rgb >> 8
  data[i + 2] = rgb
  data[i + 3] = 255
}

// Interpolate the original paint in the new chart, never the reverse.
// This includes manual mesh edits, imported textures and voxel paint tiles.
function bakeFace(data, size, coords, face, paint, solid) {
  const i = 6 * face
  const x = coords[i],
    y = coords[i + 1]
  const x1 = coords[i + 2],
    y1 = coords[i + 3]
  const x2 = coords[i + 4],
    y2 = coords[i + 5]
  const bx = x1 - x,
    by = y1 - y,
    cx = x2 - x,
    cy = y2 - y
  const det = bx * cy - by * cx
  if (!det) return
  const right = Math.ceil(Math.max(x, x1, x2))
  const bottom = Math.ceil(Math.max(y, y1, y2))
  const left = Math.floor(Math.min(x, x1, x2))
  // Half a pixel projected onto each triangle edge normal. Together with
  // the pixel bounds above, these tests detect partial triangle coverage.
  let triangle, point, weights
  const half = 0.5 / Math.abs(det)
  const da = half * (Math.abs(by - cy) + Math.abs(bx - cx))
  const db = half * (Math.abs(cx) + Math.abs(cy))
  const dc = half * (Math.abs(bx) + Math.abs(by))
  for (let r = Math.floor(Math.min(y, y1, y2)); r < bottom; r++) {
    for (let col = left; col < right; col++) {
      const dx = col + 0.5 - x,
        dy = r + 0.5 - y
      const b = (dx * cy - dy * cx) / det
      const c = (dy * bx - dx * by) / det
      const a = 1 - b - c
      const k = 4 * (r * size + col)
      if (Math.min(a, b, c) >= -1e-8) {
        pixel(data, k, paint ? sampleTile(paint, a, b, c) : solid)
      } else if (!data[k + 3] && a > -da && b > -db && c > -dc) {
        // A thin slope can cross an entire row without hitting a center.
        // Give it an opaque texel, but let any center hit take priority.
        if (!paint) {
          pixel(data, k, solid)
          continue
        }
        if (!triangle) {
          triangle = new Triangle(
            new Vector3(x, y), new Vector3(x1, y1), new Vector3(x2, y2),
          )
          point = new Vector3()
          weights = new Vector3()
        }
        point.set(col + 0.5, r + 0.5, 0)
        triangle.closestPointToPoint(point, point)
        triangle.getBarycoord(point, weights)
        pixel(data, k, sampleTile(paint, weights.x, weights.y, weights.z))
      }
    }
  }
}

// Dilate into the margins and the edges of cutouts, constrained to this
// island's rectangle. Temporary alpha values mark each successive ring.
function bleed(data, size, chart) {
  const { x, y, w, h } = chart
  const stride = size * 4
  const neighbors = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]
  for (let step = 1; step <= padding; step++) {
    for (let r = y; r < y + h; r++) {
      for (let col = x; col < x + w; col++) {
        const k = r * stride + col * 4
        if (data[k + 3]) continue
        for (const [dx, dy] of neighbors) {
          const px = col + dx,
            py = r + dy
          if (px < x || px >= x + w || py < y || py >= y + h) continue
          const j = py * stride + px * 4
          if (data[j + 3] !== 256 - step) continue
          data[k] = data[j]
          data[k + 1] = data[j + 1]
          data[k + 2] = data[j + 2]
          data[k + 3] = 255 - step
          break
        }
      }
    }
  }
}

export function cleanAtlas(sources) {
  const charts = []
  const coordinates = sources.map((source) => {
    const coords = new Float64Array(source.attributes.position.count * 2)
    for (const faces of panels(source))
      charts.push(project(source, faces, coords))
    return coords
  })
  const size = pack(charts)
  const data = new Uint8Array(size * size * 4)
  const color = new Color()
  for (const chart of charts) {
    const { source, coords, x, y, left, top } = chart
    for (const face of chart.faces) {
      for (let k = face * 6; k < face * 6 + 6; k += 2) {
        coords[k] = x + padding + (coords[k] - left)
        coords[k + 1] = y + padding + (coords[k + 1] - top)
      }
      const rgb = color
        .fromBufferAttribute(source.attributes.color, face * 3)
        .getHex()
      bakeFace(data, size, coords, face, source.paint?.[face], rgb)
    }
    bleed(data, size, chart)
  }
  for (let i = 3; i < data.length; i += 4) if (data[i]) data[i] = 255
  const map = new DataTexture(data, size, size)
  map.name = 'Clean UV'
  map.colorSpace = SRGBColorSpace
  map.minFilter = map.magFilter = NearestFilter
  map.needsUpdate = true
  const uvs = coordinates.map((coords) => {
    for (let i = 0; i < coords.length; i++) coords[i] /= size
    return new Float32BufferAttribute(coords, 2)
  })
  return { map, uvs }
}
