import React from 'react'
import { BLOCK } from './mesh.js'
import {
  Lock,
  LockOpen,
  Triangle,
  Dot,
  Slash,
  Box,
  Trash2,
  X,
  Undo2,
} from 'lucide-react'

export function GroupLock({ s, index, compact }) {
  const g = s.groups[index]
  const label =
    (g.locked ? 'Unlock ' : 'Lock ') + (compact ? g.name : 'active group')
  return (
    <button
      className={compact ? '' : 'panel'}
      title={label}
      aria-label={label}
      aria-pressed={!!g.locked}
      onClick={() => s.update({ locked: !g.locked }, index)}
    >
      {g.locked ? <Lock /> : <LockOpen />}
    </button>
  )
}

export function ComponentModes({ s }) {
  const e = s.editor
  if (!e || s.fly) return null
  return (
    <>
      <div className="row panel meshModes">
        {['Vertex', 'Edge', 'Face'].map((kind, i) => {
          const Icon = [Dot, Slash, Triangle][i]
          return (
            <button
              key={kind}
              title={'Edit ' + kind.toLowerCase() + ' (Esc to exit)'}
              aria-pressed={e.kind === kind}
              disabled={s.current.locked || !s.shown}
              onClick={() => e.setKind(kind)}
            >
              <Icon />
              {kind}
            </button>
          )
        })}
        {s.current.surface?.faces.length > 0 && (
          <button
            title="Convert this mesh to editable bits, including new blocks (undoable)"
            disabled={s.current.locked}
            onClick={() => s.convertMeshes(s.active)}
          >
            <Box />
            Voxelize
          </button>
        )}
        <i />
        <button
          title="Backface culling · turn off to see both sides"
          aria-label="Backface culling"
          aria-pressed={s.cull}
          onClick={() => {
            s.cull = !s.cull
            s.refresh()
          }}
        >
          <Box />
          Cull
        </button>
      </div>
      {s.current.surface && s.current.bits.size > 0 && (
        <button
          className="panel restore"
          title="Return to the voxels before the first mesh edit, discarding later edits and blocks (undoable)"
          disabled={s.current.locked}
          onClick={() => s.update({ surface: undefined, build: undefined })}
        >
          <Undo2 />
          Restore voxels
        </button>
      )}
    </>
  )
}

function VectorFields({ label, values = [0, 0, 0], step }) {
  return (
    <div className="row axes">
      <span>{label}</span>
      {values.map((v, i) => (
        <label key={i} className={'a' + i}>
          {'XYZ'[i]}
          <input
            aria-label={label + ' ' + 'XYZ'[i]}
            type="number"
            min={-96000}
            max={96000}
            step={step}
            required
            defaultValue={v}
          />
        </label>
      ))}
    </div>
  )
}

export function EditPanel({ s }) {
  const e = s.editor,
    count = e.selection.length,
    face = e.kind === 'Face'
  const ops = ['Move']
  if (e.kind !== 'Vertex') ops.push('Rotate', 'Pivot')
  if (face) ops.push('Extrude')
  function submit(event) {
    event.preventDefault()
    const v = Array.from(
      event.currentTarget.querySelectorAll('input'),
      (el) => el.valueAsNumber,
    )
    if (e.op === 'Pivot') e.setPivot(v.slice(0, 3), v.slice(3))
    else if (e.op === 'Extrude') e.extrude(v[0])
    else e.apply(v)
  }
  return (
    <div className="settings panel meshEdit">
      <div className="row actions">
        <strong>
          {e.kind} · {count}
        </strong>
        <button
          title="Finer grid (Q)"
          disabled={e.step === 1}
          onClick={() => e.sizeBy(-1)}
        >
          Q
        </button>
        <span>
          {e.step} bit{e.step > 1 ? 's' : ''}
        </span>
        <button
          title="Coarser grid (E)"
          disabled={e.step === BLOCK}
          onClick={() => e.sizeBy(1)}
        >
          E
        </button>
        <i />
        {count ? (
          <>
            {ops.map((op) => (
              <button
                key={op}
                aria-pressed={e.op === op}
                onClick={() => e.setOp(op)}
              >
                {op === 'Pivot' ? 'Anchor' : op}
              </button>
            ))}
            {face && (
              <>
                <button
                  title="Select connected coplanar triangles"
                  onClick={() => e.expand()}
                >
                  Planar
                </button>
                <button
                  title="Delete selected faces (Delete)"
                  aria-label="Delete faces"
                  onClick={() => e.remove()}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </>
        ) : (
          <span>
            {s.current.locked
              ? 'Group locked'
              : !s.shown
                ? 'Group hidden'
                : 'Click to select · Shift adds' +
                  (face ? ' · Double-click a plane' : '')}
          </span>
        )}
        <button
          aria-label="Exit mesh edit"
          title="Exit mesh edit (Esc)"
          onClick={() => e.setKind('')}
        >
          <X />
        </button>
      </div>
      {count > 0 && (
        <form key={e.revision} onSubmit={submit} className="row">
          <div>
            {e.op === 'Pivot' ? (
              <>
                <VectorFields label="Anchor" step={e.step} values={e.pivot} />
                <VectorFields label="Axes °" step={15} values={e.basis} />
              </>
            ) : e.op === 'Extrude' ? (
              <label>
                Normal depth (bits)
                <input
                  type="number"
                  required
                  min="-100000"
                  max="100000"
                  step={e.step}
                  defaultValue={e.step}
                />
              </label>
            ) : (
              <VectorFields
                label={e.op === 'Move' ? 'Offset' : 'Turn °'}
                step={e.op === 'Rotate' ? 15 : e.step}
              />
            )}
          </div>
          <button className="apply" type="submit">
            {e.op === 'Pivot' ? 'Set anchor' : 'Apply'}
          </button>
        </form>
      )}
    </div>
  )
}
