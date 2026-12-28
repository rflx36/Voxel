import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Group, Mesh, Raycaster, Vector3 } from 'three'
import { surfaceHit } from '../src/placement.js'
import { geometry, bitAt } from '../src/mesh.js'
import { blank, save, load, brush } from '../src/project.js'
import { Studio } from '../src/studio.js'
import {
  groupGeometry,
  readSurface,
  surfaceGeometry,
  region,
  transformSurface,
  deleteFaces,
  faceNormal,
  selectedVertices,
  edges,
  edgeKey,
} from '../src/surface.js'

test('a slope tip touching the wall contour stays a cutout without per-bit triangulation', () => {
  let wall = new Map()
  for (let x = 0; x < 8; x += 2)
    for (let y = 0; y < (x === 6 ? 4 : 2); y += 2)
      wall = brush(wall, [x, y, 0], 2, 1, 'Place')
  for (const d of [8, 32]) {
    const r = [3, 1, 2, 1, 2, d]
    const model = brush(wall, r.slice(0, 3), 1, 1, 'Place', r)
    const { position: p, normal: n } = geometry(model).attributes
    let count = 0,
      area = 0
    for (let i = 0; i < p.count; i += 3)
      if (n.getZ(i) === 1 && p.getZ(i) === 2) {
        count++
        area +=
          ((p.getX(i + 1) - p.getX(i)) * (p.getY(i + 2) - p.getY(i)) -
            (p.getY(i + 1) - p.getY(i)) * (p.getX(i + 2) - p.getX(i))) /
          2
      }
    assert.equal(count, 8)
    assert.equal(area, 19)
  }
})
test('clay merges hidden color seams on a flat wall without losing the painted mesh', () => {
  let wall = new Map()
  for (let x = 0; x < 16; x += 2) wall = brush(wall, [x, 0, 0], 2, x, 'Place')
  assert.equal(geometry(wall, true).attributes.position.count, 36)
  assert.ok(geometry(wall).attributes.position.count > 36)
})
const cube = readSurface(geometry(blank().groups[0].bits))
const panel = region(cube, 0)
const allEdges = (mesh) =>
  new Set(mesh.faces.flatMap((f) => edges(f).map((pair) => edgeKey(...pair))))
const origin = [0, 0, 0]
test('flat surface selection connects triangles across UV seams and drops unused diagonals', () => {
  assert.equal(cube.points.length, 8)
  assert.equal(cube.faces.length, 12)
  assert.equal(panel.length, 2)
  assert.equal(allEdges(cube).size, 18)
  const open = deleteFaces(cube, panel)
  assert.equal(allEdges(open).size, 17)
  assert.equal(open.faces.length, 10)
  const empty = deleteFaces(
    cube,
    cube.faces.map((_, i) => i),
  )
  assert.deepEqual(empty, { points: [], faces: [] })
  assert.equal(surfaceGeometry(empty).attributes.position.count, 0)
})
test('extrude builds only perimeter walls and preserves cap selection and normals', () => {
  const n = faceNormal(cube, 0)
  const out = transformSurface(
    cube,
    'Face',
    panel,
    'Extrude',
    n.clone().multiplyScalar(3.5).toArray(),
    origin,
    origin,
    2,
  )
  assert.equal(out.faces.length, 20)
  assert.equal(out.points.length, 12)
  assert.ok(n.equals(faceNormal(out, 0)))
  const ids = selectedVertices(out, 'Face', panel)
  assert.equal(ids.length, 4)
  const axis = n.toArray().findIndex(Boolean)
  assert.ok(ids.every((i) => out.points[i][axis] === 20))
  const back = readSurface(surfaceGeometry(out))
  assert.equal(back.points.length, 12)
  assert.equal(back.faces.length, 20)
  assert.equal(cube.points.length, 8)
})
test('vertex, edge and face edits snap, rotate around a local anchor and reject collapsed faces', () => {
  const v = cube.points.findIndex((p) => p.every((x) => x === 0))
  const end = cube.points.findIndex(([x, y, z]) => x === 16 && !y && !z)
  const edge = [edgeKey(v, end)]
  const moved = transformSurface(
    cube,
    'Vertex',
    [v],
    'Move',
    [-3.5, 1, 0],
    origin,
    origin,
    4,
  )
  assert.deepEqual(moved.points[v], [-4, 0, 0])
  assert.equal(
    transformSurface(
      cube,
      'Vertex',
      [v],
      'Move',
      [16, 0, 0],
      origin,
      origin,
      1,
    ),
    cube,
  )
  assert.equal(
    transformSurface(
      cube,
      'Vertex',
      [v],
      'Rotate',
      [90, 0, 0],
      origin,
      origin,
      1,
    ),
    cube,
  )
  const turn = transformSurface(
    cube,
    'Edge',
    edge,
    'Rotate',
    [0, 0, 90],
    [8, 0, 0],
    [90, 0, 0],
    2,
  )
  assert.deepEqual(turn.points[v], [8, 0, -8])
  assert.deepEqual(turn.points[end], [8, 0, 8])
  const offset = transformSurface(
    cube,
    'Edge',
    edge,
    'Move',
    [0, 5.8, 0],
    origin,
    origin,
    2,
  )
  assert.ok([v, end].every((i) => offset.points[i][1] === 6))
  const face = transformSurface(
    cube,
    'Face',
    panel,
    'Rotate',
    [45, 0, 0],
    [16, 8, 8],
    origin,
    2,
  )
  assert.notEqual(cube, face)
  assert.ok(face.points.flat().every((n) => n % 2 === 0))
})
test('locked groups and manual faces survive save, reject invalid indices and protect edits', () => {
  const doc = blank()
  const surface = deleteFaces(cube, panel)
  Object.assign(doc.groups[0], { locked: true, surface })
  const restored = load(save(doc))
  assert.deepEqual(restored.groups[0].surface, surface)
  assert.throws(() =>
    load(
      save({
        ...doc,
        groups: [
          { ...doc.groups[0], surface: { points: [], faces: surface.faces } },
        ],
      }),
    ),
  )
  const s = Object.assign(Object.create(Studio.prototype), {
    active: 0,
    doc: restored,
    toast() {},
    change() {
      assert.fail('locked group changed')
    },
  })
  s.update({ position: [1, 2, 3] })
  s.update({ surface: undefined })
  s.remove()
  for (const tool of [0, 1, 2, 7])
    assert.equal(s.edit({ index: 0, base: origin, point: origin }, tool), false)
  s.current.locked = false
  assert.equal(s.edit({ index: 0, base: origin }, 1), false)
})

