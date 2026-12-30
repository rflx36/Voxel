import { RotationPreview } from './rotation-preview.js'
import * as T from 'three'
import { resolvedRound } from './cylinder.js'
import { sectionMesh } from './cross-section.js'
import { wedge, orientations } from './ramp.js'
import { CHECKER, checker, mapBrush } from './checker.js'

// A small camera-space scene, independent of the editable world and its lights.
const cube = new T.BoxGeometry()
const surface = new T.MeshLambertMaterial()
const black = 0x242333,
  leather = 0x454458,
  seam = 0x68637a,
  rose = 0xf589a9,
  brass = 0xffbf66,
  steel = 0x9cb8d4,
  ice = 0xdaf4ff,
  oak = 0xad6035

// Put each rigid part into one instanced draw.
function model(parts) {
  const mesh = new T.InstancedMesh(cube, surface, parts.length)
  parts.forEach(([x, y, z, w, h, d, c], i) => {
    mesh.setMatrixAt(i, new T.Matrix4().makeScale(w, h, d).setPosition(x, y, z))
    mesh.setColorAt(i, new T.Color(c))
  })
  return mesh
}

function sleeve() {
  const m = model([
    [0, -18, 0, 7.8, 30, 7.8, 0x36374d],
    [0, -6.6, 0, 8, 1, 8, 0x535169],
    [0, -4.7, 0, 8.2, 2.6, 8.2, black],
    [0, -4.6, 0, 8.3, 0.92, 8.3, rose],
    [0, -3.2, 0, 7.6, 0.65, 7.6, seam],
    [0, -1.5, 0, 6.6, 3, 6.6, leather],
    [1, -4.5, 4.25, 2.2, 2.2, 0.4, black],
    [1, -4.5, 4.52, 1.35, 1.35, 0.3, brass],
  ])
  m.rotation.set(0.19, -0.48, 0.59, 'ZXY')
  return m
}

function grip() {
  const pieces = [
    [1, 0, -0.9, 5.1, 5.6, 4.7, leather],
    [1.2, 0.25, 1.3, 4.4, 4.8, 1.2, black],
    [-1.9, 0.3, -0.2, 2.2, 5.1, 3.7, black],
    [1.65, 1.4, 2.35, 2.1, 2.6, 1.9, 0x56546a],
    [0.35, 2, 2.35, 2.1, 1.4, 1.8, seam],
  ]
  for (let i = 0; i < 3; i++) {
    pieces.push([
      -1.3,
      1.5 - i * 1.67,
      1.75,
      3.5 - i * 0.17,
      1.53,
      2.1,
      leather,
    ])
    pieces.push([-2.36, 1.65 - i * 1.67, 2.84, 1.05, 0.72, 0.2, seam])
  }
  return model(pieces)
}

function hammer() {
  return model([
    [0, 3.7, 0, 2, 19, 2, oak],
    [-0.52, 7.7, 1.02, 0.65, 5.5, 0.14, 0xe99848],
    [0, -4.1, 0, 2.45, 3.4, 2.45, leather],
    [0, -5.9, 0, 2.55, 0.6, 2.55, brass],
    [0, 10.3, 0, 2.7, 1, 2.7, brass],
    [0, 13, 0, 9.8, 4.6, 4.6, 0x526480],
    [0, 14.85, 0, 9.9, 0.7, 4.7, steel],
    ...[-1, 1].flatMap((sign) => [
      [sign * 4.95, 13, 0, 1.45, 5.3, 5.3, steel],
      [sign * 3.7, 13, 0, 0.55, 4.75, 4.75, brass],
    ]),
    [0, 13, 2.34, 2.5, 2.5, 0.25, black],
    [0, 13, 2.53, 1.45, 1.45, 0.2, rose],
  ])
}

