// Draw calls, memory and a simulated long run (software GL: render times are not meaningful).
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/soak.js . 120
const { chromium } = require('playwright');
(async () => {
  const [repo, mins] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const t0 = Date.now();
  await p.goto(`file://${require('path').resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  console.log('load+build ms', Date.now() - t0);
  for (const [n, t] of [['day', 0.5], ['night', 0.92]]) {
    console.log(n, JSON.stringify(await p.evaluate(v => { window.__village.set(v); return window.__village.info(); }, t)));
  }
  const heap = () => p.evaluate(() => { gc(); return +(performance.memory.usedJSHeapSize / 1048576).toFixed(2); });
  console.log('heap MB start', await heap());
  for (let m = 20; m <= +mins; m += 20) {
    const r = await p.evaluate(() => window.__village.soak(1200, 300));
    const info = await p.evaluate(() => window.__village.info());
    console.log(`sim ${m} min: heap ${await heap()} MB, step ${r.stepMs.toFixed(3)} ms, render ${r.renderMs.toFixed(1)} ms, geoms ${info.geometries}, tex ${info.textures}, programs ${info.programs}`);
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
