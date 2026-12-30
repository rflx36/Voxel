import {
  BufferGeometry,
  Float32BufferAttribute,
  Color,
  ShapeUtils,
  Vector2,
} from 'three'

import { projectPaint, AtlasOverflow } from './paint.js'
import { boundaryPlanes } from './ramp.js'
import {
  sidePatch,
  inclinePatches,
  square,
  triangulatePatches,
} from './ramp-mesh.js'
import { checkerUV } from './checker.js'

export const BLOCK = 16
// Blocks are editing units. A meter spans two full blocks.
export const BITS_PER_STUD = 8
export const STUDS_PER_METER = 4
export const BITS_PER_METER = BITS_PER_STUD * STUDS_PER_METER
// Balanced digits keep signed coordinates exact even for sparse, disconnected shapes.
const CELL = 65536,
  stride = [1, CELL, CELL * CELL]
export const key = (x, y, z) => x + CELL * (y + CELL * z)
export function unpack(k) {
  const x = (k << 16) >> 16,
    t = (k - x) / CELL,
    y = (t << 16) >> 16
  return [x, y, (t - y) / CELL]
}

// Each stored cell covers 2³ fine bits. Uniform cells need just one color.
// Mixed cells have eight entries, indexed by the low bit of each coordinate.
export const EMPTY = -1
export const subIndex = (x, y, z) => (x & 1) | ((y & 1) << 1) | ((z & 1) << 2)
export const bitId = (x, y, z) =>
  key(x >> 1, y >> 1, z >> 1) * 8 + subIndex(x, y, z)
export const cutAt = (bits, x, y, z) => bits.cuts?.get(bitId(x, y, z))
export function bitAt(bits, x, y, z) {
  const cell = bits.get(key(x >> 1, y >> 1, z >> 1))
  if (!Array.isArray(cell)) return cell
  const color = cell[subIndex(x, y, z)]
  return color === EMPTY ? undefined : color
}

const counts = new WeakMap()
export function bitCount(bits) {
  if (!counts.has(bits)) {
    let count = 0
    for (const c of bits.values()) {
      if (Array.isArray(c)) {
        for (const v of c) if (v !== EMPTY) count++
      } else count += 8
    }
    counts.set(bits, count)
  }
  return counts.get(bits)
}

// Planar contour keys need one extra bit of precision on each axis.
const S = 2 * CELL
const planeX = (p) => (p << 15) >> 15

function inside(point, loop) {
  let yes = false
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const a = loop[i],
      b = loop[j]
    if (
      a.y > point.y != b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    )
      yes = !yes
  }
  return yes
}

// Extract exposed edges in CCW order. At a diagonal contact, stay on the left cell.
const step = [1, S, -1, -S]
function borders(cells) {
  const edges = new Map()
  const put = (p, d) => edges.set(p, (edges.get(p) || 0) | (1 << d))
  for (const p of cells) {
    if (!cells.has(p - S)) put(p, 0)
    if (!cells.has(p + 1)) put(p + 1, 1)
    if (!cells.has(p + S)) put(p + 1 + S, 2)
    if (!cells.has(p - 1)) put(p + S, 3)
  }
  const outer = [],
    holes = []
  while (edges.size) {
    const start = edges.keys().next().value,
      ring = []
    let p = start,
      d = 31 - Math.clz32(edges.get(p)),
      initial = d
    do {
      const mask = edges.get(p) ^ (1 << d)
      if (mask) edges.set(p, mask)
      else edges.delete(p)
      p += step[d]
      const next = edges.get(p)
      const turn =
        p === start
          ? initial
          : next & (1 << (d + 1) % 4)
            ? (d + 1) % 4
            : next & (1 << d)
              ? d
              : (d + 3) % 4
      if (turn !== d) {
        const x = planeX(p)
        ring.push(new Vector2(x, (p - x) / S))
      }
      d = turn
    } while (p !== start)
    const area = ShapeUtils.area(ring)
    if (area > 0) outer.push({ ring, area, holes: [] })
    else holes.push(ring)
  }
  outer.sort((a, b) => a.area - b.area)
  for (const hole of holes) {
    const owner = outer.find((o) =>
      inside(hole[0].clone().lerp(hole[1], 0.5), o.ring),
    )
    if (!owner) return []
    owner.holes.push(hole)
  }
  return outer
}

