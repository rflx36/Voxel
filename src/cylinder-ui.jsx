import React, { useMemo } from 'react'
import { ChevronUp, Minus, Plus, RotateCcw, X } from 'lucide-react'
import {
  profilePoints,
  rimPoints,
  maxThickness,
  crossAxes,
  resolveProfile,
  maxDiameter,
} from './cylinder.js'
import { sectionPreview } from './cross-section.js'

const names = ['Diamond', 'Bevel', 'Octagon', 'High']
function ShapeIcon({ d, p, wall = 0 }) {
  const path = (points) => 'M' + points.join('L') + 'Z'
  return (
    <svg aria-hidden="true" viewBox={`-0.15 -0.15 ${d + 0.3} ${d + 0.3}`}>
      <path
        d={
          path(profilePoints(d, p)) + (wall ? path(rimPoints(d, p, wall)) : '')
        }
        fillRule="evenodd"
        fill="currentColor"
      />
      {Array.from({ length: d - 1 }, (_, i) => i + 1).map((i) => (
        <path
          key={i}
          d={`M${i} 0v${d} M0 ${i}h${d}`}
          stroke="#181a22"
          strokeWidth=".04"
        />
      ))}
    </svg>
  )
}
function Grid({ s }) {
  const { diameter: d, profile, omit, axis } = s.round
  const p = resolveProfile(d * s.size, profile)
  const t = s.round.hollow ? s.round.thickness : 0
  const full = useMemo(
    () => sectionPreview(d, p, [], s.size, t),
    [d, p, s.size, t],
  )
  const { triangles, count, cells } = useMemo(
    () => (omit.length ? sectionPreview(d, p, omit, s.size, t) : full),
    [d, p, omit, s.size, t, full],
  )
  const axes = crossAxes[axis]
  const labels = axes.map((i) => 'XYZ'[i])
  return (
    <div className="cutPane">
      <div className="cutTitle">
        <b>Cut cells</b>
        <button
          aria-label="Restore cylinder cells"
          title="Restore all cells"
          disabled={!omit.length}
          onClick={() => s.setRound({ omit: [] })}
        >
          <RotateCcw />
        </button>
      </div>
      <div className="cutGrid" style={{ '--cells': d }}>
        <svg viewBox={`0 0 ${d} ${d}`} aria-hidden="true">
          {triangles.map((tri, i) => (
            <polygon
              key={i}
              points={tri.join(' ')}
              fill="#9edfd6"
              stroke="#498182"
              strokeWidth=".022"
            />
          ))}
        </svg>
        {Array.from({ length: d * d }, (_, i) => {
          const a = i % d,
            b = Math.floor(i / d),
            out = omit.some(([x, y]) => x === a && y === b)
          const title = labels[0] + a + ' ' + labels[1] + b
          return (
            <button
              key={i}
              title={(out ? 'Restore ' : 'Cut ') + title}
              aria-label={(out ? 'Restore ' : 'Cut ') + title}
              disabled={
                !out && (!full.cells.has(a * d + b) || cells.size === 1)
              }
              className={out ? 'hole' : ''}
              onClick={() => {
                const next = out
                  ? omit.filter(([x, y]) => x !== a || y !== b)
                  : [...omit, [a, b]]
                s.setRound({ omit: next })
              }}
            />
          )
        })}
      </div>
      <div className="cutCount">
        <span>{labels.join(' / ')}</span>
        <b>{count} tris</b>
      </div>
    </div>
  )
}

