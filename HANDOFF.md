# Handoff: Seaside, round 1 (layout blockout)

Branch: `claude/seaside` (off `claude/workshop` at `a76b988`). Not merged into main.

## What changed
- **Housekeeping:** deadline and target dates removed from SCOPE.md (CLAUDE.md had none).
- **Journey:** rightward departures alternate workshop / seaside; the first after load is the workshop. Seaside is out and back (village, woods, coast, woods, village). **W** (or the "W: seaside" button) starts a seaside trip directly.
- **Terminus:** covered station on the shore. The train pulls fully in, is completely hidden, waits 25 s, is turned round while hidden, and leaves engine first, heading left. Arrives home from the right.
- **Layout:** sea on the right with a stepped shoreline and snowy pebble edge; station left of it on the isometric angle with the track bent in (open end, snowy roof, warm high windows, brick vent that puffs while the train waits); lighthouse on a rocky point upper right; cabin upper left; jetty and rowing boat lower right; pines thinning toward the shore.
- Static only: no water motion, beam, foam or bobbing yet (round 2).
- Reused compiled materials: no shader hitch, no new point lights, no new sound.
- New tools: `tools/seaside-check.js`, `tools/seaside-shots.js`, `tools/seaside-budget.js`; `tools/long-run.js` now splits by trip kind.

## Checked
- **Hidden train:** every frame rendered with and without the train and steam, compared by pixel, normal and `?crt=1`. Visible going in, then 0 differing pixels for about 28 s (end of entry, the 25 s wait, the turn-round, start of exit), then visible coming out. The turn-round frame and its neighbours show 0 differing pixels. No errors.
- **Budget (software GL):** village halt 52 draw calls (39 without shadow pass), 507k triangles; workshop stop 36 (35), 243k; seaside stop 28 (27), 121k. So the seaside is under the village. Shader programs 14 throughout, still 4 point lights.
- **Memory across trips (alternating, seaside first):** heap 25.1, 26.0, 25.6, 26.1, 25.7, 26.2 MB; geometries 42-44; textures 7. Level.
- **6 h simulated run:** first no-key departure was the workshop (about 45 s after load); 75 journeys, 38 workshop and 38 seaside, alternating; heap 25-45 MB with no growth; programs 14; time split village 69%, woods 17%, workshop 8%, seaside 7%; no errors.
- Colour screenshots in `handoff/`: `seaside-day`, `-dusk`, `-night`, CRT day and night (stretched and `-squeezed-4x3`), `seaside-wide-day`, `seaside-entry-sheet` and `seaside-exit-sheet` (30 frames each; frames in the `-frames` folders). `seaside-bw.png` is a leftover check image, ignore it.

## Not checked
- Real hardware, a CRT or TV, real frame rate (software GL only).
- Chunk build causes a slowest simulation step of 80-130 ms at the trip's start for both kinds (existing behaviour, comparable); not watched on real hardware.
- The shadow map redraws every 15 renders, so sparse frame captures can show shadow changes between frames; this exists in the workshop too.

## Questions for the owner
1. Is the layout right (station size and position, lighthouse, cabin, jetty)? Anything to move before the water work?
2. Station dwell of 25 s: keep?
3. Alternate strictly, or random weighting?

Next round: water movement, lighthouse beam, foam, boat bobbing.
