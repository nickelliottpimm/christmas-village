# Scope

Goal: live by 18 December 2026.

## Status
- Look test done (one house, trees, lamp, snowman, snow, day/night). Approved on a real CRT, 29 Nov.
- Layout step 1 built (29 Nov): cleared square, 3 houses, 2 lamps. Zoom compared on the CRT: zoom 2 chosen.
- Step 1 reviewed and tidied (29 Nov): draw calls cut from 72 to 15, layout re-planned inside the safe area, visual fixes.
- Step 2 built (29 Nov): 6 houses, church, window and street lights, steam train loop. CRT mode added. Merged to main.
- Step 3 built (29 Nov): lit clock face, Christmas market (big tree, 4 stalls), nativity stable, deer and pines, hills backdrop. Not merged to main yet.

## Decisions
- **Scale: zoom 2, chosen on the CRT (29 Nov).** 2 px per world unit, FRAME_W 160. This is the default. `?zoom=3` is kept only to look at detail close up; the layout is not planned for it and is cropped there.
- **Facade detail rule.** The camera is at 45 degrees, so a one-voxel wall face is only ~1.4 px wide. Facade details (corner posts, windows, door, wreath) are at least 2 voxels wide, or left out. So: no window frames or mullions, 3x3 bare panes, 3-wide door, 2x2 wreath, 2x2 corner posts. Roof steps are 2 high x 2 deep. Ground patches are 2x2. Small lights (fairy bulbs) may be 1 voxel cubes: a cube is ~2.8 px across.
- **CRT mode: `?crt=1` (29 Nov).** The same 320x240 4:3 picture, stretched to fill a 16:9 output with no side bars; the RF modulator squeezes it back to 4:3. Whole-pixel scales per axis: exact at 1280x720 (4x across, 3x down). At other sizes it uses the largest whole scales that fit, so e.g. 1920x1080 gets 6x by 4x with bars top and bottom. The safe-area guide stretches with the picture. Normal mode is unchanged. `tools/crt-check.js` checks that a 1280x720 CRT shot squeezed to 960x720 matches normal mode pixel for pixel (last run: 0 pixels differ).
- **Layout (all inside the 80% safe area at zoom 2).** Tile 88x88 voxels (x,z -44..43). Square -14..13. Streets 5 wide along the two back sides of the square. Houses in two back rows facing the square. Church in the far corner (-34..-21): nave in front, tower behind, spire top at y 33. Track: rounded square, centreline 39 out, bed 5 wide. In front of the square: low things only (snowman, small trees, later the station), so nothing hides the market.
- **6 houses, with clear gaps (29 Nov).** Three per row, 12 or 14 wide, 4-voxel gaps with a street lamp in each. The first house in each row starts at -12, so the church stands clear. 8-house terraces were rejected.
- **Track: no rails, decided (29 Nov).** Sleepers and gravel only.
- **Train:** a full loop. Behind the houses at the back and in front along the front edge. It must never cross or cover the market or the big tree. Built: a locomotive and 3 carriages, one loop in ~50 s. On the front straights the top of the train stays ~10 world units (~21 px) below the square's front edge on screen, so it cannot cover the market. The track has sleepers but no rails (rails would be 1 voxel wide). The train casts no shadow (shadows are only redrawn every 0.5 s). Carriage windows and the headlamp light up with the street lamps.
- **Square:** no well or fountain. The square is the Christmas market: a big lit tree in the middle (0,0), the brightest thing at night, top at y 20 so on screen it stays below the church door and far below the spire. 4 stalls on the two back edges of the square; the back corner stays open so the view of the church door is clear.
- **Square lamps moved (29 Nov)** to the square's left and right corners as seen on screen (-13,11 and 11,-13), so nothing lines up in front of the church door or the tree.
- **Church clock lit at night (29 Nov).** 4x4 faces on the two tower faces the camera sees, gold by day and pale lit at night, plus dimly lit belfry openings. Measured in black and white at night: clock ~242 grey levels against ~19 for the sky beside the spire.
- **Hills are a backdrop, not part of the tile (29 Nov).** A ridge just beyond the track on the two back sides (x or z -62..-55), shaped from a target outline on screen: low behind the church so the spire stands clear against the sky, rising toward the sides. Unlit and coloured from the sky each frame (a little lighter by day, barely at night), so they stay low contrast in colour and in black and white. Coarse 2x2x2 voxels.
- **Front of the square.** Front left: 3 dark deer in a staggered line, pale rump patches, with pines at either end. Front right: the nativity stable, open front facing the camera, Mary, Joseph and the manger inside, lantern and star, warm glow. Front corner: the snowman, off the tree's line, with snow behind it.
- **Lights:** windows are emissive with a stepped warm glow on the snow in front, instead of a real light per window. Real point lights are kept to a few: 4 now (the 2 square lamps, the tree, the stable lantern). Each one costs every lit pixel; don't add more without a reason. Street lamps (4 in the gaps between houses, 1 by the church) get a glow pool on the snow instead. Houses get a faint warm emissive at night, driven by their own windows.
- **Night reads in black and white.** The moon stands nearly overhead and is stronger, and the night hemisphere ground colour is very dark, so snow is lit fully and walls only glancingly. Measured at night: walls ~48-58 grey levels, snow ~78-93.
- **Draw-call budget.** All static scenery goes into one voxel mesh. Each house is one mesh. Windows, glow pools, fairy bulbs, lamp bulbs and smoke are one instanced mesh each. The shadow map is 1024 and redrawn every 15 frames (0.5 s), so moving things such as the train should not rely on cast shadows. Step 3: 28 draw calls (21 on frames without the shadow pass), 4 point lights. A 3-hour simulated run settles at ~12.6 MB heap with no growth in objects.

## Next
- By 11 Dec: 6-8 houses and a church around a square, window and street lights, snowfall, steam train loop.
- By 16 Dec: snowy hills and forest, deer, Christmas market with a big tree, nativity stable.
- By 18 Dec: overnight run test, live on Vercel.
- If time: villagers, skating pond, sleigh, quiet sound (off by default).

## To check
- Houses at zoom 2 are ~34 px wide on the 320 base. Detail approved for step 1 on the CRT; recheck with all 6, the church and the train.
- Not yet tested over hours of running on real hardware. A simulated 2 hours in a headless browser showed no growth in objects and a flat heap (~9 MB).
