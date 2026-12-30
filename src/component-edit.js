import * as T from 'three'
import { paintedMaterial } from './paint.js'
import { BLOCK } from './mesh.js'
import {
  readSurface,
  surfaceGeometry,
  selectedVertices,
  edges,
  edgeKey,
  faceNormal,
  region,
  snap,
  rotation,
  transformSurface,
} from './surface.js'

const V = T.Vector3
const vec = (p) => new V(...p)
const zero = () => [0, 0, 0]
const highlight = 0xffae46
const axisColors = [0xff7185, 0x64e3b0, 0x73afff]
function overlay(type, positions, mat) {
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const obj = new type(geom, mat)
  obj.renderOrder = 16
  return obj
}
const lines = new T.LineBasicMaterial({
  color: 0x2d202d,
  transparent: true,
  opacity: 0.74,
  depthWrite: false,
})
const dots = new T.PointsMaterial({
  color: 0xfff0f5,
  size: 7,
  sizeAttenuation: false,
  transparent: true,
  depthWrite: false,
})
const activeDots = new T.PointsMaterial({
  color: highlight,
  size: 11,
  sizeAttenuation: false,
  transparent: true,
  depthTest: false,
  depthWrite: false,
})
const faceTint = new T.MeshBasicMaterial({
  color: highlight,
  side: T.DoubleSide,
  transparent: true,
  opacity: 0.53,
  depthTest: false,
  depthWrite: false,
})
const activeLines = new T.LineBasicMaterial({
  color: highlight,
  transparent: true,
  depthTest: false,
  depthWrite: false,
})

