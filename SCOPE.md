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
- Curved railway, halt at its low point, quiet foreground (30 Nov). **Approved**, carriage stepping kept as is. Pond given a defined edge, foreground fence dropped, pine moved off the platform. Merged to main.
- Deer animation and burn-in drift (30 Nov), on branch `claude/deer-drift`. Waiting for the owner's OK before merging.
- Travel test (1 Dec), on branch `claude/travel-test` (built on `claude/deer-drift`). Rough. Waiting for the owner's OK before merging.

## Decisions
- **v1.0 approved for the website (2 Dec).** Locked at `c5f4ce2` (branch `release/v1.0`; tags can't be pushed from the cloud session). The owner's overnight test passed on a pre-deer build: 9h16m, 30 fps, 19.6 MB, longer than the 6-hour maximum.
- **Scale: zoom 2, chosen on the CRT (29 Nov).** 2 px per world unit, FRAME_W 160. This is the default. `?zoom=3` is kept only to look at detail close up.
- **Camera unchanged:** fixed, 30 degrees up, 45 degrees round, 320x240 base.
- **Facade detail rule.** The camera is at 45 degrees, so a one-voxel wall face is only ~1.4 px wide. Facade details (corner posts, windows, door, wreath) are at least 2 voxels wide, or left out. So: no window frames or mullions, 3x3 bare panes, 3-wide door, 2x2 wreath, 2x2 corner posts. Roof steps are 2 high x 2 deep. Ground cells are 2x2. Small lights (fairy bulbs) may be 1 voxel cubes: a cube is ~2.8 px across.
- **CRT stretch: `?crt=1` or the C key (29-30 Nov).** The same 320x240 4:3 picture, stretched for the RF modulator, which squeezes it back to 4:3. The C key (and a "C: CRT stretch" button) switches it on and off live: no reload, the time of day carries on, and the address gains or loses `?crt=1` so a reload keeps it.
- **CRT shape rule (30 Nov):** in CRT mode the picture fills the largest 16:9 area of the window, centred, so each source pixel is 4:3 wider than tall and squeezes back to square. Correct shape comes before even pixels. 1280x720 is exact (4x across, 3x down); 1920x1080 is 6x by 4.5x (rows alternate 4 and 5 px), where it used to be 6x by 4x (a 1.5 stretch, wrong). The safe-area guide stretches with the picture. Normal mode is unchanged. `tools/crt-check.js` checks both sizes and the C key: at both, squeezed to 4:3, all 76,800 source pixels match normal mode.
- **Open landscape, no floating island, no hills backdrop (29 Nov). Layout approved (29 Nov).**
  - Snow ground runs past every screen edge, widescreen included (covered out to 21:9). It is one heightfield of 2x1x2 voxels: flat snow, a carved frozen stream, the road and the square painted in, and broad low rises. The 1-unit steps are shaded almost like flat snow, so the rises have no outline.
  - Everything of interest sits inside the 4:3 safe area.
  - Things are placed by screen position (`G(sx, sy)` in `src/village.js`).
- **No sky (29 Nov).** The sky strip, distant treeline and stars are gone. The snow fills the whole screen, with a few trees scattered across the top so it isn't blank. None stand behind the spire, which reads dark against the snow. The day/dusk/night colour shift stays, through the lighting on the ground.
- **Layout zones.**
  - Left: pine forest, thinner with a ragged edge and mixed heights (4 tree shapes), running on past the frame edge. A cabin sits in a clear opening. 3 deer at the edge, apart from each other and well above the track (animated, see below). The railway comes out of the forest low on the left.
  - Middle: the town. The church (spire against the snow), 4 houses, and the market square with room around it.
  - Right: the stable on its own broad rise, nothing in front of it. A farmhouse with a fenced field behind the stable, and a few trees.
  - Foreground, below the track: quiet, low detail only. 3 small pines (kept clear of the halt platform) and a small frozen pond: a clear oval of light ice with a darker rim, 1 deep. No fence there (there's no room for one inside the safe area without crowding the platform). Nothing brighter or busier than the market, and nothing crossing the track, road or stream.
  - The market is the centre of the picture: the square sits at the middle of the frame, with the track's dip framing it from below.
- **Stream position (29-30 Nov):** near the right edge of the safe area, as a smooth curve swinging between sx 51 and 59 (about two gentle bends over the screen height), so it reads as water, not a stripe. It's ~7 screen units wide, so the far bank stays inside sx 64 even at full burn-in drift (the bends were narrowed from +-5.5 to +-4 for that). The curve bows away from the farmhouse, passes to the right of the stable (never in front of it) and crosses the track at sx 55 under the bridge. It is 10 units wide in the world and 3 deep. The ice is darker and bluer than the road. A few trees stand beyond it, seen on 16:9.
- **Fences:** posts and rails sit on the ground, and are skipped wherever they would cross the railway, road or stream.
- **Curved railway (30 Nov).** Replaces the straight track.
  - A shallow S-curve on level ground, defined as screen height against screen x (`trackSy` in `src/village.js`). Level and horizontal beyond |sx| 100, at sy -24 on the left and -22 on the right, so it runs on off both screen edges (a later train journey can continue from there). It comes out of the forest low on the left, dips to sy -42 at sx 4 in front of the market, and climbs gently to the right, over the stream on the bridge. Smooth blends, steepest at about sx 52 (~0.31 screen units down per unit across).
  - Everything on the line is placed by arc length along a sampled centre line: the bed and platform are short segments that follow the curve; sleepers, bridge parts, the crossing and each carriage turn to the local direction.
  - No rails: gravel bed and sleepers.
  - Level crossing with the road at sx -32, left of the halt, so a train standing at the halt never blocks it.
  - Girder bridge over the stream at sx 55 (track at sy ~-31 there): stone abutments down to the ice, two deep iron girders, uprights and a top rail on the near one. The stream's curve is anchored to cross there.
  - Carriages step on the steeper parts: at 320x240 a slightly tilted straight edge (the cream stripe, the roof line) can only step 1 px at a time. Level near the halt, they're clean. **Decided (30 Nov): keep the stepping.**
- **Halt position (30 Nov):** at the curve's low point, centred at sx 4, inside the safe area. The platform follows the curve on the near side of the track, low, with a cream edge line, from 20 units left to 24 right of the halt. The shelter sits just past where the train's front stops, so it shows with a train in; the nameboard is at the left end. It reads with and without a train.
- **Timetable:** the train arrives from off screen, slows, stops at the halt for 9 s, leaves, then there's a quiet gap of 20-45 s. About 3 runs in 10 come from the other direction. The train casts no shadow.
- **Square:** no well or fountain. The market: a big lit tree in the middle, 4 stalls on the two back edges, soft lamps on the square's left and right corners as seen on screen. The lamp behind the market was removed so the church door is clear.
- **Market tree (30 Nov): dark green, distinct bright bulbs and star.** The night glow added on 29 Nov washed it out, so it was removed. The tree keeps its dark green, has little snow on its rim, and its bulbs are spread evenly round each tier: every 2nd rim cell on the wide lower tiers, sparser at the top. Each reads on its own. The bulb colours are light tints; this applies to all fairy lights. No glow pool at its foot. Its real light stands out in the square, lighting the cobbles rather than the needles; the corner lamps and stall glows are soft. It's the brightest focal point through its bulbs and star, and reads as a dark shape against the snow.
- **Stable (29 Nov).** A gabled shed, not a gate: full back and side walls, an open front with a lintel, a straw floor. The back wall's inside face glows a deep warm orange at night, so the figures and manger (near-black) read as silhouettes. Lantern and star. Its glow on the snow and its real light are soft (30 Nov), so the tree stays clearly the brightest focal point.
- **Deer animation (30 Nov).** Each of the 3 deer grazes (head down), lifts its head, looks round (the head turns about 43 degrees left and right in fixed steps, so it reads and doesn't shimmer), and now and then walks a few steps and stops, each on its own random timing.
  - Walking is along the world axes only, so the voxels stay crisp. The legs alternate between standing and striding poses every 0.28 s, at 1.6 units a second.
  - Each deer stays within 2.5 units of its home, inside its own patch of open snow at the forest edge. The patches are far above the track and apart from each other, so the deer never cross the track and stay separate shapes. They're inside the safe area even at full drift.
  - Built from shared pose parts (body, standing legs, striding legs, head up, head down, antlers up and down for the stag), one instanced mesh each with one instance per deer: 7 draw calls, all matrices preallocated, no per-frame allocations. Unused parts are hidden with a zero-scale matrix. Deer cast no shadow (shadows redraw at 2 Hz, too slow for movement).
- **Burn-in drift (30 Nov).** The whole view wanders very slowly: +-3 base pixels across and +-2 up and down, on two slow cycles (7 and 9 minutes), so it moves 1 pixel about every 20-40 s (about 50 one-pixel moves in 20 minutes). The camera frustum shifts by whole render pixels, so the picture moves by whole pixels and nothing shimmers. Everything important stays inside the safe area at the extremes (checked: stream, cabin, deer, church, halt). `?drift=0` holds it still. Applies in every mode, CRT included.
- **Buttons and cursor hide (30 Nov)** 3 s after the last mouse, touch, wheel or key input, in every mode. Going idle also drops focus from a clicked button, which used to keep the bar showing.
- **Window glow joins its window (29 Nov).** Each front window lights the wall below it, and a half-disc glow on the snow starts right at the wall. No snow is banked under windows.
- **Church clock lit at night (29 Nov).** 4x4 faces on the two tower faces the camera sees, gold by day and pale lit at night, plus dimly lit belfry openings.
- **Lights.**
  - Windows are emissive with a stepped warm glow on the snow in front, instead of a real light per window.
  - Real point lights: 4 (the 2 square lamps, the tree, the stable lantern). No more: each one costs every lit pixel. The square lamps and the tree light are kept soft.
  - Street lamps and the halt lamp get a glow pool instead.
- **Colour project; black and white is no longer a check (3 Dec).** The look is judged in colour, in normal and CRT mode at 4:3. The B key stays. Earlier black-and-white measurements are history, not requirements. Night lighting: the moon stands nearly overhead and the night hemisphere ground colour is very dark, so snow is lit fully and walls only glancingly.
- **Draw-call budget.**
  - The ground is one mesh, all other static voxels one mesh, and each house one mesh. Track parts are one merged mesh.
  - Windows, glow pools, bulbs, smoke, sleepers and each of the 4 tree shapes are one instanced mesh each. The trees are 4 reused shapes built from a few boxes each.
  - The shadow map is 1024 and covers the whole visible ground, redrawn every 15 frames.
  - With the deer animation: 35 draw calls on a plain frame with the train in, 48 on a shadow frame (the 7 deer parts). ~226k triangles on a plain frame. 4 point lights. A 1-hour simulated run settles at ~19.8 MB heap with no growth in objects.
- **`?debug=1`:** an overlay with frame rate, draw calls (with and without the shadow pass), triangles, JS heap, geometries and textures, time running, time of day and train state.

## Next
- **Travel test, deadline 7 Dec (1 Dec).** Rough proof that the train journey can work: see Other scenes. Owner to watch a full loop.
- Owner to look at the deer animation and burn-in drift on `claude/deer-drift`; then merge.
- **CRT sessions run 6 hours at most (1 Dec).** No overnight running, so no overnight fade-out is needed. The long-run test is a 6-hour run on the real TV: `?debug=1`, with `?crt=1` through the modulator; note frame rate, memory and running time at the end. Needed by 18 Dec.
- Live on Vercel by 18 Dec: `main` deploys. Check the deployed build after each merge.
- **The website will embed the page (1 Dec).** It must work inside an iframe: sizing from the iframe's own window, keys only once the frame has focus, fullscreen and wake lock may be refused by the embedding page. Not yet tested embedded.
- **Extras stay parked until the 6-hour test passes on real hardware (30 Nov):** villagers, skating pond, sleigh, quiet sound (off by default). The train journey is under Other scenes.

## Other scenes
- **Train journey: travel test built (1 Dec), rough; deadline 7 Dec.** Now and then (1 in 4 departures to the right) or on demand with the J key, the train leaves the village halt to the right and the view follows it.
  - Same camera angle, gliding sideways. The whole scene slides under the fixed camera in whole render pixels (0 or 1 px a frame, rarely 2), so nothing shimmers and the snow, sun and shadows stay centred.
  - Route (screen x): the village (0) -> dense woods (170-570) -> an empty placeholder scene with a halt at 670, where the train stops 9 s -> dense woods (770-1170) -> the village again at 1340, arriving from the left; the train stops at the halt there. Then everything shifts back by 1340 in one frame (nothing visible changes) and the normal timetable carries on.
  - The track is one unbroken line: the village's S-curve, level through the woods, easing from the right-hand level to the left-hand level out of sight in the second woods.
  - Only what's near the screen is loaded: the trip is built in 100-unit chunks (track, dense or sparse trees, the halt) when within 290 units of the view, one chunk a frame, and disposed beyond 360. The village is hidden while off screen (its lights stay, so no shader recompiles) and is moved ahead to wait one loop on while the view is in the placeholder scene, out of sight.
  - Shadows redraw every 15 frames, as always. During a trip the sun's shadow frustum slides with the scenery (a shift per frame, no redraw), centred on a coarse grid of shadow texels aligned to the village, and is redrawn when that grid step changes or the sun has moved on. Shadows stay glued to what casts them, and the village arriving one loop on gets the same texels as at home. Burn-in drift and CRT mode work during trips.
  - **Polish round (3 Dec).**
    - **Tree overlap fix.** Each tier's snow band used to share its footprint and height with the bottom of the tier above, so their faces were coplanar and z-fought (flicker). The band now sits on its tier's top ring, 0.5 wider each side than the tier above, 1 high: no shared planes. Heights unchanged; the village's trees get the same fix.
    - **Pine snow in patches (3 Dec, trees round).** The full ring looked mechanical, so each tier's ring is broken into runs of 2-5 cells (never under 2 units), with gaps. The tree material hides a patch unless `fract(r + seed) < cover * factor`: r is drawn per patch (the two visible sides don't mirror), the seed comes from the instance's position (the same on every load), cover is higher near the top (0.85 on the second tier from the top down to 0.35 on the bottom), and the factor is drawn per tree and tier, so some tiers come out nearly bare (about 1 in 5). The top cap is always snow. Instances are also turned in 90 degree steps by position. So every tree of a size can differ (many more than 2 variants), with no extra draw calls. Patches don't overlap or share planes and have no bottom face and no face turned to the tree. Applies to the village and the woods.
    - **Falling snow in world space.** Flakes are held as world-space (u along the screen x axis, v across) and slide with the scenery at the same rate during a trip, wrapping in u over a block wider than 21:9 so cover stays even; 1500 flakes, spread evenly (before, density thinned toward the screen sides). The view's position is not reset at the loop end, so the shift home moves no flake.
    - **Thinner woods with clearings.** About a third fewer pines (1035 against 1541 over both stretches), kept by a slow value noise so they come in uneven clumps, plus two open clearings in each stretch. Snow shows through, so the train stands out at night. Same length of woods. The scene round the halt is as before.
    - **Dead tree stands (reworked 3 Dec).** Four bare shapes of different heights (about 13 to 26 units): a tall bare spruce, a jogged and broken medium one, a short one whose trunk forks at once, and a tall slim one with a Y at the crown. Dark trunk 2x2; limbs are long staircases that climb up and out (1.5 across and 1 up per step, or steeper), with forks that leave a limb part-way along, half a unit to one side so no faces are shared; nothing under 1 voxel (~2.8 px); no snow. One stand in each stretch (screen x 320 and 920, as before): about 12 trees each, placed by dart throwing so no two silhouettes overlap (15 x 18 unit exclusion), mostly above the line, with the odd pine kept clear of them. Instanced like the pines, turned in 90 degree steps, no cast shadows, 4 extra draw calls in the chunk that holds a stand. Not in the village.

## To check
- Houses at zoom 2 are ~34 px wide on the 320 base. Recheck in the new layout on the CRT.
- Frame rate on the owner's machine was 30 fps before stage 2. Stage 2 and the curved railway add ~15% triangles per frame and a few draw calls; check it still holds 30 with `?debug=1`.
- Not yet tested over hours of running on real hardware (6-hour session).
