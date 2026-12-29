import * as T from 'three'

const smooth = (x) => T.MathUtils.smoothstep(x, 0, 1)

// Reuse the actual held wedge and the HUD lights. The model turns in the
// target group's local axes before the camera orientation is applied.
export class RotationPreview extends T.Group {
  constructor(wedges) {
    super()
    this.visible = false
    this.wedges = wedges
    this.from = new T.Quaternion()
    this.to = new T.Quaternion()
    this.back = new T.Mesh(
      new T.CircleGeometry(1, 64),
      new T.MeshBasicMaterial({
        color: 0x171624,
        transparent: true,
        depthWrite: false,
      }),
    )
    this.back.position.z = -1
    this.pivot = new T.Group()
    this.model = new T.Mesh(
      wedges[0],
      new T.MeshLambertMaterial({
        color: 0xffebda,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
    )
    this.edges = new T.LineSegments(
      new T.EdgesGeometry(wedges[0]),
      new T.LineBasicMaterial({
        color: 0x211c29,
        transparent: true,
      }),
    )
    this.back.renderOrder = 1
    this.model.renderOrder = 2
    this.edges.renderOrder = 3
    this.model.add(this.edges)
    this.pivot.add(this.model)
    this.add(this.back, this.pivot)
  }

  turn(before, after, axis, now = performance.now()) {
    this.update(now)
    if (!this.visible || this.direction !== before) {
      this.model.geometry = this.wedges[before]
      this.edges.geometry.dispose()
      this.edges.geometry = new T.EdgesGeometry(this.model.geometry)
      this.to.identity()
      this.model.quaternion.identity()
      this.model.material.opacity = 0
    }
    this.direction = after
    this.visible = true
    this.start = now
    this.alpha = this.model.material.opacity
    this.from.copy(this.model.quaternion)
    const angle = axis === 1 ? -Math.PI / 2 : Math.PI / 2
    const normal = new T.Vector3().setComponent(axis, 1)
    this.to.premultiply(new T.Quaternion().setFromAxisAngle(normal, angle))
    this.update(now)
  }

  update(now) {
    if (!this.visible) return false
    const ms = Math.max(0, now - this.start)
    this.model.quaternion.slerpQuaternions(this.from, this.to, smooth(ms / 235))
    const opacity =
      (this.alpha + (1 - this.alpha) * smooth(ms / 45)) *
      smooth((300 - ms) / 75)
    this.back.material.opacity = opacity * 0.68
    this.model.material.opacity = this.edges.material.opacity = opacity
    this.visible = ms < 300
    return true // Clear the last frame as well.
  }
}
