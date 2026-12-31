# Voxel

Open **Voxel.html** in a desktop browser with WebGL 2. The app, editor icons, Inter font and editable Sakura Shrine are bundled in that file. No installation or network connection is needed.

## Import GLB

Choose **Project → Open project** to open a GLB on its own. Choose **Project → Import GLB** or drop a GLB onto the viewport to add it to the current scene. Imports run locally. Ctrl Z undoes the whole operation.

Every GLB prompts you to choose **Keep mesh** or **Convert to voxels**. Keep mesh preserves the original triangles for component editing. Conversion slices the triangles at 1-bit intervals in each group's 3D grid and places each occupied bit separately at 32 bits per meter. The scene hierarchy and world pivots stay in place. The progress display shows the current group, processing stage and percentage. Cancel leaves your project unchanged.

Boundary bits retain the planes of the clipped surfaces, including angled edges and holes. Neighboring surfaces merge for rendering and export. Use **2** to carve, **3** to paint, middle-click to copy a bit or Marquee to move a region. Save as **.voxel** to keep the editable pieces. Use an updated copy of Voxel Studio to reopen projects with clipped bits.

Closed interiors are filled. Open surfaces can become a shell. Intersecting geometry, inconsistent face directions or multiple colors within a single bit can change the result. Conversion takes one color per bit from the largest sampled surface piece. Models that exceed conversion limits open as meshes with a notice.

Both modes load the default scene with face colors and embedded base-color textures up to 1024 pixels per side. Vertex colors are averaged per triangle. Rigging, animations, transparency and PBR effects are not retained. Use an uncompressed GLB 2.0 file with embedded resources, up to 64 MB, 500,000 triangles and 256 groups per project.

For a mesh already in the scene, select its group in free cursor mode and click **Voxelize** beside Face. **Project → Voxelize meshes** converts all unlocked mesh groups, including hidden ones. Conversion keeps later voxel additions and replaces any pre-edit restore point. Ctrl Z restores the previous mesh. Large models can exceed browser autosave storage, so save a file after importing.

## Start building

The editor opens in first person with **Checker** shading. Every voxel face has a black-and-white checkerboard with one square per bit. The pattern stays aligned to the mesh when you rotate it or change the anchor. Press **T** for Shaded to see the saved colors. Painting, picking a color or changing the palette color also reveals the colors.

Move the mouse up to look up and down to look down. Press **Y** to reverse the vertical direction. Press **?** to adjust sensitivity or inversion. Voxel remembers those settings locally. The viewport requests mouse capture on click or when you re-enter flight. If the browser blocks capture, move to the edge of the viewport to keep turning and move inward to stop. You can turn full circles and look straight up or down.

In flight with Place or Carve selected, **left-click places** and **right-click carves with the held shape**. A slope or corner wedge cuts at its current rotation. Circles and cylinders use their selected axis, profile, length and cut grid. Material outside the shape stays in place, even within a single bit. Select **1** or **2** for a square cut. Hold either button to repeat. Each repeat requires a fresh surface hit. Undo reverses the whole stroke. Hold Alt to preview the eyedropper and left-click to sample a color. Release Alt to return to your previous tool. Middle-click equips the targeted shape and keeps your current color. Paint, Pick color and Select keep their left-click actions.

**Hold C** with Place or Carve in flight to slide the brush across the targeted face in one-bit steps. The grid follows the surface, including rotated faces. Brighter lines mark every fourth bit on voxel faces and every eighth bit on the checker baseplate. The brush stays the same size and cuts start at the surface. Release C to resume brush-sized snapping. **B** opens the palette in flight.

Aim at an exposed voxel face or the ground within 24 blocks. Empty sky and the distant horizon cannot accept blocks. If the active group's grid is incompatible with the ground, the first ground placement creates an aligned group. Exit focus with F to allow that new group. Use the layers button under the top-right compass to switch between grass and a blue-gray checker baseplate. The editor remembers the ground locally. **1 stud = 8 bits (voxel pixels)**. Each outlined tile spans 1 meter (4 studs, 32 bits or two blocks) and contains a 4 × 4 grid of studs. The baseplate and ground grid stay fixed in world space when placement changes the active group. Snapping still follows the group’s local grid, which can be offset or rotated relative to the floor. Both styles use the same flat building surface. It receives shadows and stays out of project data, triangle counts and exports. Moving or rotating an existing group is still unrestricted.

