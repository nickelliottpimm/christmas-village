# Handoff

- **`main` = curved railway** (`55fe62b`), merged after the foreground fixes.
- **New branch: `claude/deer-drift`**, pushed, **not merged**: the deer animation, the burn-in drift and the idle-hide fix.

## 1. Foreground (now in `main`)
- **Pond:** a clear oval of light ice with a darker rim, so its edge reads in colour and in black and white.
- **Fence:** dropped. There's no room inside the safe area below the halt without crowding the platform.
- **Pine:** the one below the halt nameboard moved left, so the platform has open snow round it.

## 2. Deer (branch)
- **What each deer does:** grazes (head down), lifts its head, looks around, and now and then walks a few steps and stops, each on its own random timing.
  - Looking: the head turns about 43 degrees left and right in fixed steps, so it reads and doesn't shimmer.
  - Walking: the legs alternate standing and striding every 0.28 s, at 1.6 units a second, along the world axes only, so the voxels stay crisp.
- **Where they can go:** each deer stays within 2.5 units of its home, inside its own patch of open snow. The patches are far above the track and apart, so they never cross the track or merge.
- **How it's built:** shared pose parts (body, standing legs, striding legs, head up, head down, stag antlers up and down), one instanced mesh each, one instance per deer, 7 draw calls in all. All matrices are preallocated, and I removed one per-frame array I'd introduced. The deer cast no shadow, because shadows only redraw twice a second, too slowly for movement.
- **Screenshots:**
  - `handoff/deer-poses.png`: the five poses (graze, head up, look left, look right, mid-stride), in colour (top) and black and white (bottom), at 3x the 320x240 base.
  - `handoff/deer-sequence-40s.png`: free running, one frame every 2 simulated seconds for 40 s. Poses, facings and positions change on separate timings, and the three stay apart in every frame.

## 3. Burn-in drift (branch)
- **How far:** +-3 base pixels across and +-2 base pixels up and down, which at 3x is +-9 and +-6 screen pixels.
- **How fast:** two slow cycles, 7 minutes across and 9 minutes up and down, so a full wander takes a long time to repeat. On average the picture moves 1 base pixel every 20-40 s (about 50 one-pixel moves in 20 minutes).
- **Whole pixels:** the camera frustum shifts by exact render pixels, so the whole picture moves by whole pixels and nothing shimmers.
- **Safe area:** `handoff/drift-extremes.png` shows the four corner offsets with the guide. To stay inside at the extremes I narrowed the stream's bends from +-5.5 to +-4, moved the forest cabin 4 units in and moved the lowest deer's home 3 units in.
- **Switches:** it applies in every mode, CRT included. `?drift=0` holds it still; the screenshot and CRT tools hold it at 0.
- **Buttons and cursor:** they hide 3 s after the last mouse, touch, wheel or key input, in every mode. Before, clicking a button left it focused and the bar stayed visible; going idle now drops that focus. Tested: after clicking a button, and in CRT mode after C, the bar is hidden (opacity 0) and the cursor is `none` 3.6 s later.

## `?debug=1` numbers (software GL in this container, not your machine)
| | Before (curved railway) | After (deer + drift) |
|---|---|---|
| fps (software GL) | 18.2 day / 16.1 night | 17.2 day / 17.8 night (noisy) |
| Draw calls, plain frame | 28 | 35 (+7 deer parts) |
| Draw calls, shadow frame | 41 | 48 |
| Triangles, plain frame | ~225k | ~226k |
| JS heap after garbage collection | 19.4 MB | 19.5 MB |

The overlay now also shows the drift offset and each deer's state.

## Checked
- `npm run build` works. No console errors in the screenshots, the deer sheets, the CRT check, the idle test or the soak.
- `tools/crt-check.js`: 1280x720 and 1920x1080 both match normal mode on all 76,800 source pixels, run twice. It now holds the deer in one pose, because they're random. The first run caught a deer that had turned before being frozen; the freeze now resets facing too.
- 1-hour simulated soak: heap ~19.6 -> 19.8 MB, flat, object counts constant.
- Screenshots refreshed: `day`, `dusk`, `night`, `bw-day`, `bw-night`, `safe`, 16:9, halt empty, train steep, CRT at both sizes plus squeezed.

## Not checked
- On the TV: whether the drift is noticeable (it shouldn't be) and whether the deer movements read at that size.
- Real frame rate. +7 draw calls is small but untested on your machine.

## Questions for you
1. Is the deer's pace right (graze 3-7 s, look 2.4-4 s, short walks), or should they be calmer or busier?
2. Is the drift range enough for burn-in? It's deliberately small to stay inside the safe area.
3. OK to merge `claude/deer-drift` into `main` after you've looked?
