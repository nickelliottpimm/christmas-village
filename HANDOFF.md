# Handoff: round 1g (track bugs from 1f fixed, then jetty and tree-foot polish)

Branch: `claude/seaside` (not merged into main; no PR). Village and workshop layouts untouched.

## The three bugs: causes, and proof
All three came from my 1f track curves. I reproduced each before fixing (`tools/track-check.js`, `tools/track-shots.js`; "before" shots are `handoff/bug1-before-train-off-rails-village.png` and `handoff/bug2-before-doubled-track-woods.png`).

1. **Train off the rails in the village.** Your suspicion was right. The seaside line was `TRACK_RIGHT + WOODS_SEA(X)` up to the bend, so it ignored the village's own S-curve; the village mesh still drew `trackSy`. Reproduced: at X 40 the loco was at sy -22.0 and the drawn track at -35.6 (13.6 units, up to 20 at the halt). There was also a smaller seam in *both* trips: the first-woods wave began at X 120, but the village mesh draws a level track to X 170 and the chunks start at 170, so the line stepped 1.4 units where they met (113 frames with the loco off the track in the workshop trip), and the same at the way home (X 1170 to 1220).
2. **Doubled, jumping track.** Also as you suspected. Chunks beside the village are built while no trip is on, against the workshop line. The seaside line then differed, so at departure those chunks stayed with the other line's track: two tracks overlaid about 5 units apart at X 250, the train on neither (1,502 chunk-vs-line mismatch frames in the seaside trip).
3. **Track through dead trees.** The stands and pines were kept 6 units above and 18 below the line, read at the tree's centre only; on a sloping line a trunk or limb could sit on the sleepers, and in the seaside trip the stands had been laid against the other line.

**Fixes**
- One shared line. `seaSy` is `tripSy` up to the seaside's bend (X 541); `WOODS_SEA` is removed (your simple fix). First-woods wave: X 180 to 520, level at both ends (1.5 waves, 10 units, steepest 0.24). Second-woods wave: X 780 to 1170 (1 wave, steepest 0.24). They start after the village mesh (to 170) and end where the village copy begins (1170), so every drawn piece meets the line. The workshop's level stop and the seaside's bend are unchanged.
- Trees: every pine and dead tree is kept out of the band from 18 below the line to 14 above it, with the line read across the tree's width (+-8 x). The dead stands moved up 4 units (28 above the line, was 24) to keep their size; they still lost a few trees: 19 dead trees in the workshop trip (was 23), 9 in the seaside trip (was 12 before the change). Silhouettes and the ellipse sizes are as before.

**Per-frame check, `node tools/track-check.js .`, final result (both trip kinds, whole trips, every frame):**
- workshop trip, 5,955 frames: loco off the drawn track by more than 1 px in **0** frames (worst 0.00); no track missing under it; chunks laid against a line that differs from the trip's: **0**; chunks built in view: **0**.
- seaside trip, 5,488 frames: same, all **0**.
- static scan of the drawn track: biggest step 0.31 per unit in the workshop line (the village's own curve) and 0.44 at the seaside's bend (as before); the two lines differ by at most 0.02 below X 545.
- trees against the real curve: **0** pines or dead trees in the band (workshop 1,120 pines and 19 dead; seaside 491 and 9).
- "Drawn track" there is the line the chunk's track and the village mesh were actually laid with (the geometry code uses the same functions), not a pixel read; the screenshots are the pixel proof.

**Screenshots** in `handoff/track/`, both trip kinds, day and night, normal and CRT squeezed to 4:3 (`fix-<kind>-<day|night>[-crt]-<position>.png`): village leaving (X 41 and 121), woods (251, 330, 470), the stop, the way back (seaside: 469, 329, 250, 89; workshop: 851, 1001, 1131, 1261, 1340). Each has a console line in the tool output with loco and drawn-track heights equal. Also refreshed: `trip-*.png`, `woods-*.png`, `workshop-*.png`, `seaside-*.png`.

## Polish
4. **Jetty.** The head is a clear T (6 thick, 20 long) with three bollards on its front edge (two corners and the middle). The two lamps are now lamp posts: a slim brown post, an arm reaching over the planking and a lit lantern under a red cap hanging from the tip (the old ones read as figures). Close-ups: `seaside-jetty-closeup-day/night.png`.
5. **Tree foot.** Pot tops are warm-lit squares so they show at night, pots and rope are lighter; the tree's star, bulbs and pool are still the brightest. Close-ups: `seaside-tree-closeup-day/night.png`.

## Also checked
- `seaside-budget` over six alternating trips: programs 14, point lights 4; seaside stop 26 calls by day, 28 at night; workshop stop 38; heap level (seaside 27.9, 28.6, 28.7 MB; workshop 26.3 to 26.7 MB).
- No console errors in any tool run. No black-and-white images in `handoff/`.

## Re-run after the final build
- `pan-check`: 0 to 4 stray interior pixels of 459,360 per 1 px pan, as in 1f (worst 4 at the workshop's arrival, 3 in the first woods at night). `snow-check`: flakes slide with the world, loop reset 0 px. No errors.

## Not checked
- Real-time frame rate on hardware (software GL only).
- The hidden-train pixel test (`seaside-check`) was not re-run after this round's jetty change; the track change does not touch the station.

## Questions for the owner
- The pot tops now glow like candles at night. Too strong, or about right?
- The stands are slightly thinner (9 to 10 dead trees each, was 11 to 12). Want them back to 12 with a wider stand, or is this fine?

Branch: `claude/seaside`
