import React, { useState, useReducer, useRef, useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookmarkPlus,
  Magnet,
  Undo2,
  Redo2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Gauge,
  Lock,
  Download,
  Box,
  Boxes,
  CornerDownRight,
  FilePlus2,
  FileBox,
  FolderOpen,
  Save,
  Terminal,
  Image,
  Focus,
  Eye,
  EyeOff,
  Copy,
  Plus,
  Trash2,
  Grid3X3,
  Maximize,
  Minimize,
  House,
  Keyboard,
  Mouse,
  Check,
  Triangle,
  Layers,
  X,
  CircleHelp,
  PersonStanding,
  RotateCcw,
} from 'lucide-react'
import { rulerDefaults, rulerLimits } from './avatar-ruler.js'
import { AddPresetDialog, PresetControls, PresetLibrary } from './preset-ui.jsx'
import { MarqueeActions } from './marquee-ui.jsx'
import { fillShapes } from './fill.js'
import { orientations } from './ramp.js'
import { CHECKER, modeNames as modes } from './checker.js'
import { Studio, tools, colorHex } from './studio.js'
import { View } from './view.js'
import {
  bitCount,
  BLOCK,
  BITS_PER_STUD,
  STUDS_PER_METER,
  BITS_PER_METER,
} from './mesh.js'
import { Cube, HierarchyIcon, Sprite } from './icons.jsx'
import { GroupLock, ComponentModes, EditPanel } from './mesh-ui.jsx'
import { CylinderControls } from './cylinder-ui.jsx'
import { CommandPanel } from './command-panel.jsx'
import './style.css'
import { inBranch } from './hierarchy.js'
import { load } from './project.js'
import bonechoir from '../Bonechoir.voxel'
const s = new Studio(
  new URLSearchParams(location.search).has('bonechoir') ? bonechoir : '',
)
if (s.portrait) document.title = 'Bonechoir · Voxel Studio'
const sizes = ['1 bit', '⅛ block', '¼ block', '½ block', '1 block']
const fmt = (n) => n.toLocaleString('en-US')
function Button({ tip, children, ...props }) {
  return (
    <button type="button" aria-label={tip} title={tip} {...props}>
      {children}
    </button>
  )
}
function Menu({ id, children, className = '' }) {
  if (s.menu !== id) return null
  return <div className={'menu panel ' + className}>{children}</div>
}
function Field({ disabled, value, commit, label, type = 'text' }) {
  return (
    <input
      disabled={disabled}
      key={String(value)}
      type={type}
      step={type === 'number' ? 'any' : undefined}
      aria-label={label}
      defaultValue={value}
      maxLength={70}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          e.currentTarget.value = value
          e.currentTarget.blur()
        }
      }}
      onBlur={(e) => {
        let v = e.target.value.trim()
        e.target.value = value
        if (v && v !== String(value)) commit(type === 'number' ? Number(v) : v)
      }}
    />
  )
}
function Header() {
  const upload = useRef()
  const model = useRef()
  return (
    <header>
      <div className="brand">
        <Cube logo />
        Voxel
      </div>
      <i />
      <div className="relative">
        <Button
          tip="Project menu"
          className="project"
          onClick={() => s.menuOpen('project')}
        >
          <span>{s.doc.name}</span>
          <ChevronDown />
        </Button>
        <Menu id="project">
          <label>
            Project name
            <Field
              label="Project name"
              value={s.doc.name}
              commit={(name) => s.change({ ...s.doc, name })}
            />
          </label>
          <button onClick={() => s.newScene()}>
            <FilePlus2 />
            New project
          </button>
          <button onClick={() => upload.current.click()}>
            <FolderOpen />
            Open project <small>.voxel / .glb</small>
          </button>
          <button
            onClick={() => model.current.click()}
            title="Add a GLB to this project"
          >
            <FileBox />
            Import GLB <small>Add to scene</small>
          </button>
          {s.groups.some((g) => !g.locked && g.surface?.faces.length > 0) && (
            <button
              title="Convert all unlocked meshes to editable bits"
              onClick={() => s.convertMeshes()}
            >
              <Boxes />
              Voxelize meshes <small>All unlocked</small>
            </button>
          )}
          <button onClick={() => s.export('voxel')}>
            <Save />
            Save project <kbd>Ctrl S</kbd>
          </button>
          <button onClick={() => s.menuOpen('commands')}>
            <Terminal />
            Agent commands <kbd>/</kbd>
          </button>
          <hr />
          {s.portrait && (
            <>
              <button onClick={() => s.view.home()}>
                <House />
                Reference view <kbd>Home</kbd>
              </button>
              <button
                onClick={() => {
                  s.view.home()
                  s.view.focus(true, (g) =>
                    /^(Crown|Maw|Fangs|Jaw|Scout) /.test(g.name),
                  )
                }}
              >
                <Focus />
                Frame all three heads
              </button>
            </>
          )}
          {s.portrait ? (
            <button
              onClick={() => {
                s.mode = 1
                s.reset(load(bonechoir))
              }}
            >
              <RotateCcw />
              Restore Bonechoir
            </button>
          ) : (
            <button
              onClick={() => window.open('?bonechoir', '_blank', 'noopener')}
            >
              <Boxes />
              Open Bonechoir ↗
            </button>
          )}
          <button onClick={() => s.newScene(true)}>
            <Boxes />
            Load Sakura Shrine
          </button>
        </Menu>
        <input
          hidden
          type="file"
          accept=".glb"
          ref={model}
          onChange={(e) => {
            s.requestOpen(e.target.files[0], true)
            e.target.value = ''
          }}
        />
        <input
          hidden
          type="file"
          accept=".voxel,.json,.glb"
          ref={upload}
          onChange={(e) => {
            s.requestOpen(e.target.files[0])
            e.target.value = ''
          }}
        />
      </div>
      <i className="historyLine" />
      <Button
        className="history"
        tip="Undo (Ctrl Z)"
        disabled={!s.history.length}
        onClick={() => s.undo()}
      >
        <Undo2 />
      </Button>
      <Button
        className="history"
        tip="Redo (Ctrl Y)"
        disabled={!s.future.length}
        onClick={() => s.undo(true)}
      >
        <Redo2 />
      </Button>
      <div className="modes">
        {modes.map((v, i) => (
          <Button
            key={v}
            tip={v + ' (T)'}
            aria-pressed={s.mode === i}
            onClick={() => s.selectMode(i)}
          >
            <b className={'sphere m' + i} />
            {s.mode === i && <span>{v}</span>}
          </Button>
        ))}
      </div>
      <div className="spacer" />
      <Button
        className="saved"
        tip="Save editable project (Ctrl S)"
        onClick={() => s.export('voxel')}
      >
        <Save />
        <span>{s.saved ? 'Save' : 'Save file'}</span>
      </Button>
      <Button
        tip="Controls and shortcuts (?)"
        onClick={() => s.menuOpen('help')}
      >
        <CircleHelp />
      </Button>
      <i />
      <div className="relative">
        <button className="export" onClick={() => s.menuOpen('export')}>
          <Download />
          <span>Export</span>
          <ChevronDown />
        </button>
        <Menu id="export" className="right">
          <button onClick={() => s.export('glb')}>
            <Box />
            Optimized model <small>.glb</small>
          </button>
          <button
            onClick={() => s.export('checker')}
            title="Same optimized mesh with the one-bit checker texture"
          >
            <Grid3X3 />
            Checker model <small>.glb</small>
          </button>
          <button onClick={() => s.export('png')}>
            <Image />
            Image <small>.png</small>
          </button>
          <button onClick={() => s.export('voxel')}>
            <Save />
            Editable project <small>.voxel</small>
          </button>
        </Menu>
      </div>
    </header>
  )
}
function GroupRow({ i, depth, collapsed, onToggle, rowRef, dock }) {
  const g = s.groups[i]
  const hasChildren = s.tree.children[i].length > 0
  const menuTrigger = dock && i === s.active
  const parent = s.groups[g.parent]
  return (
    <div
      ref={rowRef}
      className={'row ' + (i === s.active ? 'chosen' : '')}
      style={{ paddingLeft: depth * 13 }}
    >
      {hasChildren ? (
        <Button
          className="branchToggle"
          tip={(collapsed ? 'Expand ' : 'Collapse ') + g.name}
          aria-expanded={!collapsed}
          onClick={onToggle}
        >
          {collapsed ? <ChevronRight /> : <ChevronDown />}
        </Button>
      ) : (
        <span className="branchGap" aria-hidden="true" />
      )}
      <button
        className="groupName"
        aria-current={i === s.active ? 'true' : undefined}
        aria-label={menuTrigger ? 'Mesh groups' : undefined}
        aria-expanded={menuTrigger ? false : undefined}
        onClick={() => menuTrigger ? s.menuOpen('groups') : s.choose(i)}
        title={
          menuTrigger ? g.name + ' · Open Mesh groups' :
            parent ? g.name + ' · Child of ' + parent.name : g.name
        }
      >
        <HierarchyIcon topParent={s.isTopParent(i)} />
        <span>{g.name}</span>
        {menuTrigger && <ChevronDown />}
      </button>
      <GroupLock compact s={s} index={i} />
      <Button
        tip={'Focus ' + g.name}
        onClick={() => {
          s.choose(i)
          s.menu = ''
          s.ui()
          s.view.focus()
        }}
      >
        <Focus />
      </Button>
      <Button
        disabled={!!parent && !s.tree.visible[g.parent]}
        tip={(g.visible ? 'Hide ' : 'Show ') + g.name}
        onClick={() => s.update({ visible: !g.visible }, i)}
      >
        {s.tree.visible[i] ? <Eye /> : <EyeOff />}
      </Button>
    </div>
  )
}

