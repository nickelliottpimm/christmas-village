# Handoff

Branch: **`claude/workshop`** (off `claude/travel-test` at `3ba611e`), pushed, **not merged** (`main` untouched). Santa's workshop, round 1: layout blockout.

## What changed
1. **Santa's workshop replaces the empty placeholder halt** at the trip's stop (`buildWorkshop` in `src/village.js`). Composed for the view while the train stands; everything key is inside the 4:3 safe area.
   - **Hall:** a log cabin about twice a village house in screen area: steep red roof (snow thicker toward the crest, red at the eaves), a cross-gable porch with a wide gold-framed open door (warm inside, green leaves swung out), gold star, sign board, four big cross-barred windows and one in the gable, brick chimney with smoke.
   - **Yard:** red and gold sleigh with sacks and parcels, 3 reindeer by it (the village's shapes, standing, gold harness, lead with a red nose), trodden paths (door, along the front, to the sleigh, to a plank crossing and the platform), parcel stacks, a striped pole, 3 lamps, a small decorated tree with twinkling lights at the right.
   - **Elves:** 3 static stand-ins on the path between door and sleigh, about 8 x 16 px, hats red or gold. Their places are the `elf(x, z, ...)` calls.
   - **Woods:** an open clearing round the hall, quiet foreground below the line, dense pines at the sides and behind.
2. **Light without real lights:** windows and door are instanced boxes (on all day, full at night); wall spills, snow pools and lamp discs reuse the village's already-compiled materials. The village's 4 point lights are the only ones.
3. **Built and disposed with the trip chunk**, using the track chunks' own compiled material: no new shader (programs stay at 14).
4. **Stop is 20 s** (dwell is now per stop; the village stop stays 9 s). Trace: dwell 89.9 s to 109.9 s.
5. New tools: `tools/workshop-shots.js`, `tools/workshop-budget.js`. SCOPE.md records your approval of the travel test's look (`3ba611e`) and the workshop decisions.

## Checked
- **Budget** (`tools/workshop-budget.js`, software GL): at the workshop stop **34 draw calls, 218k triangles**; village halt **52 calls (39 without shadow pass), 507k**. Below the village on both.
- **4 trips** (`tools/trip-check.js`): heap after each trip 26.01, 25.81, 26.05, 25.97 MB (level, no leak; was ~22 MB last round: the hall's geometry and glow meshes stay in memory while its chunk is loaded, and I haven't traced the rest). Geometries 41, textures 6, programs 14 (unchanged), no console errors. View steps per frame identical every trip (0 or 1 px, 4 frames of 2 px).
- **fps** (`tools/fps-check.js`, 150 s): village 16.1, woods and scene 24.1 (min 16.4). These are **lower than last round's numbers (24.9 and 29.2) on code paths I didn't change** (the village), so the container was slower this run; I couldn't separate any real cost from the noise. Please judge on your hardware.
- Looked at day, dusk, night, arriving, and CRT (stretched and squeezed 4:3) in colour: the hall reads at once in each.

## Not checked
- Not on your TV or machine; no real-time watch of a whole trip.
- I did not re-run `tools/pan-check.js` or `tools/crt-check.js` for the workshop (the hall is static in the world and uses the same pan path, but I haven't measured shimmer on its roof stripes).
- No arrival hitch measured in real time; only that no new shader or texture is compiled.
- The workshop casts no shadows (to keep the shadow pass unchanged), so the hall has no ground shadow.
- The old `trip-*` screenshots other than the removed `trip-3-placeholder-halt.png` are from the previous round.

## Questions for you
- Is the hall big enough as the focal point, or should it go up another size?
- Should it cast a shadow (small cost in the shadow pass)?
- Elves are 4 x 9 voxels; is 8 x 16 px the right size for the animation round?
- Heap is ~4 MB higher on trips. Fine, or should I look into it?

Screenshots in `handoff/` (colour): `workshop-day/dusk/night.png`, `workshop-arriving.png`, `workshop-crt-day/night.png` with `-squeezed-4x3` versions, plus the refreshed day, dusk, night, wide and CRT set.
