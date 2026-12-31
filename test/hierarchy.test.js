import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execute, describe } from '../src/commands.js'
import { group, load, save, quat, vec } from '../src/project.js'
import { hierarchy, worldPose } from '../src/hierarchy.js'
import { Studio } from '../src/studio.js'
import { Group, Vector3 } from 'three'
import { snapMove } from '../src/view.js'
import { exportModel } from '../src/export.js'
import './glb-browser.js'

const caster = JSON.parse(
  readFileSync(new URL('../examples/caster.json', import.meta.url)),
)
const fresh = () => ({
  doc: { name: 'Test', groups: [group('Root')] },
  active: 0,
})
const rig = () => execute(fresh(), caster)
const near = (p, q) =>
  assert.ok(vec(p).distanceTo(vec(q)) < 1e-8, p + ' != ' + q)
test('Move snaps only the dragged world axes beneath rotated parents', () => {
  const root = new Group()
  const parent = new Group()
  const child = new Group()
  root.add(parent)
  parent.add(child)
  root.rotation.set(0.6, 0.1, -0.2)
  parent.rotation.set(0.2, 1.7, 0.3)
  parent.position.set(6.5, 3, -12)
  child.position.copy(parent.worldToLocal(new Vector3(2.7, 1.3, -5.6)))
  snapMove(child, 'XZ')
  near(child.getWorldPosition(new Vector3()).toArray(), [3, 1.3, -6])
  snapMove(child, 'Y')
  near(child.getWorldPosition(new Vector3()).toArray(), [3, 1, -6])
})

test('The Move toggle rounds typed positions only while snapping is on', () => {
  const s = Object.assign(Object.create(Studio.prototype), fresh(), {
    tool: 5,
    update(patch) {
      Object.assign(this.current, patch)
    },
  })
  s.field(0, -1.75)
  s.moveSnap = true
  s.field(1, 2.9)
  s.field(2, -3.2)
  near(s.current.position, [-1.75, 3, -3])
  s.tool = 6
  s.field(0, 3.2)
  near(s.current.rotation, [3.2, 0, 0])
})

