import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { View, clickTool, movementSpeed } from '../src/view.js'
import { Daylight } from '../src/daylight.js'
import { FaceGrid } from '../src/face-grid.js'
import { bitCount } from '../src/mesh.js'
import { group, blank, quat, brush } from '../src/project.js'
import {
  geometry,
  BLOCK,
  BITS_PER_METER,
  BITS_PER_STUD,
  STUDS_PER_METER,
} from '../src/mesh.js'
import { groundFrame, surfaceHit } from '../src/placement.js'

const V = T.Vector3
const floor = new Daylight().floor
floor.updateMatrixWorld()
function fixture(groups, active = 0) {
  const state = {
    groups,
    active,
    current: groups[active],
    focused: false,
    fly: true,
    size: BLOCK,
  }
  const objects = groups.map((g, i) => {
    const o = new T.Group(),
      m = new T.Mesh(geometry(g.bits))
    o.position.fromArray(g.position)
    o.quaternion.copy(quat(g))
    o.visible = g.visible
    m.position.fromArray(g.pivot).negate()
    m.userData.index = i
    o.add(m)
    o.updateMatrixWorld(true)
    return o
  })
  function hit(origin, direction, tool = 0) {
    const ray = new T.Raycaster(
      new V(...origin),
      new V(...direction).normalize(),
    )
    return surfaceHit(ray, objects, floor, state, tool)
  }
  return { hit, state, objects }
}

test('mouse up raises the aim, mouse right turns right, inversion and sensitivity work', () => {
  const cam = new T.PerspectiveCamera()
  const view = {
    cursor: {},
    s: { fly: true, invertY: false, sensitivity: 1 },
    cam,
    yaw: 0,
    pitch: 0,
    distance: 100,
    target: new V(),
    orient: View.prototype.orient,
  }
  cam.position.set(10, 20, 10)
  const start = cam.position.clone()
  const look = (x, y) => {
    View.prototype.look.call(view, x, y)
    return cam.getWorldDirection(new V())
  }
  const direction = look(20, -30)
  assert.ok(direction.x > 0 && direction.y > 0)
  assert.ok(look(0, 60).y < 0)
  view.s.invertY = true
  assert.ok(look(0, 60).y > 0)
  const before = view.yaw
  view.s.sensitivity = 0.5
  look(40, 0)
  assert.ok(Math.abs(view.yaw - 2 * before) < 1e-8)
  assert.deepEqual(cam.position, start)
  look(0, 10000)
  assert.equal(view.pitch, Math.PI / 2)
  look(0, -10000)
  assert.equal(view.pitch, -Math.PI / 2)
  assert.deepEqual(cam.position, start)
  assert.equal(movementSpeed(10, true, 8), movementSpeed(150, true, 8))
})

test('uncaptured mouse turns continuously at an edge and stops on inward motion', () => {
  const view = Object.assign(Object.create(View.prototype), {
    width: 800,
    height: 600,
    s: { fly: true, sensitivity: 1 },
    cam: new T.PerspectiveCamera(),
    cursor: {},
    target: new V(),
    distance: 60,
    yaw: 0,
    pitch: 0,
  })
  view.cam.position.set(10, 20, 30)
  const start = view.cam.position.clone()
  view.pointerLook(400, 300, 0)
  view.pointerLook(799, 300, 10)
  const first = view.yaw
  view.edgeLook(60, 0.05)
  assert.equal(view.yaw, first)
  for (let i = 1; i <= 80; i++) view.edgeLook(10 + i * 50, 0.05)
  assert.ok(first - view.yaw > 2 * Math.PI)
  view.pointerLook(798, 300, 4100)
  const stopped = view.yaw
  view.edgeLook(4600, 0.05)
  assert.equal(view.yaw, stopped)
  view.pointerLook(0, 300, 4700)
  view.edgeLook(5000, 0.05)
  assert.ok(view.yaw > stopped)
  view.pointerLook(400, 0, 5100)
  for (let i = 1; i <= 30; i++) view.edgeLook(5100 + i * 50, 0.05)
  assert.equal(view.pitch, Math.PI / 2)
  view.pointerLook(400, 599, 6800)
  for (let i = 1; i <= 30; i++) view.edgeLook(6800 + i * 50, 0.05)
  assert.equal(view.pitch, -Math.PI / 2)
  assert.deepEqual(view.cam.position, start)
  view.s.menu = 'help'
  view.edgeLook(8400, 0.05)
  assert.equal(view.lastMouse, null)
})

