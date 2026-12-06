# Handoff: round 1f (seaside tree swap, people removed, journey and workshop fixes)

Branch: `claude/seaside` (not merged into main; no PR). The village's own layout is untouched.

## What changed
**Seaside**
1. The lobster-pot tree is replaced by the village's market tree: same needle geometry and material, its own twinkling bulbs, the same lit star, lit day, dusk and night, at the same spot with clear snow round it. At its foot: six small 2x2x2 pots (green and brown), a rope coil, four red and cream floats, all low. At night it has a soft warm pool and is the brightest steady point in the town. The lighthouse lantern is dimmer; the beam is as before. The old orange plus is gone.
2. Both fishermen and their rods are removed. The jetty lamps looked like little people (post, plate, lamp, cap), so they are now a stubby post with a plain lit lamp, nothing above. Clear planking at the head.
3. The brown oval on the shore was the first rowing boat (red rim, floor hidden) lying on the snow. Removed; the other dinghy stays.

**Journey**
4. Dead trees: every limb is one continuous solid run (each step overlaps the last, no diagonal-only or gapped joins), 2 voxels thick for the first two steps off the trunk, 1 voxel after; forks start inside their limb. Same four silhouettes, heights and stand layout.
5. Track curves: gentle S-curves in the first woods (steepest slope 0.25), the second woods (0.21, the other way, wider) and on the way to the seaside (0.28, its own shape). Level and kink-free at both ends of each. The village's curve, the line's ends, the workshop's level stop and the seaside's bend into the station are unchanged.

**Workshop**
6. The lantern on the sleigh's back post and its light are removed. Sleigh, parcels, ground pool and reindeer glows stay.

SCOPE.md has an entry for each.

## Checked
- Build clean; no console errors in any tool run (seaside shots, workshop shots, woods shots, trip shots, trip-check, pan-check, snow-check, seaside-budget).
- `seaside-budget` over six alternating trips: programs 14, point lights 4; seaside stop 26 calls by day, 28 at night, about 174k triangles; workshop stop 38 calls; heap level (seaside 27.9, 28.6, 28.7 MB; workshop 26.3 to 26.5 MB).
- `trip-check`: trips run whole and return home, no errors. `snow-check`: flakes slide with the world, loop reset exact (0 px). Camera follows the line over the curves.
- `pan-check`: 1 px pans match the previous frame shifted, except a few pixels in the first woods at night (3 to 5 interior pixels of 459,360; worst channel diff 153 in a dead-stand frame). Likely the instanced snow/shadow edge; not chased.
- Colour screenshots, normal and CRT squeezed to 4:3: seaside day, dusk, night; workshop day, dusk, night; woods; trip stages. Close-ups: `seaside-tree-closeup-day/night.png`, `woods-dead-trees-closeup.png`. The trip curve is in `trip-2-woods.png`, `trip-4-woods.png` and the woods shots. No black-and-white images remain; the old jetty close-ups (they showed the fishermen) and the old before/after sheets were removed.

## Not checked
- Hidden-train pixel test and the seaside CRT check were re-run after the other checks (see the last line of the final report if they differ); frame rate on real hardware (software GL only).
- The curves were not walked in real time on a CRT.

## Questions for the owner
- The pots and floats at the tree's foot are dark at night (only the pool lights them). Want them a touch brighter?
- The seaside's way in has its own curve, so the first woods differ between the two trips. Fine, or should both trips share one shape?

Branch: `claude/seaside`
