import { Scene, Mesh, MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { checker } from './checker.js'
import { quat } from './project.js'
import { BLOCK } from './mesh.js'
import { groupGeometry } from './surface.js'
import { paintMap } from './paint.js'

// Preserve the pivot as the mesh node origin, including after Blender import.
export async function exportModel(groups, geometryFor, checked = false) {
  const scene = new Scene()
  const material = new MeshStandardMaterial({
    vertexColors: !checked,
    map: checked ? checker : null,
    roughness: 0.85,
  })
  try {
    groups.forEach((g, i) => {
      if (
        !g.visible ||
        (!g.build?.size && (!g.bits.size || g.surface?.faces.length === 0))
      )
        return
      // Never inherit an unoptimized mesh from a preview or a third-party caller.
      const preview = geometryFor?.(i)
      const source = preview?.userData.optimized ? preview : groupGeometry(g)
      const local = source.clone()
      local.userData = {}
      const paint = checked ? null : paintMap(source)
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
      if (checked || paint) local.deleteAttribute('color')
      else local.deleteAttribute('uv')
      if (source !== preview) source.dispose()
      local.translate(...g.pivot.map((x) => -x))
      local.scale(1 / BLOCK, 1 / BLOCK, 1 / BLOCK)
      const mesh = new Mesh(local, mat)
      mesh.name = g.name
      mesh.position.fromArray(g.position).divideScalar(BLOCK)
      mesh.quaternion.copy(quat(g))
      scene.add(mesh)
    })
    if (!scene.children.length) return null
    scene.updateMatrixWorld(true)
    return await new GLTFExporter().parseAsync(scene, {
      binary: true,
      trs: true,
    })
  } finally {
    for (const mesh of scene.children) {
      mesh.geometry.dispose()
      if (mesh.material !== material) {
        mesh.material.map.dispose()
        mesh.material.dispose()
      }
    }
    material.dispose()
  }
}
