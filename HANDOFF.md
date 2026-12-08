# Handoff: Christmas fair, round 2 (smaller merry-go-round, then movement; for your approval)

Branch: `claude/fair`. **Not merged.** `main` and every other branch are untouched.

Round 1c is recorded as approved in SCOPE.md (fence behind the wheel, lanterns, dark tower, star sign), except the merry-go-round's size, which this round changes.

## What changed
1. **Merry-go-round at two-thirds the size,** in the same place.
   - Base radius 8 (was 12). Canopy radius 7.5 at 13 high (was 11 at 20). The finial now tops out at 19 (was 28). It now sits in scale beside the stalls and the train.
   - **Horses are six small simple shapes** on gold poles, in two coats (cream, amber). They no longer read as horses; the 1b rule is dropped.
   - **Still the warmest, best-lit thing:**
     - 24 bulbs round the canopy's edge;
     - lit rounding boards;
     - a ring of bulbs on the roof;
     - a lit centre (the column's mirror panels, now warm all day);
     - a glowing floor and a soft warm ring on the snow at dusk and night.
   - **Lanes closed up:** the left stalls moved 5 right and the right stalls 4 left. The paths round the ride are scaled to it, so both lanes still lead to it.
2. **Merry-go-round movement:**
   - Horses and poles go round once every **16 s**, each bobbing gently (0.6 up and down over 4 s, staggered).
   - Roof, canopy, column and base stay still.
   - **Canopy bulbs chase slowly:** three soft crests go round in 8 s, the same way as the horses. Each bulb swells from 0.55 to full and back. None goes off, and nothing flashes.
3. **Ferris wheel movement:**
   - The 8 gondolas and their lit windows go round once every **40 s**, always upright. Frame, spokes and hub stay still.
   - The cabs hang between the two rims, so they pass the spokes without clipping.
   - **Rim bulbs chase gently:** four crests, once round in 20 s.
4. **Hot chocolate steam:** slow puffs rise from the mug sign (one every 1.6 s, each lasting 5 s), drifting like the chimney smoke. They reuse the smoke mesh, so there is no new draw call.
5. **Helter-skelter slide glows at dusk and night:**
   - soft glow discs lie on the slide surface every 1/24 of a turn, from top to ground and along the run-out;
   - soft upright glows run along its outer edge on the side you see.
   - Nothing glows by day. No new real lights.
6. **One movement clock** loops every 80 s, exactly 5 merry-go-round turns and 2 wheel turns. It never grows and is seamless over hours. Test hook: `__village.fairClock(t)`.
7. **New tool:** `tools/fair-turns.js` makes frame sheets of one wheel turn and one merry-go-round turn, at dusk and night (CLAUDE.md updated).
8. **SCOPE.md:** 1c is marked approved. A new "round 2" section records the size, the movement and the timings.

## Checked
- **Draw calls:** the fair stop has 39 (38 without the shadow pass), the same as 1c. The village halt has 53 (39), so the fair is under it on both counts.
  - Moving parts are matrices in the existing instanced meshes.
  - Triangles: 250k (1c: 257k).
  - Programs stay at 14 and point lights at 4.
  - Heap after each trip: 27.4 to 28.7 MB.
- **Shimmer:** pan-check along the fair's line, by day and night. Gliding in and at the stop, 0 interior pixels differ over 6 one-pixel pans. At one place 2 pixels differ, at the big top's base, the same as in rounds 1 to 1c.
- **track-check: pass** for all three kinds, over 9 trips at 8 window shapes (17,433 frames). No track is away from the line, nothing is built twice, and there are no gaps.
- **cycle-check: pass.** 3 cycles (27 visits, 3834 s simulated) ran in order, with no state stuck for longer than 64 s. Heap at each return to the village was 21.1 to 22.3 MB and levels off. The W and G overrides each work.
- **crt-check:** 0 pixels differ at 1280x720 and at 1920x1080. C toggles without a reload.
- **Look, judged in the screenshots and frame sheets** (normal and CRT squeezed to 4:3, day, dusk and night):
  - the merry-go-round is in scale with the stalls and train;
  - it glows warm at dusk and night;
  - its bulbs visibly travel between frames;
  - the gondolas stay upright and pass between the rims without clipping;
  - the slide is a gold spiral from top to ground at night;
  - steam shows above the mug.
- **Screenshots** in `handoff/` (old ones replaced):
  - Fair: day, dusk and night in normal and CRT (also squeezed to 4:3), plus a safe-area shot and one taken while arriving.
  - Frame sheets: `fair-wheel-turn-{dusk,night}.png` (12 frames over 40 s) and `fair-carousel-turn-{dusk,night}.png` (8 frames over 16 s, 2x).
  - Village: day, dusk and night in normal and CRT squeezed, unchanged.
- No console errors in any run.

## Not checked
- **Real GPU, TV or phone.** Everything ran in software GL, so I judged smoothness from frame sheets, not from watching it live. Worth a look on the TV for any jitter.
- **Hitch while building:** the fair's slowest build step is 149 ms in software GL (1c: 139; the seaside's is about 230).
- **Long runs:** no real-time frame-rate run (`fps-check`) and no 6-hour soak with the fair in the cycle. The movement clock wraps every 80 s, so it shouldn't drift.

## Questions for you
1. **Horses at night:** against the lit centre they read as dark shapes moving round, not as horses. Is that OK, or would you like them lighter (cream all round) so they catch the light?
2. **Speeds:** 16 s and 40 s a turn, chases of 8 s and 20 s. Is that sleepy enough, or too slow to notice from the sofa?
3. **Steam at night:** it's grey and faint after dark, like the chimney smoke. Keep it, or warm it slightly from the stall's light?
