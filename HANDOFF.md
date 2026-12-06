# Handoff: seaside round 2 (water movement; dead-tree limb)

Branch: `claude/seaside` (not merged into main; no PR). Track, village and workshop are untouched; the seaside layout is now complete.

## What changed
1. **Dead trees:** one more slim, clean limb on the tall kinds (0 and 3) only; the short ones are as they were (`woods-dead-trees-closeup.png`).
2. **Water movement**, day, dusk and night, no new shader program and no new light:
   - Slow, soft bands of lighter and darker water drift across the sea (cell-sized features, nothing finer; about 30 and 50 units across; a little under half a unit a second). Subtler near the shore, none under the jetty.
   - A pale foam line breathes in and out along the shore and round the lighthouse point (8 s breath, hugging the existing shore edge).
   - The fishing boat and the dinghy bob one voxel over 6 s with a roll of about 1 degree; their bulbs follow. The jetty stays still.
   - At night the ripples pick up a faint warm hint of the lamps and, as it turns, the beam.
   How: the sea's top faces carry vertex colours, so there was no time uniform to use; `seaMotion` rewrites those colours every third frame from preallocated arrays (no per-frame allocation). The boats are now meshes of their own. Details in SCOPE.md.

## Frame sequences (colour, 12 frames 1.5 s apart, 3x the base; water region)
`water-day-sheet.png`, `water-night-sheet.png` (normal) and `water-crt-day-sheet.png`, `water-crt-night-sheet.png` (CRT squeezed to 4:3); the single frames are in `water-*-frames/`. Snow is hidden in them so only the water changes. The beam is held at one angle in the night sequence, so its hint stays in one place.

## Checked
- **No shimmer or crawl** (`tools/water-frames.js`, every second frame of a 30 s run, in open sea at the right edge, normal and CRT): the largest change of any water pixel from one frame to the next is **1 level of 255**, and no pixel changes by more than 6 in any frame (0 of 324,000 samples).
- **Boats:** the largest step in a frame is 0.0175 voxel of rise and 0.0005 rad of roll over 900 frames, so no jumps or stutter (it is a sine, 6 s a cycle).
- `seaside-check` (hidden train, normal and CRT): 0 pixels differ for the whole 27.87 s hidden run, the turn-round inside it, no errors (day CRT and night normal).
- `seaside-budget`, six alternating trips: programs 14, point lights 4, heap level (seaside 28.9, workshop 26.5 to 26.8 MB). **Draw calls went up by 2 (4 on a shadow frame)** because the two boats are separate meshes: the seaside stop is 30 calls by day, 32 at night (was 26 and 28). Workshop 38, village halt 52, as before.
- `track-check`: all zeros as in 1g/1h. No console errors in any run. No black-and-white images.

## Not checked
- Real-time frame rate on hardware (software GL only); the water's CPU cost is a loop over the sea cells every third frame.
- The far sea beyond the coast mesh (a flat textured quad at the right-hand edge, only seen on widescreen) does not move.
- I did not check the dusk sequence by eye; day and night only.
- The pan check and the workshop shots were not re-run (nothing changed there).

## Questions for the owner
- The bands are subtle by design (+-10%). Want them a little stronger, or fine as sleepy?
- The jetty's reflections: there are none in the scene, so I read "reflections" as the boats' motion only. Say if you meant something else.
- Two extra draw calls for the boats are the price of bobbing them. If you want them back, the boats could share one mesh and bob together.

Branch: `claude/seaside`
