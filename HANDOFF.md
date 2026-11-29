# Handoff

Branch: `claude/awesome-mendel-8cir66`, pushed. **Step 2 is merged into `main`** (fast-forward to `c74e9ab`, build checked), so Vercel can show it. **Step 3 is on the branch only**, not merged.

## Screenshots (`handoff/`)
- `day.png`, `night.png`, `bw-day.png`, `bw-night.png`: the three you asked for, plus B&W by day. 960x720 = 3x the 320x240 base, zoom 2.
- `dusk.png`, `safe.png` (safe-area guide on) and `crt-1280x720.png` (`?crt=1`, night).
- The clock is paused and the train placed for each shot. It sits behind the houses so it doesn't hide the deer or the stable; at dusk it's on the front-left straight.

## What changed
1. **Church clock lit at night.**
   - 4x4 clock faces on the two tower faces the camera sees, above the nave roof. They are gold by day and lit pale at night, and the belfry openings above them glow dimly.
   - Measured in `bw-night.png`: the clock reaches ~242 grey levels against ~19 for the sky beside the spire.
2. **Square lamps** moved to the square's left and right corners as seen on screen. Nothing now stands on the line to the church door or the tree. They are still the 2 real lights they were.
3. **Track:** unchanged, no rails.
4. **Snowman** moved to the front corner, right of the tree's line, with open snow behind it on screen. One pass, as asked.
5. **Step 3**
   - **a. Christmas market.**
     - Big tree in the middle: 5 tiers, light snow, ~30 coloured bulbs that twinkle, a lamp-bright star, a large warm glow on the cobbles and a real light. It's the brightest thing at night (~247 grey levels in B&W).
     - Its top is at y 20, which on screen is below the church door and far below the spire.
     - 4 stalls on the back edges of the square: timber, posts, a counter with goods, a striped awning (2-wide stripes), snow on the roof, lights under the awning and a glow in front.
     - The back corner of the square stays open, so the view of the church door is clear.
   - **b. Nativity stable**, front right.
     - Open front facing the camera, lean-to roof tall at the front so you can see in, straw floor.
     - Mary, Joseph and the manger inside, a lantern under the eave and a star above.
     - Warm glow on the snow plus a real light.
   - **c. Deer**, front left. Three dark deer in a staggered line (one grazing, one stag, one standing) with pale rump patches, and pines at either end so none stand in front of them. All kept low enough that nothing rises over the square's front edge.
   - **d. Hills** as a backdrop.
     - A ridge just outside the tile on the two back sides, coloured from the sky each frame: a little lighter by day, barely visible at night.
     - Shaped from a target outline on screen, low behind the church and rising to the sides, so the spire stays clear against the sky.
     - My first version used round hills set far back. They came out huge on screen, because further back means higher in this view, so I replaced them.
   - **Real lights:** 4 (+2: tree and stable).
6. SCOPE.md records the hills-as-backdrop decision, the lamp move, the lit clock, the market and front-area layout, and no rails.

## Checked
- `npm run build` works. No console errors in the screenshot runs, the CRT check or the soak.
- `?crt=1` still matches normal mode pixel for pixel (0 of 691,200 differ).
- Everything important is inside the safe area. Only the hills reach past it, which is fine for a backdrop.
- Cost: 28 draw calls (21 without the shadow pass, was 26 / 19) and 4 point lights. Over a 3-hour simulated run the heap settles at ~12.6 MB with constant object counts.
- Day, dusk, night and both B&W shots, looked at closely around the tree, church, stable and deer.

## Not checked
- Nothing seen on the CRT yet, including whether the deer and stable figures read at that size. The figures are 2x2 voxels, so they may not.
- Real-hardware frame rate with 4 point lights. Each real light costs every lit pixel, and weak TV hardware is where that would show.
- The stable is the weakest read by day: mostly roof and timber. Its warm glow carries it at night.
- The deer took three passes to stop overlapping. They still touch a little on screen.

## Questions for you
1. Do the deer and the stable's figures read on the CRT, or should they be bigger?
2. Is the tree bright enough as the focal point, or too much? Its glow is the brightest area at night.
3. Should the hills be more visible by day? I kept them faint.
4. OK to merge step 3 into `main` after you've looked?
