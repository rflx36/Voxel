import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, Raycaster, Vector3, PerspectiveCamera } from 'three'
import { group, save, load, brush } from '../src/project.js'
import { geometry, bitAt, cutAt } from '../src/mesh.js'
import { cylinderSpec } from '../src/cylinder.js'
import { orientations, cornerOffset } from '../src/ramp.js'
import { surfaceHit } from '../src/placement.js'
import { traceTarget } from '../src/outline.js'
import { clickTool, View } from '../src/view.js'
import { Studio } from '../src/studio.js'
import { exportModel } from '../src/export.js'
import './glb-browser.js'

const tint = 0x587382
const cube = (w) => brush(new Map(), [0, 0, 0], w, tint, 'Place')
function measure(bits) {
  const geo = geometry(bits, true),
    pos = geo.attributes.position
  const point = (i) => new Vector3().fromBufferAttribute(pos, i)
  let volume = 0
  for (let i = 0; i < pos.count; i += 3)
    volume += point(i).dot(point(i + 1).cross(point(i + 2))) / 6
  geo.dispose()
  return { volume, tris: pos.count / 3 }
}
function near(a, b) {
  assert.ok(Math.abs(a - b) < 1e-4, a + ' vs ' + b)
}
function fixture(bits, settings) {
  const doc = { name: 'Carve', groups: [group('Part', bits)] }
  const s = new Studio(save(doc, 0))
  Object.assign(s, {
    fly: true,
    size: 1,
    ui: () => {},
    persist: () => {},
    ...settings,
  })
  const click = (eye, dir) => {
    const root = new Group()
    const mesh = new Mesh(geometry(s.current.bits, true))
    mesh.userData.index = 0
    root.add(mesh)
    root.updateMatrixWorld()
    const ray = new Raycaster(
      new Vector3(...eye),
      new Vector3(...dir).normalize(),
    )
    const tool = clickTool(s, 2, false)
    const hit = surfaceHit(ray, [root], { visible: false }, s, tool)
    assert.ok(hit)
    assert.equal(tool, 1)
    assert.ok(traceTarget(hit.target).length >= 18)
    assert.equal(s.edit(hit, tool, false), true)
    clearTimeout(s.saveTimer)
    mesh.geometry.dispose()
    return hit
  }
  return { s, click }
}
test('the fly pointer handler uses the same stamp on repeat and undoes the stroke together', () => {
  const listeners = {}
  const before = { window: globalThis.window, document: globalThis.document }
  globalThis.window = {
    addEventListener(name, callback) {
      listeners[name] = callback
    },
  }
  globalThis.document = { addEventListener() {} }
  try {
    for (const round of [false, true]) {
      const { s } = fixture(cube(4), { editor: { enabled: false } })
      s.setTool(round ? 10 : 8)
      s.round.axis = 2
      const root = new Group(),
        mesh = new Mesh(geometry(s.current.bits, true))
      mesh.userData.index = 0
      root.add(mesh)
      root.updateMatrixWorld()
      const cam = new PerspectiveCamera()
      cam.position.set(...(round ? [2.1, 2.1, 10] : [0.2, 0.3, 10]))
      cam.updateMatrixWorld()
      const canvas = {
        addEventListener() {},
        getBoundingClientRect() {
          return { width: 100, height: 100 }
        },
      }
      const view = {
        s,
        cam,
        canvas,
        keys: new Set(),
        ctl: {},
        objects: [root],
        ray: new Raycaster(),
        daylight: { floor: { visible: false } },
        held: { use() {} },
        lockMouse() {},
        hit: View.prototype.hit,
      }
      View.prototype.input.call(view)
      canvas.onpointerdown({ button: 2, preventDefault() {} })
      const removed = round ? 2 * Math.SQRT2 : 0.5
      near(measure(s.current.bits).volume, 64 - removed)
      mesh.geometry.dispose()
      mesh.geometry = geometry(s.current.bits, true)
      View.prototype.repeatEdit.call(view, view.pressed.next + 1)
      near(measure(s.current.bits).volume, 64 - 2 * removed)
      listeners.pointerup()
      assert.equal(view.pressed, null)
      s.undo()
      clearTimeout(s.saveTimer)
      assert.deepEqual(measure(s.current.bits), measure(cube(4)))
      mesh.geometry.dispose()
    }
  } finally {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete globalThis[k]
      else globalThis[k] = v
    }
  }
})
test('fly right-click subtracts the exact held wedge at every rotation, including one-bit corners', () => {
  for (let direction = 0; direction < orientations.length; direction++) {
    const { s, click } = fixture(cube(1), { slope: true, direction })
    const hit = click([0.4, 3, 0.5], [0, -1, 0])
    assert.equal(hit.target.direction, direction)
    assert.deepEqual(hit.ramp, [0, 0, 0, 1, 1, direction])
    const { volume, tris } = measure(s.current.bits)
    near(volume, direction >= cornerOffset ? 2 / 3 : 0.5)
    assert.equal(tris, direction >= cornerOffset ? 10 : 8)
    assert.equal(bitAt(s.current.bits, 0, 0, 0), tint)
  }
})
test('a held wedge on its incline removes that wedge and preserves the block underneath', () => {
  const ramp = [0, 4, 0, 4, 4, 0]
  const bits = brush(cube(4), ramp, 4, tint, 'Place', ramp)
  const { s, click } = fixture(bits, { slope: true, size: 4, direction: 0 })
  const hit = click([1.1, 12, 1.1], [0, -1, 0])
  assert.deepEqual(hit.ramp, ramp)
  assert.deepEqual(measure(s.current.bits), measure(cube(4)))
  s.undo()
  near(measure(s.current.bits).volume, 96)
  s.undo(true)
  clearTimeout(s.saveTimer)
  near(measure(s.current.bits).volume, 64)
})
test('round right-click cuts from the hit plane inward on all six sides and preserves omitted cells', () => {
  for (let axis = 0; axis < 3; axis++)
    for (const sign of [-1, 1])
      for (const profile of [0, 1, 2, 3]) {
        const round = { axis, diameter: 3, length: 2, profile, omit: [[1, 1]] }
        const { s, click } = fixture(cube(8), {
          size: 2,
          cylinder: true,
          round,
        })
        const eye = [3.1, 3.1, 3.1],
          dir = [0, 0, 0]
        eye[axis] = sign === 1 ? 12 : -5
        dir[axis] = -sign
        const hit = click(eye, dir)
        const start = sign === 1 ? 4 : 0
        const base = [0, 0, 0]
        base[axis] = start
        assert.deepEqual(hit.base, base)
        assert.equal(hit.target.capSign, sign)
        assert.ok(hit.cylinder.skip.has(4))
        const p = [2, 2, 2]
        p[axis] = start
        assert.equal(bitAt(s.current.bits, ...p), tint)
        p[(axis + 1) % 3] = 1
        assert.equal(bitAt(s.current.bits, ...p), undefined)
        const area = [18, 28, 36 * Math.SQRT1_2, 454 / 16][profile]
        near(measure(s.current.bits).volume, 512 - (area - 4) * 4)
      }
})
test('clicking a matching cylinder wall aligns a complete cut and leaves its neighbors intact', () => {
  const cylinder = cylinderSpec(1, 3, 1, 2, 4)
  const bits = brush(cube(4), [1, 4, 1], 1, tint, 'Place', null, {
    cylinder,
    extent: cylinder.dims,
  })
  const { s, click } = fixture(bits, {
    cylinder: true,
    round: { axis: 1, diameter: 3, profile: 2, length: 4, omit: [] },
  })
  const hit = click([9, 4.4, 2.1], [-1, 0, 0])
  assert.deepEqual(hit.base, [1, 4, 1])
  assert.deepEqual(measure(s.current.bits), measure(cube(4)))
})
test('a 2x2 octagonal bore preserves fractional corners, optimizes its walls and survives save, paint and GLB export', async () => {
  const { s, click } = fixture(cube(4), {
    cylinder: true,
    round: { axis: 1, diameter: 2, profile: 2, length: 2, omit: [] },
  })
  const hit = click([2.1, 10, 2.1], [0, -1, 0])
  assert.deepEqual(hit.base, [1, 2, 1])
  const g = load(save(s.doc, 0)).groups[0]
  const cut = cutAt(g.bits, 1, 3, 1)
  assert.ok(cut.holes)
  const { tris, volume } = measure(g.bits)
  near(volume, 64 - 8 * Math.SQRT1_2)
  assert.equal(tris, 44)
  const again = brush(g.bits, hit.base, 1, 0, 'Carve', null, {
    cylinder: hit.cylinder,
    extent: hit.cylinder.dims,
  })
  assert.equal(again, g.bits)
  const painted = brush(g.bits, [1, 3, 1], 1, 0x12ab34, 'Paint')
  assert.equal(cutAt(painted, 1, 3, 1), cut)
  assert.equal(measure(painted).tris, 44)
  const bytes = Buffer.from(await exportModel([g]))
  const glb = JSON.parse(
    bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)),
  )
  const primitive = glb.meshes[0].primitives[0]
  assert.equal(
    glb.accessors[primitive.indices ?? primitive.attributes.POSITION].count,
    132,
  )
})
test('a hollow right-click removes only the wall and saves the remaining core', () => {
  for (const profile of [0, 1, 2, 3]) {
    const round = {
      axis: 1,
      diameter: 4,
      length: 4,
      omit: [],
      profile,
      thickness: 1,
      hollow: true,
    }
    const { s, click } = fixture(cube(8), { size: 2, cylinder: true, round })
    const hit = click([4.2, 10, 4.2], [0, -1, 0])
    const pipe = brush(new Map(), hit.base, 2, tint, 'Place', null, {
      cylinder: hit.cylinder,
      extent: hit.cylinder.dims,
    })
    const restored = load(save(s.doc, 0)).groups[0].bits
    near(measure(restored).volume + measure(pipe).volume, 512)
    assert.equal(bitAt(restored, 4, 4, 4), tint)
    const erased = brush(pipe, hit.base, 2, 0, 'Carve', null, {
      cylinder: hit.cylinder,
      extent: hit.cylinder.dims,
    })
    assert.equal(erased.size, 0)
  }
})
test('the picker retains thickness while scaling and limits it to keep the pipe open', () => {
  const { s } = fixture(cube(1), { cylinder: true })
  s.setRound({ hollow: true })
  assert.equal(s.round.diameter, 3)
  s.setSize(4)
  s.setRound({ thickness: 3 })
  s.sizeBy(1)
  assert.equal(s.round.thickness, 3)
  s.setSize(1)
  assert.equal(s.round.thickness, 1)
})
test('crossing wedge cuts and carving into a placed wedge preserve the intersection', () => {
  const cut = (bits, id) =>
    brush(bits, [0, 0, 0], 1, tint, 'Carve', [0, 0, 0, 1, 1, id])
  const first = cut(cube(1), 0)
  const second = cut(first, 1)
  near(measure(second).volume, 1 / 3)
  const placed = brush(
    new Map(),
    [0, 0, 0],
    1,
    tint,
    'Place',
    [0, 0, 0, 1, 1, 0],
  )
  near(measure(cut(placed, 1)).volume, 1 / 6)
  assert.equal(cut(first, 6).size, 0)
  const restored = load(
    save({ name: 'Crossing', groups: [group('A', second)] }, 0),
  )
  near(measure(restored.groups[0].bits).volume, 1 / 3)
  assert.equal(brush(second, [0, 0, 0], 1, 0, 'Carve').size, 0)
})
