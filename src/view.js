import { poseFor } from './presets.js'
import { PresetPreview } from './preset-preview.js'
import { MarqueePreview } from './marquee-preview.js'
import { FillPreview, fillCorner } from './fill.js'
import { ComponentEdit } from './component-edit.js'
import { paintedMaterial } from './paint.js'
import { groupGeometry } from './surface.js'
import * as T from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { BLOCK, BITS_PER_STUD, STUDS_PER_METER } from './mesh.js'
import { BrushOutline } from './outline.js'
import { CHECKER, checker, CLAY_WIRE } from './checker.js'
import { FaceGrid } from './face-grid.js'
import { AvatarRuler } from './avatar-ruler.js'
import { Daylight } from './daylight.js'
import { surfaceHit } from './placement.js'
import { inBranch } from './hierarchy.js'
import { vec, quat, hasGeometry } from './project.js'
import { maxDiameter, profiles } from './cylinder.js'
import { HeldItem } from './held-item.js'

const V = T.Vector3,
  clamp = T.MathUtils.clamp
const modes = [
  new T.MeshLambertMaterial({ map: checker }),
  new T.MeshLambertMaterial({ vertexColors: true }),
  new T.MeshBasicMaterial({ vertexColors: true }),
  new T.MeshLambertMaterial({ color: 0xe5deda }),
  new T.MeshBasicMaterial({ wireframe: true, color: 0xffc2d1 }),
  new T.MeshLambertMaterial({
    color: 0xe5deda,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  }),
]
const blackWire = new T.MeshBasicMaterial({
  wireframe: true,
  color: 0x000000,
  depthWrite: false,
})
const slotOrder = [0, 8, 9, 10, 11, 12, 13, 1, 2, 3, 4, 5, 6, 7]

// Flight holds a steady pace after focusing. Orbit navigation also respects
// camera distance. Both scale all three axes by the current brush size.
export function movementSpeed(distance, fly, size) {
  return (fly ? 6 : clamp((distance * 0.48) / BLOCK, 0.5, 7)) * size
}

// The Move handles use world axes. Snap only dragged axes, then convert
// the pivot back to the local frame, including any rotated ancestors.
export function snapMove(object, axis) {
  const world = object.parent.localToWorld(object.position.clone())
  for (const key of 'XYZ') {
    if (axis.includes(key)) {
      const coord = key.toLowerCase()
      world[coord] = Math.round(world[coord])
    }
  }
  object.position.copy(object.parent.worldToLocal(world))
}

// Anchor changes the pivot frame. Counter-move the mesh and direct children
// so the entire branch stays still during the drag, including C transitions.
export function previewTranslation(view) {
  const { s, freeMove } = view
  const { object, axis } = view.ctl
  object.position.copy(freeMove)
  if (axis && (s.tool === 5 ? s.moveSnapping : s.precision))
    snapMove(object, axis)
  if (s.tool !== 7) return
  const g = s.current
  const delta = object.position
    .clone()
    .sub(vec(g.position))
    .applyQuaternion(object.quaternion.clone().invert())
  object.children[0].position.copy(vec(g.pivot).add(delta)).negate()
  for (const j of s.tree.children[s.active])
    view.objects[j].position.fromArray(s.groups[j].position).sub(delta)
}

export function clickTool(s, button, altKey) {
  if (button === 1) return 4
  if (altKey && button === 0) return 3
  if (!s.fly) return s.tool
  if (button === 2) return 1
  return s.tool === 1 ? 0 : s.tool
}

// Only arm an edge when moving toward it. Reversing even one pixel stops it.
function edgeDirection(pos, length, delta, previous = 0) {
  const direction = pos < 18 ? -1 : pos >= length - 18 ? 1 : 0
  if (!delta) return direction === previous ? previous : 0
  return Math.sign(delta) === direction ? direction : 0
}

function aimRay({ s, cam, canvas, ray }, e) {
  const rect = canvas.getBoundingClientRect()
  const xy =
    s.fly || !e
      ? new T.Vector2()
      : new T.Vector2(
          (2 * (e.clientX - rect.left)) / rect.width - 1,
          1 - (2 * (e.clientY - rect.top)) / rect.height,
        )
  ray.setFromCamera(xy, cam)
  return ray
}

function gridPlane() {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      radius: { value: 200 },
      center: { value: new V() },
      interval: { value: BLOCK },
      majorStep: { value: 5 },
    },
    vertexShader: `varying vec3 pt;
    void main(){pt=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(pt,1.);}`,
    fragmentShader: `varying vec3 pt;
    uniform vec3 center;
    uniform float radius,interval,majorStep;
    float line(vec2 p){
      vec2 w=max(fwidth(p),vec2(.00001));
      vec2 d=abs(fract(p-.5)-.5)/w;
      return max(0.,1.-min(d.x,d.y))*(1.-smoothstep(.35,1.,max(w.x,w.y)));
    }
    void main(){
      vec2 uv=pt.xz/interval;
      float a=(line(uv)*.115+line(uv/majorStep)*.075)*(1.-smoothstep(.07,1.,distance(pt.xz,center.xz)/radius));
      gl_FragColor=vec4(.70,.74,.83,a);
    }`,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
  plane.rotation.x = -Math.PI / 2
  return plane
}
const ghost = new T.MeshBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.17,
  depthWrite: false,
})
const checkerGhost = ghost.clone()
checkerGhost.vertexColors = false
checkerGhost.map = checker

