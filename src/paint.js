import {
  Color,
  DataTexture,
  Float32BufferAttribute,
  NearestFilter,
  SRGBColorSpace,
} from 'three'

// Each textured triangle references one immutable tile and three pixel-space
// UV pairs. Atlas placement can change independently of edits and checker UVs.
const limit = 4096
export class AtlasOverflow extends Error {}
export function projectPaint(paint, pos, rgb, start, u, v, su, sv, sample) {
  // Keep disconnected objects on the same plane from spanning huge empty gaps.
  const bins = new Map()
  for (let i = start; i < pos.length; i += 9) {
    const a = Math.min(pos[i + u], pos[i + 3 + u], pos[i + 6 + u])
    const b = Math.min(pos[i + v], pos[i + 3 + v], pos[i + 6 + v])
    const id = (Math.floor(a / 64) + 1024) * 2048 + Math.floor(b / 64)
    let bin = bins.get(id)
    if (!bin)
      bins.set(
        id,
        (bin = {
          left: Infinity,
          top: Infinity,
          right: -Infinity,
          bottom: -Infinity,
          ids: [],
        }),
      )
    bin.ids.push(i)
    bin.left = Math.min(bin.left, Math.floor(a * su + 1e-7))
    bin.top = Math.min(bin.top, Math.floor(b * sv + 1e-7))
    bin.right = Math.max(
      bin.right,
      Math.ceil(
        Math.max(pos[i + u], pos[i + 3 + u], pos[i + 6 + u]) * su - 1e-7,
      ),
    )
    bin.bottom = Math.max(
      bin.bottom,
      Math.ceil(
        Math.max(pos[i + v], pos[i + 3 + v], pos[i + 6 + v]) * sv - 1e-7,
      ),
    )
  }
  const color = new Color()
  for (const { left, top, right, bottom, ids } of bins.values()) {
    const w = right - left,
      h = bottom - top
    if (w + 2 > limit || h + 2 > limit || paint.area + w * h > limit * limit)
      throw new AtlasOverflow()
    const pixels = []
    let first,
      mixed = false
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const c = sample((x + 0.5) / su, (y + 0.5) / sv)
        if (c != null) {
          first ??= c
          if (first !== c) mixed = true
        }
        pixels.push(c)
      }
    if (first == null) continue
    const tile = { w, h, pixels }
    if (mixed) {
      paint.area += w * h
      for (let j = 0; j < pixels.length; j++) pixels[j] ??= first
    }
    for (const i of ids) {
      const f = [tile]
      for (let j = i; j < i + 9; j += 3)
        f.push(pos[j + u] * su - left, pos[j + v] * sv - top)
      if (mixed) paint.faces[i / 9] = f
      // Store a useful representative color for newly extruded side walls.
      color.setHex(mixed ? sampleTile(f, 1 / 3, 1 / 3, 1 / 3) : first)
      for (let j = i; j < i + 9; j += 3) color.toArray(rgb, j)
    }
  }
}
export function sampleTile([tile, x0, y0, x1, y1, x2, y2], a, b, c) {
  const x = Math.min(
    tile.w - 1,
    Math.max(0, Math.floor(a * x0 + b * x1 + c * x2)),
  )
  const y = Math.min(
    tile.h - 1,
    Math.max(0, Math.floor(a * y0 + b * y1 + c * y2)),
  )
  return tile.pixels[y * tile.w + x]
}
export function pickedPaint(hit) {
  const f = hit.object.geometry.paint?.[hit.faceIndex],
    bc = hit.barycoord
  if (f && bc) return sampleTile(f, bc.x, bc.y, bc.z)
}

