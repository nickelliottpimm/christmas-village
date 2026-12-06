# Handoff: round 1h (jetty lamps, tree foot, dead trees)

Branch: `claude/seaside` (not merged into main; no PR). Track, dead-tree stands (numbers and placement) and everything else are unchanged.

## What changed
1. **Jetty lamps.** Each lantern is now a 2 x 2 x 2 lit square on a slim 2 x 2 post: no cap, no arm. Lit like a hut window; the small soft pool on the planking is kept. At night the order is the tree, the boat's lights, then the jetty; the lamps read as small lanterns (`seaside-night.png`, `seaside-jetty-closeup-night.png`).
2. **Tree foot.** Pot tops are dimmer (0.4, was 0.62), so they no longer glow like candles. The tree is still the brightest point (`seaside-tree-closeup-night.png`).
3. **Dead trees.** Limbs are clean staircases: 1 voxel thick and tall everywhere except 2 x 2 at the first step off the trunk; each step shares a face with the next and overlaps by exactly one voxel, with no extra boxes, jogs or bulges. Three or four limbs a tree (was five or six), spaced well apart, at most one fork each, leaving the limb at 90 degrees as a thin staircase. Same trunks, tops, heights and silhouettes. Close-up at the zoom for inspection: `woods-dead-trees-closeup.png`; at 1x: `woods-stand1-day.png`, `woods-stand2-day.png`; CRT squeezed to 4:3: `woods-stand1-crt-day-squeezed-4x3.png` (the other `woods-*-crt-*` are the stretched 16:9 pictures). Each branch traces as one thin line from trunk to tip and nothing floats or is gapped.

## Checked
- Colour shots, normal and CRT: seaside day, dusk, night; woods stands by day and night; no black-and-white images.
- `tools/track-check.js`, both trip kinds, every frame: loco off the track 0 frames (workshop 5,955, seaside 5,488), chunk-vs-line mismatches 0, chunks built in view 0, trees in the line's band 0 (workshop 1,120 pines and 19 dead; seaside 491 and 9: the same numbers as 1g, so the stands are as they were).
- `seaside-budget`, four alternating trips: programs 14, point lights 4, heap level (seaside 28.6, workshop 26.3 to 26.7 MB). No console errors in any run.

## Not checked
- Real-time frame rate on hardware (software GL only).
- The hidden-train pixel test and the pan check were not re-run; neither the station nor the track changed.
- The seaside CRT squeezed night shot of the jetty was not looked at separately (the CRT shots were regenerated).

## Questions for the owner
- The dead trees are now sparser (a few thin limbs each). Want one more limb on the tall ones (kinds 0 and 3), or is this the look?

Branch: `claude/seaside`
