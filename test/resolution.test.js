import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { BLOCK, bitAt, bitCount, geometry, key } from '../src/mesh.js'
import { brush, blank, group, load, save } from '../src/project.js'
import { View } from '../src/view.js'
import { Studio } from '../src/studio.js'

test('16-bit block supports a single-bit edit, round trip and collapse to the original surface', () => {
  const scene = blank(),
    g = scene.groups[0],
    before = g.bits
  assert.equal(BLOCK, 16)
  assert.equal(bitCount(before), 4096)
  assert.deepEqual(g.pivot, [8, 8, 8])
  assert.deepEqual(geometry(before).boundingBox.max.toArray(), [16, 16, 16])
  for (const n of [1, 2, 4, 8, 16]) {
    assert.equal(
      bitCount(brush(before, [0, 0, 0], n, 0, 'Carve')),
      4096 - n ** 3,
    )
  }
  g.bits = brush(before, [15, 2, 5], 1, 0, 'Carve')
  assert.equal(bitCount(g.bits), 4095)
  assert.equal(bitCount(before), 4096)
  const reloaded = load(save(scene)).groups[0].bits
  assert.equal(bitAt(reloaded, 15, 2, 5), undefined)
  assert.equal(bitAt(reloaded, 14, 2, 5), 0xe1dbd6)
  const repaired = brush(reloaded, [15, 2, 5], 1, 0xe1dbd6, 'Place')
  assert.deepEqual(repaired, before)
  assert.equal(geometry(repaired).attributes.position.count / 3, 12)
})

test('version one models retain physical sizes, anchors, color and rotation through migration', () => {
  const old = {
    version: 1,
    name: 'Test',
    groups: [
      {
        ...group('Wing'),
        position: [-2, 7, 3],
        pivot: [1.5, 0, 3],
        rotation: [90, -4, 21],
        bits: [key(-1, 3, 2), 1, 0],
      },
    ],
  }
  const converted = load(JSON.stringify(old))
  const g = converted.groups[0]
  assert.deepEqual(g.position, [-4, 14, 6])
  assert.deepEqual(g.pivot, [3, 0, 6])
  assert.deepEqual(g.rotation, old.groups[0].rotation)
  assert.equal(bitCount(g.bits), 8)
  assert.equal(bitAt(g.bits, -1, 7, 5), 0)
  const geo = geometry(g.bits)
  assert.deepEqual(geo.boundingBox.min.toArray(), [-2, 6, 4])
  assert.deepEqual(geo.boundingBox.max.toArray(), [0, 8, 6])
  g.bits = brush(g.bits, [-2, 6, 4], 1, 0x123456, 'Paint')
  const again = load(save(converted)).groups[0]
  assert.deepEqual(again, g)
  assert.equal(bitAt(again.bits, -2, 6, 4), 0x123456)
  assert.equal(bitAt(again.bits, -1, 6, 4), 0)
})

test('mixed cells at positive and negative boundaries match a dense surface reference', () => {
  let cells = new Map(),
    expected = new Map()
  let seed = 3281
  const rand = (n) => (seed = (seed * 16807) % 2147483647) % n
  for (let pass = 0; pass < 12; pass++) {
    for (let i = 0; i < 50; i++) {
      const size = 1 << rand(3),
        color = rand(3),
        mode = ['Place', 'Paint', 'Carve'][rand(3)]
      const x = rand(12) - 6,
        y = rand(12) - 6,
        z = rand(12) - 6
      cells = brush(cells, [x, y, z], size, color, mode)
      for (let a = x; a < x + size; a++)
        for (let b = y; b < y + size; b++)
          for (let c = z; c < z + size; c++) {
            const k = key(a, b, c)
            if (mode === 'Carve') expected.delete(k)
            else if (expected.has(k) === (mode === 'Paint'))
              expected.set(k, color)
            assert.equal(bitAt(cells, a, b, c), expected.get(k))
          }
    }
    assert.equal(bitCount(cells), expected.size)
    let area = 0
    for (const k of expected.keys())
      for (const d of [1, 65536, 4294967296])
        for (const s of [-1, 1]) if (!expected.has(k + d * s)) area++
    const { position, normal } = geometry(cells).attributes
    const v = (i) => new Vector3().fromBufferAttribute(position, i)
    let actual = 0
    for (let i = 0; i < position.count; i += 3) {
      const a =
        v(i + 1)
          .sub(v(i))
          .cross(v(i + 2).sub(v(i)))
          .dot(new Vector3().fromBufferAttribute(normal, i)) / 2
      assert.ok(a > 0)
      actual += a
    }
    assert.equal(actual, area)
  }
})

test('each size step scales horizontal, vertical and diagonal travel even mid-flight', () => {
  for (const fly of [true, false])
    for (const keys of [
      ['KeyW'],
      ['KeyD'],
      ['Space'],
      ['ShiftLeft'],
      ['KeyW', 'KeyA', 'Space'],
    ]) {
      const s = {
        size: 16,
        fly,
        tool: 0,
        refresh() {},
        sizeBy: Studio.prototype.sizeBy,
        setSize: Studio.prototype.setSize,
      }
      const target = new Vector3()
      const camera = {
        s,
        keys: new Set(keys),
        target,
        distance: 150,
        yaw: 0.49,
        orient() {},
      }
      const travel = () => {
        target.set(0, 0, 0)
        View.prototype.move.call(camera, 0.1)
        return target.length()
      }
      const full = travel()
      assert.ok(full > 0)
      for (const [d, size] of [
        [-1, 8],
        [-1, 4],
        [-1, 2],
        [-1, 1],
        [-1, 1],
        [1, 2],
        [1, 4],
        [1, 8],
        [1, 16],
        [1, 16],
      ]) {
        s.sizeBy(d)
        assert.equal(s.size, size)
        assert.ok(Math.abs(travel() - (full * size) / 16) < 1e-10)
      }
    }
})
