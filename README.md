# Voxel

Open **Voxel.html** in a desktop browser with WebGL 2. The app, editor icons, Inter font and editable Sakura Shrine are bundled in that file. No installation or network connection is needed.

## Start building

The editor opens in first person with **Checker** shading. Every voxel face has a black-and-white checkerboard with one square per bit. The pattern stays aligned to the mesh when you rotate it or change the anchor. Press **T** for Shaded to see the saved colors. Painting, picking a color or changing the palette color also reveals the colors.

Move the mouse up to look up and down to look down. Press **Y** to reverse the vertical direction. Press **?** to adjust sensitivity or inversion. Voxel remembers those settings locally. The viewport requests mouse capture on click or when you re-enter flight. If the browser blocks capture, move to the edge of the viewport to keep turning and move inward to stop. You can turn full circles and look straight up or down.

In flight with Place or Carve selected, **left-click places** and **right-click destroys**. Hold either button to repeat. Each repeat requires a fresh surface hit. Undo reverses the whole stroke. Middle-click or Alt-click samples a color. Paint, Pick color and Select keep their left-click actions.

**Hold C** with Place or Carve in flight to slide the brush across the targeted face in one-bit steps. The grid follows the surface, including rotated faces. Brighter lines mark every fourth bit. The brush stays the same size and cuts start at the surface. Release C to resume brush-sized snapping. **B** opens the palette in flight.

Aim at an exposed voxel face or the grass within 24 blocks. Empty sky and the distant horizon cannot accept blocks. If the active group's grid is incompatible with the ground, the first ground placement creates an aligned group. Exit focus with F to allow that new group. The grass is a fixed building surface. It receives shadows and stays out of project data, triangle counts and exports. Moving or rotating an existing group is still unrestricted.

In flight, the lower-right hand holds the current block, pickaxe, brush or eyedropper. The held block shows the current brush size and checker pattern or selected color. Breaking swings the pickaxe and placing lifts the block without changing your active tool. Press **H** to toggle the hand. It stays out of exports and hides while using the free cursor.

**Tab** switches between flight and a free cursor. **Esc** releases the mouse. With a free cursor, right-drag down to orbit above the model and up to orbit below it. Middle-drag pans and the wheel zooms. Use **Home** to return to the starting view. If you lose sight of a model, use **Shift F** to frame the whole scene.

Choose the project name in the header to rename the scene, start with one block, open a .voxel file or load the sample. The editor autosaves one workspace per browser storage location. Download a .voxel file before starting another project or switching between localhost and the offline file.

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
| X / R / Z | Rotate a wedge 90° about local X / Y / Z |
| Hold Shift with a wedge | Place separately for this click |
| 4, middle-click in flight or Alt-click | Sample a bit color |
| Hold C in flight with Place or Carve | Show the face grid and snap the brush in 1-bit steps |
| B or C with a free cursor | Open the palette and hex field |
| Left / right bracket | Halve / double brush size |
| 5 | Select a group |
| F | Focus the selected group or exit focus |
| 6 / 7 / 8 | Move / rotate / set anchor |
| Ctrl D / Delete | Duplicate / remove a selected group |
| T / G | Cycle Checker, Shaded, Flat color, Clay, Wireframe and Clay + Wire / toggle grid |
| Ctrl Z / Ctrl Y | Undo / redo |
| Ctrl S | Download the editable project |
| ? | Show controls |

## Slopes and previews

**9** selects a slope and **0** selects a corner wedge with two sloped faces meeting at a ridge. Use **Q / E** for a 1, 2, 4, 8 or 16-bit footprint and **R** to turn its downhill direction around the group's local Y axis. Place one wedge per click. **1** returns to cubes. **X** and **Z** tip the wedge onto its side or flip it over. The two direction labels show the stack axis and primary downhill axis. The animated rainbow outline shows the incoming piece’s contact face before merging. Rotate the wedge to see its triangular side or rectangular back at the same join. Carve outlines the exposed surface inside the brush. Hold C in flight for one-bit positioning.

**Automatic merging** uses the wedge's selected orientation. Place on a full cube's top to increase the rise. Place against the face pointing downhill to lengthen the run. A 16-bit upright wedge over a cube makes a 32-bit rise. A front merge makes a 32-bit run and keeps the same width. Corner wedges have two downhill directions that can grow independently. Rotate manually with X, R and Z to work on walls and ceilings.

Aim near the high end of an intact matching incline to raise it or near the low end to extend it forward. In the middle, looking down favors height and looking along the slope favors length. Each click adds the current brush size. Growth requires open space and keeps each dimension within 1,024 bits. The editor does not copy another wedge's rotation.

**Hold Shift** to keep the original support intact and place a separate wedge in the same mesh group. Release Shift to resume automatic merging. In flight, Shift also makes you descend. Hold **Shift + Space** to keep your height while placing separately, or use **J** to descend with merging enabled. Free cursor placement keeps the camera still when you hold Shift. Carve and paint work on individual cells along a slope. A cube placed into a sloped cell fills its remaining volume. The bit count includes partially occupied cells.

