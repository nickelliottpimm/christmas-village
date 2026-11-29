# Handoff

Branch: `claude/awesome-mendel-8cir66`, pushed. **Stage 2 is on the branch only, not merged.** `main` is still step 3 (`588b920`).

## Screenshots (`handoff/`)
- **4:3 (960x720 = 3x the 320x240 base):** `day.png`, `dusk.png`, `night.png`, `bw-day.png`, `bw-night.png`, `safe.png` (safe-area guide on).
- **16:9 normal mode, 1280x720:** `wide-16x9-day.png`, `wide-16x9-night.png`.
- **The halt without a train:** `halt-empty-day.png`, `halt-empty-night.png`. The train is at the halt in the others, except dusk, where it's running.
- **CRT:** `crt-1280x720.png` (`?crt=1`).

## Each item, and where to see it
1. **No sky.** Sky strip, treeline and stars removed. Snow fills the screen, with trees scattered across the top and none behind the spire. The day/dusk/night shift is unchanged. *All shots.*
2. **Stream.** Moved to the right edge of the safe area (sx ~57, far bank inside sx 64), wider (10) and deeper (3), with darker, bluer ice. Nothing runs in front of the stable. *`safe.png`, `day.png`.*
3. **Fences.** Posts and rails sit on the ground and are skipped wherever they'd cross the railway, road or stream. The fence that ran between the stable and the track is gone; the field fence sits behind the stable. *`day.png`.*
4. **Forest.** Thinner, with a ragged edge, stragglers and 4 tree heights. The cabin sits in a clear opening (no trees in front of it). *`day.png`, `wide-16x9-day.png`.*
5. **Halt.**
   - Moved right of centre: platform sx -5..39, low, on the near side of the track, with a cream edge line.
   - The shelter sits just past where the engine stops, so it shows with a train in; the nameboard is at the left end and a lamp is by the shelter.
   - Clear of the forest, the road crossing and the bridge. *`halt-empty-day.png` vs `day.png`.*
6. **Market.** The lamp behind the market, on the road up to the church, is removed. The church door is clear. *`day.png`.*
7. **Rises and bridge.**
   - Rises are broad and gentle. The ground now steps 1 unit at a time, and the step faces are shaded almost like flat snow, so there's no outline.
   - The bridge, at the stream's new position: stone abutments down to the ice, two deep iron girders, and uprights with a top rail on the near girder. *`day.png`, `halt-empty-day.png`.*
8. **Window glow joins its window.**
   - Each front window lights the wall below it, and the glow on the snow starts at the wall.
   - The gap was snow banked along the walls covering the glow's bright edge; there's now no banked snow under windows. *`night.png`.*
9. **Deer.** Three at the forest edge, each in its own patch of open snow and apart on screen. All stand well above the track and train. *`day.png`, `dusk.png`.*
10. **Tree brighter than the snow under it at night in B&W.**
    - It's now its own mesh with a night glow and denser bulbs, with no glow pool at its foot and a higher, gentler real light.
    - I also softened the square's corner lamps and the stall glows.
    - Measured in `bw-night.png`: tree ~142 grey levels against ~103 for the snow under it.
11. **Stable.**
    - Now a gabled shed rather than a gate: full back and side walls, an open front with a lintel, a straw floor.
    - At night the inside of the back wall glows warm, so the near-black figures and manger read as silhouettes. Lantern and star.
    - *`night.png`, `dusk.png`.*

**Spire against the snow in B&W:** ~106 grey levels against ~179 by day, ~49 against ~94 at night.

## `?debug=1` before and after
These are from this container's software renderer, so the fps here isn't your machine's. You had 30 fps before.

| | Before | After |
|---|---|---|
| fps (software GL) | 17.7 day / 17.6 night | 15.0 day / 19.7 night (noisy) |
| Draw calls, plain frame | 27 | 28 with the train in, 24 without |
| Draw calls, shadow frame | 38 | 41 / 37 |
| Triangles, plain frame | ~198k | ~222k (+12%) |
| JS heap after garbage collection | 16.4 MB | 19.0 MB |
| Load | ~0.5 s | ~0.55 s |

The per-frame load rose modestly (+12% triangles, +1 draw call), so I'd expect 30 fps to hold. Please confirm with `?debug=1`.

## Checked
- `npm run build` works. No console errors in the screenshot runs, the CRT check, the debug runs or the soak.
- `?crt=1` matches normal mode pixel for pixel (0 of 691,200 differ).
- 1-hour simulated soak: heap flat at ~19.3 MB, object counts constant.
- Real point lights are still 4. The forest uses 4 reused shapes, drawn instanced.

## Not checked
- Nothing seen on the CRT. The stable figures and the halt nameboard are small and may not read at that size.
- Real frame rate on your machine.
- The nameboard is a plain board with a dark band; there's no lettering, because letters would be under 2 px.

## Questions for you
1. Is the market tree's glow and colour right, or too bright and busy now?
2. The rises are quite faint now that they have no outline. Is that the right amount?
3. OK to merge stage 2 into `main` after you've looked?
