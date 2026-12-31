import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import { Vector3 } from 'three'
import './glb-browser.js'
import { exportModel } from '../src/export.js'
import { cleanAtlas, CleanUVError } from '../src/clean-uv.js'
import { group, brush } from '../src/project.js'
import { key } from '../src/mesh.js'
import { groupGeometry, readSurface, surfaceGeometry } from '../src/surface.js'

function decode(buffer) {
  const bytes = Buffer.from(buffer)
  const end = 20 + bytes.readUInt32LE(12)
  const json = JSON.parse(bytes.toString('utf8', 20, end))
  const offset = (id) => end + 8 + (json.bufferViews[id].byteOffset ?? 0)
  function attribute(mesh, name) {
    const id = json.meshes[mesh].primitives[0].attributes[name]
    const a = json.accessors[id]
    const start = offset(a.bufferView) + (a.byteOffset ?? 0)
    return new Float32Array(
      buffer,
      start,
      a.count * (a.type === 'VEC2' ? 2 : 3),
    )
  }
  function texture() {
    const png = bytes.subarray(offset(json.images[0].bufferView))
    const size = png.readUInt32BE(16)
    const rows = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
    const color = (x, y) => rows.readUIntBE(1 + y * (1 + size * 4) + 4 * x, 3)
    return { size, color }
  }
  return { json, attribute, texture }
}

function locker(y0) {
  const bits = new Map()
  for (let x = 0; x < 12; x++)
    for (let y = 0; y < 28; y++) {
      if (x > 2 && x < 9 && [19, 21, 23, 25].includes(y)) continue
      bits.set(key(x, y + y0, 0), y % 2 ? 0xeca911 : 0x2288aa)
    }
  return group('Locker', bits)
}

test('vented door stays one painted UV island at one pixel per bit across old tile boundaries', async () => {
  for (const shift of [0, 24, -22]) {
    const g = locker(shift)
    const source = groupGeometry(g)
    const before = source.attributes.uv.array.slice()
    const optimized = decode(await exportModel([g], undefined, false))
    const clean = decode(await exportModel([g], () => source, 'glb'))
    assert.deepEqual(source.attributes.uv.array, before)
    const pos = clean.attribute(0, 'POSITION')
    const norm = clean.attribute(0, 'NORMAL')
    assert.deepEqual(pos, optimized.attribute(0, 'POSITION'))
    assert.deepEqual(norm, optimized.attribute(0, 'NORMAL'))
    const uv = clean.attribute(0, 'TEXCOORD_0')
    const { size, color } = clean.texture()
    let left,
      top,
      corners = 0
    for (let i = 0; i < pos.length / 3; i++) {
      if (norm[3 * i + 2] !== 1) continue
      corners++
      const x = pos[3 * i] * 32
      const y = pos[3 * i + 1] * 32 - 2 * shift
      left ??= uv[2 * i] * size - x
      top ??= uv[2 * i + 1] * size - (56 - y)
      assert.equal(uv[2 * i] * size, left + x)
      assert.equal(uv[2 * i + 1] * size, top + (56 - y))
    }
    assert.equal(corners, 26 * 3)
    for (let y = 0; y < 28; y++)
      for (let x = 0; x < 12; x++) {
        const expected = g.bits.get(key(x, y + shift, 0))
        if (expected != null)
          assert.equal(
            color(left + 2 * x + 1, top + 2 * (27 - y) + 1),
            expected,
          )
      }
    assert.equal(color(left - 1, top + 1), 0xeca911)
  }
})

