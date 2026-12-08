// Frame sheets of the fair's movement: one turn of the ferris wheel (40 s, 12 frames) and one of the merry-go-round (16 s, 8 frames),
// at dusk and at night, cropped round each ride from the normal 4:3 view at the fair's stop. Falling snow and smoke are hidden and the
// movement clock is set for each frame (__village.fairClock), so the sheets are repeatable. Colour only.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/fair-turns.js . handoff
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
(async () => {
  const [repo, out] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(false); });
  await p.keyboard.press('g');
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { // run the trip to the fair's stop, then hold the train there
    const v = window.__village;
    for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.camX > 600 && s.camX < 800) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); }
    v.soak(1, 0); v.holdTrain(true); v.calm(true);   // set() steps 3 s each time: hold the train, so the view stays at the stop
  });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fair-turns-'));
  const rides = [['wheel', 40, 12, { x: 560, y: 100, width: 260, height: 350 }, 4], ['carousel', 16, 8, { x: 360, y: 370, width: 150, height: 165 }, 4]];
  for (const [label, time] of [['dusk', 0.745], ['night', 0.92]]) for (const [ride, turn, n, clip, cols] of rides) {
    const files = [];
    for (let k = 0; k < n; k++) {
      const t = k * turn / n;
      await p.evaluate(([t, time]) => { const v = window.__village; v.fairClock(t); v.set(time); }, [t, time]);
      const f = path.join(tmp, `${ride}-${label}-${k}.png`);
      await p.screenshot({ path: f, clip, timeout: 120000 });
      files.push([f, t]);
    }
    const sheet = path.join(out, `fair-${ride}-turn-${label}.png`), scale = ride === 'carousel' ? 2 : 1;
    execFileSync('python3', ['-c', `
import json, sys
from PIL import Image, ImageDraw
files, cols, scale, sheet = json.loads(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
ims = [Image.open(f).convert('RGB') for f, _ in files]
w, h = ims[0].width * scale, ims[0].height * scale
rows = (len(ims) + cols - 1) // cols
S = Image.new('RGB', (cols * w + (cols + 1) * 6, rows * (h + 18) + 6), (40, 44, 60))
d = ImageDraw.Draw(S)
for i, (im, (f, t)) in enumerate(zip(ims, files)):
    x, y = 6 + (i % cols) * (w + 6), 6 + (i // cols) * (h + 18)
    S.paste(im.resize((w, h), Image.NEAREST), (x, y + 12))
    d.text((x, y), 't = %.1f s' % t, fill=(220, 214, 196))
S.save(sheet)
`, JSON.stringify(files), String(cols), String(scale), sheet]);
    console.log('wrote', sheet);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
