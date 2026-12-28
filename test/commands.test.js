import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execute, describe, example } from '../src/commands.js'
import { group, load, save, liveBits, quat, vec } from '../src/project.js'
import { bitAt, cutAt, bitCount } from '../src/mesh.js'
import { rotateWedge, cornerOffset } from '../src/ramp.js'
const fresh = () => ({ doc: { name: 'Test', groups: [group('A')] }, active: 0 })
const cube = { op: 'place', shape: 'cube', at: [0, 0, 0], size: 2 }
const region = { at: [0, 0, 0], extent: [1, 1, 1] }
const create = { op: 'group.create', name: 'B' }
const bits = (s) => liveBits(s.doc.groups[s.active])

test('shipped example is executable and reloads with its group active', () => {
  const data = JSON.parse(
    readFileSync(new URL('../examples/gate.json', import.meta.url)),
  )
  assert.deepEqual(data, example)
  const next = execute(fresh(), data)
  const doc = load(save(next.doc, next.active))
  assert.equal(doc.active, 1)
  assert.deepEqual(doc.groups[1].position, [52, 0, 4])
  assert.deepEqual(doc.groups[1].rotation, [0, 30, 0])
  assert.equal(bitCount(doc.groups[1].bits), 5880)
})

test('fill tiles all three axes, accepts signed coordinates and keeps exact cuts', () => {
  for (const [shape, start] of [
    ['wedge', 0],
    ['corner_wedge', cornerOffset],
  ]) {
    const { doc } = execute(fresh(), [
      {
        op: 'fill',
        at: [-3, -3, -3],
        shape,
        size: 4,
        count: [2, 2, 2],
        rotation: [90, -90, 180],
      },
    ])
    const map = load(save(doc)).groups[0].bits
    assert.ok(map.cuts.size)
    assert.deepEqual(describe({ doc, active: 0 }).groups[0].bounds, {
      min: [-3, -3, -3],
      maxExclusive: [5, 5, 5],
    })
    assert.equal(
      new Set([...map.cuts.values()].map((r) => r.slice(0, 3).join())).size,
      8,
    )
    let id = start
    for (const axis of [0, 1, 1, 1, 2, 2]) id = rotateWedge(id, axis)
    for (const r of map.cuts.values()) assert.equal(r[5], id)
  }
})
test('replacement clears empty wedge space, paint retains cuts, delete clears them', () => {
  const filled = execute(fresh(), [cube])
  const w = { ...cube, shape: 'wedge' }
  assert.throws(() => execute(filled, [w]), /Occupied/)
  const next = execute(filled, [
    { ...w, replace: true },
    { op: 'paint', at: [0, 0, 0], extent: [2, 2, 2], color: '#000000' },
  ])
  assert.equal(bitAt(bits(next), 1, 1, 1), undefined)
  assert.equal(bitAt(bits(next), 0, 1, 0), 0)
  assert.equal(cutAt(bits(next), 0, 1, 0)[5], 0)
  const clear = execute(next, [
    { op: 'delete', at: [0, 1, 0], extent: [1, 1, 1] },
  ])
  assert.equal(cutAt(bits(clear), 0, 1, 0), undefined)
  assert.equal(bitCount(bits(clear)), 5)
  assert.equal(bitCount(bits(filled)), 8)
  assert.equal(bitCount(bits(execute(next, [{ ...cube, replace: true }]))), 8)
})
test('moving an anchor on a rotated group preserves world coordinates', () => {
  const p = execute(fresh(), [
    create,
    { op: 'group.rotate', rotation: [17, 33, -42] },
    { op: 'group.move', position: [14, 8, 23] },
    cube,
  ])
  const q = execute(p, [{ op: 'group.anchor', at: [10, 1, 2] }])
  const origin = (g) =>
    vec(g.pivot).negate().applyQuaternion(quat(g)).add(vec(g.position))
  assert.ok(origin(p.doc.groups[1]).distanceTo(origin(q.doc.groups[1])) < 1e-9)
  const r = execute(q, [{ op: 'group.delete', group: 0 }])
  assert.equal(r.active, 0)
  assert.equal(r.doc.groups[0].name, 'B')
  assert.throws(
    () => execute(r, [{ op: 'group.delete', group: 'B' }]),
    /last group/,
  )
})

test('locked groups and mid-batch errors cannot partially change a scene', () => {
  const state = execute(fresh(), [cube, create])
  state.doc.groups[1].locked = true
  const before = save(state.doc)
  for (const cmd of [
    cube,
    { op: 'delete', ...region },
    { op: 'group.move', position: [1, 2, 3] },
    { op: 'group.delete', group: 'B' },
  ]) {
    assert.throws(
      () => execute(state, [{ op: 'delete', group: 'A', ...region }, cmd]),
      /Command 2.*locked/,
    )
    assert.equal(save(state.doc), before)
  }
  const s = execute(state, [{ op: 'group.select', group: 'A' }])
  assert.equal(s.active, 0)
  assert.equal(describe(s, { points: [[0, 0, 0]] }).samples[0].color, '#e1dbd6')
})
test('reject bad commands, invalid grids, ambiguous names and excessive work', () => {
  const state = fresh()
  for (const command of [
    { ...cube, rotation: [0, 45, 0] },
    { ...cube, size: 3 },
    { ...cube, at: [63999, 0, 0] },
    { ...cube, path: 'test' },
    { ...cube, op: 'fill', count: [100, 100, 100] },
    { ...cube, op: 'fill', shape: 'wedge', count: [21, 21, 21] },
    { op: 'eval' },
    { op: 'group.select', group: 'missing' },
  ])
    assert.throws(() => execute(state, [command]), /Command 1/)
  state.doc.groups.push(group('A'))
  assert.throws(() => execute(state, [{ ...cube, group: 'A' }]), /Ambiguous/)
})
test('mesh-edited groups keep their surface and original voxels', () => {
  const state = execute(fresh(), [cube])
  const g = state.doc.groups[0]
  g.surface = { points: [], faces: [] }
  const next = execute(state, [{ ...cube, size: 1 }])
  assert.equal(next.doc.groups[0].surface, g.surface)
  assert.equal(next.doc.groups[0].bits, g.bits)
  assert.equal(bitCount(bits(next)), 1)
  assert.equal(bitCount(bits(execute(next, [{ op: 'delete', ...region }]))), 0)
})
