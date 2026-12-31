import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Quaternion,
  Vector3,
  Raycaster,
  Mesh,
  Group,
  PlaneGeometry,
  BoxGeometry,
} from 'three'
import {
  snapshot,
  openSnapshot,
  placePreset,
  poseFor,
  turn,
} from '../src/presets.js'
import { PresetPreview } from '../src/preset-preview.js'
import {
  group,
  brush,
  load,
  save,
  vec,
  quat,
  liveBits,
} from '../src/project.js'
import { bitAt, bitCount, cutAt } from '../src/mesh.js'
import { worldPose } from '../src/hierarchy.js'
import { surfaceHit } from '../src/placement.js'
import { HeldItem } from '../src/held-item.js'
import { Studio } from '../src/studio.js'
import { uniquePresetName } from '../src/preset-store.js'

const up = new Vector3(0, 1, 0)
const hit = (x = 0, y = 0, z = 0) => ({
  index: 0,
  world: new Vector3(x, y, z),
  normal: up,
})
const block = (x = 0, color = 0) =>
  group('Block', brush(new Map(), [x, 0, 0], 2, color, 'Place'))
const presetOf = (...groups) => openSnapshot(snapshot(groups, 0))
const roundTrip = (groups) => load(save({ name: 'Test', groups })).groups
const near = (a, b) =>
  assert.ok(vec(a).distanceTo(vec(b)) < 1e-6, a + ' vs ' + b)

test('Preset names use the first available number without stacking suffixes', () => {
  assert.equal(uniquePresetName('Door', []), 'Door')
  assert.equal(uniquePresetName('Door', ['Door']), 'Door (1)')
  const names = ['Door', 'Door (1)', 'Door (3)']
  assert.equal(uniquePresetName('door', names), 'door (2)')
  assert.equal(uniquePresetName('Door (1)', names), 'Door (2)')
  const long = 'x'.repeat(100)
  assert.equal(uniquePresetName(long, [long]), 'x'.repeat(96) + ' (1)')
})

test('Requesting a preset prepares a snapshot for confirmation without saving', () => {
  const source = block()
  const s = Object.assign(Object.create(Studio.prototype), {
    active: 0,
    doc: { groups: [source] },
    ui() {},
  })
  s.requestPreset()
  assert.equal(s.pendingPreset.name, source.name)
  source.bits.clear()
  assert.equal(bitCount(openSnapshot(s.pendingPreset).groups[0].bits), 8)
})

test('Snapshot detaches a nested root, retaining its world rotation and independent contents', () => {
  const parent = { ...group('Outside'), rotation: [0, 90, 0] }
  const root = { ...block(), parent: 0, pivot: [0.5, 0, 0.5] }
  const child = { ...block(3), parent: 1, rotation: [35, 21, 0], locked: true }
  const data = snapshot([parent, root, child, block()], 1)
  root.bits.clear()
  child.rotation[0] = 0
  const preset = openSnapshot(data)
  assert.equal(preset.groups.length, 2)
  assert.equal(preset.groups[0].parent, undefined)
  near(preset.groups[0].rotation, [0, 90, 0])
  assert.equal(bitCount(preset.groups[0].bits), 8)
  assert.equal(preset.groups[1].rotation[0], 35)
  assert.equal(preset.groups[1].locked, true)
  assert.throws(() => snapshot([group('empty')], 0), /Build/)
})

