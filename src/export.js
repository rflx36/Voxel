import { Scene, Mesh, MeshStandardMaterial } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { checker } from './checker.js'
import { quat } from './project.js'
import { BLOCK, geometry } from './mesh.js'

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
      const preview = geometryFor(i)
      const local =
        !checked && !g.surface && preview.userData.mergedColors
          ? geometry(g.bits)
          : preview.clone()
      delete local.userData.mergedColors
      // glTF readers multiply vertex colors into the texture even if the
      // source material ignores them. Keep the checker pure black and white.
      if (checked) local.deleteAttribute('color')
      else local.deleteAttribute('uv')
      local.translate(...g.pivot.map((x) => -x))
      local.scale(1 / BLOCK, 1 / BLOCK, 1 / BLOCK)
      const mesh = new Mesh(local, material)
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
    for (const mesh of scene.children) mesh.geometry.dispose()
    material.dispose()
  }
}
