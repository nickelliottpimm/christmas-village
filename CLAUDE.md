# Christmas village

A self-running voxel Alpine village (a zero-player game) for the web and CRT TVs.
Read SCOPE.md before planning or building.

## Rules
- Three.js, bundled to one static `dist/index.html`. No server, database or paid service.
- All models are generated in code.
- Render low-res (320x240 base), integer-scaled, hard edges.
- Design 4:3 first. Keep important things about 10% in from the edges.
- Nothing thinner than 2 pixels. Avoid pure white.
- This is a colour project. Judge the look in colour, in normal and in CRT mode squeezed to 4:3. Black and white is not a check (the B key stays).
- Fixed camera. 6-minute day loop. Snow always on the ground, falling sometimes.
- Must survive being left running for hours.
- Never merge into `main` without the owner's explicit approval. New work goes on its own branch.

## Working
- Code is in `src/`. `npm install && npm run build`, then check day, dusk and night.
- Keys: N day/night, T fast time, S snow, B black and white, O safe area, C CRT stretch, J journey (travel test), F fullscreen, W seaside trip, G fair trip, V CRT overlay. `?time=0.9` opens at night. `?crt=1` (or C, live, no reload) stretches the 4:3 picture for the RF modulator.
- CRT shape rule: the picture fills the largest 16:9 area of the window, centred (each source pixel 4:3 wider than tall). Shape before even pixels: 1280x720 is exact (4x by 3x), 1920x1080 is 6x by 4.5x. Check with `tools/crt-check.js`.
- `?debug=1` shows frame rate, draw calls, memory, time running, the drift offset and the deer's states. `?drift=0` holds the burn-in drift still. `?zoom=3` is for close inspection only; zoom 2 is the design scale (see SCOPE.md).
- Keep the draw-call budget in SCOPE.md: static scenery into the one static mesh, repeated lights as instanced meshes.
- `tools/shots.js` makes the handoff screenshots, `tools/soak.js` measures draw calls and a simulated long run, `tools/crt-check.js` checks CRT mode against normal mode. All use the preinstalled Playwright: `NODE_PATH=$(npm root -g) node tools/shots.js . handoff`. `tools/deer-poses.js` makes the deer pose sheets and a frame sequence. Travel test: `tools/trip-check.js` (memory over trips), `tools/trip-shots.js`, `tools/woods-shots.js`, `tools/pan-check.js` (1 px pan equals the previous frame shifted; add `- fair` for the fair's line), `tools/snow-check.js` (flakes slide with the world; loop reset), `tools/fps-check.js <dist>` (real-time frame rate). Fair: `tools/fair-shots.js` (day, dusk, night, CRT, arriving), `tools/fair-turns.js` (frame sheets of one wheel turn and one merry-go-round turn; `__village.fairClock(t)` sets the fair's movement clock). Travel shadows: `tools/shadow-check.js` (whole trips frame by frame: no shadow redraw while they show and the view moves; at each stop redrawn while faded out, then faded in; `__village.shadowState()`), `tools/shadow-shots.js` (a trip by day: gliding in, returning, still). `tools/trip-check.js` runs whole trips (trace, per-frame view steps, memory per trip); `tools/trip-shots.js` shoots a trip's stages. They drive the page through `window.__village` (set, pause, calm, drift, deer, deerState, train, trainState, trip, tripState, info, soak). Screenshot comparisons must hold the drift (`drift(false)`) and the deer (`deer(pose)`), which are random.
- Files: `src/vox.js` mesher and palette, `src/village.js` the world (placed by screen position with `G(sx, sy)`), `src/main.js` renderer, sky, weather, loop, controls.
- Record decisions in SCOPE.md.

## Handback
End every session by overwriting `HANDOFF.md` at the repo root and pushing. It says: what changed, what was checked and what was not, questions for the owner, and the branch name. Put day, dusk and night screenshots in colour in `handoff/` (normal, and CRT squeezed to 4:3), replacing the old ones. No black-and-white screenshots.