function GroupDock() {
  const { parent } = s.current
  const [foldParent, setFoldParent] = useState(false)
  const [foldActive, setFoldActive] = useState(false)
  const depth = parent == null ? 0 : 1
  return (
    <nav className="list panel groupDock" aria-label="Group hierarchy">
      {parent != null && (
        <GroupRow
          dock
          i={parent}
          depth={0}
          collapsed={foldParent}
          onToggle={() => setFoldParent(!foldParent)}
        />
      )}
      {!foldParent && (
        <>
          <GroupRow
            dock
            i={s.active}
            depth={depth}
            collapsed={foldActive}
            onToggle={() => setFoldActive(!foldActive)}
          />
          {!foldActive && s.tree.children[s.active].length > 0 && (
            <div className="dockChildren">
              {s.tree.children[s.active].map((i) => (
                <GroupRow
                  key={i}
                  dock
                  i={i}
                  depth={depth + 1}
                  collapsed
                  onToggle={() => s.choose(i)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </nav>
  )
}

function Groups() {
  const selectedRow = useRef(null)
  const wasOpen = useRef(false)
  const open = s.menu === 'groups'
  useLayoutEffect(() => {
    if (open)
      selectedRow.current?.scrollIntoView({
        block: wasOpen.current ? 'nearest' : 'center',
        inline: 'nearest',
      })
    wasOpen.current = open
  }, [open, s.active, s.current.parent, s.groups.length])
  const count =
    s.view?.objects.reduce(
      (n, o) =>
        n +
        (o.visible ? o.children[0].geometry.attributes.position.count / 3 : 0),
      0,
    ) ?? 0
  const bits = s.groups.reduce(
    (n, g, i) =>
      n +
      (s.tree.visible[i]
        ? bitCount(g.bits) + (g.build ? bitCount(g.build) : 0)
        : 0),
    0,
  )
  return (
    <section className="scene">
      <div className="row groupBar">
        {!open && (s.current.parent != null || s.tree.children[s.active].length > 0) ? (
          <GroupDock key={[s.active, s.current.parent].join(':')} />
        ) : (
          <Button
            tip="Mesh groups"
            aria-expanded={open}
            className="groups panel"
            onClick={() => s.menuOpen('groups')}
          >
            <HierarchyIcon topParent={s.isTopParent(s.active)} />
            {s.current.name}
            <ChevronDown />
          </Button>
        )}
        <GroupLock s={s} index={s.active} />
        <Button
          tip={s.focused ? 'Exit focus (F)' : 'Focus active group (F)'}
          className="panel"
          aria-pressed={s.focused}
          onClick={() => s.view.toggleFocus()}
        >
          <Focus />
          {s.focused && 'Exit focus'}
        </Button>
      </div>
      <ComponentModes s={s} />
      <div className="counts">
        <div className="stats">
          <Box />
          {fmt(bits)} bits
        </div>
        <div className="stats">
          <Triangle />
          {fmt(count)} tris
        </div>
      </div>
      <Menu id="groups" className="groupMenu">
        <div className="row">
          <strong>Mesh groups</strong>
          <small>{s.groups.length}</small>
          <div className="spacer" />
          <Button tip="Add child group" onClick={() => s.add(false, true)}>
            <CornerDownRight /> Child
          </Button>
          <Button tip="New group" onClick={() => s.add()}>
            <Plus />
          </Button>
        </div>
        <div className="list">
          {open &&
            s.groupRows.map((i) => (
              <GroupRow
                key={i}
                i={i}
                rowRef={i === s.active ? selectedRow : null}
                depth={Math.min(7, s.tree.depth[i])}
                collapsed={s.collapsedGroups.has(i)}
                onToggle={() => s.toggleBranch(i)}
              />
            ))}
        </div>
        <label className="row parentField">
          Parent
          <select
            aria-label="Parent group"
            disabled={s.current.locked}
            value={s.current.parent ?? ''}
            onChange={(e) => {
              s.setParent(e.target.value === '' ? null : Number(e.target.value))
              e.target.blur()
            }}
          >
            <option value="">Scene root</option>
            {s.tree.order
              .filter((i) => !inBranch(s.groups, i, s.active))
              .map((i) => (
                <option key={i} value={i}>
                  {i} · {s.groups[i].name}
                </option>
              ))}
          </select>
        </label>
        <div className="row groupEdit">
          <Field
            label="Rename group"
            disabled={s.current.locked}
            value={s.current.name}
            commit={(name) => s.update({ name })}
          />
          <Button tip="Duplicate group (Ctrl D)" onClick={() => s.add(true)}>
            <Copy />
          </Button>
          <Button
            tip={
              s.tree.children[s.active].length
                ? 'Delete group and keep children'
                : 'Delete group'
            }
            disabled={s.current.locked}
            onClick={() => s.remove()}
          >
            <Trash2 />
          </Button>
          <Button
            tip="Add as preset"
            className="addPreset"
            onClick={() => s.requestPreset()}
          >
            <BookmarkPlus /> Preset
          </Button>
        </div>
      </Menu>
    </section>
  )
}
function AvatarPanel({ view }) {
  const { ruler } = view
  const configure = (options) => {
    ruler.configure(options)
    view.dirty = true
    s.ui()
  }
  const slider = (key, label) => {
    const [min, max] = rulerLimits[key]
    return (
      <label className={'measure ' + key}>
        <span>{label}</span>
        <output>{ruler.sizing[key].toFixed(2)} studs</output>
        <input
          type="range"
          aria-label={label + ' in studs'}
          min={key === 'height' ? ruler.sizing.minimum : min}
          max={max}
          step={0.01}
          value={ruler.sizing[key]}
          onChange={(e) => configure({ [key]: e.target.valueAsNumber })}
        />
      </label>
    )
  }
  return (
    <section
      className="menu panel avatarPanel"
      aria-label="Avatar ruler settings"
    >
      <div className="row">
        <PersonStanding />
        <strong>Avatar ruler</strong>
        <div className="spacer" />
        <Button
          tip="Close ruler settings"
          onClick={() => view.rulerMenu('close')}
        >
          <X />
        </Button>
      </div>
      <div className="rigChoices">
        {['R6', 'R15'].map((rig) => (
          <button
            key={rig}
            aria-pressed={rig === ruler.rig}
            onClick={() => configure({ rig })}
          >
            {rig}
          </button>
        ))}
      </div>
      <div className="rulerReadout">
        <span>
          {ruler.width} × {ruler.height} studs
        </span>
        <small>
          {+(ruler.width * BITS_PER_STUD).toFixed(2)} ×{' '}
          {+(ruler.height * BITS_PER_STUD).toFixed(2)} px
        </small>
      </div>
      {ruler.rig === 'R15' && (
        <>
          {slider('width', 'Width')}
          {slider('height', 'Height')}
          {slider('minimum', 'Minimum height')}
        </>
      )}
      <p>
        {ruler.rig === 'R15' && 'Height includes the fixed-size head. '}
        Reference only. Excluded from saves and exports.
      </p>
      <div className="row">
        <button onClick={() => view.rulerMenu('place')}>
          <Focus />
          Reposition
        </button>
        {ruler.rig === 'R15' && (
          <Button tip="Reset R15 size" onClick={() => configure(rulerDefaults)}>
            <RotateCcw />
          </Button>
        )}
        <div className="spacer" />
        <button onClick={() => view.rulerMenu('hide')}>
          <EyeOff />
          Hide
        </button>
      </div>
    </section>
  )
}
function Compass() {
  const [full, setFull] = useState(false)
  useLayoutEffect(() => {
    document.onfullscreenchange = () => setFull(!!document.fullscreenElement)
  }, [])
  return (
    <section className="compass">
      <div className="axis">
        {['X', 'Y', 'Z', '−X', '−Y', '−Z'].map((v, i) => (
          <React.Fragment key={v}>
            <div className={'line a' + (i % 3)} />
            <Button
              className={'a' + (i % 3) + (i > 2 ? ' back' : '')}
              data-axis={i}
              tip={'View from ' + v}
              onClick={() => s.view.axis(i)}
            >
              {i < 3 ? v : ''}
            </Button>
          </React.Fragment>
        ))}
      </div>
      <div className="row panel">
        <Button tip="Reset view (Home)" onClick={() => s.view.home()}>
          <House />
        </Button>
        <Button
          tip="Toggle grid (G)"
          aria-pressed={s.grid}
          onClick={() => {
            s.grid = !s.grid
            s.refresh()
          }}
        >
          <Grid3X3 />
        </Button>
        <Button
          tip={
            s.baseplate
              ? 'Switch to grass'
              : `Switch to checker baseplate (${STUDS_PER_METER} studs = 1 m)`
          }
          aria-pressed={s.baseplate}
          onClick={() => s.toggleGround()}
        >
          <Layers />
        </Button>
        <Button
          tip="Avatar ruler"
          aria-expanded={s.menu === 'ruler'}
          aria-pressed={!!s.view?.ruler.pose || s.menu === 'placeRuler'}
          onClick={() =>
            s.view.rulerMenu(
              s.menu === 'ruler' || s.menu === 'placeRuler'
                ? 'close'
                : s.view.ruler.pose
                  ? 'settings'
                  : 'place',
            )
          }
        >
          <PersonStanding />
        </Button>
        <Button
          tip="Fullscreen"
          onClick={async () => {
            try {
              if (full) await document.exitFullscreen()
              else await document.documentElement.requestFullscreen()
            } catch {
              s.toast('Use your browser’s full screen command')
            }
          }}
        >
          {full ? <Minimize /> : <Maximize />}
        </Button>
      </div>
      {s.menu === 'ruler' && <AvatarPanel view={s.view} />}
      {s.view?.ruler.pose && !s.menu && (
        <Button
          className="panel rulerBadge"
          tip="Avatar dimensions in studs"
          onClick={() => s.view.rulerMenu('settings')}
        >
          {s.view.ruler.rig} · {s.view.ruler.width} × {s.view.ruler.height}{' '}
          studs
        </Button>
      )}
      {s.baseplate && (
        <span
          className="plateScale panel"
          title={BITS_PER_METER + ' bits per meter'}
        >
          {BITS_PER_STUD} px = 1 stud · {STUDS_PER_METER} studs = 1 m
        </span>
      )}
    </section>
  )
}
function ColorPicker() {
  const palette = [
    'ff9fb4',
    'f06386',
    'ea472d',
    'ff8a48',
    'ffbf59',
    'ffe486',
    'ffffd5',
    'f8f7ee',
    'c6e376',
    '8fc856',
    '599e4d',
    '30745b',
    '60ded3',
    '60b5fd',
    '627cda',
    'b99bfa',
    'f8d2b0',
    'cb8d65',
    '815045',
    '543441',
    'a4a8bc',
    '72768e',
    '403f50',
    '22222b',
  ]
  const hex = colorHex(s.color)
  const update = (value) => {
    if (/^#[0-9a-f]{6}$/i.test(value)) {
      if (s.mode === CHECKER) s.mode = 1
      s.color = parseInt(value.slice(1), 16)
      s.refresh()
    } else s.toast('Use a six-digit hex color')
  }
  return (
    <Menu id="color" className="up palette">
      <div className="row">
        <strong>Block color</strong>
        <div className="spacer" />
        <Button tip="Pick from scene" onClick={() => s.setTool(3)}>
          <Sprite index={3} />
        </Button>
      </div>
      <div className="colors">
        {palette.map((c) => (
          <Button
            key={c}
            tip={'#' + c}
            style={{ background: '#' + c }}
            onClick={() => update('#' + c)}
          >
            {'#' + c === hex && <Check />}
          </Button>
        ))}
      </div>
      <div className="row">
        <input
          aria-label="Custom color"
          type="color"
          value={hex}
          onChange={(e) => update(e.target.value)}
        />
        <Field label="Hex color" value={hex} commit={update} />
      </div>
    </Menu>
  )
}
function BrushTurns() {
  const name = s.presetMode
    ? 'preset'
    : s.fillSlope
      ? 'slope fill'
      : s.cylinder
        ? s.round.hollow
          ? 'pipe'
          : 'cylinder'
        : s.fragment
          ? 'copied cell'
          : s.corner
            ? 'corner wedge'
            : s.slope
              ? 'slope'
              : 'cube'
  const { axis, sign, run, way } =
    orientations[s.fillSlope ? s.fillDirection : s.direction]
  const label = (i, dir) => (dir > 0 ? '+' : '−') + 'XYZ'[i]
  return (
    <div className="slopeTurns">
      {(s.slope || s.fillSlope) && (
        <span title="Stack direction / downhill direction">
          {label(axis, sign)} / {label(run, way)}
        </span>
      )}
      {['X', 'R', 'Z'].map((key, i) => (
        <Button
          key={key}
          tip={'Turn ' + name + ' around ' + 'XYZ'[i] + ' by 90° (' + key + ')'}
          onClick={() => s.turnBrush(i)}
        >
          <RotateCcw />
          {key}
        </Button>
      ))}
    </div>
  )
}
const slotKey = (i) => ['V', '`', 'M', 'P'][i - 10] ?? (i + 1) % 10
function Bar() {
  const g = s.current,
    transform = s.tool >= 5
  const field = s.tool === 6 ? 'rotation' : s.tool === 5 ? 'position' : 'pivot'
  return (
    <section className="bottom">
      {s.editor?.enabled ? (
        <EditPanel s={s} />
      ) : s.selection ? (
        <MarqueeActions s={s} />
      ) : (
        <div
          className={
            'settings panel row' + (s.presetMode ? ' presetControls' : '')
          }
        >
          {s.sampling ? (
            <strong>Eyedropper</strong>
          ) : s.presetMode ? (
            <PresetControls s={s} />
          ) : s.marquee ? (
            <strong>Marquee · {s.from ? 'To' : 'From'}</strong>
          ) : s.fill ? (
            <>
              <strong>
                Fill · {s.from ? 'To' : 'From'} <kbd>P</kbd>
              </strong>
              <div className="fillShapes" role="group" aria-label="Fill shape">
                {fillShapes.map((shape, i) => (
                  <button
                    key={shape}
                    aria-pressed={s.fillShape === shape}
                    title={
                      [
                        'Solid block',
                        'One continuous slope',
                        'One slope per brush cell',
                      ][i] + ' (P)'
                    }
                    onClick={() => s.setFillShape(shape)}
                  >
                    {shape}
                  </button>
                ))}
              </div>
            </>
          ) : s.cylinder ? (
            <CylinderControls s={s} />
          ) : (
            <strong>
              {s.fragment
                ? 'Copied cell'
                : s.corner
                  ? 'Corner'
                  : s.slope
                    ? 'Slope'
                    : tools[s.tool]}
            </strong>
          )}
          {s.canTurn && <BrushTurns />}
          {s.slope && !s.sampling && (
            <span
              className={'wedgeHint' + (s.separateSlope ? ' active' : '')}
              title="Hold Shift to place separately. In flight, add Space to stay at the same height."
            >
              <kbd>Shift</kbd> {s.separateSlope ? 'Separate' : 'Keep separate'}
            </span>
          )}
          {s.fly &&
            !s.fill &&
            !s.marquee &&
            !s.presetMode &&
            !s.sampling &&
            s.tool < 2 && (
              <span className={'snapHint' + (s.precision ? ' active' : '')}>
                <kbd>C</kbd> {s.precision ? '1-bit snap' : 'Fine snap'}
              </span>
            )}
          {s.tool < 3 && !s.presetMode && (
            <>
              <i />
              <Button
                className="sizeStep"
                tip={s.from ? 'Move slower (Q)' : 'Smaller brush (Q)'}
                disabled={s.moveSize === 1}
                onClick={() => s.sizeBy(-1)}
              >
                Q
              </Button>
              {s.from ? (
                <span
                  className="fillTravel"
                  title="Brush size locked · Q / E adjust movement speed"
                >
                  <Lock /> {s.size} {s.size === 1 ? 'bit' : 'bits'}
                  <output aria-label="Movement speed">
                    <Gauge /> {s.moveSize / s.size}×
                  </output>
                </span>
              ) : (
                <div className="relative">
                  <Button
                    tip="Brush size (Q / E)"
                    onClick={() => s.menuOpen('size')}
                  >
                    <Box />
                    <span className="brushLabel">
                      {s.size === 1 ? '1 bit' : s.size + ' bits'}
                    </span>
                    <ChevronUp />
                  </Button>
                  <Menu id="size" className="up">
                    {sizes.map((n, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          s.menu = ''
                          s.setSize(2 ** i)
                        }}
                      >
                        <Box />
                        {n}
                        <small>
                          {s.baseplate
                            ? 2 ** i / BITS_PER_STUD +
                              ' stud' +
                              (2 ** i === BITS_PER_STUD ? '' : 's')
                            : 2 ** i + '³'}
                        </small>
                        {s.size === 2 ** i && <Check />}
                      </button>
                    ))}
                  </Menu>
                </div>
              )}
              <Button
                className="sizeStep"
                tip={s.from ? 'Move faster (E)' : 'Larger brush (E)'}
                disabled={s.moveSize === BLOCK}
                onClick={() => s.sizeBy(1)}
              >
                E
              </Button>
              {s.tool !== 1 && !s.marquee && (
                <>
                  <i />
                  <div className="relative">
                    <Button
                      tip={
                        s.mode === CHECKER
                          ? 'Switch to color (B)'
                          : 'Block color (B)'
                      }
                      onClick={() => s.menuOpen('color')}
                    >
                      <b
                        className={s.mode === CHECKER ? 'chip m0' : 'chip'}
                        style={
                          s.mode === CHECKER
                            ? undefined
                            : { background: colorHex(s.color) }
                        }
                      />
                      <ChevronUp />
                    </Button>
                  </div>
                </>
              )}
            </>
          )}
          {s.tool === 4 && (
            <>
              <i />
              <Button
                tip="Toggle focus (F)"
                onClick={() => s.view.toggleFocus()}
              >
                <Focus />
                {s.focused ? 'Exit focus' : 'Focus'}
              </Button>
              <Button tip="Duplicate" onClick={() => s.add(true)}>
                <Copy />
              </Button>
              <Button tip="New group" onClick={() => s.add()}>
                <Plus />
              </Button>
            </>
          )}
          {transform && g.locked && <span>Group locked</span>}
          {transform && !g.locked && (
            <>
              <i />
              {g.parent != null && s.tool !== 7 && (
                <small title={'Relative to ' + s.groups[g.parent].name}>
                  Local
                </small>
              )}
              {g[field].map((v, i) => (
                <label key={i} className={'a' + i}>
                  {'XYZ'[i]}
                  <Field
                    label={field + ' ' + 'XYZ'[i]}
                    value={Number(v.toFixed(3))}
                    type="number"
                    commit={(n) => s.field(i, n)}
                  />
                  {s.tool === 6 ? '°' : ''}
                </label>
              ))}
              {s.tool === 5 && (
                <Button
                  tip="Snap Move to 1 bit"
                  className="moveSnap"
                  aria-pressed={s.moveSnapping}
                  onClick={() => {
                    s.moveSnap = !s.moveSnap
                    s.ui()
                  }}
                >
                  <Magnet /> {s.moveSnapping ? '1 bit' : 'Free'} <kbd>C</kbd>
                </Button>
              )}
              {s.tool === 7 && (
                <>
                  <span className={'anchorSnap snapHint' + (s.precision ? ' active' : '')}>
                    <kbd>C</kbd> {s.precision ? '1-bit snap' : 'Snap'}
                  </span>
                  <Button tip="Center anchor" onClick={() => s.centerAnchor()}>
                    <Focus />
                  </Button>
                </>
              )}
              {s.tool === 6 && (
                <Button
                  tip="Reset rotation"
                  onClick={() => s.update({ rotation: [0, 0, 0] })}
                >
                  <RotateCcw />
                </Button>
              )}
            </>
          )}
          {s.tool !== 5 && s.tool !== 7 && <ColorPicker />}
        </div>
      )}
      <div className="bar panel">
        {[
          ...tools,
          'Slope',
          'Corner wedge',
          'Cylinder',
          'Fill',
          'Marquee',
          'Presets',
        ].map((name, i) => (
          <React.Fragment key={name}>
            {i === 4 && <i />}
            <Button
              tip={name + ' (' + slotKey(i) + ')'}
              aria-pressed={
                !s.editor?.enabled && (s.sampling ? 3 : s.slot) === i
              }
              onClick={() => s.setTool(i)}
            >
              <small>{slotKey(i)}</small>
              <Sprite
                index={i}
                color={colorHex(s.color)}
                checked={s.mode === CHECKER}
              />
            </Button>
          </React.Fragment>
        ))}
      </div>
    </section>
  )
}
function Help() {
  if (s.menu !== 'help') return null
  const items = [
    ['Fly / free cursor', 'Tab / Esc'],
    ['Move', 'W A S D'],
    ['Ascend / descend', 'Space / Shift'],
    ['Smaller / larger brush', 'Q / E'],
    ['Orbit / pan', 'Right / middle drag'],
    ['Zoom', 'Wheel'],
    ['Switch tools', '1 – 0'],
    ['Slope / corner wedge', '9 / 0'],
    ['Cylinder / hollow pipe', 'V'],
    ['Cylinder profile', 'P'],
    ['Cylinder diameter', ', / .'],
    ['Cylinder length', "; / '"],
    ['Delete selected faces', 'Delete'],
    ['Exit mesh edit', 'Esc'],
    ['Turn about X / Y / Z', 'X / R / Z'],
    ['Place wedge separately', 'Hold Shift'],
    ['Fly level while placing separately', 'Shift + Space'],
    ['Show / hide held item', 'H'],
    ['Place / destroy in flight', 'Left / right click'],
    ['1-bit face grid in flight', 'Hold C'],
    ['1-bit snap with Move, Anchor or Presets', 'Hold C'],
    ['Color palette outside Move and Anchor', 'B'],
    ['Preview / sample color', 'Hold Alt / Alt + LMB'],
    ['Copy current bit cell without color', 'Middle click'],
    ['Fill tool / cancel selection', 'Backtick / Esc'],
    ['Marquee selection', 'M'],
    ['Presets / open library while equipped', 'P'],
    ['Preset overlap / surface alignment', 'O / L'],
    ['Mirror preset · Off / X / Y / Z', 'I'],
    ['Cycle Fill shape', 'P'],
    ['From corner', 'Left or right click'],
    ['Movement speed after From', 'Q / E'],
    ['To corner · fill / remove', 'Left / right click'],
    ['Reverse flight mouse Y', 'Y'],
    ['Select group', '5 + click'],
    ['Focus / return', 'F / Shift F'],
    ['Reset view', 'Home'],
    ['Rendering / grid', 'T / G'],
    ['Duplicate group', 'Ctrl D'],
    ['Undo / redo', 'Ctrl Z / Y'],
    ['Save project', 'Ctrl S'],
    ['Agent commands', '/'],
  ]
  return (
    <div
      className="backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) s.menuOpen('help')
      }}
    >
      <div className="panel dialog">
        <div className="row">
          <Keyboard />
          <strong>Controls</strong>
          <div className="spacer" />
          <button onClick={() => s.menuOpen('help')}>
            <X />
          </button>
        </div>
        <div className="mouseOptions">
          <label htmlFor="sensitivity">Mouse sensitivity</label>
          <input
            id="sensitivity"
            type="range"
            min=".2"
            max="2"
            step=".05"
            value={s.sensitivity}
            onChange={(e) => s.mouseSettings(Number(e.target.value), s.invertY)}
          />
          <output>{Math.round(s.sensitivity * 100)}%</output>
          <label>
            <input
              type="checkbox"
              checked={s.invertY}
              onChange={(e) => s.mouseSettings(s.sensitivity, e.target.checked)}
            />{' '}
            Invert flight Y
          </label>
        </div>
        <div className="shortcuts">
          {items.map(([a, b]) => (
            <div key={a}>
              {a}
              <kbd>{b}</kbd>
            </div>
          ))}
        </div>
        <p>
          X, R and Z turn the held cube, copied cell, slope (9) or corner wedge
          (0) by 90° around the group's X, Y and Z axes. A cube keeps the same
          shape. For wedges the two directions show how the wedge grows and
          which way it slopes. Cubes stay intact. Wedges merge only when the
          type and rotation match. Aim high to raise the incline or low to
          extend the front. The rainbow traces the incoming face before merging.
          Hold Shift to place separately. In flight, Shift also lowers you. Add
          Space to hold your height. J descends without changing placement.
        </p>
        <p>
          Middle-click to copy the shape inside one brush-sized cell. At 1 bit,
          you can pick a single curved piece of a cylinder. Place it with your
          current color. Press 1 or change brush size to clear the copy.
        </p>
        <p>
          Press backtick for Fill. P cycles Block, Ramp and Repeat. Ramp makes
          one continuous slope. Repeat puts a slope in every brush cell. Turn
          either slope with X, R or Z. Either mouse button marks From. While
          choosing To, Q and E adjust only movement speed. The brush keeps its
          original size. Left-click fills empty space inside the mint outline.
          Right-click carves the pink shape. Esc cancels. Both endpoints count
          toward the dimensions.
        </p>
        <p>
          Press M for Marquee. Click From and To on the same group to select
          voxels without editing them. Separate creates a named group beside the
          original. Move previews local offsets in whole bits. Drag the arrows
          or type X, Y and Z, then Apply. Moved bits overwrite other bits in the
          same group. Esc goes back or cancels.
        </p>
        <p>
          Press V for cylinders and pipes. X, R and Z turn them around X, Y and
          Z, including cut cells. Click the length axis to cycle it. Open the
          profile above the hotbar to choose a 2–24 cell diameter and cut out
          cells. High switches from 8 to 16 sides at 6 bits across. Turn on
          Hollow to make a pipe. Set Wall in bits. Q and E scale the diameter
          and length. Stack on a matching cap to extend it. Hold Shift to bypass
          centering. Right-click in flight to carve the held shape, including
          its rotation and cut cells. Select 2 for square cuts.
        </p>
        <p>
          With the free cursor, click the person under the compass, then click
          the ground or a flat top. Switch between fixed R6 and adjustable R15.
          The amber mark shows the minimum height. Click the person again for
          settings.
        </p>
        <p>
          Switch between grass and the checker baseplate near the top-right
          compass. Each large tile spans 1 meter ({BITS_PER_METER} bits). Its 4
          × 4 grid marks studs of {BITS_PER_STUD} bits each. A 16-bit block
          spans 2 studs. GLB files use this scale on either ground. Q halves
          brush size and movement speed. E doubles both. With Place or Carve in
          flight, left-click to build on the ground or a voxel face. Right-click
          to destroy. If the browser can’t capture the mouse, move to the
          viewport edge to keep turning. Move inward to stop. Tab releases the
          cursor for menus and orbiting.
        </p>
        <p>
          In free cursor mode, choose Vertex, Edge or Face. Shift-click adds to
          the selection. Double-click a face for a flat region. Q and E adjust
          the grid. Drag the handles or enter offsets. Anchor sets a pivot and
          its axes. Rotations use 15° steps. You can build on edited meshes.
          Restore voxels discards changes and blocks added after the first mesh
          edit.
        </p>
        <p>
          Open a GLB as a project, or use Import GLB to add it to the current
          scene. Choose Keep mesh to preserve the triangles or Convert to voxels
          to slice the model into editable bits. Use Voxelize on a selected mesh
          or Project → Voxelize meshes for all unlocked groups. Ctrl Z undoes
          the conversion.
        </p>
        <p>
          Choose a group with Select. In Mesh groups, use Child to add a nested
          group or Parent to attach an existing group. Choose Scene root to
          detach. Moving or rotating a parent carries its children. F focuses
          the whole branch. Press F again to restore the previous camera. Drag
          the Move arrows or Rotate rings, or enter exact values. Click a
          surface with Anchor to set the pivot. Positions use bits and rotations
          use degrees.
        </p>
        <p>
          {s.saved
            ? 'Changes autosave in this browser. Save a project file to keep a separate copy.'
            : 'Autosave unavailable. Use Save to keep your work.'}
        </p>
      </div>
    </div>
  )
}
function ImportDialog() {
  const ref = useRef()
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const pending = s.pendingImport
  const { stage, name, fraction, pieces } = s.progress ?? {}
  const percent = fraction == null ? null : Math.floor(100 * fraction)
  return (
    <dialog
      className="panel dialog glbDialog"
      ref={ref}
      aria-labelledby="importTitle"
      onCancel={(e) => {
        e.preventDefault()
        s.cancelImport()
      }}
    >
      <div className="row">
        {pending ? <FileBox /> : <Boxes />}
        <strong id="importTitle">
          {pending ? (pending.append ? 'Add GLB to scene' : 'Open GLB') : stage}
        </strong>
        {percent != null && <b>{percent}%</b>}
      </div>
      <p className="importName">{pending ? pending.file.name : name}</p>
      {pending ? (
        <div className="importOptions">
          <button onClick={() => s.acceptImport(false)}>
            <Triangle />
            <span>
              Keep mesh
              <small>
                Preserve triangles and textures. You can voxelize later.
              </small>
            </span>
          </button>
          <button onClick={() => s.acceptImport(true)}>
            <Boxes />
            <span>
              Convert to voxels
              <small>
                Slice into editable 1-bit pieces for carving, painting and
                moving. Colors may change.
              </small>
            </span>
          </button>
        </div>
      ) : (
        <progress aria-label="Loading progress" max="1" value={fraction} />
      )}
      {pieces > 0 && <p>{pieces.toLocaleString()} surface pieces processed</p>}
      <button
        className="cancelImport"
        disabled={s.loading?.signal.aborted}
        onClick={() => s.cancelImport()}
      >
        {s.loading?.signal.aborted ? 'Canceling…' : 'Cancel'}
      </button>
    </dialog>
  )
}

function App() {
  const [, render] = useReducer((x) => x + 1, 0)
  const ref = useRef()
  s.ui = render
  useLayoutEffect(() => {
    try {
      new View(s, ref.current)
      render()
    } catch (e) {
      console.error(e)
      s.message = 'Unable to start 3D view. Use a browser with WebGL 2.'
      render()
    }
    document.addEventListener('pointerdown', (e) => {
      if (s.menu && !e.target.closest('button,input,.menu,.dialog,canvas')) {
        if (s.menu === 'placeRuler') return s.view.rulerMenu('close')
        s.menu = ''
        render()
      }
    })
  }, [])
  return (
    <>
      <Header />
      <main
        className={s.fly ? 'player' : ''}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          s.requestOpen(e.dataTransfer.files[0], true)
        }}
      >
        <canvas ref={ref} aria-label="Voxel viewport" />
        <Groups />
        <Compass />
        {s.menu === 'placeRuler' && (
          <div className="rulerPrompt panel" role="status">
            Click ground or a flat top to place the ruler · Esc cancels
          </div>
        )}
        {s.fly && <div className="cross" aria-hidden="true" />}
        <div className="left hints">
          <button
            onClick={() => s.view.fly(!s.fly)}
            className={s.fly ? 'flying' : ''}
          >
            <kbd>Tab</kbd>
            {s.fly ? 'Free cursor' : 'Fly mode'}
          </button>
          <button onClick={() => s.menuOpen('help')}>
            <kbd>?</kbd>Controls
          </button>
        </div>
        <div
          className={
            s.fly && !s.hideItem ? 'right hints byControls' : 'right hints'
          }
        >
          <span>
            <Mouse />
            {s.sampling
              ? 'LMB sample color'
              : s.selection
                ? 'RMB orbit · Esc back'
                : s.presetMode
                  ? 'LMB place · P presets'
                  : s.marquee
                    ? s.from
                      ? 'Click To · Esc cancel'
                      : 'Click From'
                    : s.fill
                      ? s.from
                        ? 'Esc cancel'
                        : 'LMB / RMB start'
                      : s.fly
                        ? s.tool < 2
                          ? s.slope || s.cylinder || s.fragment?.mesh
                            ? 'LMB place · RMB carve shape'
                            : 'LMB place · RMB destroy'
                          : 'Mouse look'
                        : 'RMB orbit'}
          </span>
          <span>
            <kbd>W A S D</kbd>Move
          </span>
        </div>
        <Bar />
        {!s.loading && s.message && (
          <div role="status" className="toast panel">
            {s.message}
          </div>
        )}
      </main>
      {(s.pendingImport || s.loading) && <ImportDialog />}
      {s.pendingPreset && <AddPresetDialog s={s} />}
      <Help />
      {s.menu === 'presets' && <PresetLibrary s={s} />}
      {s.menu === 'commands' && <CommandPanel s={s} />}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