test('Merge into a rotated nested target retains its pivot, child hinge and grandchild pose', () => {
  const root = { ...block(), pivot: [1, 0, 1] }
  const child = {
    ...block(),
    parent: 0,
    position: [2, 4, 1],
    pivot: [1, 1, 0],
    rotation: [30, 0, 0],
  }
  const handle = { ...block(), parent: 1, position: [0, 2, 2] }
  const preset = presetOf(root, child, handle)
  const groups = [
    { ...group('Base'), rotation: [0, 90, 0] },
    { ...group('Wall'), parent: 0, pivot: [5, 2, 4], position: [2, 5, 7] },
  ]
  const pose = poseFor(
    groups,
    preset,
    { ...hit(16, 4, -2), index: 1 },
    turn(1),
    false,
  )
  const result = roundTrip(placePreset(groups, preset, pose, 0))
  assert.equal(result.length, 4)
  assert.deepEqual(result[1].pivot, groups[1].pivot)
  assert.deepEqual(result[1].position, groups[1].position)
  assert.equal(bitCount(result[1].bits), 8)
  assert.equal(result[2].parent, 1)
  assert.equal(result[3].parent, 2)
  assert.deepEqual(result[2].pivot, child.pivot)
  const pivot = vec(child.position).applyQuaternion(turn(1)).add(pose.world)
  near(worldPose(result, 2).position, pivot.toArray())
  const end = vec(handle.position)
    .applyQuaternion(quat(child))
    .applyQuaternion(turn(1))
    .add(pivot)
  near(worldPose(result, 3).position, end.toArray())
  assert.equal(groups[1].bits.size, 0)
})

test('Default collision block, fill-only, replace and preview share a decision', () => {
  const groups = [block(0, 42)]
  const preset = presetOf(block(1, 0))
  const pose = poseFor(groups, preset, hit(), new Quaternion(), false)
  const preview = new PresetPreview()
  preview.show({ groups, preset, presetPolicy: 0 }, pose)
  assert.equal(preview.line.color.getHex(), 0xff3456)
  assert.throws(() => placePreset(groups, preset, pose, 0), /Overlap/)
  preview.show({ groups, preset, presetPolicy: 1 }, pose)
  assert.equal(preview.line.color.getHex(), 0x47ff92)
  preview.reset()
  const fill = placePreset(groups, preset, pose, 1)[0].bits
  assert.equal(bitCount(fill), 12)
  assert.equal(bitAt(fill, 1, 1, 1), 42)
  assert.equal(bitAt(fill, 2, 1, 1), 0)
  const replace = placePreset(groups, preset, pose, 2)[0].bits
  assert.equal(bitAt(replace, 1, 1, 1), 0)
  assert.equal(bitAt(groups[0].bits, 1, 1, 1), 42)
  assert.throws(
    () => placePreset([{ ...groups[0], locked: true }], preset, pose, 2),
    /unlocked/,
  )
})

test('Quarter turns preserve negative, clipped and colored bits through save and reopen', () => {
  const bits = brush(
    new Map(),
    [-2, 0, 0],
    2,
    0x123456,
    'Place',
    [-2, 0, 0, 2, 2, 0],
  )
  const preset = presetOf(group('Wedge', bits))
  const groups = [group('Target')]
  for (const axis of [0, 1, 2]) {
    const pose = poseFor(groups, preset, hit(-3, 7, -5), turn(axis), false)
    const result = roundTrip(placePreset(groups, preset, pose, 0))[0].bits
    assert.equal(bitCount(result), bitCount(bits))
    assert.equal(result.cuts.size, bits.cuts.size)
    for (let x = -2; x <= -1; x++)
      for (let y = 0; y < 2; y++)
        for (let z = 0; z < 2; z++) {
          const p = vec([x + 0.5, y + 0.5, z + 0.5])
            .applyQuaternion(turn(axis))
            .add(pose.world)
            .floor()
            .toArray()
          assert.equal(bitAt(result, ...p), bitAt(bits, x, y, z))
          assert.equal(!!cutAt(result, ...p), !!cutAt(bits, x, y, z))
        }
  }
})

