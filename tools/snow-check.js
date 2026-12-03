// Snow and loop-reset check. (1) Flakes slide with the scenery: over a whole simulated trip, each frame every
// tracked flake's move along the screen's x axis must equal the scenery's slide (wrap-aware), so the largest
// deviation is ~0 and there's no jump when everything shifts home. (2) The frame just before the shift home and
// the one just after are the same picture (view 1340 vs view 0), day and night.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/snow-check.js .
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  const r = await p.evaluate(() => {
    const v = window.__village; v.pause(true); v.drift(false); v.set(0.5); v.train('none'); v.trip();
    const N = 400, SPAN = 480, SQ2 = Math.SQRT2;
    let prev = v.flakeU(N), prevX = null, maxDev = 0, maxShift = 0, frames = 0, resets = 0, devAtReset = 0, sumShift = 0;
    let view0 = v.tripState().camX, sawActive = false;
    for (let t = 0; t < 400; t += 1 / 30) {
      v.soak(1 / 30, 0); frames++;
      const ts = v.tripState(), u = v.flakeU(N);
      if (ts.active) sawActive = true;
      const dX = ts.camX - view0; view0 = ts.camX;
      const reset = dX < -500; if (reset) resets++;
      const expected = reset ? 0 : -dX * SQ2;       // the scenery's slide this frame (not counting the shift home)
      let dev = 0;
      for (let i = 0; i < N; i++) {
        let d = u[i] - prev[i] - expected;
        d = ((d + SPAN / 2) % SPAN + SPAN) % SPAN - SPAN / 2; // wrap-aware
        dev = Math.max(dev, Math.abs(d));
      }
      maxDev = Math.max(maxDev, dev); if (reset) devAtReset = dev;
      maxShift = Math.max(maxShift, Math.abs(expected)); sumShift += Math.abs(expected);
      prev = u;
      if (sawActive && !ts.active && v.trainState().state === 'gap') break;
    }
    return { frames, resets, maxDev, devAtReset, maxShift, totalSlide: sumShift };
  });
  console.log(`flakes over one trip: ${r.frames} frames, ${r.resets} loop reset(s); scenery slid ${r.totalSlide.toFixed(0)} units along the screen x axis`
    + ` (most in one frame ${r.maxShift.toFixed(2)}); largest flake deviation from that slide: ${r.maxDev.toFixed(4)} (at the reset frame ${r.devAtReset.toFixed(4)})`);
  for (const [label, time] of [['day', 0.5], ['night', 0.95]]) {
    const q = await p.evaluate(time => {
      const v = window.__village; v.calm(true); v.train('none'); v.set(time);
      v.view(1340); const a = v.grab(); v.view(0); const c = v.grab();
      let n = 0, md = 0;
      for (let i = 0; i < a.d.length; i += 4) { const d = Math.max(Math.abs(a.d[i] - c.d[i]), Math.abs(a.d[i + 1] - c.d[i + 1]), Math.abs(a.d[i + 2] - c.d[i + 2])); if (d) { n++; md = Math.max(md, d); } }
      return { n, md, total: a.d.length / 4 };
    }, time);
    console.log(`${label}: view 1340 (just before the shift home) vs view 0 (just after): ${q.n} of ${q.total} px differ (max channel diff ${q.md})`);
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
