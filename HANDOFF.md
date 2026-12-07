# Handoff: Christmas fair, round 1 (layout only, for your approval)

Branch: `claude/fair` (off `main` at `4a6a2ee`). **Not merged.** `main` and every other branch are untouched.

## What changed
1. **A third journey: the Christmas fair.** It works like the workshop trip. The train leaves the village to the right, stops at the fair for 30 s, carries on round the loop and comes back into the village from the left. The fair is built in place of the workshop at the same stop. It has its own line: the workshop's line with a gentle dip of 18 round the stop, so the halt sits low (sy -40). That line is identical to the others wherever track is built before the trip is chosen.
2. **Layout as briefed** (screen units from the stop view's centre, all inside the 4:3 safe area):
   - **Halt** along the bottom: platform, nameboard, planks over the line, and an **arch of bulbs** (the way in), just right of the loco so a standing train never hides it.
   - **Big top**, upper left: wide red and cream stripes on the walls and roof, a glowing doorway facing the camera with teal flaps, and one amber flag.
   - **Helter-skelter**, upper middle: a teal and cream tower. The amber slide goes round it 2.2 times in bold 2-voxel steps and runs out toward the camera.
   - **Ferris wheel**, upper right, about 46 tall on screen. It's in 3/4 view, face turned down-left toward the middle. It has two rims 9 deep, plum A-frames on both sides, 8 gondolas hung between the rims and 32 bulbs round the near rim.
   - **Merry-go-round**, centre: plum and cream pointed roof and six chunky cream horses. At night it's the warmest thing in the scene: lit panels round the canopy edge, bulbs under the scallops, a glowing floor with the horses in silhouette, and a warm ring on the snow.
   - **4 stalls** in two pairs, lower left and lower right, using the village's stall shape (now shared code). One is the **hot chocolate stall**, with a mug sign.
   - Open snow everywhere, pines only past the corners, and a few trodden paths.
3. **Look:** a soft dusk palette (plum, teal, amber, cream). Red is used only on the big top. The fair's bulbs (amber, cream, soft teal, soft rose) and lit panes stay on at day, dusk and night.
4. **Built for round 2, nothing moves yet:**
   - The wheel's frame is static. The gondolas are two instanced meshes (one per colour), each hung at its pivot on the rim, and the rim bulbs are their own instanced mesh.
   - The carousel's base and roof are static. The six horses are one instanced mesh.
5. **Schedule:** village, village, workshop, village, village, seaside, village, village, fair, then repeat. **G** (and a "G: fair" button) takes the fair next, like W. J now steps through workshop, seaside, fair.
6. **Docs and tools:**
   - SCOPE.md: a new "Christmas fair" section (layout, palette, 3/4 wheel, round plan, parked items) and the new timetable.
   - CLAUDE.md: the G key, the V key and the new tool.
   - New `tools/fair-shots.js`. `tools/track-check.js` and `tools/cycle-check.js` now cover the fair.

## Checked
- **Draw calls:** fair stop 38 (37 without the shadow pass), 228k triangles, by day and night. The village halt is 53 (39) and 505k, so the fair is under it.
- **Programs and memory:** programs stay at 14 and point lights at 4. Heap is level over 6 trips of all three kinds (26.7 to 29.5 MB after each trip).
- **track-check: pass** for all three kinds, over 9 trips at 8 window shapes. The loco is never off the drawn track, no track is drawn away from the line, there are no gaps, and no chunk is built in view (so no pop).
- **cycle-check: pass.** 3 cycles (27 visits) ran in the right order with nothing stuck. Heap at each return to the village was 21.1 to 22.2 MB and levels off. W and G overrides are each taken next by key press.
- **crt-check:** 0 pixels differ.
- **Village unchanged:** pixel-identical to `main` by day and night, after the stall shape was shared.
- **Screenshots** in `handoff/` (old ones replaced):
  - Fair: day, dusk and night in normal and CRT (also squeezed to 4:3), plus a safe-area shot and one taken while arriving.
  - Village: day, dusk and night in normal and CRT squeezed.
- No console errors in any run.

## Not checked
- Real GPU, TV or phone; everything ran in software GL.
- **Small hitch risk:** building the fair, off screen while the view glides, takes 92 to 117 ms in one step in software GL. The workshop's takes about 100 ms and the seaside's about 200, so it's the same kind of step as before. On real hardware it should be shorter; worth watching on the TV.
- No real-time frame-rate run (`fps-check`) and no 6-hour soak with the fair in the cycle.

## Questions for you
1. **Wheel:** is the 3/4 angle (face turned down-left, at 45 degrees) what you meant? Are 8 spokes per rim too busy?
2. **Carousel:** do the horses read as horses at 1x? They're blocky cream shapes under the canopy. I can make them bigger or fewer-and-clearer in round 2, when they move.
3. **Halt:** the arch stands on the far side of the line, just past the loco, with a plank crossing. Is that the right place, or do you want it nearer the middle?
4. **Snow on the rides:** I left the big top, helter-skelter, wheel and carousel roofs clean (no snow) so the stripes read. The stalls keep their snowy roofs. Is that OK?
5. The overlay key is V (O is the safe-area guide). Still fine?