function points(state, i) {
  const groups = state.doc.groups
  const world = worldPose(groups, i)
  return [
    [0, 0, 0],
    [7, 9, -2],
    [4, -3, -1],
  ].map((p) =>
    vec(p)
      .sub(vec(groups[i].pivot))
      .applyQuaternion(quat(world))
      .add(vec(world.position))
      .toArray(),
  )
}
function same(a, i, b, j = i) {
  const expected = points(a, i)
  points(b, j).forEach((p, k) => near(p, expected[k]))
}
test('nested caster steers, rolls independently, and reloads with local and world poses', () => {
  const a = rig()
  const info = describe(a).groups
  assert.deepEqual(
    info.map((g) => g.parent),
    [null, null, 1, 2],
  )
  assert.deepEqual(info[1].children, [2])
  assert.deepEqual(info[2].children, [3])
  near(info[3].world.position, [34.5, 8, 5 * Math.cos(Math.PI / 6)])
  const b = execute(a, [
    { op: 'group.rotate', group: 'Wheel', rotation: [90, 0, 0] },
  ])
  same(a, 2, b)
  near(describe(b).groups[3].world.position, info[3].world.position)
  assert.notDeepEqual(points(a, 3), points(b, 3))
  const c = execute(b, [
    { op: 'group.rotate', group: 'Fork', rotation: [0, 90, 0] },
    { op: 'group.move', group: 1, position: [2, 40, 10] },
  ])
  near(describe(c).groups[3].world.position, [7, 28, 10])
  const doc = load(save(c.doc, c.active))
  assert.deepEqual(describe({ doc, active: doc.active }), describe(c))
  assert.equal(doc.active, 1)
})
test('pivot changes preserve every point and Check leaves the source untouched', () => {
  const a = rig(),
    saved = save(a.doc)
  const b = execute(a, [
    { op: 'group.anchor', group: 1, at: [-8, 1, 3] },
    { op: 'group.anchor', group: 2, at: [3, 7, 11] },
  ])
  for (let i = 1; i <= 3; i++) same(a, i, b)
  assert.equal(save(a.doc), saved)
  const studio = Object.assign(Object.create(Studio.prototype), a, {
    history: [],
    future: [],
    ui() {},
  })
  studio.change(b.doc, b.active)
  studio.undo()
  assert.equal(studio.doc, a.doc)
  studio.undo(true)
  assert.equal(studio.doc, b.doc)
  studio.setParent(0)
  same(b, 3, studio.snapshot)
  studio.undo()
  assert.equal(studio.doc, b.doc)
  clearTimeout(studio.saveTimer)
})
test('attach to a later rotated group, promote and detach with world pose intact', () => {
  const a = execute(rig(), [
    { op: 'group.create', name: 'Stand', position: [18, 7, 43] },
    { op: 'group.rotate', rotation: [29, 89.999, 12] },
    { op: 'group.rotate', group: 'Caster', rotation: [18, 34, -12] },
  ])
  const b = execute(a, [
    { op: 'group.parent', group: 'Caster', parent: 'Stand' },
  ])
  assert.deepEqual(hierarchy(b.doc.groups).order, [0, 4, 1, 2, 3])
  for (let i = 1; i <= 3; i++) same(a, i, b)
  const c = execute(b, [{ op: 'group.delete', group: 1 }])
  assert.equal(c.active, 3)
  assert.deepEqual(
    describe(c).groups.map((g) => g.parent),
    [null, 3, 1, null],
  )
  same(a, 3, c, 2)
  const d = execute(c, [{ op: 'group.detach', group: 'Fork' }])
  same(a, 3, d, 2)
  assert.equal(d.doc.groups[1].parent, undefined)
  const e = execute(d, [
    { op: 'group.parent', group: 'Wheel', parent: null, keepWorld: false },
  ])
  assert.deepEqual(e.doc.groups[2].position, [0, -12, 5])
})
test('duplicating an assembly keeps child transforms and remaps every link', () => {
  const a = rig()
  const studio = Object.assign(Object.create(Studio.prototype), a, {
    history: [],
    future: [],
    ui() {},
    toast() {},
    fly: false,
  })
  studio.add(true)
  assert.deepEqual(
    studio.groups.map((g) => g.parent ?? null),
    [null, null, 1, 2, null, 4, 5],
  )
  assert.equal(studio.active, 4)
  assert.deepEqual(studio.groups[6].rotation, a.doc.groups[3].rotation)
  near(
    worldPose(studio.groups, 6).position,
    vec(worldPose(studio.groups, 3).position)
      .add(vec([16, 0, 0]))
      .toArray(),
  )
  studio.undo()
  assert.equal(studio.doc, a.doc)
  clearTimeout(studio.saveTimer)
})
test('hierarchy icons treat branches directly inside a top-level Root as top parents', () => {
  const groups = ['Rig ROOT', 'Door', 'Wheel', 'Grip', 'Pane', 'Loose'].map(
    (name) => group(name),
  )
  groups[1].parent = 0
  groups[2].parent = 1
  groups[3].parent = 2
  groups[4].parent = 0
  const s = Object.assign(Object.create(Studio.prototype), { doc: { groups } })
  const icons = () => groups.map((_, i) => s.isTopParent(i))
  assert.deepEqual(icons(), [true, true, false, false, false, false])
  assert.deepEqual(s.tree.depth, [0, 1, 2, 3, 1, 0])
  groups[0].name = 'Assembly'
  groups[1].name = 'Root'
  assert.deepEqual(icons(), [true, false, false, false, false, false])
})
test('folding branches is independent of scene visibility, and opening groups reveals the selected path', (t) => {
  const s = Object.assign(Object.create(Studio.prototype), rig(), {
    fly: false,
    active: 1,
    ui() {},
    toast() {},
    history: [],
    future: [],
    collapsedGroups: new Set(),
  })
  t.after(() => clearTimeout(s.saveTimer))
  s.add(true)
  s.choose(3)
  const before = save(s.doc)
  s.menuOpen('groups')
  s.toggleBranch(4)
  s.toggleBranch(2)
  s.toggleBranch(1)
  assert.deepEqual(s.groupRows, [0, 1, 4])
  s.toggleBranch(1)
  assert.deepEqual(s.groupRows, [0, 1, 2, 4])
  s.toggleBranch(1)
  assert.equal(s.active, 3)
  assert.equal(save(s.doc), before)
  assert.equal(s.history.length, 1)
  s.menuOpen('groups')
  s.menuOpen('groups')
  assert.deepEqual(s.groupRows, [0, 1, 2, 3, 4])
  assert.ok(s.collapsedGroups.has(4))
  s.setParent(5)
  assert.ok(s.groupRows.includes(3))
  assert.ok(!s.collapsedGroups.has(4))
  s.choose(5)
  s.toggleBranch(5)
  s.add(false, true)
  assert.ok(s.groupRows.includes(s.active))
})
test('cycles, invalid parents, and locked edits are rejected atomically', () => {
  const a = rig()
  a.doc.groups[3].locked = true
  const before = save(a.doc)
  for (const command of [
    { op: 'group.parent', group: 1, parent: 3 },
    { op: 'group.parent', group: 2, parent: 2 },
    { op: 'group.create', name: 'Lost', parent: 42 },
    { op: 'group.detach', group: 'Wheel' },
    { op: 'group.delete', group: 'Fork' },
  ])
    assert.throws(
      () => execute(a, [{ op: 'group.anchor', at: [3, 2, 1] }, command]),
      /Command 2.*(cycle|Unknown|locked)/,
    )
  assert.equal(save(a.doc), before)
  for (const parent of [1, 3, 42, 'x', -1, 0.5]) {
    const raw = JSON.parse(before)
    raw.groups[1].parent = parent
    assert.throws(() => load(JSON.stringify(raw)), /cycle|parent/)
  }
})
test('GLB keeps empty assemblies and per-mesh pivots in both modes and prunes hidden branches', async () => {
  const a = execute(rig(), [
    { op: 'group.anchor', group: 'Wheel', at: [1, 2, 3] },
  ])
  const groups = a.doc.groups
  const parse = async (checked) => {
    const b = Buffer.from(await exportModel(groups, undefined, checked))
    return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)))
  }
  for (const checked of [false, true]) {
    const glb = await parse(checked)
    const root = glb.nodes[glb.scenes[0].nodes[0]]
    const fork = glb.nodes[root.children[0]],
      wheel = glb.nodes[fork.children[0]]
    assert.deepEqual(
      [root.name, fork.name, wheel.name],
      ['Caster', 'Fork', 'Wheel'],
    )
    assert.equal(root.mesh, undefined)
    assert.equal(glb.meshes.length, 2)
    for (const [i, node] of [root, fork, wheel].entries()) {
      const g = groups[i + 1]
      near(
        node.translation ?? [0, 0, 0],
        g.position.map((v) => v / 32),
      )
      assert.deepEqual(node.rotation ?? [0, 0, 0, 1], quat(g).toArray())
    }
    const pos = glb.meshes[wheel.mesh].primitives[0].attributes.POSITION
    near(glb.accessors[pos].min, [-7 / 32, -10 / 32, -11 / 32])
  }
  groups[3].visible = false
  assert.equal((await parse(false)).nodes.length, 2)
  groups[3].visible = true
  groups[1].visible = false
  assert.equal(describe(a).groups[3].worldVisible, false)
  assert.equal(await exportModel(groups), null)
})
