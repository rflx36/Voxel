import { orientations, wedge, containsPoint } from './ramp.js'
import { BoxGeometry, EdgesGeometry, Group, Vector3 } from 'three'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'

// Both buttons set the same first corner. Retain both sides of the contact
// plane so the second button alone decides which volume is edited.
export function fillCorner(place, carve) {
  const primary = place ?? carve
  if (!primary || primary.manual) return
  return { place, carve: carve?.manual ? undefined : carve, primary }
}

export const fillShapes = ['Block', 'Ramp', 'Repeat']

export function fillRegion(
  from,
  to,
  size,
  remove = false,
  shape = 'Block',
  direction = 0,
) {
  if (!from || !to) return
  const a = remove ? from.carve : from.place,
    b = remove ? to.carve : to.place
  if (
    !a ||
    !b ||
    a.index !== b.index ||
    !!a.newGroup !== !!b.newGroup ||
    !a.target.frame.equals(b.target.frame)
  )
    return
  // Use the first contact as the grid origin, even on an offset ledge.
  const steps = a.base.map((v, i) => Math.round((b.base[i] - v) / size))
  const base = a.base.map((v, i) => v + Math.min(0, steps[i]) * size)
  const extent = steps.map((n) => (1 + Math.abs(n)) * size)
  const region = { ...a, base, extent, w: size }
  if (shape === 'Repeat') region.tileDirection = direction
  if (shape === 'Ramp') {
    const { axis, run } = orientations[direction]
    region.ramp = [
      ...base,
      size,
      extent[axis],
      direction,
      extent[run],
      extent[3 - axis - run],
    ]
  }
  return region
}

export function fillError(hit, eye) {
  if (!hit) return 'Choose both corners on the same build grid'
  if (hit.extent.reduce((a, b) => a * b) > 2097152)
    return 'Reduce selection to 2,097,152 bits or fewer'
  if (hit.ramp && hit.extent.some((n) => n > 1024))
    return 'A continuous ramp can span up to 1,024 bits per axis'
  if (hit.base.some((n, i) => n < -64000 || n + hit.extent[i] > 64000))
    return 'Selection outside the project grid'
  if (!hit.target.geometry) {
    const m = hit.target.frame.elements
    const low = hit.base.reduce(
      (v, x, i) =>
        v + x * m[4 * i + 1] + Math.min(0, hit.extent[i] * m[4 * i + 1]),
      m[13],
    )
    if (low < -1e-5) return 'Fill would extend below the ground'
  }
  if (eye) {
    const frame = hit.target.frame
    const p = eye.clone().applyMatrix4(frame.clone().invert()).toArray()
    if (
      p.every((v, i) => v >= hit.base[i] && v <= hit.base[i] + hit.extent[i])
    ) {
      let shape = hit.ramp
      if (hit.tileDirection != null) {
        const step = hit.w
        const start = hit.base.map(
          (v, i) =>
            v +
            Math.min(
              hit.extent[i] - step,
              Math.floor((p[i] - v) / step) * step,
            ),
        )
        shape = [...start, step, step, hit.tileDirection]
      }
      if (!shape || containsPoint(shape, p)) return 'Move outside the fill area'
    }
  }
}

// Repeated wedges share side faces along the width. Draw those prisms
// once, with a bounded preview for very large fills.
function fillOutline(direction, rows, columns) {
  const { axis, run } = orientations[direction]
  const unit = wedge(direction)
  const edges = new EdgesGeometry(unit)
  const points = edges.attributes.position.array
  const positions = []
  const dense = rows * columns > 512
  const steps = (count) =>
    dense && count > 2
      ? [0, count - 1]
      : Array.from({ length: count }, (_, i) => i)
  const across = steps(columns)
  for (const row of steps(rows))
    for (const col of across) {
      for (let i = 0; i < points.length; i += 3) {
        const p = [points[i], points[i + 1], points[i + 2]]
        p[axis] = (p[axis] + 0.5 + row) / rows - 0.5
        p[run] = (p[run] + 0.5 + col) / columns - 0.5
        positions.push(...p)
      }
    }
  if (dense) {
    const box = new BoxGeometry()
    const frame = new EdgesGeometry(box)
    positions.push(...frame.attributes.position.array)
    frame.dispose()
    box.dispose()
  }
  unit.dispose()
  edges.dispose()
  return new LineSegmentsGeometry().setPositions(positions)
}

