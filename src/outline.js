import { EdgesGeometry, ShapeUtils, Vector2 } from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { clip, square, sidePatch, inclinePatch } from './ramp-mesh.js'
import { profilePoints, crossAxes, rimPoints } from './cylinder.js'
import { sectionPreview } from './cross-section.js'
import { rampPlanes } from './ramp.js'

function edges(shape) {
  return new LineSegmentsGeometry().fromEdgesGeometry(new EdgesGeometry(shape))
}

// Use brush-local coordinates so both ends of every joint share a hue,
// even as the camera moves. The dark rim keeps the spectrum readable on white.
function rainbow() {
  const m = new LineMaterial({
    linewidth: 3.5,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    fog: false,
  })
  m.uniforms.cycle = { value: 0 }
  m.vertexShader =
    'varying float tintOffset;\n' +
    m.vertexShader.replace(
      'void main() {',
      `
    void main() {
      vec3 point = position.y < 0.5 ? instanceStart : instanceEnd;
      tintOffset = dot(point, vec3(.48,.31,.21));
  `,
    )
  m.fragmentShader =
    'uniform float cycle; varying float tintOffset;\n' +
    m.fragmentShader.replace(
      '#include <color_fragment>',
      `
    vec3 wave = abs(fract(tintOffset - cycle + vec3(0., 2./3., 1./3.)) * 6. - 3.);
    vec3 rgb = clamp(wave-1.,0.,1.);
    float rim = smoothstep(.5, .94, abs(vUv.x));
    diffuseColor.rgb = mix(vec3(.018)+.982*rgb*rgb, vec3(.009), rim);
  `,
    )
  return m
}

// The near side of the unit brush is independent of the existing mesh
// and of the eventual length of an automatically merged wedge.
function brushFace({ axis, sign, direction }) {
  const offset = sign > 0 ? 0 : 1
  const r = direction == null ? null : [0, 0, 0, 1, 1, direction]
  let ring = r
    ? (sidePatch(axis, offset, 0, 0, r, null)[0] ?? [])
    : square(0, 0)
  let lift = (p) => {
    const point = [0, 0, 0]
    point[axis] = offset
    point[(axis + 1) % 3] = p.x
    point[(axis + 2) % 3] = p.y
    return point.map((c) => c - 0.5)
  }
  // An upside-down wedge may rest on the tip. Show the inclined face
  // pointing into the support when no axis-aligned polygon exists.
  if (Math.abs(ShapeUtils.area(ring)) < 1e-8) {
    const pl = rampPlanes(r).find((p) => p.normal[axis] * sign < 0)
    if (!pl) return []
    ring = inclinePatch(r, [0, 0, 0], pl)
    lift = (p) => {
      const point = []
      point[pl.u] = p.x
      point[pl.v] = p.y
      point[pl.projection] = pl.intercept + pl.shear * point[pl.drive]
      return point.map((c) => c - 0.5)
    }
  }
  const points = ring.map(lift)
  return points.flatMap((p, i) => [...p, ...points[(i + 1) % points.length]])
}

