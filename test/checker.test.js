import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { checker, CHECKER, mapBrush } from '../src/checker.js'
import { geometry } from '../src/mesh.js'
import { blank, brush } from '../src/project.js'
import { View } from '../src/view.js'
import { HeldItem } from '../src/held-item.js'

test('free cursor orbit reverses vertical drag independently of flight and keeps its pivot', () => {
  const view = Object.assign(Object.create(View.prototype), {
    s: { fly: false },
    cam: new T.PerspectiveCamera(),
    target: new T.Vector3(2, 3, 4),
    yaw: 0,
    pitch: 0,
    distance: 20,
    cursor: {},
  })
  view.orbit(10, 20)
  assert.ok(view.cam.position.y > 3)
  assert.ok(view.cam.position.x < 2)
  view.orbit(-10, -40)
  assert.ok(view.cam.position.y < 3)
  assert.deepEqual(view.target.toArray(), [2, 3, 4])
  assert.ok(Math.abs(view.cam.position.distanceTo(view.target) - 20) < 1e-6)
})

test('focus frames the upper face and keeps a single block above the hotbar', () => {
  const obj = new T.Group()
  obj.add(new T.Mesh(geometry(blank().groups[0].bits)))
  obj.bits = blank().groups[0].bits
  for (const [w, h] of [
    [1280, 660],
    [700, 480],
    [480, 780],
  ]) {
    const view = Object.assign(Object.create(View.prototype), {
      s: { fly: false, refresh() {} },
      cam: new T.PerspectiveCamera(65, w / h, 0.1, 50000),
      objects: [obj],
      target: new T.Vector3(),
      yaw: 0.49,
      pitch: -0.26,
      height: h,
      cursor: {},
      light() {},
    })
    view.focus(true)
    const pos = obj.children[0].geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(pos, i).project(view.cam)
      assert.ok(
        Math.abs(p.x) < 0.86 && p.y < 0.94 && p.y > -0.72 && Math.abs(p.z) < 1,
      )
    }
  }
})

test('one-bit UV spacing survives merged triangles, cavities, negative coordinates and color seams', () => {
  const full = geometry(blank().groups[0].bits)
  assert.equal(full.attributes.position.count, 36)
  const bits = brush(new Map(), [-7, -5, -9], 16, 0x234567, 'Place')
  const cut = brush(bits, [-2, 6, -4], 5, 0, 'Carve')
  const painted = brush(cut, [4, 8, 0], 3, 0xabcdef, 'Paint')
  for (const mesh of [full, geometry(painted)]) {
    const { position, normal, uv } = mesh.attributes
    assert.equal(uv.count, position.count)
    for (let i = 0; i < position.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(position, i).toArray()
      const n = new T.Vector3().fromBufferAttribute(normal, i).toArray()
      const a = n.findIndex((v) => v !== 0)
      const u = p[(a + 1) % 3],
        v = p[(a + 2) % 3]
      assert.equal(uv.getY(i) * 2, v)
      const layer = p[a] - (n[a] > 0 ? 1 : 0)
      assert.equal(uv.getX(i) * 2 - u, layer & 1)
    }
  }
  const { width, data } = checker.image
  for (let y = 0; y < width; y++)
    for (let x = 0; x < width; x++) {
      const i = (x + y * width) * 4
      const shade = x < width / 2 === y < width / 2 ? 255 : 0
      assert.deepEqual([...data.slice(i, i + 4)], [shade, shade, shade, 255])
    }
})

test('held block maps one check per bit at every brush size, placement offsets preserve parity', () => {
  const hand = new HeldItem()
  hand.resize(1280, 720)
  for (const size of [1, 2, 4, 8, 16]) {
    hand.update(
      { mode: CHECKER, tool: 0, fly: true, size, color: 0xff0000 },
      0,
      0.016,
      false,
    )
    assert.equal(hand.block.material.map, checker)
    const cube = hand.block.geometry.clone()
    const uv = cube.attributes.uv
    const v = [0, 1, 2, 3].map((i) => uv.getY(i))
    assert.equal(Math.max(...v) - Math.min(...v), size / 2)
    const u = uv.getX(0)
    mapBrush(cube, size, 1)
    assert.equal(uv.getX(0), u + 0.5)
  }
})
