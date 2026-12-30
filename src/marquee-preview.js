import {
  Box3,
  Box3Helper,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from 'three'
import { geometry } from './mesh.js'

// A separate overlay keeps raycasts, exports and undo snapshots on the original mesh.
// Its parent frame is the voxel grid, so the handle always snaps in local bits.
export class MarqueePreview extends Group {
  constructor() {
    super()
    this.handle = new Group()
    this.add(this.handle)
    this.tint = new MeshBasicMaterial({
      color: 0x77e4ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      depthTest: false,
      fog: false,
    })
    this.outline = new Box3Helper(new Box3(), 0x81ecff)
    this.outline.material.depthTest = false
    this.outline.material.depthWrite = false
    this.outline.material.transparent = true
    this.outline.renderOrder = 14
    this.handle.add(this.outline)
  }
  sync(selection, frame, ctl) {
    this.visible = !!selection
    if (selection !== this.selection) {
      this.selection = selection
      if (this.highlight) {
        this.highlight.removeFromParent()
        this.highlight.geometry.dispose()
        this.highlight = null
      }
      if (!selection) return
      this.highlight = new Mesh(geometry(selection.bits, true), this.tint)
      this.highlight.renderOrder = 13
      this.highlight.position.fromArray(selection.center).negate()
      this.handle.add(this.highlight)
      this.outline.box.setFromCenterAndSize(
        new Vector3(),
        new Vector3(...selection.extent),
      )
    }
    if (!selection) return
    frame.decompose(this.position, this.quaternion, this.scale)
    this.place()
    if (selection.action === 'move' && ctl) {
      ctl.setMode('translate')
      ctl.setSpace('local')
      ctl.enabled = true
      ctl.attach(this.handle)
    }
  }
  place() {
    const { center, offset } = this.selection
    this.handle.position.fromArray(center).add(new Vector3(...offset))
  }
  snap() {
    const { center } = this.selection
    this.selection.offset = this.handle.position
      .clone()
      .sub(new Vector3(...center))
      .round()
      .toArray()
    this.place()
  }
}
