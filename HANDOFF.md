# Handoff: seaside round 1c (tidy the town, dress it for Christmas)

Branch: `claude/seaside` (not merged into main; no PR). Village and workshop untouched. Seaside code only (`src/village.js`, `buildSeaside`).

## What changed
- **Huts about 20% bigger** (cabin 14x17, boathouse 12x17, red shanty 10x11 + lean-to, ochre shack 10x10, stilt hut 11x11); all still smaller than the station.
- **Jetty decluttered:** planking is now warm tan with brown stringers, so the walkway and T head read against the water (they were dark on dark). One clump of barrels and pots (far side, shore end), two fishermen at the head, two lanterns. Crates, rack and net removed from it. Rowing boats moored clear of the deck with water round them. Net and fish rack now stand on the shore at the bottom edge, left of the jetty.
- **Lobster-pot tree** at about (+3, -2): 14 high, tiers of 4x4x3 pots (3x3, 2x2, 1), green and brown, four coloured floats, 11 bulbs, a lit gold star, a soft warm pool at night. Clear snow around it.
- **Fairy lights:** 2-voxel instanced bulbs in the coast's one lamp mesh (village colours and twinkle, lit day, dusk, night), 4 voxels apart under each hut's front eave, on the jetty's rail posts and head end posts, round the tree and on the fishing boat.
- **Bunting:** two 21-voxel runs between posts over the town paths; 2-thick straw string, pennants 4 wide tapering to 2, 3 clear between, in red, green, gold, blue.
- **Fishing boat** (22x9) off the jetty head, wheelhouse with a lit window, mast with a top bulb and a line of three bulbs down to bow and stern.
- **Wreaths:** 2x2 on each hut door; a large red-and-white lifebuoy on the lighthouse facing the camera (on a blue board so it stands out from the red and cream bands).
- SCOPE.md updated (Round 1c bullet).

## Checked
- Colour screenshots in `handoff/seaside-*`: day, dusk, night, wide day, CRT day and night (normal and squeezed to 4:3), entry and exit sheets, and jetty close-ups (day, night). No black and white.
- Hidden turnaround: with and without the train, 0 differing pixels for 27.87 s, flip inside the hidden run, in normal and CRT.
- Budget: seaside stop 24 draw calls (was 24), 188k triangles (was 170k), 4 point lights, 14 programs. Heap level across six alternating trips. No console errors.
- Night: tree, jetty and boat bulbs are bright; the station stays dim. The lighthouse lamp and hut windows are also bright (I did not dim them).

## Not checked / my own doubts
- Real CRT hardware and real-time frame rate; a full drift cycle.
- The jetty head is still busy at its 1x size: fishermen, rods, end-post bulbs and the lantern overlap. The walkway reads clearly now, the head less so. I'd cut the head's end-post bulbs or the rods if you want it calmer.
- Bunting posts are chunky (2x2, 11 high) and the string reads as a thick band; the pennants show but are small. No shimmer seen in stills, but I did not run a long pan test on it.
- The tree reads as a colourful cone; individual pots are hard to make out at 1x. Pots are not 'brighter' than the star by design.
- Lifebuoy is hidden at night (not lit).

## Questions for the owner
1. Keep the rack and net at the bottom edge by the shore, or somewhere more central?
2. Should the head lose its end-post bulbs, or the rods, to calm it?
3. Bunting: keep the heavy posts, or tie one end to a hut eave instead?
4. Tree: bigger pots (5x5) for legibility, or leave at 14 high?
