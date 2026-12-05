// The lighthouse beam at night, held at 8 angles (45 degrees apart, one full turn), as a contact sheet of the whole frame,
// plus single shots at dusk (faint) and by day (off), and the lantern's flare when the beam points at the camera.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/beam-sheet.js . outdir
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
(async () => {
  const [repo, out] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.train('none'); v.trip('seaside'); });
  await p.evaluate(() => {
    const v = window.__village;
    for (let i = 0; i < 3000; i++) { const s = v.tripState(), tr = v.trainState(); if (tr.state === 'dwell' && s.active && s.kind === 'seaside' && s.camX > 600) break; v.soak(0.5, 0); if (i % 4 === 0) v.info(); }
    v.soak(1, 0);
  });
  const shot = async (name, t, a) => {
    await p.evaluate(([t, a]) => { const v = window.__village; v.beam(a); if (t !== window.__lastT) { v.set(t); v.soak(1, 0); window.__lastT = t; } v.soak(1 / 30, 1); }, [t, a]);
    await p.screenshot({ path: path.join(out, name + '.png'), timeout: 120000 });
  };
  const names = [];
  for (let i = 0; i < 8; i++) { const n = `beam-night-${i}`; await shot(n, 0.92, i * Math.PI / 4); names.push(n); }
  await shot('beam-dusk', 0.745, Math.PI * 1.25);
  await shot('beam-day', 0.5, Math.PI * 1.25);
  await shot('beam-flare', 0.92, -Math.PI / 4);       // pointing at the camera
  await p.close(); await b.close();
  // contact sheet: the whole frame at half size, 4 across, with the angle in each corner
  execFileSync('python3', ['-c', `
from PIL import Image, ImageDraw
names=${JSON.stringify(names)}; out=${JSON.stringify(out)}
W,H=480,360
sheet=Image.new('RGB',(W*4,H*2))
for i,n in enumerate(names):
    im=Image.open(out+'/'+n+'.png').resize((W,H),Image.LANCZOS)
    ImageDraw.Draw(im).text((6,4),str(i*45)+' deg',fill=(255,255,255))
    sheet.paste(im,((i%4)*W,(i//4)*H))
sheet.save(out+'/seaside-beam-sheet.png')
`]);
  console.log('errors:', JSON.stringify(errs));
})();