function builder(surface) {
  const doc = blank()
  doc.groups[0].surface = surface
  return Object.assign(Object.create(Studio.prototype), {
    doc,
    active: 0,
    tool: 0,
    fly: true,
    focused: true,
    size: 4,
    color: 0xabcdef,
    history: [],
    future: [],
    refresh() {},
    toast() {},
  })
}

function aim(s, from, dir, tool = 0) {
  const g = s.current,
    o = new Group(),
    m = new Mesh(groupGeometry(g))
  m.userData.index = 0
  o.add(m)
  o.updateMatrixWorld()
  const ray = new Raycaster(
    new Vector3(...from),
    new Vector3(...dir).normalize(),
  )
  const hit = surfaceHit(ray, [o], { visible: false }, s, tool)
  m.geometry.dispose()
  return hit
}

test('a saved edited group accepts new voxel brushes without restoring deleted faces', () => {
  const surface = deleteFaces(cube, panel)
  const s = builder(surface)
  const original = s.current.bits
  const down = (tool = 0) => aim(s, [6, 60, 6], [0, -1, 0], tool)
  try {
    const first = down()
    assert.deepEqual(first.base, [4, 16, 4])
    assert.ok(s.edit(first))
    assert.equal(s.groups.length, 1)
    assert.equal(s.current.surface, surface)
    assert.equal(s.current.bits, original)
    assert.deepEqual(down().base, [4, 20, 4])
    assert.equal(groupGeometry(s.current).attributes.position.count, 66)
    s.color = 0x345678
    assert.ok(s.edit(down(2), 2))
    assert.equal(down(3).color, s.color)
    s.slope = true
    s.direction = 24
    assert.ok(s.edit(down()))
    const saved = load(save(s.doc)).groups[0]
    assert.deepEqual(saved.surface, surface)
    assert.equal(bitAt(saved.build, 6, 19, 6), s.color)
    assert.equal(groupGeometry(saved).attributes.position.count, 66)
    assert.equal(saved.build.cuts.size, s.current.build.cuts.size)
    s.undo()
    // With the corner still selected, right-click leaves a carved remainder.
    assert.ok(s.edit(down(1), 1))
    assert.ok(s.current.build.cuts.size)
    assert.equal(s.current.surface, surface)
    s.undo()
    s.setTool(0)
    assert.ok(s.edit(down(1), 1))
    assert.equal(s.current.build, undefined)
    assert.equal(s.current.surface, surface)
    s.undo()
    assert.ok(s.current.build.size)
    const bad = JSON.parse(save(s.doc))
    bad.groups[0].build.bits = [0, -1, 0]
    assert.throws(() => load(JSON.stringify(bad)))
  } finally {
    clearTimeout(s.saveTimer)
  }
})
test('placing on a manually tilted triangle snaps to its nearest grid axis and keeps its vertices', () => {
  const tilted = {
    points: [
      [0, 0, 0],
      [0, 0, 16],
      [16, 4, 0],
    ],
    faces: [[0, 1, 2, 0x123456, 0, 0, 0, 1, 1, 0]],
  }
  const s = builder(tilted)
  try {
    const hit = aim(s, [6, 60, 5], [0, -1, 0])
    assert.deepEqual(hit.base, [4, 1, 4])
    assert.ok(s.edit(hit))
    assert.equal(s.current.surface, tilted)
    assert.equal(groupGeometry(s.current).attributes.position.count, 39)
    assert.deepEqual(aim(s, [6, 60, 5], [0, -1, 0]).base, [4, 5, 4])
  } finally {
    clearTimeout(s.saveTimer)
  }
})