**Avatar ruler** (person icon under the compass) places a scale reference with a free cursor. Click the ground or a horizontal top face to set its feet. Use Esc or right-click to cancel placement. R6 is fixed at 4 studs wide and 5 tall. R15 starts at 4 wide and 5.18 tall. Change width, height and minimum height in studs. The torso and limbs resize while the head keeps its original dimensions. Height measures from the soles to the top of the head. The amber tick marks the lower limit. Reopen the panel to reposition or hide the ruler. The mannequin blocks clicks through its body and cannot support brush strokes. It stays out of mesh groups, counts, undo history, project files and exports.

In flight, the lower-right hand holds the current block, pickaxe, brush or eyedropper. The held block shows the current brush size and checker pattern or selected color. Breaking swings the pickaxe and placing lifts the block without changing your active tool. Press **H** to toggle the hand. It stays out of exports and hides while using the free cursor.

**Tab** switches between flight and a free cursor. **Esc** releases the mouse. With a free cursor, right-drag down to orbit above the model and up to orbit below it. Middle-drag pans and the wheel zooms. Use **Home** to return to the starting view. When you leave focus, **F**, **Shift F** or **Exit focus** restores your previous camera position, angle and zoom. Switching between focused groups keeps that return view. **Home** frames the whole scene.

**Middle-click** copies the brush without changing your color. It works on cubes, wedges, corner wedges and cylinders, including pipe walls. New placements retain their brush size and cylinder cut grid in editable files. Older merged surfaces may have lost their original brush settings. Voxel uses surviving shape boundaries or estimates the largest aligned solid cube. Manual mesh faces have no voxel brush.

**M** equips Marquee. Click **From** and **To** with either mouse button on the same group grid. Both brush cells count. Q and E adjust travel speed while choosing To. The editor highlights the selected voxels and releases the cursor without changing the project. **Separate** suggests an editable name and creates a sibling group with a centered pivot. **Move** previews a copy over the original. Drag the arrows or enter local X, Y and Z offsets in whole bits, then **Apply**. Moved bits overwrite occupied bits in the same group. Empty gaps in the selection leave destination bits intact. Esc goes back or cancels. Each confirmed change is one undo step. Marquee works on editable voxels, including voxels added after a manual mesh edit. Use component editing for manual triangles.

**Backtick** (the key below Esc) equips Fill. Click either button to mark **From**, then aim at **To** on the same group grid. Choose **Block** for a box, **Ramp** for a single continuous incline across the selection, or **Repeat** for one slope per brush-sized cell. Press **P** to cycle these choices and **X / R / Z** to turn either slope. Left-click fills empty space inside the mint shape. Right-click cuts the pink shape. On bare ground only placement is available. Counts are in brush-sized cells along X, Y and Z, including both endpoints. Each operation is one undo step and leaves Fill equipped. While choosing **To**, Q and E change movement speed only. The brush stays at its original size, and speed returns to normal after placement, removal or cancellation. Esc or switching tools cancels the pending selection. In free cursor mode, right-drag still orbits and middle-drag still pans.

Choose the project name in the header to rename the scene, start with one block, open a .voxel or .glb file or load the sample. The editor autosaves one workspace per browser storage location. Download a .voxel file before starting another project or switching between localhost and the offline file.

| Input | Action |
| --- | --- |
| WASD | Move horizontally relative to the camera |
| Space / Shift | Rise / descend in flight |
| Shift + Space in flight | Hold altitude while placing a separate wedge |
| J | Descend without affecting wedge merging |
| Q / E | Halve / double the brush edge and movement speed |
| H | Show or hide the held item |
| Left / right mouse in flight | Place / destroy with the building tools |
| Y | Reverse vertical mouse look in flight |
| Wheel in flight | Cycle building and selection tools |
| 1 / 2 / 3 | Place cube / carve / paint |
| 9 / 0 | Place a slope / corner wedge |
| V | Select circle / cylinder |
| P with cylinder | Cycle profile |
| Comma / period | Decrease / increase diameter |
| Semicolon / apostrophe | Shorten / lengthen cylinder |
| X / R / Z | Turn the held shape or slope fill 90° about local X / Y / Z |
| Hold Shift with a wedge | Place separately for this click |
| 4 or Alt + left-click | Sample a bit color |
| Middle-click | Copy voxel shape and brush settings |
| Backtick | Select Fill for placement or removal |
| M | Marquee, select a box of voxels to move or separate |
| P with Fill | Cycle Block, Ramp and Repeat |
| Hold C in flight with Place or Carve | Show the face grid and snap the brush in 1-bit steps |
| Hold C with Move, Anchor or Presets | Snap to whole bits until released, including during a Move drag |
| B outside Move and Anchor, or C with a free cursor outside Move, Anchor and Presets | Open the palette and hex field |
| Left / right bracket | Halve / double brush size |
| 5 | Select a group |
| F | Focus the selected group or exit focus |
| 6 / 7 / 8 | Move / rotate / set anchor |
| Ctrl D / Delete | Duplicate / remove a selected group |
| T / G | Cycle Checker, Shaded, Flat color, Clay, Wireframe and Clay + Wire / toggle grid |
| Ctrl Z / Ctrl Y | Undo / redo |
| Ctrl S | Download the editable project |
| ? | Show controls |

