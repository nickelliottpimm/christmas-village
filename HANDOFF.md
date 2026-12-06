# Handoff: seaside round 2b (the white patch on the night water)

Branch: `claude/seaside` (not merged into main; no PR). Everything else is as it was.

## Reproduced first
Seaside at night, left running: after about 12 s a large pure-white area covers the water round the fishing boat and the lighthouse point, with a hard edge. Screenshots: `bug-before-night-white-patch.png` and `bug-before-night-white-patch-crt-squeezed-4x3.png` (full frame, 14 s in). Logging the sea's colour buffer showed channels up to 5.1 (and a rise of 5.0 over base) at night; day 0.69.

## The cause (not quite the one suspected)
The lamp weight was already clamped to 0..1 when built (`Math.min(1, lamp)`), and added only 0.05, so it could not saturate. The bug was the beam hint's angle wrap. The beam's angle grows without limit (time x 2 pi / 12), and my wrap (`if (df > pi) df = 2 pi - df`) is only right up to 2 pi. From the second turn on, the difference came out large and negative, `df < 0.2` was true across a wide area, and `(1 - df / 0.2) ** 2` became about 25,000 times the 0.07 term. My earlier checks held the beam at a fixed angle or looked at the first seconds, so they missed it.

## Fix
- The angle difference is taken modulo 2 pi into -pi..pi, then made positive.
- The lamp hint is capped lower: weight 0..1, 0.025 at the very most.
- A guard after the terms are summed: no channel more than 0.15 over its cell's own base colour, so none above 1. The beam's add stays at most 0.07. (The guard also trims the foam's brightest peaks very slightly, since foam alone could reach +0.22 on the shallowest cells; it is not visible.)

## Proof
- `tools/water-frames.js` now has the guard check: day, dusk and night, normal and CRT, 36 s of every frame (three full beam turns, the beam free-running past 2 pi) over the **whole sea, 7,305 cells**. Result: **0 cells over the limit in every frame, in all six runs**; the highest channel anywhere is 0.70 (day 0.69), the largest rise over base is exactly 0.15 (the guard).
- Full-frame colour after the fix, in the same conditions as the bug (14 s in): `fix-after-night.png`, `fix-after-night-crt-squeezed-4x3.png`, `fix-after-dusk.png`, `fix-after-dusk-crt-squeezed-4x3.png`. The water near the boat and the lighthouse is only slightly warmer than the rest.
- Frame sheets (12 frames, 1.5 s apart, including the boat, the lighthouse and the turning beam): `water-day-sheet.png`, `water-dusk-sheet.png`, `water-night-sheet.png` and the `water-crt-*` versions (CRT squeezed to 4:3).
- The regular set is refreshed too: `seaside-day/dusk/night.png`, `seaside-crt-*`.
- Water pixel-to-pixel change over 30 s: at most 1 level of 255 by day and night (normal and CRT).
- Hidden-train check (`seaside-check`, CRT, night): 0 pixels differ over the whole hidden run; turn-round inside it. Draw calls unchanged from round 2 (seaside stop 30 by day, 32 at night), programs 14, point lights 4, no console errors. No black-and-white images in `handoff/`.

## Not checked / noted
- At dusk the pixel-change measure (`water-dusk` line in the tool output) shows one frame where everything in the frame, snow included, steps by up to 17 levels about 3.4 s after jumping the clock to dusk with `set()`. It is global lighting settling after the jump, not the water (a snow patch does the same); real time never jumps. I did not look into it further.
- Real-time frame rate on hardware (software GL only).

## Questions for the owner
- None.

Branch: `claude/seaside`
