import test from 'node:test'
import assert from 'node:assert/strict'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { Matrix4, Vector3, PerspectiveCamera } from 'three'
import { Studio } from '../src/studio.js'
import { View } from '../src/view.js'
import { MarqueePreview } from '../src/marquee-preview.js'
import { fillCorner } from '../src/fill.js'
import { bitAt, bitCount, cutAt } from '../src/mesh.js'
import { brush, blank, group, load, save, vec, quat } from '../src/project.js'
import { worldPose } from '../src/hierarchy.js'
import { suggestedName } from '../src/marquee.js'
import { cylinderSpec } from '../src/cylinder.js'

function editor(t, groups = blank().groups) {
  const s = Object.assign(Object.create(Studio.prototype), {
    doc: { name: 'Test', groups },
    active: 0,
    size: 1,
    history: [],
    future: [],
    fly: false,
    ui() {},
    toast(message) {
      this.message = message
    },
  })
  t.after(() => clearTimeout(s.saveTimer))
  s.setTool(12)
  return s
}
const corner = (base, index = 0) =>
  fillCorner({ base, index, target: { frame: new Matrix4(), geometry: {} } })
const at = (groups, index, point) => {
  const pose = worldPose(groups, index)
  return vec(point)
    .sub(vec(groups[index].pivot))
    .applyQuaternion(quat(pose))
    .add(vec(pose.position))
}

test('Marquee targets inside cells, locks brush size and leaves the document untouched on selection or cancel', (t) => {
  const s = editor(t)
  s.setSize(4)
  const doc = s.doc
  const view = {
    s,
    hit: (_, tool) =>
      tool === 1 ? corner([4, 4, 0]).primary : corner([4, 4, -4]).primary,
  }
  const from = View.prototype.fillTarget.call(view)
  assert.deepEqual(from.primary.base, [4, 4, 0])
  s.fillClick(from, true)
  s.sizeBy(-1)
  assert.equal(s.moveSize, 2)
  assert.equal(s.size, 4)
  s.fillClick(corner([0, 0, 0]), false)
  assert.equal(s.selection.count, 256)
  assert.deepEqual(s.selection.extent, [8, 8, 4])
  assert.equal(s.moveSize, 4)
  assert.equal(s.doc, doc)
  assert.equal(s.history.length, 0)
  s.cancelSelection()
  assert.equal(s.selection, null)
  assert.equal(s.doc, doc)
  assert.equal(s.slot, 12)
})

test('Separate keeps world placement, parent, paint and cut planes, and creates one undo step', (t) => {
  let bits = brush(
    new Map(),
    [-4, 0, 0],
    4,
    0x123456,
    'Place',
    [-4, 0, 0, 4, 4, 0],
  )
  bits = brush(bits, [0, 0, 0], 1, 0, 'Place')
  const root = group('Root')
  root.rotation = [-24, 42, 18]
  const door = group('Door', bits, [1, 2, 3])
  Object.assign(door, {
    position: [-10, 14, 8],
    rotation: [21, 31, 66],
    parent: 0,
  })
  const s = editor(t, [root, door, group('Door part')])
  const original = s.doc
  s.fillClick(corner([-4, 0, 0], 1), false)
  s.fillClick(corner([-1, 3, 3], 1), true)
  assert.equal(suggestedName(s.groups, 1), 'Door part 2')
  s.selectionAction('separate')
  s.applySelection('  ')
  assert.equal(s.doc, original)
  s.applySelection('  Trim ')
  assert.equal(s.active, 3)
  assert.equal(s.current.name, 'Trim')
  assert.equal(s.current.parent, 0)
  assert.deepEqual(s.current.pivot, [-2, 2, 2])
  assert.ok(
    at(s.groups, 3, [0, 0, 0]).distanceTo(at(original.groups, 1, [0, 0, 0])) <
      1e-8,
  )
  assert.equal(bitCount(s.groups[1].bits), 1)
  assert.equal(bitAt(s.groups[1].bits, 0, 0, 0), 0)
  assert.equal(bitCount(s.current.bits), bitCount(bits) - 1)
  const reopened = load(save(s.doc))
  assert.deepEqual(reopened.groups[3].bits.cuts, bits.cuts)
  assert.equal(s.history.length, 1)
  s.undo()
  assert.equal(s.doc, original)
  s.undo(true)
  assert.equal(s.current.name, 'Trim')
})

