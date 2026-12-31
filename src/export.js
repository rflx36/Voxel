import { Scene, Group, Mesh, MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { hierarchy } from './hierarchy.js'
import { checker } from './checker.js'
import { quat, hasGeometry } from './project.js'
import { BITS_PER_METER } from './mesh.js'
import { groupGeometry } from './surface.js'
import { paintMap } from './paint.js'
import { cleanAtlas } from './clean-uv.js'

// Preserve the pivot as the mesh node origin, including after Blender import.
export async function exportModel(groups, geometryFor, mode = 'glb') {
  const checked = mode === true || mode === 'checker'
  const clean = mode === 'glb' || mode === 'clean'
  const sources = [],
    targets = []
  const scene = new Scene()
  const material = new MeshStandardMaterial({
    vertexColors: !checked && !clean,
    map: checked ? checker : null,
    roughness: 0.85,
  })
  const nodes = []
  try {
    const { order, visible } = hierarchy(groups)
    // Retain empty parents only when a visible exported descendant needs them.
    const included = new Set()
    for (const i of order.slice().reverse()) {
      const g = groups[i]
      if (!visible[i]) continue
      if (hasGeometry(g)) included.add(i)
      if (included.has(i) && g.parent != null) included.add(g.parent)
    }
    for (const i of order) {
      if (!included.has(i)) continue
      const g = groups[i]
      const node = (nodes[i] = makeNode(g, i))
      node.name = g.name
      node.position.fromArray(g.position).divideScalar(BITS_PER_METER)
      node.quaternion.copy(quat(g))
      ;(nodes[g.parent] ?? scene).add(node)
    }
    function makeNode(g, i) {
      if (!hasGeometry(g)) return new Group()
      // Never inherit an unoptimized mesh from a preview or a third-party caller.
      const preview = geometryFor?.(i)
      const source = preview?.userData.optimized ? preview : groupGeometry(g)
      const local = source.clone()
      local.userData = {}
      const paint = checked || clean ? null : paintMap(source)
      if (clean) {
        // Project in the original bit grid, before pivot translation and scaling.
        sources.push({ attributes: source.attributes, paint: source.paint })
        targets.push(local)
      }
      let mat = material
      if (paint) {
        // Use the primary UV set for broad GLB importer compatibility.
        local.setAttribute('uv', local.getAttribute('uv1'))
        mat = material.clone()
        mat.vertexColors = false
        mat.map = paint.clone()
        mat.map.channel = 0
      }
      local.deleteAttribute('uv1')
      if (checked || clean || paint) local.deleteAttribute('color')
      else local.deleteAttribute('uv')
      if (source !== preview) source.dispose()
      local.translate(...g.pivot.map((x) => -x))
      const scale = 1 / BITS_PER_METER
      local.scale(scale, scale, scale)
      return new Mesh(local, mat)
    }
    if (!scene.children.length) return null
    if (clean) {
      const { map, uvs } = cleanAtlas(sources)
      material.map = map
      targets.forEach((mesh, i) => mesh.setAttribute('uv', uvs[i]))
    }
    scene.updateMatrixWorld(true)
    return await new GLTFExporter().parseAsync(scene, {
      binary: true,
      trs: true,
    })
  } finally {
    for (const mesh of nodes) {
      if (!mesh?.isMesh) continue
      mesh.geometry.dispose()
      if (mesh.material !== material) {
        mesh.material.map.dispose()
        mesh.material.dispose()
      }
    }
    if (clean) material.map?.dispose()
    material.dispose()
  }
}
