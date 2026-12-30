import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { batchSchema, inspectSchema, example } from './src/commands.js'
import { project } from './agent-project.js'
import { BITS_PER_STUD, BITS_PER_METER, BLOCK } from './src/mesh.js'
import casterExample from './examples/caster.json' with { type: 'json' }
import pipeExample from './examples/pipe.json' with { type: 'json' }

const scene = project(process.argv[2])
const server = new McpServer({ name: 'voxel-studio', version: '1.0.0' })
function tool(name, description, inputSchema, handler, readOnlyHint = true) {
  server.registerTool(
    name,
    {
      description,
      inputSchema,
      annotations: { readOnlyHint, openWorldHint: false },
    },
    async (input) => {
      try {
        const result = handler(input)
        return {
          content: [{ type: 'text', text: JSON.stringify(result) }],
          structuredContent: result,
        }
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: e.message }] }
      }
    },
  )
}
tool(
  'voxel_help',
  'Get Voxel command conventions and a working example batch.',
  {},
  () => ({
    coordinates: `${BLOCK} bits per block, ${BITS_PER_STUD} bits per stud, ${BITS_PER_METER} bits per meter. XYZ, Y up. at is the local minimum corner. size defaults to 16 for cubes and wedges, 1 for circles and cylinders. fill count is in pieces. delete and paint use bit extents.`,
    rotation:
      'Piece angles are 90-degree steps applied in X, Y, Z order like keys X, R, Z. Default wedge descends toward +X. Y 90 turns downhill to +Z. Corner also slopes toward -Z at zero rotation.',
    groups:
      'group.create selects the new group. Other edits target active unless group is provided. group.anchor takes a local pivot preserving world geometry. group.move sets position in bits. group.rotate sets XYZ Euler degrees. Both relative to parent pivot or world at root. group.create accepts optional parent by name or index. Empty groups can be parents. group.parent takes parent and defaults to keepWorld:true. Use parent:null or group.detach to detach. group.delete promotes children, preserving world pose. Inspect parent and children indices and world transforms.',
    workflow:
      'Inspect first. Send commands with dryRun:true, then repeat with dryRun:false and expectedRevision from the check. Overlaps require replace:true. Wedges clear their entire box. Round shapes overwrite occupied cells in their footprint only. Locked groups cannot be changed. Edits on groups with an edited mesh affect the live voxel layer only.',
    cylinders:
      'Use shape circle for a single layer or cylinder for length in steps. Diameter 2–24 steps, size 1/2/4/8/16 bits, axis x/y/z, profile diamond/bevel/octagon/high. Defaults are diameter 2, size 1, length 1, Y, high. High uses 16 sloped sides if diameter times size is at least 6 bits, otherwise 8. Omit zero-based [u,v] cells along the full length before rotation (YZ for X, XZ for Y, XY for Z). Omitted cells stay untouched.',
    pipes:
      'Use hollow:true with shape cylinder or circle in place or fill. Set thickness in whole bits (default 1). The bore follows the outer profile, with diameter * size - 2 * thickness bits of clearance. Leave at least 1 bit open. At size 1 the hollow diameter defaults to 3. Omitted cells and the open center are preserved even when replacing.',
    casterExample,
    pipeExample,
    example,
  }),
)
tool(
  'voxel_inspect',
  'Read the configured project, revision, groups and transforms. Optional points sample local bits in one group. Only clipped bits carry wedge or cylinder metadata.',
  inspectSchema,
  (query) => scene.inspect(query),
)
tool(
  'voxel_run',
  'Apply one atomic batch to the configured .voxel file. Use voxel_help for a worked example. No browser autosave access. dryRun defaults to false.',
  z.strictObject({
    commands: batchSchema,
    dryRun: z
      .boolean()
      .optional()
      .describe('Validate and simulate without saving.'),
    expectedRevision: z
      .string()
      .optional()
      .describe(
        'Reject a stale plan using the revision from inspect or dry run.',
      ),
  }),
  (args) => scene.run(args),
  false,
)
await server.connect(new StdioServerTransport())
