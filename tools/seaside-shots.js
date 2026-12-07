// Seaside stop in colour: day, dusk, night, black and white, CRT stretched and squeezed to 4:3, a 16:9 wide shot, and
// frame sequences of the train going into the station and coming out (contact sheets of crops).
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/seaside-shots.js . handoff [quick]
// The page is driven in simulated time; falling snow is on (it is part of the picture) except in the sequences.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
(async () => {
  const [repo, out, quick] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const open = async (query, size) => {
    const p = await b.newPage({ viewport: size });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
    await p.goto(`file://${path.resolve(repo)}/dist/index.html${query || (process.env.ZOOM ? '?zoom=' + process.env.ZOOM : '')}`);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.train('none'); v.trip('seaside'); });
    return p;
  };
  // run to the stop: the train is hidden in the station, a few seconds into its wait
  const toStop = p => p.evaluate(() => {
    const v = window.__village;
    for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.kind === 'seaside' && s.camX > 600) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); }
    v.soak(1, 0);
  });
  const stage = (p, t) => p.evaluate(t => { const v = window.__village; v.set(t); v.soak(2, 0); v.soak(1 / 30, 1); }, t);
  const squeeze = (src, dst) => execFileSync('python3', ['-c', `from PIL import Image; Image.open(${JSON.stringify(src)}).resize((960,720), Image.LANCZOS).save(${JSON.stringify(dst)})`]);

  let p = await open('', { width: 960, height: 720 });
  await toStop(p);
  for (const [name, t] of [['seaside-day', 0.5], ['seaside-dusk', 0.745], ['seaside-night', 0.92]]) {
    await stage(p, t);
    await p.screenshot({ path: path.join(out, name + '.png'), timeout: 120000 });
    if (name === 'seaside-day') { await p.keyboard.press('b'); await p.screenshot({ path: path.join(out, 'seaside-bw.png') }); await p.keyboard.press('b'); }
  }
  await p.close();
  if (!quick) {
    p = await open('?crt=1', { width: 1280, height: 720 });
    await toStop(p);
    for (const [name, t] of [['seaside-crt-day', 0.5], ['seaside-crt-night', 0.92]]) {
      await stage(p, t);
      await p.screenshot({ path: path.join(out, name + '.png'), timeout: 120000 });
      squeeze(path.join(out, name + '.png'), path.join(out, name + '-squeezed-4x3.png'));
    }
    await p.close();
    p = await open('', { width: 1680, height: 720 });
    await toStop(p); await stage(p, 0.5);
    await p.screenshot({ path: path.join(out, 'seaside-wide-day.png'), timeout: 120000 });
    await p.close();

    // frame sequences: going in, and coming out (colour, by day, snow off so frames compare)
    for (const [kind, label] of [['entry', 'seaside-entry'], ['exit', 'seaside-exit']]) {
      p = await open('', { width: 960, height: 720 });
      const dir = path.join(out, label + '-frames'); fs.mkdirSync(dir, { recursive: true });
      const info = await p.evaluate(kind => {
        const v = window.__village; let s = v.tripState();
        for (let i = 0; i < 4000; i++) {
          s = v.tripState(); const tr = v.trainState();
          if (kind === 'entry' ? (tr.state === 'in' && s.kind === 'seaside' && tr.a > s.seaOpen - 115 && tr.dir > 0) : (tr.state === 'dwell' && s.kind === 'seaside' && tr.timer < 3)) break;
          v.soak(1 / 6, 0); if (i % 12 === 0) v.info();
        }
        v.set(0.5); v.calm(true); v.soak(0.01, 0);
        return { a: v.trainState().a, open: s.seaOpen, timer: v.trainState().timer };
      }, kind);
      const n = 30, every = kind === 'entry' ? 0.35 : 0.4, times = [];
      for (let i = 0; i < n; i++) {
        const st = await p.evaluate(e => { const v = window.__village; v.soak(e, 0); v.info(); /* renders with a fresh shadow map */ const t = v.trainState(); return [t.state, t.dir, +(t.a).toFixed(1)]; }, every);
        times.push(st);
        await p.screenshot({ path: path.join(dir, `f${String(i).padStart(2, '0')}.png`), clip: { x: 150, y: 190, width: 620, height: 330 }, timeout: 120000 });
      }
      console.log(label, JSON.stringify(info), 'frames', times.map(t => t.join(':')).join(' '));
      execFileSync('python3', ['-c', `
from PIL import Image, ImageDraw
import glob
fs = sorted(glob.glob(${JSON.stringify(dir)} + '/f*.png'))
w, h = 250, 133
cols = 5; rows = (len(fs) + cols - 1) // cols
sheet = Image.new('RGB', (cols * w, rows * h), (20, 20, 30))
for i, f in enumerate(fs):
    im = Image.open(f).resize((w, h), Image.LANCZOS)
    ImageDraw.Draw(im).text((4, 3), '%d  t=%.1fs' % (i, i * ${every}), fill=(255, 255, 255))
    sheet.paste(im, ((i % cols) * w, (i // cols) * h))
sheet.save(${JSON.stringify(path.join(out, label + '-sheet.png'))})
`]);
      await p.close();
    }
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