export class View {
  objects = []
  scene = new T.Scene()
  cam = new T.PerspectiveCamera(65, 1, 0.1, 50000)
  target = new V()
  distance = 200
  yaw = 0.48
  pitch = -0.22
  keys = new Set()
  dirty = true
  ray = new T.Raycaster()
  grid = gridPlane()
  faceGrid = new FaceGrid()
  daylight = new Daylight()
  ruler = new AvatarRuler()
  held = new HeldItem()
  constructor(s, canvas) {
    this.s = s
    s.view = this
    this.canvas = canvas
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
    }))
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFSoftShadowMap
    r.shadowMap.autoUpdate = false
    const sun = (this.sun = new T.DirectionalLight(0xfff2dc, 2.46))
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.bias = -0.00025
    sun.shadow.normalBias = 0.12
    this.scene.add(
      this.grid,
      this.faceGrid,
      this.daylight,
      this.ruler,
      sun,
      sun.target,
      new T.HemisphereLight(0xfff9ff, 0xb5a2d4, 1.48),
    )
    const rim = new T.DirectionalLight(0xffdae6, 1.28)
    rim.position.set(2, 3, -4)
    this.scene.add(rim)
    if (s.portrait) {
      this.backdrop = new T.Color(0x303639)
      this.daylight.sky.visible = false
      this.daylight.floor.material = new T.MeshLambertMaterial({
        color: 0x646769,
      })
      this.daylight.fog = new T.Fog(0x303639, 1180, 2500)
      sun.color.set(0xfff4e5)
      sun.intensity = 2.55
      rim.color.set(0xe9f2ff)
      rim.intensity = 0.7
      this.cam.fov = 16
      this.cam.near = 0.25
    }
    this.region = new FillPreview(canvas)
    this.marquee = new MarqueePreview()
    this.presetPreview = new PresetPreview()
    this.anchorMarker = new T.Mesh(
      new T.OctahedronGeometry(1),
      new T.MeshBasicMaterial({
        color: 0x76ffe0, depthTest: false, depthWrite: false, transparent: true,
      }),
    )
    this.anchorMarker.renderOrder = 12
    this.anchorMarker.visible = false
    this.scene.add(this.region, this.marquee, this.presetPreview, this.anchorMarker)
    this.cursor = new T.Group()
    const cube = new T.BoxGeometry(1, 1, 1)
    const outline = new BrushOutline(cube)
    const fill = new T.Mesh(
      cube,
      new T.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        opacity: 0.26,
      }),
    )
    fill.renderOrder = 11
    this.cursor.add(outline, fill)
    this.bound = new T.Box3Helper(new T.Box3(), 0xffafc1)
    this.bound.material.transparent = true
    this.bound.material.opacity = 0.7
    this.scene.add(this.cursor, this.bound)
    const ctl = (this.ctl = new TransformControls(this.cam, canvas))
    const edit = (s.editor = new ComponentEdit(this))
    ctl.setSize(0.85)
    this.scene.add(ctl.getHelper())
    ctl.addEventListener('change', () => (this.dirty = true))
    ctl.addEventListener('mouseDown', () => {
      this.transforming = true
      if (edit.enabled) edit.start()
    })
    ctl.addEventListener('objectChange', () => {
      if (s.selection) {
        this.marquee.snap()
        s.ui()
        return
      }
      if (edit.enabled) {
        edit.preview()
        r.shadowMap.needsUpdate = true
        return
      }
      if (s.tool === 5 || s.tool === 7) {
        this.freeMove = ctl.object.position.clone()
        previewTranslation(this)
      }
      r.shadowMap.needsUpdate = true
    })
    ctl.addEventListener('mouseUp', () => {
      this.freeMove = null
      if (s.selection) {
        this.transforming = false
        return
      }
      if (edit.enabled) {
        this.transforming = false
        edit.finish()
        return
      }
      const o = ctl.object
      if (s.tool === 7)
        s.setAnchor(o.children[0].position.clone().negate().toArray())
      else if (s.tool === 6)
        s.update({
          rotation: o.rotation.toArray().slice(0, 3).map(T.MathUtils.radToDeg),
        })
      else s.update({ position: o.position.toArray() })
      this.transforming = false
    })
    this.resize()
    this.sync()
    this.home()
    this.input()
    let then = performance.now()
    const frame = (now) => {
      const dt = Math.min(0.05, (now - then) / 1000)
      then = now
      if (this.lastMouse) this.edgeLook(now, dt)
      if (this.keys.size) this.move(dt)
      this.repeatEdit(now)
      if (this.held.update(s, now, dt, this.keys.size > 0)) this.dirty = true
      const cycling = this.cursor.visible && outline.animate(now)
      if (this.dirty) this.draw()
      else if (cycling) {
        // The brush is stationary. Repaint without raycasting or touching the HUD.
        this.renderer.render(this.scene, this.cam)
        if (s.fly && !s.hideItem) this.held.draw(this.renderer)
      }
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }
  resize() {
    this.width = this.canvas.clientWidth
    this.height = this.canvas.clientHeight
    this.renderer.setSize(this.width, this.height, false)
    this.held.resize(this.width, this.height)
    this.projection()
    this.dirty = true
  }
  projection() {
    this.cam.aspect = this.width / this.height
    this.cam.updateProjectionMatrix()
  }
  sync() {
    const { s, objects, scene, ctl } = this
    this.cursor.visible = false
    while (objects.length > s.groups.length) {
      const o = objects.pop()
      o.removeFromParent()
      o.children[0].geometry.dispose()
    }
    const edit = s.editor,
      side = s.cull ? T.FrontSide : T.DoubleSide
    for (const mat of [...modes, blackWire, ghost, checkerGhost])
      if (mat.side !== side) {
        mat.side = side
        mat.needsUpdate = true
      }
    s.groups.forEach((g, i) => {
      let o = objects[i]
      if (!o) {
        o = new T.Group()
        objects.push(o)
        scene.add(o)
        const m = new T.Mesh(undefined, modes[s.mode])
        m.castShadow = m.receiveShadow = true
        const wire = new T.Mesh(m.geometry, blackWire)
        wire.raycast = () => {}
        m.add(wire)
        o.add(m)
      }
      const m = o.children[0]
      if (o.bits !== g.bits || o.build !== g.build || o.surface !== g.surface) {
        m.geometry.dispose()
        m.geometry = groupGeometry(g)
        o.build = g.build
        o.surface = g.surface
        o.bits = g.bits
      }
      const dim = s.focused && !inBranch(s.groups, i, s.active)
      m.baseMaterial = dim
        ? s.mode === CHECKER
          ? checkerGhost
          : ghost
        : modes[s.mode]
      m.material = paintedMaterial(m.geometry, m.baseMaterial)
      const wire = m.children[0]
      wire.geometry = m.geometry
      wire.visible = s.mode === CLAY_WIRE && !dim
      m.castShadow = !dim
      o.position.fromArray(g.position)
      o.quaternion.copy(quat(g))
      m.position.fromArray(g.pivot).negate()
      m.userData.index = i
      o.visible = s.tree.visible[i]
    })
    // Detach changed links before reusing indexed objects across undo or deletion.
    objects.forEach((o, i) => {
      const parent = objects[s.groups[i].parent] ?? scene
      if (o.parent !== parent) o.removeFromParent()
    })
    for (const i of s.tree.order) {
      const o = objects[i]
      if (!o.parent) (objects[s.groups[i].parent] ?? scene).add(o)
      o.updateMatrix()
      o.updateWorldMatrix(false, false)
      o.children[0].updateMatrixWorld(true)
    }
    const active = objects[s.active]
    ctl.detach()
    ctl.enabled = false
    ctl.setRotationSnap(null)
    ctl.setSpace('world')
    ctl.setSize(0.85)
    if (!s.presetMode || !s.preset) this.presetPreview.reset()
    edit.sync()
    this.marquee.sync(
      s.selection,
      s.selection && objects[s.selection.index].children[0].matrixWorld,
      s.fly ? null : ctl,
    )
    if (
      !edit.enabled &&
      !s.current.locked &&
      s.tool >= 5 &&
      active.visible &&
      (hasGeometry(s.current) || s.tree.children[s.active].length) &&
      !s.fly
    ) {
      ctl.enabled = true
      ctl.setMode(s.tool === 6 ? 'rotate' : 'translate')
      ctl.attach(active)
    }
    this.bound.visible = !edit.enabled && s.tool === 4 && active.visible
    if (this.bound.visible) {
      const box = this.bound.box.makeEmpty()
      for (const o of this.branch()) box.expandByObject(o.children[0], true)
      this.bound.visible = !box.isEmpty()
    }
    this.grid.visible = s.grid
    this.renderer.shadowMap.needsUpdate = true
    this.dirty = true
  }
  branch() {
    return this.objects.filter(
      (o, i) => o.visible && inBranch(this.s.groups, i, this.s.active),
    )
  }
  branchCenter() {
    const active = this.objects[this.s.active]
    const box = new T.Box3(),
      matrix = new T.Matrix4()
    const inverse = active.children[0].matrixWorld.clone().invert()
    for (const o of this.branch()) {
      const m = o.children[0]
      matrix.multiplyMatrices(inverse, m.matrixWorld)
      box.union(m.geometry.boundingBox.clone().applyMatrix4(matrix))
    }
    return box.getCenter(new V()).toArray()
  }
  home() {
    if (this.s.portrait && this.s.fly) this.fly(false)
    this.yaw = this.s.portrait ? Math.PI * 0.15 : 0.49
    this.pitch = this.s.portrait ? -0.1434 : -0.26
    this.beforeFocus = null
    this.focus(true)
  }
  toggleFocus() {
    if (this.s.focused) this.exitFocus()
    else this.focus()
  }
  exitFocus() {
    const pose = this.beforeFocus
    if (!this.s.focused || !pose) return this.focus(true)
    this.beforeFocus = null
    this.s.focused = false
    this.s.menu = ''
    this.target.copy(pose.target)
    this.yaw = pose.yaw
    this.pitch = pose.pitch
    this.distance = pose.distance
    this.aimed = true
    this.lastMouse = null
    this.orient()
    this.light()
    this.s.refresh()
  }
  focus(all = false, include = null) {
    const { s, cam } = this
    if (!all && !s.focused)
      this.beforeFocus = {
        target: this.target.clone(),
        distance: this.distance,
        yaw: this.yaw,
        pitch: this.pitch,
      }
    if (all) this.beforeFocus = null
    this.aimed = false
    this.lastMouse = null
    if (!all && !s.shown) s.reveal()
    s.focused = !all
    if (s.menu !== 'groups') s.menu = ''
    s.refresh()
    const list = all
      ? this.objects.filter(
          (o, i) => o.visible && (!include || include(s.groups[i], i)),
        )
      : this.branch()
    const box = new T.Box3()
    for (const o of list)
      if (o.children[0].geometry.attributes.position.count)
        box.expandByObject(o.children[0], true)
    if (box.isEmpty()) {
      this.target.set(0, 0, 0)
      this.distance = 6 * BLOCK
      this.orient()
      return
    }
    this.target.copy(box.getCenter(new V()))
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    const inv = cam.quaternion.clone().invert()
    const f = Math.tan((cam.fov * Math.PI) / 360)
    // Fit the four sloping sides of the camera frustum directly. The lower
    // boundary reserves space for the hotbar, even for deep, close-up models.
    const compact = this.height <= 600
    const halfHeight = clamp(1 - (compact ? 151 : 210) / this.height, 0.25, 0.8)
    const shift = Math.min(0.45, (compact ? 98 : 144) / this.height)
    const side = f * cam.aspect * 0.85
    const top = f * (halfHeight + shift)
    const bottom = f * (halfHeight - shift)
    const v = new V()
    let right = -Infinity,
      left = Infinity,
      high = -Infinity,
      low = Infinity
    let distance = 1
    for (const o of list) {
      const m = o.children[0],
        pos = m.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i)
          .applyMatrix4(m.matrixWorld)
          .sub(this.target)
          .applyQuaternion(inv)
        right = Math.max(right, v.x + side * v.z)
        left = Math.min(left, v.x - side * v.z)
        high = Math.max(high, v.y + top * v.z)
        low = Math.min(low, v.y - bottom * v.z)
        distance = Math.max(distance, v.z + cam.near * 2)
      }
    }
    this.distance = Math.max(
      distance,
      (right - left) / (2 * side),
      (high - low) / (top + bottom),
    )
    const offset = new V(
      (right + left) / 2,
      (high + low + (bottom - top) * this.distance) / 2,
      0,
    )
    this.target.add(offset.applyQuaternion(cam.quaternion))
    this.orient()
    this.light()
  }
  light() {
    const radius = Math.max(
      10,
      this.distance * (this.cam?.fov === 16 ? 0.19 : 0.6),
    )
    const t = this.sun.target.position.copy(this.target)
    this.sun.position
      .copy(t)
      .addScaledVector(
        this.s.portrait ? new V(-0.48, 1, 0.53) : new V(-0.38, 1, 0.27),
        radius * 1.8,
      )
    const c = this.sun.shadow.camera
    Object.assign(c, {
      left: -radius,
      right: radius,
      top: radius,
      bottom: -radius,
      far: radius * 6,
    })
    c.updateProjectionMatrix()
    this.renderer.shadowMap.needsUpdate = true
  }
  orbit(dx, dy) {
    this.yaw -= dx * 0.006
    this.pitch -= dy * 0.006
    this.orient()
  }
  orient(look = false) {
    this.pitch = clamp(this.pitch, -Math.PI / 2, Math.PI / 2)
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    const offset = new V(0, 0, this.distance).applyQuaternion(
      this.cam.quaternion,
    )
    if (look) this.target.copy(this.cam.position).sub(offset)
    else this.cam.position.copy(this.target).add(offset)
    if (this.s.fly && this.cam.position.y < 0.5) {
      this.target.y += 0.5 - this.cam.position.y
      this.cam.position.y = 0.5
    }
    this.cam.updateMatrixWorld()
    this.dirty = true
    this.cursor.visible = false
  }
  draw(clean = false) {
    const { s, cam, grid } = this
    const u = grid.material.uniforms
    u.center.value.copy(this.target)
    u.radius.value = this.distance * 1.25
    u.interval.value = s.editor.enabled
      ? s.editor.step
      : this.distance < 7 * BLOCK
        ? Math.min(2, s.size)
        : this.distance > 87.5 * BLOCK
          ? 4 * BLOCK
          : s.baseplate
            ? BITS_PER_STUD
            : BLOCK
    grid.position.set(this.target.x, 0.025, this.target.z)
    grid.scale.setScalar(u.radius.value)
    if (s.portrait) {
      this.scene.background = clean ? null : this.backdrop
      this.daylight.fog.near = this.distance + 160
      this.daylight.fog.far = this.distance + 1450
    }
    this.daylight.visible = !clean
    this.scene.fog = clean ? null : this.daylight.fog
    this.daylight.setBaseplate(s.baseplate)
    this.daylight.follow(cam)
    u.majorStep.value = !s.baseplate
      ? 5
      : u.interval.value < BITS_PER_STUD
        ? BITS_PER_STUD / u.interval.value
        : STUDS_PER_METER
    if (clean) this.ruler.visible = false
    else if (s.menu === 'placeRuler')
      this.ruler.display(this.hover ? this.rulerTarget(this.hover) : null)
    else this.ruler.display()
    this.faceGrid.visible = false
    this.region.hide()
    this.presetPreview.visible = false
    this.anchorMarker.visible = false
    if (
      !clean &&
      (s.fill || s.marquee) &&
      s.from &&
      !s.menu &&
      !s.sampling &&
      !s.editor.enabled &&
      !s.fly &&
      !this.hover
    )
      this.region.show(s.from, null, s.size, cam, s.fillShape, s.fillDirection)
    if (
      s.fly &&
      (this.aimed || s.fill || s.marquee || s.presetMode || s.sampling) &&
      !clean
    )
      this.preview()
    if (!s.fly && !clean && this.hover && !this.transforming)
      this.preview(this.hover)
    if (this.target.distanceTo(this.sun.target.position) > this.distance * 0.35)
      this.light()
    this.renderer.render(this.scene, cam)
    this.daylight.visible = true
    this.scene.fog = this.daylight.fog
    const inv = cam.quaternion.clone().invert()
    if (!clean) {
      this.held.alignBrush(
        inv,
        this.region.visible
          ? this.region.gridRotation
          : this.cursor.visible
            ? this.cursor.quaternion
            : null,
      )
      this.held.draw(this.renderer)
    }
    document.querySelectorAll('[data-axis]').forEach((el) => {
      const i = Number(el.dataset.axis)
      const vec = new V()
        .setComponent(i % 3, i < 3 ? 1 : -1)
        .applyQuaternion(inv)
      const x = vec.x * 34,
        y = -vec.y * 34
      el.style.transform = 'translate(' + x + 'px,' + y + 'px)'
      el.style.zIndex = Math.round(vec.z * 10) + 12
      const line = el.previousElementSibling
      line.style.transform = 'rotate(' + Math.atan2(y, x) + 'rad)'
      line.style.width = Math.hypot(x, y) + 'px'
    })
    this.dirty = false
  }
  picture(cb) {
    const els = [
      this.s.editor.frame,
      this.marquee,
      this.grid,
      this.bound,
      this.cursor,
      this.ctl.getHelper(),
    ]
    const prev = els.map((el) => el.visible)
    els.forEach((el) => (el.visible = false))
    this.draw(true)
    this.canvas.toBlob(cb)
    els.forEach((el, i) => (el.visible = prev[i]))
    this.dirty = true
  }
  axis(i) {
    if (this.s.fly) this.fly(false)
    if (i % 3 === 1) this.pitch = i === 1 ? -Math.PI / 2 : Math.PI / 2
    else {
      this.pitch = 0
      this.yaw =
        i === 0 ? Math.PI / 2 : i === 3 ? -Math.PI / 2 : i === 5 ? Math.PI : 0
    }
    if (this.s.portrait) {
      if (i % 3 === 1) this.yaw = 0
      this.focus(!this.s.focused)
    } else this.orient()
  }
  rulerTarget(e) {
    const list = this.s.focused
      ? this.branch()
      : this.objects.filter((o) => o.visible)
    return this.ruler.target(
      aimRay(this, e),
      list.map((o) => o.children[0]),
      this.daylight.floor,
      this.yaw,
    )
  }
  rulerMenu(action) {
    const { s, ruler } = this
    if (s.fly) this.fly(false)
    if (action === 'hide') ruler.pose = null
    this.hover = null
    this.pressed = null
    this.cursor.visible = false
    s.menu =
      action === 'place' ? 'placeRuler' : action === 'settings' ? 'ruler' : ''
    ruler.display()
    this.dirty = true
    s.ui()
  }
  hit(e, tool = this.s.tool) {
    const { s, objects } = this
    const ray = aimRay(this, e)
    return surfaceHit(
      ray,
      objects,
      this.daylight.floor,
      s,
      tool,
      s.separateSlope || e?.shiftKey,
      this.ruler,
    )
  }
  presetPose(e) {
    const { s } = this
    const hit = this.hit(e, 0)
    if (s.preset && hit)
      return poseFor(
        s.groups,
        s.preset,
        hit,
        s.presetTurns,
        s.presetAlign,
        s.precision,
      )
  }
  fillTarget(e) {
    if (this.s.marquee) {
      // Take the occupied side of a face, even when the second click is RMB.
      const hit = this.hit(e, 1) ?? this.hit(e, 0)
      return hit?.newGroup ? undefined : fillCorner(hit)
    }
    return fillCorner(this.hit(e, 0), this.hit(e, 1))
  }
  sample(on) {
    if (!!this.s.sampling === on) return
    this.s.sampling = on
    this.pressed = null
    this.held.action = null
    this.dirty = true
    this.s.ui()
  }
  preview(e) {
    const { s, cursor } = this
    cursor.visible = false
    if (!s.fly) this.dirty = true
    if (
      s.editor.enabled ||
      (!s.sampling && s.tool >= 4 && s.tool !== 7) ||
      (this.ctl.enabled && this.ctl.axis) ||
      s.menu
    )
      return
    if (s.selection) return
    if (s.presetMode && !s.sampling) {
      this.presetPreview.show(s, this.presetPose(e))
      return
    }
    if ((s.fill || s.marquee) && !s.sampling) {
      this.region.show(
        s.from,
        this.fillTarget(e),
        s.size,
        this.cam,
        s.marquee ? 'Marquee' : s.fillShape,
        s.fillDirection,
      )
      return
    }
    const tool = s.sampling ? 3 : this.pressed ? this.pressed.tool : s.tool
    const hit = this.hit(e, tool)
    if (hit?.anchorWorld) {
      const marker = this.anchorMarker
      marker.visible = !s.groups[hit.index].locked
      marker.position.copy(hit.anchorWorld)
      const distance = marker.position.distanceTo(this.cam.position)
      marker.scale.setScalar(14 * distance * Math.tan(this.cam.fov * Math.PI / 360) / this.height)
      return
    }
    // The eye or the floor can block a placement while the face is still carvable.
    const surface = hit ?? (s.precision && tool === 0 ? this.hit(e, 1) : null)
    if (surface?.face) this.faceGrid.show(surface, s.baseplate)
    if (!hit || hit.manual || (!hit.newGroup && s.groups[hit.index]?.locked))
      return
    const { position, rotation, w } = hit
    cursor.visible = true
    cursor.position.copy(position)
    cursor.quaternion.copy(rotation)
    const [outline, fill] = cursor.children
    cursor.scale.setScalar(w + 0.035)
    cursor.visible = outline.show(hit.target, cursor)
    fill.visible = tool > 1
    if (fill.visible)
      fill.material.color.setHex(tool === 3 ? 0xffffff : s.color)
  }
  lockMouse() {
    const { canvas } = this
    const now = performance.now()
    if (
      !canvas.requestPointerLock ||
      document.pointerLockElement ||
      now < this.retryLockAt
    )
      return
    // A browser may reject capture temporarily, especially just after Escape.
    this.retryLockAt = now + 1500
    try {
      canvas.requestPointerLock()?.catch(() => {
        // Keep edge turning available until a gesture succeeds.
      })
    } catch {
      // Older webviews may throw synchronously instead.
    }
  }
  pointerLook(x, y, now) {
    const last = this.lastMouse
    const mouse = (this.lastMouse = { x, y, since: now })
    if (!last) return
    const dx = x - last.x,
      dy = y - last.y
    mouse.ex = edgeDirection(x, this.width, dx, last.ex)
    mouse.ey = edgeDirection(y, this.height, dy, last.ey)
    if (mouse.ex === last.ex && mouse.ey === last.ey) mouse.since = last.since
    if (dx || dy) this.look(dx, dy)
  }
  edgeLook(now, dt) {
    if (!this.s.fly || this.s.menu) {
      this.lastMouse = null
      return
    }
    const { ex, ey, since } = this.lastMouse
    if (!ex && !ey) return
    const pixels = 900 * dt * clamp((now - since - 100) / 180, 0, 1)
    if (pixels) this.look(ex * pixels, ey * pixels)
  }
  look(x, y) {
    // Use camera elevation directly. Screen Y increases downwards.
    const rate = 0.00235 * this.s.sensitivity
    this.yaw -= x * rate
    this.pitch -= y * rate * (this.s.invertY ? -1 : 1)
    this.aimed = true
    this.orient(true)
  }
  precision(on) {
    if (this.s.precision === on) return
    this.s.precision = on
    if (this.transforming && this.freeMove) {
      previewTranslation(this)
      this.renderer.shadowMap.needsUpdate = true
    }
    if (on) this.aimed = true
    this.dirty = true
    this.s.ui()
  }
  fly(on) {
    const { s } = this
    if (s.fly === on) return
    s.editor.kind = ''
    if (s.portrait) {
      const fov = on ? 65 : 16
      this.distance *=
        Math.tan(T.MathUtils.degToRad(this.cam.fov / 2)) /
        Math.tan(T.MathUtils.degToRad(fov / 2))
      this.cam.fov = fov
      this.projection()
      this.orient()
    }
    s.fly = on
    this.sample(false)
    s.precision = false
    s.menu = ''
    if (on) {
      if (s.tool >= 5) s.tool = 4
      this.lockMouse()
    } else if (document.pointerLockElement) document.exitPointerLock()
    this.keys.clear()
    s.separateSlope = false
    this.hover = null
    this.pressed = null
    this.aimed = on
    this.lastMouse = null
    this.orient(true)
    this.light()
    s.refresh()
  }
  move(dt) {
    const down = (k) => Number(this.keys.has(k))
    const v = new V(
      down('KeyD') - down('KeyA'),
      down('Space') -
        Math.max(
          down('KeyJ'),
          !this.s.fly &&
            (this.s.slope || this.s.cylinder || this.s.editor?.enabled)
            ? 0
            : Math.max(down('ShiftLeft'), down('ShiftRight')),
        ),
      down('KeyS') - down('KeyW'),
    )
    if (!v.lengthSq()) return
    this.aimed = true
    const speed = movementSpeed(
      this.distance,
      this.s.fly,
      this.s.moveSize ?? this.s.size,
    )
    v.normalize()
      .applyAxisAngle(new V(0, 1, 0), this.yaw)
      .multiplyScalar(speed * dt)
    this.target.add(v)
    this.orient()
  }
  repeatEdit(now) {
    const press = this.pressed
    if (!press) return
    const { s } = this
    if (
      !s.fly ||
      s.menu ||
      s.tool !== press.slot ||
      s.size !== press.size ||
      s.doc !== press.doc
    ) {
      this.pressed = null
      return
    }
    if (now < press.next) return
    press.next = now + 210
    const hit = this.hit(null, press.tool)
    if (!hit) return
    if (s.edit(hit, press.tool, press.changed)) {
      press.doc = s.doc
      press.changed = true
      this.held.use(press.tool, performance.now())
    }
  }
  input() {
    const { s, canvas, keys } = this
    let drag,
      locked = false
    const updateShift = () => {
      const held = keys.has('ShiftLeft') || keys.has('ShiftRight')
      if (s.separateSlope === held) return
      s.separateSlope = held
      if (s.slope || s.cylinder) {
        this.dirty = true
        s.ui()
      }
    }
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === canvas) {
        locked = true
        this.retryLockAt = 0
        this.lastMouse = null
        if (!s.fly) document.exitPointerLock()
      } else if (locked) {
        locked = false
        if (s.from) s.from = null
        this.fly(false)
      }
    })
    document.addEventListener('mousemove', (e) => {
      if (locked && s.fly && !s.menu) this.look(e.movementX, e.movementY)
    })
    window.addEventListener('resize', () => {
      this.lastMouse = null
      this.resize()
      if (!this.aimed && !s.menu) this.focus(!s.focused)
    })
    window.addEventListener('pagehide', () => {
      if (s.saveTimer) s.persist()
    })
    window.addEventListener('blur', () => {
      keys.clear()
      this.sample(false)
      updateShift()
      this.precision(false)
      this.pressed = null
      drag = null
      this.lastMouse = null
    })
    canvas.oncontextmenu = (e) => e.preventDefault()
    canvas.ondblclick = (e) => {
      if (s.editor.enabled && s.editor.kind === 'Face' && !s.menu)
        s.editor.pick(e, true)
    }
    // Capture reference placement before the transform gizmo or a brush can edit the scene.
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        if (s.menu !== 'placeRuler') return
        e.stopImmediatePropagation()
        e.preventDefault()
        drag = null
        if (e.button !== 0) return this.rulerMenu('close')
        const pose = this.rulerTarget(e)
        if (!pose) return s.toast('Choose the ground or a flat top face')
        this.ruler.pose = pose
        this.rulerMenu('settings')
      },
      true,
    )
    canvas.onpointerdown = (e) => {
      if (this.transforming || this.ctl.dragging) return
      if (s.menu) {
        s.menu = ''
        s.ui()
        return
      }
      if (s.editor.enabled && e.button === 0) {
        e.preventDefault()
        s.editor.pick(e)
        return
      }
      if (s.fly) {
        this.lockMouse()
        this.aimed = true
      } else canvas.setPointerCapture(e.pointerId)
      e.preventDefault()
      this.pressed = null
      drag = { x: e.clientX, y: e.clientY, b: e.button, painted: false }
      if (s.selection) return
      if (e.button === 1) {
        if (s.fly) s.copyShape(this.hit(e, 4))
        else drag.click = () => s.copyShape(this.hit(e, 4))
        return
      }
      if (s.presetMode && !s.sampling && !e.altKey && !s.editor.enabled) {
        if (e.button === 0 && s.stamp(this.presetPose(e)) && s.fly)
          this.held.use(0, performance.now())
        return
      }
      if (s.tool === 7 && e.altKey) return
      if (e.button === 2 && (s.sampling || e.altKey)) return
      if (
        (s.fill || s.marquee) &&
        !s.editor.enabled &&
        (e.button === 2 || (e.button === 0 && !e.altKey && !s.sampling))
      ) {
        const use = () => {
          const removed = e.button === 2
          if (
            s.fillClick(this.fillTarget(e), removed, this.cam.position) &&
            s.fly
          )
            this.held.use(removed ? 1 : 0, performance.now())
        }
        if (!s.fly && e.button === 2) drag.click = use
        else use()
        return
      }
      if (e.button === 0 || (s.fly && e.button === 2)) {
        if (e.altKey && !s.sampling && e.button === 0) this.sample(true)
        const tool = clickTool(s, e.button, e.altKey || s.sampling)
        const hit = this.hit(e, tool)
        drag.tool = tool
        drag.painted = s.edit(hit, tool, false)
        if (s.fly && (tool !== 0 || drag.painted))
          this.held.use(tool, performance.now())
        if (s.fly && tool <= 1 && drag.painted && (tool === 1 || !hit?.ramp)) {
          this.pressed = {
            tool,
            slot: s.tool,
            size: s.size,
            changed: true,
            doc: s.doc,
            next: performance.now() + 365,
          }
        }
        drag.last = hit?.base.join(',')
      }
    }
    canvas.onpointermove = (e) => {
      this.hover =
        s.fly || drag?.b || this.ctl.dragging
          ? null
          : { clientX: e.clientX, clientY: e.clientY }
      if (s.menu === 'placeRuler') {
        this.dirty = true
        return
      }
      if (this.ctl.dragging) return
      if (s.fly) {
        if (s.menu || locked) return
        this.pointerLook(e.offsetX, e.offsetY, performance.now())
        return
      }
      if (drag && drag.b !== 0) {
        const x = e.clientX - drag.x,
          y = e.clientY - drag.y
        if (drag.click && Math.hypot(x, y) < 4) return
        drag.click = null
        drag.x = e.clientX
        drag.y = e.clientY
        this.aimed = true
        if (drag?.b === 1) {
          const speed =
            (this.distance * 2 * Math.tan((this.cam.fov * Math.PI) / 360)) /
            this.height
          this.target.add(
            new V(-x, y, 0)
              .applyQuaternion(this.cam.quaternion)
              .multiplyScalar(speed),
          )
          this.orient()
        } else {
          this.orbit(x, y)
        }
        return
      }
      if (drag?.b === 0 && drag.tool <= 2 && !s.slope && !s.cylinder) {
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y
        if (Math.hypot(dx, dy) >= 5) {
          const hit = this.hit(e, drag.tool)
          if (hit && hit.base.join(',') !== drag.last) {
            drag.last = hit.base.join(',')
            drag.painted = s.edit(hit, drag.tool, drag.painted) || drag.painted
            drag.x = e.clientX
            drag.y = e.clientY
          }
        }
      }
      this.preview(e)
    }
    const release = () => {
      if (this.pressed) this.dirty = true
      drag = null
      this.pressed = null
    }
    window.addEventListener('pointerup', (e) => {
      const click =
        drag &&
        e?.button === drag.b &&
        Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4
          ? drag.click
          : null
      release()
      if (click && !s.menu) click()
    })
    window.addEventListener('pointercancel', () => {
      this.lastMouse = null
      release()
    })
    canvas.onpointerleave = () => {
      this.hover = null
      if (!locked && s.fly) release()
      this.lastMouse = null
      if (!s.fly) {
        this.cursor.visible = false
        this.dirty = true
      }
    }
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        const d = Math.sign(e.deltaY)
        if (e.ctrlKey || e.shiftKey)
          (s.editor.enabled ? s.editor : s).sizeBy(-d)
        else if (s.fly || e.altKey) {
          const count = s.fly ? slotOrder.indexOf(5) : slotOrder.length
          const i = slotOrder.indexOf(s.slot)
          s.setTool(slotOrder[(i + d + count) % count])
        } else {
          this.aimed = true
          this.distance = clamp(
            this.distance * Math.exp(clamp(e.deltaY, -150, 150) * 0.0016),
            0.5,
            25000,
          )
          this.orient()
          this.light()
        }
      },
      { passive: false },
    )
    window.addEventListener('keyup', (e) => {
      keys.delete(e.code)
      updateShift()
      if (e.code === 'KeyC') this.precision(false)
      if (e.code === 'AltLeft' || e.code === 'AltRight') this.sample(false)
    })
    window.addEventListener('keydown', (e) => {
      if (s.pendingImport || s.pendingPreset || s.loading) return
      // C remains live while a Move or Anchor handle is being dragged.
      if (e.code === 'KeyC' && (s.tool === 5 || s.tool === 7 || s.presetMode)) {
        if (
          !s.menu &&
          !s.editor.enabled &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !(e.target instanceof HTMLInputElement) &&
          e.target?.tagName !== 'SELECT'
        )
          this.precision(true)
        return
      }
      if (this.transforming) return
      if (s.menu === 'placeRuler' || s.menu === 'ruler') {
        if (e.key === 'Escape') this.rulerMenu('close')
        return
      }
      if (s.menu === 'presets') return
      if (s.menu === 'commands') {
        if (e.key === 'Escape') s.menuOpen('commands')
        return
      }
      if (s.selection && !s.menu && e.key === 'Escape') {
        e.preventDefault()
        if (s.selection.action) s.selectionAction('')
        else s.cancelSelection()
        return
      }
      if (e.target?.tagName === 'SELECT') return
      if (e.target instanceof HTMLInputElement) {
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.target.form)) {
          e.target.blur()
          if (s.menu === 'help' && e.key === 'Escape') s.menuOpen('help')
        }
        return
      }
      const k = e.code,
        ctrl = e.ctrlKey || e.metaKey
      if (
        (k === 'AltLeft' || k === 'AltRight') &&
        s.tool !== 7 &&
        !ctrl &&
        !s.menu &&
        !s.editor.enabled
      ) {
        e.preventDefault()
        this.sample(true)
        return
      }
      if (ctrl) {
        if (!['KeyZ', 'KeyY', 'KeyS', 'KeyD'].includes(k)) return
        e.preventDefault()
        if (k === 'KeyS') s.export('voxel')
        else if (k === 'KeyD') s.add(true)
        else s.undo(k === 'KeyY' || e.shiftKey)
        return
      }
      if (k === 'Escape') {
        if (s.from && !s.menu) {
          s.from = null
          s.refresh()
          return
        }
        if (s.fly) this.fly(false)
        else if (s.editor.enabled && !s.menu) s.editor.setKind('')
        else if (s.focused && !s.menu) this.exitFocus()
        else {
          s.menu = ''
          s.ui()
        }
        return
      }
      if (s.menu === 'help') return
      if (e.key === '/' && !s.menu) {
        e.preventDefault()
        keys.clear()
        s.menuOpen('commands')
        return
      }
      if (
        [
          'Space',
          'ShiftLeft',
          'ShiftRight',
          'KeyJ',
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
        ].includes(k)
      ) {
        e.preventDefault()
        keys.add(k)
        updateShift()
        return
      }
      if (k === 'Tab') e.preventDefault()
      if (e.repeat) return
      if (/^Digit[0-9]$/.test(k)) s.setTool((Number(k.slice(-1)) + 9) % 10)
      if (s.editor.enabled && k === 'Delete') {
        s.editor.remove()
        return
      }
      if (k === 'Backquote') {
        e.preventDefault()
        s.setTool(11)
      }
      if (s.presetMode && !s.editor.enabled && !s.sampling) {
        if (k === 'KeyP') return s.openPresets()
        if (k === 'KeyO') return s.cycleOverlap()
        if (k === 'KeyL') return s.toggleAlignment()
        if (k === 'KeyI') return s.cycleMirror()
      }
      if (k === 'KeyM') s.setTool(12)
      if (k === 'KeyV') s.setTool(10)
      if (k === 'KeyP' && !s.fill && !s.cylinder && !s.sampling)
        return s.setTool(13)
      if (k === 'KeyP' && s.fill && !s.editor.enabled && !s.sampling)
        s.setFillShape()
      if (s.cylinder && !s.editor.enabled) {
        const { diameter, profile, length } = s.round
        if (k === 'KeyP')
          s.setRound({ profile: (profile + 1) % profiles.length })
        if (k === 'Comma' || k === 'Period')
          s.setRound({
            diameter: clamp(
              diameter + (k === 'Comma' ? -1 : 1),
              2,
              maxDiameter,
            ),
          })
        if (k === 'Semicolon' || k === 'Quote')
          s.setRound({
            length: clamp(
              length + (k === 'Semicolon' ? -1 : 1),
              1,
              Math.max(16, length),
            ),
          })
      }
      if (s.canTurn) {
        if (k === 'KeyR') s.turnBrush(1)
        if (k === 'KeyX') s.turnBrush(0)
        if (k === 'KeyZ') s.turnBrush(2)
      }
      if (k === 'Tab') this.fly(!s.fly)
      if (k === 'KeyF') {
        if (s.focused || e.shiftKey) this.exitFocus()
        else this.focus()
      }
      if (k === 'Home') this.home()
      if (k === 'KeyY') {
        s.mouseSettings(s.sensitivity, !s.invertY)
        s.toast(s.invertY ? 'Mouse Y reversed' : 'Mouse up looks up')
      }
      if (k === 'KeyH') {
        s.hideItem = !s.hideItem
        s.refresh()
      }
      if (k === 'KeyG') {
        s.grid = !s.grid
        s.refresh()
      }
      if (k === 'KeyC' && (s.fill || s.marquee)) return
      if (k === 'KeyC' && s.fly && s.tool < 2) this.precision(true)
      else if (
        !s.editor.enabled && s.tool !== 5 && s.tool !== 7 &&
        (k === 'KeyC' || k === 'KeyB')
      )
        s.menuOpen('color')
      if (k === 'KeyT') s.selectMode((s.mode + 1) % modes.length)
      if (k === 'KeyQ' || k === 'BracketLeft')
        (s.editor.enabled ? s.editor : s).sizeBy(-1)
      if (k === 'KeyE' || k === 'BracketRight')
        (s.editor.enabled ? s.editor : s).sizeBy(1)
      if (e.key === '?') {
        if (s.fly) this.fly(false)
        s.menuOpen('help')
      }
      if (k === 'Delete' && s.tool >= 4) s.remove()
    })
  }
}
