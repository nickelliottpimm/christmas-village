# Scope

Goal: live by 18 December 2026.

## Status
- Look test done (one house, trees, lamp, snowman, snow, day/night). Approved on a real CRT, 29 Nov.
- Layout step 1 built (29 Nov): cleared square, 3 houses, 2 lamps. Zoom compared on the CRT: zoom 2 chosen.
- Step 1 reviewed and tidied (29 Nov): draw calls cut from 72 to 15, layout re-planned inside the safe area, visual fixes.
- Step 2 built (29 Nov): 6 houses, church, window and street lights, steam train loop. CRT mode added. Merged to main.
- Step 3 built (29 Nov): lit clock face, Christmas market (big tree, 4 stalls), nativity stable, deer and pines, hills backdrop. Merged to main as the fallback for the new layout.
- New open-landscape layout (29 Nov): stage 1 blockout built, **layout approved by the owner** with changes.
- Stage 2 built (29 Nov): no sky, stream and halt moved, fences, forest, rises, bridge, window glow, deer, tree and stable fixes.
- Stage 2 fixes (30 Nov): tree kept dark green with distinct bulbs; stream given gentle bends. Merged to main (30 Nov), so Vercel shows the new layout.
- CRT button and shape fix, more tree bulbs, softer stable glow (30 Nov). Merged to main.

## Decisions
- **Scale: zoom 2, chosen on the CRT (29 Nov).** 2 px per world unit, FRAME_W 160. This is the default. `?zoom=3` is kept only to look at detail close up.
- **Camera unchanged:** fixed, 30 degrees up, 45 degrees round, 320x240 base.
- **Facade detail rule.** The camera is at 45 degrees, so a one-voxel wall face is only ~1.4 px wide. Facade details (corner posts, windows, door, wreath) are at least 2 voxels wide, or left out. So: no window frames or mullions, 3x3 bare panes, 3-wide door, 2x2 wreath, 2x2 corner posts. Roof steps are 2 high x 2 deep. Ground cells are 2x2. Small lights (fairy bulbs) may be 1 voxel cubes: a cube is ~2.8 px across.
- **CRT stretch: `?crt=1` or the C key (29-30 Nov).** The same 320x240 4:3 picture, stretched for the RF modulator, which squeezes it back to 4:3. The C key (and a "C: CRT stretch" button) switches it on and off live: no reload, the time of day carries on, and the address gains or loses `?crt=1` so a reload keeps it.
- **CRT shape rule (30 Nov):** in CRT mode the picture fills the largest 16:9 area of the window, centred, so each source pixel is 4:3 wider than tall and squeezes back to square. Correct shape comes before even pixels. 1280x720 is exact (4x across, 3x down); 1920x1080 is 6x by 4.5x (rows alternate 4 and 5 px), where it used to be 6x by 4x (a 1.5 stretch, wrong). The safe-area guide stretches with the picture. Normal mode is unchanged. `tools/crt-check.js` checks both sizes and the C key: at both, squeezed to 4:3, all 76,800 source pixels match normal mode.
- **Open landscape, no floating island, no hills backdrop (29 Nov). Layout approved (29 Nov).**
  - Snow ground runs past every screen edge, widescreen included (covered out to 21:9). It is one heightfield of 2x1x2 voxels: flat snow, a carved frozen stream, the road and the square painted in, and broad low rises. The 1-unit steps are shaded almost like flat snow, so the rises have no outline.
  - Everything of interest sits inside the 4:3 safe area.
  - Things are placed by screen position (`G(sx, sy)` in `src/village.js`).
- **No sky (29 Nov).** The sky strip, distant treeline and stars are gone. The snow fills the whole screen, with a few trees scattered across the top so it isn't blank. None stand behind the spire, which reads dark against the snow in black and white (measured: spire ~106 grey levels against ~179 snow by day, ~49 against ~94 at night). The day/dusk/night colour shift stays, through the lighting on the ground.
- **Layout zones.**
  - Left: pine forest, thinner with a ragged edge and mixed heights (4 tree shapes), running on past the frame edge. A cabin sits in a clear opening. 3 deer at the edge, apart from each other and well above the track.
  - Middle: the town. The church (spire against the snow), 4 houses, and the market square with room around it.
  - Right: the stable on its own broad rise, nothing in front of it. A farmhouse with a fenced field behind the stable, and a few trees.
