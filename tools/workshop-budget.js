// Draw calls and triangles: the village at its halt against the workshop at its stop (day and night).
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/workshop-budget.js .
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  const line = (n, i) => console.log(n.padEnd(28), `calls ${i.calls} (${i.callsNoShadow} without the shadow pass), triangles ${i.triangles}`);
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.train('halt'); });
  for (const [n, t] of [['village halt, day', 0.5], ['village halt, night', 0.92]]) line(n, await p.evaluate(t => { const v = window.__village; v.set(t); return v.info(); }, t));
  await p.evaluate(() => { const v = window.__village; v.train('none'); v.trip(); });
  const r = await p.evaluate(async () => {
    const v = window.__village, out = {}; out.dbg = 1;
    for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.camX > 600 && s.camX < 800) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); }
    v.soak(1, 0); out.at = JSON.stringify([v.tripState().camX, v.trainState().state]);
    for (const [n, t] of [['workshop stop, day', 0.5], ['workshop stop, night', 0.92]]) { v.set(t); out[n] = v.info(); }
    return out;
  });
  console.log('view/train at the stop:', r.at); delete r.at; delete r.dbg;
  for (const n in r) line(n, r[n]);
  console.log('point lights in the scene:', r['workshop stop, night'].pointLights, ' errors:', JSON.stringify(errs));
  await b.close();
})();
