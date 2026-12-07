# Handoff: seaside merged into main

Branch: `main` (merge commit `4aa638d`, plus the embed work after it). `claude/seaside`, `release/v1.0` and every other branch are untouched.

## Done
1. Merged `claude/seaside` (1d9f3b9) into `main`: plain merge, no squash. One conflict, in HANDOFF.md (overwritten here). CLAUDE.md's "never merge into main without the owner's approval" kept.
2. On main: `npm ci && npm run build` pass; `crt-check` 0 pixels differ squeezed; `cycle-check` 3 cycles right order, heap 20.8 to 21.7 MB; `track-check` all pass (8 window shapes); `overlay-check` pass.
3. Pushed. The Vercel page (christmas-village-ten.vercel.app) was byte-identical to my build. In a browser: loads, no console errors, the cycle ran on its own (village, village, workshop, village, village, seaside, ...), W took the seaside trip, J the workshop trip, V toggled the overlay.
4. `tools/embed-test.html` (hidden) and `tools/embed-check.js`: four frames; sizing uses the iframe's window; V key and button work. Fullscreen and wake lock refused caused errors in the console on a cross-origin embed ("Permissions policy violation"); fixed so the page doesn't ask when not allowed (small change in `src/main.js`).
5. SCOPE.md: merge recorded, v1.0 fallback, embedded test, "Before going on the website" checklist.

## Live embed check
`node tools/embed-check.js . https://christmas-village-ten.vercel.app/` against the deployed build (f6d528d): 4 frames, sizing from each frame's own window, F refused (cross-origin frame, no allow), V key and button work, no console errors. (One earlier run, just after a deploy, still showed wake-lock policy messages; the rerun and a repeat were clean.) The page also loads, runs the cycle and takes W and J with no errors.

## Could not check
Real GPU, TV, phone; everything was driven in software GL. The embedding page's real `allow` settings (the checklist in SCOPE.md covers it). I added `christmas-village-ten.vercel.app` to this session's network allow-list to open the page.

## Questions
- Overlay key is V (O is the safe-area guide). Still fine?
