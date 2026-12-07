// The seaside's water in motion: a frame sequence at day and night (contact sheets of the water, 1.5 s apart, 3x the 320x240 base), plus
// numbers from every frame of a 30 s run at 30 fps: how much each water pixel changes from one frame to the next (flicker shows as big,
// reversing steps), and the boats' rise and roll over a long loop (smooth: no step above the sine's own).
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/water-frames.js . outdir [crt]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
(async () => {
  const [repo, out, crt] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const size = crt ? { width: 1280, height: 720 } : { width: 960, height: 720 };
  let bad = 0;
  for (const [name, t, beam] of [['day', 0.5, null], ['dusk', 0.745, 0.5], ['night', 0.92, 0.5]]) {
    const p = await b.newPage({ viewport: size });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
    await p.goto(`file://${path.resolve(repo)}/dist/index.html${crt ? '?crt=1' : ''}`);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.train('none'); v.trip('seaside'); });
    await p.evaluate(([t, beam]) => {
      const v = window.__village;
      for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.kind === 'seaside' && s.camX > 600) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); }
      v.soak(1, 0); v.holdTrain(true); v.set(t); v.soak(2, 0);
    }, [t, beam]);
    // the guard, the whole sea, every frame, 36 s with the beam free-running (three full turns, so the angle runs past 2 pi): no channel above 1,
    // none more than 0.15 over its cell's own base colour
    const guard = await p.evaluate(() => {
      const v = window.__village; let max = 0, rise = 0, over = 0, cells = 0, frames = 0;
      for (let f = 0; f < 1080; f++) { v.soak(1 / 30, 0); const q = v.waterStats(); cells = q.cells; frames++; if (q.max > max) max = q.max; if (q.rise > rise) rise = q.rise; if (q.max > 1 || q.rise > 0.1501) over++; }
      return { cells, frames, max, rise, over };
    });
    console.log(name, 'guard:', JSON.stringify(guard)); if (guard.over) bad++;
    await p.evaluate(([t, beam]) => { const v = window.__village; v.set(t); v.calm(true); if (beam !== null) v.beam(beam); v.soak(2, 0); }, [t, beam]);
    // numbers: 30 s, every frame
    const stats = await p.evaluate(() => {
      const v = window.__village; let prev = null, mask = null, worst = 0, big = 0, changed = [], n = 0, ys = [], rs = [], maxDy = [0, 0], maxDr = [0, 0], last = null;
      for (let f = 0; f < 900; f++) {
        v.soak(1 / 30, 1);
        const bs = v.boatState(); bs.forEach((q, i) => { if (last) { maxDy[i] = Math.max(maxDy[i], Math.abs(q.y - last[i].y)); maxDr[i] = Math.max(maxDr[i], Math.abs(q.roll - last[i].roll)); } }); last = bs;
        if (f % 2) continue;
        const g = v.grab(), d = g.d, w = g.w, h = g.h;
        if (!mask) { mask = new Uint8Array(w * h); for (let y = Math.floor(h * 0.75); y < Math.floor(h * 0.9); y++) for (let x = Math.floor(w * 0.94); x < w; x++) { const o = (y * w + x) * 4; if (d[o + 2] > d[o] + 25) mask[y * w + x] = 1; } }   // open sea at the right edge, below the fishing boat, clear of the jetty
        if (prev) { let c = 0; for (let i = 0; i < w * h; i++) if (mask[i]) { const o = i * 4, s = Math.max(Math.abs(d[o] - prev[o]), Math.abs(d[o + 1] - prev[o + 1]), Math.abs(d[o + 2] - prev[o + 2])); if (s > worst) worst = s; if (s > 6) big++; if (s > 0) c++; } changed.push(c); }
        prev = new Uint8ClampedArray(d); n++;
      }
      let m = 0; for (const x of mask) m += x;
      return { maskPx: m, worst, big, frames: n, avgChanged: changed.reduce((a, b) => a + b, 0) / changed.length, maxDy, maxDr };
    });
    console.log(name, JSON.stringify(stats));
    // the sheet
    const dir = path.join(out, `water-${crt ? 'crt-' : ''}${name}-frames`); fs.mkdirSync(dir, { recursive: true });
    for (let k = 0; k < 12; k++) {
      await p.evaluate(() => { const v = window.__village; v.soak(1.5, 0); v.soak(1 / 30, 1); });
      const f = path.join(dir, `f${String(k).padStart(2, '0')}.png`);
      await p.screenshot({ path: f });
      if (crt) execFileSync('python3', ['-c', `from PIL import Image; Image.open(${JSON.stringify(f)}).resize((960,720), Image.LANCZOS).save(${JSON.stringify(f)})`]);
    }
    execFileSync('python3', ['-c', `
from PIL import Image
fs=[Image.open(${JSON.stringify(dir)}+'/f%02d.png'%k).crop((440,40,960,560)) for k in range(12)]
w,h=fs[0].size
sheet=Image.new('RGB',(w*4,h*3))
for k,f in enumerate(fs): sheet.paste(f,((k%4)*w,(k//4)*h))
sheet.save(${JSON.stringify(path.join(out, `water-${crt ? 'crt-' : ''}${name}-sheet.png`))})`]);
    await p.close();
  }
  console.log('errors:', JSON.stringify(errs)); console.log(bad ? 'GUARD FAILED' : 'GUARD OK: no cell over the limit, every frame');
  await b.close();
})();
