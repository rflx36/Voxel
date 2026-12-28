import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { Studio } from '../src/studio.js'
import { View } from '../src/view.js'
import { geometry, bitCount } from '../src/mesh.js'
import { load, save, quat } from '../src/project.js'

const source = readFileSync(new URL('../Bonechoir.voxel', import.meta.url), 'utf8')

test('Bonechoir opens as editable groups and uses a separate autosave key', () => {
  const s = new Studio(source)
  assert.equal(s.doc.name, 'Bonechoir')
  assert.notEqual(s.cacheKey, new Studio().cacheKey)
  assert.equal(s.mode, 1)
  assert.equal(s.fly, false)
  assert.equal(s.groups.length, 142)
  assert.equal(s.groups.reduce((n,g) => n + bitCount(g.bits), 0), 420572)
  assert.equal(s.groups.filter(g => g.name.includes('teeth')).length, 4)
  assert.equal(s.groups.filter(g => g.name.startsWith('Fangs')).length, 16)
  const data = save(s.doc)
  assert.ok(save(load(data)) === data)
})

test('portrait, six compass angles and all three heads fit the viewport', () => {
  const s = new Studio(source)
  const objects = s.groups.map(g => {
    const o = new T.Group()
    const m = new T.Mesh(geometry(g.bits))
    m.position.fromArray(g.pivot).negate()
    o.add(m)
    o.bits = g.bits
    o.quaternion.copy(quat(g))
    o.position.fromArray(g.position)
    o.updateMatrixWorld(true)
    return o
  })
  const view = Object.assign(Object.create(View.prototype), {
    s, objects, cam: new T.PerspectiveCamera(16, 1, 0.25, 50000),
    target: new T.Vector3(), cursor: {}, sun: new T.DirectionalLight(),
    renderer: {shadowMap:{}}, height: 780, width: 1360,
  })
  function checkFrame(filter = () => true) {
    const bounds = new T.Box3()
    objects.forEach((o,i) => {
      if (!filter(s.groups[i])) return
      const mesh = o.children[0], p = mesh.geometry.attributes.position
      const v = new T.Vector3()
      for (let j = 0; j < p.count; ++j)
        bounds.expandByPoint(v.fromBufferAttribute(p,j).applyMatrix4(mesh.matrixWorld).project(view.cam))
    })
    assert.ok(bounds.min.x >= -1 && bounds.max.x <= 1)
    assert.ok(bounds.min.y >= -1 && bounds.max.y <= 1)
    assert.ok(bounds.min.z > -1 && bounds.max.z < 1)
    assert.ok(bounds.getSize(new T.Vector3()).length() > 1)
  }
  view.projection()
  view.home()
  checkFrame()
  for (let i = 0; i < 6; ++i) {
    view.axis(i)
    checkFrame()
  }
  view.home()
  const dist = view.distance
  const heads = g => /^(Crown|Maw|Fangs|Jaw|Scout) /.test(g.name)
  view.focus(true,heads)
  assert.ok(view.distance < dist * .75)
  checkFrame(heads)
})
