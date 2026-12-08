// Travel shadows (round 3), for the handoff: a real trip by day, shot gliding in to a stop (shadows faded out), half a second
// after the view stops (fading back in, after the redraw) and once still (full).
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/shadow-shots.js . handoff [kind, default fair]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out, kind = 'fair'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(k => { const v = window.__village; v.pause(true); v.drift(false); v.calm(true); v.set(0.28); v.train('none'); v.trip(k); }, kind);
  const shoot = async name => { await p.screenshot({ path: path.join(out, `travel-shadows-${kind}-${name}.png`), timeout: 180000 }); };
  // one pass, frame by frame with renders: gliding in (the view past screen x 640, the first stop being at about 687), then half a
  // second after the view stops (the hold let go: redrawn, fading in), then 2 s later (full)
  const until = cond => p.evaluate(c => { const v = window.__village, f = new Function('v', 's', 'p', 'return ' + c); let prev = v.shadowState();
    for (let i = 0; i < 30 * 300; i++) { v.soak(1 / 30, 1); const s = v.shadowState(); if (f(v, s, prev)) return s; prev = s; } return null; }, cond);
  const run = secs => p.evaluate(n => { const v = window.__village; for (let i = 0; i < n; i++) v.soak(1 / 30, 1); return v.shadowState(); }, Math.round(secs * 30));
  await p.evaluate(() => { const v = window.__village; for (let i = 0; i < 30 * 300 && !(v.tripState().active && v.tripState().camX >= 640); i++) v.soak(1 / 30, 0); });   // (no renders on the way: quicker)
  let s = await run(1 / 30); console.log('gliding', JSON.stringify(s)); await shoot('1-gliding');
  await until('p.hold && !s.hold');
  s = await run(0.5); console.log('returning', JSON.stringify(s)); await shoot('2-returning');
  s = await run(2); console.log('still', JSON.stringify(s)); await shoot('3-still');
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
