# Handoff

Branch: `claude/awesome-mendel-8cir66`. **Merged into `main`** (fast-forward): no errors in any run.

## Screenshots (`handoff/`)
- Asked for: `night.png`, `bw-night.png`, `crt-1280x720.png`, `crt-1920x1080.png`.
- Both CRT shots squeezed to 4:3, as the modulator does, to check the proportions: `crt-1280x720-squeezed-4x3.png`, `crt-1920x1080-squeezed-4x3.png`.
- Also refreshed: `day.png`, `dusk.png`, `bw-day.png`, `safe.png`, `wide-16x9-*.png`, `halt-empty-*.png`.

## What changed
1. **C key and "C: CRT stretch" button.** Switches CRT mode on and off live: no reload, and the time of day carries on. It also updates the address (adds or removes `?crt=1`), so a reload keeps the mode. `?crt=1` still works on its own.
2. **CRT shape fix.**
   - The picture now fills the largest 16:9 area of the window, centred.
   - At 1280x720 it is still exact, 4x across and 3x down.
   - At 1920x1080 it's now 6x by 4.5x, the correct 1.333 stretch, where before it was 6x by 4x (1.5, too wide). Rows there alternate 4 and 5 px tall, which is the trade for the right shape.
   - The safe-area guide stretches with it.
3. **Tree bulbs.**
   - Bulbs are now spread evenly round each tier in angle order: every 2nd rim cell on the wide lower tiers, sparser near the top.
   - They sit only on rim cells whose tops show, so none are hidden.
   - The needles are still dark green (median ~38 grey levels in B&W at night).
4. **Stable.**
   - The glow on the snow is about a quarter of the area it was, its real light is at half power, and the back wall glows a deeper warm orange.
   - The figures still read as dark silhouettes against it.
   - Measured in B&W at night with no falling snow: the tree has ~1150 pixels brighter than 180, against ~680 for the stable and its glow, in a box nearly twice the size. The tree is clearly the brightest focal point.
5. **SCOPE.md and CLAUDE.md:** the C key and the CRT shape rule are recorded.

## Checked
- `npm run build` works. No console errors in the screenshot run or `tools/crt-check.js`.
- **`tools/crt-check.js`** (rewritten for the new rule):
  - 1280x720: canvas 0,0,1280,720, scale 4 x 3.
  - 1920x1080: canvas 0,0,1920,1080, scale 6 x 4.5.
  - Both give a pixel aspect of 1.3333, and squeezed back to 4:3 all 76,800 source pixels match normal mode.
  - C key: on gives `?crt=1` and fills 1280; off gives an empty query and back to normal. The page did not reload (a marker set before the key presses survived).
- Draw calls and triangles: unchanged apart from ~20 more tree bulbs, which add nothing (they're instanced).

## Not checked
- On the TV and modulator. The 4.5x vertical scale at 1920x1080 gives slightly uneven rows; whether the CRT shows that is for you to judge.
- The Vercel deploy itself: `main` is pushed, but I can't see the Vercel project.
- I didn't run the soak this time. Nothing that runs per frame changed apart from the C key handler.
- Pre-existing and unrelated: in normal mode at 1280x720 the canvas is 1281 px wide, because of whole-pixel rounding. It's been that way all along.

## Questions for you
1. At 1920x1080 through the modulator, are the uneven rows visible? If so, 1280x720 output is the exact option.
2. Is the stable's glow now right, or should it go dimmer still?
