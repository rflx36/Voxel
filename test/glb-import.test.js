import test from 'node:test'
import assert from 'node:assert/strict'
import { inflateSync } from 'node:zlib'
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Scene,
  Vector3,
} from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { bitAt, bitCount } from '../src/mesh.js'
import { importGLB, appendGLB } from '../src/glb-import.js'
import { exportModel } from '../src/export.js'
import { blank, group, brush, save, load, quat } from '../src/project.js'
import { worldPose } from '../src/hierarchy.js'
import { Studio } from '../src/studio.js'
import { groupGeometry, deleteFaces, faceNormal } from '../src/surface.js'
import './glb-browser.js'

const glb = (scene) =>
  new GLTFExporter().parseAsync(scene, { binary: true, trs: true })
function editor(t) {
  const s = new Studio()
  s.doc = blank()
  s.active = 0
  s.fly = false
  s.ui = () => {}
  s.toast = (message) => (s.message = message)
  s.view = { sync() {}, home() {}, focus() {} }
  t.after(() => clearTimeout(s.saveTimer))
  return s
}

test('GLB import preserves names, pivot hierarchy, scale and colors through mesh editing, save and export', async () => {
  const parent = group('Door assembly')
  parent.position = [0, 32, 0]
  parent.rotation = [0, 45, 0]
  const child = blank().groups[0]
  child.parent = 0
  const file = await exportModel([parent, child])
  const doc = await importGLB(file, 'Cabinet.GLB')
  assert.equal(doc.name, 'Cabinet')
  const [joint, mesh] = doc.groups
  assert.equal(joint.name, parent.name)
  assert.equal(mesh.parent, 0)
  assert.deepEqual(mesh.position, [8, 8, 8])
  assert.equal(mesh.name, child.name)
  assert.equal(mesh.bits.size, 0)
  assert.equal(mesh.surface.points.length, 8)
  assert.equal(mesh.surface.faces.length, 12)
  assert.equal(mesh.surface.faces[0][3], 0xe1dbd6)
  assert.ok(Math.abs(joint.rotation[1] - 45) < 1e-6)
  mesh.surface = deleteFaces(mesh.surface, [0, 1])
  const reopened = load(save(doc))
  const again = await importGLB(await exportModel(reopened.groups), 'Test.glb')
  assert.equal(again.groups[1].surface.faces.length, 10)
  assert.equal(again.groups[1].parent, 0)
})

test('nested nonuniform and mirrored scales preserve world vertices and facing', async () => {
  const scene = new Scene(),
    root = new Group()
  root.scale.set(-2, 1, 3)
  root.rotation.y = 0.45
  scene.add(root)
  const child = new Mesh(
    new BoxGeometry(1, 2, 3),
    new MeshStandardMaterial({ color: 0xa03046 }),
  )
  child.rotation.z = 0.57
  child.position.set(1, 1, 2)
  root.add(child)
  scene.updateMatrixWorld(true)
  const { groups } = await importGLB(await glb(scene), 'mirrored.glb')
  const surface = groups[1].surface
  const pose = worldPose(groups, 1)
  const points = surface.points.map((p) =>
    new Vector3(...p)
      .applyQuaternion(quat(pose))
      .add(new Vector3(...pose.position)),
  )
  const attr = child.geometry.attributes.position
  for (let i = 0; i < attr.count; i++) {
    const expected = new Vector3()
      .fromBufferAttribute(attr, i)
      .applyMatrix4(child.matrixWorld)
      .multiplyScalar(32)
    assert.ok(points.some((p) => p.distanceTo(expected) < 1e-5))
  }
  for (const [i, face] of surface.faces.entries()) {
    assert.equal(face[3], 0xa03046)
    assert.ok(
      faceNormal(surface, i).dot(new Vector3(...surface.points[face[0]])) > 0,
    )
  }
})

test('append groups multiple roots together, preserves source and supports undo and voxel additions', async (t) => {
  const s = editor(t)
  const original = s.doc
  const groups = [
    group('Assembly'),
    { ...blank().groups[0], parent: 0 },
    blank().groups[0],
  ]
  const file = new File([await exportModel(groups)], 'Desk.glb')
  await s.open(file, true)
  assert.equal(s.current.name, 'Desk')
  assert.equal(s.groups.length, 5)
  assert.equal(s.groups[0], original.groups[0])
  assert.deepEqual(
    s.groups.slice(2).map((g) => g.parent),
    [1, 2, 1],
  )
  assert.equal(s.mode, 1)
  assert.equal(s.history.length, 1)
  s.undo()
  assert.equal(s.doc, original)
  await s.open(file)
  assert.equal(s.doc.name, 'Desk')
  assert.equal(s.groups.length, 3)
  const mesh = s.current
  s.size = 1
  s.color = 0x123456
  assert.ok(s.edit({ index: s.active, base: [0, 8, 0] }, 0, false))
  assert.equal(s.current.surface, mesh.surface)
  assert.deepEqual(s.current.pivot, mesh.pivot)
  assert.ok(s.current.build.size)
  assert.ok(groupGeometry(s.current).attributes.position.count > 36)
})

