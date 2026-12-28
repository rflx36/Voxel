import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { batchSchema, inspectSchema, example } from './src/commands.js'
import { project } from './agent-project.js'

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
    coordinates:
      '16 bits per block. XYZ, Y up. at is the local minimum corner. size defaults to 16. fill count is in pieces. delete and paint use bit extents.',
    rotation:
      'Piece angles are 90-degree steps applied in X, Y, Z order like keys X, R, Z. Default wedge descends toward +X. Y 90 turns downhill to +Z. Corner also slopes toward -Z at zero rotation.',
    groups:
      'group.create selects the new group. Other edits target active unless group is provided. group.anchor takes a local pivot preserving world geometry. group.move sets its world position in bits. group.rotate sets absolute XYZ Euler degrees.',
    workflow:
      'Inspect first. Send commands with dryRun:true, then repeat with dryRun:false and expectedRevision from the check. Overlapping boxes require replace:true which clears even the empty part of a wedge. Locked groups cannot be changed. Edits on groups with an edited mesh affect the live voxel layer only.',
    example,
  }),
)
tool(
  'voxel_inspect',
  'Read the configured project, revision, groups and transforms. Optional points sample local bits in one group. Only clipped bits carry wedge metadata.',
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