test('Move handles self-overlap, sparse cells, exact colors and grid limits atomically', (t) => {
  let bits = new Map()
  for (const [x, c] of [
    [0, 0],
    [1, 0xabc],
    [3, 0xdef],
    [5, 5],
  ])
    bits = brush(bits, [x, 0, 0], 1, c, 'Place')
  const s = editor(t, [group('Dots', bits)])
  const before = s.doc
  s.fillClick(corner([3, 0, 0]), true)
  s.fillClick(corner([0, 0, 0]), true)
  s.selectionAction('move')
  for (const n of [0, 0.5, 64000]) {
    s.selection.offset = [n, 0, 0]
    s.applySelection()
    assert.equal(s.doc, before)
    assert.equal(s.history.length, 0)
  }
  s.selection.offset = [1, 0, 0]
  s.applySelection()
  assert.equal(s.history.length, 1)
  assert.deepEqual(
    Array.from({ length: 6 }, (_, x) => bitAt(s.current.bits, x, 0, 0)),
    [undefined, 0, 0xabc, undefined, 0xdef, 5],
  )
  s.undo()
  assert.equal(s.doc, before)
})

test('Move overwrites destination color and shape only where occupied, and undo restores both', (t) => {
  let bits = brush(new Map(), [0, 0, 0], 1, 0, 'Place')
  bits = brush(bits, [2, 0, 0], 1, 0xabc, 'Place', [2, 0, 0, 1, 1, 0])
  bits = brush(bits, [4, 0, 0], 1, 0x111, 'Place', [4, 0, 0, 1, 1, 0])
  bits = brush(bits, [5, 0, 0], 1, 0x222, 'Place')
  bits = brush(bits, [6, 0, 0], 1, 0x333, 'Place')
  const other = group('Other', bits)
  const s = editor(t, [group('Painted', bits), other])
  s.fillClick(corner([0, 0, 0]))
  s.fillClick(corner([2, 0, 0]))
  s.selectionAction('move')
  s.selection.offset = [4, 0, 0]
  s.applySelection()
  const moved = load(save(s.doc)).groups[0].bits
  assert.equal(bitCount(moved), 3)
  assert.equal(bitAt(moved, 4, 0, 0), 0)
  assert.equal(cutAt(moved, 4, 0, 0), undefined)
  assert.equal(bitAt(moved, 5, 0, 0), 0x222)
  assert.equal(bitAt(moved, 6, 0, 0), 0xabc)
  assert.deepEqual(cutAt(moved, 6, 0, 0), [6, 0, 0, 1, 1, 0])
  assert.equal(s.groups[1], other)
  s.undo()
  assert.equal(s.current.bits, bits)
  assert.equal(bitAt(bits, 4, 0, 0), 0x111)
  assert.ok(cutAt(bits, 4, 0, 0))
})

test('Moving part of a pipe translates its bore, saves and preserves a manual mesh restore point', (t) => {
  const cylinder = cylinderSpec(1, 5, 1, 2, 3, [], 1)
  const build = brush(new Map(), [0, 0, 0], 1, 123, 'Place', null, {
    extent: cylinder.dims,
    cylinder,
  })
  const g = blank().groups[0]
  const original = g.bits
  g.surface = { points: [], faces: [] }
  g.build = build
  const s = editor(t, [g])
  s.fillClick(corner([0, 0, 0]))
  s.fillClick(corner([4, 0, 4]))
  s.selectionAction('move')
  s.selection.offset = [-8, 1, 1]
  s.applySelection()
  assert.equal(s.current.bits, original)
  assert.equal(s.current.surface, g.surface)
  const moved = s.current.build
  assert.equal(bitCount(moved), bitCount(build))
  assert.ok(moved.cuts.size)
  for (let x = 0; x < 5; x++)
    for (let z = 0; z < 5; z++) {
      assert.equal(bitAt(moved, x - 8, 1, z + 1), bitAt(build, x, 0, z))
      const cut = cutAt(build, x, 0, z)
      if (cut?.holes)
        assert.equal(
          cutAt(moved, x - 8, 1, z + 1).holes[0][0],
          cut.holes[0][0] - 8,
        )
    }
  assert.deepEqual(load(save(s.doc)).groups[0].build.cuts, moved.cuts)
})

