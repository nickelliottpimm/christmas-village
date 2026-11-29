# Christmas village

A self-running voxel Alpine village (a zero-player game) for the web and CRT TVs.
Read SCOPE.md before planning or building.

## Rules
- Three.js, bundled to one static `dist/index.html`. No server, database or paid service.
- All models are generated in code.
- Render low-res (320x240 base), integer-scaled, hard edges.
- Design 4:3 first. Keep important things about 10% in from the edges.
- Nothing thinner than 2 pixels. Avoid pure white.
- Separate things by brightness as well as colour (must read in black and white).
- Fixed camera. 6-minute day loop. Snow always on the ground, falling sometimes.
- Must survive being left running for hours.

## Working
- Code is in `src/`. `npm install && npm run build`, then check day, dusk and night.
- Keys: N day/night, T fast time, S snow, B black and white, O safe area, F fullscreen. `?time=0.9` opens at night.
- Record decisions in SCOPE.md.
