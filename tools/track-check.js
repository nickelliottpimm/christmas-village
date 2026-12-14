// Track check, every trip kind (workshop, seaside, fair): at every frame of a whole trip, the loco's position against the track that is drawn under it
// (the village's own mesh near the village, else the chunk's line), whether any chunk was laid against the other line, whether any
// chunk was built or rebuilt in view, and a static scan of the drawn track for jumps; then every tree the plan places, against the real curve.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/track-check.js . [kinds, default workshop,seaside,fair]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, kindsArg = 'workshop,seaside,fair'] = process.argv.slice(2);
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
      const v = window.__village, drawn = X => X < 170 ? v.villageSy(X) : X >= 1170 && kind !== 'seaside' ? v.villageSy(X - 1340) : v.lineSy(kind, X);
      let jump = 0, at = 0; const end = kind === 'seaside' ? 640 : 1340 + 100;
      for (let X = -100; X < end; X++) { const d = Math.abs(drawn(X + 1) - drawn(X)); if (d > jump) { jump = d; at = X; } }
      let worstSlope = 0, sat = 0;
      for (let X = 170; X < (kind === 'seaside' ? 640 : 1170); X++) { const d = Math.abs(v.lineSy(kind, X + 1) - v.lineSy(kind, X)); if (d > worstSlope) { worstSlope = d; sat = X; } }
      // the lines must agree wherever chunks can be built before the kind is chosen (the seaside's bend starts at 541, the fair's dip at 540)
      let diff = 0, dat = 0; const other = kind === 'workshop' ? 'seaside' : kind;
      for (let X = -100; X < 540; X++) { const d = Math.abs(v.lineSy('workshop', X) - v.lineSy(other, X)); if (d > diff) { diff = d; dat = X; } }
      return { jump, at, worstSlope, sat, diff, dat };
    }, kind);
    console.log(`${kind}: static drawn-track max step per unit ${scan.jump.toFixed(3)} at X=${scan.at}; steepest line slope past the village ${scan.worstSlope.toFixed(3)} at X=${scan.sat}; the workshop's line and the ${kind === 'workshop' ? 'seaside' : kind}'s differ by up to ${scan.diff.toFixed(2)} (X=${scan.dat}) below X=540`);
    if (scan.jump > 0.45) { console.log('  FAIL: the drawn track jumps'); fail++; }
    if (scan.diff > 0.05) { console.log('  FAIL: the lines differ where chunks are built before the kind is chosen'); fail++; }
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
  // The drawn track against the followed line, at several window shapes and over several trips in a row (round 3). Every ballast box in every
  // drawn mesh (the village's, and each chunk's) is read from the geometry and compared with the line the train follows. Counted per frame:
  //   away  - boxes more than 0.8 units from the followed line (chunks of the other kind, a chunk built against the wrong line, the village's track where it shouldn't be)
  //   twice - four or more boxes at the same place from different chunks (a stretch built twice; one shared box at a chunk joint is allowed)
  //   gaps  - places along the line, inside the view and the line's extent, with no box within 4 units (track missing at the edge of a wide view)
  // Must be 0 in every frame, at every size, for both kinds. Sizes are [label, width, height, crt].
  const SIZES = [['4:3 960x720', 960, 720, 0], ['16:9 1920x1080', 1920, 1080, 0], ['very wide 2560x1080', 2560, 1080, 0], ['tall and narrow 480x854', 480, 854, 0], ['small 320x240', 320, 240, 0],
    ['CRT 1280x720', 1280, 720, 1], ['CRT 1920x1080', 1920, 1080, 1], ['preview-like 1024x640', 1024, 640, 0]];
  const trips = (process.env.TRIPS || 'workshop,seaside,fair,fair,workshop,seaside,seaside,fair,workshop').split(',');
  for (const [label, w, h, crt] of SIZES) {
    await p.setViewportSize({ width: w, height: h });
    const isCrt = await p.evaluate(() => { const c = document.getElementById('view').getBoundingClientRect(); return Math.abs(c.width / c.height - 16 / 9) < 0.02; });
    if (!!crt !== isCrt) { await p.keyboard.press('c'); }
    await p.waitForTimeout(150);
    const res = { frames: 0, away: 0, twice: 0, gaps: 0, worst: 0, worstAt: '', trips: 0, gapAt: '' };
    for (const kind of trips) {
      const r = await p.evaluate(async kind => {
        const v = window.__village; v.trip(kind); v.drift(false);
        const out = { frames: 0, away: 0, twice: 0, gaps: 0, worst: 0, worstAt: '', gapAt: '' }; let sawActive = false;
        const hw = document.getElementById('view').width / 4 + 6; // half the view in world units (render px / 2 per unit, halved) plus a margin
        for (let t = 0, f = 0; t < 600; t += 1 / 30, f++) {
          v.soak(1 / 30, 0);
          const ts = v.tripState(), pr = v.trainState();
          if (ts.active) sawActive = true;
          if (f % 3 === 0 && (ts.active || sawActive)) {
            const a = v.trackAudit(), k = ts.active ? kind : null; out.frames++;
            a.segs = a.segs.filter(g => Math.abs(g[0] - ts.camX) < hw + 20); // what can be on screen
            const ref = (sx) => k ? v.lineSy(k, sx) : v.villageSy(sx - a.villageX);
            let away = 0, twice = 0;
            for (const [sx, sy, src] of a.segs) { const d = Math.abs(sy - ref(sx)); if (d > 0.8) { away++; if (d > out.worst) { out.worst = d; out.worstAt = `${src} at X=${sx.toFixed(0)} (view ${ts.camX.toFixed(0)})`; } } }
            const so = a.segs.slice().sort((p1, q1) => p1[0] - q1[0]);   // the same place drawn by two meshes (4 or more boxes within 0.15 of another, from a different source: a copy; the chunks' end boxes overlap their neighbour's by design)
            for (let i = 0; i < so.length; i++) for (let j = i + 1; j < so.length && so[j][0] - so[i][0] < 0.15; j++) if (so[i][2] !== so[j][2] && so[i][2] !== 'village' && so[j][2] !== 'village' && Math.abs(so[i][1] - so[j][1]) < 0.15) twice++;   // (the village's own overhang past X=170 lies exactly on chunks 0 and 1: same boxes, same colour, nothing extra)
            // coverage: the line's extent is 0..TRIP_L+ for the workshop (wraps to the village), to the buffers for the seaside
            let gaps = 0; const xs = a.segs.map(s => s[0]).sort((p1, q1) => p1 - q1);
            const lo = Math.max(ts.camX - hw, -60), hi = Math.min(ts.camX + hw, k === 'seaside' ? 640 : 1400);
            for (let X = lo; X <= hi; X += 3) { let best = 1e9; for (const x of xs) { const dd = Math.abs(x - X); if (dd < best) best = dd; if (x > X + 4) break; } if (best > 4) { gaps++; if (!out.gapAt) out.gapAt = `X=${X.toFixed(0)} (view ${ts.camX.toFixed(0)}, ${k || 'home'}, village at ${a.villageX})`; } }
            out.away += away > 0 ? 1 : 0; out.twice += twice >= 4 ? 1 : 0; out.gaps += gaps > 0 ? 1 : 0;
          }
          if (sawActive && !ts.active && pr.state === 'gap') break;
        }
        return out;
      }, kind);
      res.frames += r.frames; res.away += r.away; res.twice += r.twice; res.gaps += r.gaps; res.trips++; if (r.gapAt && !res.gapAt) res.gapAt = r.gapAt; if (r.worst > res.worst) { res.worst = r.worst; res.worstAt = r.worstAt; }
    }
    const bad = res.away + res.twice + res.gaps;
    console.log(`${label.padEnd(24)} ${res.trips} trips (${trips.join(', ')}), ${res.frames} audited frames: frames with track away from the line ${res.away}, built twice ${res.twice}, gaps in the view ${res.gaps}${res.gapAt ? ' (first at ' + res.gapAt + ')' : ''}${res.worstAt ? ' (worst ' + res.worst.toFixed(1) + ' at ' + res.worstAt + ')' : ''}`);
    if (bad) fail++;
  }
  console.log('errors:', JSON.stringify(errs));
  console.log(fail ? `RESULT: ${fail} check(s) FAILED` : 'RESULT: all checks pass');
  await b.close();
})();
