// Lights while the camera moves (seaside town). The view is panned one render pixel at a time with time, twinkle and beam held; after each
// pan the frame must equal the previous one shifted by that pixel. Only the lit pixels (windows, lanterns, bulbs, glows: yellow-ish and bright)
// are compared, so the count is of lit pixels that appeared, vanished or changed colour when nothing but the camera moved.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/lights-check.js . [crt=0|1] [folder-for-sheets]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, crtArg = '0', out] = process.argv.slice(2), crt = crtArg === '1';
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: crt ? { width: 1280, height: 720 } : { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver/.test(m.text())) errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html${crt ? '?crt=1' : ''}`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(true); v.train('none'); });
  let bad = 0;
  for (const [label, time] of [['night', 0.95], ['dusk', 0.75]]) {
    for (const X0 of (process.env.XS ? process.env.XS.split(',').map(Number) : [600, 640, 670, 690, 710, 740])) {
      const r = await p.evaluate(([time, X0]) => {
        const v = window.__village; v.set(time); v.view(X0, 'seaside'); v.set(time);
        const lit = (d, i) => d[i] > 200 && d[i + 1] > 0.78 * d[i] && d[i + 2] < 0.62 * d[i]; // a lamp's warm yellow (not dusk-lit snow)
        let prev = v.grab(), n = 0, lits = 0, worst = 0; const at = [];
        for (let k = 1; k <= 16; k++) {
          v.view(X0 + k * 0.5);
          const cur = v.grab(), { w, h } = cur; let nk = 0;
          for (let y = 0; y < h; y++) for (let x = 8; x < w - 9; x++) {
            const i = (y * w + x) * 4, j = (y * w + x + 1) * 4, a = lit(cur.d, i), c = lit(prev.d, j);
            if (a) lits++;
            const was = n + nk; if (a !== c || (a && (Math.abs(cur.d[i] - prev.d[j]) > 24 || Math.abs(cur.d[i + 1] - prev.d[j + 1]) > 24 || Math.abs(cur.d[i + 2] - prev.d[j + 2]) > 24))) { nk++; if (at.length < 6) at.push(`${X0 + k * 0.5}:${x},${y}`); }
          }
          n += nk; worst = Math.max(worst, nk); prev = cur;
        }
        return { n, lits, worst, at };
      }, [time, X0]);
      const z = await p.evaluate(([time, X0]) => { // depth: re-render with the near plane moved (the depth buffer's rounding changes); no pixel may change
        const v = window.__village; v.set(time); v.view(X0, 'seaside'); v.set(time); v.depthNear(1); const a = v.grab(); let d = 0;
        for (const n of [1.0003, 1.01, 1.3, 2.7, 7]) { v.depthNear(n); const c = v.grab(); for (let i = 0; i < a.d.length; i += 4) if (a.d[i] !== c.d[i] || a.d[i + 1] !== c.d[i + 1] || a.d[i + 2] !== c.d[i + 2]) d++; }
        v.depthNear(1); return d; }, [time, X0]);
      bad += r.n + z; console.log(`      depth fight: ${z} pixels changed over 5 near-plane shifts`);
      console.log(`${label.padEnd(5)} X=${X0}: ${r.n} lit pixels changed over 16 one-pixel pans (worst pan ${r.worst}; ${r.lits} lit pixels seen) ${r.at.join(' ')}`);
    }
  }
  const inf = await p.evaluate(() => window.__village.info()); console.log('programs', inf.programs, 'point lights', inf.pointLights, 'draw calls', inf.calls);
  console.log('errors:', JSON.stringify(errs));
  console.log(bad === 0 && !errs.length ? 'RESULT: pass' : 'RESULT: FAIL');
  await b.close();
})();
