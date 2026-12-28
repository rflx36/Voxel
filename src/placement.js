import { Vector3, Quaternion, Matrix4 } from 'three'
import { pickedPaint } from './paint.js'
import { liveBits } from './project.js'
import { isCylinder, cylinderSpec } from './cylinder.js'
import { sectionInsets } from './cross-section.js'
import { planSlope } from './slope-placement.js'
import {
  dimensions as rampDimensions,
  orientations,
  cornerRun,
  rampPlanes,
} from './ramp.js'
import { bitAt, BLOCK, cutAt } from './mesh.js'

const identity = new Matrix4()
const up = new Vector3(0, 1, 0)
const epsilon = 1e-5
const unitAxis = (n) => n.toArray().findIndex((x) => Math.abs(x) > 1 - 1e-10)

// A cap's centre can be an ordinary solid bit. Find its clipped perimeter
// so a second stamp lines up even when the pointer is off centre.
function matchingCap(bits, cell, axis, params) {
  const [width, , , profile] = params
  const p = cell.slice()
  const a = (axis + 1) % 3,
    b = (axis + 2) % 3
  for (let d = 0; d < width; d++)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      p[a] = cell[a] + dx * d
      p[b] = cell[b] + dy * d
      const cut = cutAt(bits, ...p)
      if (
        isCylinder(cut) &&
        cut[5] === axis &&
        cut[3] === width &&
        cut[6] === profile &&
        cell.every((v, i) => i === axis || (v >= cut[i] && v < cut[i] + width))
      )
        return cut
    }
}
// The visible terrain is the only valid non-model target. A grazing ray
// toward the horizon cannot create a distant, apparently floating block.
export function surfaceHit(
  raycaster,
  objects,
  floor,
  s,
  tool,
  separate = s.separateSlope,
) {
  const hit = raycaster.intersectObjects(
    objects.filter((o, i) => o.visible && (!s.focused || i === s.active)),
    true,
  )[0]
  const ground =
    floor.visible && raycaster.ray.origin.y > 0 && raycaster.ray.direction.y < 0
      ? raycaster.intersectObject(floor, false)[0]
      : null
  const onGround = ground && (!hit || ground.distance < hit.distance - epsilon)
  if (onGround && (tool !== 0 || ground.distance > 24 * BLOCK)) return
  if (!onGround && !hit) return

  const empty = tool === 0 && !s.current.bits.size && s.current.visible
  const index = empty || onGround ? s.active : hit.object.userData.index
  const group = s.groups[index]
  if (!group.visible) return
  const world = onGround ? ground.point.setY(0) : hit.point
  let frame = objects[index].children[0].matrixWorld
  let newGroup = false
  if (empty) frame = onGround ? identity : hit.object.matrixWorld

  // A tilted or vertically offset grid would leave full blocks straddling
  // two brush cells. Use a ground-aligned grid for the entire block.
  if (onGround && !empty) {
    const inv = frame.clone().invert()
    const axis = unitAxis(up.clone().transformDirection(inv))
    const d =
      axis < 0 ? Infinity : world.clone().applyMatrix4(inv).getComponent(axis)
    if (axis < 0 || Math.abs(d - Math.round(d / BLOCK) * BLOCK) > epsilon) {
      if (s.focused) return
      frame = identity
      newGroup = true
    }
  }
  const inverse = frame.clone().invert()
  const support = onGround ? null : s.groups[hit.object.userData.index]
  const supportBits = support ? liveBits(support) : null
  // Mesh triangles precede the live voxel triangles in the shared geometry.
  const manual =
    !!support?.surface && hit.faceIndex < support.surface.faces.length
  const n = onGround
    ? up.clone().transformDirection(inverse)
    : hit.face.normal.clone()
  const local = world.clone().applyMatrix4(inverse)
  if (manual) {
    if (tool !== 0)
      return {
        index,
        manual: true,
        point: local.toArray(),
        base: [0, 0, 0],
        color: pickedPaint(hit) ?? support.surface.faces[hit.faceIndex]?.[3],
      }
    // A manually tilted triangle has no ramp metadata. Attach on the
    // closest local grid axis and snap toward the surface to avoid a gap.
    const abs = n.toArray().map(Math.abs)
    const a = abs.indexOf(Math.max(...abs)),
      sgn = Math.sign(n.getComponent(a))
    n.set(0, 0, 0).setComponent(a, sgn)
    const depth = local.getComponent(a)
    local.setComponent(a, sgn * Math.floor(sgn * depth + epsilon))
  }
  const diagonal = unitAxis(n) < 0
  let axis = unitAxis(n)
  const cell = local.clone().addScaledVector(n, -0.005).floor()
  // A ray exactly along a voxel edge can round to the empty neighbor.
  // Move infinitesimally toward the triangle interior in that case.
  if (support && !manual && bitAt(supportBits, ...cell.toArray()) == null) {
    const { a, b, c } = hit.face,
      pos = hit.object.geometry.attributes.position
    const center = new Vector3()
    for (const i of [a, b, c])
      center.add(new Vector3().fromBufferAttribute(pos, i))
    cell
      .copy(local)
      .lerp(center.divideScalar(3), 1e-7)
      .addScaledVector(n, -0.005)
      .floor()
    if (bitAt(supportBits, ...cell.toArray()) == null) return
  }
  let previous, selectedPlane
  if (diagonal) {
    // A ray can land on a grid line between two cut cells.
    const p = cell.toArray()
    for (const dx of [0, 1, -1])
      for (const dy of [0, 1, -1])
        for (const dz of [0, 1, -1]) {
          if (previous) break
          const q = [p[0] + dx, p[1] + dy, p[2] + dz]
          const r = cutAt(supportBits, ...q)
          if (
            r &&
            q.every(
              (v, i) =>
                local.getComponent(i) >= v - epsilon &&
                local.getComponent(i) <= v + 1 + epsilon,
            ) &&
            (selectedPlane = rampPlanes(r).find(
              (pl) =>
                Math.abs(pl.distance(...local.toArray())) <
                  epsilon * pl.length &&
                n.dot(new Vector3(...pl.normal)) > 0.99999,
            ))
          ) {
            previous = r
            cell.fromArray(q)
          }
        }
    if (!previous) return
    axis = isCylinder(previous)
      ? selectedPlane.projection
      : orientations[previous[5]].axis
  }
  const color =
    support && !manual ? bitAt(supportBits, ...cell.toArray()) : undefined
  const w = tool === 3 || tool === 7 ? 1 : s.size
  const fine = s.fly && s.precision && s.tool < 2 && tool < 2
  const sign = Math.sign(n.getComponent(axis))
  const plane = Math.round(local.getComponent(axis))
  // Slide the brush by one bit across the face. The near end is always
  // flush with the surface, even for cuts into an off-grid ledge.
  const base = cell.toArray().map((v, i) => {
    if (!fine) return Math.floor(v / w) * w
    return w === 1 ? v : Math.round(local.getComponent(i)) - w / 2
  })
  // Carving selects the exposed patch of the existing mesh. Placement
  // selects the incoming brush's contact face, even across an automatic merge.
  const target =
    tool === 1
      ? {
          frame,
          axis: selectedPlane?.projection ?? axis,
          plane: selectedPlane?.intercept ?? plane,
          drive: selectedPlane?.drive,
          shear: selectedPlane?.shear ?? 0,
          start: base.slice(),
          w,
          geometry: hit.object.geometry,
          triangle: hit.faceIndex,
          sign: Math.sign(n.getComponent(selectedPlane?.projection ?? axis)),
        }
      : tool === 0
        ? {
            frame,
            axis,
            sign,
            start: base.slice(),
            w,
            direction: s.slope ? (s.direction ?? 0) : null,
          }
        : null
  if (diagonal) {
    if (fine) base[axis] = cell.getComponent(axis) + (sign > 0 ? 1 - w : 0)
  } else if (tool === 0 || fine)
    base[axis] = plane - ((tool === 0 ? sign < 0 : sign > 0) ? w : 0)
  if (tool === 1) target.start = base.slice()
  if (tool === 0) {
    target.start[axis] = base[axis]
    // A cube on a diagonal fills the selected cut cells in place.
    if (diagonal && !s.slope) target.sign = -sign
  }
  let cylinder,
    contactInset = 0
  if (tool === 0 && s.cylinder) {
    const { diameter, axis: along, profile, length } = s.round
    cylinder = cylinderSpec(w, diameter, along, profile, length, s.round.omit)
    const { dims, params } = cylinder
    const cap =
      axis === along &&
      !fine &&
      !separate &&
      supportBits &&
      !manual &&
      !diagonal &&
      matchingCap(supportBits, cell.toArray(), axis, params)
    for (let i = 0; i < 3; i++) {
      if (i === axis) {
        const end = diagonal ? cell.getComponent(i) + (sign < 0 ? 1 : 0) : plane
        base[i] = end - (sign < 0 ? dims[i] : 0)
      } else {
        const step = fine ? 1 : w
        base[i] = cap
          ? cap[i]
          : Math.round((local.getComponent(i) - dims[i] / 2) / step) * step
      }
    }
    if (along !== axis && cylinder.skip.size) {
      const inset =
        sectionInsets(s.round)[axis === cylinder.u ? 0 : 1][sign > 0 ? 0 : 1] *
        w
      contactInset = Math.floor(inset + epsilon)
      base[axis] -= sign * contactInset
    }
    target.start = base.slice()
    target.cylinder = cylinder
    target.capSign =
      along === axis
        ? -sign
        : raycaster.ray.direction
              .clone()
              .transformDirection(inverse)
              .getComponent(along) > 0
          ? -1
          : 1
  }
  let ramp
  if (tool === 0 && s.slope) {
    if (isCylinder(previous)) return
    if (diagonal && empty) return
    const facing = orientations[s.direction ?? 0]
    const runs = facing.corner ? [facing, cornerRun(facing)] : [facing]
    let growAxis = axis,
      growSign = sign
    if (diagonal) {
      // Near the toe, show the next end face. Near the peak, show the
      // next base. In the middle the viewing direction resolves the choice.
      const approach = raycaster.ray.direction
        .clone()
        .transformDirection(inverse)
        .negate()
      const run = selectedPlane.run
      const t =
        (local.getComponent(run) - previous[run]) /
        rampDimensions(previous)[run]
      const downhill = selectedPlane.way > 0 ? t : 1 - t
      const fromFront =
        approach.getComponent(run) *
          selectedPlane.way *
          Math.abs(n.getComponent(axis)) >
        approach.getComponent(axis) * sign * Math.abs(n.getComponent(run)) +
          epsilon
      if (downhill >= 2 / 3 || (downhill > 1 / 3 && fromFront)) {
        growAxis = run
        growSign = selectedPlane.way
      }
    }
    ramp = planSlope(
      newGroup ? new Map() : liveBits(group),
      base,
      w,
      s.direction ?? 0,
      !separate,
      previous,
      growAxis,
      growSign,
    )
    if (!ramp) return
    if (previous) {
      target.axis = growAxis
      target.sign = growSign
      if (separate || previous[5] !== ramp[5]) target.start = ramp.slice(0, 3)
      else {
        const extent = rampDimensions(previous)
        target.start[growAxis] =
          previous[growAxis] + (growSign > 0 ? extent[growAxis] : -w)
        // Snap the incoming piece at the low edge or peak, even when
        // the merged slope spans several brush lengths.
        const o = orientations[previous[5]]
        const align = (a, dir) =>
          (target.start[a] = previous[a] + (dir < 0 ? extent[a] - w : 0))
        if (growAxis === o.axis) {
          for (const p of rampPlanes(previous)) align(p.run, p.way)
        } else align(o.axis, o.sign)
      }
    }
    // A side attachment needs a solid contact, not an empty vertical edge.
    if (!diagonal && !onGround) {
      if (runs.some((p) => axis === p.run && sign === -p.way)) return
    }
  }
  const face = fine
    ? {
        frame,
        axis,
        sign,
        plane,
        cell: cell.toArray(),
        bits: manual ? undefined : supportBits,
      }
    : undefined
  if (face && diagonal) {
    const { projection, drive, intercept, shear } = selectedPlane
    face.axis = projection
    face.drive = drive
    face.plane = intercept
    face.shear = shear
    face.sign = Math.sign(n.getComponent(projection))
  }
  const origin = ramp ? ramp.slice(0, 3) : base
  const dimensions = cylinder?.dims ?? (ramp ? rampDimensions(ramp) : [w, w, w])
  const center = origin.map((v, i) => v + dimensions[i] / 2)
  const position = new Vector3(...center).applyMatrix4(frame)
  const rotation = new Quaternion().setFromRotationMatrix(frame)
  if (tool === 0) {
    // A held placement click must stop before the placed block encloses the eye.
    const eye = raycaster.ray.origin.clone().applyMatrix4(inverse).toArray()
    if (
      s.fly &&
      origin.every(
        (v, i) =>
          eye[i] >= v - epsilon && eye[i] <= v + dimensions[i] + epsilon,
      ) &&
      (!ramp || rampPlanes(ramp).every((pl) => pl.distance(...eye) >= -epsilon))
    )
      return
    const m = frame.elements
    const lowest =
      position.y -
      dimensions.reduce(
        (sum, d, i) => sum + (d * Math.abs(m[1 + 4 * i])) / 2,
        0,
      )
    if (lowest + Math.max(0, sign * m[1 + 4 * axis]) * contactInset < -epsilon)
      return
  }
  const point = diagonal
    ? local.toArray()
    : cell.addScalar(0.5).addScaledVector(n, 0.5).toArray()
  const first =
    empty || newGroup
      ? {
          pivot: center,
          position: position.toArray(),
          rotation: onGround ? [0, 0, 0] : support.rotation.slice(),
        }
      : undefined
  return {
    index,
    base,
    color,
    point,
    w,
    position,
    rotation,
    first,
    newGroup,
    ramp,
    cylinder,
    target,
    face,
  }
}
