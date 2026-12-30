import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { BITS_PER_STUD } from './mesh.js'

// Dimensions in studs, based on each unaccessorized block rig's bounds.
// The mannequin is editor scenery, never a project mesh or a snap target.
export const rulerDefaults = { width: 4, height: 5.18, minimum: 4.5 }
const headHeight = 1.18
const headRadius = 0.58
// Overall dimensions must fit the fixed head and leave a positive body height.
export const rulerLimits = {
  width: [2 * headRadius, 8],
  height: [1.2, 10],
  minimum: [1.2, 10],
}

function mannequin(r15) {
  const body = new T.Group()
  const material = (color) => new T.MeshLambertMaterial({ color })
  const shell = material(0xb7c1ce),
    accent = material(0x8998ad),
    light = material(0xdbe1e7)
  const part = (name, x, y, w, h, d, mat = shell) => {
    const shape = new RoundedBoxGeometry(w, h, d, 2, 0.046)
    const piece = new T.Mesh(shape, mat)
    piece.name = name
    piece.position.set(x, y, 0)
    if (r15) piece.userData.rest = piece.position.clone()
    body.add(piece)
  }
  const height = r15 ? rulerDefaults.height : 5
  const half = r15 ? headHeight / 2 : 0.5
  const profile = [
    [0, -half],
    [0.44, -half],
    [0.53, -half + 0.04],
    [headRadius, -half + 0.13],
    [headRadius, half - 0.13],
    [0.53, half - 0.04],
    [0.44, half],
    [0, half],
  ]
  const head = new T.Mesh(
    new T.LatheGeometry(
      profile.map(([x, y]) => new T.Vector2(x, y)),
      32,
    ),
    light,
  )
  head.position.y = height - half
  head.name = 'Head'
  body.add(head)
  const ink = material(0x243144)
  for (const sign of [-1, 1]) {
    const eye = new T.Mesh(new T.SphereGeometry(0.045, 10, 8), ink)
    eye.scale.set(0.84, 1.55, 0.55)
    eye.position.set(sign * 0.16, 0.09, 0.557)
    head.add(eye)
  }
  const smile = new T.Mesh(
    new T.TorusGeometry(0.18, 0.017, 6, 20, Math.PI * 0.8),
    ink,
  )
  smile.rotation.z = Math.PI * 1.1
  smile.position.set(0, 0, 0.572)
  head.add(smile)
  if (r15) {
    part('LowerTorso', 0, 2.2, 1.98, 0.4, 1, accent)
    part('UpperTorso', 0, 3.2, 1.95, 1.6, 1)
  } else part('Torso', 0, 3, 2, 2, 1)
  for (const sign of [-1, 1]) {
    const side = sign === 1 ? 'Left' : 'Right'
    const x = sign * 1.5,
      leg = sign * 0.5
    if (!r15) {
      part(side + ' Arm', x, 3, 1, 2, 1, light)
      part(side + ' Leg', leg, 1, 1, 2, 1, accent)
    } else {
      part(side + 'UpperArm', x, 3.55, 1, 0.9, 1, light)
      part(side + 'LowerArm', x, 2.705, 1, 0.79, 1)
      part(side + 'Hand', x, 2.155, 0.98, 0.31, 1.03, light)
      part(side + 'UpperLeg', leg, 1.57, 0.99, 0.86, 0.99, accent)
      part(side + 'LowerLeg', leg, 0.725, 0.99, 0.83, 0.98, shell)
      part(side + 'Foot', leg, 0.155, 1, 0.31, 1.03, accent)
    }
  }
  body.userData.volumes = pickingVolumes(4, 4, height)
  return body
}

function pickingVolumes(width, neck, height) {
  // Contiguous picking volumes cover the narrow seams between limbs.
  const box = (x, lo, hi, z) =>
    new T.Box3(new T.Vector3(-x, lo, -z), new T.Vector3(x, hi, z))
  return [
    box(width / 4, 0, neck / 2, 0.52),
    box(width / 2, neck / 2, neck, 0.52),
    box(headRadius, neck, height, 0.59),
  ]
}

