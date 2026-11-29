# Scope

Goal: live by 18 December 2026.

## Status
- Look test done (one house, trees, lamp, snowman, snow, day/night). Approved on a real CRT, 29 Nov.
- Layout step 1 built (29 Nov): cleared square, 3 houses, 2 lamps. Zoom compared on the CRT: zoom 2 chosen.
- Step 1 reviewed and tidied (29 Nov): draw calls cut from 72 to 15, layout re-planned inside the safe area, visual fixes. Not merged to main yet.

## Decisions
- **Scale: zoom 2, chosen on the CRT (29 Nov).** 2 px per world unit, FRAME_W 160. This is the default. `?zoom=3` is kept only to look at detail close up; the layout is not planned for it and is cropped there.
- **Facade detail rule.** The camera is at 45 degrees, so a one-voxel wall face is only ~1.4 px wide. Facade details (corner posts, windows, door, wreath) are at least 2 voxels wide, or left out. So: no window frames or mullions, 3x3 bare panes, 3-wide door, 2x2 wreath, 2x2 corner posts. Roof steps are 2 high x 2 deep. Ground patches are 2x2. Small lights (fairy bulbs) may be 1 voxel cubes: a cube is ~2.8 px across.
- **Layout (all inside the 80% safe area at zoom 2).** Tile 88x88 voxels (x,z -44..43). Square -14..13. Streets 5 wide along the two back sides of the square. Houses in two back rows facing the square, 4 slots per row (see `HOUSE_SLOTS` in `src/village.js`). Church in the far corner (-35..-21), spire up to ~35 high. Train ring at max(|x|,|z|) 37..41. In front of the square: low things only (station, pond, snowman, small trees), so nothing hides the market. `?plan=1` shows every slot filled, a church block, the track and test cars at its corners.
- **House count.** 8 fit, but only as terraces with 1-2 voxel gaps. 6 fit with room between them. 3 are built.
- **Train:** a full loop. Behind the houses at the back and in front along the front edge. It must never cross or cover the market or the big tree.
- **Square:** no well or fountain. The square is the Christmas market with the big tree in the middle (0,0). Step 1 has only the cleared square; stalls and tree come later.
- **Lights:** windows are emissive with a stepped warm glow on the snow in front, instead of a real light per window. Real point lights are kept to a few (now 2 lamp posts): each one costs every lit pixel. Houses get a faint warm emissive at night, driven by their own windows.
- **Night reads in black and white.** The moon stands nearly overhead and is stronger, and the night hemisphere ground colour is very dark, so snow is lit fully and walls only glancingly. Measured at night: walls ~48-58 grey levels, snow ~78-93.
- **Draw-call budget.** All static scenery goes into one voxel mesh. Each house is one mesh. Windows, glow pools, fairy bulbs, lamp bulbs and smoke are one instanced mesh each. The shadow map is 1024 and redrawn every 15 frames (0.5 s), so moving things such as the train should not rely on cast shadows. Step 1: 15 draw calls (11 on frames without the shadow pass); the 8-house plan: 25.

## Next
- By 11 Dec: 6-8 houses and a church around a square, window and street lights, snowfall, steam train loop.
- By 16 Dec: snowy hills and forest, deer, Christmas market with a big tree, nativity stable.
- By 18 Dec: overnight run test, live on Vercel.
- If time: villagers, skating pond, sleigh, quiet sound (off by default).

## To check
- Houses at zoom 2 are ~34 px wide on the 320 base. Detail approved for step 1 on the CRT; recheck once the rows fill up.
- Not yet tested over hours of running on real hardware. A simulated 2 hours in a headless browser showed no growth in objects and a flat heap (~9 MB).
