# Handoff

Branch: `claude/awesome-mendel-8cir66` (pushed, **not merged to main**). `main` has only the repo move.

## What changed
- **Repo moved to the root** and merged to `main`: `christmas-village-repo/` is gone, its README replaced the old root one. Build output (`node_modules/`, `dist/`) is git-ignored.
- **Code split** into `src/vox.js` (mesher, palette, seeded random), `src/village.js` (the world), `src/main.js` (renderer, sky, weather, loop, controls). The look-test code was moved, not rewritten: same mesher, palette, sky keyframes, snow, window switch-on, fairy lights, pines, snowman, lamp idea.
- **Zoom by URL:** `?zoom=2` (default, FRAME_W 160, 2 px per world unit) and `?zoom=3` (FRAME_W ~107, ~3 px). Key Z (or the Z button) switches and keeps the time of day. Same models for both.
- **Bigger tile:** 96x96 voxels (was 48x48). Shadow frustum, shadow map (2048), sun distance, stars and snow area were scaled to match.
- **Square plus 3 houses:** a cleared square (x,z -14..13, no well or fountain, centre kept free for the big tree) and three houses on the back sides, two facing +z and one facing +x, with different walls, roofs and sizes. Each has a chimney with smoke, a door with step and wreath, windows, snow banked at the base and a lane to the square. The first house has fairy lights. Also 7 pines, a small snowman and 2 lamp posts.
- **Facade rule applied:** nothing on a facade is under 2 voxels wide. No window frames or mullions (3x3 bare panes), 3-wide doors, 2x2 wreath, 2x2 corner posts, roof steps 2 high x 2 deep, 2x2 ground patches.
- **Lights:** windows are emissive with a stepped warm glow on the snow in front (no light per window). Real point lights: 2 (the lamp posts). Houses get a faint warm emissive at night, driven by their own windows.
- **Reserved zones** (comment at the top of `village.js`): plaza, church in the far corner, train ring at max(|x|,|z|) 40..46.
- `SCOPE.md`: decisions recorded, scale marked "to be decided on the CRT". `CLAUDE.md`: this handback rule, Z key, file map.

## How to view it on the CRT
Not on Vercel yet: the work is on the branch, not `main`.
1. `git checkout claude/awesome-mendel-8cir66 && npm install && npm run build`
2. Open `dist/index.html?zoom=2`, then `dist/index.html?zoom=3` (or press Z), in a browser on the CRT. `?time=0.9` opens at night, `?time=0.74` at dusk. Keys: B black and white, O safe area, F fullscreen.
3. If you merge to `main` and Vercel deploys it, the same query strings work on your Vercel URL (I can't see that URL).

## Checked
- `npm run build` works from the root. No console errors at either zoom.
- Rendered in headless Chromium (software GL) at 960x720, which is exactly 3x the 320x240 base: day, dusk, night, black and white (day and night) and the safe-area guide, at both zooms. Screenshots are in `handoff/` (`day-2px.png`, `night-3px.png`, `bw-night-2px.png`, `safe-2px.png` and so on).
- Square and 3 houses show at both zooms. At zoom 3 the tile edges are cropped and the village stays in view.
- All village content sits inside the safe-area guide at zoom 2; only the left and right tile corners poke outside it.

## Not checked
- **Nothing was looked at on a real CRT.** These are 3x enlargements of a 320x240 render, so they are close but not the same as the TV.
- No timing or memory measurements. The software renderer says nothing about real frame rate, and there was no long run. Cost to watch: 2048 shadow map, ~1000 flakes, 3 smoke columns.
- Black and white: the houses read against the snow by day. At night they are close to the snow in brightness and mostly show through their lit windows and the glow on the snow. By day the first house's windows are close to its wall in brightness.
- Pixel measurements of "nothing thinner than 2 px". At zoom 2 the top face of a roof step and a 1-voxel-high ledge are about 1.4 to 1.7 px; I kept every horizontal detail at 2+ voxels but did not remove those.
- Dusk was only looked at at one time of day (t 0.745).

## Questions for you
1. After the CRT comparison, which zoom (2 or 3)? That decides house size, and so how many houses fit.
2. At zoom 2 the houses are about 37 px wide on the 320 base. Too small? If so, the alternative is zoom 3 with 6 houses, or zoom 2 with bigger houses and fewer.
3. Lamp posts read as black crosses by day. Fine, or lighter iron / shorter?
4. May I merge this branch into `main` so Vercel shows it, or do you want to compare locally first?

## Next (step 2, after the scale decision)
More houses and the church in the far corner, street lights on the lanes, the train loop on the reserved ring, then the market stalls and big tree.
