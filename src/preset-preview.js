import * as T from 'three'
import { quat } from './hierarchy.js'
import { groupGeometry } from './surface.js'
import { paintedMaterial } from './paint.js'
import { placePreset } from './presets.js'

const solid = new T.MeshLambertMaterial({
  vertexColors: true,
  side: T.DoubleSide,
})
const ghost = new T.MeshBasicMaterial({
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  side: T.DoubleSide,
  vertexColors: true,
  fog: false,
})
export function modelFor(groups, outline) {
  const nodes = []
  groups.forEach((g, i) => {
    const node = new T.Group()
    nodes.push(node)
    if (i) {
      nodes[g.parent].add(node)
      node.visible = g.visible
      node.position.fromArray(g.position)
      node.quaternion.copy(quat(g))
    }
    const geometry = groupGeometry(g)
    const mesh = new T.Mesh(
      geometry,
      paintedMaterial(geometry, outline ? ghost : solid),
    )
    mesh.position.fromArray(g.pivot).negate()
    node.add(mesh)
    if (outline) {
      const edges = new T.LineSegments(
        new T.EdgesGeometry(geometry, 20),
        outline,
      )
      edges.renderOrder = 5
      mesh.add(edges)
    }
  })
  return nodes[0]
}
export function disposeModel(model) {
  model?.traverse((o) => o.geometry?.dispose())
}

export class PresetPreview extends T.Group {
  line = new T.LineBasicMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    fog: false,
  })
  reset() {
    this.visible = false
    if (!this.model) return
    disposeModel(this.model)
    this.clear()
    this.model = this.entry = this.check = null
  }
  show(s, pose) {
    if (!pose) return
    if (this.entry !== s.preset) {
      this.reset()
      this.model = modelFor(s.preset.groups, this.line)
      this.add(this.model)
      this.entry = s.preset
    }
    this.visible = true
    this.position.copy(pose.world)
    this.quaternion.copy(pose.worldRotation)
    const c = this.check
    if (
      c &&
      c.groups === s.groups &&
      c.mode === s.presetPolicy &&
      c.pose.index === pose.index &&
      c.pose.origin.equals(pose.origin) &&
      c.pose.q.equals(pose.q)
    )
      return
    this.check = { groups: s.groups, mode: s.presetPolicy, pose }
    try {
      placePreset(s.groups, s.preset, pose, s.presetPolicy, false)
      this.line.color.setHex(0x47ff92)
    } catch {
      this.line.color.setHex(0xff3456)
    }
  }
}
