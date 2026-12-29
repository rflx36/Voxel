import { BORE, crossAxes } from './cylinder.js'
import { coverage, rampPlanes } from './ramp.js'
import { subtractCut } from './ramp-mesh.js'

// The grid supplies the four axial flats, including those on the bore.
// Share boundary descriptors down the whole length so the mesher can
// discard shared faces and merge coplanar strips.
const pipes = new WeakMap()
// A fully open cell returns null. Outside the bore, undefined keeps the
// standard outer-cylinder behavior. Only intersected cells need both walls.
export function pipeAt(outer, x, y, z) {
  const [u, v] = crossAxes[outer[5]],
    w = outer[3],
    t = outer[7]
  const p = [x, y, z],
    a = p[u] - outer[u],
    b = p[v] - outer[v]
  if (a + 1 <= t || b + 1 <= t || a >= w - t || b >= w - t) return
  let pipe = pipes.get(outer)
  if (!pipe) {
    const bore = [...outer.slice(0, 8), BORE]
    pipe = {
      bore,
      inner: { solid: null, holes: [bore] },
      both: { solid: outer, holes: [bore] },
    }
    pipes.set(outer, pipe)
  }
  const kind = coverage(pipe.bore, x, y, z)
  return kind === 2 ? null : kind === 1 ? pipe : undefined
}

// Subtracting a pipe preserves both the core and the material outside
// the rim. A thin wall can cross both boundaries within a single bit.
export function carveWall(pipe, shape, previous, p) {
  if (previous?.holes?.[0]?.join() === pipe.bore.join()) return null
  if (!previous && shape === 2) return pipe.bore
  pipe.strips ??= rampPlanes(pipe.bore).map((_, i) => ({
    stamp: [...pipe.bore.slice(0, 8), i],
    cache: new Map(),
  }))
  let left = previous
  for (const { stamp, cache } of pipe.strips) {
    if (!coverage(stamp, ...p)) continue
    left = subtractCut(left, stamp, p, cache)
    if (left === null) break
  }
  return left
}
