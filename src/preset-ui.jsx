import React, { useLayoutEffect, useState, useRef } from 'react'
import { Plus, Pencil, Trash2, X, Check, Boxes, BookmarkPlus, FlipHorizontal2 } from 'lucide-react'
import * as T from 'three'
import { modelFor, disposeModel } from './preset-preview.js'
import {
  listPresets,
  renamePreset,
  deletePreset,
  addPreset,
  suggestedPresetName,
} from './preset-store.js'
import { policies, openSnapshot } from './presets.js'
import { quat } from './hierarchy.js'

// Only visible cards build geometry. All cards share a single WebGL context.
function Thumbnail({ entry, renderer, equip }) {
  const ref = useRef()
  const drag = useRef({})
  const [error, setError] = useState(false)
  useLayoutEffect(() => {
    const canvas = ref.current
    let model, frame
    const observer = new IntersectionObserver(([item]) => {
      cancelAnimationFrame(frame)
      if (!item.isIntersecting) {
        disposeModel(model)
        model = null
        drag.current.draw = null
        return
      }
      frame = requestAnimationFrame(() => {
        try {
          const { groups } = openSnapshot(entry)
          const gl = (renderer.current ??= new T.WebGLRenderer({
            alpha: true,
            antialias: true,
          }))
          gl.setSize(canvas.width, canvas.height, false)
          const scene = new T.Scene()
          model = modelFor(groups)
          model.quaternion.copy(quat(groups[0]))
          const light = new T.DirectionalLight(0xfff1d4, 2.3)
          light.position.set(2, 5, 3)
          scene.add(
            model,
            light,
            new T.HemisphereLight(0xfffffe, 0xbfc1ff, 1.8),
          )
          model.updateMatrixWorld(true)
          const box = new T.Box3()
          model.traverseVisible((o) => {
            if (o.isMesh) box.expandByObject(o, true)
          })
          const center = box.getCenter(new T.Vector3())
          const radius = Math.max(
            0.5,
            box.getSize(new T.Vector3()).length() * 0.55,
          )
          const w = (radius * canvas.width) / canvas.height
          const camera = new T.OrthographicCamera(
            -w,
            w,
            radius,
            -radius,
            0.01,
            radius * 8,
          )
          const ctx = canvas.getContext('2d')
          const draw = (angle = 0.67) => {
            camera.position
              .set(Math.sin(angle), 0.55, Math.cos(angle))
              .multiplyScalar(radius * 3)
              .add(center)
            camera.lookAt(center)
            gl.render(scene, camera)
            ctx.clearRect(0, 0, canvas.width, canvas.height)
            ctx.drawImage(gl.domElement, 0, 0)
          }
          drag.current.draw = draw
          draw()
        } catch {
          setError(true)
        }
      })
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      disposeModel(model)
    }
  }, [entry.data])
  return (
    <button
      className="presetPicture"
      aria-label={'Equip ' + entry.name}
      title="Drag to rotate · Click to equip"
      onPointerDown={(e) => {
        const d = drag.current
        d.start = e.clientX
        d.angle = d.last ?? 0.67
        d.moved = false
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
        const d = drag.current,
          dx = e.clientX - d.start
        if (Math.abs(dx) > 4) d.moved = true
        if (d.moved) d.draw?.((d.last = d.angle - dx * 0.025))
      }}
      onClick={(e) => {
        if (!e.detail || !drag.current.moved) equip()
      }}
    >
      <canvas width="420" height="300" ref={ref} />
      {error && <span>Preview unavailable</span>}
    </button>
  )
}

export function PresetControls({ s }) {
  return (
    <>
      <button title="Open presets (P)" onClick={() => s.openPresets()}>
        <Boxes />
        <span>{s.preset?.name ?? 'Presets'}</span>
        <kbd>P</kbd>
      </button>
      <i />
      <button title="Cycle overlap mode (O)" onClick={() => s.cycleOverlap()}>
        {policies[s.presetPolicy]} <kbd>O</kbd>
      </button>
      <button
        title="Toggle surface alignment (L)"
        aria-pressed={s.presetAlign}
        onClick={() => s.toggleAlignment()}
      >
        {s.presetAlign ? 'Surface' : 'Saved angle'} <kbd>L</kbd>
      </button>
      <button
        title="Mirror around the anchor · Off / X / Y / Z (I)"
        aria-pressed={s.preset?.mirror != null}
        onClick={() => s.cycleMirror()}
      >
        <FlipHorizontal2 />
        Mirror {s.preset?.mirror == null ? 'off' : 'XYZ'[s.preset.mirror]} <kbd>I</kbd>
      </button>
      <span className={'snapHint' + (s.precision ? ' active' : '')}>
        <kbd>C</kbd> {s.precision ? '1-bit snap' : 'Snap'}
      </span>
    </>
  )
}

export function AddPresetDialog({ s }) {
  const dialog = useRef()
  const entry = s.pendingPreset
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useLayoutEffect(() => {
    const el = dialog.current
    el.showModal()
    suggestedPresetName(entry.name)
      .then(setName)
      .catch(() => setError('Cannot open the preset library. Check browser storage permissions.'))
    return () => el.close()
  }, [entry])
  function close() {
    s.pendingPreset = null
    s.ui()
  }
  async function confirm() {
    if (!name || saving) return
    setSaving(true)
    try {
      const saved = await addPreset(entry)
      close()
      s.toast('Saved preset · ' + saved)
    } catch (e) {
      setError('Could not save preset · ' + e.message)
      setSaving(false)
    }
  }
  return (
    <dialog
      className="dialog panel presetConfirm"
      aria-labelledby="presetQuestion"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault()
        if (!saving) close()
      }}
    >
      <div className="row presetTitle">
        <BookmarkPlus />
        <strong id="presetQuestion">Add as preset?</strong>
      </div>
      <p>Save this group and its children in your preset library.</p>
      {name && <div className="row presetName"><Boxes />{name}</div>}
      {error && <p role="alert">{error}</p>}
      <div className="row presetActions">
        <button disabled={saving} onClick={close}>Cancel</button>
        <button className="confirmAdd" disabled={!name || saving} onClick={confirm}>
          {saving ? 'Saving…' : 'Add preset'}
        </button>
      </div>
    </dialog>
  )
}