**Clay + Wire** draws visible triangle edges in black over a shaded clay surface. A single solid wedge has five faces and eight triangles. Checker, Clay and the wire previews merge coplanar patches across hidden paint boundaries. Shaded, Flat color and mesh editing keep the color boundaries so the painted areas stay intact. The wire overlay stays out of GLB files and triangle counts.

## Building and transforms

Each block is **16 × 16 × 16 bits**. The brush starts at 16 bits. Press Q to reduce it or E to increase it through 1, 2, 4, 8 and 16 bits per edge. Movement scales with that edge length in flight and free cursor mode, including ascent and descent. Flight speed is independent of zoom. An 8-bit brush moves at half speed and a 1-bit brush moves at 1/16 speed. Place fills empty bits. Paint recolors occupied bits. Carve removes occupied bits. The brush targets the group under the crosshair or cursor. Use the top-left group menu to add a group, then place its first block on the ground or an existing surface. Rename groups in the menu and use the eye buttons to hide or show them.

Select a mesh group with 5 and click, or use the group menu. F frames that group and dims the other groups. Edits are restricted to the focused group. F again restores the full view. Move, Rotate and Anchor automatically release the cursor. Drag the gizmo or enter precise X, Y and Z values. Translation uses world bits, rotation uses degrees, and anchor coordinates use local bits. With Anchor, click any exposed bit face to put the pivot at its center. Moving the pivot preserves the shape's world position until you rotate it. The target icon next to the anchor fields recenters it.

## Editing the mesh

Use the padlock by the active name or beside a group in the groups menu to protect it from changes. You can still select, focus, hide and duplicate locked groups. Copies start unlocked.

Press **Tab** for a free cursor and choose **Vertex**, **Edge** or **Face** under the group name. Click to select and Shift-click to add or remove a selection. Click empty space to clear. **Esc** leaves mesh editing. **Q / E** change the edit grid from 1 to 16 bits independently of the building brush. **G** shows the ground grid.

- **Vertex** moves shared corners with the arrows or numeric offsets.
- **Edge** also rotates. Choose **Anchor** to drag the pivot or enter its local position and axis angles. Choose **Rotate** to turn about those axes in 15° steps. The result snaps to the local bit grid.
- **Face** selects triangles. Double-click or choose **Planar** to expand to a connected flat panel. Move and rotate work like Edge. **Extrude** adds side walls around the selection perimeter. Enter a depth or drag an axis. **Delete** removes the selection and any unused vertices and edges. Turn **Cull** off to see both sides of open surfaces.

After a mesh edit, select **1**, **9** or **0** and keep building on the edited surface or grass. New blocks stay in the same group and can be painted and carved. On a tilted triangle, placement snaps along the closest local grid axis and can overlap the slope. Voxel merging runs among the new blocks. The next mesh change incorporates those blocks into the edited triangles. Use Face and Delete to remove edited triangles.

**Restore voxels** returns the group to its state before the first mesh edit and discards later mesh changes and additions. Ctrl Z undoes a restore. The bit count includes the original restore point and current voxel additions. The triangle count and GLB use the displayed mesh.

## Geometry and files

Each edit rebuilds the affected group's surface. Hidden neighbors are removed. On each plane, exterior loops and holes are extracted per color, straight runs are simplified and the resulting polygons are triangulated. A flat rectangular region uses two triangles across any number of joined blocks. Degenerate contours that fail area validation use a rectangle fallback. The algorithm preserves separate colors and independently transformable groups. It does not guarantee a globally minimal mesh across boundaries or degenerate cases.

- **.voxel** preserves edited surfaces, locks, wedge orientations, slope cuts, bit colors, groups, visibility, rotations, positions and pivots.
- **.glb** exports visible, nonempty groups as individual meshes with pivot origins. Checker mode embeds a repeating black-and-white texture. Other modes export the stored vertex colors. One block equals one glTF unit. Import with Blender's glTF importer. Use material preview or vertex colors to see the palette.
- **.png** captures the viewport with transparency, without the grass, sky, grid, hotbar, crosshair or transform handles.

Older 8-bit projects open automatically at the new resolution. Each old bit fills eight new bits. World dimensions, group origins and rotations stay the same. Local pivot and position values double because their units are now half as large. The editor keeps its new autosave separate from the previous version. New .voxel files require the updated editor.

The file format supports up to 256 groups and 2 million occupied 2 × 2 × 2 cells, subject to available browser memory. Highly fragmented models can become slow earlier. Browser storage quotas can be lower. Use Save for a portable copy.

## Source

Run npm ci with Node.js 22 or later. Run npm test for geometry, project round-trip and GLB checks. Run npm run build to generate Voxel.html, or npm run dev to build and serve it on http://127.0.0.1:4196/. Rebuild and refresh after source changes. The HTML includes the license notices for bundled dependencies.

## Deploying on Vercel

Import the repository at its root with the **Other** framework preset. The included `vercel.json` runs `npm run build` and publishes `dist`. The build writes the editor to `dist/index.html` for the website and `Voxel.html` for offline use. No environment variables are required. Browser autosaves are local to each site, so use Save and Open to move a project between the desktop file and the hosted editor.

