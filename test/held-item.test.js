import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Matrix4, Euler, Quaternion, Vector3 } from 'three'
import { HeldItem } from '../src/held-item.js'

const defaults = { fly: true, tool: 0, size: 16, color: 0xff9fb4 }
function update(held, state, now = 0, moving = false) {
  held.update({ ...defaults, ...state }, now, 1 / 60, moving)
  held.scene.updateMatrixWorld(true)
}
test('held model changes with tool, size, color and cursor mode', () => {
  const held = new HeldItem()
  held.resize(1280, 660)
  update(held, {})
  const full = held.block.scale.x
  update(held, { size: 1, color: 0x72bbcc })
  assert.ok(held.block.scale.x < full)
  assert.equal(held.block.material.color.getHex(), 0x72bbcc)
  for (let i = 0; i < 4; i++) {
    update(held, { tool: i })
    assert.deepEqual(
      held.tools.map((m) => m.visible),
      held.tools.map((_, j) => i === j),
    )
  }
  assert.equal(held.paint.material.color.getHex(), defaults.color)
  for (const state of [{ tool: 4 }, { fly: false }, { hideItem: true }]) {
    update(held, state)
    assert.equal(held.hand.visible, false)
  }
})

test('the held shape tracks camera pitch, yaw and the target grid between and during turns', () => {
  const held = new HeldItem()
  held.resize(1280, 660)
  const state = { slope: true, direction: 0, canTurn: true }
  const preview = held.rotationPreview
  const grid = new Quaternion().setFromEuler(new Euler(0.23, 1.12, -0.57))
  const pose = (mesh) => mesh.getWorldQuaternion(new Quaternion())
  const check = (time, pitch, yaw, target) => {
    const view = new Quaternion()
      .setFromEuler(new Euler(pitch, yaw, 0, 'YXZ'))
      .invert()
    const expected = view.clone()
    if (target) expected.multiply(target)
    update(held, state, time)
    const location = held.block.getWorldPosition(new Vector3())
    const hand = pose(held.hand)
    held.alignBrush(view, target)
    expected.multiply(preview.model.quaternion)
    assert.ok(pose(held.block).angleTo(expected) < 1e-6)
    assert.ok(pose(preview.model).angleTo(expected) < 1e-6)
    assert.ok(pose(held.hand).angleTo(hand) < 1e-6)
    assert.ok(
      held.block.getWorldPosition(new Vector3()).distanceTo(location) < 1e-6,
    )
  }
  check(0, 0, 0, null)
  check(10, -Math.PI / 2, 2.2, grid)
  check(20, Math.PI / 2, -1.2, null)
  preview.turn(held.wedges[0], held.wedges[1], 1, 30)
  state.direction = 1
  held.use(0, 30)
  check(147.5, -0.4, 0.9, grid)
  assert.ok(preview.visible)
  check(335, 0.6, -0.7, grid)
  assert.ok(!preview.visible)
  check(360, 0.9, 1.9, null)
  assert.equal(state.direction, 1)
})

test('quick carve swings the pickaxe then returns to the selected block', () => {
  const held = new HeldItem()
  for (const [w, h] of [
    [480, 708],
    [820, 700],
    [1280, 660],
    [1920, 1020],
  ]) {
    held.resize(w, h)
    update(held, {})
    const start = held.hand.position.clone()
    held.use(1, 100)
    update(held, {}, 275)
    assert.equal(held.tools[1].visible, true)
    assert.ok(held.hand.position.x < start.x)
    assert.ok(held.shaft.rotation.z > 0.8)
    // Check individual voxels. The rotated empty space next to the
    // shaft extends beyond the frame, while the tool itself must fit.
    const axe = held.tools[1]
    const box = new Box3(),
      transform = new Matrix4()
    axe.geometry.computeBoundingBox()
    for (let i = 0; i < axe.count; i++) {
      axe.getMatrixAt(i, transform)
      transform.premultiply(axe.matrixWorld)
      box.union(axe.geometry.boundingBox.clone().applyMatrix4(transform))
    }
    assert.ok(box.min.x > w * 0.5 && box.max.x < w)
    assert.ok(box.min.y > 0 && box.max.y < h, JSON.stringify({ w, h, box }))
    update(held, {}, 451)
    assert.equal(held.block.visible, true)
    assert.ok(start.distanceTo(held.hand.position) < 1e-8)
  }
})
test('held item draws in its own depth pass and restores the renderer state', () => {
  const held = new HeldItem()
  held.resize(1280, 660)
  const events = []
  const renderer = {
    autoClear: true,
    clearDepth() {
      events.push('depth')
    },
    render(scene, camera) {
      assert.equal(this.autoClear, false)
      assert.equal(scene, held.scene)
      assert.equal(camera, held.camera)
      events.push('hand')
    },
  }
  update(held, {})
  held.draw(renderer)
  assert.equal(renderer.autoClear, true)
  update(held, { fly: false })
  held.draw(renderer)
  assert.deepEqual(events, ['depth', 'hand'])
})
