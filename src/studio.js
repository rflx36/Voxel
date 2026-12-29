import { maxThickness, resolvedRound } from './cylinder.js'
import { sectionBits } from './cross-section.js'
import { rotateWedge, cornerOffset } from './ramp.js'
import { Vector3 } from 'three'
import { CHECKER } from './checker.js'
import { exportModel } from './export.js'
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
  return Number.isInteger(doc.active) && doc.groups[doc.active]?.visible
    ? doc.active
    : Math.max(
        0,
        doc.groups.findIndex((g) => g.visible),
      )
}
export class Studio {
  focused = false
  active = 0
  tool = 0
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
  get corner() {
    return this.slope && this.direction >= cornerOffset
  }
  get slot() {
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
    this.doc = doc
    this.active = active
    if (!this.current.visible) this.focused = false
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
    this.active = i
    if (!this.current.visible) this.update({ visible: true })
    else this.refresh()
    if (this.focused) this.view.focus()
  }
  turnSlope(axis = 1) {
    this.direction = rotateWedge(this.direction, axis)
    this.refresh()
  }
  fitWall() {
    const r = this.round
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
  setTool(index) {
    if (this.editor) this.editor.kind = ''
    this.cylinder = index === 10
    if (this.cylinder) this.fitWall()
    this.slope = index === 8 || index === 9
    if (this.slope)
      this.direction =
        (this.direction % cornerOffset) + (index === 9 ? cornerOffset : 0)
    if (this.slope || this.cylinder) index = 0
    if (this.view) this.view.pressed = null
    this.menu = ''
    if (this.fly && index >= 5) this.view.fly(false)
    if (!this.current.visible) {
      const i = this.groups.findIndex((g) => g.visible)
      if (i >= 0) this.active = i
      else this.choose(this.active)
    }
    if (index >= 2) this.precision = false
    this.tool = index
    this.refresh()
  }
  sizeBy(d) {
    const next = Math.min(BLOCK, Math.max(1, this.size * 2 ** d))
    if (next === this.size) return
    this.setSize(next)
    if (this.tool >= 3) this.toast(next === 1 ? '1 bit' : next + ' bits')
  }
  setSize(size) {
    this.size = size
    if (this.cylinder) this.fitWall()
    this.refresh()
  }
  selectMode(i) {
    this.mode = i
    this.menu = ''
    this.refresh()
  }
  reset(doc) {
    if (this.editor) this.editor.kind = ''
    this.focused = false
    this.menu = ''
    this.tool = 0
    this.slope = false
    this.cylinder = false
    this.size = BLOCK
    this.change(doc, initialGroup(doc))
    this.view.home()
  }
  newScene(sample = false) {
    this.reset(sample ? shrine() : blank())
  }
  async open(file) {
    if (!file) return
    try {
      this.reset(load(await file.text()))
      this.toast('Project opened')
    } catch {
      this.toast('Cannot open this file. Choose a valid .voxel project.')
    }
  }
  add(copy = false) {
    if (this.editor) this.editor.kind = ''
    if (this.fly && copy) this.view.fly(false)
    if (
      copy &&
      this.groups.reduce(
        (n, g) => n + groupCells(g),
        groupCells(this.current),
      ) > 2000000
    )
      return this.toast('Project limit reached')
    if (this.groups.length >= 256) return this.toast('Group limit reached')
    this.focused = false
    const g = this.current
    const next = copy
      ? {
          ...g,
          locked: false,
          visible: true,
          name: g.name.slice(0, 94) + ' copy',
          position: vec(g.position)
            .add(new Vector3(BLOCK, 0, 0))
            .toArray(),
        }
      : group('Group ' + (this.groups.length + 1))
    this.menu = ''
    this.slope = false
    this.cylinder = false
    this.tool = copy ? 5 : 0
    this.change(
      { ...this.doc, groups: [...this.groups, next] },
      this.groups.length,
    )
    this.toast(
      copy
        ? 'Drag the arrows to move the copy'
        : 'Place the first block on grass or a group',
    )
  }
  remove() {
    if (this.current.locked) return this.toast('Unlock this group to delete it')
    this.focused = false
    const groups = this.groups.filter((g, i) => i !== this.active)
    if (!groups.length) groups.push(group('Group 1'))
    this.change(
      { ...this.doc, groups },
      Math.min(this.active, groups.length - 1),
    )
  }
  setAnchor(point) {
    this.update(anchor(this.current, point))
  }
  centerAnchor() {
    const b = this.view.objects[this.active].children[0].geometry.boundingBox
    this.setAnchor(b.getCenter(new Vector3()).toArray())
  }
  field(axis, value) {
    if (!Number.isFinite(value) || Math.abs(value) > 100000)
      return this.refresh()
    const field =
      this.tool === 6 ? 'rotation' : this.tool === 5 ? 'position' : 'pivot'
    const v = this.current[field].slice()
    v[axis] = value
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
      this.toast(
        tool === 1
          ? 'Use Face and Delete to remove edited triangles.'
          : 'Paint applies to new voxels on this mesh.',
      )
      return false
    }
    if (tool === 3) {
      if (color != null) {
        if (this.mode === CHECKER) this.mode = 1
        this.color = color
        this.setTool(this.tool === 3 ? 2 : this.tool)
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
      tool <= 1 && hit.cylinder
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
    else if (!g.bits.size)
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
        type === 'checker',
      )
      if (!glb) return this.toast('Show at least one group to export')
      download(name + '.glb', new Blob([glb], { type: 'model/gltf-binary' }))
    } catch (err) {
      console.error(err)
      this.toast('Could not export this model')
    }
  }
}
