# Handoff

Branch: **`claude/travel-test`**, pushed, **not merged** (`main` untouched). Trees round. Colour only from here: no black-and-white checks or screenshots.

## What changed
1. **Pine snow in patches, not a ring** (`treeGeometry`, `pineSnowMaterial` in `src/village.js`; village and woods).
   - Each tier's ring is broken into runs of 2-5 cells (never under 2 units), with gaps. Higher tiers carry more snow (cover 0.85 near the top, 0.35 at the bottom), about 1 tier in 5 comes out nearly bare, and the top cap is always snow.
   - Which patches show is chosen on the GPU from the tree's position, so it's the same on every load. The two visible sides don't mirror (each patch has its own random value). Instances are also turned in 90 degree steps by position.
   - That gives far more than 2 variants per size, and **no extra draw calls** (one instanced mesh per size, as before).
   - No overlapping or shared faces: patches are separate cells, with no bottom face and no face turned to the tree. The pan check shows no new flicker (below).
2. **Dead trees reworked.** Four shapes of different heights (about 13 to 26 units): tall bare spruce; jogged, broken medium; short with the trunk forking at once; tall and slim with a Y crown. Limbs are long staircases climbing up and out, with forks leaving them part-way along (steeper or shallower, half a unit to the side so no faces are shared). Nothing under 1 voxel (~2.8 px). Colour lightened a little (`deadwood` 0x56402f, trunk 0x3f2d22) so the limbs show at night. **About 12 trees per stand (11 and 12)**, placed by dart throwing so silhouettes don't overlap (15 x 18 unit exclusion); the odd pine is kept clear of them. Both stands stay at x 320 and 920.
3. **Black and white dropped as a requirement.** Removed from CLAUDE.md (the rule and the handback screenshots) and SCOPE.md (the "night reads in black and white" decision and the measured grey levels). The B key stays. `tools/shots.js` and `tools/woods-shots.js` no longer make B&W shots, and the old ones are deleted from `handoff/`.
4. SCOPE.md has the patch rules and the new dead stands.

## Checked
- **No repeating stripe on neighbouring pines**, village and woods: looked at `handoff/tree-closeups-before-after.png` (zoom 3, colour; village forest and woods, old build left, new right). The before has a ring on every tier; the after has uneven patches, some tiers bare, and neighbours differ.
- **Each dead tree reads as a separate bare tree**, day and night: `woods-stand1-*`, `woods-stand2-*`, `woods-dead-stands-sheet.png`. At night the limbs are dark against the blue snow but still show their forks.
- **`tools/pan-check.js`: no new flicker.** Interior mismatches over 6 one-pixel pans at 6 places, day and night: 0 at four places, 3 at x=300 and 2 at x=330 (last round: 4 and 8; same cause, a slanted edge on pixel centres). Edge-band pixels (new content entering) are 1-13 per place. `handoff/pan-check.txt`.
- Still true: flakes slide exactly with the world (deviation 0.0000, over a whole trip), and the frame before the shift home equals the one after (0 of 76,800 px, day and night). CRT check: 0 of 76,800 differ at 1280x720 and 1920x1080.
- **Draw calls, memory, frame rate vs the last handoff** (same container; software GL):

  | | Last handoff | Now |
  |---|---|---|
  | Draw calls, village (with shadow pass / without) | 52 / 39 | 52 / 39 |
  | Draw calls, peak on a trip | 56 | 57 (4 dead-tree meshes in a stand chunk) |
  | Heap after 4 trips | 21.67 MB | 22.01 MB (21.95, 21.93, 21.89, 22.01: level) |
  | Geometries / shaders | 38 / 13 | 40 / 14 (the tree material has its own shader, compiled at load) |
  | fps, village, no trip | 20.2 | 24.9 |
  | fps, gliding, village in view | 22.1 | 26.0 |
  | fps, woods | 29.2 | 29.2 (min 23.4; was 22.4) |

  The fps rows are higher than last time on the same code path, so treat them as "no worse", not as a gain: the container's speed varies between runs. **Triangles are up a lot**: village frame 326k to 507k with the shadow pass (250k to 350k without), woods frame about 105k to 212k. Each patch is a small box, and hidden patches are still sent to the GPU (collapsed to nothing in the vertex shader). Software GL didn't mind; a weak TV box might. If it does, the cheap cuts are fewer cells per ring (longer minimum runs) or dropping patches on the bottom tiers.
- Per-frame view steps in a trip unchanged (0 or 1 px; 4 frames of 2 px). No console errors in any run.

## Not checked
- Not on your TV or machine; I haven't watched a whole trip in real time. Frame rates are software rendering.
- The patch pattern was judged on stills (day), plus the dead stands at night. I didn't look at every pine at dusk.
- Hidden snow patches still cast shadow (the shadow pass doesn't hide them); the effect is a few unit of shadow inside the tree's own silhouette, and I haven't seen it.

## Questions for you
- Is the snow now too sparse? Patches show on roughly a third to a half of ring cells (top more, bottom less). The numbers are `cover` in `treeGeometry` (0.35 to 0.85) and the 0.2/0.65-1.35 factor in `pineSnowMaterial`.
- Are about 12 dead trees per stand right, or fewer still?
- Is the triangle rise a concern for the real hardware? If so I'll cut the cell count.

Screenshots in `handoff/` (colour only): day, dusk, night, wide 16:9, CRT at 1280x720 and 1920x1080 with the squeezed 4:3 versions; the six trip stages and `trip-loop-sheet.png`; the woods and both dead stands, day and night, normal and CRT (stretched and squeezed 4:3); `woods-dead-stands-sheet.png`; `tree-closeups-before-after.png`.