test('solid panels and separate groups have unique padded UVs and keep pivots', async () => {
  const parent = group('Parent', new Map([[key(0, 0, 0), 0x11dd22]]), [1, 3, 2])
  const child = { ...parent, name: 'Child', parent: 0, rotation: [45, 90, 0] }
  const groups = [parent, child, { ...parent, visible: false }]
  const clean = decode(await exportModel(groups))
  const regular = decode(await exportModel(groups, undefined, false))
  assert.deepEqual(clean.json.nodes, regular.json.nodes)
  assert.equal(clean.json.meshes.length, 2)
  assert.equal(clean.json.images.length, 1)
  const { color, size } = clean.texture()
  const boxes = []
  for (let mesh = 0; mesh < 2; mesh++) {
    const uv = clean.attribute(mesh, 'TEXCOORD_0')
    assert.equal(uv.length, 72)
    for (let i = 0; i < uv.length; i += 12) {
      const corners = uv.slice(i, i + 12).map((v) => v * size)
      const x = Math.min(...corners.filter((_, k) => k % 2 === 0))
      const y = Math.min(...corners.filter((_, k) => k % 2 === 1))
      assert.ok(x >= 1 && y >= 1 && x + 3 <= size && y + 3 <= size)
      assert.equal(color(x + 1, y + 1), 0x11dd22)
      for (const [a, b] of boxes)
        assert.ok(Math.abs(x - a) >= 4 || Math.abs(y - b) >= 4)
      boxes.push([x, y])
    }
  }
  assert.equal(boxes.length, 12)
  assert.deepEqual(boxes.slice(0, 2), [[1, 1], [5, 1]])
})

test('edited sloping panels keep physical edge lengths', () => {
  const bits = brush(
    new Map(),
    [0, 0, 0],
    16,
    0x1567ab,
    'Place',
    [0, 0, 0, 16, 32, 0],
  )
  const surface = readSurface(groupGeometry(group('Wedge', bits)))
  const source = surfaceGeometry(surface)
  const {
    map,
    uvs: [uv],
  } = cleanAtlas([source])
  const pos = source.attributes.position
  assert.equal(pos.count, 24)
  for (let i = 0; i < pos.count; i++) {
    const j = i % 3 === 2 ? i - 2 : i + 1
    const dist = new Vector3()
      .fromBufferAttribute(pos, i)
      .distanceTo(new Vector3().fromBufferAttribute(pos, j))
    const pixels =
      Math.hypot(uv.getX(i) - uv.getX(j), uv.getY(i) - uv.getY(j)) *
      map.image.width
    assert.ok(Math.abs(pixels - dist) < 0.001)
  }
})

test('a manual panel with two paint tiles keeps color on both sides of the old seam', () => {
  const surface = {
    points: [
      [0, 0, 0],
      [8, 0, 0],
      [8, 8, 0],
      [0, 8, 0],
    ],
    faces: [
      [0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 2, 1],
      [0, 2, 3, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 1],
    ],
    tiles: [
      { w: 2, h: 1, pixels: [0xff0000, 0x00ff00] },
      { w: 1, h: 1, pixels: [0x0000ff] },
    ],
  }
  const {
    map,
    uvs: [uv],
  } = cleanAtlas([surfaceGeometry(surface)])
  const { data, width } = map.image
  const rgb = (x, y) => {
    const i = 4 * ((1 + y) * width + 1 + x)
    return (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
  }
  assert.equal(uv.getX(0), uv.getX(3))
  assert.equal(uv.getY(0), uv.getY(3))
  assert.equal(uv.getX(2), uv.getX(4))
  assert.equal(uv.getY(2), uv.getY(4))
  assert.equal(rgb(2, 7), 0xff0000)
  assert.equal(rgb(6, 7), 0x00ff00)
  assert.equal(rgb(1, 1), 0x0000ff)
})

test('oversized charts report the atlas limit without modifying the mesh', () => {
  const source = groupGeometry(locker(0))
  source.scale(200, 1, 1)
  const original = source.attributes.position.array.slice()
  assert.throws(() => cleanAtlas([source]), CleanUVError)
  assert.deepEqual(source.attributes.position.array, original)
})

test('a slope thinner than a pixel keeps an opaque row of distinct paint', () => {
  const colors = [0xff0000, 0x00ff00, 0x0000ff, 0xff00ff]
  const source = surfaceGeometry({
    points: [[0, 0, 0], [4, 0, 0], [4, 0.2, 0.2], [0, 0.2, 0.2]],
    faces: [
      [0, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 4, 1],
      [0, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 1, 0, 1],
    ],
    tiles: [{ w: 4, h: 1, pixels: colors }],
  })
  const { data, width } = cleanAtlas([source]).map.image
  for (let x = 0; x < 4; x++) {
    const i = 4 * (width + 1 + x)
    assert.equal(data[i + 3], 255)
    assert.equal((data[i] << 16) | (data[i + 1] << 8) | data[i + 2], colors[x])
  }
})
