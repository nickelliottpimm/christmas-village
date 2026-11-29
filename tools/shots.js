// Handoff screenshots at 3x the 320x240 base (zoom 2), plus the ?plan=1 layout view.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/shots.js . handoff
const { chromium } = require('playwright');
(async () => {
  const [repo, out] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const shoot = async (query, list) => {
    const p = await b.newPage({ viewport: { width: 960, height: 720 } });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(`file://${require('path').resolve(repo)}/dist/index.html${query}`);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    for (const [name, t, bw, safe] of list) {
      await p.evaluate(([v, bw, safe]) => {
        window.__village.set(v);
        document.getElementById('view').classList.toggle('bw', bw);
        document.getElementById('guide').hidden = !safe;
      }, [t, !!bw, !!safe]);
      await p.waitForTimeout(200);
      await p.screenshot({ path: `${out}/${name}.png` });
    }
    const info = await p.evaluate(() => window.__village.info());
    await p.close();
    return info;
  };
  const a = await shoot('', [['day', 0.5], ['dusk', 0.745], ['night', 0.92], ['bw-day', 0.5, 1], ['bw-night', 0.92, 1], ['safe', 0.5, 0, 1]]);
  const p = await shoot('?plan=1', [['plan-day', 0.5, 0, 1], ['plan-night', 0.92, 0, 1], ['plan-bw-night', 0.92, 1, 1]]);
  console.log('step1', JSON.stringify(a));
  console.log('plan ', JSON.stringify(p));
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
