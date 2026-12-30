import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { load } from '../src/project.js'

test('real MCP client lists the tools, checks a batch and edits only the configured file', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'voxel-command-test-'))
  const path = join(dir, 'Gate.voxel')
  const client = new Client({ name: 'voxel-test', version: '1' })
  t.after(async () => {
    await client.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../mcp.js', import.meta.url)), path],
    }),
  )
  const list = await client.listTools()
  assert.deepEqual(list.tools.map((tool) => tool.name).sort(), [
    'voxel_help',
    'voxel_inspect',
    'voxel_run',
  ])
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args })
    if (r.isError) throw Error(r.content[0].text)
    return r.structuredContent
  }
  const {
    example: commands,
    pipeExample,
    casterExample,
  } = await call('voxel_help')
  const before = await call('voxel_inspect')
  assert.equal(before.bitsPerBlock, 16)
  assert.equal(before.bitsPerStud, 8)
  assert.equal(before.bitsPerMeter, 32)
  const check = await call('voxel_run', { commands, dryRun: true })
  assert.equal(check.revision, before.revision)
  assert.equal(check.groups[1].bits, 5880)
  assert.equal(existsSync(path), false)
  const result = await call('voxel_run', {
    commands,
    expectedRevision: check.revision,
  })
  assert.notEqual(result.revision, check.revision)
  const first = readFileSync(path, 'utf8')
  assert.equal(load(first).groups[1].name, 'Gate')
  const scene = await call('voxel_inspect', {
    points: [
      [0, 0, 0],
      [9, 0, 0],
    ],
  })
  assert.equal(scene.active, 1)
  assert.equal(scene.samples[0].color, '#a3b5d8')
  assert.equal(scene.samples[1].color, null)
  const edits = [{ op: 'group.move', position: [4, 8, 16] }]
  await assert.rejects(
    call('voxel_run', { commands: edits, expectedRevision: check.revision }),
    /changed/,
  )
  await assert.rejects(
    call('voxel_run', { commands: [...edits, ...commands] }),
    /already exists/,
  )
  await assert.rejects(
    call('voxel_run', { commands: edits, path: join(dir, 'alternate.voxel') }),
  )
  assert.equal(readFileSync(path, 'utf8'), first)
  const next = await call('voxel_run', {
    commands: edits,
    expectedRevision: scene.revision,
  })
  assert.equal(readFileSync(next.backup, 'utf8'), first)
  assert.deepEqual(
    load(readFileSync(path, 'utf8')).groups[1].position,
    [4, 8, 16],
  )
  await call('voxel_run', { commands: pipeExample })
  const pipe = await call('voxel_inspect', {
    points: [
      [1, 0, 0],
      [2, 0, 2],
      [1, 23, 0],
    ],
  })
  assert.equal(pipe.samples[0].shape, 'cylinder')
  assert.equal(pipe.samples[0].profile, 'octagon')
  assert.equal(pipe.samples[0].hollow, true)
  assert.equal(pipe.samples[0].thickness, 1)
  assert.equal(pipe.samples[0].innerDiameterBits, 4)
  assert.equal(pipe.samples[1].color, null)
  assert.equal(pipe.samples[2].diameterBits, 6)
  await call('voxel_run', { commands: casterExample })
  const assembly = await call('voxel_inspect')
  const wheel = assembly.groups.find((g) => g.name === 'Wheel')
  assert.equal(assembly.groups[wheel.parent].name, 'Fork')
  const detach = [{ op: 'group.parent', group: 'Wheel', parent: null }]
  const detached = await call('voxel_run', { commands: detach, dryRun: true })
  assert.equal(detached.groups[wheel.index].parent, null)
  assert.equal((await call('voxel_inspect')).revision, assembly.revision)
})