test('opt-in import and drop produce editable bits, with undo for a whole import or later conversion', async (t) => {
  const s = editor(t)
  const original = s.doc
  const file = new File([await exportModel(blank().groups)], 'Block.glb')
  s.requestOpen(file, true)
  assert.equal(s.doc, original)
  assert.equal(s.history.length, 0)
  assert.equal(s.pendingImport.file, file)
  const progress = []
  s.ui = () => {
    if (s.progress?.fraction != null) progress.push(s.progress.fraction)
  }
  await s.acceptImport(true)
  assert.equal(progress[0], 0)
  assert.equal(progress.at(-1), 1)
  assert.ok(progress.every((n, i) => !i || n >= progress[i - 1]))
  assert.equal(s.history.length, 1)
  assert.equal(s.groups[0], original.groups[0])
  assert.equal(s.size, 1)
  assert.equal(bitCount(s.current.bits), 4096)
  const hit = { index: s.active, base: [0, 0, 0] }
  s.color = 0x778899
  assert.ok(s.edit(hit, 2, false))
  assert.equal(bitAt(s.current.bits, 0, 0, 0), s.color)
  assert.ok(s.edit(hit, 1, false))
  assert.equal(bitCount(s.current.bits), 4095)
  s.undo()
  s.undo()
  s.undo()
  assert.equal(s.doc, original)
  s.requestOpen(file)
  await s.acceptImport(false)
  const mesh = s.current
  assert.ok(mesh.surface)
  await s.convertMeshes(s.active)
  assert.equal(bitCount(s.current.bits), 4096)
  s.undo()
  assert.equal(s.current, mesh)
})
test('cancel before loading or during conversion leaves the current project and history untouched', async (t) => {
  const s = editor(t),
    original = s.doc
  const file = new File([await exportModel(original.groups)], 'Block.glb')
  s.requestOpen(file)
  s.cancelImport()
  assert.equal(s.pendingImport, null)
  assert.equal(s.doc, original)
  s.requestOpen(file, true)
  s.ui = () => {
    if (s.progress?.fraction === 0 && !s.loading.signal.aborted)
      s.cancelImport()
  }
  await s.acceptImport(true)
  assert.equal(s.doc, original)
  assert.equal(s.history.length, 0)
  assert.equal(s.loading, null)
  assert.equal(s.progress, null)
  assert.match(s.message, /canceled/)
  await s.open(file)
  const mesh = s.doc
  await s.convertMeshes()
  assert.equal(s.doc, mesh)
  assert.equal(s.history.length, 1)
})
test('oversized models stay available as triangles when conversion exceeds limits', async (t) => {
  const s = editor(t)
  const scene = new Scene()
  scene.add(new Mesh(new BoxGeometry(10, 10, 10), new MeshStandardMaterial()))
  await s.open(new File([await glb(scene)], 'Large.glb'), false, true)
  assert.match(s.message, /Kept GLB as mesh/)
  assert.equal(s.current.surface.faces.length, 12)
  const doc = s.doc
  await s.convertMeshes()
  assert.equal(s.doc, doc)
  assert.equal(s.history.length, 1)
})

test('reject invalid files, external data and over-limit imports without changing the project', async (t) => {
  const s = editor(t)
  const original = s.doc
  await s.open(new File(['invalid'], 'broken.glb'))
  assert.match(s.message, /GLB import failed/)
  assert.equal(s.doc, original)
  assert.equal(s.history.length, 0)
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: '2.0' },
      buffers: [{ uri: 'https://invalid.example/model.bin' }],
    }),
  )
  const head = Buffer.alloc(20)
  ;[0x46546c67, 2, json.length + 20, json.length, 0x4e4f534a].forEach((v, i) =>
    head.writeUInt32LE(v, i * 4),
  )
  await assert.rejects(
    importGLB(await new Blob([head, json]).arrayBuffer(), 'external.glb'),
    /Embed/,
  )
  assert.throws(
    () => appendGLB({ groups: Array(256).fill(group('Existing')) }, blank()),
    /256/,
  )
})

test.beforeEach((t) => {
  // The exporter fixture writes RGBA PNGs with one unfiltered IDAT chunk.
  globalThis.self = globalThis
  globalThis.createImageBitmap = async (blob) => {
    const png = Buffer.from(await blob.arrayBuffer())
    const width = png.readUInt32BE(16),
      height = png.readUInt32BE(20)
    const rows = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
    const data = new Uint8Array(width * height * 4)
    for (let y = 0; y < height; y++) {
      const start = y * (1 + 4 * width) + 1
      data.set(rows.subarray(start, start + width * 4), y * width * 4)
    }
    return { data, width, height }
  }
  globalThis.document = {
    createElement: () => Object.assign(new OffscreenCanvas(), {
      getContext() {
        return this
      },
      drawImage(img) {
        this.image = img
      },
      getImageData() {
        return this.image
      },
    }),
  }
  t.after(() => {
    delete globalThis.document
    delete globalThis.createImageBitmap
    delete globalThis.self
  })
})

test('embedded paint texture and UVs survive a GLB and project round trip', async () => {
  const g = blank().groups[0]
  g.bits = brush(g.bits, [0, 0, 0], 4, 0xff0000, 'Paint')
  const data = await exportModel([g])
  const doc = load(save(await importGLB(data, 'paint.glb')))
  const surface = doc.groups[0].surface
  assert.equal(surface.faces.length, 12)
  assert.ok(surface.faces.every((f) => f.length === 17))
  assert.ok(surface.tiles[0].pixels.includes(0xff0000))
  assert.ok(surface.tiles[0].pixels.includes(0xe1dbd6))
  assert.ok(groupGeometry(doc.groups[0]).attributes.uv1)
})