// The edit gizmo is a child of a local frame, outside the exported geometry.
export class ComponentEdit {
  kind = ''
  selection = []
  op = 'Move'
  step = 1
  pivot = zero()
  basis = zero()
  frame = new T.Group()
  mark = new T.Group()
  handle = new T.Object3D()
  revision = 0
  constructor(view) {
    this.view = view
    this.s = view.s
    view.scene.add(this.frame)
    this.frame.matrixAutoUpdate = false
    this.frame.add(this.mark, this.handle)
  }
  get mesh() {
    return this.view.objects[this.s.active]?.children[0]
  }
  get enabled() {
    return !!this.kind && !this.s.fly
  }
  setKind(kind) {
    const s = this.s
    s.from = null
    s.selection = null
    this.kind = kind === this.kind ? '' : kind
    s.menu = ''
    this.clear()
    this.view.pressed = null
    s.refresh()
  }
  clear() {
    this.selection = []
    this.basis = zero()
    this.op = 'Move'
    this.drag = null
    this.revision++
  }
  setOp(op) {
    this.op = op
    this.revision++
    this.s.refresh()
  }
  sizeBy(d) {
    this.step = T.MathUtils.clamp(this.step * 2 ** d, 1, BLOCK)
    this.pivot = this.pivot.map((v) => snap(v, this.step))
    this.revision++
    this.s.refresh()
  }
  center() {
    const ids = selectedVertices(this.source, this.kind, this.selection)
    if (!ids.length) return
    const bounds = new T.Box3()
    for (const id of ids) bounds.expandByPoint(vec(this.source.points[id]))
    this.pivot = bounds
      .getCenter(new V())
      .toArray()
      .map((v) => snap(v, this.step))
  }
  sync() {
    const { ctl } = this.view
    const g = this.s.current,
      m = this.mesh
    this.frame.visible = this.enabled && this.s.shown && !g.locked
    if (!this.frame.visible) {
      if (!this.source) return
      this.clear()
      for (const obj of this.mark.children) obj.geometry.dispose()
      this.mark.clear()
      this.current = null
      this.geometry = null
      this.source = null
      return
    }
    if (this.current !== g || this.geometry !== m.geometry) {
      this.clear()
      this.source = g.surface && !g.build ? g.surface : readSurface(m.geometry)
      this.current = g
      this.geometry = m.geometry
    }
    this.frame.matrix.copy(m.matrixWorld)
    this.frame.matrixWorldNeedsUpdate = true
    this.frame.updateMatrixWorld(true)
    this.drawMarkers(this.source)
    if (!this.selection.length) return
    this.handle.position.fromArray(this.pivot)
    this.handle.quaternion.copy(rotation(this.basis))
    this.handle.updateMatrixWorld(true)
    ctl.enabled = true
    ctl.setSpace('local')
    ctl.setMode(this.op === 'Rotate' ? 'rotate' : 'translate')
    ctl.setRotationSnap(Math.PI / 12)
    ctl.setSize(0.72)
    ctl.attach(this.handle)
  }
  drawMarkers(surface) {
    for (const obj of this.mark.children) obj.geometry.dispose()
    this.mark.clear()
    const { points, faces } = surface
    const flat = (ids) => ids.flatMap((i) => points[i])
    if (this.kind === 'Vertex')
      this.mark.add(overlay(T.Points, points.flat(), dots))
    if (this.kind === 'Edge' || this.kind === 'Face') {
      const positions = []
      for (const f of faces)
        for (const [a, b] of edges(f))
          positions.push(...points[a], ...points[b])
      this.mark.add(overlay(T.LineSegments, positions, lines))
    }
    if (!this.selection.length) return
    if (this.kind === 'Face') {
      const ids = this.selection.flatMap((i) => faces[i].slice(0, 3))
      this.mark.add(overlay(T.Mesh, flat(ids), faceTint))
    }
    if (this.kind === 'Edge') {
      const ids = this.selection.flatMap((v) => v.split(':').map(Number))
      this.mark.add(overlay(T.LineSegments, flat(ids), activeLines))
    }
    const selected = selectedVertices(surface, this.kind, this.selection)
    this.mark.add(overlay(T.Points, flat(selected), activeDots))
    if (this.op === 'Pivot') {
      for (let i = 0; i < 3; i++) {
        const to = new V()
          .setComponent(i, this.step * 2)
          .applyQuaternion(rotation(this.basis))
          .add(vec(this.pivot))
        const mat = (this.axisMats ??= axisColors.map(
          (color) =>
            new T.LineBasicMaterial({
              color,
              transparent: true,
              depthTest: false,
            }),
        ))
        this.mark.add(
          overlay(T.LineSegments, [...this.pivot, ...to.toArray()], mat[i]),
        )
      }
    }
  }
  pick(e, whole = false) {
    if (!this.enabled) return
    const { cam, canvas, ray, objects } = this.view
    const rect = canvas.getBoundingClientRect()
    const xy = new T.Vector2(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
    )
    ray.setFromCamera(xy, cam)
    const targets = (
      this.s.focused ? this.view.branch() : objects.filter((o) => o.visible)
    ).map((o) => o.children[0])
    let hit = ray.intersectObjects(targets, false)[0]
    if (this.view.ruler?.blocks(ray, hit?.distance)) return
    // Allow clicks on the outside half of a vertex marker or silhouette edge.
    if (!hit && this.kind !== 'Face') {
      for (const [x, y] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        ray.setFromCamera(
          new T.Vector2(
            xy.x + (8 * x) / rect.width,
            xy.y + (8 * y) / rect.height,
          ),
          cam,
        )
        hit = ray.intersectObjects(targets, false)[0]
        if (hit) break
      }
    }
    if (!hit) {
      this.clear()
      this.s.refresh()
      return
    }
    const index = hit.object.userData.index
    if (this.s.groups[index].locked) {
      this.s.toast('Unlock this group to edit it')
      return
    }
    if (this.s.active !== index) this.s.choose(index)
    const id = hit.faceIndex,
      f = this.source.faces[id]
    const project = (i) => {
      const p = vec(this.source.points[i])
        .applyMatrix4(hit.object.matrixWorld)
        .project(cam)
      return new V((p.x - xy.x) * rect.width, (p.y - xy.y) * rect.height, 0)
    }
    let ids
    if (this.kind === 'Vertex') {
      const verts = f.slice(0, 3)
      ids = [
        verts.sort((a, b) => project(a).lengthSq() - project(b).lengthSq())[0],
      ]
    } else if (this.kind === 'Edge') {
      const dist = ([a, b]) =>
        new T.Line3(project(a), project(b))
          .closestPointToPoint(new V(), true, new V())
          .lengthSq()
      ids = [edgeKey(...edges(f).sort((a, b) => dist(a) - dist(b))[0])]
    } else ids = whole ? region(this.source, id) : [id]
    if (e.shiftKey && !whole) {
      const selected = new Set(this.selection)
      for (const i of ids) if (!selected.delete(i)) selected.add(i)
      this.selection = [...selected]
    } else this.selection = ids
    this.basis = zero()
    this.center()
    this.revision++
    this.s.refresh()
  }
  expand() {
    if (!this.selection.length || this.kind !== 'Face') return
    this.selection = region(this.source, this.selection[0])
    this.center()
    this.revision++
    this.s.refresh()
  }
  start() {
    this.drag = {
      point: this.pivot.slice(),
      basis: this.basis.slice(),
      delta: zero(),
    }
  }
  preview() {
    if (!this.drag || this.s.current.locked) return
    const { handle, drag, step } = this
    if (this.op === 'Rotate') {
      const q = rotation(drag.basis).invert().multiply(handle.quaternion)
      drag.delta = new T.Euler()
        .setFromQuaternion(q)
        .toArray()
        .slice(0, 3)
        .map((v) => snap(T.MathUtils.radToDeg(v), 15))
    } else {
      drag.delta = handle.position
        .toArray()
        .map((v, i) => snap(v - drag.point[i], step))
      handle.position.copy(vec(drag.point).add(vec(drag.delta)))
    }
    if (this.op === 'Pivot') return
    const result = this.transform(drag.delta)
    const m = this.mesh
    if (m.geometry !== this.geometry) m.geometry.dispose()
    m.geometry =
      result === this.source ? this.geometry : surfaceGeometry(result)
    m.children[0].geometry = m.geometry
    m.material = paintedMaterial(m.geometry, m.baseMaterial)
    this.drawMarkers(result)
  }
  finish() {
    const drag = this.drag
    if (!drag) return
    this.drag = null
    const m = this.mesh
    if (m.geometry !== this.geometry) m.geometry.dispose()
    m.geometry = this.geometry
    m.children[0].geometry = this.geometry
    m.material = paintedMaterial(m.geometry, m.baseMaterial)
    if (this.op === 'Pivot')
      this.setPivot(
        drag.point.map((v, i) => v + drag.delta[i]),
        drag.basis,
      )
    else this.apply(drag.delta)
  }
  setPivot(point, basis) {
    if (
      ![...point, ...basis].every(
        (v) => Number.isFinite(v) && Math.abs(v) <= 1e7,
      )
    )
      return
    this.pivot = point.map((v) => snap(v, this.step))
    this.basis = basis.map((v) => snap(v, 15))
    this.revision++
    this.s.refresh()
  }
  transform(delta) {
    if (this.op !== 'Delete' && delta.every((v) => !v)) return this.source
    return transformSurface(
      this.source,
      this.kind,
      this.selection,
      this.op,
      delta,
      this.pivot,
      this.basis,
      this.step,
    )
  }
  extrude(distance) {
    const n = faceNormal(this.source, this.selection[0])
    this.apply(
      n
        .multiplyScalar(distance / Math.max(...n.toArray().map(Math.abs)))
        .toArray(),
    )
  }
  apply(delta) {
    if (!this.selection.length || this.s.current.locked) return
    const surface = this.transform(delta)
    if (surface === this.source) {
      this.s.refresh()
      if (delta.some(Boolean))
        this.s.toast('No change. Try a smaller step or a different direction.')
      return
    }
    const keep = this.op === 'Delete' ? [] : this.selection
    const { op, pivot, basis } = this
    // The edited selection used the complete displayed geometry, including new voxels.
    this.s.update({ surface, build: undefined })
    this.selection = keep
    this.op = op === 'Delete' ? 'Move' : op
    this.basis = basis
    if (op === 'Rotate') this.pivot = pivot
    else this.center()
    this.s.refresh()
  }
  remove() {
    if (this.kind !== 'Face' || !this.selection.length) return
    this.op = 'Delete'
    this.apply(zero())
  }
}