test('Move gizmo snaps in local bits around half-bit centers and releases preview geometry', (t) => {
  const s = editor(t)
  s.fillClick(corner([0, 0, 0]))
  s.fillClick(corner([0, 0, 0]))
  s.selectionAction('move')
  const preview = new MarqueePreview()
  const frame = new Matrix4().makeRotationY(0.8).setPosition(7, 2, 3)
  preview.sync(s.selection, frame)
  preview.handle.position.add(new Vector3(-0.6, 1.2, 0.3))
  preview.snap()
  assert.deepEqual(s.selection.offset, [-1, 1, 0])
  assert.ok(
    preview.handle
      .getWorldPosition(new Vector3())
      .distanceTo(new Vector3(-0.5, 1.5, 0.5).applyMatrix4(frame)) < 1e-8,
  )
  let disposed = false
  preview.highlight.geometry.addEventListener(
    'dispose',
    () => (disposed = true),
  )
  preview.sync(null)
  assert.equal(disposed, true)
  assert.equal(preview.visible, false)
})

test('Dragging the X arrow on a rotated mesh moves in whole local bits', (t) => {
  const s = editor(t)
  s.fillClick(corner([0, 0, 0]))
  s.fillClick(corner([0, 0, 0]))
  s.selectionAction('move')
  const preview = new MarqueePreview()
  const frame = new Matrix4().makeRotationY(0.72).setPosition(2, 4, 6)
  const center = new Vector3(...s.selection.center).applyMatrix4(frame)
  const camera = new PerspectiveCamera(55, 1, 0.1, 100)
  camera.position.copy(center).add(new Vector3(2, 5, 12))
  camera.lookAt(center)
  camera.updateMatrixWorld()
  const ctl = new TransformControls(camera)
  preview.sync(s.selection, frame, ctl)
  preview.updateMatrixWorld()
  ctl.axis = 'X'
  ctl.getHelper().updateMatrixWorld()
  ctl.addEventListener('objectChange', () => preview.snap())
  ctl.pointerDown({ button: 0, x: 0, y: 0 })
  const target = new Vector3(2.8, 0.5, 0.5).applyMatrix4(frame).project(camera)
  ctl.pointerMove({ button: -1, x: target.x, y: target.y })
  ctl.pointerUp({ button: 0 })
  assert.equal(s.selection.offset[0], 2)
  assert.ok(!s.selection.offset[1] && !s.selection.offset[2])
  assert.equal(s.history.length, 0)
})

test('Locked, empty or mixed-grid regions cannot modify a project. Switching tools clears pending state', (t) => {
  const s = editor(t, [...blank().groups, group('Other')])
  s.current.locked = true
  s.fillClick(corner([0, 0, 0]))
  assert.ok(!s.from)
  s.current.locked = false
  s.fillClick(corner([-2, 0, 0]))
  s.fillClick(corner([-2, 0, 0], 1))
  assert.match(s.message, /same build grid/)
  s.fillClick(corner([-1, 0, 0]))
  assert.match(s.message, /No editable/)
  assert.ok(s.from)
  s.fillClick(corner([1, 0, 0]))
  assert.equal(s.selection.count, 2)
  s.setTool(11)
  assert.equal(s.selection, null)
  assert.equal(s.from, null)
  assert.equal(s.history.length, 0)
})