## Presets

Click the hammer beside Marquee to equip the last preset. With no preset equipped, the library opens automatically. Click the hammer again or press **P** while equipped to browse. Drag a 3D card to rotate it, then click to equip. The library stores independent snapshots across projects in this browser on this site. Clearing site data clears the library. Project files include placed copies.

In **Mesh groups**, choose **Preset** beside Delete and confirm **Add as preset?** to save the selected group with its descendants. If the name is taken, the library adds the first available suffix, such as **Door (1)** or **Door (2)**. **New preset** in the library creates and selects an empty scene group. Build it, set its anchor with **8**, then save it with **Preset**. Only the library can rename or delete a saved preset. To make a variation, place a copy on the ground with an empty group selected, change it and save a new snapshot.

- Aim the root anchor and left-click to place. Hold **C** to snap the aim point to the nearest whole world bit. When merging voxels, the destination grid still determines the closest valid placement. For flush placement, set the anchor on the contact face before saving. A centered anchor can embed half of a part in the ground.
- **X / R / Z** rotate 90° about the anchor. **L** toggles between the saved orientation and aligning the up axis to the surface normal.
- Press **I** or click **Mirror** to cycle Off, X, Y and Z. The hammer reflects the whole branch across the chosen local axis at its saved anchor. The preview, overlap check and placement use the same reflected geometry. Equipping a preset resets mirroring.
- **O** cycles **Block overlap** (default), **Fill empty** and **Replace**. Green means the stamp can be placed. Red means it is blocked. The overlap modes apply to the live voxel layers of the preset root and destination. Custom triangles and separate child groups retain their geometry.
- A new child group receives its first preset even when you aim at the parent’s surface. The child stays under its parent and adopts the preset’s anchor at the placement point. A fresh top-level group also adopts the preset’s anchor on the ground.
- For later placements, the group under the cursor receives the root geometry. On the ground the selected group receives it. The target keeps its pivot. Children keep their own anchors, rotations and nesting. Grid turns preserve exact cuts. Tilted voxel grids are converted to clipped bits. **Ctrl Z** undoes the whole placement.

## Slopes and previews

**9** selects a slope and **0** selects a corner wedge with two sloped faces meeting at a ridge. Use **Q / E** for a 1, 2, 4, 8 or 16-bit footprint and **R** to turn its downhill direction around the group's local Y axis. Place one wedge per click. **1** returns to cubes. **X** and **Z** tip the wedge onto its side or flip it over. The two direction labels show the stack axis and primary downhill axis. The animated rainbow outline shows the incoming piece’s contact face before merging. Rotate the wedge to see its triangular side or rectangular back at the same join. Carve outlines the exposed surface inside the brush. Hold C in flight for one-bit positioning.

**Automatic merging** requires the same wedge type and rotation. A regular slope can extend another regular slope, and a corner wedge can extend another corner wedge. Placing either on a cube leaves the cube intact. Corner wedges have two downhill directions that can grow independently. Rotate manually with X, R and Z to work on walls and ceilings.

Aim near the high end of an intact matching incline to raise it or near the low end to extend it forward. In the middle, looking down favors height and looking along the slope favors length. Each click adds the current brush size. Growth requires open space and keeps each dimension within 1,024 bits. Automatic extension keeps your chosen rotation. Use middle-click to copy a wedge's rotation and dimensions explicitly.