test('Surface alignment is optional and tilted parts stay editable', () => {
  const groups = [group('Target')]
  const preset = presetOf({ ...block(), rotation: [0, 37, 0] })
  const wall = { ...hit(), normal: new Vector3(1, 0, 0) }
  const free = poseFor(groups, preset, wall, new Quaternion(), false)
  near(up.clone().applyQuaternion(free.worldRotation).toArray(), up.toArray())
  const aligned = poseFor(groups, preset, wall, new Quaternion(), true)
  near(
    up.clone().applyQuaternion(aligned.worldRotation).toArray(),
    wall.normal.toArray(),
  )
  const result = roundTrip(placePreset(groups, preset, aligned, 0))
  assert.ok(bitCount(result[0].bits) > 0)
})

test('Custom triangles keep colors and existing editable bits through merge', () => {
  const groups = [block()]
  const surface = {
    points: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
    ],
    faces: [[0, 1, 2, 12, 0, 0, 1, 0, 0, 1]],
  }
  const preset = presetOf({ ...group('triangle'), surface })
  const pose = poseFor(groups, preset, hit(3, 7, 2), turn(2), false)
  const result = roundTrip(placePreset(groups, preset, pose, 0))
  assert.equal(bitCount(liveBits(result[0])), 8)
  near(result[0].surface.points[1], [3, 8, 2])
  assert.deepEqual(result[0].surface.faces, surface.faces)
})

test('Ground uses active group and picking an existing surface chooses its owner', () => {
  const floor = new Mesh(new PlaneGeometry(100, 100))
  floor.rotation.x = -Math.PI / 2
  floor.updateMatrixWorld()
  const objects = [new Group(), new Group()]
  objects.forEach((o, i) => {
    const mesh = new Mesh(new BoxGeometry())
    mesh.userData.index = i
    o.add(mesh)
    o.position.set(i * 3, 1, 0)
    o.updateMatrixWorld()
  })
  const s = { presetMode: true, active: 0, groups: [block(), block()] }
  const pick = (x) =>
    surfaceHit(
      new Raycaster(new Vector3(x, 10, 0), new Vector3(0, -1, 0)),
      objects,
      floor,
      s,
      0,
    )
  assert.equal(pick(8).index, 0)
  assert.equal(pick(3).index, 1)
})

test('Each stamp is a single undo step, with a hammer and no held block', (t) => {
  const s = Object.assign(Object.create(Studio.prototype), {
    doc: { name: 'Test', groups: [group('Destination')] },
    active: 0,
    history: [],
    future: [],
    fly: false,
    preset: presetOf(group('Joint'), { ...block(), parent: 0 }),
    presetTurns: new Quaternion(),
    presetPolicy: 0,
    ui() {},
  })
  t.after(() => clearTimeout(s.saveTimer))
  s.setTool(13)
  assert.equal(s.slot, 13)
  const held = new HeldItem()
  held.resize(1024, 720)
  held.update(
    { fly: true, tool: 0, presetMode: true, size: 16, color: 0 },
    0,
    1 / 60,
    false,
  )
  assert.equal(held.block.visible, false)
  assert.equal(held.tools[4].visible, true)
  for (const x of [0, 4])
    s.stamp(poseFor(s.groups, s.preset, hit(x), s.presetTurns, false))
  assert.equal(s.groups.length, 3)
  s.undo()
  assert.equal(s.groups.length, 2)
  s.undo(true)
  assert.equal(s.groups.length, 3)
})

test('First stamp on an empty ground group preserves the preset grid for variations', () => {
  const root = { ...block(), pivot: [1, 0, 0.5], rotation: [0, 37, 0] }
  const groups = [group('Variation')]
  const preset = presetOf(root, { ...block(), parent: 0, position: [1, 3, 0] })
  const pose = poseFor(
    groups,
    preset,
    { ...hit(5, 0, 3), onGround: true },
    new Quaternion(),
    false,
  )
  const result = roundTrip(placePreset(groups, preset, pose, 0))
  assert.equal(result[0].name, 'Variation')
  near(result[0].rotation, root.rotation)
  near(result[0].position, [5, 0, 3])
  near(result[0].pivot, root.pivot)
  assert.equal(result[1].parent, 0)
  assert.equal(bitCount(result[0].bits), 8)
  assert.equal(openSnapshot(snapshot(result, 0)).groups.length, 2)
})

