import test from 'node:test'
import assert from 'node:assert/strict'
import { BoxGeometry, Group, Mesh, Quaternion, Raycaster, Vector3 } from 'three'
import { surfaceHit } from '../src/placement.js'
import { View } from '../src/view.js'
import { Studio } from '../src/studio.js'
import { blank, group, vec } from '../src/project.js'
import { worldPose } from '../src/hierarchy.js'
import { placePreset } from '../src/presets.js'

function controls(t, tool) {
  const events = {}
  globalThis.window = {
    addEventListener(name, fn) {
      events[name] = fn
    },
  }
  globalThis.document = { addEventListener() {} }
  globalThis.HTMLInputElement = class {}
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
    delete globalThis.HTMLInputElement
  })
  const s = Object.assign(Object.create(Studio.prototype), {
    tool,
    fly: false,
    precision: false,
    moveSnap: false,
    editor: { enabled: false },
    ui() {},
  })
  const view = Object.assign(Object.create(View.prototype), {
    s,
    keys: new Set(),
    canvas: { addEventListener() {} },
    renderer: { shadowMap: {} },
  })
  view.input()
  const down = (code, extra) => events.keydown({ code, ...extra })
  const release = () => events.keyup({ code: 'KeyC' })
  return { s, view, down, release, blur: events.blur }
}

test('C snaps Move mid-drag and releasing it respects both magnet settings', (t) => {
  const { s, view, down, release, blur } = controls(t, 5)
  const parent = new Group()
  parent.rotation.y = 0.8
  const object = new Group()
  parent.add(object)
  const free = new Vector3(-1.3, 0.4, 7.9)
  object.position.copy(parent.worldToLocal(free.clone()))
  view.ctl = { object, axis: 'XZ' }
  view.freeMove = object.position.clone()
  view.transforming = true
  const check = (v) =>
    assert.ok(object.getWorldPosition(new Vector3()).distanceTo(v) < 1e-8)
  const snapped = new Vector3(-1, 0.4, 8)
  down('KeyC')
  check(snapped)
  assert.equal(s.moveSnap, false)
  release()
  check(free)
  down('KeyC')
  blur()
  check(free)
  s.moveSnap = true
  down('KeyC')
  release()
  check(snapped)
  assert.equal(s.moveSnapping, true)
})

test('Move keeps the palette closed and leaves text and copy shortcuts alone', (t) => {
  const { s, down, release } = controls(t, 5)
  s.menu = ''
  down('KeyC', { target: new HTMLInputElement() })
  down('KeyC', { ctrlKey: true })
  assert.equal(s.precision, false)
  down('KeyC')
  assert.equal(s.moveSnapping, true)
  release()
  down('KeyB')
  assert.equal(s.menu, '')
  s.tool = 2
  down('KeyB')
  assert.equal(s.menu, 'color')
})

test('Anchor C snaps mid-drag without shifting the mesh or descendants', (t) => {
  const { s, view, down, release } = controls(t, 7)
  const parent = new Group()
  parent.rotation.z = 0.42
  const object = new Group()
  object.rotation.y = 0.8
  const mesh = new Group(), child = new Group()
  object.add(mesh, child)
  parent.add(object)
  s.doc = { groups: [group('Door'), { ...group('Latch'), parent: 0, position: [0, 1, 3] }] }
  s.active = 0
  s.menu = ''
  s.moveSnap = true
  view.objects = [object, child]
  view.ctl = { object, axis: 'XZ' }
  const free = new Vector3(2.65, 1.25, -0.8)
  view.freeMove = parent.worldToLocal(free.clone())
  view.transforming = true
  const world = o => o.getWorldPosition(new Vector3())
  const latch = vec(s.groups[1].position).applyQuaternion(object.quaternion)
    .applyQuaternion(parent.quaternion)
  down('KeyC')
  assert.ok(world(object).distanceTo(new Vector3(3, 1.25, -1)) < 1e-8)
  assert.ok(world(mesh).length() < 1e-8)
  assert.ok(world(child).distanceTo(latch) < 1e-8)
  release()
  assert.ok(world(object).distanceTo(free) < 1e-8)
  assert.ok(world(mesh).length() < 1e-8)
  assert.ok(world(child).distanceTo(latch) < 1e-8)
  view.transforming = false
  down('KeyB')
  down('AltLeft')
  assert.equal(s.menu, '')
  assert.ok(!s.sampling)
  s.tool = 2
  s.sampling = true
  s.setTool(7)
  assert.equal(s.sampling, false)
})

test('Anchor C picks the nearest world bit on a rotated surface', () => {
  const model = new Group()
  const face = new Mesh(new BoxGeometry(8, 2, 8))
  face.userData.index = 0
  model.add(face)
  model.position.set(0.4, 1.2, 0.6)
  model.rotation.y = 0.57
  model.updateMatrixWorld()
  const groups = [group('Model')]
  const result = surfaceHit(
    new Raycaster(new Vector3(1.1, 6, -0.7), new Vector3(0, -1, 0)),
    [model], { visible: false }, { groups, precision: true }, 7,
  )
  assert.deepEqual(result.anchorWorld.toArray(), [1, 2, -1])
  assert.ok(face.localToWorld(vec(result.point)).distanceTo(result.anchorWorld) < 1e-8)
})

test('The hammer snaps preview and child anchor to the same bit in either camera mode', (t) => {
  const { s, view, down, release } = controls(t, 0)
  s.presetMode = true
  s.preset = blank()
  s.presetTurns = new Quaternion()
  s.doc = {
    groups: [
      { ...group('Wall'), rotation: [15, 36, 5], position: [2, 3, 4] },
      { ...group('New child'), parent: 0 },
    ],
  }
  const world = new Vector3(-2.78, 3.24, 4.6)
  const target = { world, index: 1 }
  view.hit = () => target
  for (const fly of [true, false]) {
    s.fly = fly
    down('KeyC')
    const pose = view.presetPose()
    assert.deepEqual(pose.world.toArray(), [-3, 3, 5])
    const result = placePreset(s.groups, s.preset, pose, 0)
    const anchor = vec(worldPose(result, 1).position)
    assert.ok(anchor.distanceTo(pose.world) < 1e-8)
    release()
    assert.deepEqual(view.presetPose().world.toArray(), [-2.78, 3.24, 4.6])
  }
})
