import test from 'node:test'
import assert from 'node:assert/strict'
import { Group, Quaternion, Vector3 } from 'three'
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
