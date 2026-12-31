import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  blank,
  anchor,
  save,
  load,
  quat,
  brush,
  group,
} from '../src/project.js'
import { geometry } from '../src/mesh.js'
import {
  readSurface,
  deleteFaces,
  surfaceGeometry,
  region,
} from '../src/surface.js'
import { shrine } from '../src/shrine.js'
import { exportModel } from '../src/export.js'

import './glb-browser.js'
import { inflateSync } from 'node:zlib'
function parse(buffer) {
  const bytes = Buffer.from(buffer)
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(4), 2)
  assert.equal(bytes.readUInt32LE(8), bytes.length)
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
}
test('GLB uses a quarter meter per stud and half a meter per block in both modes', async () => {
  for (const [bits, meters] of [
    [8, 0.25],
    [16, 0.5],
  ]) {
    const g = group(
      'Scale',
      brush(new Map(), [0, 0, 0], bits, 0xffffff, 'Place'),
    )
    g.position = [8, 16, 32]
    for (const checked of [false, true]) {
      const data = parse(await exportModel([g], undefined, checked))
      assert.deepEqual(data.nodes[0].translation, [0.25, 0.5, 1])
      const position = data.meshes[0].primitives[0].attributes.POSITION
      assert.deepEqual(data.accessors[position].max, [meters, meters, meters])
    }
  }
})
test('GLB stores anchor at the mesh origin, rotation and clean UVs by default', async () => {
  const g = anchor(blank().groups[0], [1, 3, 2])
  g.rotation = [30, 45, 16]
  const mesh = geometry(g.bits)
  const data = parse(
    await exportModel([g, { ...g, visible: false }], () => mesh),
  )
  assert.equal(data.meshes.length, 1)
  assert.equal(data.nodes[0].name, g.name)
  assert.deepEqual(data.nodes[0].translation, [1 / 32, 3 / 32, 2 / 32])
  assert.deepEqual(data.nodes[0].rotation, quat(g).toArray())
  const { POSITION, COLOR_0, TEXCOORD_0 } = data.meshes[0].primitives[0].attributes
  assert.equal(COLOR_0, undefined)
  assert.equal(data.accessors[TEXCOORD_0].count, 36)
  assert.equal(data.images.length, 1)
  assert.deepEqual(data.accessors[POSITION].min, [-1 / 32, -3 / 32, -2 / 32])
  assert.deepEqual(mesh.boundingBox.min.toArray(), [0, 0, 0])
})
test('GLB preserves cut openings and exports painted colors from a merged clay preview', async () => {
  const g = blank().groups[0]
  const source = readSurface(geometry(g.bits))
  g.surface = deleteFaces(source, region(source, 0))
  const open = surfaceGeometry(g.surface)
  const data = parse(await exportModel([g], () => open))
  const attrs = data.meshes[0].primitives[0].attributes
  assert.equal(data.accessors[attrs.POSITION].count, 30)
  g.surface = deleteFaces(
    source,
    source.faces.map((_, i) => i),
  )
  assert.equal(await exportModel([g], () => surfaceGeometry(g.surface)), null)
  delete g.surface
  g.bits = brush(g.bits, [0, 0, 0], 1, 0x00ff00, 'Paint')
  const merged = geometry(g.bits, true)
  for (const input of [merged, geometry(g.bits)]) {
    const bytes = Buffer.from(await exportModel([g], () => input))
    const painted = parse(bytes)
    const prim = painted.meshes[0].primitives[0]
    const { COLOR_0, POSITION, TEXCOORD_0, TEXCOORD_1 } = prim.attributes
    assert.equal(painted.accessors[POSITION].count, 36)
    assert.equal(painted.accessors[TEXCOORD_0].count, 36)
    assert.equal(COLOR_0, undefined)
    assert.equal(TEXCOORD_1, undefined)
    const tex =
      painted.materials[prim.material].pbrMetallicRoughness.baseColorTexture
    const img = painted.images[painted.textures[tex.index].source]
    assert.equal(img.mimeType, 'image/png')
    const view = painted.bufferViews[img.bufferView]
    const png = bytes.subarray(28 + bytes.readUInt32LE(12) + view.byteOffset)
    const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
    assert.ok(pixels.includes(Buffer.from('00ff00ff', 'hex')))
    assert.ok(pixels.includes(Buffer.from('e1dbd6ff', 'hex')))
  }
})
test('all eight saved groups export at the optimized triangle count', async () => {
  const scene = shrine()
  const data = save(scene)
  const { groups } = load(data)
  const geos = groups.map((g) => geometry(g.bits))
  assert.equal(save(load(data)), data)
  const glb = parse(await exportModel(groups, (i) => geos[i]))
  assert.equal(glb.meshes.length, 8)
  const count = (gs) =>
    gs.reduce((n, g) => n + g.attributes.position.count / 3, 0)
  const triangles = glb.meshes.reduce(
    (n, m) => n + glb.accessors[m.primitives[0].attributes.POSITION].count / 3,
    0,
  )
  assert.ok(triangles < count(geos))
  assert.equal(
    triangles,
    count(scene.groups.map((g) => geometry(g.bits, true))),
  )
})
test('stacked slope GLB contains exactly eight triangles and no wire overlay', async () => {
  const r = [0, 0, 0, 16, 32, 0]
  const bits = brush(new Map(), [0, 0, 0], 16, 0x123456, 'Place', r)
  const data = parse(
    await exportModel([group('Ramp', bits)], () => geometry(bits)),
  )
  const attrs = data.meshes[0].primitives[0].attributes
  assert.equal(data.meshes[0].primitives.length, 1)
  assert.equal(data.accessors[attrs.POSITION].count, 24)
  assert.deepEqual(data.accessors[attrs.POSITION].max, [0.5, 1, 0.5])
})
test('reject invalid files and unsupported grid coordinates', () => {
  const json = JSON.parse(save(blank()))
  json.groups[0].bits = [32000, 5, 0]
  assert.throws(() => load(JSON.stringify(json)))
  assert.throws(() => load('{}'))
})
