# Scope

Goal: live by 18 December 2026.

## Status
- Look test done (one house, trees, lamp, snowman, snow, day/night). Approved on a real CRT, 29 Nov.
- Layout step 1 built (29 Nov): bigger tile, cleared square, 3 houses, 2 lamps, URL-switchable zoom. Waiting on the CRT comparison below.

## Decisions
- **Scale: to be decided on the CRT.** The page takes `?zoom=2` (default, FRAME_W 160, 2 px per world unit) or `?zoom=3` (FRAME_W ~107, ~3 px per unit). Same models for both; at zoom 3 the tile edges are cropped. Key Z switches between them, keeping the time of day. The tile is 96x96 voxels, sized for the zoom 2 layout.
- **Facade detail rule.** The camera is at 45 degrees, so at zoom 2 a one-voxel wall face is only ~1.4 px wide. Facade details (corner posts, windows, door, wreath) are at least 2 voxels wide, or left out. So: no window frames or mullions, 3x3 bare panes, 3-wide door, 2x2 wreath, 2x2 corner posts. Roof steps are 2 high x 2 deep. Ground patches are 2x2.
- **Train:** a full loop. Behind the houses at the back and in front along the front edge. It must never cross or cover the market or the big tree. The track ring is reserved at max(|x|,|z|) 40 to 46.
- **Square:** no well or fountain. The square is the Christmas market with the big tree in the middle (0,0). Step 1 has only the cleared square (x,z -14..13); stalls and tree come later.
- **Lights:** windows are emissive with a stepped warm glow on the snow in front, instead of a real light per window. Real point lights are kept to a few (now 2 lamp posts) and listed in `village.js`. Houses get a faint warm emissive at night, driven by their own windows.

## Next
- By 11 Dec: 6-8 houses and a church around a square, window and street lights, snowfall, steam train loop.
- By 16 Dec: snowy hills and forest, deer, Christmas market with a big tree, nativity stable.
- By 18 Dec: overnight run test, live on Vercel.
- If time: villagers, skating pond, sleigh, quiet sound (off by default).

## To check
- Houses will be smaller on screen in the full village. Test detail on the CRT early.
- Not yet tested over hours of running.