export function CylinderControls({ s }) {
  const { diameter: d, axis, length, profile: p, omit } = s.round
  const { hollow, thickness } = s.round
  const width = d * s.size,
    limit = maxThickness(width)
  const minimum = hollow && s.size === 1 ? 3 : 2
  const actual = resolveProfile(d * s.size, p)
  const first = Math.min(maxDiameter - 3, Math.max(2, d - 2))
  const columns = Array.from({ length: 4 }, (_, i) => first + i)
  const open = s.menu === 'cylinders'
  const close = () => s.menuOpen('cylinders')
  return (
    <>
      <button
        className="roundPicker"
        aria-label="Cylinder profiles"
        aria-expanded={open}
        title="Cylinder profiles and cut cells"
        onClick={close}
      >
        <ShapeIcon d={d} p={actual} wall={hollow ? thickness / s.size : 0} />
        {hollow
          ? 'Pipe'
          : p === 3
            ? actual === 3
              ? '16 sides'
              : '8 sides'
            : names[p]}{' '}
        · {d}×{d}
        {omit.length ? ' *' : ''} <ChevronUp />
      </button>
      <button
        className="along"
        title="Cycle length axis"
        aria-label={'Length axis ' + 'XYZ'[axis] + ', click to cycle'}
        onClick={() => s.turnBrush((axis + 2) % 3)}
      >
        {'XYZ'[axis]}
      </button>
      <div className="row cylLength">
        <button
          aria-label="Shorten cylinder"
          disabled={length === 1}
          onClick={() => s.setRound({ length: length - 1 })}
        >
          <Minus />
        </button>
        <span title="Length in grid steps">L {length}</span>
        <button
          aria-label="Lengthen cylinder"
          disabled={length >= 16}
          onClick={() => s.setRound({ length: length + 1 })}
        >
          <Plus />
        </button>
      </div>
      {open && (
        <div
          className="panel cylinders dialog"
          role="dialog"
          aria-label="Cylinder settings"
        >
          <div className="row cylHeader">
            <strong>Cylinder</strong>
            <span>
              Ø {d * s.size} × {length * s.size} bits ·{' '}
              {profilePoints(d, actual).length} sides
            </span>
            <button aria-label="Close cylinder settings" onClick={close}>
              <X />
            </button>
          </div>
          <label className="roundDiameter">
            Diameter
            <input
              type="range"
              aria-label="Cylinder diameter"
              min={minimum}
              max={maxDiameter}
              value={d}
              onChange={(e) => s.setRound({ diameter: Number(e.target.value) })}
            />
            <span>{d} cells</span>
          </label>
          <div className="pipeOptions">
            <button
              className="pipeToggle"
              aria-pressed={hollow}
              onClick={() => s.setRound({ hollow: !hollow })}
            >
              <span />
              Hollow
            </button>
            {hollow ? (
              <>
                <label>
                  Wall
                  <input
                    type="range"
                    aria-label="Wall thickness in bits"
                    min={1}
                    max={Math.max(1, limit)}
                    disabled={limit === 1}
                    value={thickness}
                    onChange={(e) =>
                      s.setRound({ thickness: Number(e.target.value) })
                    }
                  />
                </label>
                <div className="row wallStep">
                  <button
                    disabled={thickness <= 1}
                    aria-label="Thin wall by one bit"
                    onClick={() => s.setRound({ thickness: thickness - 1 })}
                  >
                    <Minus />
                  </button>
                  <span>
                    {thickness} {thickness === 1 ? 'bit' : 'bits'}
                  </span>
                  <button
                    disabled={thickness >= limit}
                    aria-label="Thicken wall by one bit"
                    onClick={() => s.setRound({ thickness: thickness + 1 })}
                  >
                    <Plus />
                  </button>
                </div>
                <span className="boreSize">
                  Inner Ø {width - 2 * thickness}
                </span>
              </>
            ) : (
              <span>Open the center to make a pipe.</span>
            )}
          </div>
          <div className="cylConfig">
            <div className="profileGrid">
              <span>Profile</span>
              {columns.map((n) => (
                <span key={n}>
                  {n}×{n}
                </span>
              ))}
              {names.map((name, j) => (
                <React.Fragment key={j}>
                  <b>{name}</b>
                  {columns.map((n) => (
                    <button
                      key={n}
                      title={
                        name +
                        ' · ' +
                        n * s.size +
                        ' bits wide · ' +
                        profilePoints(n, resolveProfile(n * s.size, j)).length +
                        ' sides'
                      }
                      aria-label={name + ' ' + n + ' by ' + n}
                      disabled={n < minimum}
                      aria-pressed={j === p && n === d}
                      onClick={() => s.setRound({ diameter: n, profile: j })}
                    >
                      <ShapeIcon
                        d={n}
                        p={resolveProfile(n * s.size, j)}
                        wall={
                          hollow
                            ? Math.min(maxThickness(n * s.size), thickness) /
                              s.size
                            : 0
                        }
                      />
                    </button>
                  ))}
                </React.Fragment>
              ))}
            </div>
            <Grid s={s} />
          </div>
          <div className="row cylFoot">
            <b>Axis</b>
            {['X', 'Y', 'Z'].map((name, i) => (
              <button
                key={name}
                aria-pressed={axis === i}
                onClick={() => i !== axis && s.turnBrush(3 - axis - i)}
              >
                {name}
              </button>
            ))}
            <span>
              {d * d * length * s.size ** 3 > 2097152
                ? 'Reduce length or bit size to place.'
                : p === 3 && actual === 2
                  ? 'High uses 16 sides from 6 bits across.'
                  : 'Cut or restore a cell along the full length.'}
            </span>
          </div>
        </div>
      )}
    </>
  )
}
