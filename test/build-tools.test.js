import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Matrix4,
  Vector3,
  PerspectiveCamera,
  Mesh,
  Group,
  Raycaster,
} from 'three'
import { Studio } from '../src/studio.js'
import { View } from '../src/view.js'
import { HeldItem } from '../src/held-item.js'
import { brush, group, save, load, blank } from '../src/project.js'
import { execute } from '../src/commands.js'
import { geometry, bitCount, bitAt, cutAt } from '../src/mesh.js'
import { fillCorner, fillRegion, fillError } from '../src/fill.js'
import { pickShape } from '../src/pick-shape.js'
import { surfaceHit } from '../src/placement.js'

function editor(doc = blank()) {
  return Object.assign(Object.create(Studio.prototype), {
    doc,
    active: 0,
    size: 4,
    tool: 0,
    direction: 0,
    history: [],
    future: [],
    fly: false,
    color: 0x12ab34,
    ui() {},
    toast(message) {
      this.message = message
    },
  })
}
const frame = new Matrix4()
const endpoint = (x, y, z, index = 0) =>
  fillCorner(
    { index, base: [x, y, z], target: { frame } },
    { index, base: [x, y, z - 4], target: { frame, geometry: {} } },
  )
test('two-click box spans both endpoints, adds only empty cells, and undoes once', () => {
  const s = editor()
  s.setTool(11)
  s.fillClick(endpoint(8, 4, 16), true)
  assert.equal(s.history.length, 0)
  assert.ok(s.fillClick(endpoint(-4, 0, 16), false))
  assert.equal(s.slot, 11)
  assert.equal(s.from, null)
  assert.equal(bitCount(s.current.bits), 4096 + 8 * 64)
  assert.equal(bitAt(s.current.bits, -4, 0, 16), s.color)
  assert.equal(bitAt(s.current.bits, 11, 7, 19), s.color)
  s.undo()
  assert.equal(bitCount(s.current.bits), 4096)
  s.fillClick(endpoint(0, 0, 16), false)
  s.fillClick(endpoint(4, 4, 16), true)
  assert.equal(bitCount(s.current.bits), 4096 - 4 * 64)
  s.undo()
  assert.equal(bitCount(s.current.bits), 4096)
  s.fillClick(endpoint(0, 0, 0), false)
  s.fillClick(endpoint(0, 0, 16), false)
  assert.equal(bitAt(s.current.bits, 0, 0, 0), 0xe1dbd6)
  const copy = load(save(s.doc)).groups[0].bits
  assert.equal(pickShape(copy, [0, 0, 0]).size, 16)
  assert.equal(pickShape(copy, [0, 0, 16]).size, 4)
  assert.equal(bitCount(s.current.bits), 4096 + 64)
  clearTimeout(s.saveTimer)
})
test('fill rejects mixed grids, oversized selections, the player and locked targets', () => {
  const a = endpoint(0, 0, 0)
  assert.equal(fillRegion(a, endpoint(4, 0, 0, 1), 4), undefined)
  assert.match(fillError(fillRegion(a, endpoint(160, 160, 160), 4)), /Reduce/)
  assert.match(fillError(fillRegion(a, a, 4), new Vector3(2, 2, 2)), /outside/)
  assert.match(fillError(fillRegion(a, endpoint(0, -4, 0), 4)), /ground/)
  const s = editor()
  s.setTool(11)
  s.current.locked = true
  s.fillClick(a, true)
  assert.ok(!s.from)
  s.current.locked = false
  s.fillClick(a, true)
  s.setSize(2)
  assert.equal(s.from, null)
  s.fillClick(a, false)
  s.setTool(0)
  assert.equal(s.from, null)
  assert.equal(s.history.length, 0)
})
test('temporary Alt previews pipette immediately and preserves brush on sample', () => {
  const s = editor()
  s.fly = true
  s.setTool(9)
  const held = new HeldItem()
  held.resize(1280, 720)
  const view = Object.assign(Object.create(View.prototype), { s, held })
  held.use(1, 0)
  view.sample(true)
  held.update(s, 1, 0, false)
  assert.ok(held.tools[3].visible)
  s.edit({ index: 0, color: 0xacca10 }, 3)
  view.sample(false)
  held.update(s, 2, 0, false)
  assert.equal(s.color, 0xacca10)
  assert.equal(s.slot, 9)
  assert.ok(held.tools[0].visible)
  assert.equal(s.history.length, 0)
})
test('copy reads size from merged cube fills, painted pipe caps, and corner wedges after reopen', () => {
  const base = { doc: { name: 'Brushes', groups: [group('Test')] }, active: 0 }
  const data = execute(base, [
    { op: 'fill', shape: 'cube', at: [0, 0, 0], size: 2, count: [8, 8, 8] },
    {
      op: 'place',
      shape: 'cylinder',
      axis: 'z',
      size: 2,
      diameter: 6,
      length: 3,
      profile: 'high',
      thickness: 4,
      omit: [[1, 1]],
      at: [20, 0, 0],
    },
    { op: 'paint', at: [26, 1, 0], extent: [1, 1, 1], color: '#123456' },
    {
      op: 'place',
      shape: 'corner_wedge',
      size: 4,
      rotation: [0, 90, 0],
      at: [40, 0, 0],
    },
  ])
  const s = editor(load(save(data.doc)))
  const bits = s.current.bits
  s.copyShape({ cell: [1, 1, 1], index: 0 })
  assert.equal(s.size, 2)
  assert.equal(s.slot, 0)
  assert.equal(cutAt(bits, 26, 1, 0), undefined)
  s.copyShape({ cell: [26, 1, 0], index: 0 })
  assert.equal(s.slot, 10)
  assert.deepEqual(s.round, {
    axis: 2,
    hollow: true,
    thickness: 4,
    profile: 3,
    length: 3,
    diameter: 6,
    omit: [[1, 1]],
  })
  const r = [...bits.cuts.values()].find((r) => r[0] === 40)
  for (let x = 40; x < 44; x++)
    for (let y = 0; y < 4; y++)
      for (let z = 0; z < 4; z++) {
        if (bitAt(bits, x, y, z) == null) continue
        s.copyShape({ index: 0, cell: [x, y, z] })
        assert.equal(s.slot, 9)
        assert.equal(s.direction, r[5])
        assert.equal(s.size, 4)
      }
  assert.equal(s.color, 0x12ab34)
  assert.equal(s.history.length, 0)
})
test('extended slopes copy from a flat side, including legacy data and exact placement dimensions', () => {
  const ramp = [0, 0, 0, 2, 6, 1, 12, 4]
  const g = group('Slope', brush(new Map(), [0, 0, 0], 2, 0, 'Place', ramp))
  const file = JSON.parse(save({ name: 'Test', groups: [g] }))
  delete file.groups[0].stamps
  const s = editor(load(JSON.stringify(file)))
  assert.deepEqual(
    pickShape(s.current.bits, [1, 0, 0]).slopeShape,
    ramp.slice(3),
  )
  s.copyShape({ index: 0, cell: [1, 0, 0] })
  const parent = new Group(),
    mesh = new Mesh(geometry(s.current.bits))
  parent.add(mesh)
  mesh.userData.index = 0
  parent.updateMatrixWorld()
  const ray = new Raycaster(new Vector3(1, 2, -8), new Vector3(0, 0, 1))
  const hit = surfaceHit(ray, [parent], { visible: false }, s, 0)
  assert.deepEqual(hit.ramp, [0, 2, -12, 2, 6, 1, 12, 4])
})
test('focus switches keep the first camera bookmark, Home deliberately frames all', () => {
  const s = editor()
  s.groups.push(blank().groups[0])
  const objects = [0, 3200].map((x) => {
    const obj = new Group()
    obj.bits = s.current.bits
    obj.add(new Mesh(geometry(obj.bits)))
    obj.position.x = x
    obj.updateMatrixWorld()
    return obj
  })
  const view = Object.assign(Object.create(View.prototype), {
    s,
    objects,
    cam: new PerspectiveCamera(65, 1.5, 0.1, 50000),
    height: 720,
    distance: 47,
    target: new Vector3(17, 10, 36),
    pitch: -0.2,
    yaw: 1.3,
    light() {},
    cursor: {},
  })
  view.orient()
  const pos = view.cam.position.clone(),
    angle = view.cam.quaternion.clone()
  view.toggleFocus()
  view.orbit(30, 10)
  view.distance = 12
  s.active = 1
  view.focus()
  assert.ok(view.target.x > 3000)
  view.toggleFocus()
  assert.ok(pos.distanceTo(view.cam.position) < 1e-8)
  assert.ok(angle.equals(view.cam.quaternion))
  assert.equal(view.distance, 47)
  assert.equal(s.focused, false)
  view.focus()
  view.home()
  assert.equal(view.beforeFocus, null)
  assert.ok(view.target.x > 1000 && view.target.x < 2200)
})
