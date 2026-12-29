// Solid stamps store min XYZ, diameter and length in bits, axis and profile.
// Pipe stamps append wall thickness and a boundary selector. Nonnegative
// selectors describe the individual convex strips used to carve a ring.
export const OUTER = -1,
  BORE = -2
export const maxThickness = (width) => Math.floor((width - 1) / 2)
export const profiles = ['diamond', 'bevel', 'octagon', 'high']
export const maxDiameter = 24
export const resolveProfile = (width, profile) =>
  profile === 3 && width < 6 ? 2 : profile
export function resolvedRound(round, size) {
  const profile = resolveProfile(round.diameter * size, round.profile)
  return {
    ...round,
    profile,
    size,
    thickness: round.hollow
      ? Math.min(round.thickness ?? 1, maxThickness(round.diameter * size))
      : 0,
  }
}
export const isCylinder = (r) => r?.length === 7 || r?.length === 9
export function cylinderAtCut(cut) {
  if (isCylinder(cut)) {
    if (cut[8] !== BORE) return cut
    // A solid core left by right-click has the diameter of the bore.
    const core = cut.slice(0, 7)
    for (const i of crossAxes[core[5]]) core[i] += cut[7]
    core[3] -= 2 * cut[7]
    return core
  }
  if (cut?.holes?.[0]?.[8] === BORE) return cut.holes[0]
}
export const cylinderSize = (r) => {
  const extent = [r[3], r[3], r[3]]
  extent[r[5]] = r[4]
  return extent
}
export const crossAxes = [
  [1, 2],
  [0, 2],
  [0, 1],
]
export function cylinderSpec(
  size,
  diameter,
  axis,
  profile,
  length,
  omit = [],
  thickness = 0,
) {
  const params = [size * diameter, size * length, axis, profile]
  if (thickness) {
    if (
      !Number.isInteger(thickness) ||
      thickness < 1 ||
      thickness > maxThickness(params[0])
    )
      throw Error('Wall thickness must leave an opening of at least 1 bit')
    params.push(thickness, OUTER)
  }
  const dims = cylinderSize([0, 0, 0, ...params])
  const skip = new Set(omit.map(([u, v]) => u * diameter + v))
  const [u, v] = crossAxes[axis]
  return { params, dims, skip, diameter, size, u, v, thickness }
}
// Quarter turns follow the editor's X, R, Z convention. Rotate the cut mask
// as well as the axis, including turns about the cylinder's own centre.
export function orientSection(axis, diameter, omit = [], rotation = []) {
  for (const [around, angle] of rotation.entries()) {
    const turns = (((angle / 90) % 4) + 4) % 4
    for (let k = 0; k < turns; k++) {
      const next = (a) => (a === around ? a : 3 - around - a)
      const target = next(axis)
      omit = omit.map((pair) => {
        const result = []
        crossAxes[axis].forEach((a, i) => {
          const positive =
            a === around || (a === (around + 1) % 3) !== (around === 1)
          result[crossAxes[target].indexOf(next(a))] = positive
            ? pair[i]
            : diameter - 1 - pair[i]
        })
        return result
      })
      axis = target
    }
  }
  return { axis, omit }
}
export function validCylinder(r) {
  const [, , , width, height, axis, profile] = r
  return (
    axis >= 0 &&
    axis < 3 &&
    profile >= 0 &&
    profile < profiles.length &&
    resolveProfile(width, profile) === profile &&
    (r.length === 7 ||
      (r[7] >= 1 &&
        r[7] <= maxThickness(width) &&
        r[8] >= BORE &&
        r[8] < [4, 4, 8, 12][profile])) &&
    height >= 1 &&
    height <= 1024 &&
    [1, 2, 4, 8, 16].some(
      (size) =>
        width % size === 0 && width / size >= 2 && width / size <= maxDiameter,
    )
  )
}
// Points ordered around the cap. Preserve the grid-aligned chamfers at 3 and 4.
export function profilePoints(width, profile) {
  const h = width / 2
  const flat =
    h - width * (width % 3 === 0 ? 1 / 3 : width % 5 === 0 ? 0.3 : 0.25)
  const quarter =
    // The lab magnifier uses these four slope endpoints in each quadrant.
    profile === 3
      ? [
          [12, 2],
          [10, 7],
          [7, 10],
          [2, 12],
        ].map(([x, y]) => [(x * width) / 24, (y * width) / 24])
      : profile === 0
        ? [[h, 0]]
        : profile === 1
          ? [
              [h, flat],
              [flat, h],
            ]
          : [
              [h, 0],
              [h * Math.SQRT1_2, h * Math.SQRT1_2],
            ]
  const points = []
  for (let n = 0; n < 4; n++) {
    for (const [x, y] of quarter) points.push([h + x, h + y])
    for (let p of quarter) [p[0], p[1]] = [-p[1], p[0]]
  }
  return points
}
// Scale about the same center to preserve the outer chamfer and side count.
export function rimPoints(width, profile, inset = 0) {
  const points = profilePoints(width, profile)
  if (!inset) return points
  const scale = (width - 2 * inset) / width
  return points.map(([x, y]) => [inset + x * scale, inset + y * scale])
}
export function cylinderPlanes(r) {
  if (r[8] >= 0) {
    const pl = cylinderPlanes([...r.slice(0, 8), BORE])[r[8]]
    return [
      ...cylinderPlanes(r.slice(0, 7)),
      {
        ...pl,
        normal: pl.normal.map((v) => -v),
        distance: (x, y, z) => -pl.distance(x, y, z),
        low: -pl.high,
        high: -pl.low,
      },
    ]
  }
  const w = r[3],
    axis = r[5],
    a = (axis + 1) % 3,
    b = (axis + 2) % 3
  const points = rimPoints(w, r[6], r[8] === BORE ? r[7] : 0),
    planes = []
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      [s, t] = points[(i + 1) % points.length]
    // Grid-aligned flats come from the bit boundaries. In a scaled picker
    // preview the bore may land between those boundaries.
    const fractional = r[8] === BORE && !Number.isInteger(r[7])
    if (!fractional && (Math.abs(x - s) < 1e-9 || Math.abs(y - t) < 1e-9))
      continue
    const length = Math.hypot(s - x, t - y),
      normal = [0, 0, 0]
    normal[a] = (t - y) / length
    normal[b] = (x - s) / length
    const offset = normal[a] * (x + r[a]) + normal[b] * (y + r[b])
    const projection = Math.abs(normal[a]) >= Math.abs(normal[b]) - 1e-9 ? a : b
    const drive = projection === a ? b : a
    planes.push({
      normal,
      length: 1,
      projection,
      drive,
      run: drive,
      way: Math.sign(normal[drive]),
      u: (projection + 1) % 3,
      v: (projection + 2) % 3,
      intercept: offset / normal[projection],
      shear: -normal[drive] / normal[projection],
      distance: (x, y, z) =>
        offset - normal[0] * x - normal[1] * y - normal[2] * z,
      low: Math.min(0, normal[a]) + Math.min(0, normal[b]) + 1e-9,
      high: Math.max(0, normal[a]) + Math.max(0, normal[b]) - 1e-9,
      density: r[6] >= 2 ? 8 : 1,
    })
  }
  return planes
}
