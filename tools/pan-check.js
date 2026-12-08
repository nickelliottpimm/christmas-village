// Pan check: does a frame after a 1 px pan equal the previous frame shifted 1 px? Falling snow, smoke and the
// train are hidden; time held. Counts mismatched pixels (any channel differs) over the shifted overlap, at several
// places along the trip, by day and by night. Writes diff pictures to the folder given, if one is.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/pan-check.js . [folder-for-diffs] [fair]
// With `fair` (folder may be '-'), the places are along the fair's line as the view glides in to its stop (fence, pines and rides).
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, outArg, kind] = process.argv.slice(2), out = outArg && outArg !== '-' ? outArg : null;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(true); v.train('none'); });
  if (kind) await p.evaluate(k => window.__village.view(600, k), kind);
  const places = kind === 'fair' ? [['fair, gliding in', 600], ['fair, nearly there', 650], ['fair at the stop', 687]] : [['village leaving', 60], ['first woods', 300], ['first woods, dead stand', 330], ['workshop, arriving', 630], ['workshop at the stop', 687], ['second woods, dead stand', 925], ['village arriving', 1290]];
  for (const [label, time] of [['day', 0.5], ['night', 0.95]]) {
    for (const [name, X] of places) {
      const r = await p.evaluate(([time, X, dump]) => {
        const v = window.__village; v.set(time); v.view(X); // set() renders once; view() moves the view
        let bad = 0, edge = 0, total = 0, maxd = 0, worst = null; const steps = 6;
        let prev = v.grab();
        for (let k = 1; k <= steps; k++) {
          v.view(X + k * 0.5);
          const cur = v.grab(), { w, h } = cur;
          let n = 0; const mask = dump ? new Uint8ClampedArray(w * h * 4) : null;
          for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) { // the scene moves left by 1 px per half unit
            const i = (y * w + x) * 4, j = (y * w + x + 1) * 4; total++;
            const d = Math.max(Math.abs(cur.d[i] - prev.d[j]), Math.abs(cur.d[i + 1] - prev.d[j + 1]), Math.abs(cur.d[i + 2] - prev.d[j + 2]));
            if (d) { if (x < 8 || x > w - 10) edge++; else n++; maxd = Math.max(maxd, d); if (mask) mask.set([255, 0, 0, 255], i); } // edge band: new content is entering there
          }
          bad += n;
          if (!worst || n > worst.n) worst = { n, mask, w, h, k };
          prev = cur;
        }
        let png = null;
        if (dump && worst.mask) { const c = document.createElement('canvas'); c.width = worst.w; c.height = worst.h; c.getContext('2d').putImageData(new ImageData(worst.mask, worst.w, worst.h), 0, 0); png = c.toDataURL(); }
        return { bad, edge, total, maxd, worstN: worst.n, png };
      }, [time, X, !!out]);
      console.log(`${label.padEnd(5)} ${name.padEnd(26)} X=${String(X).padStart(4)}: ${r.bad} interior and ${r.edge} edge-band (8 px) of ${r.total} px differ over 6 one-pixel pans (worst pan ${r.worstN} interior, max channel diff ${r.maxd})`);
      if (out && r.png && (r.bad || r.edge)) require('fs').writeFileSync(path.join(out, `pan-diff-${label}-${X}.png`), Buffer.from(r.png.split(',')[1], 'base64'));
    }
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
