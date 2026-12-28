import { createHash, randomUUID } from 'node:crypto'
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  unlinkSync,
} from 'node:fs'
import { resolve, extname, basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { group, load, save } from './src/project.js'
import { execute, describe } from './src/commands.js'

function read(path) {
  try {
    return readFileSync(path, 'utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}
const revision = (raw) =>
  raw === null ? 'new' : createHash('sha256').update(raw).digest('hex')

export function project(file) {
  const path = file
    ? resolve(file)
    : fileURLToPath(new URL('./agent-workspace/Scene.voxel', import.meta.url))
  if (extname(path).toLowerCase() !== '.voxel')
    throw Error('Choose a .voxel file')
  function open() {
    const raw = read(path)
    const doc =
      raw === null
        ? {
            name: basename(path, extname(path)).slice(0, 100).trim() || 'Scene',
            groups: [group('Group 1')],
          }
        : load(raw)
    const active =
      Number.isInteger(doc.active) && doc.groups[doc.active] ? doc.active : 0
    return { doc, active, raw }
  }
  return {
    inspect(query) {
      const state = open()
      return { path, revision: revision(state.raw), ...describe(state, query) }
    },
    run({ commands, dryRun = false, expectedRevision }) {
      const state = open(),
        base = revision(state.raw)
      if (expectedRevision !== undefined && base !== expectedRevision)
        throw Error('Project changed. Inspect the current revision and retry.')
      const next = execute(state, commands)
      const result = { path, dryRun, ...describe(next) }
      if (dryRun) return { ...result, revision: base }
      const raw = save(next.doc, next.active)
      const dir = dirname(path),
        temp = join(dir, '.voxel-' + randomUUID() + '.tmp')
      mkdirSync(dir, { recursive: true })
      writeFileSync(temp, raw, { flag: 'wx' })
      try {
        if (state.raw !== null) {
          const backups = join(dir, '.voxel-backups')
          mkdirSync(backups, { recursive: true })
          result.backup = join(backups, basename(path) + '.previous.voxel')
          writeFileSync(result.backup, state.raw)
        }
        if (read(path) !== state.raw)
          throw Error('File changed during edit. Inspect and retry.')
        renameSync(temp, path)
      } catch (e) {
        unlinkSync(temp)
        throw e
      }
      return { ...result, revision: revision(raw) }
    },
  }
}