test('First stamp in a new child uses the preset hinge on the ground and on a parent face', () => {
  const groups = [
    { ...group('Base'), position: [12, 1, 3], rotation: [12, 31, 0] },
    { ...block(), parent: 0, position: [3, 5, -2], rotation: [0, 20, 35] },
    { ...group('Door'), parent: 1 },
  ]
  const root = { ...block(), pivot: [0.5, 1, 2], rotation: [0, 37, 0] }
  const handle = { ...block(), parent: 0, position: [1, 2, 3] }
  const preset = presetOf(root, handle)
  const floor = new Mesh(new PlaneGeometry(100, 100))
  floor.rotation.x = -Math.PI / 2
  floor.updateMatrixWorld()
  const objects = groups.map(() => new Group())
  const face = new Mesh(new BoxGeometry())
  face.position.set(4, 2, 0)
  face.userData.index = 1
  objects[0].add(new Mesh())
  objects[1].add(face)
  objects[2].add(new Mesh())
  objects[1].updateMatrixWorld()
  const pick = (x, scene) =>
    surfaceHit(
      new Raycaster(new Vector3(x, 10, 0), new Vector3(0, -1, 0)),
      objects,
      floor,
      { active: 2, groups: scene, presetMode: true },
      0,
    )
  for (const x of [7.25, 4]) {
    const contact = pick(x, groups)
    assert.equal(contact.index, 2)
    const pose = poseFor(groups, preset, contact, turn(2), false)
    assert.equal(pose.first, true)
    const placed = placePreset(groups, preset, pose, 0)
    assert.equal(placed[1], groups[1])
    const result = roundTrip(placed)
    assert.equal(result[2].name, 'Door')
    assert.equal(result[2].parent, 1)
    assert.equal(result[3].parent, 2)
    near(result[2].pivot, root.pivot)
    near(worldPose(result, 2).position, contact.world.toArray())
    const rotation = turn(2).multiply(quat(root))
    assert.ok(quat(worldPose(result, 2)).angleTo(rotation) < 1e-6)
    const end = vec(handle.position).applyQuaternion(rotation).add(contact.world)
    near(worldPose(result, 3).position, end.toArray())
    assert.equal(pick(4, result).index, 1)
    const again = poseFor(result, preset, pick(12, result), turn(2), false)
    assert.ok(!again.first)
    const merged = placePreset(result, preset, again, 2)
    near(merged[2].pivot, root.pivot)
    near(worldPose(merged, 2).position, contact.world.toArray())
  }
})

test('An empty child with a custom anchor keeps it when stamped', () => {
  const groups = [block(), { ...group('Joint', new Map(), [1, 0, 2]), parent: 0 }]
  const preset = presetOf(block())
  const contact = { ...hit(5, 0, 6), index: 1, onGround: true }
  const pose = poseFor(groups, preset, contact, new Quaternion(), false)
  const placed = placePreset(groups, preset, pose, 0)
  near(placed[1].pivot, groups[1].pivot)
  near(placed[1].position, groups[1].position)
})

test('Fast checks agree with placement for all three policies, odd offsets and packed cells', () => {
  const groups = [block(-2)]
  const preset = presetOf(block())
  for (const axis of [0, 1, 2])
    for (const mode of [0, 1, 2])
      for (let x = -6; x < 7; x++) {
        const pose = poseFor(groups, preset, hit(x, 0, 0), turn(axis), false)
        const outcome = (commit) => {
          try {
            placePreset(groups, preset, pose, mode, commit)
            return 'ok'
          } catch (error) {
            return error.message
          }
        }
        assert.equal(outcome(false), outcome(true))
      }
})
