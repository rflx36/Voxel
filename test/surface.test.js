import { test } from 'node:test'
import assert from 'node:assert/strict'
import { geometry } from '../src/mesh.js'
import { blank, save, load, brush } from '../src/project.js'
import { Studio } from '../src/studio.js'
import {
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
