# Handoff

Branch: **`claude/curved-railway`** (new, started from the current `main`), pushed. **Not merged.** `main` is still `ea5f017`.

## Screenshots (`handoff/`)
- Asked for:
  - `day.png`, `night.png`, `bw-day.png`, `bw-night.png` (960x720 = 3x the 320x240 base). The train is at the halt in these.
  - CRT: `crt-1280x720.png`, `crt-1920x1080.png`, plus both squeezed to 4:3 (`crt-*-squeezed-4x3.png`). Train at the halt.
  - The train on the steepest part of the curve: `train-steep-day.png`, `train-steep-night.png`.
- Also refreshed: `dusk.png` (train running), `safe.png`, `wide-16x9-*.png`, `halt-empty-*.png` (line empty).

## What changed
1. **Curved railway.**
   - A shallow S-curve on level ground. It comes out of the forest low on the left (sy -24), dips to its low point just in front of the market (sx 4, sy -42), and climbs gently to the right (sy -22), crossing the stream on the bridge.
   - Beyond |sx| 100 it's level and horizontal at both ends, so it runs on off both screen edges for a later journey to continue from.
   - It's defined as screen height against screen x (`trackSy`), with smooth blends.
2. **Train and line follow the curve.**
   - Everything is placed by distance along a sampled centre line. The bed and the halt platform are short segments that bend with it, and the sleepers, bridge parts, crossing and each carriage turn to the local direction.
   - The halt is at the low point (centre sx 4), inside the safe area: a low platform on the near side, a shelter just past where the engine stops, and a nameboard at the left end.
   - The level crossing moved to sx -32, left of the halt, so a standing train never blocks the road; the road was re-routed to it.
   - The bridge is at sx 55, and the stream's curve is anchored so it crosses there.
   - The third deer moved up, clear of the new line.
3. **Foreground below the track:** 3 small pines, a short fence and a small frozen pond (1 deep, slightly lighter ice than the stream). Low and quiet. Nothing crosses the track, road or stream: the fence and trees are checked against all three.
4. **Balance:** the market sits at the middle of the frame, with the track's dip framing it from below. I removed one tree that would have stood in front of the market.
5. **SCOPE.md:** records the curved railway, the halt and crossing positions and the foreground, and the "Next" list is brought up to date.

## Do the carriages look jagged?
**Yes, on the steeper parts.**
- On the climb to the bridge (`train-steep-day.png`) the carriages' long straight edges (the cream stripe, the roof line and the window band) break into 1-pixel steps. At 320x240 a slightly tilted line can only step one pixel at a time.
- At the halt, where the curve is nearly level, they're clean (`day.png`).
- Options for you to choose (I haven't changed it):
  - Accept it.
  - Flatten the curve (less dip, smaller steps).
  - Snap each carriage's heading to a few fixed angles, so they sit level and step at the couplings instead.

## Checked
- `npm run build` works. No console errors in the screenshots, the CRT check, the timetable trace or the soak.
- `tools/crt-check.js`: 1280x720 at 4 x 3 and 1920x1080 at 6 x 4.5 both fill the screen and match normal mode on all 76,800 source pixels when squeezed to 4:3. The C key still works.
- **Timetable on the curve**, 7 simulated minutes: runs both ways, each stopping at the halt for 9 s, then a quiet gap.
- **Cost:** 28 draw calls on a plain frame with the train in, 41 on a shadow frame (was 41 before too). ~308k triangles on a shadow frame, up from ~300k (the curved bed is ~230 short boxes). A 40-minute simulated soak is flat at ~19.7 MB.

## Not checked
- Nothing seen on the CRT. The jagged carriages may look better or worse there.
- Real frame rate on your machine (the load is only slightly up).
- The left end of the line runs through the forest's lower edge; trees nearer the camera partly hide it there, which reads as "coming out of the forest" to me.

## Questions for you
1. The jagged carriages on the climb: accept them, flatten the curve, or snap the headings?
2. Is the dip deep enough to frame the market, or too deep?
3. OK to merge `claude/curved-railway` into `main` after you've looked?
