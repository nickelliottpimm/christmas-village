# Handoff

Branch: `claude/awesome-mendel-8cir66`, pushed.
- **`main` = step 3** (`588b920`), merged at the start of this session as the fallback.
- **The new layout is on the branch only.** I won't merge it until you approve.

**Stage 1 blockout done. Stopped for your OK.**

## Screenshots (`handoff/`)
- Asked for: `day.png`, `night.png`, `bw-day.png` (960x720 = 3x the 320x240 base), and `wide-16x9-day.png` (normal mode at 1280x720).
- Also there: `wide-16x9-night.png`, `dusk.png`, `bw-night.png`, `safe.png` (safe-area guide on), `crt-1280x720.png` (`?crt=1`).
- The train is parked at the halt in all except dusk, where it's running.

## What's in the blockout
- **No island, no hills.** One coarse snow heightfield (2x2x2 voxels) runs past the left, right and bottom edges, covered out to 21:9. `wide-16x9-*.png` shows the 16:9 case.
- **Sky strip** about 20% high, edged by an irregular distant treeline. The treeline is tinted from the sky and dips behind the church, so the spire stands clear.
- **Left:** a pine forest running off the frame. It uses 3 reused tree shapes, each built from a few boxes and drawn as one instanced mesh per shape.
  - The deer stand at the forest edge, each in its own patch of open snow.
  - A cabin sits in a clearing higher up.
- **Middle:** a looser town. The church sits upper middle with its spire against the sky, 4 houses spread around it, and the market square (tree, 4 stalls, corner lamps) has open snow round it. The snowman is beside the square.
- **Right:** open rural ground with the frozen stream (carved into the ground, ice coloured), the stable on its own low rise, a lone farmhouse, 3 fence runs and a few trees.
- **Railway:** straight and flat across the lower part, edge to edge, so the train is seen side-on.
  - A halt with a platform and shelter sits left of centre, a girder bridge carries it over the stream, and the road crosses it on the level.
  - It never comes near the market.
- **Train timetable:** it arrives from off screen, slows, stops at the halt for 9 s, leaves, then there's a quiet gap of 20-45 s. About 3 runs in 10 come the other way.
- **`?debug=1`:** frame rate, draw calls (with and without the shadow pass), triangles, JS heap, geometries and textures, time running, time of day and train state.
- **Real lights:** still 4, no new ones.
- **Code:** everything is placed by screen position: `G(sx, sy)` in `src/village.js` turns a spot on screen into a ground point. The house, church, stall, stable, deer and train models are unchanged, only moved.

## Checked
- `npm run build` works. No console errors in any screenshot run, the CRT check, the debug check or the soak.
- `?crt=1` still matches normal mode pixel for pixel (0 of 691,200 differ).
- Everything of interest is inside the safe area (`safe.png`). The forest and ground run past it on purpose.
- **Timetable**, over 10 simulated minutes: 6 arrivals, each stopped at the halt for 9 s then left, with 20-45 s gaps. 2 came right to left, 4 left to right.
- **Cost:**
  - 38 draw calls (27 on frames without the shadow pass), up from 28 / 21. ~287k triangles across both passes, mostly forest and ground.
  - Over a 1-hour simulated run the heap is flat at ~16.7 MB, with constant object counts.
  - Page load ~0.5 s in the headless browser.

## Not checked or not done yet
- **Nothing seen on the CRT.** On the TV, run it with `?debug=1` for real frame rates. The triangle count roughly doubled; if it's too slow, the forest trees and the ground are where to cut.
- **Halt:** while the train stands there it hides the platform and shelter, so the halt only reads when the line is empty.
- **The third deer** (lowest) stands just above the track and is partly behind the train when it's at the halt.
- **Still wanted, not done** (stage 2, once you OK the layout):
  - The tree brighter than the snow under it at night in B&W. Right now the glow under it is brighter than the tree.
  - The stable with a back wall and a warm lit inside, figures as silhouettes.
- **Shadow detail:** the shadow map now covers the whole visible ground at 1024, so shadows are coarser than before (~3.4 texels per world unit). They look fine in the shots but need the CRT.

## Questions for you
1. Is the layout right: forest left, town middle, rural right, railway low? Anything to move before stage 2?
2. Sky strip height and treeline: right as they are?
3. Is the halt in the right place (left of centre, where the road crosses), or should it move so the train doesn't stop right next to the deer?
4. Are 2 lone homes right (farmhouse right, cabin in the forest)?
