import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { brush, group, blank, load, save } from '../src/project.js'
import { geometry, cutAt, bitAt } from '../src/mesh.js'
import { planSlope } from '../src/slope-placement.js'
import { surfaceHit } from '../src/placement.js'
import { BrushOutline, traceTarget } from '../src/outline.js'
import {
  wedge,
  orientations,
  dimensions,
  rotateWedge,
  rampPlanes,
} from '../src/ramp.js'
import { Studio } from '../src/studio.js'
import { FaceGrid } from '../src/face-grid.js'
import { HeldItem } from '../src/held-item.js'

const add = (r, bits = new Map()) =>
  brush(bits, r.slice(0, 3), r[3], 0, 'Place', r)
function checkShape(g, volume, triangles) {
  const { position, normal, uv } = g.attributes
  if (triangles) assert.equal(position.count, 3 * triangles)
  assert.ok(uv.array.every(Number.isFinite))
  let total = 0
  const sum = new T.Vector3()
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) =>
      new T.Vector3().fromBufferAttribute(position, i + j),
    )
    const cross = b.sub(a).cross(c.sub(a))
    total += a.dot(cross) / 6
    sum.add(cross)
    assert.ok(
      cross.normalize().dot(new T.Vector3().fromBufferAttribute(normal, i)) >
        0.99999,
    )
  }
  assert.ok(sum.length() < 0.001)
  assert.ok(Math.abs(total - volume) < 0.001, total + ' vs ' + volume)
}
test('wedges use eight triangles and corners six at all brush sizes and turns', () => {
  for (let d = 0; d < orientations.length; d++) {
    const corner = orientations[d].corner
    checkShape(wedge(d), corner ? 1 / 3 : 0.5, corner ? 6 : 8)
    for (const w of [1, 2, 4, 8, 16])
      for (const h of [w, 2 * w, 2 * w + 1]) {
        const bits = add([-7, -3, -5, w, h, d])
        checkShape(
          geometry(bits),
          (w * w * h) / (corner ? 3 : 2),
          corner ? 6 : 8,
        )
      }
  }
})
test('rotated corner wedges stack across different sizes without introducing seams', () => {
  for (let d = 24; d < 48; d++) {
    const r = [0, 0, 0, 4, 4, d]
    const bits = add(r)
    const next = planSlope(bits, [0, 0, 0], 2, d, true, r)
    assert.equal(next[4], 6)
    const scene = { name: 'Corner', groups: [group('g', add(next, bits))] }
    checkShape(geometry(load(save(scene)).groups[0].bits), 32, 6)
  }
})
test('quarter turns reach every signed stack and run axis, and preserve R yaw', () => {
  const reached = new Set([0])
  for (const d of reached) {
    for (const axis of [0, 1, 2]) {
      let turn = d
      for (let i = 0; i < 4; i++) {
        turn = rotateWedge(turn, axis)
        assert.ok(turn >= 0)
        reached.add(turn)
      }
      assert.equal(turn, d)
    }
  }
  assert.equal(reached.size, 24)
  for (let d = 0; d < 4; d++) assert.equal(rotateWedge(d), (d + 1) % 4)
})

test('side and ceiling stacks keep the anchor end fixed and survive save, precision hits and stacking', () => {
  for (const [d, { axis, sign }] of orientations.entries()) {
    if (d >= 24) continue
    const first = [0, 0, 0, 4, 4, d]
    const block = add(first)
    const r = planSlope(block, [0, 0, 0], 4, d, true, first)
    const bits = add(r, block)
    checkShape(geometry(bits), 64, 8)
    const restored = load(
      save({ name: 'rotations', groups: [group('test', bits)] }),
    ).groups[0]
    const obj = new T.Group()
    const mesh = new T.Mesh(geometry(restored.bits))
    mesh.userData.index = 0
    obj.position.y = 100
    obj.add(mesh)
    obj.updateMatrixWorld()
    const normal = new T.Vector3(...rampPlanes(r)[0].normal)
    const center = new T.Vector3(...r.slice(0, 3)).addScaledVector(
      new T.Vector3(...dimensions(r)),
      0.5,
    )
    center.y += 100
    const ray = new T.Raycaster(
      center.clone().addScaledVector(normal, 60),
      normal.negate(),
    )
    const state = {
      active: 0,
      groups: [restored],
      current: restored,
      slope: true,
      direction: d,
      tool: 0,
      size: 2,
      fly: true,
      precision: true,
    }
    const hit = surfaceHit(ray, [obj], { visible: false }, state, 0)
    assert.ok(hit?.ramp, 'orientation ' + d)
    assert.equal(hit.ramp[4], 10)
    assert.equal(hit.ramp[axis], sign > 0 ? 0 : -6)
    checkShape(geometry(add(hit.ramp, restored.bits)), 80, 8)
    const grid = new FaceGrid()
    grid.show(hit, 0)
    grid.updateMatrixWorld()
    assert.ok(Math.abs(grid.worldToLocal(center).z) < 1e-6)
    assert.equal(
      grid.material.uniforms.mask.value.image.data.filter(Boolean).length,
      32,
    )
  }
})
test('rainbow only traces the snapped contact face with a seamless 3.2 second loop', () => {
  const wire = new BrushOutline(new T.BoxGeometry()),
    cursor = new T.Group()
  const target = {
    frame: new T.Matrix4(),
    axis: 1,
    sign: 1,
    start: [0, 0, 0],
    w: 8,
  }
  wire.show(target, cursor)
  assert.equal(wire.geometry.attributes.instanceStart.count, 4)
  assert.deepEqual(cursor.position.toArray(), [4, 4, 4])
  assert.equal(traceTarget(target)[1], -0.5)
  wire.animate(800)
  assert.equal(wire.material.uniforms.cycle.value, 0.25)
  wire.animate(4000)
  assert.equal(wire.material.uniforms.cycle.value, 0.25)
  wire.show(null, false)
  assert.equal(wire.animate(500), false)
})

