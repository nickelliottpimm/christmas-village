// One delivery at the workshop, frame by frame: the elves leave the door with a parcel, set it down at the sleigh, and walk back.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/workshop-sequence.js . handoff/delivery [step=0.9] [frames=16] [time=0.5]
// Writes frame-NN.png (cropped to the yard) and, with PIL available, sheet.png. The clock is set, not waited for.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const [repo, out, stepArg, nArg, timeArg] = process.argv.slice(2);
  const step = +(stepArg || 0.9), n = +(nArg || 16), time = +(timeArg || 0.5);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(true); v.trip(); });
  await p.evaluate(TIME => {
    const v = window.__village;
    for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.camX > 600 && s.camX < 800) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); }
    v.soak(1, 0); v.set(TIME);
  }, time);
  for (let i = 0; i < n; i++) {
    await p.evaluate(c => { const v = window.__village; v.workshopClock(c); v.soak(1 / 30, 1); v.workshopClock(c); }, i * step);
    await p.screenshot({ path: path.join(out, `frame-${String(i).padStart(2, '0')}.png`), clip: { x: 260, y: 100, width: 600, height: 400 }, timeout: 120000 });
  }
  console.log('frames', n, 'errors:', JSON.stringify(errs));
  await b.close();
})();