function sizeR15(body, width, height) {
  // Both sliders measure the full silhouette. Scale the parts and their
  // offsets from the soles, then seat the unchanged head on the new neck.
  const neck = height - headHeight
  const sx = width / rulerDefaults.width
  const sy = neck / (rulerDefaults.height - headHeight)
  for (const part of body.children) {
    if (part.name === 'Head') {
      part.position.y = neck + headHeight / 2
      continue
    }
    part.scale.set(sx, sy, 1)
    part.position.copy(part.userData.rest).multiply(part.scale)
  }
  body.userData.volumes = pickingVolumes(width, neck, height)
}

// Ignore the dimension lines when checking occlusion. A visible body
// blocks clicks through it without becoming a surface for the brush.
export class AvatarRuler extends T.Group {
  rig = 'R15'
  sizing = { ...rulerDefaults }
  pose = null
  bodies = { R6: mannequin(false), R15: mannequin(true) }
  marks = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ vertexColors: true }),
  )
  constructor() {
    super()
    this.visible = false
    this.scale.setScalar(BITS_PER_STUD)
    this.add(this.bodies.R6, this.bodies.R15, this.marks)
    this.configure()
  }
  configure(patch = {}) {
    if (patch.rig) this.rig = patch.rig
    for (const [key, [min, max]] of Object.entries(rulerLimits)) {
      if (Number.isFinite(patch[key]))
        this.sizing[key] = T.MathUtils.clamp(patch[key], min, max)
    }
    const r15 = this.rig === 'R15'
    this.sizing.height = Math.max(this.sizing.minimum, this.sizing.height)
    const { height, width, minimum } = this.sizing
    this.height = r15 ? height : 5
    this.width = r15 ? width : 4
    this.bodies.R6.visible = !r15
    this.bodies.R15.visible = r15
    if (r15) sizeR15(this.bodies.R15, width, height)
    const positions = [],
      colors = []
    const mint = new T.Color(0x57ffdf),
      white = new T.Color(0xf2faff),
      amber = new T.Color(0xffc96e)
    const line = (x, y, u, v, color = mint) => {
      positions.push(x, y, 0, u, v, 0)
      colors.push(...color.toArray(), ...color.toArray())
    }
    const h = this.height,
      w = this.width / 2,
      x = w + 0.55
    line(x, 0, x, h)
    for (let i = 1; i < h * 4; i++) {
      const major = i % 4 === 0
      line(x, i / 4, x - (major ? 0.28 : 0.105), i / 4, major ? white : mint)
    }
    line(-w, 0.03, x + 0.12, 0.03)
    line(-w, 0.03, -w, 0.19)
    line(w, 0.03, w, 0.19)
    line(-0.65, h, x + 0.12, h)
    if (r15) line(x - 0.4, minimum, x + 0.23, minimum, amber)
    const old = this.marks.geometry
    this.marks.geometry = new T.BufferGeometry()
    this.marks.geometry.setAttribute(
      'position',
      new T.Float32BufferAttribute(positions, 3),
    )
    this.marks.geometry.setAttribute(
      'color',
      new T.Float32BufferAttribute(colors, 3),
    )
    old.dispose()
    this.updateMatrixWorld(true)
  }
  // Only a horizontal surface can support the reference. Snap its feet
  // in that surface's coordinates, including on translated groups.
  target(ray, meshes, floor, yaw) {
    const surfaces = floor.visible ? [...meshes, floor] : meshes
    const hit = ray.intersectObjects(surfaces, false)[0]
    if (
      !hit ||
      hit.face.normal.clone().transformDirection(hit.object.matrixWorld).y <
        0.9999
    )
      return null
    const point = hit.object.worldToLocal(hit.point.clone())
    for (let i = 0; i < 3; i++) {
      if (Math.abs(hit.face.normal.getComponent(i)) < 0.001)
        point.setComponent(i, Math.round(point.getComponent(i)))
    }
    return { point: hit.object.localToWorld(point), yaw }
  }
  display(pose = this.pose) {
    this.visible = !!pose
    if (!pose) return
    this.position.copy(pose.point)
    this.rotation.y = pose.yaw
    this.updateMatrixWorld(true)
  }
  blocks(ray, distance = Infinity) {
    if (!this.visible) return false
    const body = this.bodies[this.rig]
    const local = ray.ray
      .clone()
      .applyMatrix4(body.matrixWorld.clone().invert())
    const p = new T.Vector3()
    return body.userData.volumes.some(
      (box) =>
        box.containsPoint(local.origin) ||
        (local.intersectBox(box, p) &&
          p.applyMatrix4(body.matrixWorld).distanceTo(ray.ray.origin) <
            distance),
    )
  }
}