test('daylight contains just the grass and clear sky', () => {
  const day = new Daylight()
  assert.deepEqual(
    day.children.map((child) => child.name),
    ['Grass ground', 'Noon sky'],
  )
})

test('baseplate is aligned at four studs per meter and preserves the ground surface', () => {
  const day = new Daylight()
  const { floor } = day
  const grass = floor.material
  day.setBaseplate(true)
  const plate = floor.material
  assert.notEqual(plate, grass)
  assert.equal(STUDS_PER_METER, 4)
  assert.equal(BITS_PER_STUD, 8)
  const repeat = floor.geometry.parameters.width / plate.map.repeat.x
  assert.equal(BITS_PER_METER, 32)
  assert.equal(repeat, 64)
  assert.equal(repeat / 8, BITS_PER_STUD)
  day.follow({ position: new V(777, 42, -499) })
  assert.equal((floor.position.x / repeat) % 1, 0)
  assert.equal(Math.abs((floor.position.z / repeat) % 1), 0)
  const [hit] = new T.Raycaster(
    new V(3, 20, 3),
    new V(0, -1, 0),
  ).intersectObject(floor)
  assert.ok(Math.abs(hit.point.y) < 1e-6)
  day.setBaseplate(false)
  assert.equal(day.floor, floor)
  assert.equal(floor.material, grass)
  day.setBaseplate(true)
  assert.equal(floor.material, plate)
})
test('baseplate stays world-aligned across mesh offsets, turns and camera recentering', () => {
  const day = new Daylight()
  day.setBaseplate(true)
  const map = day.floor.material.map
  map.updateMatrix()
  function uvAt(point) {
    const ray = new T.Raycaster(new V(point.x, 40, point.z), new V(0, -1, 0))
    const [hit] = ray.intersectObject(day.floor)
    return map.transformUv(hit.uv)
  }
  const isInteger = (n) =>
    assert.ok(Math.abs(n - Math.round(n)) < 1e-6, String(n))
  const camera = new V(52.5, 60, -38.25)
  day.follow({ position: camera })
  const reference = uvAt(camera)
  assert.ok(Math.abs(reference.x - camera.x / (2 * BITS_PER_METER)) < 1e-6)
  assert.ok(Math.abs(reference.y + camera.z / (2 * BITS_PER_METER)) < 1e-6)
  for (const rotation of [
    [0, 0, 0],
    [0, 37, 0],
    [0, 0, 90],
    [20, 0, 0],
  ]) {
    const g = blank().groups[0]
    g.position = [-39.5, 8, 13.25]
    g.rotation = rotation
    const { state, objects } = fixture([g])
    const frame = groundFrame(state, objects)
    assert.equal(!!frame, rotation[0] === 0)
    day.follow({ position: camera })
    const ray = new T.Raycaster(camera, new V(0, -1, 0))
    for (const size of [4, 8, 16]) {
      state.size = size
      const pick = surfaceHit(ray, objects, day.floor, state, 0)
      assert.equal(pick.newGroup, !frame)
      const uv = uvAt(pick.position)
      // Snapping is local to the mesh. The floor itself never inherits that frame.
      const local = pick.position
        .clone()
        .applyMatrix4(pick.target.frame.clone().invert())
      for (const v of local.toArray()) isInteger(v / size - 0.5)
      if (pick.newGroup)
        for (const v of uv.toArray())
          isInteger((v * 2 * BITS_PER_METER) / size - 0.5)
      day.follow({ position: new V(-1100, 80, 795) })
      assert.ok(uvAt(camera).distanceTo(reference) < 1e-6)
      assert.ok(uvAt(pick.position).distanceTo(uv) < 1e-6)
      day.follow({ position: camera })
    }
  }
})
test('checker baseplate uses contrasting tiles with four equal subdivisions per meter', () => {
  const day = new Daylight()
  day.setBaseplate(true)
  const { image } = day.floor.material.map
  const red = (x, y) =>
    image.data[
      4 *
        (Math.floor((x * image.width) / (2 * BITS_PER_METER)) +
          image.width * Math.floor((y * image.height) / (2 * BITS_PER_METER)))
    ]
  assert.ok(Math.abs(red(4, 4) - red(36, 4)) >= 25)
  assert.equal(red(4, 4), red(36, 36))
  for (const at of [0, 32]) {
    assert.ok(red(at, 4) < red(8, 4))
    assert.ok(red(4, at) < red(4, 8))
    for (const delta of [8, 16, 24]) {
      const p = at + delta
      assert.ok(red(p, 4) < red(p + 4, 4))
      assert.ok(red(4, p) < red(4, p + 4))
    }
  }
})
test('build buttons, sample and other tools use the appropriate mode', () => {
  for (const tool of [0, 1, 2, 3, 4]) {
    const s = { tool, fly: true }
    assert.equal(clickTool(s, 0, false), tool === 1 ? 0 : tool)
    assert.equal(clickTool(s, 2, false), 1)
    assert.equal(clickTool(s, 1, false), 4)
    assert.equal(clickTool(s, 0, true), 3)
    assert.equal(clickTool({ ...s, fly: false }, 0, false), tool)
  }
})

