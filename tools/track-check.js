// Track check, both trip kinds: at every frame of a whole trip, the loco's position against the track that is drawn under it
// (the village's own mesh near the village, else the chunk's line), whether any chunk was laid against the other line, whether any
// chunk was built or rebuilt in view, and a static scan of the drawn track for jumps; then every tree the plan places, against the real curve.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/track-check.js . [kinds, default workshop,seaside]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, kindsArg = 'workshop,seaside'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.set(0.5); v.train('none'); });
  let fail = 0;
  for (const kind of kindsArg.split(',')) {
    // static: the drawn track along the whole line, step 1
    const scan = await p.evaluate(kind => {
      const v = window.__village, drawn = X => X < 170 ? v.villageSy(X) : X >= 1170 && kind === 'workshop' ? v.villageSy(X - 1340) : v.lineSy(kind, X);
      let jump = 0, at = 0; const end = kind === 'seaside' ? 640 : 1340 + 100;
      for (let X = -100; X < end; X++) { const d = Math.abs(drawn(X + 1) - drawn(X)); if (d > jump) { jump = d; at = X; } }
      let worstSlope = 0, sat = 0;
      for (let X = 170; X < (kind === 'seaside' ? 640 : 1170); X++) { const d = Math.abs(v.lineSy(kind, X + 1) - v.lineSy(kind, X)); if (d > worstSlope) { worstSlope = d; sat = X; } }
      // the lines must agree wherever both can be built before the kind is chosen
      let diff = 0, dat = 0; for (let X = -100; X < 545; X++) { const d = Math.abs(v.lineSy('workshop', X) - v.lineSy('seaside', X)); if (d > diff) { diff = d; dat = X; } }
      return { jump, at, worstSlope, sat, diff, dat };
    }, kind);
    console.log(`${kind}: static drawn-track max step per unit ${scan.jump.toFixed(3)} at X=${scan.at}; steepest line slope past the village ${scan.worstSlope.toFixed(3)} at X=${scan.sat}; workshop and seaside lines differ by up to ${scan.diff.toFixed(2)} (X=${scan.dat}) below X=545`);
    if (scan.jump > 0.45) { console.log('  FAIL: the drawn track jumps'); fail++; }
    const r = await p.evaluate(async kind => {
      const v = window.__village; v.trip(kind);
      let maxDev = 0, devFrames = 0, devAt = '', mismatch = 0, noTrack = 0, frames = 0, inView = [], seen = new Map(), t = 0, sawActive = false, worstSrc = '';
      for (; t < 420; t += 1 / 30) {
        v.soak(1 / 30, 0);
        const ts = v.tripState(), pr = v.trainState(), q = v.trackProbe();
        if (ts.active) sawActive = true;
        if (ts.active || sawActive) {
          frames++;
          if (q.drawn === null) { if (Math.abs(q.sx - ts.camX) < 100) noTrack++; if (noTrack < 3 && Math.abs(q.sx - ts.camX) < 100) if (noTrack < 3) worstSrc = `no track under the loco at X=${q.sx.toFixed(0)}`; }
          else { const d = Math.abs(q.sy - q.drawn); if (d > maxDev) { maxDev = d; devAt = `X=${q.sx.toFixed(0)} ${q.src}`; } if (d > 0.5) devFrames++; }
          for (const [i, l] of q.chunkLines) {
            if (ts.active && l !== kind) { let m = 0; for (let X = 170 + i * 100; X <= 270 + i * 100; X += 2) m = Math.max(m, Math.abs(v.lineSy(l, X) - v.lineSy(kind, X))); if (m > 0.05) mismatch++; }   // a chunk laid against the other line only counts if its track differs
            const was = seen.get(i);
            if (was !== l) { const lo = 170 + i * 100; if (lo < ts.camX + 90 && lo + 100 > ts.camX - 90) inView.push(`chunk ${i} (${was || 'new'} -> ${l}) at view ${ts.camX.toFixed(0)}`); seen.set(i, l); }
          }
          for (const i of [...seen.keys()]) if (!q.chunkLines.some(c => c[0] === i)) seen.delete(i);
        }
        if (sawActive && !ts.active && pr.state === 'gap') break;
      }
      return { maxDev, devFrames, devAt, mismatch, noTrack, frames, inView, t, worstSrc };
    }, kind);
    console.log(`${kind} trip: ${r.frames} frames over ${r.t.toFixed(0)} s. Loco off the drawn track by more than 1 px in ${r.devFrames} frames (worst ${r.maxDev.toFixed(2)} units at ${r.devAt}); frames with no track drawn under it ${r.noTrack}; chunk-vs-line mismatches ${r.mismatch}; chunks built in view ${r.inView.length}${r.inView.length ? ': ' + r.inView.slice(0, 4).join('; ') : ''}${r.worstSrc ? '; ' + r.worstSrc : ''}`);
    if (r.devFrames || r.noTrack || r.mismatch || r.inView.length) fail++;
    const tc = await p.evaluate(kind => window.__village.treeCheck(kind), kind);
    console.log(`${kind} trees: ${tc.stats.pines} pines, ${tc.stats.dead} dead; ${tc.bad.length} within the band of the line (base 18 below to 14 above, across the tree's width)${tc.bad.length ? ': ' + JSON.stringify(tc.bad.slice(0, 5)) : ''}`);
    if (tc.bad.length) fail++;
  }
  console.log('errors:', JSON.stringify(errs));
  console.log(fail ? `RESULT: ${fail} check(s) FAILED` : 'RESULT: all checks pass');
  await b.close();
})();
