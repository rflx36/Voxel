import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { group, brush, load, save, vec, quat } from '../src/project.js'
import { worldPose } from '../src/hierarchy.js'
import { bitAt, bitCount } from '../src/mesh.js'
import { cylinderSpec } from '../src/cylinder.js'
import { orientations } from '../src/ramp.js'
import { mirrorGroups } from '../src/preset-mirror.js'
import { placePreset, poseFor, turn } from '../src/presets.js'
import { Studio } from '../src/studio.js'

const reload = (groups) => load(save({ name: 'Test', groups })).groups
const dot = (p, c) => brush(new Map(), p, 1, c, 'Place')
const near = (v, w) => assert.ok(v.distanceTo(w) < 1e-7)
const reflect = (v, i) => v.setComponent(i, -v.getComponent(i))

test('Mirror cycles from original data and preview agrees with placement and overlap', () => {
  const original = [group('Post', dot([2, -3, 4], 0x345678))]
  const s = Object.assign(Object.create(Studio.prototype), {
    preset: { groups: original },
    refresh() {},
  })
  const target = [group('Wall', dot([-3, -3, 4], 0x112233))]
  const hit = { index: 0, world: new Vector3() }
  for (let axis = 0; axis < 3; axis++) {
    s.cycleMirror()
    assert.equal(s.preset.mirror, axis)
    const p = [2, -3, 4]
    p[axis] = -p[axis] - 1
    const pose = poseFor(target, s.preset, hit, new Quaternion(), false)
    for (const commit of [false, true]) {
      if (!axis) assert.throws(() => placePreset(target, s.preset, pose, 0, commit), /Overlap/)
      else placePreset(target, s.preset, pose, 0, commit)
    }
    const [result] = reload(placePreset(target, s.preset, pose, 2))
    assert.equal(bitAt(result.bits, ...p), 0x345678)
  }
  s.cycleMirror()
  assert.equal(s.preset.groups, original)
  assert.equal(bitAt(original[0].bits, 2, -3, 4), 0x345678)
})

test('An angled nested branch reflects about the root hinge before hammer rotation', () => {
  const groups = [
    { ...group('Root', dot([2, 0, 1], 1), [1.5, 0, 2]), position: [0, 0, 0], rotation: [0, 34, 0] },
    { ...group('Hinge'), parent: 0, position: [1, 3, 4], rotation: [5, 30, 20] },
    { ...group('End'), parent: 1, position: [-2, 1, 0], rotation: [7, 9, 3] },
  ]
  const hit = { index: 0, onGround: true, world: new Vector3(5, 8, -3) }
  const target = [group('New')]
  const point = new Vector3(2, 1, -4)
  const end = worldPose(groups, 2)
  const local = point.clone().applyQuaternion(quat(end)).add(vec(end.position))
    .applyQuaternion(quat(groups[0]).invert())
  for (const axis of [0, 1, 2]) {
    const preset = { groups: mirrorGroups(groups, axis) }
    const pose = poseFor(target, preset, hit, turn(2), false)
    const result = reload(placePreset(target, preset, pose, 0))
    near(vec(result[0].position), hit.world)
    const mirrored = worldPose(result, 2)
    const actual = reflect(point.clone(), axis).applyQuaternion(quat(mirrored)).add(vec(mirrored.position))
    const expected = reflect(local.clone(), axis).applyQuaternion(pose.worldRotation).add(hit.world)
    near(actual, expected)
    assert.equal(result[2].parent, 1)
  }
})

test('All slopes, extended corners, clipped bits and carved pipes survive reflection', () => {
  const examples = orientations.map((_, i) => {
    const r = [-2, 1, -4, 1, 3, i, 4, 5]
    return brush(new Map(), r, 1, 9, 'Place', r)
  })
  examples.push(brush(new Map(), [1, 2, 3], 1, 7, 'Place', null, {
    sample: () => [1, 2, 3, 'clip', [[1, 0, 0, 0.25]]],
  }))
  const cylinder = cylinderSpec(1, 8, 1, 3, 8, [], 2)
  const cube = brush(new Map(), [0, 0, 0], 8, 4, 'Place')
  const region = { cylinder, extent: cylinder.dims }
  examples.push(brush(cube, [0, 0, 0], 1, 4, 'Carve', null, region))
  examples.push(brush(new Map(), [0, 0, 0], 1, 4, 'Place', null, region))
  for (const bits of examples) {
    assert.ok(bits.cuts.size)
    for (const axis of [0, 1, 2]) {
      const [part] = reload(mirrorGroups([group('Cut', bits)], axis))
      assert.equal(bitCount(part.bits), bitCount(bits))
      assert.equal(part.bits.cuts.size, bits.cuts.size)
      const [restored] = mirrorGroups([part], axis)
      assert.deepEqual(restored.bits, bits)
      assert.deepEqual(restored.bits.cuts, bits.cuts)
    }
  }
})

test('Mirrored mesh faces keep outward winding, UVs, paint and live voxels', () => {
  const surface = {
    points: [[1, 0, 0], [2, 0, 0], [1, 1, 0]],
    faces: [[0, 1, 2, 3, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1]],
    tiles: [{ w: 1, h: 1, pixels: [0xffffff] }],
  }
  const source = { ...group('Panel', dot([0, 0, 0], 4)), surface, build: dot([3, 0, 0], 5) }
  const [g] = reload(mirrorGroups([source], 0))
  assert.equal(g.surface.points[0][0], -1)
  assert.deepEqual(g.surface.faces[0], [0, 2, 1, 3, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 1, 0])
  assert.equal(bitAt(g.build, -4, 0, 0), 5)
  assert.equal(bitAt(g.bits, -1, 0, 0), 4)
  assert.deepEqual(mirrorGroups([g], 0)[0].surface, surface)
})