function pickaxe() {
  const p = [
    [0, 4, 0, 1.95, 21, 1.95, oak],
    [-0.64, 5.6, 1, 0.56, 16, 0.15, 0xe99848],
    [0, -5, 0, 2.34, 3.5, 2.34, 0x613a33],
    [0, -6.8, 0, 2.48, 0.68, 2.48, brass],
    [0, 4, 0, 2.15, 2.9, 2.15, 0x673831],
    [0, 5.68, 0, 2.31, 0.64, 2.31, brass],
    [0, 9.67, 0, 2.6, 1.6, 2.6, 0x603b32],
    [0, 10.49, 0, 3.1, 0.65, 3.1, brass],
    [0, 12.5, 0, 4.45, 4, 3.9, 0x495878],
    [0, 12.86, 0, 4.65, 2.89, 4.05, steel],
    [0, 14.35, 0, 4.38, 0.63, 3.85, ice],
    [0, 14.96, 0, 2.4, 0.76, 2.35, oak],
    [0, 12.86, 2.1, 2.4, 2.4, 0.26, 0x526480],
    [0, 12.86, 2.35, 1.48, 1.48, 0.3, brass],
    [0, 12.86, 2.57, 0.75, 0.75, 0.21, 0xffedac],
  ]
  // Stepped forged cheeks, a long cutting point and a shorter counterweight.
  for (const side of [-1, 1]) {
    const segments = side < 0 ? 5 : 4
    for (let i = 0; i < segments; i++) {
      const x = side * (3.05 + 1.65 * i),
        y = 14.1 - [0, 0.4, 1.2, 2.4, 3.95][i]
      const depth = 3.25 - 0.48 * i
      p.push([x, y - 1.68, 0, 1.67, 3.12, depth, 0x536684])
      p.push([x, y - 1.08, 0.015, 1.68, 2.24, depth + 0.09, steel])
      p.push([x, y - 0.22, 0.03, 1.69, 0.72, depth + 0.18, ice])
    }
  }
  p.push(
    [-10.85, 8.28, 0, 1.08, 2.82, 1, steel],
    [-11.2, 8.96, 0, 0.66, 1.5, 1.15, ice],
  )
  return model(p)
}

function brush() {
  const p = [
    [0, 1, 0, 2.2, 15, 2.2, oak],
    [-0.72, 1, 1.14, 0.55, 14, 0.12, 0xffb251],
    [0, -6.44, 0, 2.34, 0.8, 2.34, brass],
    [0, 7.35, 0, 3.28, 1.4, 2.84, brass],
    [0, 9.4, 0, 5.55, 3.15, 3.17, steel],
    [0, 8.26, 0, 5.65, 0.5, 3.28, ice],
    [0, 10.8, 0, 5.78, 0.8, 3.3, ice],
    [0, 12.35, 0, 5.22, 2.45, 2.8, 0xe3b887],
    [-1.5, 12, 1.46, 0.82, 1.6, 0.15, 0xffe6b5],
  ]
  return model(p)
}
function pipette() {
  return model([
    [0, -3, 0, 3, 6, 3, 0x825cba],
    [0, 2.75, 0, 4.3, 3.8, 4.3, 0xae89e7],
    [0, 4.76, 0, 5.5, 1.2, 5.5, 0xd8c1ff],
    [0, 5.75, 0, 3.82, 0.9, 3.82, 0x8060a9],
    [0, 9.85, 0, 2.99, 7.6, 2.99, 0x93dbeb],
    [0, 8, 1.54, 1.6, 3.6, 0.12, 0x33a7be],
    [-1, 10, 1.56, 0.55, 6.9, 0.13, 0xf0fcff],
    [0, 14.33, 0, 1.66, 1.95, 1.66, ice],
    [0, 15.91, 0, 0.96, 1.45, 0.96, 0x67c9df],
  ])
}