test('empty space and horizon reject placement, only upper grass surface accepts it', () => {
  const { hit, state } = fixture([group('Empty')])
  assert.equal(hit([2, 40, 2], [0, 1, 0]), undefined)
  assert.equal(hit([2, 40, 2], [0, 0, 1]), undefined)
  assert.equal(hit([2, 40, 2], [1, -0.001, 0]), undefined)
  assert.equal(hit([2, -5, 2], [0, 1, 0]), undefined)
  assert.equal(hit([2, 40, 2], [0, -1, 0], 1), undefined)
  assert.equal(hit([2, 4, 2], [0, -1, 0]), undefined)
  for (const n of [1, 2, 4, 8, 16]) {
    state.size = n
    const p = hit([-1.4, 51, 8.2], [0, -1, 0])
    assert.equal(p.position.y, n / 2)
    assert.equal(p.base[1], 0)
    assert.equal(p.base[0], Math.floor(-1.4 / n) * n)
  }
})
test('stacking and side placement are flush, and camera and floor prevent invalid edits', () => {
  const { hit } = fixture(blank().groups)
  assert.deepEqual(hit([7, 80, 7], [0, -1, 0]).base, [0, 16, 0])
  assert.deepEqual(hit([45, 5, 7], [-1, 0, 0]).base, [16, 0, 0])
  assert.equal(hit([20, 5, 7], [-1, 0, 0]), undefined)
  assert.deepEqual(hit([7, 80, 7], [0, -1, 0], 1).base, [0, 0, 0])
  const g = blank().groups[0]
  g.position = [8, 9, 8]
  assert.equal(fixture([g]).hit([2, 0.5, 2], [0, 1, 0]), undefined)
})
test('new group aligns to rotated supporting face, tilted grids cannot create floating ground blocks', () => {
  const g = blank().groups[0]
  g.position = [8, 60, 8]
  g.rotation = [29, 38, 21]
  const normal = new V(1, 0, 0).applyQuaternion(quat(g))
  const center = new V(...g.position)
  const { hit } = fixture([g, group('Child')], 1)
  const child = hit(
    center.clone().addScaledVector(normal, 60).toArray(),
    normal.clone().negate().toArray(),
  )
  assert.equal(child.index, 1)
  assert.deepEqual(child.first.rotation, g.rotation)
  assert.ok(
    child.position.distanceTo(center.addScaledVector(normal, 16)) < 1e-6,
  )
  const parent = fixture([g])
  const base = parent.hit([100, 70, 80], [0, -1, 0])
  assert.equal(base.newGroup, true)
  assert.equal(base.position.y, 8)
  parent.state.focused = true
  assert.equal(parent.hit([100, 70, 80], [0, -1, 0]), undefined)
})
test('offset island cannot shift the carve grid for blocks on grass', () => {
  const g = blank().groups[0]
  g.position = [8, 58, 8]
  const p = fixture([g]).hit([96, 60, 45], [0, -1, 0])
  assert.ok(p.newGroup)
  assert.equal(p.position.y, 8)
  assert.equal(p.base[1], 0)
})

