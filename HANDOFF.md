# Handoff: Christmas fair, round 1b (layout fixes, for your approval)

Branch: `claude/fair`. **Not merged.** `main` and every other branch are untouched.

Kept as approved: the wheel's angle, 8 spokes, the big top, the palette, clean ride roofs, and V for the overlay. These are now recorded as approved in SCOPE.md.

## What changed
1. **Merry-go-round: four big horses that read as horses.**
   - Four horses instead of six. Each is 14 long and 15 tall, with:
     - back legs down and front legs raised and bent;
     - a 7 x 4 body;
     - an arched neck up to a head with ears and a dropped muzzle;
     - a mane, a falling tail and a plum saddle.
   - The side cloth is gone: it broke the body's outline.
   - Two coats in turn, cream and amber, so neighbouring horses don't merge.
   - The front horse stands side-on to the camera, in the middle.
   - The canopy is pulled in inside the base's edge and raised from 15 to 20, so nothing hangs over the horses.
   - The column's mirror panels are dark by day, so the cream horse shows against them, and bright at night, so the horses show as dark silhouettes.
2. **Helter-skelter: one continuous spiral.**
   - The tower and slide are round now. A square spiral read as flat ledges in this view, because its left face runs almost level on screen.
   - The slide is 3 wide and 3 deep, amber, with a raised plum outer edge. It falls steadily for 2 1/8 turns, from a dark doorway at the top left, past the front each lap, to a straight run-out at the ground.
   - The tower has upright teal and cream stripes, so the slide's bands cross them.
   - The gallery and steps are gone.
   - Bulbs along the slide's edge trace the spiral at night.
3. **Stalls: seven, a quarter bigger, in two curved lanes.**
   - Four are lower left, facing right-down, curving up toward the merry-go-round. Three are lower right, lining the way in from the arch.
   - **Seven, not eight:** a fourth on the right ran into the arch or under the wheel's feet, so I did 7 rather than shrink them, as the brief allowed.
   - Each stall has snowy roofs, a warm lit counter and back, and 4 bulbs under a scalloped awning.
   - Awnings vary between plum, teal, amber and cream, with no red.
   - Three chunky signs: a candy cane (rose and cream), a pretzel, and the hot chocolate stall's mug.
   - Trodden paths run along each lane to the merry-go-round.
   - Nothing stands in front of the train.
4. **Arch and crossing:**
   - The arch moved right to +53 along the line. There is open snow between it and the merry-go-round, with the right lane in between.
   - The brown square is gone. The crossing is now three boards in the paths' colours between the sleepers, with a trodden path to it from the platform's end and on through the arch.
5. **Gondolas: bigger and lit.**
   - Cabs are 7 x 6 x 7 (were 5 x 5 x 5) under a wider cream roof, plum and amber in turn.
   - Each has a warm window band all round: soft by day, bright at night. All 8 read against the frame at night.
   - The bands share the rim bulbs' mesh, so they cost no draw call, and they will travel with the gondolas in round 2.
6. **Palette:** one new colour, `rose` (the candy cane's stripes).
7. **SCOPE.md:** a new "Christmas fair, round 1b" section with the changes, the approvals above, the budget and the checks. The status line is updated.

## Checked
- **Draw calls:** the fair stop has 39 (38 without the shadow pass) and 240k triangles, by day and night. The village halt has 53 (39), so the fair is under it on both counts.
  - Programs stay at 14 and point lights at 4.
  - Heap after each trip: 27.4 to 28.8 MB.
  - The slowest step while building the fair, off screen, is 102 ms in software GL, about the same as round 1.
- **track-check: pass** for all three kinds, over 9 trips at 8 window shapes. No track is away from the line, nothing is built twice, and there are no gaps.
- **crt-check:** 0 pixels differ at 1280x720 and 1920x1080.
- **cycle-check: pass.** 3 cycles (27 visits, 3853 s simulated) ran in the right order, with no state stuck for longer than 64 s. Heap at each return to the village was 21.2 to 22.3 MB and levels off. The W and G overrides are each taken next.
- **Readability, judged in the screenshots** (normal and CRT squeezed to 4:3, day, dusk and night):
  - the front horse reads as a horse;
  - the slide reads as one spiral from top to ground;
  - all 8 gondolas show, as warm bands at night;
  - the stalls read as two rows and touch neither the rides nor the train.
- **Screenshots** in `handoff/` (old ones replaced):
  - Fair: day, dusk and night in normal and CRT (also squeezed to 4:3), plus a safe-area shot and one taken while arriving.
  - Village: day, dusk and night in normal and CRT squeezed, unchanged from round 1.
- No console errors in any run.

## Not checked
- Real GPU, TV or phone; everything ran in software GL.
- No real-time frame-rate run (`fps-check`) and no 6-hour soak with the fair in the cycle.

## Questions for you
1. **Horses:** the front horse is side-on and reads well. The side ones are end-on (one head-first, one tail-first) and read less clearly. When they go round in round 2, each will pass through the side-on view. Is this good enough for the layout?
2. **Seven stalls:** is 4 + 3 OK, or would you rather have 8 slightly smaller ones, or give up something on the right (move the arch further right, or move the wheel up)?
3. **Signs:** candy cane, pretzel and mug. The pretzel is the hardest to read at 1x. Keep it, or swap it for a simpler shape (a star or a gift)?
4. **Helter-skelter:** it is round now (it was square in round 1). Is that OK?
