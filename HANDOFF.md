# Handoff

Branch: `claude/awesome-mendel-8cir66` (pushed, **not merged to main**, as asked). `main` still has only the repo move.

This session: review and tidy-up of step 1 after zoom 2 was chosen on the CRT. No new village features.

## Screenshots (`handoff/`, all zoom 2, 3x the 320x240 base)
- `day.png`, `dusk.png`, `night.png`, `bw-day.png`, `bw-night.png`: step 1 as built.
- `safe.png`: the safe-area guide on. The whole tile is inside it.
- `plan-day.png`, `plan-night.png`, `plan-bw-night.png`: `?plan=1` with all 8 house slots filled, a church block, the track ring and test train cars at its three outer corners. These are stand-ins for checking fit, not designs.

## 1. Foundation review: found, fixed, measured

Measured in headless Chromium with software GL (`tools/soak.js`). Draw calls, triangles and memory are real numbers. Frame times are not: the software renderer says nothing about a TV's GPU.

| | Before | After |
|---|---|---|
| Draw calls, frame with shadow pass | 72 | 15 |
| Draw calls, other frames | 72 (shadows every frame) | 11 |
| Draw calls, 8 houses + church + track (`?plan=1`) | ~150 (estimated: ~16 per house) | 25 |
| Shadow map | 2048, redrawn every frame | 1024, redrawn every 15 frames (0.5 s) |
| Triangles (both passes) | 123k | 105k |
| Point lights | 2 | 2 |
| JS per simulation step | 0.042 ms | 0.027 ms |
| Heap after 2 simulated hours | (30 min: 9.7 → 10.0 MB) | 8.85 → 8.98 MB, flat for the last 20 min |
| Geometries / textures / shaders | constant | constant (11 / 3 / 8) |

Fixed:
- **Draw calls grew with every object.** Every window pane, glow pool, fairy bulb, pine, lamp part and smoke puff was its own mesh, so the full village would have reached a few hundred calls a frame. Now all static scenery (ground, streets, pines, lamp posts, snowman) is one mesh, each house is one mesh (it needs its own night glow), and windows, pools, fairy bulbs, lamp bulbs and all smoke are one instanced mesh each. Smoke keeps its per-puff fade through a small shader addition.
- **Shadow cost.** The 2048 map was 4x the pixels needed (the 1024 map is still ~3 texels per screen pixel) and was redrawn every frame although the sun barely moves. Shadows now update every half second. Side effect: anything that moves fast should not rely on cast shadows (noted in SCOPE for the train). With T (fast time) on, shadows visibly step.
- **Per-frame garbage.** A closure was allocated per house per frame; replaced with plain loops. Nothing else allocates per frame.
- **Lost GL context.** TV browsers can drop the GL context after hours. The page now reloads itself if that happens. Everything is generated in code, so a reload is safe.

Can't measure here:
- Real frame rate and GPU load on the TV or any weak device.
- Real overnight memory. The soak is 2 simulated hours run fast in one page; it can't see driver-side or GPU memory. The SCOPE overnight test on real hardware is still needed.
- 50 Hz displays: the 30 fps cap gives 25 fps there. Fine for this scene, but not tested.

## 2. Zoom and layout
- **Zoom 2 is the default.** The Z key and button are gone. `?zoom=3` still works for close inspection only; it crops the new layout.
- **Re-planned to fit the safe area.** The tile shrank from 96 to 88 voxels, so the whole floating island sits inside the 80% safe area. Checked by projecting the extremes (tile corners, track corners with a car, church spire) and in `safe.png` and `plan-*.png`.
- Layout: square in the middle, streets along its two back sides, two rows of house slots behind the streets facing the square, church in the far corner (spire can go to ~35 high), train ring at 37..41 around everything. Low things only in front of the square, so nothing hides the market. Details are in SCOPE.md and at the top of `src/village.js`.
- **How many houses fit: 8**, but only as terraces with 1-2 voxel gaps (see `plan-day.png`). **6** if you want space between houses. The three built houses moved into slots R2, R3 and L2.

## 3. Visual fixes
- **Less falling snow:** 1000 to 500 flakes, half the previous density.
- **Lamp posts:** now a slim 2x2 column with a 2x2 glowing head and small cap (was a 4x4 lantern, two plates). By day the glass is pale grey, so the head reads apart from the post.
- **Fairy lights:** 1-voxel bulbs every 3 voxels (were 2x2x2 every 4). A 1-voxel cube is ~2.8 px across, so still within the 2 px rule.
- **Snowman:** two rounded balls (7 and 5 wide), 3x3 head, red scarf with a hanging end, black hat, carrot nose on the face the camera sees. Moved to the front-left, clear of the square and of a pine that was hiding it.
- **Houses vs snow at night in B&W:** the moon now stands nearly overhead and is stronger, and the night fill light from below is much darker. Snow gets full light, walls only glancing light. Measured in `bw-night.png`: walls ~48-58 grey levels, snow ~78-93 (it was ~50-58 against ~70-80). Roof eaves are now left bare in the roof colour so the roof edge reads against the snow by day too.

## Left alone
- **Point lights (2).** Fine now. Each extra one costs every lit pixel, so keep the market and stable to one or two more at most.
- **Triangles (~52k per pass).** The mesher removes hidden faces but doesn't merge them, because corner shading is baked per vertex. Fine at this size.
- **Snow buffer upload every frame** (500 points). Small.
- **Sun jump at dawn and dusk.** The light switches from the sun arc to the fixed moon at t 0.25 and 0.76 (as in the look test). With the moon now overhead, shadows change direction more at that moment. It happens in twilight with weak light, but you may notice it on the CRT.
- **House emissive** is one material per house (one draw call each). Merging houses into one mesh would need a per-vertex house index; not worth it for 8.

## Checked
- `npm run build` works. No console errors at day, dusk, night, `?plan=1`, `?zoom=3`, `?time=0.9`, a 1920x1080 viewport, or with every key pressed.
- Screenshots above at zoom 2: day, dusk, night, B&W day and night, safe area, plan view.

## Not checked
- Nothing in this session was seen on the CRT.
- Real-hardware frame rate, GPU memory, overnight run.
- Dusk only at one moment (t 0.745).
- The plan view's stand-in houses, church block and train cars are only for fit; they were not judged for looks.

## Questions for you
1. Houses: 8 as terraces, or 6 with gaps? That decides the slot widths before step 2.
2. On the CRT, is the night now bright enough? The snow is brighter than in the look test (stronger, higher moon); the colours are unchanged.
3. OK to merge this branch into `main` once you've looked?

## Tools
- `NODE_PATH=$(npm root -g) node tools/shots.js . handoff`: these screenshots (after `npm run build`).
- `NODE_PATH=$(npm root -g) node tools/soak.js . 120`: draw calls, memory and a 120-minute simulated run.
