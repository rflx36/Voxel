import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Raycaster, Group, Mesh, Vector3, PlaneGeometry } from 'three'
import { execute, describe } from '../src/commands.js'
import { pickShape, sampleCell } from '../src/pick-shape.js'
import { brush, group, save, load } from '../src/project.js'
import { geometry, bitAt, cutAt } from '../src/mesh.js'
import { profiles, profilePoints } from '../src/cylinder.js'
import { sectionPreview } from '../src/cross-section.js'
import { exportModel } from '../src/export.js'
import { surfaceHit } from '../src/placement.js'
import { traceTarget } from '../src/outline.js'
import './glb-browser.js'

const start = () => ({
  doc: { name: 'Study', groups: [group('Round')] },
  active: 0,
})
const place = { op: 'place', at: [0, 0, 0], shape: 'cylinder' }
const build = (attrs, ...rest) =>
  execute(start(), [{ ...place, ...attrs }, ...rest]).doc.groups[0]
function measure(g) {
  const geo = geometry(g.bits, true)
  const p = geo.attributes.position
  const at = (i) => new Vector3().fromBufferAttribute(p, i)
  let volume = 0
  for (let i = 0; i < p.count; i += 3)
    volume += at(i).dot(at(i + 1).cross(at(i + 2))) / 6
  geo.dispose()
  return { tris: p.count / 3, volume }
}
test('all profiles scale on each axis and matching sections merge at the minimum prism triangle count', () => {
  for (const [id, profile] of profiles.entries())
    for (const diameter of id === 3 ? [6, 7, 12] : [2, 3, 4, 5, 6]) {
      const points = profilePoints(diameter, id)
      const area = points.reduce((sum, [x, y], i) => {
        const [u, v] = points[(i + 1) % points.length]
        return sum + (x * v - y * u) / 2
      }, 0)
      const preview = sectionPreview(diameter, id, [])
      assert.equal(preview.count, 4 * points.length - 4)
      assert.equal(preview.triangles.length, points.length - 2)
      for (const [i, axis] of ['x', 'y', 'z'].entries())
        for (const size of [1, 2]) {
          const count = [1, 1, 1]
          count[i] = 3
          const g = build({
            op: 'fill',
            count,
            at: [-3, -5, -7],
            axis,
            diameter,
            profile,
            size,
          })
          const { tris, volume } = measure(g)
          assert.equal(
            tris,
            preview.count,
            [axis, diameter, profile, size].join(),
          )
          assert.ok(Math.abs(volume - area * 3 * size ** 3) < 0.0001)
        }
    }
})
function pasteBit(bits, copy, at, color) {
  return brush(bits, at, 1, color, 'Place', null, {
    sample: sampleCell(copy.bits, [0, 0, 0], at),
    keepOccupied: true,
  })
}

test('a copied diamond segment joins a coplanar wedge as a single prism on every axis', () => {
  for (const [axis, direction] of [1, 9, 0].entries()) {
    const source = build({
      axis: 'xyz'[axis],
      diameter: 14,
      profile: 'diamond',
    })
    const cell = [13, 7]
    cell.splice(axis, 0, 0)
    const copy = pickShape(source.bits, cell, 1)
    const at = [0, 0, 0]
    at[axis] = 1
    const wedge = brush(new Map(), [0, 0, 0], 1, 0, 'Place', [
      0,
      0,
      0,
      1,
      1,
      direction,
    ])
    const bits = pasteBit(wedge, copy, at, 0xffff00)
    const result = measure({ bits })
    assert.equal(result.tris, 8)
    assert.ok(Math.abs(result.volume - 1) < 1e-6)
  }
})

