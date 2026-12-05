# Handoff

Branch: **`claude/workshop`**, pushed, **not merged** (`main` untouched). Calm polish; **feature freeze** recorded in SCOPE.md.

## What changed
1. **Journeys:** every rightward departure takes the journey; the first train after load runs rightward, so a fresh load travels with no key press (trip active about 45 s after load, simulated). Leftward runs stay village visits. J still works.
2. **Elves removed** (with carried/dropped parcels and bows); none left static. The animation is recoverable from commit `3388449` (noted in SCOPE.md). Reindeer head movement kept.
3. **Yard:** one neat group of three parcels by the door, one beside the sleigh, both off the paths; the lone parcel on the snow is gone.
4. **Night:** the warm pool under the reindeer is stronger (0.7, was 0.4) and a little larger, still under the doorway's; no new lights or shaders.
5. **Pauses:** village halt 25 s for a rightward train before the journey and 25 s on return; workshop 30 s; leftward visit still 9 s.
6. **Lights:** village tree, the two houses' fairy lights and the workshop's small tree are lit all day, dusk and night with the same gentle twinkle; they read as coloured bulbs against the snow at midday.
Test-only: `calm()` also holds the twinkle (so shots compare equal). New `tools/long-run.js`.

## Checked
- **Budget** (`tools/workshop-budget.js`): workshop stop **36 draw calls (35 without shadow pass), 243k triangles**; village **52 (39), 507k**. Four point lights.
- **pan-check:** workshop at the stop 0 interior mismatches (day, night), arriving 1; same as last round elsewhere. `handoff/pan-check.txt`.
- **crt-check:** village and workshop (`WS=1`) 0 of 76,800 source pixels differ at 1280x720 and 1920x1080 (it showed 12-207 until the twinkle was held in test mode: that was the lights changing between shots, not the picture).
- **4 trips:** heap 25.8, 26.0, 26.1, 25.8 MB (level), geometries 42, textures 6, programs 14, no errors. Each trip is now 242 s.
- **Simulated 6 h run** (`tools/long-run.js`): 71 journeys; **village on screen 70% of the time**, woods/journey 15%, workshop stop 15%. Heap level at 28-34 MB (no growth), geometries 42-49, textures 6, programs 14, draw calls 33-58 (peak 58 in the woods), no errors.
- **Frame rate** (software GL in this container, so only a rough guide): village 23 fps, trip village part 24, woods and scene 29 (min 19). Not your machine.
- Looked in colour: village midday and night, workshop day, dusk, night, CRT squeezed to 4:3.

## Not checked
- Not on a TV or your machine; no real-time hours-long run (the 6 h run is simulated at 30 steps a second).
- fps-check's "village again" bucket was empty this time (trips are longer than its window).

## Questions for you
- None blocking. Dropped the elf palette question with the elves.

Screenshots in `handoff/` (colour): `day`, `dusk`, `night` (village), `workshop-day`, `workshop-dusk`, `workshop-night`, `workshop-arriving`, CRT stretched and squeezed 4:3 (`crt-*`, `workshop-crt-*`); older sets are `before-*`.
