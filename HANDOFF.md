# Handoff: seaside round 1d (calm it down, move the boat, lighthouse beam)

Branch: `claude/seaside` (not merged into main; no PR). Village and workshop untouched. Code: `src/village.js` (`buildSeaside`, the update loop), a test hook in `src/main.js`, new `tools/beam-sheet.js`.

## What changed
- **Removed:** both bunting runs and posts, the net and fish rack (quiet snow on the shore now), the big lifebuoy, the jetty head's end-post bulbs, the heavy rods.
- **Small bulbs:** all seaside fairy lights are 1-voxel like the village's (huts, jetty rail posts, boat, swag, tree). Tree floats stay 2x2x2. Because bulbs are smaller I gave the tree a bulb every 2 voxels along its rims so it stays bright.
- **Swag:** one sag of small bulbs (no string, no posts) from the red shanty's eave to the cabin's, over the path.
- **Jetty head:** rods are now 1 voxel thick in tan, angled out over open water; planking round each fisherman is clear.
- **Fishing boat** at about screen (+50, -13) in open water, design unchanged.
- **Lighthouse wreath:** small green wreath with a red bow, low on the cream band, facing the camera; the red and cream bands read cleanly.
- **Beam:** one soft wedge from the lantern, 12 s a turn, constant rate. Narrow at the lantern, widening, fading to nothing at the far end, soft edges, see-through. Off by day, faint at dusk, full at night. The lantern and a halo flare as it swings to the camera (about a second, cream not white). Same additive material kind as the other glows: no new program, no real light, one matrix and one colour written per frame with preallocated objects. SCOPE.md updated.

## Checked
- Colour screenshots in `handoff/seaside-*`: day, dusk, night, wide day, CRT day and night (normal and squeezed to 4:3), entry/exit sheets, jetty close-ups (day, night), `seaside-beam-sheet.png` (night, 8 angles 45 degrees apart), `seaside-beam-dusk.png`, `seaside-beam-flare-night.png`. No black and white.
- Hidden turnaround: 0 differing pixels for 27.87 s, flip inside the hidden run, normal and CRT.
- Budget: 24 draw calls by day, 26 at night (beam and halo), 178k triangles, programs 14, point lights 4. Heap level across six alternating trips; textures 11 (the beam's, made once). No console errors.

## Not checked / doubts
- The beam was judged in stills at held angles and at dusk and day, not as a live sweep: smoothness, any shimmer on its edges and the 12 s timing are by construction (linear texture, continuous angle), not seen moving. Please watch it for a minute.
- When the beam points at the camera it is foreshortened and smears down over the tower (see the 315 degree frame); the halo is fairly bright there. Tell me if it's too much.
- The beam is a flat wedge at the lantern's height, so it floats above the ground rather than lighting the water; it crosses the cliffs and the sea only.
- The swag reads as a short chain of dots; keep or drop.
- Real CRT hardware, real frame rate, full drift cycle, not checked.

## Questions for the owner
1. Beam strength (cap 0.5) and width (42 voxels at the far end): brighter, narrower, longer?
2. Is the camera flare right, or should it be shorter or softer?
3. Keep the swag?
