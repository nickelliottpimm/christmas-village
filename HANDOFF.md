# Handoff: Christmas fair, round 1c (framing, for your approval)

Branch: `claude/fair`. **Not merged.** `main` and every other branch are untouched.

Round 1b is recorded as approved in SCOPE.md (4 + 3 stalls, round helter-skelter, horses), alongside round 1's approvals.

## What changed
1. **Back fence.** A low post-and-rail fence like the village's:
   - 2 x 2 timber posts, 4 high, every 6, with snow on top, and one rail 2 high. Nothing under 2 voxels across.
   - Two straight runs on the world axes, from the left woods up to a peak behind the helter-skelter (about +42 on screen) and down to the right woods.
   - It passes behind every ride and touches none.
   - It sits that far back because it has to clear the big top's back edge and the wheel's back feet by 6 or more, with the peak behind the helter-skelter. As a result it shows behind the big top's roof and behind the wheel's upper spokes (see question 1).
   - No fence at the front: the line and the train are clear.
2. **Pines behind the fence.** A loose, ragged line of the woods' mixed pine sizes, with a few gaps, joining the two corner woods.
   - It is thinner than the corner woods, so the rides stay the loudest thing.
   - No pines stand behind the wheel, so its rim and spokes read against snow.
   - Nothing changed in front of the fence: open snow.
3. **Six lantern posts** just inside the fence, where it shows between the rides: three on each run, including one either side of the helter-skelter.
   - Each is a dark post with a lantern that is glass by day and lit at dusk and night, with a small soft glow on the snow.
   - Same lamp kind as the village lamps. No new real lights.
4. **Star sign:** a chunky gold five-point star replaces the pretzel.
5. **Helter-skelter slide:** the slide's surface is now a bright warm yellow (new colour `butter`) with an amber edge.
   - The tower's stripes are two teals now (the cream went), so the slide reads as a slide and not as rings, by day and at night.
6. **Tools:** `tools/pan-check.js` takes `fair` as an extra argument, to test panning along the fair's line (CLAUDE.md updated).
7. **SCOPE.md:** round 1b is marked approved, and there's a new "round 1c: framing" section (fence, pines, lanterns, star, slide, budget, shimmer check).

## Checked
- **Draw calls:** the fair stop has 39 (38 without the shadow pass), unchanged from 1b. The village halt has 53 (39), so the fair is under it on both counts.
  - The fence is in the fair's voxel mesh, the lanterns are in its light mesh, and the pines use the existing tree meshes.
  - Triangles: 257k (1b: 240k).
  - Programs stay at 14 and point lights at 4.
  - Heap after each trip: 27.2 to 28.8 MB.
- **Shimmer:** pan-check along the fair's line, by day and night. Gliding in and at the stop, 0 interior pixels differ over 6 one-pixel pans. At one place 2 pixels differ, at the big top's base, which is unchanged since round 1. Nothing differs along the fence.
- **track-check: pass** for all three kinds, over 9 trips at 8 window shapes. No track is away from the line, nothing is built twice, and there are no gaps.
- **cycle-check: pass.** 3 cycles (27 visits, 3836 s simulated) ran in order, with no state stuck for longer than 64 s. Heap at each return to the village was 21.2 to 22.4 MB and levels off. The W and G overrides are each taken next.
- **crt-check:** 0 pixels differ at 1280x720. At 1920x1080 one run showed a single pixel and the rerun showed 0. The same one-pixel flicker came and went in round 1b, and the village it checks is unchanged.
- **Look, judged in the screenshots** (normal and CRT squeezed to 4:3, day, dusk and night):
  - the fair reads as enclosed at the back;
  - every ride stands out against the fence and pines (wheel spokes checked close up);
  - the lanterns glow softly at dusk and night;
  - the slide is a bright band on a dark tower.
- **Screenshots** in `handoff/` (old ones replaced):
  - Fair: day, dusk and night in normal and CRT (also squeezed to 4:3), plus a safe-area shot and one taken while arriving.
  - Village: day, dusk and night in normal and CRT squeezed, unchanged.
- No console errors in any run.

## Not checked
- Real GPU, TV or phone; everything ran in software GL.
- **Hitch while building:** the fair is built off screen while the view glides, and its slowest step is now 139 ms in software GL (1b: 102; the seaside's is about 200). It should be shorter on real hardware, but it's worth watching on the TV.
- No real-time frame-rate run (`fps-check`) and no 6-hour soak with the fair in the cycle.

## Questions for you
1. **The fence behind the wheel:** it crosses behind the upper spokes as a thin band. The spokes still read, but would you rather the right run stop short of the wheel, or drop behind the wheel's top?
2. **Lanterns:** two flank the helter-skelter's top at the peak, like gateposts. Keep them, or move them out toward the sides?
3. **The slide on a dark tower:** the tower lost its cream stripes so the slide could be the brightest thing on it. OK?
