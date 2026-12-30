import test from 'node:test'
import assert from 'node:assert/strict'
import { voxelize } from '../src/voxelize.js'
import { blank, brush, group, load, save } from '../src/project.js'
import { bitAt, bitCount, geometry } from '../src/mesh.js'
import { cylinderSpec } from '../src/cylinder.js'
import { readSurface } from '../src/surface.js'
import { worldPose } from '../src/hierarchy.js'

function asMesh(bits) {
  const geo = geometry(bits, true)
  const surface = readSurface(geo)
  geo.dispose()
  return { ...group('Model'), surface }
}
function convert(g) {
  return load(save(voxelize({ name: 'Test', groups: [g] }))).groups[0].bits
}
const block = brush(new Map(), [-3, -3, -3], 6, 0x324567, 'Place')

test('solid interiors, cavities, negative coordinates and painted face pixels survive voxelization', () => {
  const box = brush(block, [-1, -1, -1], 2, 0, 'Carve')
  const mesh = asMesh(brush(box, [-3, 0, 0], 1, 0xabc123, 'Paint'))
  assert.ok(mesh.surface.tiles)
  const bits = convert(mesh)
  assert.equal(bitCount(bits), 208)
  assert.equal(bitAt(bits, 0, 0, 0), undefined)
  assert.equal(bitAt(bits, -3, 0, 0), 0xabc123)
  assert.equal(bitAt(bits, -3, 1, 0), 0x324567)
  assert.equal(bitAt(bits, 1, 1, 1), 0x324567)
})
test('voxelization uses the edited surface and keeps live voxel additions, locks and unselected groups', () => {
  const g = asMesh(block)
  g.bits = blank().groups[0].bits
  g.build = brush(new Map(), [2, 2, 2], 2, 0x225599, 'Place')
  const locked = { ...g, locked: true }
  const doc = { name: 'test', groups: [g, locked, asMesh(block)] }
  const selected = voxelize(doc, 0)
  assert.equal(selected.groups[2], doc.groups[2])
  const { groups } = voxelize(doc)
  assert.equal(groups[1], locked)
  assert.ok(!groups[0].surface && !groups[0].build && !groups[2].surface)
  assert.ok(g.surface)
  assert.equal(bitCount(groups[0].bits), 223)
  assert.equal(bitAt(groups[0].bits, 2, 2, 2), 0x225599)
  assert.equal(bitAt(groups[0].bits, 3, 3, 3), 0x225599)
  assert.equal(bitAt(groups[0].bits, 5, 5, 5), undefined)
})
test('half-bit grid alignment retains world pivots, hierarchy and size', () => {
  const g = asMesh(block)
  g.surface.points = g.surface.points.map(([x, y, z]) => [x - 0.5, y, z])
  g.rotation = [0, 45, 0]
  const child = { ...group('Handle'), parent: 0, position: [3, 6, 9] }
  const doc = { name: 'test', groups: [g, child] }
  const result = voxelize(doc)
  assert.deepEqual(worldPose(result.groups, 1), worldPose(doc.groups, 1))
  assert.equal(result.groups[0].pivot[0], 0.5)
  assert.equal(bitCount(result.groups[0].bits), 216)
})
test('voxelize a flat open mesh from either side and reject oversized volumes atomically', () => {
  const g = asMesh(block)
  g.surface.faces = g.surface.faces.slice(0, 2)
  const axis = [0, 1, 2].find((i) =>
    g.surface.faces[0]
      .slice(0, 3)
      .every(
        (id) =>
          g.surface.points[id][i] ===
          g.surface.points[g.surface.faces[0][0]][i],
      ),
  )
  for (const p of g.surface.points) p[axis] = 0
  assert.equal(bitCount(convert(g)), 36)
  for (const f of g.surface.faces) [f[1], f[2]] = [f[2], f[1]]
  assert.equal(bitCount(convert(g)), 36)
  const huge = asMesh(block)
  huge.surface.points = huge.surface.points.map((p) => p.map((n) => n * 100))
  const doc = { groups: [g, huge] }
  assert.throws(() => voxelize(doc), /too large/)
  assert.ok(g.surface)
  assert.equal(g.bits.size, 0)
  assert.throws(() => voxelize(doc, 0, 2000000), /limit/)
})
test('restores grid inclines as editable partial bits', () => {
  const bits = brush(
    new Map(),
    [0, 0, 0],
    4,
    0xff0055,
    'Place',
    [0, 0, 0, 4, 4, 0],
  )
  const result = convert(asMesh(bits))
  assert.equal(result.cuts.size, bits.cuts.size)
  assert.equal(bitCount(result), bitCount(bits))
  assert.equal(geometry(result).attributes.position.count, 24)
})
test('round walls and open pipe bores retain partial cells on all axes', () => {
  for (const axis of [0, 1, 2])
    for (const [width, profile, thickness] of [
      [2, 2, 0],
      [8, 3, 0],
      [18, 3, 3],
    ]) {
      const cylinder = cylinderSpec(1, width, axis, profile, 4, [], thickness)
      const bits = brush(new Map(), [0, 0, 0], 1, 0x456789, 'Place', null, {
        extent: cylinder.dims,
        cylinder,
      })
      const result = convert(asMesh(bits))
      assert.equal(bitCount(result), bitCount(bits))
      assert.deepEqual(new Set(result.cuts.keys()), new Set(bits.cuts.keys()))
      const center = cylinder.dims.map((n) => n / 2)
      assert.equal(bitAt(result, ...center), thickness ? undefined : 0x456789)
    }
})
