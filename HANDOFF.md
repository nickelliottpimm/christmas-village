# Handoff: workshop track bend, then the merge to main (14 Dec)

Branch: `claude/fair`, now **merged into `main`** (merge commit `370f235`), as you approved. `release/v1.0` and every other branch are untouched.

Fair round 3 is recorded as approved in SCOPE.md: the timing of the shadow fade, all three big top guy lines, and the seaside hold.

## What changed
1. **The workshop's track bend.** The track through the stop used to run dead straight across the screen. Now:
   - It sags gently: 10 lower at the middle of the stop's view, rising softly back to the old level 120 either side, and level where it joins.
   - Steepest slope is 0.13, against about 0.3 for the village's own S-curve.
   - The platform, its edge line, the plank crossing and the stopped train all follow the curve.
   - **Two small follow-ons:**
     - The platform's lamp moved down with the bend. It stands at the platform's end, and would otherwise have been left behind the track.
     - The trodden path from the door now runs on down to the planks.
   - The workshop, sleigh and team, barn, tree, pond, the other lamp and the trees all stay where they were. Two trees that the bent track now crossed were dropped; no new trees appeared.
   - The bend starts well past the stretch of track built before the trip is chosen. That line, shared by all trips, is unchanged, so nothing pops.
2. **cycle-check** now records every stop the train makes at a scene during the no-keys run: which scene, where the view stood and how long the train waited. It passes only if the workshop, seaside and fair are each reached once per cycle. It can also run against the deployed page's address.
3. **The merge.** Before merging I checked your condition: cycle-check showed the train reaching all three scenes on its own, 3 times each, with no keys pressed. I then merged `claude/fair` into `main` with a merge commit (no squash).
4. **SCOPE.md:**
   - the workshop bend;
   - round 3 approved;
   - the merge approval and its condition;
   - a "Merge to main, 14 Dec 2026" record.

## Checked
- **On the branch, before merging:**
  - **track-check: pass** for all three trips at 8 window shapes. No track away from the line, nothing built twice, no gaps, and no tree on the line. The steepest slope past the village is 0.244, in the woods; the bend is gentler.
  - **cycle-check: pass.** 27 visits in order, and all 9 scene arrivals happened at each stop's view with no keys pressed.
  - **Draw calls:** the workshop stop has 39 (38 without the shadow pass), unchanged. The village halt has 53 (39).
  - **Pan check** on the workshop's line: 0 pixels differ at the stop, by day and night.
  - **Shadow check: pass** on the workshop trip.
  - **CRT check:** 0 pixels differ.
- **On `main`, from a clean checkout:** `npm ci` and `npm run build` pass, and crt-check, cycle-check (3 cycles), track-check and shadow-check (all three trips) all pass.
- **Live (christmas-village-ten.vercel.app):**
  - The deployed page is byte-identical to my build of `main`.
  - cycle-check against the live page passes: one full cycle, the train reached the workshop, seaside and fair by itself, and there were no console errors.
  - A minute of real-time running also showed no console errors.
- **Look:** the bend reads clearly at the workshop by day, dusk and night, in normal and CRT squeezed to 4:3, and everything stays inside the safe area.
- **Screenshots** in `handoff/` (old ones replaced): workshop, fair and village at day, dusk and night, normal and CRT squeezed to 4:3, plus arriving shots.
  - The earlier frame sheets and travel-shadow shots were cleared in the refresh. `tools/fair-turns.js` and `tools/shadow-shots.js` remake them.

## Not checked
- Real GPU, TV or phone. Everything ran in software graphics.
- The website checklist in SCOPE.md is unchanged, because this round covered none of it:
  - the embedded test on the real site;
  - an overnight run on the TV;
  - a phone check.

## Questions for you
1. Is the depth of the bend right (10 units, about 60 px at 960 wide), or would you like it a little deeper, like the fair's?
