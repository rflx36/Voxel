import { pickShape, rotateCell, sampleCell } from './pick-shape.js'
import { applyRegion, selectRegion } from './marquee.js'
import { fillRegion, fillError, fillShapes } from './fill.js'
import { maxThickness, orientSection, resolvedRound } from './cylinder.js'
import { sectionBits } from './cross-section.js'
import { rotateWedge, cornerOffset } from './ramp.js'
import { snapshot, turn, policies, placePreset } from './presets.js'
import { mirrorGroups } from './preset-mirror.js'
import { Vector3, Quaternion } from 'three'
import { CHECKER } from './checker.js'
import { voxelizeAsync } from './voxelize.js'
import { importGLB, appendGLB } from './glb-import.js'
import { exportModel } from './export.js'
import { CleanUVError } from './clean-uv.js'
import { shrine } from './shrine.js'
import {
  blank,
  save,
  load,
  group,
  anchor,
  vec,
  brush,
  liveBits,
  groupCells,
} from './project.js'
import {
  hierarchy,
  inBranch,
  reparent,
  removeGroup,
  setPivot,
} from './hierarchy.js'
import { BLOCK } from './mesh.js'

export const tools = [
  'Place',
  'Carve',
  'Paint',
  'Pick color',
  'Select',
  'Move',
  'Rotate',
  'Anchor',
]
const cacheKey = 'voxel.workspace.v2'
export const colorHex = (c) => '#' + c.toString(16).padStart(6, '0')
const download = (name, blob) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
function initialGroup(doc) {
  const { visible } = hierarchy(doc.groups)
  return Number.isInteger(doc.active) && visible[doc.active]
    ? doc.active
    : Math.max(0, visible.indexOf(true))
}
const convertedMessage = 'Voxelized · 2 to carve · 3 to paint · Ctrl Z to undo'
export class Studio {
  pendingImport = null
  loading = null
  progress = null
  focused = false
  active = 0
  collapsedGroups = new Set()
  tool = 0
  moveSnap = false
  pendingPreset = null
  fill = false
  marquee = false
  presetMode = false
  preset = null
  presetTurns = new Quaternion()
  presetAlign = false
  presetPolicy = 0
  selection = null
  fillShape = 'Block'
  fillDirection = 0
  baseplate = false
  sampling = false
  from = null
  fragment = null
  cylinder = false
  round = {
    diameter: 2,
    axis: 1,
    profile: 3,
    length: 1,
    omit: [],
    hollow: false,
    thickness: 1,
  }
  slope = false
  separateSlope = false
  direction = 0
  size = BLOCK
  color = 0xff9fb4
  cull = true
  get moveSnapping() {
    return this.moveSnap || this.precision
  }
  get corner() {
    return this.slope && this.direction >= cornerOffset
  }
  get slot() {
    if (this.presetMode) return 13
    if (this.marquee) return 12
    if (this.fill) return 11
    return this.cylinder ? 10 : this.slope ? (this.corner ? 9 : 8) : this.tool
  }
  mode = CHECKER
  grid = false
  precision = false
  sensitivity = 1
  invertY = false
  fly = true
  hideItem = false
  history = []
  future = []
  menu = ''
  message = ''
  saved = true
  constructor(portrait = '') {
    this.portrait = !!portrait
    this.cacheKey = portrait ? cacheKey + '.bonechoir' : cacheKey
    if (portrait) {
      this.fly = false
      this.mode = 1
      this.size = 1
      this.color = 0xd5cfbf
    }
    try {
      this.baseplate = localStorage.getItem('voxel.ground') === 'baseplate'
      const settings = JSON.parse(localStorage.getItem('voxel.mouse') || '{}')
      if (Number.isFinite(settings?.sensitivity))
        this.sensitivity = Math.min(2, Math.max(0.2, settings.sensitivity))
      this.invertY = settings?.invertY === true
    } catch {}
    try {
      const file =
        localStorage.getItem(this.cacheKey) ??
        (!portrait && localStorage.getItem('voxel.workspace.v1'))
      if (file) this.doc = load(file)
    } catch {
      this.saved = false
    }
    this.doc ??= portrait ? load(portrait) : shrine()
    this.active = initialGroup(this.doc)
  }
  toggleGround() {
    this.baseplate = !this.baseplate
    try {
      localStorage.setItem(
        'voxel.ground',
        this.baseplate ? 'baseplate' : 'grass',
      )
    } catch {}
    this.refresh()
  }
  mouseSettings(sensitivity, invertY) {
    this.sensitivity = sensitivity
    this.invertY = invertY
    try {
      localStorage.setItem(
        'voxel.mouse',
        JSON.stringify({ sensitivity, invertY }),
      )
    } catch {}
    this.ui()
  }
  get groups() {
    return this.doc.groups
  }
  get tree() {
    if (this.treeGroups !== this.groups) {
      this.treeGroups = this.groups
      this.groupTree = hierarchy(this.groups)
    }
    return this.groupTree
  }
  // Root wrappers affect the icon only. Folding uses the real tree depth.
  isTopParent(i) {
    const { children, depth } = this.tree
    if (!children[i].length) return false
    return (
      depth[i] === 0 ||
      (depth[i] === 1 && /root/i.test(this.groups[this.groups[i].parent].name))
    )
  }
  get groupRows() {
    const { order, depth } = this.tree
    let foldedAt = Infinity
    return order.filter((i) => {
      if (depth[i] > foldedAt) return false
      foldedAt = this.collapsedGroups.has(i) ? depth[i] : Infinity
      return true
    })
  }
  toggleBranch(i) {
    if (this.collapsedGroups.has(i)) this.collapsedGroups.delete(i)
    else this.collapsedGroups.add(i)
    this.ui()
  }
  expandActivePath() {
    for (let i = this.current.parent; i != null; i = this.groups[i].parent)
      this.collapsedGroups.delete(i)
  }
  get shown() {
    return this.tree.visible[this.active]
  }
  get current() {
    return this.groups[this.active]
  }
  get snapshot() {
    return { doc: this.doc, active: this.active }
  }
  refresh() {
    this.view?.sync()
    this.ui?.()
  }
  toast(message) {
    this.message = message
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.message = ''
      this.ui()
    }, 2200)
    this.ui()
  }
  menuOpen(name) {
    if (this.fly) this.view.fly(false)
    this.menu = this.menu === name ? '' : name
    if (this.menu === 'groups') this.expandActivePath()
    this.ui()
  }
  persist() {
    clearTimeout(this.saveTimer)
    this.saveTimer = null
    try {
      localStorage.setItem(this.cacheKey, save(this.doc, this.active))
      this.saved = true
    } catch {
      this.saved = false
    }
    this.ui()
  }
  change(doc, active = this.active, merge = false) {
    this.from = null
    this.selection = null
    if (!merge) {
      this.history.push(this.snapshot)
      if (this.history.length > 40) this.history.shift()
      // Reused maps cost little between transforms. Bound the cost of large edit histories.
      const seen = new Set()
      let stored = 0
      for (let i = this.history.length - 1; i >= 0; i--) {
        for (const g of this.history[i].doc.groups)
          for (const bits of [g.bits, g.build]) {
            if (!bits || seen.has(bits)) continue
            seen.add(bits)
            stored += bits.size
          }
        if (stored > 3500000) {
          this.history.splice(0, i + 1)
          break
        }
      }
      this.future = []
    }
    // Deletions can reindex the entire list. Never apply folds to unrelated rows.
    if (doc.groups.length < this.groups.length) this.collapsedGroups?.clear()
    const revealRow =
      this.menu === 'groups' &&
      (active !== this.active ||
        doc.groups[active].parent !== this.current.parent ||
        doc.groups.length !== this.groups.length)
    this.doc = doc
    this.active = active
    if (revealRow) this.expandActivePath()
    if (!this.shown) this.focused = false
    this.refresh()
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.persist(), 350)
  }
  undo(redo = false) {
    const from = redo ? this.future : this.history,
      to = redo ? this.history : this.future
    if (!from.length) return
    to.push(this.snapshot)
    const { doc, active } = from.pop()
    this.change(doc, active, true)
  }
  update(patch, i = this.active, merge = false, activate = false) {
    if (
      this.groups[i].locked &&
      Object.keys(patch).some((k) => !['visible', 'locked'].includes(k))
    )
      return this.toast('Unlock this group to edit it')
    const groups = this.groups.slice()
    groups[i] = { ...groups[i], ...patch }
    this.change({ ...this.doc, groups }, activate ? i : this.active, merge)
  }
  choose(i) {
    this.from = null
    this.selection = null
    this.active = i
    if (!this.shown) this.reveal()
    else this.refresh()
    if (this.focused) this.view.focus()
  }
  reveal() {
    const groups = this.groups.slice()
    for (let i = this.active; i != null; i = groups[i].parent)
      groups[i] = { ...groups[i], visible: true }
    this.change({ ...this.doc, groups })
  }
  setParent(parent) {
    const groups = this.groups.slice()
    try {
      groups[this.active] = reparent(groups, this.active, parent)
    } catch (e) {
      return this.toast(e.message)
    }
    this.change({ ...this.doc, groups })
  }
  get fillSlope() {
    return (
      this.fill && (this.fillShape === 'Ramp' || this.fillShape === 'Repeat')
    )
  }
  setFillShape(shape) {
    this.fillShape =
      shape ??
      fillShapes[(fillShapes.indexOf(this.fillShape) + 1) % fillShapes.length]
    this.refresh()
  }
  get canTurn() {
    return (
      this.tool === 0 &&
      !this.marquee &&
      (!this.fill || this.fillSlope) &&
      !this.sampling &&
      !this.editor?.enabled
    )
  }
  turnBrush(axis = 1, now = performance.now()) {
    if (!this.canTurn) return
    if (this.presetMode) {
      this.presetTurns.premultiply(turn(axis)).normalize()
      this.refresh()
      return
    }
    const held = this.view?.held
    const before = held?.brushGeometry(this)
    if (this.cylinder) {
      const { axis: along, diameter, omit } = this.round
      const rotation = [0, 0, 0]
      rotation[axis] = 90
      Object.assign(this.round, orientSection(along, diameter, omit, rotation))
      if (this.view) this.view.pressed = null
    } else if (this.fillSlope)
      this.fillDirection = rotateWedge(this.fillDirection ?? 0, axis)
    else if (this.slope) this.direction = rotateWedge(this.direction, axis)
    else if (this.fragment)
      this.fragment = rotateCell(this.fragment, this.size, axis)
    held?.rotationPreview.turn(before, held.brushGeometry(this), axis, now)
    this.refresh()
  }
  fitWall() {
    const r = this.round
    r.length = Math.min(r.length, 1024 / this.size)
    if (!r.hollow) return
    if (r.diameter * this.size < 3) {
      r.diameter = 3
      r.omit = []
    }
    r.thickness = Math.min(
      r.thickness ?? 1,
      maxThickness(r.diameter * this.size),
    )
    if (r.omit.length) {
      const { profile } = resolvedRound(r, this.size)
      if (
        !sectionBits(
          r.diameter,
          profile,
          r.omit,
          r.axis,
          this.size,
          r.thickness,
        ).size
      )
        r.omit = []
    }
  }
  setRound(patch) {
    if (
      (patch.diameter != null && patch.diameter !== this.round.diameter) ||
      (patch.profile != null && patch.profile !== this.round.profile)
    )
      this.round.omit = []
    Object.assign(this.round, patch)
    if (!patch.omit) this.fitWall()
    if (this.view) this.view.pressed = null
    this.refresh()
  }
  copyShape(hit) {
    if (!hit || hit.manual || !hit.cell)
      return this.toast('Aim at a voxel shape')
    const copy = pickShape(
      liveBits(this.groups[hit.index]),
      hit.cell,
      this.size,
      hit.base,
    )
    if (!copy) return this.toast('No voxel shape here')
    this.setTool(0, copy)
    this.toast(
      'Copied cell · ' + this.size + (this.size === 1 ? ' bit' : ' bits'),
    )
  }
  selectionAction(action) {
    this.selection.action = action
    this.selection.offset = [0, 0, 0]
    this.refresh()
  }
  cancelSelection() {
    this.from = null
    this.selection = null
    this.refresh()
  }
  applySelection(name) {
    try {
      const { groups, active } = applyRegion(this.groups, this.selection, name)
      this.change({ ...this.doc, groups }, active)
      this.toast(
        name ? 'Separated into ' + groups[active].name : 'Selection moved',
      )
    } catch (error) {
      this.toast(error.message)
    }
  }
  fillClick(to, remove, eye) {
    if (this.selection) return
    if (this.marquee && (!to || to.primary.newGroup))
      return this.toast('Aim at editable voxels on the same grid')
    if (!to) return this.toast('Aim at a block or the ground')
    if (!this.from) {
      if (!to.primary.newGroup && this.groups[to.primary.index].locked)
        return this.toast('Unlock this group to edit it')
      this.fillMoveSize = this.size
      this.from = to
      this.refresh()
      return
    }
    if (this.marquee) {
      const area = fillRegion(this.from, to, this.size)
      const error = fillError(area)
      if (error) return this.toast(error)
      try {
        this.selection = selectRegion(this.groups, area)
      } catch (error) {
        return this.toast(error.message)
      }
      this.from = null
      if (this.fly) this.view.fly(false)
      else this.refresh()
      return
    }
    const region = fillRegion(
      this.from,
      to,
      this.size,
      remove,
      this.fillShape,
      this.fillDirection,
    )
    const error = fillError(region, !remove && this.fly ? eye : null)
    if (error) return this.toast(error)
    const changed = this.edit(region, remove ? 1 : 0, false)
    if (!changed) {
      this.from = null
      this.refresh()
    }
    return changed
  }
  requestPreset() {
    try {
      this.pendingPreset = snapshot(this.groups, this.active)
      this.ui()
    } catch (e) {
      this.toast(e.message)
    }
  }
  openPresets() {
    this.resumeFlight = this.fly
    this.menuOpen('presets')
    this.refresh()
  }
  closePresets() {
    this.menu = ''
    if (!this.preset) this.setTool(0)
    if (this.resumeFlight) this.view.fly(true)
    this.refresh()
  }
  equipPreset(preset) {
    this.preset = preset
    this.presetTurns.identity()
    this.closePresets()
  }
  cycleMirror() {
    if (!this.preset) return
    const { original = this.preset.groups, mirror = -1 } = this.preset
    const axis = mirror === 2 ? null : (mirror ?? -1) + 1
    try {
      const groups = mirrorGroups(original, axis)
      this.preset = { ...this.preset, original, mirror: axis, groups }
      this.refresh()
    } catch (e) {
      this.toast(e.message)
    }
  }
  cycleOverlap() {
    this.presetPolicy = (this.presetPolicy + 1) % policies.length
    this.refresh()
  }
  toggleAlignment() {
    this.presetAlign = !this.presetAlign
    this.refresh()
  }
  stamp(pose) {
    if (!pose) return this.toast('Aim at a group or the ground')
    try {
      const groups = placePreset(
        this.groups,
        this.preset,
        pose,
        this.presetPolicy,
      )
      this.change(
        { ...this.doc, groups },
        this.focused ? this.active : pose.index,
      )
      return true
    } catch (e) {
      this.toast(e.message)
    }
  }
  setTool(index, fragment = null) {
    const reopen = this.presetMode && index === 13 && !this.editor?.enabled
    this.presetMode = index === 13
    this.from = null
    this.selection = null
    this.fragment = fragment
    this.fill = index === 11
    this.marquee = index === 12
    if (this.editor) this.editor.kind = ''
    this.cylinder = index === 10
    if (this.cylinder) this.fitWall()
    this.slope = index === 8 || index === 9
    if (this.slope)
      this.direction =
        (this.direction % cornerOffset) + (index === 9 ? cornerOffset : 0)
    if (
      this.slope ||
      this.cylinder ||
      this.fill ||
      this.marquee ||
      this.presetMode
    )
      index = 0
    if (this.view) this.view.pressed = null
    if (this.fill || this.marquee || this.presetMode) this.precision = false
    this.menu = ''
    if (this.fly && index >= 5) this.view.fly(false)
    if (!this.shown) {
      const i = this.tree.visible.indexOf(true)
      if (i >= 0) this.active = i
      else this.choose(this.active)
    }
    if (index >= 2) this.precision = false
    if (index === 7) this.sampling = false
    this.tool = index
    if (this.presetMode && (!this.preset || reopen)) return this.openPresets()
    this.refresh()
  }
  get moveSize() {
    return this.from ? this.fillMoveSize : this.size
  }
  sizeBy(d) {
    if (this.selection) return
    const current = this.moveSize ?? this.size
    const next = Math.min(BLOCK, Math.max(1, current * 2 ** d))
    if (next === current) return
    if (this.from) {
      this.fillMoveSize = next
      this.ui()
      return
    }
    this.setSize(next)
    if (this.tool >= 3) this.toast(next === 1 ? '1 bit' : next + ' bits')
  }
  setSize(size) {
    if (size !== this.size) {
      this.from = null
      this.selection = null
      this.fragment = null
    }
    this.size = size
    if (this.cylinder) this.fitWall()
    this.refresh()
  }
  selectMode(i) {
    this.mode = i
    this.menu = ''
    this.refresh()
  }
  requestOpen(file, append = false) {
    if (!file || this.loading || this.pendingImport) return
    if (!/\.glb$/i.test(file.name)) return this.open(file, append)
    if (this.fly) this.view.fly(false)
    this.menu = ''
    this.pendingImport = { file, append }
    this.ui()
  }
  acceptImport(convert) {
    if (!this.pendingImport) return
    const { file, append } = this.pendingImport
    this.pendingImport = null
    return this.open(file, append, convert)
  }
  cancelImport() {
    this.pendingImport = null
    this.loading?.abort()
    this.ui()
  }
  beginLoading(name) {
    this.menu = ''
    this.loading = new AbortController()
    this.progress = { name, stage: 'Reading file' }
    this.ui()
    return this.loading.signal
  }
  endLoading() {
    this.loading = null
    this.progress = null
    this.ui()
  }
  convert(doc, index, cells, signal) {
    return voxelizeAsync(
      doc,
      index,
      cells,
      (progress) => {
        this.progress = progress
        this.ui()
      },
      signal,
    )
  }
  async convertMeshes(index = null) {
    if (this.loading || this.pendingImport) return
    const original = this.doc
    const signal = this.beginLoading(original.name)
    let doc
    try {
      doc = await this.convert(original, index, 0, signal)
      signal.throwIfAborted()
      if (original !== this.doc)
        throw Error('Project changed during conversion. Please try again.')
    } catch (error) {
      return this.toast(signal.aborted ? 'Conversion canceled' : error.message)
    } finally {
      this.endLoading()
    }
    if (!doc.groups.some((g, i) => g !== this.groups[i]))
      return this.toast('Select an unlocked mesh')
    this.setTool(0)
    this.size = 1
    this.change(doc)
    this.toast(convertedMessage)
  }
  reset(doc, { glb = false, append = false, converted = false } = {}) {
    if (!append) {
      this.collapsedGroups.clear()
      if (this.view?.ruler) this.view.ruler.pose = null
    }
    if (this.editor) this.editor.kind = ''
    this.focused = false
    this.menu = ''
    this.tool = glb && !converted ? 4 : 0
    this.fill = false
    this.marquee = false
    this.presetMode = false
    this.fragment = null
    this.slope = false
    this.cylinder = false
    if (glb) this.mode = 1
    if (converted) this.size = 1
    else if (!append) this.size = BLOCK
    this.change(doc, initialGroup(doc))
    if (append) this.view.focus(true, (_, i) => i >= this.active)
    else this.view.home()
  }
  newScene(sample = false) {
    this.reset(sample ? shrine() : blank())
  }
  async open(file, append = false, convert = false) {
    if (!file || this.loading || this.pendingImport) return
    const glb = /\.glb$/i.test(file.name)
    if (append && !glb) return this.toast('Choose a .glb model to import')
    const original = this.doc
    const signal = this.beginLoading(file.name)
    let doc,
      converted = false,
      fallback
    try {
      if (glb) {
        if (file.size > 64 * 1024 * 1024)
          throw Error('Choose a GLB under 64 MB.')
        let model = await importGLB(await file.arrayBuffer(), file.name)
        signal.throwIfAborted()
        if (convert) {
          try {
            const existing = append
              ? original.groups.reduce((n, g) => n + groupCells(g), 0)
              : 0
            model = await this.convert(model, null, existing, signal)
            converted = true
          } catch (error) {
            signal.throwIfAborted()
            fallback = 'Kept GLB as mesh · ' + error.message
          }
        }
        doc = append ? appendGLB(original, model) : model
      } else doc = load(await file.text())
      signal.throwIfAborted()
    } catch (e) {
      if (signal.aborted) return this.toast('Import canceled')
      return this.toast(
        glb
          ? 'GLB import failed · ' +
              String(e?.message || 'Invalid model').slice(0, 120)
          : 'Cannot open this file. Choose a valid .voxel project.',
      )
    } finally {
      this.endLoading()
    }
    if (original !== this.doc)
      return this.toast('Project changed while loading. Please try again.')
    if (this.fly) this.view.fly(false)
    this.reset(doc, { glb, append, converted })
    this.toast(
      fallback ||
        (converted
          ? convertedMessage
          : glb
            ? 'GLB loaded · editable mesh · Ctrl Z to undo'
            : 'Project opened'),
    )
  }
  add(copy = false, child = false) {
    if (this.editor) this.editor.kind = ''
    if (this.fly && copy) this.view.fly(false)
    const groups = this.groups.slice()
    if (copy) {
      const copies = new Map()
      for (const i of this.tree.order) {
        if (!inBranch(this.groups, i, this.active)) continue
        const g = this.groups[i]
        const next = {
          ...g,
          locked: false,
          name: g.name.slice(0, 94) + ' copy',
        }
        if (i === this.active) {
          next.visible = true
          next.position = vec(g.position)
            .add(new Vector3(BLOCK, 0, 0))
            .toArray()
        } else next.parent = copies.get(g.parent)
        copies.set(i, groups.push(next) - 1)
      }
      if (groups.reduce((n, g) => n + groupCells(g), 0) > 2000000)
        return this.toast('Project limit reached')
    } else {
      const next = group('Group ' + (groups.length + 1))
      if (child) next.parent = this.active
      groups.push(next)
    }
    if (groups.length > 256) return this.toast('Group limit reached')
    this.focused = false
    this.menu = child ? 'groups' : ''
    this.fill = false
    this.marquee = false
    this.presetMode = false
    this.fragment = null
    this.slope = false
    this.cylinder = false
    this.tool = copy ? 5 : 0
    this.change({ ...this.doc, groups }, this.groups.length)
    this.toast(
      copy
        ? 'Drag the arrows to move the copy'
        : 'Place the first block on grass or a group',
    )
  }
  remove() {
    if (this.current.locked) return this.toast('Unlock this group to delete it')
    this.focused = false
    let groups
    try {
      groups = removeGroup(this.groups, this.active)
    } catch (e) {
      return this.toast(e.message)
    }
    if (!groups.length) groups.push(group('Group 1'))
    this.change(
      { ...this.doc, groups },
      Math.min(this.active, groups.length - 1),
    )
  }
  setAnchor(point) {
    if (this.current.locked) return this.toast('Unlock this group to edit it')
    const groups = this.groups.slice()
    try {
      setPivot(groups, this.active, point)
    } catch (e) {
      this.refresh()
      return this.toast(e.message)
    }
    this.change({ ...this.doc, groups })
  }
  centerAnchor() {
    this.setAnchor(this.view.branchCenter())
  }
  field(axis, value) {
    if (!Number.isFinite(value) || Math.abs(value) > 100000)
      return this.refresh()
    const field =
      this.tool === 6 ? 'rotation' : this.tool === 5 ? 'position' : 'pivot'
    const v = this.current[field].slice()
    const snap = this.tool === 5 ? this.moveSnapping : this.tool === 7 && this.precision
    v[axis] = snap ? Math.round(value) : value
    if (field === 'pivot') this.setAnchor(v)
    else this.update({ [field]: v })
  }
  edit(hit, override, merge) {
    if (!hit) return false
    const { index, base, color, point } = hit
    const tool = override ?? this.tool
    const g = hit.newGroup
      ? group('Ground build ' + (this.groups.length + 1))
      : this.groups[index]
    if ((tool < 3 || tool === 7) && g.locked) {
      this.toast('Unlock this group to edit it')
      return false
    }
    if ((tool === 1 || tool === 2) && g.surface && (hit.manual || !g.build)) {
      this.toast('Use Project → Voxelize meshes to carve or paint triangles.')
      return false
    }
    if (tool === 3) {
      if (color != null) {
        if (this.mode === CHECKER) this.mode = 1
        this.color = color
        if (this.sampling) this.refresh()
        else this.setTool(this.tool === 3 ? 2 : this.tool)
        this.toast('Picked ' + colorHex(color))
      }
      return false
    }
    if (tool >= 4) {
      if (index !== this.active) this.choose(index)
      if (tool === 7 && point) this.setAnchor(point)
      return false
    }
    if (tool === 2 && this.mode === CHECKER) this.selectMode(1)
    const current = liveBits(g)
    if (hit.cylinder && hit.cylinder.dims.reduce((a, b) => a * b) > 2097152) {
      this.toast('Reduce cylinder length or bit size to fit the brush limit')
      return false
    }
    const bits = brush(
      current,
      base,
      this.size,
      this.color,
      tools[tool],
      tool <= 1 ? hit.ramp : null,
      tool <= 1 && this.fragment?.mesh
        ? {
            sample: sampleCell(this.fragment.bits, [0, 0, 0], base),
            keepOccupied: true,
          }
        : hit.extent
          ? {
              extent: hit.extent,
              keepOccupied: true,
              direction: hit.tileDirection,
            }
          : tool <= 1 && hit.cylinder
            ? {
                extent: hit.cylinder.dims,
                cylinder: hit.cylinder,
                keepOccupied: tool === 0,
              }
            : null,
    )
    if (bits === current) return false
    if (
      bits.size > current.size &&
      this.groups.reduce((n, h) => n + groupCells(h), 0) +
        bits.size -
        current.size >
        2000000
    ) {
      this.toast('Project limit reached')
      return false
    }
    const patch = g.surface
      ? { build: bits.size ? bits : undefined, visible: true }
      : { bits, visible: true }
    if (hit.first) Object.assign(patch, hit.first)
    else if (!g.surface && !g.bits.size && !this.tree.children[index]?.length)
      Object.assign(
        patch,
        anchor(
          { ...g, ...patch },
          base.map((x) => x + this.size / 2),
        ),
      )
    if (hit.newGroup) {
      if (this.groups.length >= 256) {
        this.toast('Group limit reached')
        return false
      }
      this.change(
        { ...this.doc, groups: [...this.groups, { ...g, ...patch }] },
        this.groups.length,
        merge,
      )
    } else this.update(patch, index, merge, true)
    return true
  }
  async export(type) {
    this.menu = ''
    this.ui()
    const name = this.doc.name.replace(/[<>:"/\\|?*]/g, '_')
    if (type === 'voxel')
      return download(
        name + '.voxel',
        new Blob([save(this.doc, this.active)], { type: 'application/json' }),
      )
    if (type === 'png')
      return this.view.picture((blob) => download(name + '.png', blob))
    try {
      const glb = await exportModel(
        this.groups,
        (i) => this.view.objects[i].children[0].geometry,
        type,
      )
      if (!glb) return this.toast('Show at least one group to export')
      const suffix = type === 'clean' ? '-clean-uv.glb' : '.glb'
      download(name + suffix, new Blob([glb], { type: 'model/gltf-binary' }))
    } catch (err) {
      console.error(err)
      this.toast(err instanceof CleanUVError ? err.message : 'Could not export this model')
    }
  }
}