export function validTiles(tiles) {
  let area = 0
  return (
    Array.isArray(tiles) &&
    tiles.length <= 2000000 &&
    tiles.every(
      (t) =>
        t &&
        Number.isInteger(t.w) &&
        t.w > 0 &&
        t.w <= limit - 2 &&
        Number.isInteger(t.h) &&
        t.h > 0 &&
        t.h <= limit - 2 &&
        (area += t.w * t.h) <= limit * limit &&
        Array.isArray(t.pixels) &&
        t.pixels.length === t.w * t.h &&
        t.pixels.every((c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff),
    )
  )
}

// Solid triangles share a 1x1 swatch. A one-pixel border protects UV edges.
function layout(g) {
  const tiles = new Map(),
    refs = [],
    color = new Color()
  let area = 0,
    width = 16
  for (let i = 0; i < g.attributes.color.count; i += 3) {
    const f = g.paint[i / 3]
    const key = f
      ? f[0]
      : color.fromBufferAttribute(g.attributes.color, i).getHex()
    if (!tiles.has(key)) {
      const tile = f ? key : { w: 1, h: 1, pixels: [key] }
      area += (tile.w + 2) * (tile.h + 2)
      tiles.set(key, { tile })
      width = Math.max(width, tile.w + 2)
    }
    refs.push(tiles.get(key))
  }
  const order = [...tiles.values()].sort((a, b) => b.tile.h - a.tile.h)
  width = Math.min(limit, Math.max(width, Math.ceil(Math.sqrt(area))))
  for (;;) {
    let x = 0,
      y = 0,
      row = 0
    for (const entry of order) {
      const { w, h } = entry.tile
      if (x + w + 2 > width) {
        x = 0
        y += row
        row = 0
      }
      entry.x = x + 1
      entry.y = y + 1
      row = Math.max(row, h + 2)
      x += w + 2
    }
    if (y + row <= limit) return { width, height: y + row, order, refs }
    if (width >= limit) throw new AtlasOverflow()
    width = Math.min(limit, 2 * width)
  }
}

const cached = new WeakMap()
export function paintMap(g) {
  if (!g.paint?.length) return null
  if (cached.has(g)) return cached.get(g).map
  const { width, height, order, refs } = layout(g)
  const data = new Uint8Array(4 * width * height),
    uv = []
  for (const { tile, x, y } of order) {
    const { w, h, pixels } = tile
    for (let j = -1; j <= h; j++)
      for (let i = -1; i <= w; i++) {
        const c =
          pixels[
            Math.min(h - 1, Math.max(0, j)) * w +
              Math.min(w - 1, Math.max(0, i))
          ]
        const k = 4 * ((j + y) * width + i + x)
        data[k] = c >> 16
        data[k + 1] = c >> 8
        data[k + 2] = c
        data[k + 3] = 255
      }
  }
  refs.forEach(({ x, y }, i) => {
    const f = g.paint[i]
    for (let k = 1; k <= 5; k += 2)
      uv.push((x + (f?.[k] ?? 0.5)) / width, (y + (f?.[k + 1] ?? 0.5)) / height)
  })
  g.setAttribute('uv1', new Float32BufferAttribute(uv, 2))
  const map = new DataTexture(data, width, height)
  map.channel = 1
  map.name = 'Voxel paint'
  map.colorSpace = SRGBColorSpace
  map.minFilter = map.magFilter = NearestFilter
  map.needsUpdate = true
  const materials = new Map()
  cached.set(g, { map, materials })
  function dispose() {
    map.dispose()
    for (const m of materials.values()) m.dispose()
    cached.delete(g)
    g.removeEventListener('dispose', dispose)
  }
  g.addEventListener('dispose', dispose)
  return map
}
export function paintedMaterial(g, base) {
  if (!base.vertexColors) return base
  const map = paintMap(g)
  if (!map) return base
  const { materials } = cached.get(g)
  if (!materials.has(base)) {
    const m = base.clone()
    m.vertexColors = false
    m.map = map
    materials.set(base, m)
  }
  const m = materials.get(base)
  if (m.side !== base.side) {
    m.side = base.side
    m.needsUpdate = true
  }
  return m
}
