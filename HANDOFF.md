# Handoff

Branch: **`claude/travel-test`**, pushed, **not merged**. It's built on `claude/deer-drift` (also not merged), because the test has to keep burn-in drift working and drift lives there. Merging this branch brings the deer and drift too. `main` is still the curved railway (`55fe62b`).

## The travel test (rough)
- **When:** now and then (1 in 4 departures to the right), or on demand with **J** (new "J: journey" button). J brings a train in from the left if the line is empty; it stops at the halt, then leaves on the trip.
- **The route** (screen units along the line):
  - village (0)
  - dense woods (170-570)
  - an empty placeholder scene with a halt at 670, where the train stops 9 s
  - dense woods (770-1170)
  - the village again at 1340, arriving from the left; the train stops at the halt there
  - then the normal timetable carries on
  - A trip takes about 3 minutes.
- **The track** is one unbroken line: the village's S-curve, level through the woods, easing from the right-hand level to the left-hand level out of sight in the second woods.
- **The glide:** same camera angle, sideways. The whole scene slides under the fixed camera, so the snow, sun and shadows stay centred.
  - It moves in whole render pixels. Per frame in a trip the view moved 0 px (2991 frames) or 1 px (2672 frames), and 2 px only 4 times, so there's no shimmer.
  - The one big step is the invisible shift home at the end.
- **Loading only what's near the screen:**
  - The trip is built in 100-unit chunks (track, trees, the halt) when within 290 units of the view, one per frame, and disposed beyond 360. At most 6 exist at once; off-screen chunks are culled.
  - Off screen, the village's meshes are hidden but its lights stay on, so no shader recompiles.
  - While the view is in the placeholder scene, the village is moved ahead to wait one loop on.
  - On arrival everything shifts back by 1340 in one frame, and nothing visible changes (compare `trip-5-arriving.png` and `trip-6-home.png`).
- **Shader hitches:** every shader is compiled at load, so none compiles mid-trip.
- **Drift and CRT:** both work during trips (drift moves the frustum, the trip moves the scene). The CRT check still matches normal mode pixel for pixel at 1280x720 and 1920x1080.
- **Shadows:**
  - They redraw every frame while the view glides, so village shadows don't slide.
  - The trip's woods trees and track cast none, to keep that affordable; the dense woods read fine without them.

## Screenshots (`handoff/`)
- `trip-loop-sheet.png`: the full loop at a glance. The stages are also separate: `trip-1-leaving` to `trip-6-home`, 960x720 = 3x the 320x240 base. The time of day moves on during the trip, so they run from day to night.
- `trip-crt-woods.png`: CRT mode at 1280x720 in the woods.
- The usual set (day, dusk, night, black and white, CRT plus squeezed, 16:9, halt empty, train steep) is refreshed.

## fps and memory across trips
**`?debug=1` in real time** (software GL in this container, so the fps isn't your machine's; it's capped at 30). The first run found a problem, described below.

| Where | fps (first version) | fps (now) | JS heap |
|---|---|---|---|
| Village, no trip | 17-19 | 17-19 | 21-23 MB |
| Gliding with the village in view (leaving, arriving) | 11-12 | 12-15 | ~21-23 MB |
| Woods and placeholder scene | 8-12 | 29.5-30 | ~22-23 MB |

- **Found and fixed.** The woods were slow because every loaded chunk was drawn, off-screen ones included, and drawn again in the shadow pass every frame. I turned on culling for chunks and stopped the trip's woods casting shadows. Woods frames now cost about a third of a village frame: ~85-105k triangles and 30 draw calls, against ~330k and 52.
- **Still there:** a dip while the view glides with the village in sight, at the start and end of a trip. That's the shadow redraw every frame with the village's casters. On your machine it may or may not drop below 30; please check with `?debug=1`. If it does, the next step is redrawing shadows every second frame while gliding.
- **Memory across 4 simulated trips** (`tools/trip-check.js`, after garbage collection):

  | | Heap | Geometries | Textures | Shaders |
  |---|---|---|---|---|
  | Start | 19.85 MB | 36 | 5 | 13 |
  | After trip 1 | 21.38 MB | 37 | 6 | 13 |
  | After trip 2 | 21.44 MB | 37 | 6 | 13 |
  | After trip 3 | 21.49 MB | 37 | 6 | 13 |
  | After trip 4 | 21.50 MB | 37 | 6 | 13 |

  The first trip's rise is one-time: the trip ground's texture and geometry are uploaded on first view. After that it's level (+0.01-0.06 MB per trip). The real-time run showed the same over 2 trips.

## Also recorded in SCOPE.md
- The travel test, with a deadline of 7 Dec.
- CRT sessions run 6 hours at most: no overnight running, so no overnight fade-out. The long-run test is now a 6-hour run.
- The website will embed the page. It must work in an iframe; not yet tested embedded.

## Not checked
- On your machine or the TV: the real fps, especially the glide near the village, and whether 1-px steps at ~12 units a second look smooth.
- Inside an iframe.

## Questions for you
1. Is the glide speed right? It follows the train (max 12 units a second, easing in and out).
2. 1 in 4 departures to the right becomes a trip. More or fewer?
3. What should the placeholder scene become?
4. OK to merge `claude/travel-test` (with the deer and drift) into `main` after you've watched a loop?