test('shared surfaces vanish and side by side slopes and multi-size runs merge', () => {
  let bits = add([0, 0, 0, 8, 16, 0])
  bits = add([0, 0, 8, 8, 16, 0], bits)
  checkShape(geometry(bits), 1024, 8)
  // A long slope made of two 4-bit caps, a single 8-bit wedge, and support blocks.
  bits = brush(new Map(), [0, 0, 0], 8, 0, 'Place')
  for (const z of [0, 4]) {
    bits = add([0, 8, z, 4, 4, 0], bits)
  }
  bits = add([4, 0, 0, 8, 8, 0], bits)
  checkShape(geometry(bits), 576, 8)
})
test('carve and paint preserve fractional planes and do not change previous snapshots', () => {
  const r = [0, 0, 0, 16, 32, 0],
    full = add(r)
  const carved = brush(full, [4, 8, 4], 8, 0, 'Carve')
  checkShape(geometry(carved), 3712, 24)
  assert.ok(cutAt(full, 10, 10, 5))
  assert.equal(cutAt(carved, 10, 10, 5), undefined)
  const painted = brush(carved, [4, 4, 0], 4, 0x885511, 'Paint')
  checkShape(geometry(painted), 3712)
  assert.equal(planSlope(carved, [], 2, 0, true, r), undefined)
  checkShape(geometry(full), 4096, 8)
})
test('cap, stack, different-height neighbors and cube fill leave closed surfaces', () => {
  const cube = brush(new Map(), [0, 0, 0], 8, 0, 'Place')
  const cap = planSlope(cube, [0, 8, 0], 8, 0, true)
  const capped = add(cap, cube)
  checkShape(geometry(capped), 768, 12)
  const stack = planSlope(capped, [0, 8, 0], 8, 0, true, cap)
  assert.deepEqual(stack, [0, 8, 0, 8, 16, 0])
  const bits = add(stack, capped)
  for (let d = 0; d < 4; d++)
    checkShape(geometry(add([0, 0, 8, 8, 8, d], bits)), 1280)
  const filled = brush(add([0, 0, 0, 8, 8, 0]), [0, 0, 0], 8, 0, 'Place')
  assert.equal(filled.cuts, undefined)
  checkShape(geometry(filled), 512, 12)
})
test('slope save/load, negative coordinates and invalid cuts', () => {
  const doc = {
    name: 'test',
    groups: [group('Slope', add([-8, 2, -4, 8, 19, 3]))],
  }
  const data = save(doc)
  const restored = load(data)
  assert.equal(save(restored), data)
  checkShape(geometry(restored.groups[0].bits), 608, 8)
  const invalid = JSON.parse(data)
  invalid.groups[0].cuts[0][1][4] = -1
  assert.throws(() => load(JSON.stringify(invalid)))
})
test('top and diagonal hits, mixed size stacking, undo and redo', () => {
  const s = Object.assign(Object.create(Studio.prototype), {
    doc: blank(),
    tool: 0,
    active: 0,
    slope: true,
    size: 16,
    fly: false,
    separateSlope: false,
    color: 0x222222,
    direction: 0,
    history: [],
    future: [],
    ui() {},
    refresh() {},
  })
  function hit(x, z) {
    const g = s.current
    const obj = new T.Group()
    const mesh = new T.Mesh(geometry(g.bits))
    mesh.userData.index = 0
    obj.add(mesh)
    obj.updateMatrixWorld()
    const ray = new T.Raycaster(
      new T.Vector3(x, 80, z),
      new T.Vector3(0, -1, 0),
    )
    return surfaceHit(ray, [obj], { visible: false }, s, 0)
  }
  try {
    const first = hit(7, 7)
    assert.deepEqual(first.ramp, [0, 16, 0, 16, 16, 0])
    assert.ok(s.edit(first, 0, false))
    s.size = 8
    const next = hit(7.5, 7.5)
    assert.deepEqual(next.ramp, [0, 16, 0, 16, 24, 0])
    s.fly = true
    s.precision = true
    const grid = new FaceGrid()
    const precise = hit(7.5, 7.5)
    grid.show(precise, 0)
    grid.updateMatrixWorld()
    const p = grid.worldToLocal(new T.Vector3(7.5, 24.5, 7.5))
    assert.ok(Math.abs(p.z) < 1e-6)
    assert.equal(
      grid.material.uniforms.mask.value.image.data.filter(Boolean).length,
      16 * 16,
    )
    assert.ok(s.edit(next, 0, false))
    checkShape(geometry(s.current.bits, true), 7168, 12)
    s.undo()
    checkShape(geometry(s.current.bits, true), 6144, 12)
    s.undo(true)
    checkShape(geometry(s.current.bits, true), 7168, 12)
  } finally {
    clearTimeout(s.saveTimer)
  }
})
function aim(
  bits,
  point,
  from,
  direction,
  size = 4,
  separateSlope = false,
  slope = true,
  tool = 0,
) {
  const g = group('Fixture', bits)
  const o = new T.Group()
  const mesh = new T.Mesh(geometry(bits))
  mesh.userData.index = 0
  o.add(mesh)
  o.position.y = 80
  o.updateMatrixWorld()
  const camera = new T.Vector3(...from).normalize()
  const origin = new T.Vector3(...point)
    .add(o.position)
    .addScaledVector(camera, 60)
  const s = {
    active: 0,
    current: g,
    groups: [g],
    tool: 0,
    fly: false,
    slope,
    direction,
    size,
    separateSlope,
  }
  return surfaceHit(
    new T.Raycaster(origin, camera.negate()),
    [o],
    { visible: false },
    s,
    tool,
  )
}
test('all wedge types and rotations preserve the supporting cube on top and in front', () => {
  const cube = brush(new Map(), [0, 0, 0], 4, 0, 'Place')
  for (const [d, o] of orientations.entries()) {
    const r = [0, 0, 0, 4, 4, d]
    for (const [axis, sign] of [
      [o.axis, o.sign],
      ...rampPlanes(r).map((p) => [p.run, p.way]),
    ]) {
      const normal = [0, 0, 0]
      normal[axis] = sign
      const point = [1, 1, 1]
      point[axis] = sign > 0 ? 4 : 0
      const auto = aim(cube, point, normal, d)
      assert.ok(auto?.ramp)
      assert.equal(auto.ramp[5], d)
      assert.deepEqual(dimensions(auto.ramp), [4, 4, 4])
      const model = add(auto.ramp, cube)
      const restored = load(
        save({ name: 'front', groups: [group('wedge', model)] }),
      )
      checkShape(
        geometry(restored.groups[0].bits),
        64 + 64 / (o.corner ? 3 : 2),
      )
      const separate = aim(cube, point, normal, d, 4, true)
      assert.deepEqual(auto.ramp, separate.ramp)
      for (let x = 0; x < 4; x++)
        for (let y = 0; y < 4; y++)
          for (let z = 0; z < 4; z++) {
            assert.equal(bitAt(model, x, y, z), 0)
            assert.equal(cutAt(model, x, y, z), undefined)
          }
      assert.deepEqual(
        separate.ramp.slice(0, 3),
        normal.map((v) => v * 4),
      )
      checkShape(
        geometry(add(separate.ramp, cube)),
        64 + 64 / (o.corner ? 3 : 2),
      )
      const target = traceTarget(auto.target)
      assert.equal(target.length, o.corner && axis !== o.axis ? 18 : 24)
      for (let i = axis; i < target.length; i += 3)
        assert.equal(target[i], -sign * 0.5)
    }
  }
})
test('a ray from the front lengthens a wedge, top raises it, Shift and different rotations never copy the target', () => {
  for (const d of [0, 24]) {
    const source = [0, 0, 0, 4, 4, d]
    const bits = add(source)
    const point = [2.5, 1.5, d === 0 ? 1 : 3.5]
    const front = aim(bits, point, [1, 0, 0], d, 2)
    assert.deepEqual(dimensions(front.ramp), [6, 4, 4])
    const above = aim(bits, point, [0, 1, 0], d, 2)
    assert.deepEqual(dimensions(above.ramp), [4, 6, 4])
    const separate = aim(bits, point, [0, 1, 0], d, 4, true)
    assert.deepEqual(separate.ramp, [0, 4, 0, 4, 4, d])
    const differentType = aim(bits, point, [0, 1, 0], d === 0 ? 24 : 0)
    assert.deepEqual(differentType.ramp, [0, 4, 0, 4, 4, d === 0 ? 24 : 0])
    const other = aim(bits, point, [0, 1, 0], d + 1)
    assert.equal(other.ramp[5], d + 1)
    assert.equal(other.ramp[1], 4)
    const edges = traceTarget(separate.target)
    assert.equal(edges.length, 24)
    for (let i = 0; i < edges.length; i += 3) assert.equal(edges[i + 1], -0.5)
  }
})
test('only identical shape and rotation may enlarge an existing wedge', () => {
  for (const [d, o] of orientations.entries()) {
    const source = [0, 0, 0, 4, 4, d],
      bits = add(source)
    for (const other of [
      d,
      ...[0, 1, 2].map((axis) => rotateWedge(d, axis)),
      d < 24 ? d + 24 : d - 24,
    ]) {
      const result = planSlope(
        bits,
        [0, 0, 0],
        4,
        other,
        true,
        source,
        o.axis,
        o.sign,
      )
      if (other === d) {
        assert.equal(result[4], 8)
        assert.equal(result[5], d)
      } else if (result) {
        assert.equal(result[5], other)
        assert.equal(result[4], 4)
        assert.equal(result[o.axis], o.sign * 4)
        assert.deepEqual(
          result,
          planSlope(bits, [0, 0, 0], 4, other, false, source, o.axis, o.sign),
        )
      }
    }
  }
})
test('at the toe the next wedge previews a square then a triangle after R, on the same join', () => {
  const bits = add([0, 0, 0, 4, 4, 0])
  const point = [3.5, 0.5, 1]
  const wire = new BrushOutline(new T.BoxGeometry()),
    cursor = new T.Group()
  for (const d of [0, 1, 24, 0]) {
    const hit = aim(bits, point, [0, 1, 0], d)
    const target = hit.target
    assert.ok(wire.show(target, cursor))
    assert.equal(target.axis, 0)
    assert.equal(wire.geometry.attributes.instanceStart.count, d === 0 ? 4 : 3)
    const edges = traceTarget(target)
    for (let i = 0; i < edges.length; i += 3)
      assert.equal(cursor.position.x + edges[i] * cursor.scale.x, 4)
  }
  const carve = aim(bits, [1, 1, 4], [0, 0, 1], 0, 4, false, false, 1)
  const edges = traceTarget(carve.target)
  assert.equal(edges.length, 18)
  assert.ok(wire.show(carve.target, cursor))
  assert.ok(wire.animate(240))
  for (let i = 2; i < edges.length; i += 3)
    assert.equal(cursor.position.z + edges[i] * cursor.scale.z, 4)
  const incline = aim(bits, point, [0, 1, 0], 0, 4, false, false, 1)
  const slanted = traceTarget(incline.target)
  assert.equal(slanted.length, 24)
  for (let i = 0; i < slanted.length; i += 3)
    assert.ok(Math.abs(slanted[i] + slanted[i + 1]) < 1e-6)
})
test('rectangular wedge meshes stay minimal through mixed extensions', () => {
  for (const [d, o] of orientations.entries()) {
    for (const sizes of [
      [6, 4, 4],
      [4, 6, 7],
      [7, 9, 8],
      [12, 16, 24],
      [16, 5, 8],
    ]) {
      const [h, run, other] = sizes
      const r = [-3, 5, 7, 4, h, d, run, other]
      checkShape(
        geometry(add(r)),
        (h * run * other) / (o.corner ? 3 : 2),
        o.corner ? 6 : 8,
      )
    }
  }
})

test('held shape follows rotation, size and switching back to cubes', () => {
  const held = new HeldItem()
  held.resize(900, 700)
  const state = {
    fly: true,
    slope: true,
    tool: 0,
    direction: 3,
    size: 8,
    mode: 0,
    color: 0,
  }
  held.update(state, 0, 1 / 60, false)
  checkShape(held.block.geometry, 0.5, 8)
  held.update({ ...state, slope: false }, 0, 1 / 60, false)
  assert.equal(held.block.geometry.index.count, 36)
})