test('fine snapping moves a full brush by one bit and restores coarse snapping on release', () => {
  const { hit, state } = fixture(blank().groups)
  Object.assign(state, { precision: true, tool: 0, size: 8 })
  const place = hit([7.1, 80, 8.1], [0, -1, 0])
  const next = hit([8.1, 80, 8.1], [0, -1, 0])
  assert.deepEqual(place.base, [3, 16, 4])
  assert.deepEqual(next.base, [4, 16, 4])
  assert.equal(place.w, 8)
  const added = brush(state.current.bits, place.base, place.w, 0, 'Place')
  assert.equal(bitCount(added), 16 ** 3 + 8 ** 3)
  const cut = hit([7.1, 80, 8.1], [0, -1, 0], 1)
  assert.deepEqual(cut.base, [3, 8, 4])
  assert.equal(
    bitCount(brush(state.current.bits, cut.base, cut.w, 0, 'Carve')),
    16 ** 3 - 8 ** 3,
  )
  state.precision = false
  const coarse = hit([7.1, 80, 8.1], [0, -1, 0])
  assert.deepEqual(coarse.base, [0, 16, 8])
  assert.equal(coarse.face, undefined)
  state.precision = true
  state.fly = false
  assert.deepEqual(hit([7.1, 80, 8.1], [0, -1, 0]).base, coarse.base)
})

test('face snap remains flush with offset ledges for both signs and on rotated axes', () => {
  const g = group(
    'Rotated',
    brush(new Map(), [-5, -5, -5], 16, 0xabcdef, 'Place'),
  )
  g.rotation = [27, 19, 81]
  g.position = [12, 50, 7]
  const { hit, state } = fixture([g])
  Object.assign(state, { precision: true, tool: 1, size: 4 })
  for (const axis of [0, 1, 2])
    for (const sign of [-1, 1]) {
      const ray = new V().setComponent(axis, sign).applyQuaternion(quat(g))
      const p = new V(3.2, 3.2, 3.2)
        .setComponent(axis, sign === 1 ? 11 : -5)
        .applyQuaternion(quat(g))
        .add(new V(...g.position))
      const from = p.clone().addScaledVector(ray, 25).toArray()
      const dir = ray.negate().toArray()
      const place = hit(from, dir)
      const cut = hit(from, dir, 1)
      const expected = [1, 1, 1]
      expected[axis] = sign > 0 ? 11 : -9
      assert.deepEqual(place.base, expected)
      expected[axis] = sign > 0 ? 7 : -5
      assert.deepEqual(cut.base, expected)
      const grid = new FaceGrid()
      grid.show(cut, 1)
      grid.updateMatrixWorld()
      const local = grid.worldToLocal(p.clone())
      assert.ok(Math.abs(local.z) < 1e-6)
      assert.equal(grid.material.uniforms.halfSize.value, 2)
    }
})

test('fine ground grid highlights one stud at a time without changing single-bit precision', () => {
  const { hit, state } = fixture([group('Empty')])
  Object.assign(state, { precision: true, tool: 0, size: 8 })
  const grid = new FaceGrid()
  const aim = hit([11, 36, 11], [0, -1, 0])
  grid.show(aim, true)
  assert.equal(grid.material.uniforms.majorStep.value, 8)
  const next = hit([12, 36, 11], [0, -1, 0])
  assert.equal(next.base[0] - aim.base[0], 1)
  grid.show(next, false)
  assert.equal(grid.material.uniforms.majorStep.value, 4)
})
test('fine ground alignment preserves all sizes, support and negative coordinates', () => {
  const { hit, state } = fixture([group('Empty')])
  Object.assign(state, { precision: true, tool: 0 })
  for (const size of [1, 2, 4, 8, 16]) {
    state.size = size
    const a = hit([-12.3, 45, 0.3], [0, -1, 0])
    const b = hit([-11.3, 45, 0.3], [0, -1, 0])
    assert.equal(a.w, size)
    assert.equal(a.base[1], 0)
    assert.equal(a.base[0] + 1, b.base[0])
    assert.equal(a.position.y, size / 2)
    assert.equal(hit([-12.3, 45, 0.3], [0, 1, 0]), undefined)
    assert.equal(hit([-12.3, 45, 0.3], [0, -1, 0], 1), undefined)
  }
})

test('face grid excludes covered bits, holes and disconnected surfaces', () => {
  let bits = new Map()
  for (const x of [0, 1, 2, 4, 6]) bits = brush(bits, [x, 0, 0], 1, x, 'Place')
  bits = brush(bits, [2, 1, 0], 1, 0, 'Place')
  const { hit, state } = fixture([group('Patch', bits)])
  Object.assign(state, { precision: true, tool: 0, size: 1 })
  const grid = new FaceGrid()
  const show = (x) => {
    grid.show(hit([x + 0.2, 10, 0.2], [0, -1, 0]), 0)
    return grid.material.uniforms.mask.value.image.data.filter((v) => v).length
  }
  assert.equal(show(0), 2)
  assert.equal(show(4), 1)
  assert.equal(show(2), 1)
})

