import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { AvatarRuler, rulerDefaults } from '../src/avatar-ruler.js'
import { Daylight } from '../src/daylight.js'
import { surfaceHit } from '../src/placement.js'
import { View } from '../src/view.js'
import { geometry } from '../src/mesh.js'
import { blank, save } from '../src/project.js'
const V = T.Vector3
const down = (x, z) => new T.Raycaster(new V(x, 90, z), new V(0, -1, 0))
const near = (a, b) =>
  assert.ok(Math.abs(a - b) < 1e-5, a + ' differs from ' + b)

test('R6 and R15 use measured stud dimensions at eight bits per stud, anchored at the feet', () => {
  const r = new AvatarRuler()
  assert.equal(r.visible, false)
  r.pose = { point: new V(25, 12, 24), yaw: 0 }
  r.display()
  const check = (count, width, height) => {
    const body = r.bodies[r.rig]
    assert.equal(body.children.length, count)
    const box = new T.Box3().setFromObject(body, true)
    near(box.min.y, 12)
    near(box.max.y, 12 + height * 8)
    near(box.max.x - box.min.x, width * 8)
    near(box.getCenter(new V()).x, 25)
  }
  check(15, 4, 5.18)
  r.configure({ width: 3.2, height: 6.6, minimum: 5.6 })
  check(15, 3.2, 6.6)
  r.configure({ height: 2 })
  check(15, 3.2, 5.6)
  r.configure({ minimum: 7 })
  check(15, 3.2, 7)
  r.configure({ rig: 'R6' })
  check(6, 4, 5)
  r.configure({ rig: 'R15' })
  check(15, 3.2, 7)
  r.configure(rulerDefaults)
  check(15, 4, 5.18)
})

function fixture() {
  const doc = blank()
  const s = {
    doc,
    groups: doc.groups,
    current: doc.groups[0],
    active: 0,
    fly: false,
    size: 8,
    ui() {},
    history: [],
  }
  const object = new T.Group()
  const mesh = new T.Mesh(geometry(s.current.bits))
  mesh.userData.index = 0
  object.add(mesh)
  const day = new Daylight()
  day.follow({ position: new V(0, 90, 24) })
  const ruler = new AvatarRuler()
  const view = Object.assign(Object.create(View.prototype), {
    s,
    ruler,
    objects: [object],
    cursor: new T.Group(),
    daylight: day,
  })
  return { s, view, ruler, mesh, floor: day.floor }
}
test('ruler placement and reposition are temporary and accept ground and horizontal tops only', () => {
  const { s, view, ruler, mesh, floor } = fixture()
  const initial = save(s.doc)
  view.rulerMenu('place')
  assert.equal(s.menu, 'placeRuler')
  const pose = ruler.target(down(8, 8), [mesh], floor, 0)
  near(pose.point.y, 16)
  const side = new T.Raycaster(new V(8, 10, 80), new V(0, 0, -1))
  assert.equal(ruler.target(side, [mesh], floor, 0), null)
  ruler.pose = pose
  view.rulerMenu('settings')
  assert.equal(ruler.visible, true)
  view.rulerMenu('place')
  const preview = ruler.target(down(44, 32), [mesh], floor, 1)
  ruler.display(preview)
  near(ruler.position.y, 0)
  view.rulerMenu('close')
  near(ruler.position.y, 16)
  ruler.configure({ height: 6.3 })
  assert.equal(view.objects.length, 1)
  assert.equal(save(s.doc), initial)
  assert.equal(s.history.length, 0)
  view.rulerMenu('hide')
  assert.equal(ruler.pose, null)
  assert.equal(ruler.visible, false)
})
test('placing with the cursor captures the click and Escape cancels repositioning', (t) => {
  const { s, view, ruler } = fixture()
  const listeners = {}
  const track = {
    addEventListener(key, fn) {
      listeners[key] = fn
    },
  }
  const prev = [globalThis.document, globalThis.window]
  globalThis.document = globalThis.window = track
  t.after(() => {
    ;[globalThis.document, globalThis.window] = prev
  })
  const cam = new T.PerspectiveCamera()
  cam.position.set(8, 80, 16)
  cam.lookAt(8, 16, 8)
  cam.updateMatrixWorld()
  Object.assign(view, {
    cam,
    yaw: 0,
    keys: new Set(),
    ray: new T.Raycaster(),
    ctl: {},
    canvas: {
      ...track,
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        width: 100,
        height: 100,
      }),
    },
  })
  s.editor = { enabled: false }
  view.input()
  view.rulerMenu('place')
  let captured = false
  listeners.pointerdown({
    clientX: 50,
    clientY: 50,
    button: 0,
    stopImmediatePropagation() {
      captured = true
    },
    preventDefault() {},
  })
  assert.ok(captured)
  assert.equal(s.menu, 'ruler')
  assert.ok(ruler.visible)
  near(ruler.position.y, 16)
  const pose = ruler.pose
  view.rulerMenu('place')
  listeners.keydown({ key: 'Escape' })
  assert.equal(ruler.pose, pose)
  assert.equal(s.menu, '')
  assert.equal(s.history.length, 0)
})
test('ruler cannot receive edits or pass clicks to hidden surfaces and leaves closer voxels editable', () => {
  const { s, view, ruler, floor } = fixture()
  const aim = (ray, tool) =>
    surfaceHit(ray, view.objects, floor, s, tool, false, ruler)
  const ray = new T.Raycaster(new V(8, 12, 80), new V(0, 0, -1))
  for (const rig of ['R15', 'R6']) {
    ruler.configure({ rig })
    ruler.display({ point: new V(8, 0, 40), yaw: 0 })
    for (const tool of [0, 1, 2, 3, 4, 7])
      assert.equal(aim(ray, tool), undefined)
    assert.equal(aim(down(8, 40), 0), undefined)
    assert.ok(aim(down(40, 40), 0))
    ruler.display({ point: new V(8, 0, -40), yaw: 0 })
    assert.equal(aim(ray, 0).index, 0)
  }
})