**Hold Shift** to keep the original support intact and place a separate wedge in the same mesh group. Release Shift to resume automatic merging. In flight, Shift also makes you descend. Hold **Shift + Space** to keep your height while placing separately, or use **J** to descend with merging enabled. Free cursor placement keeps the camera still when you hold Shift. Carve and paint work on individual cells along a slope. A cube placed into a sloped cell fills its remaining volume. The bit count includes partially occupied cells.

**Clay + Wire** draws visible triangle edges in black over a shaded clay surface. A single solid wedge has five faces and eight triangles. All six previews and Vertex, Edge and Face editing share the same geometry. Mixed-color panels use a nearest-filtered paint texture, so selecting a component keeps the same triangle layout. The wire overlay stays out of GLB files and triangle counts.

## Circles and cylinders

Press **V**. In free cursor mode, click the profile name above the hotbar. Set a **2–24 cell** diameter with the slider or comma and period. **High** automatically uses the magnifier’s 16-sided sloped rim at 6 bits across or wider. Below 6 bits it uses an octagon. A 3-cell stamp at 2 bits per cell reaches the threshold. Choose Diamond, Bevel or Octagon to keep a simpler shape at any size. The large grid shows the actual cap triangles. Click a cell to cut or restore it along the entire length. The triangle count covers the full isolated stamp. Choose another profile or diameter to reset the cuts.

Enable **Hollow** for an open pipe or ring. Set **Wall** with the slider or use **− / +** to change it one bit at a time. The inner diameter is the outer diameter minus twice the wall thickness. A 6-bit pipe with 1-bit walls has a 4-bit opening. Wall thickness stays in bits as you resize. The picker keeps at least 1 bit open and increases a 2-bit diameter to 3 when needed. The cut grid, placement outline, held brush and right-click carving all follow the ring.

**Q / E** scale each cell and the length step together. A 3×3 profile at 2 bits spans 6 bits. Length 1 makes a disk. Raise **L** up to 16 steps for a cylinder. **X / R / Z** rotate the cylinder or pipe around X, Y and Z respectively. The hand and center preview animate together. R spins an upright cylinder in place, including its cut grid. Click the axis beside the length to cycle axes. Aim at a matching cap to extend a pipe in the same group. Hold Shift to bypass cap alignment. Right-click in flight to cut a matching profile. Select **2** for individual square cuts. Check the merged triangles in **Clay + Wire**.

## Building and transforms

Each block is **16 × 16 × 16 bits**. The brush starts at 16 bits. Press Q to reduce it or E to increase it through 1, 2, 4, 8 and 16 bits per edge. Movement scales with that edge length in flight and free cursor mode, including ascent and descent. Flight speed is independent of zoom. An 8-bit brush moves at half speed and a 1-bit brush moves at 1/16 speed. Place fills empty bits. Paint recolors occupied bits. Carve removes occupied bits. The brush targets the group under the crosshair or cursor. Use the top-left group menu to add a group, then place its first block on the ground or an existing surface. Rename groups in the menu and use the eye buttons to hide or show them.

Select a mesh group with 5 and click, or use the group menu. F frames the group and its descendants. Other groups are dimmed and excluded from picking. F again returns to your previous view. Move, Rotate and Anchor automatically release the cursor. Drag the gizmo or enter precise X, Y and Z values. Translation uses world bits, rotation uses degrees, and anchor coordinates use local bits. In **Move (6)**, click the magnet to toggle between **Free** and **1 bit**. Hold **C** for temporary snapping without changing the magnet setting. Snapping rounds the dragged world axes to whole bits and rounds typed position values in their displayed coordinate system. With Anchor, click any exposed bit face to put the pivot at its center. Moving the pivot preserves the shape's world position until you rotate it. The target icon next to the anchor fields recenters it.

## Editing the mesh

### Parent and child groups

Open **Mesh groups** to jump to the selected group. The chevron beside a parent folds or expands its branch without changing visibility or selection. Reopening the list expands the selected group's ancestors. Select a group and use **Child** to add a part. To connect existing parts, select the child and choose a **Parent**. Choose **Scene root** to detach it. The menu indents nested parts and excludes parents that would make a cycle. An empty group can serve as a collection with a shared pivot.