test('press and hold rechecks support on every repetition and stops on tool change', () => {
  const s = {
    fly: true,
    size: 16,
    tool: 0,
    doc: {},
    edit() {
      this.doc = {}
      return true
    },
  }
  let swings = 0
  const view = {
    s,
    pressed: { next: 0, slot: 0, size: 16, doc: s.doc, tool: 0 },
    hit: () => undefined,
    held: { use: () => swings++ },
  }
  View.prototype.repeatEdit.call(view, 1000)
  assert.equal(swings, 0)
  view.hit = () => ({})
  View.prototype.repeatEdit.call(view, 1300)
  assert.equal(swings, 1)
  s.tool = 1
  View.prototype.repeatEdit.call(view, 1700)
  assert.equal(swings, 1)
  assert.equal(view.pressed, null)
})

test('Shift descends in flight and keeps wedges separate even when Space cancels descent', () => {
  const listeners = {}
  const listen = (name, fn) => {
    listeners[name] = fn
  }
  globalThis.window = { addEventListener: listen }
  globalThis.document = { addEventListener() {} }
  globalThis.HTMLInputElement = class {}
  try {
    for (const fly of [true, false])
      for (const direction of [1, 25]) {
        const ramp = [0, 0, 0, 16, 16, direction]
        const g = group(
            'Matching wedge',
            brush(new Map(), [0, 0, 0], 16, 0, 'Place', ramp),
          ),
          o = new T.Group()
        const m = new T.Mesh(geometry(g.bits))
        m.userData.index = 0
        o.add(m)
        o.updateMatrixWorld()
        let result
        const s = {
          fly,
          tool: 0,
          editor: { enabled: false },
          slope: true,
          direction,
          groups: [g],
          active: 0,
          current: g,
          size: 16,
          ui() {},
          edit(hit) {
            result = hit?.ramp
          },
        }
        const canvas = {
          addEventListener() {},
          setPointerCapture() {},
          getBoundingClientRect: () => ({
            left: 0,
            top: 0,
            width: 100,
            height: 100,
          }),
        }
        const cam = new T.PerspectiveCamera()
        cam.position.set(4, 8, 64)
        cam.updateMatrixWorld()
        const view = {
          s,
          canvas,
          cam,
          objects: [o],
          keys: new Set(),
          ray: new T.Raycaster(),
          daylight: { floor },
          ctl: {},
          lockMouse() {},
          hit: View.prototype.hit,
          orient() {},
          target: new V(),
          yaw: 0,
          distance: 50,
          precision() {},
          sample: View.prototype.sample,
        }
        View.prototype.input.call(view)
        const click = (shiftKey = false) =>
          canvas.onpointerdown({
            clientX: 50,
            clientY: 50,
            button: 0,
            shiftKey,
            preventDefault() {},
          })
        const down = (code) => listeners.keydown({ code, preventDefault() {} })
        const up = (code) => listeners.keyup({ code })
        const separate = [0, 0, 16, 16, 16, direction],
          combined = [0, 0, 0, 16, 16, direction, 32, 16]
        click()
        assert.deepEqual(result, combined)
        down('ShiftLeft')
        View.prototype.move.call(view, 0.05)
        const altitude = view.target.y
        if (fly) assert.ok(altitude < 0)
        else assert.equal(altitude, 0)
        click()
        assert.deepEqual(result, separate)
        if (fly) down('Space')
        down('ShiftRight')
        up('ShiftLeft')
        down('KeyW')
        View.prototype.move.call(view, 0.05)
        assert.equal(view.target.y, altitude)
        assert.ok(view.target.z < 0)
        click()
        assert.deepEqual(result, separate)
        up('KeyW')
        up('Space')
        View.prototype.move.call(view, 0.05)
        if (fly) assert.ok(view.target.y < altitude)
        else assert.equal(view.target.y, 0)
        up('ShiftRight')
        click()
        assert.deepEqual(result, combined)
        click(true)
        assert.deepEqual(result, separate)
        const beforeJ = view.target.y
        down('KeyJ')
        View.prototype.move.call(view, 0.05)
        assert.ok(view.target.y < beforeJ)
        down('ShiftRight')
        listeners.blur()
        click()
        assert.deepEqual(result, combined)
      }
  } finally {
    delete globalThis.window
    delete globalThis.document
    delete globalThis.HTMLInputElement
  }
})
