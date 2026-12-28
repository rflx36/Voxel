import test from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { blank, brush, group, save, load } from '../src/project.js'
import { geometry, bitAt } from '../src/mesh.js'
import {
  groupGeometry,
  readSurface,
  region,
  transformSurface,
  deleteFaces,
  validSurface,
} from '../src/surface.js'
import { paintMap, paintedMaterial, pickedPaint } from '../src/paint.js'

const red = 0xff0011,
  blue = 0x0088ff
const painted = () => {
  const g = blank().groups[0]
  g.bits = brush(g.bits, [0, 15, 0], 1, red, 'Paint')
  g.bits = brush(g.bits, [15, 15, 15], 1, blue, 'Paint')
  return g
}
const at = (mesh, x, z) => {
  const ray = new Raycaster(new Vector3(x, 60, z), new Vector3(0, -1, 0))
  const hit = ray.intersectObject(new Mesh(mesh))[0]
  const { data, width, height } = paintMap(mesh).image
  const idx =
    (Math.floor(hit.uv1.x * width) + width * Math.floor(hit.uv1.y * height)) * 4
  const c = (data[idx] << 16) + (data[idx + 1] << 8) + data[idx + 2]
  assert.equal(pickedPaint(hit), c)
  return { c, id: hit.faceIndex }
}

test('tiny paint strokes preserve 12 triangles and both UV sets after editing, saving and reloading', () => {
  const g = painted(),
    m = groupGeometry(g)
  const before = readSurface(m)
  assert.equal(before.faces.length, 12)
  assert.equal(before.points.length, 8)
  assert.equal(at(m, 0.5, 0.5).c, red)
  assert.equal(at(m, 15.5, 15.5).c, blue)
  assert.equal(at(m, 4, 4).c, 0xe1dbd6)
  assert.deepEqual(
    m.attributes.uv.array,
    geometry(g.bits, true).attributes.uv.array,
  )
  const top = region(before, at(m, 0.5, 0.5).id)
  for (const op of ['Move', 'Extrude']) {
    const surface = transformSurface(
      before,
      'Face',
      top,
      op,
      [0, 4, 0],
      [0, 0, 0],
      [0, 0, 0],
      1,
    )
    assert.equal(surface.faces.length, op === 'Move' ? 12 : 20)
    const scene = load(save({ name: 'Scene', groups: [{ ...g, surface }] }))
    const edited = groupGeometry(scene.groups[0])
    assert.equal(at(edited, 0.5, 0.5).c, red)
    assert.equal(at(edited, 15.5, 15.5).c, blue)
    const cut = deleteFaces(surface, top)
    assert.equal(cut.faces.length, surface.faces.length - 2)
    assert.ok(validSurface(cut))
    assert.deepEqual(readSurface(groupGeometry({ ...g, surface: cut })), cut)
  }
  const bad = structuredClone(before)
  bad.tiles[0].pixels.pop()
  assert.equal(validSurface(bad), false)
})

test('a new build layer shares the atlas with edited faces without changing selection order', () => {
  const g = painted()
  g.surface = readSurface(groupGeometry(g))
  g.build = brush(new Map(), [32, 0, 0], 4, red, 'Place')
  g.build = brush(g.build, [32, 3, 0], 1, blue, 'Paint')
  const m = groupGeometry(g)
  assert.equal(m.attributes.position.count, 72)
  assert.equal(at(m, 0.5, 0.5).c, red)
  assert.equal(at(m, 32.5, 0.5).c, blue)
  assert.equal(at(m, 33.5, 0.5).c, red)
  const combined = readSurface(m)
  assert.ok(validSurface(combined))
  assert.deepEqual(combined.faces.slice(0, 12), g.surface.faces)
  assert.equal(
    at(groupGeometry({ ...g, build: undefined, surface: combined }), 32.5, 0.5)
      .c,
    blue,
  )
})

test('non-square slopes keep bit colors across fractional layer boundaries', () => {
  for (const orientation of [0, 1, 2, 3, 24, 25, 26, 27]) {
    const slope = [-4, 0, -4, 1, 3, orientation, 8, 8]
    let bits = brush(new Map(), slope.slice(0, 3), 1, red, 'Place', slope)
    bits = brush(bits, [-4, 1, -4], 1, blue, 'Paint', null, {
      extent: [8, 1, 8],
    })
    const m = groupGeometry(group('slope', bits))
    assert.equal(
      m.attributes.position.count,
      geometry(bits, true).attributes.position.count,
    )
    for (let x = -3.875; x < 4; x += 0.25) {
      const z = 0.16
      const ray = new Raycaster(new Vector3(x, 60, z), new Vector3(0, -1, 0))
      const hit = ray.intersectObject(new Mesh(m))[0]
      assert.equal(
        at(m, x, z).c,
        bitAt(bits, Math.floor(x), Math.floor(hit.point.y), 0),
      )
    }
  }
})
test('paint maps reuse materials and release GPU resources with the geometry', () => {
  const m = groupGeometry(painted())
  const base = new MeshBasicMaterial({ vertexColors: true })
  const mat = paintedMaterial(m, base)
  assert.equal(mat.map.channel, 1)
  assert.equal(mat.vertexColors, false)
  assert.equal(paintedMaterial(m, base), mat)
  assert.equal(base.map, null)
  let n = 0
  mat.addEventListener('dispose', () => n++)
  mat.map.addEventListener('dispose', () => n++)
  m.dispose()
  assert.equal(n, 2)
})

test('a painted wall too wide for the atlas preserves color in the fallback mesh', () => {
  const bits = brush(new Map(), [-2500, 0, 0], 1, blue, 'Place', null, {
    extent: [5000, 1, 1],
  })
  const g = group('Wide wall', brush(bits, [2, 0, 0], 1, red, 'Paint'))
  const m = groupGeometry(g)
  assert.equal(paintMap(m), null)
  assert.deepEqual(
    m.attributes.color.array,
    geometry(g.bits).attributes.color.array,
  )
})
