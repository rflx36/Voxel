import React, { useState } from 'react'
import { Terminal, X, Play, Clipboard, Check } from 'lucide-react'
import { BITS_PER_STUD, BLOCK } from './mesh.js'
import { describe, execute, example } from './commands.js'

import casterExample from '../examples/caster.json'
import pipeExample from '../examples/pipe.json'
const format = (commands) =>
  '[\n  ' + commands.map((c) => JSON.stringify(c)).join(',\n  ') + '\n]'
const sample = format(example),
  caster = format(casterExample),
  pipe = format(pipeExample)
export function CommandPanel({ s }) {
  const [draft, setDraft] = useState(s.commandDraft ?? '')
  const [status, report] = useState(null)
  function edit(text) {
    setDraft(text)
    s.commandDraft = text
    report(null)
  }
  const custom = !!draft.trim() && ![sample, pipe, caster].includes(draft)
  function check(run) {
    try {
      const commands = JSON.parse(draft)
      const next = execute(s.snapshot, commands)
      const info = describe(next)
      const count =
        commands.length + ' command' + (commands.length === 1 ? '' : 's')
      if (!run) {
        const bits = info.groups.reduce((sum, g) => sum + g.bits, 0)
        report({
          text:
            'Valid · ' +
            count +
            ' · ' +
            info.groups.length +
            ' groups · ' +
            bits.toLocaleString() +
            ' live bits · Active group ' +
            info.groups[info.active].name,
        })
        return
      }
      s.menu = ''
      s.editor.kind = ''
      s.change(next.doc, next.active)
      s.view.focus(
        !s.shown ||
          (!s.tree.children[s.active].length &&
            !s.current.bits.size &&
            !s.current.build?.size),
      )
      s.toast('Ran ' + count + ' · Ctrl Z to undo')
    } catch (error) {
      report({ error: true, text: error.message })
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(describe(s.snapshot), null, 2),
      )
      report({
        text: 'Copied hierarchy, local and world transforms, bounds, locks and bit counts.',
      })
    } catch {
      report({
        error: true,
        text: 'Clipboard unavailable. Check browser permissions.',
      })
    }
  }
  return (
    <div className="backdrop">
      <div
        className="panel dialog commandPanel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="commandTitle"
      >
        <div className="cmdRow">
          <Terminal />
          <strong id="commandTitle">Agent commands</strong>
          <button className="cmdEnd" onClick={copy}>
            <Clipboard />
            Copy scene info
          </button>
          <button
            aria-label="Close commands"
            onClick={() => s.menuOpen('commands')}
          >
            <X />
          </button>
        </div>
        <p>
          Active group <b>{s.current.name}</b> · Local XYZ · Y up ·{' '}
          {BITS_PER_STUD} bits per stud · {BLOCK} bits per block
        </p>
        <textarea
          autoFocus
          spellCheck={false}
          aria-label="JSON commands"
          value={draft}
          placeholder={
            'Paste a JSON array or load the example.\n\n[\n  {"op":"group.create","name":"Roof"},\n  {"op":"place","shape":"wedge","at":[0,16,0],"rotation":[0,90,0]}\n]'
          }
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault()
              check(true)
            }
          }}
        />
        <details>
          <summary>Command reference</summary>
          <p>
            <b>place · fill</b> — Set shape to cube, wedge, corner_wedge, circle
            or cylinder. Use at [x,y,z] for the minimum corner, size 1, 2, 4, 8
            or 16, rotation [x,y,z] in 90° steps and optional color "#ffafc3".
            Fill also takes count [x,y,z] in pieces. Set replace to true to
            overwrite occupied boxes.
          </p>
          <p>
            <b>circle · cylinder</b> — Diameter 2–24 in size steps (default 1
            bit). Choose axis x, y or z and profile diamond, bevel, octagon or
            high. High is the default. It uses 16 sides from 6 bits across and 8
            sides below that. Circle is one layer. Cylinder takes length in
            steps. For a pipe set hollow to true and thickness to the wall width
            in bits (default 1). Inner diameter must be at least 1 bit. Optional
            omit pairs start at zero on the YZ, XZ or XY grid respectively.
          </p>
          <p>
            <b>delete · paint</b> — Use at and extent [width,height,depth] in
            bits. Paint requires color.
          </p>
          <p>
            <b>group.create</b> takes name, optional position and optional
            parent. An empty group can hold children.{' '}
            <b>group.select · group.delete</b> require group by name or
            zero-based index. Other edits default to the active group.
          </p>
          <p>
            <b>group.parent</b> takes parent by name or index. It keeps world
            pose unless keepWorld is false. Use parent null or{' '}
            <b>group.detach</b> to return to the root. Deleting a group promotes
            its children one level.
          </p>
          <p>
            <b>group.anchor</b> takes local at and keeps the assembly in place.
            <b> group.move</b> sets position in bits. <b>group.rotate</b> sets
            XYZ rotation in degrees. Both are relative to the parent pivot, or
            world space at the root. Copy scene info lists parent, children and
            world transforms.
          </p>
        </details>
        <output aria-live="polite" className={status?.error ? 'cmdError' : ''}>
          {status?.text ??
            'Check simulates the batch. Run applies it in one undo step.'}
        </output>
        <div className="cmdRow">
          <button
            onClick={() => edit(sample)}
            disabled={custom}
            title="Start with an empty field to load the gate example"
          >
            Load example
          </button>
          <button
            onClick={() => edit(pipe)}
            disabled={custom}
            title="Load three stacked hollow cylinders"
          >
            Load pipe
          </button>
          <button
            onClick={() => edit(caster)}
            disabled={custom}
            title="Nested steering fork and rolling wheel"
          >
            Load caster
          </button>
          <button
            className="cmdEnd"
            disabled={!draft.trim()}
            onClick={() => check(false)}
          >
            <Check />
            Check
          </button>
          <button
            className="cmdRun"
            disabled={!draft.trim()}
            onClick={() => check(true)}
            title="Ctrl + Enter"
          >
            <Play />
            Run
          </button>
        </div>
      </div>
    </div>
  )
}
