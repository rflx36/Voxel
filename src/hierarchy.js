import { Euler, Quaternion, Vector3, MathUtils, Matrix4 } from 'three'

export const vec = (p) => new Vector3(...p)
export const quat = (g) =>
  new Quaternion().setFromEuler(
    new Euler(...g.rotation.map(MathUtils.degToRad)),
  )
// XYZ, retaining precision near a vertical hinge. Three's default Euler
// conversion snaps to gimbal lock early enough to drift on long assemblies.
export function degrees(q) {
  const m = new Matrix4().makeRotationFromQuaternion(q.normalize()).elements
  const cosY = Math.hypot(m[0], m[4])
  return [
    cosY > 1e-12 ? Math.atan2(-m[9], m[10]) : Math.atan2(m[6], m[5]),
    Math.atan2(m[8], cosY),
    cosY > 1e-12 ? Math.atan2(-m[4], m[0]) : 0,
  ].map(MathUtils.radToDeg)
}

function checked(pose) {
  if (pose.position.some((v) => !Number.isFinite(v) || Math.abs(v) >= 1e7))
    throw Error('Position outside project range')
  return pose
}

// Groups live in the coordinate frame of the parent's pivot. Only the
// group's own geometry is offset by -pivot. Empty groups work as joints.
export function hierarchy(groups) {
  const children = groups.map(() => [])
  const roots = [],
    order = [],
    visible = [],
    depth = []
  groups.forEach(({ parent }, i) => {
    if (parent == null) roots.push(i)
    else {
      if (!Number.isInteger(parent) || !children[parent])
        throw Error('Invalid group parent')
      children[parent].push(i)
    }
  })
  function visit(i, level, shown) {
    order.push(i)
    depth[i] = level
    visible[i] = shown && groups[i].visible
    for (const j of children[i]) visit(j, level + 1, visible[i])
  }
  for (const i of roots) visit(i, 0, true)
  if (order.length !== groups.length)
    throw Error('Group hierarchy contains a cycle')
  return { order, children, visible, depth }
}

export function inBranch(groups, i, root) {
  for (; i != null; i = groups[i].parent) if (i === root) return true
  return false
}

function frameOf(groups, i) {
  const position = vec(groups[i].position),
    rotation = quat(groups[i])
  for (let j = groups[i].parent; j != null; j = groups[j].parent) {
    const q = quat(groups[j])
    position.applyQuaternion(q).add(vec(groups[j].position))
    rotation.premultiply(q)
  }
  return { position, rotation }
}

export function worldPose(groups, i) {
  const { position, rotation } = frameOf(groups, i)
  return { position: position.toArray(), rotation: degrees(rotation) }
}

export function relativePose(groups, parent, pose) {
  if (parent == null) return checked(pose)
  const frame = frameOf(groups, parent)
  const inverse = frame.rotation.invert()
  return checked({
    position: vec(pose.position)
      .sub(frame.position)
      .applyQuaternion(inverse)
      .toArray(),
    rotation: degrees(inverse.multiply(quat(pose))),
  })
}

export function reparent(groups, i, parent, keepWorld = true) {
  const g = groups[i]
  if (g.locked) throw Error('Group is locked: ' + g.name)
  if (parent != null && !groups[parent]) throw Error('Unknown parent')
  if (inBranch(groups, parent, i)) throw Error('Parent would create a cycle')
  if ((g.parent ?? null) === parent) return g
  const next = { ...g, parent }
  if (parent == null) delete next.parent
  if (keepWorld)
    Object.assign(next, relativePose(groups, parent, worldPose(groups, i)))
  return next
}

export function anchor(g, point) {
  const shift = vec(point).sub(vec(g.pivot)).applyQuaternion(quat(g))
  return checked({
    ...g,
    pivot: point,
    position: vec(g.position).add(shift).toArray(),
  })
}

// Replace entries only in a fresh array so Check and undo snapshots stay immutable.
export function setPivot(groups, i, point) {
  const delta = vec(groups[i].pivot).sub(vec(point))
  groups[i] = anchor(groups[i], point)
  groups.forEach((g, j) => {
    if (g.parent === i)
      groups[j] = checked({
        ...g,
        position: vec(g.position).add(delta).toArray(),
      })
  })
}

export function removeGroup(groups, i) {
  const parent = groups[i].parent ?? null
  const next = groups.map((g, j) => {
    if (g.parent === i) g = reparent(groups, j, parent)
    return g.parent > i ? { ...g, parent: g.parent - 1 } : g
  })
  next.splice(i, 1)
  return next
}
