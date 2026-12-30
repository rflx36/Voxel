import {
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  DoubleSide,
  DataTexture,
  RedFormat,
  Vector2,
  Vector3,
  Matrix4,
} from 'three'
import { boundaryPlanes, containsPoint } from './ramp.js'
import { BLOCK, BITS_PER_STUD, bitAt, cutAt } from './mesh.js'

// Keep one block of context around the targeted block, even on an endless floor.
const span = 3 * BLOCK
const direction = (axis) => new Vector3().setComponent(axis, 1)

// A merged face may contain holes, color seams, and disconnected islands.
// Flood only exposed bits sharing an edge with the targeted surface.
function fillFace(mask, face, u, v, x, y, start) {
  const { bits, axis, cell, sign } = face
  if (!bits) {
    mask.fill(255)
    return
  }
  mask.fill(0)
  const p = cell.slice()
  const stack = [start]
  while (stack.length) {
    const i = stack.pop()
    if (mask[i]) continue
    const a = i % span,
      b = Math.floor(i / span)
    p[u] = x + a
    p[v] = y + b
    if (face.shear) {
      const otherAxis = 3 - axis - face.drive
      p[axis] = Math.floor(
        face.plane +
          face.shear * (p[face.drive] + 0.5) +
          (face.crossShear ?? 0) * (p[otherAxis] + 0.5),
      )
      const cut = cutAt(bits, ...p)
      if (!cut) continue
      const pos = p.map((v) => v + 0.5)
      pos[axis] =
        face.plane +
        face.shear * pos[face.drive] +
        (face.crossShear ?? 0) * pos[otherAxis]
      const planes = boundaryPlanes(cut)
      if (
        !planes.some(
          (other) =>
            other.projection === axis &&
            other.drive === face.drive &&
            Math.sign(other.normal[axis]) === sign &&
            other.shear === face.shear &&
            (other.crossShear ?? 0) === (face.crossShear ?? 0) &&
            Math.abs(other.intercept - face.plane) <= 1e-6,
        ) ||
        !containsPoint(cut, pos)
      )
        continue
    } else {
      p[axis] = cell[axis]
      if (bitAt(bits, ...p) == null) continue
      p[axis] += sign
      if (bitAt(bits, ...p) != null) continue
    }
    mask[i] = 255
    if (a) stack.push(i - 1)
    if (a < span - 1) stack.push(i + 1)
    if (b) stack.push(i - span)
    if (b < span - 1) stack.push(i + span)
  }
}

export class FaceGrid extends Mesh {
  constructor() {
    const texture = new DataTexture(
      new Uint8Array(span * span),
      span,
      span,
      RedFormat,
    )
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: DoubleSide,
      uniforms: {
        mask: { value: texture },
        widthBits: { value: span },
        majorStep: { value: 4 },
        center: { value: new Vector2() },
        halfSize: { value: 1 },
      },
      vertexShader: `
        varying vec2 coords;
        void main() {
          coords = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 coords;
        uniform sampler2D mask;
        uniform float widthBits, halfSize, majorStep;
        uniform vec2 center;
        float line(vec2 p, vec2 pixel, float stepSize) {
          vec2 d = abs(fract(p/stepSize + .5) - .5) * stepSize / pixel;
          vec2 a = (1. - smoothstep(vec2(.1), vec2(.95), d))
                 * (1. - smoothstep(vec2(.30), vec2(.8), pixel / stepSize));
          return max(a.x, a.y);
        }
        void main() {
          vec2 p = coords * widthBits;
          vec2 pixel = max(fwidth(p), vec2(.00001));
          float fine = line(p, pixel, 1.);
          float major = line(p, pixel, majorStep);
          float fade = 1. - smoothstep(halfSize + 5., halfSize + 11., max(abs(p.x-center.x), abs(p.y-center.y)));
          if(texture2D(mask, coords).r < .5) discard;
          vec3 ink = mix(vec3(.07,.10,.16),vec3(.91,.97,1.),major);
          float alpha = max(.47 * fine, .84 * major);
          gl_FragColor = vec4(ink, alpha * fade);
        }`,
    })
    super(new PlaneGeometry(span, span), material)
    this.visible = false
    this.matrixAutoUpdate = false
    this.renderOrder = 10
  }

  show({ face, base, w, cylinder }, baseplate = false) {
    const { axis, sign, plane, cell, bits, frame } = face
    const u = (axis + 1) % 3,
      v = (axis + 2) % 3
    const origin = (a) => Math.floor(cell[a] / BLOCK) * BLOCK - BLOCK
    const x = origin(u),
      y = origin(v)
    const start = cell[u] - x + span * (cell[v] - y)
    const uniforms = this.material.uniforms
    uniforms.majorStep.value = baseplate && !bits ? BITS_PER_STUD : 4
    const texture = uniforms.mask.value
    const mask = texture.image.data
    const prev = this.cache
    if (
      !prev ||
      prev.bits !== bits ||
      prev.axis !== axis ||
      prev.sign !== sign ||
      prev.plane !== plane ||
      prev.shear !== face.shear ||
      prev.crossShear !== face.crossShear ||
      prev.drive !== face.drive ||
      prev.x !== x ||
      prev.y !== y ||
      !mask[start]
    ) {
      fillFace(mask, face, u, v, x, y, start)
      texture.needsUpdate = true
      this.cache = {
        bits,
        axis,
        sign,
        plane,
        x,
        y,
        shear: face.shear,
        crossShear: face.crossShear,
        drive: face.drive,
      }
    }
    const tangent = (a) =>
      a === face.drive && face.shear
        ? direction(a).setComponent(axis, face.shear)
        : direction(a).setComponent(axis, face.crossShear ?? 0)
    const local = new Matrix4().makeBasis(
      tangent(u),
      tangent(v),
      direction(axis),
    )
    local.setPosition(
      new Vector3()
        .setComponent(
          axis,
          plane +
            (face.shear ?? 0) * ((u === face.drive ? x : y) + span / 2) +
            (face.crossShear ?? 0) * ((u === face.drive ? y : x) + span / 2),
        )
        .setComponent(u, x + span / 2)
        .setComponent(v, y + span / 2),
    )
    this.matrix.multiplyMatrices(frame, local)
    this.matrixWorldNeedsUpdate = true
    const du = cylinder?.dims[u] ?? w,
      dv = cylinder?.dims[v] ?? w
    uniforms.center.value.set(base[u] + du / 2 - x, base[v] + dv / 2 - y)
    uniforms.halfSize.value = Math.max(du, dv) / 2
    this.visible = true
  }
}