- **Stream position (29-30 Nov):** near the right edge of the safe area, as a smooth curve swinging between sx 49.5 and 60.5 (about two gentle bends over the screen height), so it reads as water, not a stripe. It's ~7 screen units wide, so the far bank stays inside sx 64. The curve bows away from the farmhouse, passes to the right of the stable (never in front of it) and crosses the track at sx 55 under the bridge. It is 10 units wide in the world and 3 deep. The ice is darker and bluer than the road. A few trees stand beyond it, seen on 16:9.
- **Fences:** posts and rails sit on the ground, and are skipped wherever they would cross the railway, road or stream.
- **Railway.**
  - Straight, flat, across the lower part of the screen (sy -37), edge to edge; the train is seen side-on. No rails: gravel bed and sleepers.
  - Level crossing with the road at sx -12.
  - Girder bridge over the stream at sx 55: stone abutments down to the ice, two deep iron girders, uprights and a top rail on the near one.
- **Halt position (29 Nov):** right of centre, platform from sx -5 to 39 (centre 17), low and on the near side of the track. A shelter sits at sx ~42, just past where the train's front stops, so it shows with a train in. A nameboard is at the left end. It reads with and without a train, and sits inside the safe area, clear of the forest, the road crossing and the bridge.
- **Timetable:** the train arrives from off screen, slows, stops at the halt for 9 s, leaves, then there's a quiet gap of 20-45 s. About 3 runs in 10 come from the other direction. The train casts no shadow.
- **Square:** no well or fountain. The market: a big lit tree in the middle, 4 stalls on the two back edges, soft lamps on the square's left and right corners as seen on screen. The lamp behind the market was removed so the church door is clear.
- **Market tree (30 Nov): dark green, distinct bright bulbs and star.** The night glow added on 29 Nov washed it out, so it was removed. The tree keeps its dark green, has little snow on its rim, and its bulbs are spread evenly round each tier: every 2nd rim cell on the wide lower tiers, sparser at the top. Each reads on its own. The bulb colours are light tints, so they stay bright in black and white too; this applies to all fairy lights. No glow pool at its foot. Its real light stands out in the square, lighting the cobbles rather than the needles; the corner lamps and stall glows are soft. It's the brightest focal point through its bulbs and star, and reads as a dark shape against the snow. Measured in black and white at night (no falling snow): needles median ~38 grey levels against ~77 for the snow under it, and the tree has ~1150 pixels brighter than 180 against ~680 for the stable and its glow.
- **Stable (29 Nov).** A gabled shed, not a gate: full back and side walls, an open front with a lintel, a straw floor. The back wall's inside face glows a deep warm orange at night, so the figures and manger (near-black) read as silhouettes. Lantern and star. Its glow on the snow and its real light are soft (30 Nov), so the tree stays clearly the brightest focal point.
- **Window glow joins its window (29 Nov).** Each front window lights the wall below it, and a half-disc glow on the snow starts right at the wall. No snow is banked under windows.
- **Church clock lit at night (29 Nov).** 4x4 faces on the two tower faces the camera sees, gold by day and pale lit at night, plus dimly lit belfry openings.
- **Lights.**
  - Windows are emissive with a stepped warm glow on the snow in front, instead of a real light per window.
  - Real point lights: 4 (the 2 square lamps, the tree, the stable lantern). No more: each one costs every lit pixel. The square lamps and the tree light are kept soft.
  - Street lamps and the halt lamp get a glow pool instead.
- **Night reads in black and white.** The moon stands nearly overhead, and the night hemisphere ground colour is very dark, so snow is lit fully and walls only glancingly.
- **Draw-call budget.**
  - The ground is one mesh, all other static voxels one mesh, and each house one mesh. Track parts are one merged mesh.
  - Windows, glow pools, bulbs, smoke, sleepers and each of the 3 forest tree shapes are one instanced mesh each. The forest uses 3 reused tree shapes built from a few boxes each.
  - The shadow map is 1024 and covers the whole visible ground, redrawn every 15 frames.
  - Stage 2: 24-28 draw calls on plain frames (train hidden or shown) and 37-41 on shadow frames. ~222k triangles on a plain frame, ~300k on a shadow frame. 4 point lights. A 1-hour simulated run settles at ~19.3 MB heap with no growth in objects.
- **`?debug=1`:** an overlay with frame rate, draw calls (with and without the shadow pass), triangles, JS heap, geometries and textures, time running, time of day and train state.

## Next
- Stage 2 of the new layout: owner to OK it.
- By 18 Dec: overnight run test, live on Vercel.
- **Extras stay parked until the overnight test passes on real hardware (30 Nov):** villagers, skating pond, sleigh, quiet sound (off by default).

## To check
- Houses at zoom 2 are ~34 px wide on the 320 base. Recheck in the new layout on the CRT.
- Frame rate on the owner's machine was 30 fps before stage 2. Stage 2 adds ~12% triangles per plain frame and 1-3 draw calls; check it still holds 30 with `?debug=1`.
- Not yet tested over hours of running on real hardware.