// Work in projected brush coordinates. Clip the hit plane to one snapped
// brush footprint and cancel shared triangle edges, including the diagonal.
export function traceTarget(target) {
  const { axis, geometry, triangle, plane, drive, shear, start, w, sign } =
    target
  if (target.cylinder) {
    const [diameter, length, along, profile] = target.cylinder.params
    const { skip, diameter: d, thickness, size } = target.cylinder
    const [u, v] = crossAxes[along]
    const lift = ([x, y]) => {
      const p = []
      p[u] = x / d - 0.5
      p[v] = y / d - 0.5
      p[along] = (target.capSign * length) / (2 * diameter)
      return p
    }
    let ring, points
    if (skip.size) {
      const omit = [...skip].map((i) => [Math.floor(i / d), i % d])
      const { triangles } = sectionPreview(d, profile, omit, size, thickness)
      const edges = new Map()
      for (const tri of triangles)
        for (let i = 0; i < 3; i++) {
          const a = tri[i],
            b = tri[(i + 1) % 3],
            key = [a.join(), b.join()].sort().join('|')
          if (!edges.delete(key)) edges.set(key, [lift(a), lift(b)])
        }
      ring = [...edges.values()].flat()
      points = ring.flat()
    } else {
      ring = profilePoints(d, profile).map(lift)
      points = ring.flatMap((p, i) => [...p, ...ring[(i + 1) % ring.length]])
      if (thickness) {
        const bore = rimPoints(d, profile, thickness / size).map(lift)
        points.push(
          ...bore.flatMap((p, i) => [...p, ...bore[(i + 1) % bore.length]]),
        )
      }
    }
    if (along !== axis) {
      // Two rails indicate the full length when the cap is edge-on.
      const across = 3 - axis - along
      for (const sign of [-1, 1]) {
        const end = ring
          .slice()
          .sort((a, b) => sign * (a[across] - b[across]))[0]
        const other = end.slice()
        other[along] *= -1
        points.push(...end, ...other)
      }
    }
    return points
  }
  if (!geometry) return brushFace(target)
  const u = (axis + 1) % 3,
    v = (axis + 2) % 3
  const lift = (p) => {
    const point = [0, 0, 0]
    point[u] = p.x - 0.5
    point[v] = p.y - 0.5
    point[axis] = shear
      ? point[drive] * shear +
        point[3 - axis - drive] * (target.crossShear ?? 0)
      : 0
    return point
  }
  const edges = []
  const add = (a, b) => edges.push(...lift(a), ...lift(b))
  const { position, normal } = geometry.attributes
  const index = geometry.index
  const vertex = (i) => (index ? index.getX(i) : i)
  const count = index?.count ?? position.count
  const links = new Map(),
    polys = new Map()
  const coord = (i, a) => position.getComponent(i, a)
  const id = (p) => Math.round(p.x * 1e6) + ',' + Math.round(p.y * 1e6)
  const tilt = (j) =>
    shear
      ? coord(j, drive) * shear +
        coord(j, 3 - axis - drive) * (target.crossShear ?? 0)
      : 0
  const seed = vertex(triangle * 3)
  for (let i = 0; i < count; i += 3) {
    const a = vertex(i)
    if (
      normal.getComponent(a, axis) * sign <= 0 ||
      Math.abs(normal.getComponent(a, axis) - normal.getComponent(seed, axis)) >
        1e-5 ||
      Math.abs(coord(a, axis) - plane - tilt(a)) > 0.005
    )
      continue
    const ids = [a, vertex(i + 1), vertex(i + 2)]
    if (ids.some((j) => Math.abs(coord(j, axis) - plane - tilt(j)) > 0.005))
      continue
    let poly = ids.map(
      (j) =>
        new Vector2((coord(j, u) - start[u]) / w, (coord(j, v) - start[v]) / w),
    )
    poly = clip(
      clip(poly, (p) => p.x),
      (p) => 1 - p.x,
    )
    poly = clip(
      clip(poly, (p) => p.y),
      (p) => 1 - p.y,
    )
    if (shear) {
      const depth = (p) =>
        plane +
        shear * (start[drive] + w * (drive === u ? p.x : p.y)) +
        (target.crossShear ?? 0) *
          (start[3 - axis - drive] + w * (drive === u ? p.y : p.x)) -
        start[axis]
      poly = clip(clip(poly, depth), (p) => w - depth(p))
    }
    if (poly.length < 3 || Math.abs(ShapeUtils.area(poly)) < 1e-10) continue
    const sides = []
    polys.set(i / 3, sides)
    for (let k = 0; k < poly.length; k++) {
      const from = poly[k],
        to = poly[(k + 1) % poly.length],
        x = id(from),
        y = id(to)
      if (x === y) continue
      const key = x < y ? x + ';' + y : y + ';' + x
      if (!links.has(key)) links.set(key, [])
      const neighbors = links.get(key)
      neighbors.push(i / 3)
      sides.push({ from, to, neighbors })
    }
  }
  // A second island inside the brush rectangle is a different face.
  const connected = new Set([
    polys.has(triangle) ? triangle : polys.keys().next().value,
  ])
  for (const i of connected)
    for (const side of polys.get(i) || []) {
      if (side.neighbors.length === 1) add(side.from, side.to)
      else for (const j of side.neighbors) connected.add(j)
    }
  return edges
}

export class BrushOutline extends LineSegments2 {
  constructor(cube) {
    super(edges(cube), rainbow())
    this.placement = this.material
    this.plain = new LineMaterial({
      linewidth: 1.35,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      fog: false,
    })
    this.box = this.geometry
    this.renderOrder = 12
  }
  show(target, cursor) {
    if (!target) {
      this.material = this.plain
      this.geometry = this.box
      return true
    }
    this.material = this.placement
    const { frame, geometry, triangle, axis, plane, shear, drive, start, w } =
      target
    const center = start.map((x, i) => x + (target.cylinder?.dims[i] ?? w) / 2)
    if (geometry)
      center[axis] =
        plane +
        (shear
          ? center[drive] * shear +
            center[3 - axis - drive] * (target.crossShear ?? 0)
          : 0)
    cursor.position.fromArray(center).applyMatrix4(frame)
    cursor.scale.setScalar(target.cylinder?.params[0] ?? w)
    if (target.fragment) {
      if (this.last?.fragment !== target.fragment) {
        this.patch?.dispose()
        this.patch = edges(target.fragment)
        this.last = { fragment: target.fragment }
      }
      this.geometry = this.patch
      return true
    }
    const key = geometry
      ? [triangle, axis, ...center, start[axis], w].join()
      : [
          axis,
          target.sign,
          target.direction,
          target.capSign,
          target.cylinder?.params,
          ...(target.cylinder?.skip ?? []),
        ].join()
    if (this.last?.geometry !== geometry || this.last?.key !== key) {
      const points = traceTarget(target)
      this.last = { geometry, key }
      this.patch?.dispose()
      this.patch = points.length
        ? new LineSegmentsGeometry().setPositions(points)
        : null
    }
    if (!this.patch) return false
    this.geometry = this.patch
    return true
  }
  animate(now) {
    if (this.material !== this.placement) return false
    this.placement.uniforms.cycle.value = (now % 3200) / 3200
    return true
  }
}