Move and rotate operate on the whole branch. The numeric fields are local to the parent pivot. Anchor adjusts the selected pivot while keeping the geometry and descendants in place. Focus and Ctrl D include descendants. Hiding a parent hides its branch while preserving each child's visibility setting. Locks protect direct edits. A locked part still follows its parent. Deleting a group keeps its children in place one level higher and requires unlocking direct children first.

Editable projects store optional parent indices. Flat files open as root groups. Optimized, Clean UV and checker GLBs preserve the visible hierarchy, including empty ancestors needed as joints. Geometry remains relative to each node's pivot.

Use the padlock by the active name or beside a group in the groups menu to protect it from changes. You can still select, focus, hide and duplicate locked groups. Copies start unlocked.

Press **Tab** for a free cursor and choose **Vertex**, **Edge** or **Face** under the group name. Click to select and Shift-click to add or remove a selection. Click empty space to clear. **Esc** leaves mesh editing. **Q / E** change the edit grid from 1 to 16 bits independently of the building brush. **G** shows the ground grid.

- **Vertex** moves shared corners with the arrows or numeric offsets.
- **Edge** also rotates. Choose **Anchor** to drag the pivot or enter its local position and axis angles. Choose **Rotate** to turn about those axes in 15° steps. The result snaps to the local bit grid.
- **Face** selects triangles. Double-click or choose **Planar** to expand to a connected flat panel. Move and rotate work like Edge. **Extrude** adds side walls around the selection perimeter. Enter a depth or drag an axis. **Delete** removes the selection and any unused vertices and edges. Turn **Cull** off to see both sides of open surfaces.

After a mesh edit, select **1**, **9** or **0** and keep building on the edited surface or grass. New blocks stay in the same group and can be painted and carved. On a tilted triangle, placement snaps along the closest local grid axis and can overlap the slope. Voxel merging runs among the new blocks. The next mesh change incorporates those blocks into the edited triangles. To delete individual triangles, select them with Face and press Delete. To carve or paint the current shape as bits, choose **Voxelize**.

**Restore voxels** returns the group to its state before the first mesh edit and discards later mesh changes and additions. Ctrl Z undoes a restore. The bit count includes the original restore point and current voxel additions. The triangle count and GLB use the displayed mesh.

## Geometry and files

Each edit rebuilds the affected group's surface. Hidden neighbors are removed. On each plane, exterior loops and holes are extracted across colors, straight runs are simplified and the resulting polygons are triangulated. A flat rectangular region uses two triangles across any number of joined blocks. Degenerate contours that fail area validation use a rectangle fallback. The editor packs paint into a per-group texture with a one-pixel border around each tile. If an unusually large group exceeds the 4096 × 4096 texture budget, it keeps separate color faces to preserve the paint. Existing manually edited triangles stay intact. It does not guarantee a globally minimal mesh across boundaries or degenerate cases.

- **.voxel** preserves edited surfaces, paint tiles, locks, wedge orientations, slope and cylinder cuts, bit colors, groups, visibility, rotations, positions and pivots.
- **.glb** exports visible, nonempty groups as individual meshes with pivot origins. **Optimized model** uses the painted colors from any preview. It embeds a PNG with UVs for mixed-color panels and uses vertex colors where a texture is unnecessary. **Clean UV** keeps the optimized triangles and packs the visible groups into one shared UV layout for painting or baking. Each connected flat panel gets its own island, including its cutouts. Hard corners split islands. The embedded PNG includes solid colors and four pixels of edge padding. The exporter tries 4, 2, then 1 pixels per bit across the scene, up to 4096 × 4096. If the scene exceeds that limit, hide some groups and export in batches. Fine imported textures and slopes are resampled. The file ends in `-clean-uv.glb`. **Checker model** exports the same mesh with a repeating black-and-white texture. One glTF unit is 1 meter (32 bits). One block is 0.5 meters, and one stud is 0.25 meters. New exports from existing projects are half the physical size of exports made with the previous 16-bit-per-meter scale. The editable coordinates stay the same. Import with Blender's glTF importer. Use material preview or vertex colors to see the palette.
- **.png** captures the viewport with transparency, without the grass, sky, grid, hotbar, crosshair or transform handles.

Older 8-bit projects open automatically at the new resolution. Each old bit fills eight new bits. World dimensions, group origins and rotations stay the same. Local pivot and position values double because their units are now half as large. The editor keeps its new autosave separate from the previous version. New .voxel files require the updated editor.

