import { readFileSync } from 'node:fs'
import { project } from './agent-project.js'
const args = process.argv.slice(2),
  dryRun = args.includes('--dry-run')
const [file, input, ...extra] = args.filter((a) => a !== '--dry-run')
try {
  if (!file || extra.length)
    throw Error('Usage: node cli.js scene.voxel [commands.json] [--dry-run]')
  const scene = project(file)
  const result = input
    ? scene.run({
        commands: JSON.parse(
          readFileSync(input, 'utf8').replace(/^\uFEFF/, ''),
        ),
        dryRun,
      })
    : scene.inspect()
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
