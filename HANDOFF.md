# Handoff

Branch: `claude/awesome-mendel-8cir66`. **Merged into `main`** at your request (fast-forward), so Vercel shows the new layout. The previous `main` was step 3 (`588b920`) if you need to go back.

## Screenshots (`handoff/`)
- Asked for: `day.png`, `night.png`, `bw-day.png`, `bw-night.png` (960x720 = 3x the 320x240 base).
- Also there: `dusk.png`, `safe.png` (safe-area guide on), `wide-16x9-day.png`, `wide-16x9-night.png`, `halt-empty-day.png`, `halt-empty-night.png`, `crt-1280x720.png`.

## What changed
1. **Tree: dark green, distinct bright bulbs and star.**
   - The pale look came from the night glow I added last round, which lifted every needle toward pale green; I removed it. Less snow on its rim, too.
   - The bulbs are spaced so each one reads on its own against the dark green.
   - The bulb colours are now light tints (red, gold, green, blue, warm white), so they also read bright in black and white. This changes all fairy lights, including those on the houses and stalls.
   - Its real light now stands out in the square, so it lights the cobbles rather than the needles. Still no glow pool at its foot.
   - Measured in `bw-night.png`: tree median ~37 grey levels against ~77 for the snow under it, so it reads as a dark shape on the snow, with ~460 bulb pixels brighter than 170. The star and bulbs make it the brightest focal point in the square.
2. **Stream: gentle bends.**
   - It's now a smooth curve swinging between sx 49.5 and 60.5, about two gentle bends over the screen height, still inside the safe area (far bank within sx 64).
   - It bows away from the farmhouse and passes to the right of the stable, never in front of it.
   - It crosses the track at sx 55, and the bridge moved there with it.
   - The field fence still stops short of it, and the trees near it still skip it.
3. **SCOPE.md:** extras stay parked until the overnight test passes on real hardware. The tree and stream decisions are updated.

## Checked
- `npm run build` works. No console errors in the screenshot run, the CRT check or the soak.
- `?crt=1` still matches normal mode pixel for pixel (0 of 691,200 differ).
- 40-minute simulated soak: heap ~19.3 MB, object counts constant.
- Draw calls and triangles are unchanged from stage 2 (24-28 plain, 37-41 with the shadow pass, ~222k triangles plain).

## Not checked
- Nothing seen on the CRT.
- Real frame rate on your machine. The load is the same as stage 2.
- The Vercel deploy itself: I pushed `main`, but I can't see the Vercel project to confirm it built.

## Next
- Overnight run on the real TV with `?debug=1` (and `?crt=1` through the modulator). Note the frame rate, memory and running time in the morning.
- Extras stay parked until that passes.

## Questions for you
1. Is the tree right now: dark enough, with bright enough bulbs?
2. Do the stream's bends read as water on the CRT?
