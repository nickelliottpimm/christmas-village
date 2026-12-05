// Santa's workshop at the stop (day, dusk, night, CRT squeezed to 4:3, safe area) and one frame while arriving.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/workshop-shots.js . handoff [quick]
const { chromium } = require('playwright');
const path = require('path'), { execFileSync } = require('child_process');
(async () => {
  const [repo, out, quick] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const run = async (query, size, shots) => {
    const p = await b.newPage({ viewport: size });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(`file://${path.resolve(repo)}/dist/index.html${query}`);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(false); v.trip(); });
    for (const [name, t, stage, safe] of shots) {
      await p.evaluate(async ([t, stage, safe]) => {
        const v = window.__village;
        if (stage === 'stop') { // run the trip to the workshop stop, 1 s into the dwell
          for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.camX > 600 && s.camX < 800) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); }
          v.soak(1, 0);
        } else if (stage === 'arriving') { // the train is slowing in: the view is part way
          for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'in' && s.active && s.camX > 560) break; v.soak(0.25, 0); if (i % 4 === 0) v.info(); }
        }
        v.set(t); v.soak(2, 0); v.soak(1 / 30, 1);
        if (safe && v.safe) v.safe();
      }, [t, stage, safe]);
      await p.keyboard.press('Escape');
      await p.screenshot({ path: path.join(out, name + '.png'), timeout: 120000 });
      if (query.includes('crt')) { const src = path.join(out, name + '.png'); execFileSync('python3', ['-c', `from PIL import Image; Image.open(${JSON.stringify(src)}).resize((960,720), Image.LANCZOS).save(${JSON.stringify(path.join(out, name + '-squeezed-4x3.png'))})`]); } // CRT mode squeezed back to 4:3
    }
    await p.close();
  };
  const sz = { width: 960, height: 720 };
  if (quick) { await run('', sz, [['workshop-day', 0.5, 'stop']]); }
  else {
    await run('', sz, [['workshop-day', 0.5, 'stop'], ['workshop-dusk', 0.745, 'same'], ['workshop-night', 0.92, 'same'], ['workshop-arriving', 0.5, 'arriving']]);
    await run('?crt=1', { width: 1280, height: 720 }, [['workshop-crt-day', 0.5, 'stop'], ['workshop-crt-dusk', 0.745, 'same'], ['workshop-crt-night', 0.92, 'same']]);
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
