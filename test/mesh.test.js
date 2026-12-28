import test from 'node:test'
import assert from 'node:assert/strict'
import { geometry, key, unpack } from '../src/mesh.js'
import { blank, brush, anchor, quat, vec, load, save } from '../src/project.js'
import { Vector3 } from 'three'
const cube = blank().groups[0].bits
const count = (b) => geometry(b).attributes.position.count / 3
test('block, merged pair, corner notch, pocket and through hole', () => {
  assert.equal(count(cube), 12)
  assert.equal(count(brush(cube, [16, 0, 0], 16, cube.get(0), 'Place')), 12)
  assert.equal(count(brush(cube, [0, 0, 0], 1, 0, 'Carve')), 24)
  assert.equal(count(brush(cube, [3, 15, 3], 1, 0, 'Carve')), 28)
  let hole = cube
  for (let y = 0; y < 16; y++) hole = brush(hole, [2, y, 2], 1, 0, 'Carve')
  assert.equal(count(hole), 32)
})
test('signed coordinates, serialization and changing anchor without moving mesh', () => {
  assert.deepEqual(unpack(key(-32000, -56, 31999)), [-32000, -56, 31999])
  const p = blank(),
    g = p.groups[0]
  g.rotation = [31, -97, 60]
  const next = anchor(g, [-4, 1, 6])
  const world = (m) =>
    vec([1, 2, 9])
      .sub(vec(m.pivot))
      .applyQuaternion(quat(m))
      .add(vec(m.position))
  assert.ok(world(g).distanceTo(world(next)) < 1e-8)
  assert.equal(save(load(save(p))), save(p))
})
test('random cuts preserve exposed area and triangle winding', () => {
  let seed = 1
  for (let i = 0; i < 30; i++) {
    const b = new Map(cube)
    for (const k of b.keys())
      if ((seed = (seed * 16807) % 2147483647) % 5 === 0) b.delete(k)
    let expected = 0
    for (const k of b.keys())
      for (const s of [1, 65536, 4294967296])
        for (const sign of [1, -1]) if (!b.has(k + s * sign)) expected++
    const { position, normal } = geometry(b).attributes
    let area = 0
    const v = (j) => new Vector3().fromBufferAttribute(position, j)
    for (let j = 0; j < position.count; j += 3) {
      const a =
        v(j + 1)
          .sub(v(j))
          .cross(v(j + 2).sub(v(j)))
          .dot(new Vector3().fromBufferAttribute(normal, j)) / 2
      assert.ok(a > 0)
      area += a
    }
    assert.equal(area, expected * 4)
  }
})
