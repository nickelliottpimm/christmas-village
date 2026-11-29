# Scope

Goal: live by 18 December 2026.

## Status
- Look test done (one house, trees, lamp, snowman, snow, day/night). Approved on a real CRT, 29 Nov.
- Layout step 1 built (29 Nov): cleared square, 3 houses, 2 lamps. Zoom compared on the CRT: zoom 2 chosen.
- Step 1 reviewed and tidied (29 Nov): draw calls cut from 72 to 15, layout re-planned inside the safe area, visual fixes.
- Step 2 built (29 Nov): 6 houses, church, window and street lights, steam train loop. CRT mode added. Merged to main.
- Step 3 built (29 Nov): lit clock face, Christmas market (big tree, 4 stalls), nativity stable, deer and pines, hills backdrop. Merged to main as the fallback for the new layout.
- **New open-landscape layout (29 Nov), stage 1 blockout** on the branch: ground, sky strip, forest, stream, road, track and the existing models moved into place. Waiting for the owner's OK before stage 2. Do not merge until approved.

## Decisions
- **Scale: zoom 2, chosen on the CRT (29 Nov).** 2 px per world unit, FRAME_W 160. This is the default. `?zoom=3` is kept only to look at detail close up.
- **Camera unchanged:** fixed, 30 degrees up, 45 degrees round, 320x240 base.
- **Facade detail rule.** The camera is at 45 degrees, so a one-voxel wall face is only ~1.4 px wide. Facade details (corner posts, windows, door, wreath) are at least 2 voxels wide, or left out. So: no window frames or mullions, 3x3 bare panes, 3-wide door, 2x2 wreath, 2x2 corner posts. Roof steps are 2 high x 2 deep. Ground cells are 2x2. Small lights (fairy bulbs) may be 1 voxel cubes: a cube is ~2.8 px across.
- **CRT mode: `?crt=1` (29 Nov).** The same 320x240 4:3 picture, stretched to fill a 16:9 output with no side bars; the RF modulator squeezes it back to 4:3. Whole-pixel scales per axis: exact at 1280x720 (4x across, 3x down). At other sizes it uses the largest whole scales that fit. The safe-area guide stretches with the picture. Normal mode is unchanged. `tools/crt-check.js` checks that a 1280x720 CRT shot squeezed to 960x720 matches normal mode pixel for pixel.
- **Open landscape, no floating island, no hills backdrop (29 Nov).** Replaces the 88x88 island and the hills ridge.
  - Ground runs past the left, right and bottom of the screen, widescreen included (covered out to 21:9). It is one coarse heightfield of 2x2x2 voxels: flat snow, a carved frozen stream, the road and the square painted in, and a few low rises.
  - A sky strip about 20% high at the top: the ground ends at screen height 35 (of 60), edged by an irregular distant treeline. The treeline is unlit and tinted from the sky, and dips behind the church so the spire stands clear against the sky.
  - Everything of interest inside the 4:3 safe area.
  - Things are placed by screen position (`G(sx, sy)` in `src/village.js`), so the layout can be read and moved in screen terms.
- **Layout zones.**
  - Left: pine forest, running on past the frame edge. Deer at its edge, each in its own patch of open snow. A cabin in a clearing.
  - Middle: a looser town. The church (spire against the sky), 4 houses, and the market square with room around it.
  - Right: open rural ground. The frozen stream, the stable on its own low rise with clear snow round it, a lone farmhouse, fences, a few scattered trees.
  - Lower: the railway, edge to edge.
- **Railway (29 Nov).**
  - Straight, flat, across the lower part of the screen (screen height -37), so the train is seen side-on. It never comes near the market.
  - No rails, as decided before: gravel bed and sleepers.
  - A small halt left of centre (platform and shelter behind the track), a girder bridge over the stream, and a level crossing where the road meets it.
  - Timetable: the train arrives from off screen, slows, stops at the halt for 9 s, leaves, then there's a quiet gap of 20-45 s. About 3 runs in 10 come from the other direction.
  - The train casts no shadow (shadows are only redrawn every 0.5 s).
- **Square:** no well or fountain. The market: a big lit tree in the middle, 4 stalls on the two back edges, lamps on the square's left and right corners as seen on screen (so nothing lines up in front of the church door or the tree).
- **Church clock lit at night (29 Nov).** 4x4 faces on the two tower faces the camera sees, gold by day and pale lit at night, plus dimly lit belfry openings.
- **Lights.**
  - Windows are emissive with a stepped warm glow on the snow in front, instead of a real light per window.
  - Real point lights: 4 (the 2 square lamps, the tree, the stable lantern). No more: each one costs every lit pixel.
  - Street lamps and the halt lamp get a glow pool instead.
- **Night reads in black and white.** The moon stands nearly overhead, and the night hemisphere ground colour is very dark, so snow is lit fully and walls only glancingly.
- **Draw-call budget.**
  - The ground is one mesh, all other static voxels one mesh, and each house one mesh. Track parts are one merged mesh.
  - Windows, glow pools, bulbs, smoke, sleepers and each of the 3 forest tree shapes are one instanced mesh each. The forest uses 3 reused tree shapes built from a few boxes each.
  - The shadow map is 1024 and covers the whole visible ground, redrawn every 15 frames.
  - Blockout: 38 draw calls (27 on frames without the shadow pass), ~287k triangles across both passes, 4 point lights. A 1-hour simulated run settles at ~16.7 MB heap with no growth in objects.
- **`?debug=1`:** an overlay with frame rate, draw calls (with and without the shadow pass), triangles, JS heap, geometries and textures, time running, time of day and train state.

## Next
- Stage 1 blockout of the new layout: owner to OK it.
- Stage 2 (after the OK):
  - Tree brighter than the snow under it at night in black and white.
  - Stable with a back wall, warm lit inside, figures as silhouettes.
  - Refine the placement of everything in the blockout.
- By 18 Dec: overnight run test, live on Vercel.
- Parked extras: villagers, skating pond, sleigh, quiet sound (off by default).

## To check
- Houses at zoom 2 are ~34 px wide on the 320 base. Recheck in the new layout on the CRT.
- Triangle count rose with the forest and the wider ground. Check the frame rate on the TV with `?debug=1`.
- Not yet tested over hours of running on real hardware.
