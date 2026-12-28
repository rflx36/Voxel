import React, { useMemo } from 'react'
import { ChevronUp, Minus, Plus, RotateCcw, X } from 'lucide-react'
import { profilePoints, crossAxes } from './cylinder.js'
import { sectionPreview } from './cross-section.js'
import { bitAt, bitCount } from './mesh.js'

const names = ['Diamond', 'Bevel', 'Octagon']
function ShapeIcon({ d, p }) {
  return (
    <svg aria-hidden="true" viewBox={`-0.15 -0.15 ${d + 0.3} ${d + 0.3}`}>
      <polygon points={profilePoints(d, p).join(' ')} fill="currentColor" />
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
  const { diameter: d, profile: p, omit, axis } = s.round
  const { triangles, count, bits } = useMemo(
    () => sectionPreview(d, p, omit),
    [d, p, omit],
  )
  const axes = crossAxes[axis]
  const full = useMemo(() => sectionPreview(d, p, []).bits, [d, p])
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
                bitAt(full, a, 0, b) == null || (!out && bitCount(bits) === 1)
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
        <ShapeIcon d={d} p={p} />
        {names[p]} · {d}×{d}
        {omit.length ? ' *' : ''} <ChevronUp />
      </button>
      <button
        className="along"
        title="Cycle cylinder axis (R)"
        onClick={() => s.setRound({ axis: (axis + 1) % 3 })}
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
          disabled={length === 16}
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
              Ø {d * s.size} × {length * s.size} bits
            </span>
            <button aria-label="Close cylinder settings" onClick={close}>
              <X />
            </button>
          </div>
          <div className="cylConfig">
            <div className="profileGrid">
              <span>Profile</span>
              {[2, 3, 4, 5].map((n) => (
                <span key={n}>
                  {n}×{n}
                </span>
              ))}
              {names.map((name, j) => (
                <React.Fragment key={j}>
                  <b>{name}</b>
                  {[2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      title={name + ' · ' + n * s.size + ' bits wide'}
                      aria-label={name + ' ' + n + ' by ' + n}
                      aria-pressed={j === p && n === d}
                      onClick={() => s.setRound({ diameter: n, profile: j })}
                    >
                      <ShapeIcon d={n} p={j} />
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
                onClick={() => s.setRound({ axis: i })}
              >
                {name}
              </button>
            ))}
            <span>Cut or restore a cell along the full length.</span>
          </div>
        </div>
      )}
    </>
  )
}
