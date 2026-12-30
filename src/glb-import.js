import { Color, LoadingManager, Matrix4, Vector2, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { degrees } from './hierarchy.js'
import { BITS_PER_METER } from './mesh.js'
import { group } from './project.js'
import { sideTriangle, validSurface } from './surface.js'

const label = (text, fallback) => (text?.trim() || fallback).slice(0, 100)
const invalid = 'Choose a valid GLB 2.0 file with embedded data.'

// Check the container before the loader can resolve any resource URLs.
function checkContainer(buffer) {
  const view = new DataView(buffer)
  const word = (offset) => view.getUint32(offset, true)
  if (
    buffer.byteLength < 20 ||
    word(0) !== 0x46546c67 ||
    word(4) !== 2 ||
    word(8) !== buffer.byteLength ||
    word(16) !== 0x4e4f534a ||
    word(12) > buffer.byteLength - 20
  )
    throw Error(invalid)
  const data = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 20, word(12))),
  )
  if (data.asset?.version !== '2.0') throw Error(invalid)
  for (const entry of [...(data.buffers ?? []), ...(data.images ?? [])])
    if (entry.uri != null && !/^data:/i.test(entry.uri))
      throw Error('Embed all buffers and images in the GLB before importing.')
  if (
    data.extensionsRequired?.some((name) =>
      [
        'KHR_draco_mesh_compression',
        'EXT_meshopt_compression',
        'KHR_texture_basisu',
      ].includes(name),
    )
  )
    throw Error('Export the GLB without Draco, Meshopt or KTX2 compression.')
}

// Voxel paint tiles use top-down pixel coordinates and opaque sRGB colors.
function paintTile(material, budget) {
  const { image } = material.map
  const scale = Math.min(1, 1024 / Math.max(image.width, image.height))
  const w = Math.max(1, Math.round(image.width * scale))
  const h = Math.max(1, Math.round(image.height * scale))
  if ((budget.pixels += w * h) > 16777216)
    throw Error('Reduce the embedded textures before importing.')
  // Saved projects serialize each group's tile even when materials are shared.
  if (budget.tiles.has(material)) return budget.tiles.get(material)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)
  const pixels = new Array(w * h)
  const c = new Color()
  for (let i = 0; i < pixels.length; i++) {
    const p = i * 4
    const rgb = (data[p] << 16) | (data[p + 1] << 8) | data[p + 2]
    pixels[i] = c.setHex(rgb).multiply(material.color).getHex()
  }
  const tile = { w, h, pixels }
  budget.tiles.set(material, tile)
  return tile
}

function readMesh(mesh, transform, budget) {
  const { geometry, material } = mesh
  const { position, color } = geometry.attributes
  const count = geometry.index?.count ?? position.count
  const instances = mesh.isInstancedMesh ? mesh.count : 1
  if (count % 3) throw Error(invalid)
  if ((budget.triangles += (count / 3) * instances) > 500000)
    throw Error('Reduce the GLB to 500,000 triangles or fewer.')
  const map = material.map
  const uv = map && geometry.attributes[map.channel ? 'uv' + map.channel : 'uv']
  const tile = uv && paintTile(material, budget)
  if (tile) map.updateMatrix()
  const points = [],
    faces = [],
    ids = new Map()
  const p = new Vector3(),
    tex = new Vector2(),
    tint = new Color(),
    temp = new Color()
  const matrix = new Matrix4()
  for (let instance = 0; instance < instances; instance++) {
    if (mesh.isInstancedMesh) {
      mesh.getMatrixAt(instance, matrix)
      matrix.premultiply(transform)
    } else matrix.copy(transform)
    const flip = matrix.determinant() < 0
    const indices = new Map()
    const point = (id) => {
      if (indices.has(id)) return indices.get(id)
      mesh
        .getVertexPosition(id, p)
        .applyMatrix4(matrix)
        .multiplyScalar(BITS_PER_METER)
      // Join coincident corners across GLB normal and UV seams for component editing.
      const key = p.toArray().join()
      if (!ids.has(key)) ids.set(key, points.push(p.toArray()) - 1)
      const index = ids.get(key)
      indices.set(id, index)
      return index
    }
    const at = (i) => (geometry.index ? geometry.index.getX(i) : i)
    for (let i = 0; i < count; i += 3) {
      const corners = [at(i), at(i + (flip ? 2 : 1)), at(i + (flip ? 1 : 2))]
      const [a, b, c] = corners.map(point)
      if (a === b || b === c || c === a) continue
      tint.copy(material.color)
      if (color) {
        temp.setRGB(0, 0, 0)
        for (const id of corners) {
          temp.r += color.getX(id) / 3
          temp.g += color.getY(id) / 3
          temp.b += color.getZ(id) / 3
        }
        tint.multiply(temp)
      }
      const face = sideTriangle(points, a, b, c, tint.getHex())
      if (tile) {
        const coords = []
        for (const id of corners) {
          tex.fromBufferAttribute(uv, id)
          map.transformUv(tex)
          coords.push(tex.x * tile.w, tex.y * tile.h)
        }
        const mid = (i, n) =>
          Math.min(
            n - 1,
            Math.floor((coords[i] + coords[i + 2] + coords[i + 4]) / 3),
          )
        face[3] = tile.pixels[mid(0, tile.w) + tile.w * mid(1, tile.h)]
        face.push(0, ...coords)
      }
      faces.push(face)
    }
  }
  const surface = tile ? { points, faces, tiles: [tile] } : { points, faces }
  if (!validSurface(surface))
    throw Error('Invalid GLB geometry or texture coordinates.')
  return surface
}

