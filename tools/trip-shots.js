// Screenshots of one trip at its stages (960x720 = 3x the 320x240 base), plus the woods in CRT mode and drifted.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/trip-shots.js . handoff
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const run = async (query, size, stops, prefix) => {
    const p = await b.newPage({ viewport: size });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(`file://${path.resolve(repo)}/dist/index.html${query}`);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.set(0.5); v.train('none'); v.trip(); });
    for (const [name, test] of stops) {
      // advance half a second at a time until the stage is reached
      await p.evaluate(async test => {
        const v = window.__village, ok = new Function('ts', 'tr', 'return ' + test);
        for (let i = 0; i < 1200 && !ok(v.tripState(), v.trainState()); i++) { v.soak(0.5, 0); if (i % 4 === 0) v.info(); } // render now and then: chunks load
        v.soak(1 / 30, 1);
      }, test);
      await p.screenshot({ path: path.join(out, `${prefix}${name}.png`), timeout: 120000 });
    }
    await p.close();
  };
  await run('', { width: 960, height: 720 }, [
    ['1-leaving', "tr.state === 'in' && ts.active && ts.camX > 30"],
    ['2-woods', 'ts.camX > 330'],
    ['3-placeholder-halt', "tr.state === 'dwell' && ts.active && ts.camX > 600 && ts.camX < 800"],
    ['4-woods', 'ts.camX > 1020'],
    ['5-arriving', "tr.state === 'dwell' && ts.active && ts.camX > 1300"],
    ['6-home', "!ts.active && tr.state === 'out'"],
  ], 'trip-');
  await run('?crt=1', { width: 1280, height: 720 }, [['crt-woods', 'ts.camX > 250']], 'trip-');
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
