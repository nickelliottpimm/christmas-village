# Handoff: Christmas fair, round 3 (big top lights, plus travel shadows for all scenes; for your approval)

Branch: `claude/fair`. **Not merged.** `main` and every other branch are untouched.

Round 2 is recorded as approved in SCOPE.md (merry-go-round size, movement and speeds, horses as dark shapes at night, steam, glowing slide).

## What changed
1. **Travel shadows, every trip** (village, woods, workshop, seaside, fair):
   - **As the view sets off,** the ground shadows fade out over 1 s.
     - Meanwhile the shadow map is held: no redraws, and it slides with the scenery, so what's left of the shadows stays glued while it fades.
     - While the shadows are hidden, no shadow pass is drawn.
   - **When the view stands still,** the map is redrawn where the view now is, while the shadows are fully out. Only then do they fade back in over 1 s, so nothing pops.
   - **Strength only:** the fade uses the shadows' strength setting. Nothing is switched off and no shaders recompile (programs stay at 14).
   - **Whenever the view is still,** the shadows behave exactly as before.
   - **Two small fixes so the fade never fires needlessly:**
     - The view now settles exactly on its stop, so its last half-pixel step happens while the shadows are still out.
     - **Seaside:** the view now holds still on the coast while the train is in the station. Before, the train turning round crept the view 1 unit left about 3 s after arrival. That creep would have dimmed the shadows again for 2 s.
2. **Big top lights:**
   - A string of small warm bulbs round the eave: amber and cream in turn, 40 round, the ones on the side you see.
   - Three strings running straight from the eave up to the top of the pole under the flag, like guy lines: one at the front and one either side.
   - All lit by day, dusk and night with the village's gentle twinkle.
   - A slightly stronger doorway glow: a stronger pool in front of the door, plus a soft disc on the snow.
   - No wall washes and no new real lights. The merry-go-round is still the warmest thing.
3. **Tools:**
   - `tools/shadow-check.js` runs whole trips frame by frame and checks the fade.
   - `tools/shadow-shots.js` shoots a day trip gliding in, returning and still.
   - New test hook: `__village.shadowState()`. CLAUDE.md is updated.
4. **SCOPE.md:** round 2 is marked approved, and there's a new round 3 section (the travel shadow fade, the seaside hold and the big top lights).

## Checked
- **Shadow check: pass, for all three trips** (workshop with its woods, seaside, fair), starting in the morning so the first stop is by day. Every frame was rendered.
  - **No shadow redraw while the shadows showed and the view moved.**
  - Shadows show only in the first second of each departure (27 to 35 frames, fading out).
  - **At each of the 6 stops,** including the return to the village, the map was redrawn at strength 0. The shadows were full 1 s later, and the view took no step after the stop.
  - The strength changes by at most 0.05 per frame, so the fade is smooth.
  - Shadows were at full strength in every frame where the view stood still.
- **Draw calls:** the fair stop has 39 (38 without the shadow pass), unchanged. The village halt has 53 (39), so the fair is under it on both counts.
  - Triangles: 250k.
  - Programs stay at 14 and point lights at 4.
  - Heap after each trip: 27.0 to 28.7 MB.
  - Slowest build step at the fair: 129 ms.
- **Pan check along the fair's line, day and night:** the same result as every round. 0 interior pixels differ gliding in and at the stop, and 2 differ at one place (the big top's base).
- **Track check: pass**, rerun after the seaside fix. 9 trips at 8 window shapes, with no track away from the line, nothing built twice and no gaps.
- **Cycle check: pass.** 27 visits in order, heap levels off at 21 to 22 MB, and the W and G keys each work.
- **CRT check:** 0 pixels differ at 1280x720 and at 1920x1080.
- **Look:**
  - At night and dusk, in normal and in CRT squeezed to 4:3, the big top reads as lit and inviting. Its eave string and guy lines show clearly. The merry-go-round's glowing floor and ring keep it the warmest.
  - By day the bulbs show as warm dots on the stripes.
  - The doorway glow is stronger but not hot (a first try was nearly white and I toned it down).
- **Screenshots** in `handoff/` (old ones replaced):
  - Fair: day, dusk and night in normal and CRT (also squeezed to 4:3), plus a safe-area shot and one taken while arriving.
  - The round 2 frame sheets, regenerated.
  - `travel-shadows-fair-{1-gliding,2-returning,3-still}.png`: by day, gliding in with no shadows, half a second after the stop at half strength, then full.
  - Village: day, dusk and night in normal and CRT squeezed, unchanged.
- No console errors in any run.

## Not checked
- **Real GPU, TV or phone.** Everything ran in software graphics. Worth watching a departure and an arrival on the TV by day.
- **What was rerun after the seaside fix:** the budget, pan, cycle and CRT checks and the scene screenshots ran just before it. The shadow and track checks reran after it. The fix only changes where the view rests while the seaside train is in the station.
- **Long runs:** no real-time frame-rate run and no 6-hour soak.

## Questions for you
1. **Fade timing:** shadows fade out over the first second of the glide, so you'll still see them slide for a moment as the view sets off (they're glued to the scenery, so they don't jump). Is that OK, or should they be gone before the view moves?
2. **Guy-line bulbs on the big top:** three strings, front and either side. Keep all three, or only the two side ones (the front one runs down over the doorway)?
3. **Seaside:** the view now stays put on the coast while the train turns round in the station (before, it crept 1 unit left). Fine?