function convert(scene, name) {
  scene.updateMatrixWorld(true)
  const groups = []
  const budget = { triangles: 0, pixels: 0, tiles: new Map() }
  const included = new Set()
  scene.traverse((node) => {
    if (node.isMesh && node.geometry.attributes.position)
      for (let p = node; p && p !== scene && !included.has(p); p = p.parent)
        included.add(p)
  })
  if (included.size > 256)
    throw Error('A project can contain up to 256 mesh groups.')
  // Keep node origins and rotations as editable pivots. Carry scale and shear
  // down to child translations and bake their remaining effect into vertices.
  function visit(node, parent, carry) {
    if (!included.has(node)) return
    const matrix = new Matrix4().multiplyMatrices(carry, node.matrix)
    const g = group(
      label(node.userData.name || node.name, 'Group ' + (groups.length + 1)),
    )
    g.position = new Vector3()
      .setFromMatrixPosition(matrix)
      .multiplyScalar(BITS_PER_METER)
      .toArray()
    const rotation = node.quaternion.clone().normalize()
    g.rotation = degrees(rotation)
    if (
      [...g.position, ...g.rotation].some(
        (v) => !Number.isFinite(v) || Math.abs(v) >= 1e7,
      )
    )
      throw Error('GLB transform outside the project range.')
    if (parent != null) g.parent = parent
    matrix
      .setPosition(0, 0, 0)
      .premultiply(new Matrix4().makeRotationFromQuaternion(rotation.invert()))
    if (node.isMesh) g.surface = readMesh(node, matrix, budget)
    const index = groups.push(g) - 1
    for (const child of node.children) visit(child, index, matrix)
  }
  for (const root of scene.children) visit(root, null, new Matrix4())
  const active = groups.findIndex((g) => g.surface?.faces.length)
  if (active < 0) throw Error('This GLB contains no editable triangles.')
  return {
    name: label(name.replace(/\.glb$/i, ''), 'Imported model'),
    groups,
    active,
  }
}

export async function importGLB(buffer, name) {
  checkContainer(buffer)
  const manager = new LoadingManager()
  manager.setURLModifier((url) => {
    if (!/^(blob|data):/i.test(url)) throw Error(invalid)
    return url
  })
  const gltf = await new GLTFLoader(manager).parseAsync(buffer, '')
  try {
    return convert(gltf.scene, name)
  } finally {
    const images = new Set()
    for (const scene of gltf.scenes)
      scene.traverse((node) => {
        node.geometry?.dispose()
        if (!node.material) return
        for (const item of Object.values(node.material)) {
          if (!item?.isTexture) continue
          images.add(item.image)
          item.dispose()
        }
        node.material.dispose()
      })
    for (const image of images) image?.close?.()
  }
}

// Multiple roots get a common handle only when adding to an existing scene.
export function appendGLB(doc, model) {
  const first = doc.groups.length
  const wrap = model.groups.filter((g) => g.parent == null).length > 1
  const offset = first + Number(wrap)
  if (offset + model.groups.length > 256)
    throw Error('Import would exceed the 256 group limit.')
  const groups = doc.groups.slice()
  if (wrap) groups.push(group(model.name))
  for (const g of model.groups) {
    if (g.parent != null) groups.push({ ...g, parent: offset + g.parent })
    else groups.push(wrap ? { ...g, parent: first } : g)
  }
  return { ...doc, groups, active: first }
}