export class FillPreview extends Group {
  constructor(canvas) {
    super()
    const geo = new LineSegmentsGeometry().fromEdgesGeometry(
      new EdgesGeometry(new BoxGeometry()),
    )
    const box = (color, linewidth) => {
      const m = new LineMaterial({
        color,
        linewidth,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        fog: false,
      })
      const line = new LineSegments2(geo, m)
      line.renderOrder = 13
      this.add(line)
      return line
    }
    this.box = geo
    this.addBox = box(0x54f3d3, 2.5)
    this.removeBox = box(0xff879d, 2.3)
    this.marker = box(0xffdf8d, 3)
    const label = (type) => {
      const el = document.createElement('div')
      el.className = 'fillTag ' + type
      el.hidden = true
      canvas.parentElement.appendChild(el)
      return el
    }
    this.from = label('from')
    this.to = label('to')
    this.info = label('info')
    this.hide()
  }
  hide() {
    this.visible = false
    this.from.hidden = this.to.hidden = this.info.hidden = true
  }
  show(from, to, size, cam, shape = 'Block', direction = 0) {
    if (!from && !to) return
    this.visible = true
    const draw = (line, hit) => {
      line.visible = !!hit
      if (!hit) return
      const dims = hit.extent ?? [size, size, size]
      const turn = hit.ramp?.[5] ?? hit.tileDirection
      if (turn == null) line.geometry = this.box
      else {
        const { axis, run } = orientations[turn]
        const rows = hit.tileDirection == null ? 1 : dims[axis] / size
        const columns = hit.tileDirection == null ? 1 : dims[run] / size
        const key = [turn, rows, columns].join()
        if (line.shapeKey !== key) {
          line.outline?.dispose()
          line.outline = fillOutline(turn, rows, columns)
          line.shapeKey = key
        }
        line.geometry = line.outline
      }
      line.scale.fromArray(dims)
      line.position
        .fromArray(hit.base)
        .addScaledVector(line.scale, 0.5)
        .applyMatrix4(hit.target.frame)
      line.quaternion.setFromRotationMatrix(hit.target.frame)
    }
    const tag = (el, hit, text) => {
      if (!hit) return
      const p = new Vector3().copy(hit.position).project(cam)
      if (Math.abs(p.z) > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return
      el.textContent = text
      el.hidden = false
      el.style.left = (p.x + 1) * 50 + '%'
      el.style.top = (1 - p.y) * 50 + '%'
    }
    const place = fillRegion(from ?? to, to, size, false, shape, direction)
    const remove = fillRegion(from ?? to, to, size, true, shape, direction)
    this.gridRotation = (place ?? remove ?? from?.primary)?.rotation
    draw(this.addBox, place)
    draw(this.removeBox, (from || !place) && remove)
    draw(this.marker, from?.primary)
    tag(this.from, from?.primary, 'From')
    if (!from) return
    tag(this.to, to?.primary, 'To')
    const dims = (hit) => hit.extent.map((n) => n / size).join(' × ')
    this.info.hidden = false
    const info =
      [
        place &&
          (shape === 'Marquee'
            ? 'Select  '
            : 'LMB ' + shape.toLowerCase() + '  ') + dims(place),
        remove && 'RMB remove  ' + dims(remove),
      ]
        .filter(Boolean)
        .join('     ·     ') || 'Aim at the same grid'
    if (this.info.textContent !== info) this.info.textContent = info
  }
}
