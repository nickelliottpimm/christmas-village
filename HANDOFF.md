# Handoff: round 3 (tidy pass)

Branch: `claude/seaside` (pushed; not merged, no PR).

## What changed
1. **Automatic cycle.** `VISITS = ['village','village','workshop','village','village','seaside']` in `src/village.js`, round and round, no keys. First cycle starts with a village visit. W and J take that trip next; the schedule cursor stays where it was.
2. **Seaside light flashing.** Cause found: coast lit boxes tie in depth with the walls and hulls they sit in. Fixed with a depth bias on their own material (same shader program).
3. **CRT overlay.** Button and key **V** (not O: see questions).
4. **Extra track.** Reproduced in wide windows and fixed (village's left bed end drawn over the chunks).
5. **Reindeer antlers.** Fixed for the village stag and the workshop team.

## Checked
- **Cycle** (`tools/cycle-check.js`, 3 cycles, about 2500 s simulated): 18 visits in the right order; longest stretch with no state change 64 s; no console errors; heap at each of 6 returns to the village 20.8, 21.4, 21.5, 21.6, 21.6, 21.7 MB (after a full collection). Override check: W taken next, then the schedule resumed at village. (An in-page `gc()` showed false growth; use a collection from outside the page.)
- **Light flicker, before and after** (`tools/lights-check.js`, night and dusk, normal and CRT 1280x720): panning one pixel at a time changed 0 yellow lit pixels in both. Depth-tie test (near plane shifted 5 ways): **before** 1 to 3 pixels changed per shift at X=670, 690, 710, 740 (about 24 in all, on the fishing boat's bulbs and beside it); **after** 0 at every place. I could not reproduce a visible flash in software GL (its depth buffer hides ties), so the depth fix is the likely real-GPU cause, not proven on one. In a real trip with the train hidden, town lights flipped no pixels; the train's own windows crawl as it moves (not changed).
- **Overlay** (`tools/overlay-check.js`): off by default; toggles in about 90 ms; draw calls, programs, lights, geometries and textures identical on and off; works in an iframe and in fullscreen; C stretch and drift unaffected; kept on reload. Screenshots: `handoff/overlay-off-dusk.png`, `overlay-on-dusk.png`, `overlay-on-night.png`, `crt-*-overlay-on-squeezed-4x3.png` next to `crt-*-squeezed-4x3.png`.
- **Track:** sizes tried 960x720, 1920x1080, 2560x1080, 480x854, 320x240, CRT 1280x720, CRT 1920x1080, 1024x640; 6 trips each (workshop, seaside, seaside, workshop, workshop, seaside), 11445 audited frames per size. **Before:** boxes away from the followed line in 291 to 431 frames per size (worst 10.2 units, the village's left end over the chunks at X about 1038), and 39 frames with a gap at the left of the 2560 view. **After:** 0, 0, 0 everywhere. `handoff/track-wide-before.png` and `track-wide-after.png` (2560x1080, workshop loop end). The standalone 4:3 window rarely shows the left end; a wide preview pane does, which is the likely difference. Not tried: a real iframe in a real preview app (a plain iframe has the same viewport logic as the window sizes above).
- **Reindeer:** `handoff/antlers-village.png` (stag, 4 headings x head up, turned left, turned right, day and night) and `antlers-workshop.png` (the team across the head pattern, day and night): two antlers on each. The sleigh team is the workshop team. The village's other two deer have no antlers (as before).
- Programs 14, point lights 4, no console errors. Draw calls: home 48 to 49, workshop 34 to 35, seaside and woods unchanged. `crt-check` passes (0 pixels differ squeezed). `pan-check` as before (a few pixels at chunk edges).

## Not checked
Real GPU, real TV, real preview pane. The depth fix and the wide-window track fix are reasoned and measured in software GL only.

## Questions for the owner
- You asked for the overlay on **O**, but O is already the safe-area guide (CLAUDE.md). I used **V**. Say if you want O for the overlay and the guide moved.
- Is the overlay's strength right (scanlines 13%, vignette 34% at the corners)? Easy to change in `src/page.html`.
- Two draw calls were added (home left bed end, workshop antlers). Acceptable?