function palm() {
  const p = [
    [-1, -0.5, 0, 7.8, 3, 6.5, leather],
    [-1, -1.8, 0.2, 6.9, 0.7, 6, black],
    [2.61, 1.01, 1.42, 2.46, 3.28, 3.1, black],
    [2.46, 2.33, 1.52, 2.44, 2.1, 3.26, leather],
    [2.55, 2.84, 3.22, 1.55, 0.66, 0.19, seam],
  ]
  for (let i = 0; i < 3; i++) {
    const x = -4.18 + i * 1.79
    p.push(
      [x, 0.3, 3.4, 1.68, 2.75, 2.65, black],
      [x, 1.01, 3.81, 1.64, 2.36, 2.1, leather],
      [x, 1.61, 4.92, 1.19, 0.53, 0.18, seam],
    )
  }
  return model(p)
}
export class HeldItem {
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 500)
  hand = new T.Group()
  shaft = new T.Group()
  solid = new T.MeshLambertMaterial()
  checked = new T.MeshLambertMaterial({ map: checker })
  box = cube.clone()
  wedges = orientations.map((_, id) => wedge(id))
  rotationPreview = new RotationPreview(this.box)
  brushPivot = new T.Group()
  block = new T.Mesh(this.box, this.solid)
  rest = palm()
  fist = grip()
  tools = [this.block, pickaxe(), brush(), pipette(), hammer()]
  paint = new T.Mesh(cube, new T.MeshLambertMaterial())
  action = null
  bob = 0
  phase = 0
  constructor() {
    const key = new T.DirectionalLight(0xfff4ec, 2.32)
    key.position.set(-0.6, 1, 0.57)
    const rim = new T.DirectionalLight(0xffe5f3, 1.25)
    rim.position.set(0.8, 1, -1)
    this.scene.add(
      this.hand,
      this.rotationPreview,
      key,
      rim,
      new T.HemisphereLight(0xfffaff, 0xb7adce, 1.57),
    )
    this.camera.position.z = 200
    this.tools[1].position.y = 1.75
    this.rest.rotation.set(0.06, -0.13, -0.1)
    this.hand.add(sleeve(), this.rest, this.brushPivot, this.shaft)
    this.brushPivot.add(this.block)
    this.shaft.add(this.fist, ...this.tools.slice(1))
    this.paint.position.y = 14.19
    this.paint.scale.set(5.36, 2.34, 2.93)
    this.tools[2].add(this.paint)
  }
  alignBrush(worldToCamera, gridRotation) {
    // Both displays use the placement grid in camera space. Keep the
    // hand swing's translation without tilting the brush off its axes.
    const facing = this.rotationPreview.pivot.quaternion.copy(worldToCamera)
    if (gridRotation) facing.multiply(gridRotation)
    this.brushPivot.quaternion
      .copy(this.hand.quaternion)
      .invert()
      .multiply(facing)
  }
  resize(width, height) {
    this.width = width
    this.rotationPreview.position.set(width / 2, height / 2, 0)
    this.rotationPreview.scale.setScalar(
      Math.min(76, width * 0.16, height * 0.16),
    )
    const narrow = width <= 720
    this.unit = Math.min(width / (narrow ? 98 : 114), height / 59, 19)
    this.inset = narrow ? 7.35 : width < 1100 ? 9.8 : 11.25
    this.lift = narrow ? Math.min(106, height * 0.28) : width < 1100 ? 14 : 0
    Object.assign(this.camera, {
      right: width,
      top: height,
      left: 0,
      bottom: 0,
    })
    this.camera.updateProjectionMatrix()
  }
  use(tool, now) {
    if (tool < 4)
      this.action = { tool, start: now, duration: tool === 1 ? 350 : 265 }
  }
  brushGeometry(s) {
    if (s.fillSlope) return this.wedges[s.fillDirection ?? 0]
    if (!s.cylinder)
      return s.fragment?.mesh ?? (s.slope ? this.wedges[s.direction] : this.box)
    const round = resolvedRound(s.round, s.size)
    const { diameter, profile, length, axis, size, thickness, omit } = round
    const id = [
      diameter,
      profile,
      length,
      axis,
      size,
      thickness,
      ...omit,
    ].join()
    if (id !== this.roundId) {
      const scale = 1 / Math.max(diameter, length)
      this.roundGeometry = sectionMesh(round).scale(scale, scale, scale)
      this.roundId = id
    }
    return this.roundGeometry
  }
  update(s, now, dt, moving) {
    // Keep the hand and center preview on the same animation clock. Retain
    // the turned mesh after fade-out so checker UVs don't jump at rest.
    const preview = this.rotationPreview
    const brush = this.brushGeometry(s)
    const turning = preview.update(now)
    if (preview.target && (preview.target !== brush || !s.canTurn))
      preview.reset()
    const model = preview.target ? preview.model : null
    // The starting mesh stays in use through successive turns. Release it
    // only after both displays have switched to another shape.
    const displayed = model?.geometry ?? brush
    const generated = s.cylinder || s.fragment?.mesh ? displayed : null
    if (this.generated !== generated) {
      if (this.generated === this.roundGeometry) this.roundId = null
      this.generated?.dispose()
      this.generated = generated
    }
    if (!s.fly || s.hideItem) {
      this.action = null
      this.hand.visible = false
      this.bob = 0
      return turning
    }
    const animating = turning || !!this.action
    let t = 0
    if (this.action) {
      t = T.MathUtils.clamp(
        (now - this.action.start) / this.action.duration,
        0,
        1,
      )
      if (t >= 1) this.action = null
    }
    const index = s.sampling
      ? 3
      : s.presetMode
        ? 4
        : (this.action?.tool ?? s.tool)
    const visible = index < 4 || !!s.presetMode
    this.hand.visible = visible
    if (!visible) return animating
    const u = this.unit
    const size = 6.4 + 0.84 * Math.log2(s.size)
    this.tools.forEach((m, i) => (m.visible = i === index))
    this.rest.visible = index === 0
    this.shaft.visible = index !== 0
    this.block.quaternion.copy(preview.model.quaternion)
    this.block.geometry = displayed
    if (s.mode === CHECKER) {
      this.block.material = this.checked
      mapBrush(
        this.block.geometry,
        s.cylinder
          ? s.size * Math.max(s.round.diameter, s.round.length)
          : s.size,
      )
    } else {
      this.block.material = this.solid
      this.solid.color.setHex(s.color)
    }
    this.paint.material.color.setHex(s.color)
    this.block.scale.setScalar(size)
    this.brushPivot.position.set(-1.6, 1.72 + size * 0.62, -0.5)
    const swing = Math.sin(Math.PI * t) ** 2
    const pick = index === 1 || index === 4
    const motion = moving || this.bob > 0
    this.bob = T.MathUtils.damp(this.bob, moving ? 1 : 0, 14, dt)
    if (this.bob < 0.005 && !moving) this.bob = 0
    this.phase += dt * 7 * this.bob
    this.hand.scale.setScalar(u)
    this.hand.position.set(
      this.width -
        u *
          (this.inset +
            swing * (pick ? 4.4 : 3.3) -
            0.37 * this.bob * Math.sin(this.phase)),
      this.lift +
        u *
          (6.5 +
            0.38 * this.bob * Math.sin(2 * this.phase) +
            swing * (pick ? 0.75 : 1.5)),
      0,
    )
    this.hand.rotation.z = swing * (pick ? 0.18 : 0.11)
    this.shaft.rotation.set(
      0.24 + swing * 0.25,
      -0.36,
      0.39 + swing * (pick ? 0.54 : 0.42),
      'ZXY',
    )
    return animating || motion
  }
  draw(renderer) {
    if (!this.hand.visible && !this.rotationPreview.visible) return
    const autoClear = renderer.autoClear
    renderer.autoClear = false
    try {
      renderer.clearDepth()
      renderer.render(this.scene, this.camera)
    } finally {
      renderer.autoClear = autoClear
    }
  }
}
