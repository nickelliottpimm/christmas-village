# Handoff

Branch: **`claude/travel-test`**, pushed, **not merged** (and I haven't touched `main`). Polish round on the travel test, as asked. v1.0 on `main` is unchanged.

## What changed
1. **Tree flicker fixed** (`treeGeometry`, `src/village.js`). Each tier's snow band now sits on its tier, 1 high and 2k wide, which is 0.5 wider each side than the tier above, so no two faces share a plane. Heights are the same. The village's trees get the fix too. Side effect you'll see: the snow line now shows on **every** tier, evenly (before, it flickered in and out). See `handoff/tree-closeups-before-after.png`: village trees before and after, with the view shifted 0, 1 and 2 px.
2. **Falling snow in world space** (`src/main.js`). Flakes slide with the scenery at the same rate during a trip, still falling and swaying, and wrap so the cover stays even. 1500 flakes (was 900), because the old square block thinned toward the sides of the screen; the central density matches the old one and the edges are now even.
3. **Shimmer.** Found and fixed one more cause: **shadows**. They used to be redrawn each frame in a frame fixed to the screen, so shadow edges crawled over the scenery. The shadow frustum now slides with the world and the map is redrawn only every 15 frames, or when the view has moved on a step of 32 shadow texels. That also removes the per-frame shadow pass, which was the known dip while the village was in view (now fps is up there, see below).
4. **Thinner woods.** 1035 pines against 1541 (about a third fewer), in uneven clumps (a slow value noise keeps or drops each grid point), plus two open clearings in each stretch. Same length. The placeholder scene's trees are as before.
5. **Dead trees.** Two bare shapes (a tall bare spruce with drooping limbs; a broken, jogged trunk with an upturned limb). Dark trunk 2x2, limbs at least 1 voxel (about 2.8 px), no snow. One stand in each stretch, at screen x 320 and 920: ~90 units wide, about 20 dead trees on open snow with the odd pine, sitting mostly above the line. Instanced like the pines, no cast shadows, and only in the trip's chunks (not the village).
6. SCOPE.md updated (tree overlap, world-space snow, thinner woods and clearings, dead stands, the shadow change). New tools listed in CLAUDE.md.

## Checked
- **1 px pan** (`tools/pan-check.js`, snow, smoke and train hidden, time held, 6 pans at each of 6 places, 459,360 px each): interior mismatches are **0** at 4 of 6 places by day and night, **4** at x=300 and **8** at x=330 (one 2:1 edge on pixel centres that flips; day and night identical). Everything else that differs is in the outer 8 px at the left and right edges, where new content is entering (4-15 px per place). The village leaving and arriving (shadows and all) are 0 interior. Full table in `handoff/pan-check.txt`.
- **Flakes move with the world** (`tools/snow-check.js`): over a whole trip (5668 frames, 1895 units of slide) every tracked flake moves exactly with the scenery every frame, largest deviation 0.0000, including the loop-reset frame. **No jump at the reset.**
- **Loop reset picture:** the frame just before the shift home (view 1340) and just after (view 0) are identical: 0 of 76,800 px, day and night. (This needed the shadow grid to be aligned to the village rather than the world origin; before that fix 413 px differed.)
- **Dead stands read in black and white, day and night, and in CRT mode squeezed to 4:3:** looked at them all in `handoff/` (`woods-stand1-*`, `woods-stand2-*`, `woods-thin-*`; `-crt-*` is stretched at 1280x720, `-squeezed` is back at 4:3; `woods-dead-stands-sheet.png` has the overview). The dead trees read as dark, ragged vertical shapes against snow, nothing like the pines. In black and white at night they are the darkest things in the woods; where they stand against pines the contrast is mainly shape, since the pines are dark too.
- **Frame rate and memory vs the last handoff build, same container, real time with `?debug=1`** (software GL, so compare the two, not the figure):

  | Where | Before (fps avg / min) | Now (fps avg / min) |
  |---|---|---|
  | Village, no trip | 21.2 / 16.8 | 20.2 / 18.4 |
  | Gliding, village in view | 18.4 / 15.1 | 22.1 / 19.2 |
  | Woods and scene | 28.3 / 20.2 | 29.2 / 22.4 |

  Draw calls: village 52 with the shadow pass (same), peak 56 on a trip (same); woods frames average about 34 either way. Triangles in the woods drop from ~140k to ~105k.
- **Memory across 4 simulated trips** (`tools/trip-check.js`, after GC): start 19.96 MB, then 21.54, 21.59, 21.61, 21.67 MB (before: 19.83, 21.25, 21.41, 21.45, 21.46). Level after the first trip (+0.02 to 0.06 MB per trip). It's about 0.2 MB higher than before (the dead-tree shapes and the extra flakes). Geometries 38 (was 36: the two dead shapes), textures 6, shaders 13, as before.
- Per-frame view steps in a trip are unchanged (0 or 1 px, 4 frames of 2 px, plus the one shift home). No errors in the console in any run.
- CRT check (`tools/crt-check.js`): 0 of 76,800 source pixels differ at 1920x1080. At 1280x720 it showed **1 pixel** on the first run in 2 of 3 sessions and 0 on every other run (the old build showed 0 in my one run of it). I haven't found what it is.

## Not checked
- Not run on your TV or your machine; the frame rates above are software rendering.
- I haven't watched the whole trip in real time myself; I looked at stills and ran the checks.
- The one-pixel CRT difference above is unexplained.
- Shadows in the woods: the trip's trees cast none, as before.
- Dead trees are quite dark brown (0x3b2a22 / 0x2f2019). If you want them more distinct from the dark pines at night, the palette entries are `deadwood` and `deadwood2` in `src/vox.js`.

## Questions for you
- Are the dead stands where you want them (x 320 and 920), and is about 20 dead trees each right, or do you want fewer?
- Is the snow line on every pine tier (village included) what you want? It is the intended, stable version of the old look, but it's more snow than you'd ever see on the flickering one.
- Do you want the clump size or the clearings changed? (`CLEARINGS`, `CLUMP_LO/HI` in `plantChunk`.)

Screenshots are in `handoff/`: the usual day, dusk, night and black and white set refreshed, the six trip stages and `trip-loop-sheet.png`, the woods and dead-stand shots, `tree-closeups-before-after.png`.