test('pasted cylinder and bore fragments merge into the wall and each other across paint seams', async () => {
  for (const hollow of [false, true]) {
    const source = build({
      diameter: 3,
      profile: 'octagon',
      ...(hollow ? { thickness: 1 } : {}),
    })
    const copy = pickShape(source.bits, [1, 0, hollow ? 1 : 0], 1)
    const expected = hollow ? 56 : 32
    const volume = measure(copy).volume
    for (const width of [8, 16]) {
      const wall = build({ shape: 'cube', size: width })
      for (let i = 0; i < 3; i++) {
        wall.bits = pasteBit(wall.bits, copy, [4, width + i, 4], 0x223344 + i)
        const result = measure(wall)
        assert.equal(result.tris, expected)
        assert.ok(
          Math.abs(result.volume - width ** 3 - (i + 1) * volume) < 1e-5,
        )
      }
      const restored = load(save({ name: 'Wall', groups: [wall] })).groups[0]
      assert.deepEqual(measure(restored), measure(wall))
      const bytes = Buffer.from(await exportModel([restored]))
      const glb = JSON.parse(
        bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)),
      )
      const prim = glb.meshes[0].primitives[0]
      assert.equal(
        glb.accessors[prim.indices ?? prim.attributes.POSITION].count,
        expected * 3,
      )
    }
  }
})

test('a diagonal row of copied bevels keeps the exposed wall merged around all five cutouts', () => {
  const source = build({ diameter: 12, profile: 'high' })
  const copy = pickShape(source.bits, [3, 0, 0], 1)
  for (const width of [8, 16]) {
    const wall = build({ shape: 'cube', size: width })
    for (let i = 1; i <= 5; i++)
      wall.bits = pasteBit(wall.bits, copy, [i, width, i], 0xabcdef)
    const result = measure(wall)
    assert.equal(result.tris, 92)
    assert.ok(Math.abs(result.volume - width ** 3 - 2) < 1e-5)
  }
})

