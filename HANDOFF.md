# Handoff: seaside round 1e (small polish and tree rework)

Branch: `claude/seaside` (not merged into main; no PR). Village and workshop untouched. Code: `src/village.js` (`buildSeaside` and the beam block in the update loop).

## What changed
- **Lobster-pot tree reworked:** a tapering cone, about 18 high with the star and 11 wide at the base. 2x2x2 pots on a pitch of 3 (dark green gaps), four tiers (4x4, 3x3, 2x2, 1), each staggered half a pitch, corners of the wide tiers clipped. Mostly green pots with about a quarter weathered brown, snow patches on exposed tops, five red and cream floats, 24 one-voxel bulbs in a loose spiral up the cone, a flat plus-shaped lit star (centre and four points, 2 thick). I did not use the market-tree fallback.
- **Lighthouse wreath removed.**
- **Fishing boat:** 7 one-voxel bulbs evenly spaced down each mast line (a lit triangle) plus 5 along the gunwale. Bulbs stay 1 voxel.
- **Jetty lanterns:** short post, square plate, plain 3x3x3 lit square lamp, square cap; smaller pool; dimmer (new light kind 8, 62% of a window's brightness).
- **Beam flare:** now a tight glint at the lantern (halo 9 voxels, about half a second). The beam itself fades only while it points at the camera, so nothing smears down the tower. Beam strength, width and speed unchanged.
- **Swag kept.** SCOPE.md updated (Round 1e).

## Checked
- Colour screenshots in `handoff/seaside-*`: day, dusk, night, wide day, CRT day and night (normal and squeezed to 4:3), entry/exit sheets, tree close-ups (day, night), jetty close-ups (day, night), `seaside-beam-sheet.png` (night, 8 angles), `seaside-beam-dusk.png`, `seaside-beam-flare-night.png`. No black and white.
- Hidden turnaround: 0 differing pixels for 27.87 s, flip inside it, normal and CRT.
- Seaside stop: 24 draw calls by day, 26 at night (beam and halo, as before), 176.6k triangles; programs 14, point lights 4, textures 11. Heap level across six alternating trips. No console errors.

## Not checked / doubts
- **The tree:** at 1x it reads as a green cone with lights and a star, which was the aim. The individual pots are hard to tell apart at that size (the gaps are only dark green on green), so "made of lobster pots" is clearest in the close-up and from the floats and brown pots. It is also small (about 15 px wide at 320x240). If you want it to read stronger as pots, I'd go to 3x3 pots on a pitch of 4 (about 15 wide), or the market-tree fallback.
- **The star:** a flat plus seen at the camera's angle looks like a gold cross-ish blob at 1x. A 3-D cross turned into a hexagon, and static gold arms went dark at night, so I kept the flat lit plus.
- Night order of attention: from the screenshots the tree, the jetty and the boat read together; the lighthouse lantern is still the brightest single spot. I did not dim it.
- The beam was judged in held-angle stills, not as a live sweep. Real CRT hardware, real frame rate and a full drift cycle not checked.

## Questions for the owner
1. Tree: keep this small cone, go larger with bigger pots, or use the market-tree shape?
2. Dim the lighthouse lantern a little so the tree is clearly first at night?
