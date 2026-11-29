# Handoff

Branch: `claude/awesome-mendel-8cir66` (pushed, **not merged to main**). `main` still has only the repo move.

## Screenshots (`handoff/`)
- `day.png`, `dusk.png`, `night.png`, `bw-day.png`, `bw-night.png`, `safe.png`: 960x720, which is 3x the 320x240 base, at zoom 2.
- `crt-1280x720.png`: `?crt=1` at night with the safe-area guide, stretched for the modulator.
- The clock is paused and the train placed for each shot, so the only random thing is the falling snow. Day and dusk show the train on the front-left straight and behind the right-hand row; night shows it on the front-right straight.

## What changed
1. **6 houses with clear gaps.** Three per back row, 12 or 14 voxels wide, 4-voxel gaps. Each has a different wall and roof colour; one is dark-wood chalet style. Two have fairy lights. Each row starts at -12, so there's open ground around the church. The `?plan=1` stand-ins are gone now that everything is built.
2. **CRT mode `?crt=1`.**
   - The render stays 320x240. The canvas is scaled 4x across and 3x down at 1280x720, so it fills the screen with no bars.
   - The safe-area guide stretches with it (1024x576 at 1280x720).
   - Other sizes get the largest whole-pixel scale per axis; 1920x1080 is 6x by 4x with bars top and bottom.
   - Normal mode is unchanged.
3. **Snowman.** The hat is now 2x2x2 (was 3x3x3) and set back on a 3-high head, so the face, head and body read white. Scarf and nose stay.
4. **Church** in the far corner.
   - Stone nave with a slate roof, door and round window on the end facing the square, and three tall windows along the side.
   - Tower behind the nave with a gold clock, dark belfry openings and a stepped copper spire with a gold ball. The top is at y 33, inside the safe area.
   - The tower sits 4 voxels in from the track's back corner so the train clears it.
   - A short path and a lamp lead from the door to the street corner.
5. **Window and street lights.**
   - All house and church windows light up one by one at dusk.
   - 5 new street lamps (4 in the gaps between houses, 1 by the church) light up with the glow-pool trick, no real light.
   - Real point lights are still 2, the lamps on the square.
6. **Steam train loop.**
   - Locomotive (green, brass band, red wheels, cab, headlamp) and 3 red-and-cream carriages, about one loop every 50 s.
   - The track is a rounded square, centreline 39 out from the middle, with a gravel bed and timber sleepers. It has no rails, because a rail would be 1 voxel wide and break the 2 px rule.
   - The train runs behind the houses at the back and along the front edge, and steams from its chimney.
   - Carriage windows and the headlamp light up at dusk.
   - It casts no shadow, because shadows are only redrawn every 0.5 s.
   - Draw cost is 4 calls: carriages are one instanced mesh, their windows another.
7. **Tools.**
   - New `tools/crt-check.js`.
   - `tools/shots.js` now pauses the clock and places the train.
   - New test hooks `pause`, `calm` (hide snow and smoke) and `train`.
8. **Docs.** SCOPE.md records 6 houses, CRT mode and the train and church details. CLAUDE.md lists `?crt=1` and the tools.

## Checked
- `npm run build` works. No console errors in any screenshot run, the CRT check or the soak.
- **CRT acceptance.** At 1280x720 with `?crt=1` the canvas is exactly 0,0,1280,720 with a 320x240 buffer. Squeezed to 960x720, the screenshot matches normal mode at 960x720 on all 691,200 pixels (`tools/crt-check.js`).
- **The train never covers the market.** On the front straights the top of the train is always ~10 world units (~21 px) below the square's front edge on screen. I worked that out from the projection and it shows in the shots.
- **Everything inside the safe area** (`safe.png`), spire included.
- **Cost.**
  - 26 draw calls with the shadow pass, 19 without (step 1 had 15 and 11). Still 2 point lights.
  - Over a 6-hour simulated run the heap rises to ~10.6 MB in the first 2-3 hours and then stays flat. Geometry, texture and shader counts are constant.
  - I removed a small per-frame allocation in the track maths along the way.
- **Night B&W.** Houses stay darker than the snow; the lighting is unchanged from last session.

## Not checked
- **Nothing seen on the CRT or the modulator yet**, including whether 4x by 3x through it looks right.
- Real-hardware frame rate and an overnight run on the TV. The soak runs in a headless browser with software GL.
- **Night B&W contrast** for the new houses and church was only eyeballed, not measured. The church tower against the night sky is the faintest edge.
- Dusk at one moment only. The train was looked at in three positions, not through a whole loop on screen; the corners were checked in code, not by eye.

## Questions for you
1. On the CRT, is the train the right size and speed (one loop in ~50 s)? It could stop at a station later.
2. Is the track readable without rails, or would you rather break the 2 px rule for rails?
3. Is the church tower clear enough at night, or should it get a lit clock face?
4. OK to merge into `main` after you've looked?

## Next (step 3 per SCOPE)
Snowy hills and forest, deer, the Christmas market with the big tree, the nativity stable.