The file format supports up to 256 groups and 2 million occupied 2 × 2 × 2 cells, subject to available browser memory. Highly fragmented models can become slow earlier. Browser storage quotas can be lower. Use Save for a portable copy.

## Agent commands

Press **/** or open **Project → Agent commands**. Choose **Load example** to try the [gate](examples/gate.json), **Load pipe** for a hollow cylinder, or paste a JSON array. **Check** simulates the entire batch. **Run** or **Ctrl+Enter** applies it. **Ctrl+Z** undoes the batch. **T** switches from Checker to Shaded to reveal the colors. **Copy scene info** gives an agent the current group names, transforms, locks, live bit counts and bounds.

```json
[
  {"op":"group.create","name":"Roof","position":[32,0,0]},
  {"op":"fill","shape":"cube","size":8,"at":[0,0,0],"count":[4,1,1]},
  {"op":"place","shape":"corner_wedge","size":8,"at":[0,8,0],"rotation":[0,180,0]},
  {"op":"fill","shape":"wedge","size":8,"at":[8,8,0],"count":[3,1,1],"rotation":[0,90,0],"color":"#d47768"},
  {"op":"group.anchor","at":[16,0,4]},
  {"op":"group.rotate","rotation":[0,30,0]}
]
```

Use XYZ arrays with Y up, 8 bits per stud, 16 bits per block and 32 bits per meter. Geometry uses local integer coordinates in the selected group. Each region starts at its minimum corner and excludes its far end. A command can specify `"group":"Roof"` or a zero-based index to override the active target. Names are case sensitive. Indices change after deletion.

| Operation | Fields and behavior |
| --- | --- |
| `group.create` | Unique `name`, optional `parent` by name or index and optional `position` in bits relative to that parent. Selects the new group. |
| `group.parent` | Set `parent` to a name, index or null. Defaults to `keepWorld: true`. Use false to retain local values. |
| `group.detach` | Return to scene root with world pose preserved. |
| `group.select` | Required `group` name or index. |
| `group.delete` | Required `group`. Removes its geometry and promotes children with world pose preserved. Keep at least one group. |
| `group.anchor` | Local `at` in bits. Changes the pivot while preserving the geometry's world position. |
| `group.move` | `position` in bits relative to the parent pivot, world at root. |
| `group.rotate` | XYZ Euler `rotation` in degrees about the anchor, relative to parent or world at root. For example, [0,45,0] sets a 45° Y rotation. |
| `place` | `at` and `shape` (cube, wedge, corner_wedge, circle or cylinder). Optional `size` of 1, 2, 4, 8 or 16 bits, default 1 for round shapes and 16 otherwise. Optional `color` in #RRGGBB, default #e1dbd6. |
| `fill` | Same fields as place plus `count` in pieces along XYZ. For size 8, [4,1,2] covers 32 × 8 × 16 bits. |
| `delete` | `at` and `extent` in bits. Clears that rectangular region. |
| `paint` | `at`, `extent` in bits and `color`. Recolors occupied bits and preserves slope cuts. |

### Assembly example

Use **Load caster** in Agent commands or [caster.json](examples/caster.json). Caster is an empty parent, Fork steers about Y, and Wheel rolls around its own X axis. After loading it, try this batch.

```json
[
  {"op":"group.rotate","group":"Fork","rotation":[0,65,0]},
  {"op":"group.rotate","group":"Wheel","rotation":[120,0,0]},
  {"op":"group.move","group":"Caster","position":[48,20,0]}
]
```

**Copy scene info** and MCP `voxel_inspect` show local `position` and `rotation`, `world.position`, `world.rotation`, parent and child indices (`parent`, `children`), plus inherited `worldVisible`. Use `{"op":"group.parent","group":"Wheel","parent":"Caster"}` to attach the wheel directly to Caster without moving it. Use `{"op":"group.detach","group":"Wheel"}` to detach.

### Round pieces

Try the [copper pipe](examples/pipe.json) or [profile study](examples/cylinders.json). The pipe stacks three sections, each 6 bits wide and 8 bits tall. The 4-bit octagonal opening runs through all three.

```json
[
  {"op":"group.create","name":"Copper pipe","position":[32,0,0]},
  {"op":"fill","shape":"cylinder","at":[0,0,0],"axis":"y","diameter":3,"profile":"octagon","size":2,"length":4,"hollow":true,"thickness":1,"count":[1,3,1],"color":"#c57448"}
]
```

- `diameter` is 2–24 cells, default 2. `profile` accepts `diamond`, `bevel`, `octagon` or `high` (default). High uses 16 sides when `diameter × size` reaches 6 bits and 8 below that. `axis` defaults to `y`.
- A `circle` is one cell deep. A `cylinder` accepts `length` in cells, default 1 and maximum 1,024 bits after scaling. Use `count` with `fill` to tile the final bounding box in XYZ.
- Use `"hollow":true` with `place` or `fill` for circles and cylinders. `thickness` is a positive whole number of bits, default 1. Specifying thickness implies hollow. A pipe at size 1 defaults to 3 cells across. Commands reject walls that close the opening. The center remains untouched even with `replace:true`.
- `omit` skips zero-based cell pairs along the whole length. Read pairs as YZ for X, XZ for Y or XY for Z, starting at the minimum corner before rotation. Piece rotation turns the mask with the axis. Use `delete` for a cut of limited depth.

Piece `rotation` uses 90° steps in X, Y, Z order, like the editor's X, R and Z keys. The default wedge slopes down toward +X. A Y turn of 90° changes downhill to +Z. The default corner wedge also slopes toward −Z. Cubes are symmetric. Commands place exact tiles at the supplied coordinates, independent of camera, support and hotbar stacking.

Overlapping a live bit fails the batch. Explicit `"replace":true` overwrites the placement box, including the empty part of a wedge. Circles and cylinders only check and overwrite the bits they occupy. Omitted cells and empty corners stay untouched. Separate groups can overlap. On mesh-edited groups, bit operations affect the live voxel layer only. The edited surface and its restore point remain intact. Locked groups reject mutations. A batch allows 1–512 commands, 2,097,152 bit visits and 8,192 wedge, circle or cylinder tiles combined. Bit coordinates range from −64000 to 63999.

### Local MCP server

After installing dependencies with `npm ci` in the project folder, configure a stdio MCP client to launch `node` with the absolute paths to `mcp.js` and one editable `.voxel` file. For Codex on this Windows checkout, run the following once.

```powershell
codex mcp add voxel -- node "D:\Fonz\Projects\Voxel\mcp.js" "D:\Fonz\Projects\Voxel\agent-workspace\Scene.voxel"
```

A missing file starts with an empty Group 1 and is created on the first successful write. The default path is `agent-workspace/Scene.voxel` beside the server. To edit an existing project, save it from the browser and specify that file when configuring the server. **Open project** loads the result into Voxel Studio. The server and CLI work on disk, separately from the browser's autosave. For immediate edits to the current tab use the command panel.

1. Call `voxel_help` for conventions and a complete example.
2. Call `voxel_inspect` to get the file revision, active group, transforms, locks and local bit bounds. Optional `group` and `points` sample up to 256 local coordinates. Empty bits return null color. Only clipped bits have wedge metadata.
3. Call `voxel_run` with `{"commands":[...],"dryRun":true,"expectedRevision":"..."}`. Supply the revision from inspection. Review the proposed counts and transforms.
4. Repeat with the same revision and `dryRun` set to false to save. A revision mismatch rejects the edit. Each successful overwrite keeps the previous version in `.voxel-backups` beside the project. Only the most recent backup is retained per file.

The tool accepts structured data only. The client cannot change the configured path through tool arguments. Use one writer at a time.

### Command line

From the repository root, use the same JSON array with Node. Omitting the commands file prints scene information.

```powershell
node cli.js agent-workspace/Scene.voxel examples/gate.json --dry-run
node cli.js agent-workspace/Scene.voxel examples/gate.json
node cli.js agent-workspace/Scene.voxel
```

## Source

Run npm ci with Node.js 22 or later. Run npm test for geometry, project round-trip and GLB checks. Run npm run build to generate Voxel.html, or npm run dev to build and serve it on http://127.0.0.1:4196/. Rebuild and refresh after source changes. The HTML includes the license notices for bundled dependencies.

## Deploying on Vercel

Import the repository at its root with the **Other** framework preset. The included `vercel.json` runs `npm run build` and publishes `dist`. The build writes the editor to `dist/index.html` for the website and `Voxel.html` for offline use. No environment variables are required. Browser autosaves are local to each site, so use Save and Open to move a project between the desktop file and the hosted editor.