export function PresetLibrary({ s }) {
  const dialog = useRef(),
    renderer = useRef()
  const [items, setItems] = useState(null)
  const [action, setAction] = useState({})
  const [error, setError] = useState('')
  useLayoutEffect(() => {
    dialog.current.showModal()
    listPresets()
      .then((rows) => setItems(rows.reverse()))
      .catch(() =>
        setError('Cannot open presets. Check browser storage permissions.'),
      )
    return () => {
      renderer.current?.dispose()
      renderer.current?.forceContextLoss()
    }
  }, [])
  async function manage(item, name) {
    try {
      if (name === '') return setError('Enter a preset name.')
      if (name) {
        name = await renamePreset(item.id, name)
        setItems((rows) =>
          rows.map((row) => (row.id === item.id ? { ...row, name } : row)),
        )
        if (s.preset?.id === item.id) s.preset = { ...s.preset, name }
      } else {
        await deletePreset(item.id)
        setItems((rows) => rows.filter((row) => row.id !== item.id))
        if (s.preset?.id === item.id) s.preset = null
      }
      setAction({})
      setError('')
      s.refresh()
    } catch (e) {
      setError(e.message)
    }
  }
  return (
    <dialog
      className="dialog panel presetLibrary"
      ref={dialog}
      aria-label="Presets"
      onCancel={(e) => {
        e.preventDefault()
        action.id ? setAction({}) : s.closePresets()
      }}
    >
      <div className="row presetTitle">
        <Boxes />
        <strong>Presets</strong>
        <small>{items?.length}</small>
        <button aria-label="Close presets" onClick={() => s.closePresets()}>
          <X />
        </button>
      </div>
      <p>
        {items?.length
          ? 'Drag a preview to rotate it. Click to equip.'
          : 'Build a group, then choose Preset beside its name in Mesh groups.'}
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="presetGrid">
        <button
          className="presetNew"
          title="Create and select an empty mesh group"
          onClick={() => {
            if (s.groups.length >= 256) return setError('Group limit reached')
            s.add()
            s.menuOpen('groups')
          }}
        >
          <Plus /> New preset
        </button>
        {items?.map((item) => (
          <article
            key={item.id}
            className={item.id === s.preset?.id ? 'equipped' : ''}
          >
            <Thumbnail
              entry={item}
              renderer={renderer}
              equip={() => {
                try {
                  s.equipPreset(openSnapshot(item))
                } catch (e) {
                  setError(e.message)
                }
              }}
            />
            {action.id === item.id ? (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault()
                  manage(
                    item,
                    action.rename
                      ? e.currentTarget.elements.titleInput.value.trim()
                      : null,
                  )
                }}
              >
                {action.rename ? (
                  <input
                    name="titleInput"
                    aria-label="Preset name"
                    autoFocus
                    defaultValue={item.name}
                    maxLength={100}
                    onFocus={(e) => e.target.select()}
                  />
                ) : (
                  <span>Delete preset?</span>
                )}
                <button
                  aria-label={action.rename ? 'Save name' : 'Confirm delete'}
                >
                  <Check />
                </button>
                <button
                  type="button"
                  aria-label="Cancel"
                  onClick={() => setAction({})}
                >
                  <X />
                </button>
              </form>
            ) : (
              <div className="row">
                <span title={item.name}>{item.name}</span>
                <button
                  aria-label={'Rename ' + item.name}
                  title="Rename"
                  onClick={() => setAction({ id: item.id, rename: true })}
                >
                  <Pencil />
                </button>
                <button
                  aria-label={'Delete ' + item.name}
                  title="Delete"
                  onClick={() => setAction({ id: item.id })}
                >
                  <Trash2 />
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
      <small>Saved across projects in this browser</small>
    </dialog>
  )
}
