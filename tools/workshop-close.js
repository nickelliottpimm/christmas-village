// close-ups of the workshop front (zoom 3, inspection only) at day, dusk, night; normal and CRT squeezed.
// usage: NODE_PATH=$(npm root -g) node tools/workshop-close.js . outdir [prefix]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out, prefix = 'workshop-front'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  p.on('pageerror', e => errs.push(String(e)));
  await p.goto(`file://${path.resolve(repo)}/dist/index.html?zoom=3`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(false); v.trip(); });
  await p.evaluate(() => { const v = window.__village; for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.camX > 600 && s.camX < 800) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); } v.soak(1, 0); });
  for (const [name, t] of [['day', 0.5], ['dusk', 0.745], ['night', 0.92]]) {
    await p.evaluate(t => { const v = window.__village; v.set(t); v.soak(2, 0); v.soak(1 / 30, 1); }, t);
    await p.screenshot({ path: path.join(out, `${prefix}-${name}.png`), timeout: 120000 });
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