function triangulate(cells, emit) {
  const pieces = []
  let area = 0
  for (const { ring, holes } of borders(cells)) {
    const faces = ShapeUtils.triangulateShape(ring, holes)
    const pts = ring.concat(...holes)
    for (const [a, b, c] of faces) {
      const u = pts[a],
        v = pts[b],
        w = pts[c]
      const size = (v.x - u.x) * (w.y - u.y) - (v.y - u.y) * (w.x - u.x)
      if (size > 0) {
        area += size
        pieces.push([u, v, w])
      }
    }
  }
  if (area === 2 * cells.size) {
    for (const tri of pieces) emit(...tri)
    return
  }
  // Degenerate, self-touching contours can confuse ear clipping. Preserve every bit.
  for (const p of cells) {
    let width = 1,
      height = 1
    while (cells.has(p + width)) width++
    rows: while (true) {
      for (let x = 0; x < width; x++)
        if (!cells.has(p + height * S + x)) break rows
      height++
    }
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) cells.delete(p + y * S + x)
    const x = planeX(p),
      y = (p - x) / S
    const a = { x, y },
      b = { x: x + width, y },
      c = { x: x + width, y: y + height },
      d = { x, y: y + height }
    emit(a, b, c)
    emit(a, c, d)
  }
}

export function geometry(bits, mergeColors = false) {
  try {
    return buildGeometry(bits, mergeColors)
  } catch (e) {
    if (!(e instanceof AtlasOverflow) || !mergeColors) throw e
    return buildGeometry(bits, false)
  }
}
function buildGeometry(bits, mergeColors) {
  const paint = { area: 0, faces: [] }
  const pos = [],
    norm = [],
    rgb = [],
    uv = [],
    planes = Array.from({ length: 6 }, () => new Map())
  // Uniform models can be meshed on the original lattice. When there is
  // fine detail, only subdivide visible faces and the mixed cells themselves.
  const cuts = bits.cuts
  const cutCells = new Set()
  if (cuts) for (const id of cuts.keys()) cutCells.add(Math.floor(id / 8))
  const inclines = new Map()
  let unit = cuts?.size ? 1 : 2
  for (const c of bits.values())
    if (Array.isArray(c)) {
      unit = 1
      break
    }
  function face(side, at, color, u, v, width, patch) {
    const id = at * 16777216 + (mergeColors ? 0 : color)
    let plane = planes[side].get(id)
    if (!plane) {
      plane = { at, tint: color, color: new Color(color), cells: new Set() }
      planes[side].set(id, plane)
    }
    if (color !== plane.tint) plane.mixed = true
    if (patch) {
      ;(plane.patches ??= []).push(patch)
      return
    }
    const p = u + S * v
    plane.cells.add(p)
    if (width === 2) {
      plane.cells.add(p + 1)
      plane.cells.add(p + S)
      plane.cells.add(p + S + 1)
    }
  }
  for (const [k, cell] of bits) {
    const pt = unpack(k)
    for (let side = 0; side < 6; side++) {
      const a = side % 3,
        b = (a + 1) % 3,
        c = (a + 2) % 3
      const sign = side < 3 ? 1 : -1,
        outer = sign > 0 ? 1 : 0
      const nk = k + stride[a] * sign
      const neighbor = bits.get(nk)
      const clipped = cuts?.size && (cutCells.has(k) || cutCells.has(nk))
      if (!clipped && !Array.isArray(cell) && !Array.isArray(neighbor)) {
        if (neighbor === undefined) {
          const w = 2 / unit
          face(side, (pt[a] + outer) * w, cell, pt[b] * w, pt[c] * w, w)
        }
        continue
      }
      // An interior neighbor is in the same cell. Across its boundary
      // the same sub-index bit flips, this time in the adjacent cell.
      const mask = 1 << a
      for (let i = 0; i < 8; i++) {
        const color = Array.isArray(cell) ? cell[i] : cell
        if (color === EMPTY) continue
        const offset = (i >> a) & 1
        const target = offset === outer ? neighbor : cell
        const other = Array.isArray(target) ? target[i ^ mask] : target
        if (clipped) {
          const own = cuts.get(k * 8 + i)
          const across = cuts.get((offset === outer ? nk : k) * 8 + (i ^ mask))
          if (own || across) {
            const p = pt.map((v, j) => 2 * v + ((i >> j) & 1))
            if (own && side === 0)
              for (const plane of boundaryPlanes(own)) {
                const { normal, intercept } = plane
                const patches = inclinePatches(own, p, plane)
                if (!patches.length) continue
                // Equivalent planes from different brush origins may differ
                // by floating-point noise. Use the contour welding tolerance.
                const id = [
                  ...normal.map((n) => Math.round(n * 1e10)),
                  Math.round(intercept * normal[plane.projection] * 1e7),
                  mergeColors ? 0 : color,
                ].join()
                if (!inclines.has(id))
                  inclines.set(id, {
                    normal,
                    plane,
                    tint: color,
                    shade: new Color(color),
                    patches: [],
                  })
                const incline = inclines.get(id)
                if (color !== incline.tint) incline.mixed = true
                // At 45 degrees a cylinder and a wedge may project the same
                // face onto different axes. Trace both in the first frame.
                if (plane.projection !== incline.plane.projection) {
                  const { u, v, projection, drive, shear } = plane
                  const point = []
                  for (const poly of patches) {
                    for (const q of poly) {
                      point[u] = q.x
                      point[v] = q.y
                      point[projection] = intercept + shear * point[drive]
                      q.set(point[incline.plane.u], point[incline.plane.v])
                    }
                    if (ShapeUtils.area(poly) < 0) poly.reverse()
                  }
                }
                incline.patches.push(...patches)
              }
            // Adjacent cells clipped by the same solid have identical shared faces.
            if (own && own === across) continue
            if (!across && other != null && other !== EMPTY) continue
            for (const poly of sidePatch(
              a,
              p[a] + outer,
              p[b],
              p[c],
              own,
              across,
            ))
              if (poly.length >= 3 && ShapeUtils.area(poly) > 1e-8)
                face(side, p[a] + outer, color, p[b], p[c], 1, poly)
            continue
          }
        }
        if (other !== undefined && other !== EMPTY) continue
        face(
          side,
          pt[a] * 2 + offset + outer,
          color,
          pt[b] * 2 + ((i >> b) & 1),
          pt[c] * 2 + ((i >> c) & 1),
          1,
        )
      }
    }
  }
  planes.forEach((map, side) => {
    const a = side % 3,
      b = (a + 1) % 3,
      c = (a + 2) % 3,
      n = [0, 0, 0],
      p = [0, 0, 0]
    n[a] = side < 3 ? 1 : -1
    for (const { at, cells, color, patches, mixed } of map.values()) {
      const start = pos.length
      p[a] = at
      function vertex(v) {
        p[b] = v.x
        p[c] = v.y
        pos.push(p[0] * unit, p[1] * unit, p[2] * unit)
        checkerUV([p[0] * unit, p[1] * unit, p[2] * unit], a, n[a], uv)
        norm.push(...n)
        rgb.push(color.r, color.g, color.b)
      }
      const emit = (v, w, x) => {
        vertex(v)
        vertex(side < 3 ? w : x)
        vertex(side < 3 ? x : w)
      }
      if (patches) {
        const clippedCount = patches.length
        for (const k of cells) {
          const x = planeX(k)
          patches.push(square(x, (k - x) / S))
        }
        // A pathological cutout must not force the whole wall back to
        // individual squares. Preserve the grid contour as a separate union.
        triangulatePatches(
          patches,
          emit,
          cells.size
            ? () => {
                triangulate(cells, emit)
                triangulatePatches(patches.slice(0, clippedCount), emit)
              }
            : undefined,
        )
      } else triangulate(cells, emit)
      if (mixed) {
        p[a] = at * unit - (n[a] > 0 ? 1 : 0)
        projectPaint(
          paint,
          pos,
          rgb,
          start,
          b,
          c,
          1 / unit,
          1 / unit,
          (x, y) => {
            p[b] = Math.floor(x)
            p[c] = Math.floor(y)
            return bitAt(bits, ...p)
          },
        )
      }
    }
  })
  for (const { normal, plane, shade, patches, mixed } of inclines.values()) {
    const start = pos.length
    const { projection, drive, u, v, intercept, shear } = plane
    const p = [0, 0, 0]
    triangulatePatches(patches, (a, b, c) => {
      for (const point of normal[projection] > 0 ? [a, b, c] : [a, c, b]) {
        p[u] = point.x
        p[v] = point.y
        p[projection] = intercept + shear * p[drive]
        pos.push(...p)
        norm.push(...normal)
        rgb.push(shade.r, shade.g, shade.b)
        uv.push(point.x / 2, point.y / 2)
      }
    })
    if (mixed) {
      // Subdivide only the slope's run so intersections with intermediate
      // bit layers land on exact texel boundaries, even on long wedges.
      const gcd = (a, b) => (b ? gcd(b, a % b) : a)
      const rise = Math.round(Math.abs(normal[drive]) * plane.length)
      const run = Math.round(Math.abs(normal[projection]) * plane.length)
      const density = plane.density ?? rise / gcd(rise, run)
      projectPaint(
        paint,
        pos,
        rgb,
        start,
        u,
        v,
        u === drive ? density : 1,
        v === drive ? density : 1,
        (x, y) => {
          p[u] = Math.floor(x)
          p[v] = Math.floor(y)
          p[projection] = Math.floor(intercept + shear * (drive === u ? x : y))
          return bitAt(bits, ...p)
        },
      )
    }
  }
  const g = new BufferGeometry()
  if (paint.faces.length) g.paint = paint.faces
  for (const [name, array] of Object.entries({
    position: pos,
    normal: norm,
    color: rgb,
    uv,
  }))
    g.setAttribute(
      name,
      new Float32BufferAttribute(array, name === 'uv' ? 2 : 3),
    )
  g.userData.mergedColors = mergeColors
  g.computeBoundingBox()
  return g
}
