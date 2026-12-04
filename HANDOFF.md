# Handoff

Branch: **`claude/workshop`**, pushed, **not merged** (`main` untouched). Round 2: elves and finishing. The 1b layout (`34e7645`) is recorded as approved in SCOPE.md.

## What changed
1. **Pole:** 12 high (was 24), moved up the screen beside the hall's gable end, off the elves' lanes and clear of windows. The two lamps are shorter too (post 7, was 13). Nothing tall in the foreground.
2. **Roof:** speckle replaced by a few large calm snow patches and bands (slow value noise, biased to the crest); red clearly shows between. Porch roof the same.
3. **Reindeer:** gold reins (sleigh to nearest deer, deer to deer), a faint warm pool under the team at night, and a bright red nose on the lead (now the farthest deer).
4. **Pond:** the village's: clear oval of light ice, darker rim, no ragged edge.
5. **Elves (animated):** 3 elves, same size, loop door -> sleigh -> door on a 16 s cycle, offset 0 / 5.3 / 10.6 s. Out of the door with a bright blue parcel held in front, down a lane, turn to the sleigh, set the parcel down (it stays; a pile of up to 3), back and in. Whole-unit steps along world axes at 8 units/s, a two-pose walk (left leg forward / right leg forward) every 3 units, exact quarter turns, climbs the sill and steps. Gold bows on the parcels are unlit so they read at night. Nothing allocated per frame.
6. **Reindeer heads (cheap, done):** one instanced head mesh (the village deer's neck/head/antlers); each deer, on its own offset, looks ahead, turns left, ahead, turns right, ahead, lowers its head, ahead. Matrices change only at a change of pose. The nose follows the lead's head.
SCOPE.md updated. New: `tools/workshop-sequence.js`, `window.__village.workshopClock(s)`.

## Checked
- **Timing (simulated):** an elf is always out; every 20 s window holds 2 or 3 complete deliveries. Frame sequence of one delivery: `handoff/delivery/` and `handoff/delivery-sheet.png` (0.9 s apart, clock set, not waited for).
- **Budget** (`tools/workshop-budget.js`): workshop stop **39 draw calls (38 without shadow pass), 244k triangles**; village **52 (39), 507k**. Round 1b was 35 (34). No new real lights (4), no new shader (moving parts use the village deer's compiled material).
- **pan-check:** workshop at the stop 0 interior mismatches (day and night), arriving 1; other places as before. `handoff/pan-check.txt`.
- **crt-check on the workshop (`WS=1`):** 0 of 76,800 source pixels differ at 1280x720 and 1920x1080; C key works live.
- **4 trips:** heap 25.6, 25.8, 26.0, 25.9 MB (level), geometries 45 (the 4 new shared shapes), textures 6, programs 14, no console errors. Dwell at the workshop is 20 s.
- Looked at day, dusk, night, arriving, CRT squeezed to 4:3 in colour.

## Not checked
- **Frame rate:** `tools/fps-check.js` ran in this container's software GL: trip woods/scene avg 26.4 fps (min 15.6), village 18 fps. These are container numbers (the village alone, untouched, reads 18), so they say nothing about your machine. Not on a TV.
- Did not run for hours with the elves; the loop is a pure function of a clock and allocates nothing, but I haven't soaked it.
- Elves at night are dark Lambert figures; only the bows and door pool light them.

## Questions for you
- All 3 elves share one palette (green tunic, red hat). A second colour needs an instance-colour shader variant that compiles on arrival (a possible hitch). Worth it?
- Dropped parcels stay as a pile of 3 and never go into the sleigh. Want them loaded?
- Is the lead's red nose bright enough at night against the dark pines (2.4 units, no halo)?

Screenshots in `handoff/` (colour): `workshop-*` (now: day, dusk, night, arriving, CRT stretched and squeezed 4:3), `before-round2-*` (end of 1b), `before-workshop-*` (round 1), `delivery/`.
