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
import { FillPreview, fillCorner, fillRegion, fillError } from '../src/fill.js'
import { rotateWedge, orientations, containsPoint } from '../src/ramp.js'
import { cylinderSpec } from '../src/cylinder.js'
import { pickShape, rotateCell } from '../src/pick-shape.js'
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
  assert.equal(bitAt(copy, 0, 0, 0), 0xe1dbd6)
  assert.equal(bitAt(copy, 0, 0, 16), s.color)
  assert.equal(bitCount(s.current.bits), 4096 + 64)
  clearTimeout(s.saveTimer)
})
test('Q/E after From adjust only travel speed until To, cancel or tool change', (t) => {
  const original = [
    globalThis.document,
    globalThis.window,
    globalThis.HTMLInputElement,
  ]
  t.after(() => {
    ;[globalThis.document, globalThis.window, globalThis.HTMLInputElement] =
      original
  })
  const listeners = {}
  const track = {
    addEventListener(key, fn) {
      listeners[key] = fn
    },
  }
  globalThis.window = globalThis.document = track
  globalThis.HTMLInputElement = class {}
  const s = editor()
  t.after(() => clearTimeout(s.saveTimer))
  s.editor = { enabled: false }
  const view = Object.assign(Object.create(View.prototype), {
    s,
    keys: new Set(['KeyW']),
    canvas: { ...track },
    target: new Vector3(),
    yaw: 0,
    distance: 100,
    orient() {},
  })
  view.input()
  const press = (code) =>
    listeners.keydown({ code, key: code, preventDefault() {} })
  const travel = () => {
    view.target.set(0, 0, 0)
    view.move(0.1)
    return view.target.length()
  }
  for (const fly of [true, false]) {
    s.fly = fly
    s.setTool(11)
    const speed = travel()
    const from = endpoint(0, 0, 16)
    for (const remove of [false, true]) {
      const initial = bitCount(s.current.bits)
      s.fillClick(from, remove)
      press('KeyE')
      assert.equal(travel(), 2 * speed)
      assert.equal(s.from, from)
      assert.equal(s.size, 4)
      press('KeyQ')
      press('KeyQ')
      assert.equal(travel(), speed / 2)
      assert.equal(s.from, from)
      assert.equal(s.size, 4)
      s.fillClick(endpoint(4, 0, 16, 1), remove)
      assert.equal(s.from, from)
      assert.equal(travel(), speed / 2)
      assert.ok(s.fillClick(endpoint(4, 0, 16), remove))
      assert.equal(bitCount(s.current.bits), initial + (remove ? -128 : 128))
      assert.equal(s.size, 4)
      assert.equal(s.from, null)
      assert.equal(travel(), speed)
      s.undo()
    }
    s.fillClick(from, false)
    press('KeyE')
    press('Escape')
    assert.equal(s.from, null)
    assert.equal(travel(), speed)
    s.fillClick(from, false)
    press('KeyQ')
    s.setTool(0)
    assert.equal(travel(), speed)
    press('KeyE')
    assert.equal(s.size, 8)
    press('KeyQ')
    assert.equal(s.size, 4)
  }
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
test('Fill previews draw the selected slope for both mouse buttons in all 24 orientations', (t) => {
  const camera = new PerspectiveCamera()
  camera.position.z = 60
  camera.updateMatrixWorld()
  const original = globalThis.document
  globalThis.document = { createElement: () => ({ style: {} }) }
  t.after(() => {
    if (original === undefined) delete globalThis.document
    else globalThis.document = original
  })
  const preview = new FillPreview({ parentElement: { appendChild() {} } })
  const from = endpoint(0, 0, 4),
    to = endpoint(8, 4, 4)
  from.primary.rotation = new Group().quaternion.setFromAxisAngle(
    new Vector3(0, 1, 0),
    Math.PI / 2,
  )
  from.primary.position = new Vector3()
  to.primary.position = new Vector3(8, 4, 4)
  for (let d = 0; d < 24; d++) {
    const { axis, run } = orientations[d]
    preview.show(from, to, 4, camera, 'Ramp', d)
    assert.equal(preview.gridRotation, from.primary.rotation)
    for (const [line, remove] of [
      [preview.addBox, false],
      [preview.removeBox, true],
    ]) {
      const hit = fillRegion(from, to, 4, remove, 'Ramp', d)
      assert.ok(line.visible)
      assert.deepEqual(line.scale.toArray(), hit.extent)
      const starts = line.geometry.attributes.instanceStart
      assert.equal(starts.count, 9)
      for (const attr of [starts, line.geometry.attributes.instanceEnd]) {
        for (let i = 0; i < attr.count; i++) {
          const p = new Vector3()
            .fromBufferAttribute(attr, i)
            .multiply(line.scale)
            .add(line.position)
          assert.ok(containsPoint(hit.ramp, p.toArray()))
        }
      }
    }
    preview.show(from, to, 4, camera, 'Repeat', d)
    const counts = [3, 2, 1]
    assert.equal(
      preview.addBox.geometry.attributes.instanceStart.count,
      9 * counts[axis] * counts[run],
    )
    assert.equal(
      preview.removeBox.geometry.attributes.instanceStart.count,
      9 * counts[axis] * counts[run],
    )
  }
  preview.show(from, to, 4, camera, 'Block')
  assert.equal(preview.addBox.geometry, preview.box)
  assert.equal(preview.removeBox.geometry, preview.box)
})
function volume(bits) {
  const mesh = geometry(bits, true)
  const pos = mesh.attributes.position
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  let sum = 0
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i)
    b.fromBufferAttribute(pos, i + 1)
    c.fromBufferAttribute(pos, i + 2)
    sum += a.dot(b.cross(c))
  }
  mesh.dispose()
  return Math.round((sum / 6) * 1e5) / 1e5
}
test('Ramp spans the entire selection and Repeat restarts at every cell, both carve and undo', () => {
  for (const shape of ['Ramp', 'Repeat']) {
    const s = editor({ name: 'Test', groups: [group('Wall')] })
    s.setTool(11)
    s.setFillShape(shape)
    s.fillClick(endpoint(8, 4, 0), true)
    assert.ok(s.fillClick(endpoint(0, 0, 0), false))
    assert.equal(s.history.length, 1)
    const bits = load(save(s.doc)).groups[0].bits
    assert.equal(volume(bits), 192)
    const tris = geometry(bits, true).attributes.position.count / 3
    if (shape === 'Ramp') assert.equal(tris, 8)
    else assert.ok(tris > 8)
    assert.equal(bitAt(bits, 8, 4, 0), shape === 'Ramp' ? undefined : s.color)
    s.fillClick(endpoint(0, 0, 4), false)
    assert.ok(s.fillClick(endpoint(8, 4, 4), true))
    assert.equal(bitCount(s.current.bits), 0)
    s.undo()
    assert.equal(volume(s.current.bits), 192)
    s.undo()
    assert.equal(bitCount(s.current.bits), 0)
    clearTimeout(s.saveTimer)
  }
})
test('slope fills turn without losing From, preserve existing colors and carve rotated half volumes', () => {
  const s = editor()
  s.setTool(11)
  s.setFillShape('Block')
  s.fillDirection = 0
  for (const shape of ['Ramp', 'Repeat']) {
    s.setFillShape()
    assert.equal(s.fillShape, shape)
    for (const axis of [0, 1, 2]) {
      const a = endpoint(0, 0, 4)
      s.fillClick(a, true)
      const expected = rotateWedge(s.fillDirection, axis)
      s.turnBrush(axis)
      assert.equal(s.fillDirection, expected)
      assert.equal(s.from, a)
      assert.ok(s.fillClick(endpoint(8, 4, 4), true))
      assert.equal(volume(load(save(s.doc)).groups[0].bits), 4096 - 192)
      s.undo()
      s.fillClick(endpoint(0, 0, 0), false)
      s.fillClick(endpoint(8, 4, 0), false)
      assert.equal(bitAt(s.current.bits, 0, 0, 0), 0xe1dbd6)
      assert.equal(s.history.length, 0)
    }
  }
  s.setFillShape()
  assert.equal(s.fillShape, 'Block')
  assert.equal(s.canTurn, false)
  clearTimeout(s.saveTimer)
})
test('slope fills protect the player only inside solid volume and respect save limits', () => {
  const a = endpoint(0, 0, 0),
    b = endpoint(8, 4, 0)
  for (const shape of ['Ramp', 'Repeat']) {
    const hit = fillRegion(a, b, 4, false, shape)
    assert.match(fillError(hit, new Vector3(1, 1, 1)), /outside/)
    assert.equal(fillError(hit, new Vector3(11, 7, 1)), undefined)
  }
  assert.match(
    fillError(fillRegion(a, endpoint(1024, 0, 0), 4, false, 'Ramp')),
    /1,024/,
  )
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
function pipeEditor() {
  const start = { doc: { name: 'Pipe', groups: [group('Test')] }, active: 0 }
  const { doc } = execute(start, [
    {
      op: 'place',
      shape: 'cylinder',
      axis: 'z',
      size: 1,
      diameter: 8,
      length: 4,
      profile: 'high',
      thickness: 1,
      at: [0, 0, 0],
    },
    { op: 'paint', at: [1, 1, 0], extent: [1, 1, 1], color: '#123456' },
  ])
  return editor(load(save(doc)))
}

test('middle pick isolates single outer, inner and double-cut pipe bits without sampling paint or touching the source', () => {
  const s = pipeEditor()
  s.setSize(1)
  const source = s.current.bits
  const before = save(s.doc)
  const held = new HeldItem()
  held.resize(1280, 720)
  s.fly = true
  for (const cell of [
    [2, 0, 0],
    [2, 1, 0],
    [1, 1, 0],
  ]) {
    s.setTool(8)
    s.copyShape({ cell, index: 0 })
    assert.equal(s.slot, 0)
    assert.equal(s.size, 1)
    assert.equal(s.color, 0x12ab34)
    assert.equal(save(s.doc), before)
    assert.equal(s.history.length, 0)
    assert.equal(bitCount(s.fragment.bits), 1)
    assert.equal(bitAt(s.fragment.bits, 0, 0, 0), 0xffffff)
    held.update(s, 1, 0, false)
    assert.equal(held.block.geometry, s.fragment.mesh)
    const { boundingBox } = s.fragment.mesh
    assert.ok(boundingBox.min.toArray().every((x) => x >= -0.50001))
    assert.ok(boundingBox.max.toArray().every((x) => x <= 0.50001))
    const to = { base: [-5, 7, 10], index: 0 }
    assert.ok(s.edit(to, 0, false))
    const copy = load(save(s.doc)).groups[0].bits
    assert.equal(bitCount(copy), bitCount(source) + 1)
    assert.equal(bitAt(copy, ...to.base), s.color)
    const picked = pickShape(copy, to.base, 1)
    assert.deepEqual(
      cutAt(picked.bits, 0, 0, 0),
      cutAt(s.fragment.bits, 0, 0, 0),
    )
    assert.deepEqual(
      picked.mesh.attributes.position.array,
      s.fragment.mesh.attributes.position.array,
    )
    assert.ok(s.edit(to, 1, false))
    assert.equal(bitCount(s.current.bits), bitCount(source))
    s.undo()
    s.undo()
    assert.equal(s.current.bits, source)
  }
  clearTimeout(s.saveTimer)
})

test('larger snapped samples retain gaps, respect occupied bits and reset with brush size or tool', () => {
  const s = pipeEditor()
  s.setSize(2)
  s.copyShape({ cell: [1, 1, 1], index: 0 })
  assert.equal(bitCount(s.fragment.bits), 6)
  const to = { index: 0, base: [-2, 0, 0] }
  assert.ok(s.edit(to, 0, false))
  assert.equal(bitAt(s.current.bits, -2, 0, 0), undefined)
  assert.equal(bitAt(s.current.bits, -1, 0, 0), s.color)
  assert.equal(s.edit(to, 0, false), false)
  const original = s.fragment.bits
  s.copyShape({ cell: [-1, 1, 0], index: 0 })
  assert.deepEqual(s.fragment.bits, original)
  s.setSize(1)
  assert.equal(s.fragment, null)
  s.copyShape({ cell: [1, 1, 0], index: 0 })
  s.setTool(0)
  assert.equal(s.fragment, null)
  clearTimeout(s.saveTimer)
})

test('picking a flat side of an extended slope copies only the snapped cell and never expands it', () => {
  const ramp = [0, 0, 0, 2, 6, 1, 12, 4]
  const g = group('Slope', brush(new Map(), [0, 0, 0], 2, 0, 'Place', ramp))
  const s = editor(load(save({ name: 'Test', groups: [g] })))
  const parent = new Group(),
    mesh = new Mesh(geometry(s.current.bits))
  parent.add(mesh)
  mesh.userData.index = 0
  parent.updateMatrixWorld()
  const ray = new Raycaster(new Vector3(1, 2, -8), new Vector3(0, 0, 1))
  const hit = (tool) => surfaceHit(ray, [parent], { visible: false }, s, tool)
  s.setSize(1)
  s.copyShape(hit(4))
  assert.equal(s.fragment.mesh, undefined)
  assert.equal(bitCount(s.fragment.bits), 1)
  s.setSize(4)
  s.copyShape(hit(4))
  assert.equal(s.size, 4)
  const target = hit(0)
  assert.equal(target.ramp, undefined)
  assert.deepEqual(target.base, [0, 0, -4])
  assert.ok(s.edit(target, 0, false))
  assert.equal(bitCount(s.current.bits), bitCount(g.bits) + 64)
  clearTimeout(s.saveTimer)
})

test('copied corner wedges and carved cavities stay local even after the original is deleted', () => {
  for (const mode of ['Place', 'Carve']) {
    const base = [-4, 0, 0]
    const initial =
      mode === 'Place' ? new Map() : brush(new Map(), base, 4, 0, 'Place')
    const source = brush(initial, base, 4, 0, mode, [...base, 4, 4, 24])
    const s = editor({ name: 'Corner', groups: [group('Test', source)] })
    s.setSize(1)
    const cell = [-4, 3, 3]
    s.copyShape({ index: 0, cell })
    assert.ok(s.fragment.mesh)
    const saved = structuredClone(cutAt(s.fragment.bits, 0, 0, 0))
    s.update({ bits: new Map() })
    const to = { index: 0, base: [2, 2, 2] }
    assert.ok(s.edit(to, 0, false))
    const result = load(save(s.doc)).groups[0].bits
    assert.equal(bitCount(result), 1)
    assert.deepEqual(cutAt(pickShape(result, to.base, 1).bits, 0, 0, 0), saved)
    clearTimeout(s.saveTimer)
  }
})

test('a centered preview reaches the real wedge orientation on all three axes, then fades by 300 ms', () => {
  const held = new HeldItem()
  held.resize(1280, 720)
  const preview = held.rotationPreview
  assert.deepEqual(preview.position.toArray(), [640, 360, 0])
  for (let id = 0; id < held.wedges.length; id++)
    for (const axis of [0, 1, 2]) {
      const next = rotateWedge(id, axis)
      preview.reset()
      preview.turn(held.wedges[id], held.wedges[next], axis, 0)
      assert.equal(preview.model.material.opacity, 0)
      preview.update(117.5)
      assert.equal(preview.model.material.opacity, 1)
      assert.ok(
        Math.abs(preview.model.quaternion.w - Math.cos(Math.PI / 8)) < 1e-6,
      )
      preview.update(250)
      assert.deepEqual(
        meshPoints(preview.model.geometry, preview.model.quaternion),
        meshPoints(held.wedges[next]),
      )
      assert.ok(
        preview.model.material.opacity > 0 &&
          preview.model.material.opacity < 1,
      )
      preview.update(300)
      assert.equal(preview.visible, false)
      assert.equal(preview.model.material.opacity, 0)
    }
  preview.reset()
  preview.turn(held.wedges[0], held.wedges[1], 1, 0)
  preview.update(90)
  const start = preview.model.quaternion.clone()
  preview.turn(held.wedges[1], held.wedges[rotateWedge(1, 0)], 0, 90)
  assert.ok(preview.model.quaternion.equals(start))
  assert.equal(preview.model.material.opacity, 1)
  preview.update(330)
  assert.deepEqual(
    meshPoints(preview.model.geometry, preview.model.quaternion),
    meshPoints(held.wedges[rotateWedge(1, 0)]),
  )
})

function meshPoints(mesh, turn) {
  const points = new Set(),
    p = mesh.attributes.position
  for (let i = 0; i < p.count; i++) {
    const v = new Vector3().fromBufferAttribute(p, i)
    if (turn) v.applyQuaternion(turn)
    points.add(
      v
        .toArray()
        .map((x) => Math.round(x * 1e5))
        .join(),
    )
  }
  return points
}

test('the hand follows the center turn on cubes, wedges, corners and clipped copies, including rapid input', () => {
  for (const tool of [0, 8, 9, 'copy'])
    for (const axis of [0, 1, 2]) {
      const s = pipeEditor(),
        held = new HeldItem()
      held.resize(1280, 720)
      s.view = { held, sync() {} }
      s.fly = true
      s.setSize(1)
      if (tool === 'copy') s.copyShape({ index: 0, cell: [1, 1, 0] })
      else s.setTool(tool)
      const before = save(s.doc)
      const tick = (t) => held.update(s, t, 0, false)
      tick(0)
      const grip = held.block.quaternion.clone()
      s.turnBrush(axis, 0)
      tick(0)
      assert.ok(held.block.quaternion.equals(grip))
      tick(117.5)
      const preview = held.rotationPreview
      const mid = held.block.quaternion.clone()
      assert.ok(Math.abs(grip.angleTo(mid) - Math.PI / 4) < 1e-6)
      assert.ok(mid.equals(grip.clone().multiply(preview.model.quaternion)))
      assert.equal(held.block.geometry, preview.model.geometry)
      s.turnBrush((axis + 1) % 3, 117.5)
      tick(117.5)
      assert.ok(held.block.quaternion.equals(mid))
      tick(417.5)
      assert.equal(preview.visible, false)
      const rotation = grip.clone().invert().multiply(held.block.quaternion)
      assert.deepEqual(
        meshPoints(held.block.geometry, rotation),
        meshPoints(held.brushGeometry(s)),
      )
      assert.equal(save(s.doc), before)
      assert.equal(s.history.length, 0)
      s.setTool(2)
      tick(420)
      assert.equal(preview.target, null)
      assert.ok(held.block.quaternion.equals(grip))
    }
})

function roundEditor(axis, hollow) {
  const s = editor()
  s.fly = true
  s.setSize(1)
  s.round = {
    axis,
    diameter: 4,
    length: 3,
    profile: 2,
    omit: [[0, 1]],
    hollow,
    thickness: 1,
  }
  s.setTool(10)
  const held = new HeldItem()
  held.resize(1280, 720)
  s.view = { held, sync() {} }
  return s
}

test('solid and hollow brushes animate around each axis, including spins about their length', () => {
  for (const hollow of [false, true])
    for (const along of [0, 1, 2])
      for (const axis of [0, 1, 2]) {
        const s = roundEditor(along, hollow)
        const { held } = s.view,
          preview = held.rotationPreview
        const original = structuredClone(s.round)
        const tick = (t) => held.update(s, t, 0, false)
        tick(0)
        const start = held.block.geometry
        s.turnBrush(axis, 0)
        assert.equal(s.round.axis, axis === along ? along : 3 - axis - along)
        assert.equal(s.round.hollow, hollow)
        assert.equal(s.round.thickness, 1)
        assert.equal(s.round.length, 3)
        if (axis === along) assert.notDeepEqual(s.round.omit, original.omit)
        tick(117.5)
        assert.ok(preview.visible)
        assert.equal(preview.model.geometry, start)
        assert.equal(held.block.geometry, start)
        assert.ok(held.block.quaternion.equals(preview.model.quaternion))
        assert.ok(
          Math.abs(held.block.quaternion.w - Math.cos(Math.PI / 8)) < 1e-6,
        )
        tick(300)
        assert.ok(!preview.visible)
        assert.deepEqual(
          meshPoints(start, held.block.quaternion),
          meshPoints(held.brushGeometry(s)),
        )
        for (let i = 1; i <= 3; i++) s.turnBrush(axis, 300 * i)
        tick(1200)
        assert.deepEqual(s.round, original)
        assert.equal(s.history.length, 0)
      }
})

test('rotated cylinder and pipe masks drive the next placement and carve even before the animation ends', () => {
  for (const hollow of [false, true])
    for (const [axis, [along, omit]] of [
      [2, [0, 2]],
      [1, [2, 0]],
      [0, [0, 1]],
    ].entries()) {
      const s = roundEditor(1, hollow)
      const root = new Group(),
        mesh = new Mesh(geometry(s.current.bits))
      root.add(mesh)
      mesh.userData.index = 0
      root.updateMatrixWorld()
      const ray = new Raycaster(new Vector3(8, 30, 8), new Vector3(0, -1, 0))
      s.turnBrush(axis, 0)
      const hit = surfaceHit(ray, [root], { visible: false }, s, 0)
      const spec = cylinderSpec(1, 4, along, 2, 3, [omit], hollow ? 1 : 0)
      assert.deepEqual(hit.target.cylinder, spec)
      assert.ok(s.edit(hit, 0, false))
      const expected = brush(
        blank().groups[0].bits,
        hit.base,
        1,
        s.color,
        'Place',
        null,
        { extent: spec.dims, cylinder: spec },
      )
      assert.deepEqual(s.current.bits, expected)
      assert.ok(s.edit(hit, 1, false))
      assert.deepEqual(s.current.bits, blank().groups[0].bits)
      clearTimeout(s.saveTimer)
    }
})

test('turning a sparse pipe copy updates immediate placement, carve, and editable save in all axes', () => {
  for (const axis of [0, 1, 2]) {
    const s = pipeEditor()
    s.setSize(2)
    s.copyShape({ index: 0, cell: [1, 1, 0] })
    const original = s.fragment
    s.turnBrush(axis)
    const dest = { index: 0, base: [-6, 4, 10] }
    const before = bitCount(s.current.bits)
    assert.ok(s.edit(dest, 0, false))
    const stored = load(save(s.doc)).groups[0].bits
    assert.equal(bitCount(stored), before + 6)
    for (let i = 0; i < 8; i++) {
      const p = dest.base.map((v, a) => v + ((i >> a) & 1))
      if (bitAt(stored, ...p) == null) continue
      assert.equal(bitAt(stored, ...p), s.color)
      const pasted = pickShape(stored, p, 2)
      assert.deepEqual(pasted.bits, s.fragment.bits)
      break
    }
    assert.ok(s.edit(dest, 1, false))
    assert.equal(bitCount(s.current.bits), before)
    for (let i = 0; i < 3; i++) s.turnBrush(axis)
    assert.deepEqual(s.fragment.bits, original.bits)
    clearTimeout(s.saveTimer)
  }
})

test('quarter turns preserve carved pipe strips and extended corner planes', () => {
  const p = [0, 0, 0]
  const cylinder = cylinderSpec(1, 8, 2, 3, 4, [], 1)
  const cube = brush(new Map(), p, 8, 1, 'Place')
  const carved = brush(cube, p, 1, 0, 'Carve', null, {
    cylinder,
    extent: cylinder.dims,
  })
  const corner = brush(new Map(), p, 2, 1, 'Place', [0, 0, 0, 2, 5, 24, 7, 4])
  for (const bits of [carved, corner]) {
    const original = pickShape(bits, [0, 0, 3], 4)
    for (const axis of [0, 1, 2]) {
      let copy = original
      for (let i = 0; i < 4; i++) {
        copy = rotateCell(copy, 4, axis)
        const doc = { name: 'Turns', groups: [group('Rotated', copy.bits)] }
        assert.deepEqual(load(save(doc)).groups[0].bits, copy.bits)
      }
      assert.deepEqual(copy.bits, original.bits)
    }
  }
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