test('a hollow stamp and a later cut produce the same open pipe and persist through paint and save', () => {
  const stamp = { diameter: 3, length: 3, size: 2, profile: 'octagon' }
  const g = build({ ...stamp, omit: [[1, 1]] })
  const cut = { op: 'delete', at: [2, 0, 2], extent: [2, 6, 2] }
  const carved = build(stamp, cut)
  assert.deepEqual(measure(carved), measure(g))
  assert.equal(measure(carved).tris, 48)
  const painted = build(stamp, cut, {
    op: 'paint',
    at: [0, 1, 0],
    extent: [2, 1, 2],
    color: '#582673',
  })
  const saved = load(save({ name: 'Paint', groups: [painted] }, 0)).groups[0]
  assert.equal(bitAt(saved.bits, 1, 1, 0), 0x582673)
  assert.ok(cutAt(saved.bits, 1, 1, 0))
  assert.equal(bitAt(saved.bits, 3, 1, 3), undefined)
  assert.deepEqual(measure(saved), measure(g))
  const clipped = build(
    { diameter: 3, shape: 'circle' },
    { op: 'delete', at: [2, 0, 2], extent: [1, 1, 1] },
  )
  assert.equal(measure(clipped).tris, sectionPreview(3, 2, [[2, 2]]).count)
  assert.ok(measure(clipped).volume < measure(build({ diameter: 3 })).volume)
})
test('axis and asymmetric cut mask rotate together and omitted cells stay untouched', () => {
  const disk = { shape: 'circle', diameter: 3, omit: [[0, 0]] }
  const g = build({ ...disk, rotation: [0, 90, 0] })
  assert.equal(bitAt(g.bits, 2, 0, 0), undefined)
  assert.ok(bitAt(g.bits, 0, 0, 0) != null)
  const turned = build({ ...disk, rotation: [90, 0, 0] })
  assert.equal(bitAt(turned.bits, 0, 2, 0), undefined)
  assert.equal(cutAt(turned.bits, 0, 0, 0)[5], 2)
  const center = build(
    { shape: 'cube', size: 1, at: [1, 0, 1], color: '#156485' },
    { ...place, diameter: 3, omit: [[1, 1]], replace: true },
  )
  assert.equal(bitAt(center.bits, 1, 0, 1), 0x156485)
  assert.equal(measure(center).tris, 28)
})
test('surface placement aligns to a matching cap, outlines its rim and allows carving a curved wall', () => {
  const current = build({ diameter: 3 })
  const root = new Group()
  const mesh = new Mesh(geometry(current.bits, true))
  mesh.userData.index = 0
  root.add(mesh)
  root.updateMatrixWorld()
  const state = {
    current,
    active: 0,
    groups: [current],
    cylinder: true,
    round: { diameter: 3, length: 1, axis: 1, profile: 2, omit: [] },
    fly: false,
    size: 1,
  }
  const aim = (eye, dir, tool) =>
    surfaceHit(
      new Raycaster(new Vector3(...eye), new Vector3(...dir)),
      [root],
      { visible: false },
      state,
      tool,
    )
  const cap = aim([0.4, 10, 1.5], [0, -1, 0], 0)
  assert.deepEqual(cap.base, [0, 1, 0])
  assert.equal(traceTarget(cap.target).length, 48)
  const side = aim([5, 0.5, 0.9], [-1, 0, 0], 1)
  assert.deepEqual(side.base, [2, 0, 0])
  assert.ok(traceTarget(side.target).length >= 18)
  assert.equal(aim([10, 10, 10], [0, -1, 0], 0), undefined)
})
test('a sideways cylinder rests on the remaining row and shows the length of its cut outline', () => {
  const current = group('Horizontal')
  const root = new Group()
  root.add(new Mesh())
  const floor = new Mesh(new PlaneGeometry(100, 100))
  floor.rotation.x = -Math.PI / 2
  floor.updateMatrixWorld()
  const state = {
    current,
    active: 0,
    groups: [current],
    cylinder: true,
    round: {
      diameter: 3,
      length: 4,
      axis: 0,
      profile: 2,
      omit: [
        [0, 0],
        [0, 1],
        [0, 2],
      ],
    },
    fly: false,
    size: 2,
  }
  const hit = surfaceHit(
    new Raycaster(new Vector3(5, 10, 5), new Vector3(0, -1, 0)),
    [root],
    floor,
    state,
    0,
  )
  assert.equal(hit.base[1], -2)
  const xs = traceTarget(hit.target).filter((_, i) => i % 3 === 0)
  assert.equal(Math.max(...xs) - Math.min(...xs), 4 / 3)
})
test('high detail uses the magnifier slopes from six physical bits and keeps explicit low profiles', () => {
  assert.deepEqual(profilePoints(24, 3).slice(0, 4), [
    [24, 14],
    [22, 19],
    [19, 22],
    [14, 24],
  ])
  for (const [diameter, size, sides] of [
    [2, 2, 8],
    [5, 1, 8],
    [3, 2, 16],
    [6, 1, 16],
    [2, 4, 16],
    [24, 1, 16],
  ]) {
    const g = build({ diameter, size, shape: 'circle' })
    const back = load(save({ name: 'Rim', groups: [g] }, 0)).groups[0]
    assert.equal(measure(back).tris, 4 * sides - 4)
    assert.equal(
      measure(build({ diameter, size, profile: 'octagon' })).tris,
      28,
    )
  }
  const cut = build({
    diameter: 6,
    omit: [
      [5, 2],
      [5, 3],
    ],
  })
  assert.equal(
    measure(cut).tris,
    sectionPreview(6, 3, [
      [5, 2],
      [5, 3],
    ]).count,
  )
})
test('invalid diameters, lengths, masks, and locked groups are rejected', () => {
  for (const attr of [
    { diameter: 1 },
    { diameter: 25 },
    { length: 1025 },
    { length: 100, size: 16 },
    { shape: 'circle', length: 2 },
    { omit: [[2, 0]] },
    {
      omit: [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
      ],
    },
    { shape: 'cube', diameter: 3 },
  ])
    assert.throws(() => build(attr))
  const scene = start()
  scene.doc.groups[0].locked = true
  assert.throws(() => execute(scene, [place]), /locked/)
})
test('a pipe stacks without interior caps on every axis, and the wall stays in physical bits', () => {
  for (const [id, profile] of profiles.entries()) {
    const points = profilePoints(8, id)
    const outer = points.reduce((sum, [x, y], i) => {
      const [a, b] = points[(i + 1) % points.length]
      return sum + (x * b - y * a) / 2
    }, 0)
    for (const [axisIndex, axis] of ['x', 'y', 'z'].entries())
      for (const thickness of [1, 2, 3]) {
        const count = [1, 1, 1]
        count[axisIndex] = 2
        const g = build({
          op: 'fill',
          at: [-4, -4, -4],
          axis,
          diameter: 4,
          size: 2,
          profile,
          hollow: true,
          thickness,
          count,
        })
        const roundTrip = load(save({ name: 'Pipe', groups: [g] }, 0)).groups[0]
        const { tris, volume } = measure(roundTrip)
        const ratio = (8 - 2 * thickness) / 8
        assert.ok(Math.abs(volume - 4 * outer * (1 - ratio ** 2)) < 1e-4)
        assert.equal(tris, points.length * 8)
        const preview = sectionPreview(4, id, [], 2, thickness)
        assert.equal(preview.count, tris)
        assert.equal(preview.triangles.length, points.length * 2)
        // A two-bit bore can pass through partially occupied cells.
        const eye = new Vector3().setComponent(axisIndex, 2)
        const dir = new Vector3().setComponent(axisIndex, -1)
        const mesh = new Mesh(geometry(roundTrip.bits, true))
        assert.equal(new Raycaster(eye, dir).intersectObject(mesh).length, 0)
        mesh.geometry.dispose()
      }
  }
})
test('hollow rings support one-bit openings, rotation, cut cells and a preserved core', () => {
  const circle = { shape: 'circle', diameter: 3, hollow: true }
  assert.equal(measure(build(circle)).tris, 64)
  const mask = [[0, 1]]
  const g = build({
    ...circle,
    size: 4,
    thickness: 1,
    omit: mask,
    rotation: [90, 0, 0],
  })
  assert.equal(measure(g).tris, sectionPreview(3, 3, mask, 4, 1).count)
  assert.equal(bitAt(g.bits, 0, 6, 2), undefined)
  const center = build(
    { at: [3, 0, 3], shape: 'cube', size: 1, color: '#ae4455' },
    { ...place, diameter: 8, thickness: 1, replace: true },
  )
  assert.equal(bitAt(center.bits, 3, 0, 3), 0xae4455)
  assert.deepEqual(
    measure(build({ diameter: 4, hollow: true })),
    measure(build({ diameter: 4, thickness: 1 })),
  )
  for (const opts of [
    { diameter: 2, hollow: true },
    { diameter: 4, thickness: 2 },
    { thickness: 0 },
    { thickness: 1.5 },
    { hollow: false, thickness: 1 },
    { shape: 'cube', hollow: true },
  ]) {
    assert.throws(() => build(opts))
  }
})
test('pipe cap alignment and outline follow the rim even when the pointer is off center', () => {
  const current = build({ diameter: 3, size: 4, hollow: true, thickness: 2 })
  const root = new Group()
  const mesh = new Mesh(geometry(current.bits, true))
  mesh.userData.index = 0
  root.add(mesh)
  root.updateMatrixWorld()
  const state = {
    current,
    groups: [current],
    active: 0,
    cylinder: true,
    fly: false,
    size: 4,
    round: {
      diameter: 3,
      axis: 1,
      length: 1,
      profile: 3,
      omit: [],
      thickness: 2,
      hollow: true,
    },
  }
  const hit = surfaceHit(
    new Raycaster(new Vector3(1.5, 10, 6), new Vector3(0, -1, 0)),
    [root],
    { visible: false },
    state,
    0,
  )
  assert.deepEqual(hit.base, [0, 4, 0])
  assert.equal(traceTarget(hit.target).length, 2 * 16 * 6)
  mesh.geometry.dispose()
})
test('the pipe example exports as one optimized hollow cylinder', async () => {
  const input = JSON.parse(
    readFileSync(new URL('../examples/pipe.json', import.meta.url)),
  )
  const scene = execute(start(), input)
  const g = scene.doc.groups[scene.active]
  assert.equal(
    describe(scene, { points: [[1, 0, 0]] }).samples[0].shape,
    'cylinder',
  )
  assert.equal(measure(g).tris, 64)
  const bytes = Buffer.from(await exportModel([g]))
  const glb = JSON.parse(
    bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)),
  )
  const prim = glb.meshes[0].primitives[0]
  assert.equal(
    glb.accessors[prim.indices ?? prim.attributes.POSITION].count,
    192,
  )
})
