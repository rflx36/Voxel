import React, { useLayoutEffect, useRef } from 'react'
import { Check, Move3d, Split, X, ChevronLeft } from 'lucide-react'
import { suggestedName } from './marquee.js'

function Offset({ s, axis }) {
  const input = useRef()
  const value = s.selection.offset[axis]
  useLayoutEffect(() => {
    if (input.current !== document.activeElement) input.current.value = value
  }, [value])
  return (
    <label className={'a' + axis}>
      {'XYZ'[axis]}
      <input
        type="number"
        step="1"
        min="-128000"
        max="128000"
        required
        ref={input}
        aria-label={'Move ' + 'XYZ'[axis] + ' in bits'}
        defaultValue={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const n = e.target.valueAsNumber
          if (!Number.isSafeInteger(n) || Math.abs(n) > 128000) return
          s.selection.offset[axis] = n
          s.view.marquee.place()
          s.view.dirty = true
          s.ui()
        }}
        onBlur={(e) => {
          e.target.value = value
        }}
      />
    </label>
  )
}

export function MarqueeActions({ s }) {
  const { count, index, action, offset } = s.selection
  const moving = action === 'move'
  const source = s.groups[index].name
  if (!action)
    return (
      <div className="settings panel row marquee">
        <strong title={source}>
          {count.toLocaleString()} {count === 1 ? 'bit' : 'bits'} selected
        </strong>
        <i />
        <button onClick={() => s.selectionAction('separate')}>
          <Split />
          Separate
        </button>
        <button onClick={() => s.selectionAction('move')}>
          <Move3d />
          Move
        </button>
        <button
          aria-label="Cancel selection"
          title="Cancel selection (Esc)"
          onClick={() => s.cancelSelection()}
        >
          <X />
        </button>
      </div>
    )
  return (
    <form
      className="settings panel row marquee"
      onSubmit={(e) => {
        e.preventDefault()
        s.applySelection(
          moving ? undefined : e.currentTarget.elements.part.value,
        )
      }}
    >
      <button
        aria-label="Back to selection"
        type="button"
        onClick={() => s.selectionAction('')}
        title="Back to selection (Esc)"
      >
        <ChevronLeft />
      </button>
      {moving ? (
        <>
          <strong title="Drag the arrows or enter local offsets in whole bits">
            Move · 1 bit
          </strong>
          {offset.map((_, i) => (
            <Offset key={i} s={s} axis={i} />
          ))}
        </>
      ) : (
        <>
          <strong>New group</strong>
          <input
            name="part"
            aria-label="New group name"
            autoFocus
            required
            maxLength={100}
            defaultValue={suggestedName(s.groups, index)}
            onFocus={(e) => e.target.select()}
          />
        </>
      )}
      <button
        className="confirm"
        disabled={moving && !offset.some(Boolean)}
        type="submit"
      >
        <Check />
        {moving ? 'Apply' : 'Separate'}
      </button>
    </form>
  )
}
