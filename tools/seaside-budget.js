// Draw calls, triangles, point lights and shader programs at the village halt, the workshop stop and the seaside stop
// (day and night), then memory and programs across trips of both kinds, taken in turn as the timetable would (no kind
// asked for, so the first is the workshop and the second the seaside), and a trip asked for with the W key.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/seaside-budget.js . [trips=6]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, nArg] = process.argv.slice(2);
  const trips = +(nArg || 6);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  const line = (n, i) => console.log(n.padEnd(30), `calls ${i.calls} (${i.callsNoShadow} without the shadow pass), triangles ${i.triangles}, point lights ${i.pointLights}, programs ${i.programs}`);
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.train('halt'); });
  for (const [n, t] of [['village halt, day', 0.5], ['village halt, night', 0.92]]) line(n, await p.evaluate(t => { const v = window.__village; v.set(t); return v.info(); }, t));
  const mem = () => p.evaluate(() => { gc(); const i = window.__village.info(); return { heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2), geometries: i.geometries, textures: i.textures, programs: i.programs }; });
  console.log('start', JSON.stringify(await mem()));
  await p.evaluate(() => { const v = window.__village; v.train('none'); });
  const kinds = [], stops = {};
  for (let n = 1; n <= trips; n++) {
    if (n === 1) await p.keyboard.press('w'); else await p.evaluate(() => window.__village.trip()); // the first by the W key, the rest as the timetable takes them
    const r = await p.evaluate(async () => {
      const v = window.__village; let kind = null, progMin = 99, progMax = 0, stopInfo = null, sawActive = false;
      let worst = 0, worstAt = '';
      for (let t = 0; t < 600; t += 0.5) {
        for (let k = 0; k < 15; k++) { const a = performance.now(); v.soak(1 / 30, 0); const d = performance.now() - a; if (d > worst) { worst = d; worstAt = `${t.toFixed(1)}s view ${v.tripState().camX} chunks [${v.tripState().chunks}]`; } } // the slowest simulation step: chunk builds show here
        const s = v.tripState(), tr = v.trainState();
        if (s.active) { sawActive = true; kind = s.kind; }
        if (Math.round(t) % 4 === 0) { const i = v.info(); progMin = Math.min(progMin, i.programs); progMax = Math.max(progMax, i.programs); }
        if (!stopInfo && tr.state === 'dwell' && s.active && s.camX > 600 && s.camX < 800) { v.soak(1, 0); stopInfo = {}; for (const [n, tt] of [['day', 0.5], ['night', 0.92]]) { v.set(tt); stopInfo[n] = v.info(); } }
        if (sawActive && !s.active && tr.state === 'gap') break;
      }
      return { kind, progMin, progMax, stopInfo, worst: +worst.toFixed(1), worstAt };
    });
    kinds.push(r.kind);
    if (!stops[r.kind]) { stops[r.kind] = r.stopInfo; for (const t of ['day', 'night']) line(`${r.kind} stop, ${t}`, r.stopInfo[t]); }
    console.log(`trip ${n} (${r.kind}): programs during the trip ${r.progMin}..${r.progMax}; slowest sim step ${r.worst} ms (${r.worstAt}); after:`, JSON.stringify(await mem()));
  }
  console.log('kinds in order:', kinds.join(', '));
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
