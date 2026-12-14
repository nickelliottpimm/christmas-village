// The Christmas fair at the stop: day, dusk and night in normal mode and in CRT mode (also squeezed back to 4:3), one frame while
// arriving, and one with the safe-area guide. The trip is taken with the G key, as a viewer would.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/fair-shots.js . handoff [quick] [zoom]
const { chromium } = require('playwright');
const path = require('path'), { execFileSync } = require('child_process');
(async () => {
  const [repo, out, quick, zoom] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const run = async (query, size, shots) => {
    const p = await b.newPage({ viewport: size });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(`file://${path.resolve(repo)}/dist/index.html${query}`);
    await p.waitForFunction(() => window.__village);
    await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(false); });
    await p.keyboard.press('g');
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    for (const [name, t, stage, safe] of shots) {
      await p.evaluate(async ([t, stage]) => {
        const v = window.__village;
        if (stage === 'stop') { // run the trip to the fair stop, 1 s into the dwell
          for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.camX > 600 && s.camX < 800) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); }
          v.soak(1, 0);
        } else if (stage === 'arriving') { // the train is slowing in: the view is part way
          for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'in' && s.active && s.camX > 600) break; v.soak(0.25, 0); if (i % 4 === 0) v.info(); }
        }
        v.set(t); v.soak(2, 0); v.soak(1 / 30, 1);
      }, [t, stage]);
      if (safe) await p.keyboard.press('o');
      await p.screenshot({ path: path.join(out, name + '.png'), timeout: 120000 });
      if (safe) await p.keyboard.press('o');
      if (query.includes('crt')) { const src = path.join(out, name + '.png'); execFileSync('python3', ['-c', `from PIL import Image; Image.open(${JSON.stringify(src)}).resize((960,720), Image.LANCZOS).save(${JSON.stringify(path.join(out, name + '-squeezed-4x3.png'))})`]); } // CRT mode squeezed back to 4:3
    }
    await p.close();
  };
  const sz = { width: 960, height: 720 }, q = zoom ? `?zoom=${zoom}` : '';
  if (quick) await run(q, sz, [['fair-day', 0.5, 'stop'], ['fair-night', 0.92, 'same']]);
  else {
    await run('', sz, [['fair-day', 0.5, 'stop'], ['fair-dusk', 0.745, 'same'], ['fair-night', 0.92, 'same'], ['fair-safe-day', 0.5, 'same', true], ['fair-arriving', 0.6, 'arriving']]);
    await run('?crt=1', { width: 1280, height: 720 }, [['fair-crt-day', 0.5, 'stop'], ['fair-crt-dusk', 0.745, 'same'], ['fair-crt-night', 0.92, 'same']]);
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
