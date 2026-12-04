// Checks CRT stretch (?crt=1 / C key). For 1280x720 and 1920x1080: the 4:3 picture must fill the largest 16:9
// area of the window, centred, and squeezed back to 4:3 it must match normal mode: we sample the centre of every
// stretched source pixel and compare with the same pixel of a 960x720 normal-mode shot (3x).
// Also checks the C key: switches live (no reload, same time of day) and updates the address.
// Falling snow and smoke are hidden, the drift held at 0 and the deer held in one pose (they are random).
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/crt-check.js . [outdir]
// WS=1 puts the view on Santa's workshop at the trip's stop instead of the village halt.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out = '.'] = process.argv.slice(2);
  const url = `file://${path.resolve(repo)}/dist/index.html`;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const open = async (query, width, height) => {
    const p = await b.newPage({ viewport: { width, height } });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(url + query);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    await p.evaluate(ws => { const v = window.__village; v.pause(true); v.drift(false); v.deer('up'); v.calm(true); if (ws) { v.view(687); v.train('@687'); } else v.train('halt'); v.set(0.5); }, !!process.env.WS);
    return p;
  };
  const pixels = async (p, file) => {
    const shot = await p.screenshot({ path: file && path.join(out, file) });
    return p.evaluate(async b64 => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      return Array.from(x.getImageData(0, 0, img.width, img.height).data);
    }, shot.toString('base64'));
  };
  const rect = p => p.evaluate(() => { const r = document.getElementById('view').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });

  const normal = await open('', 960, 720);
  const ref = await pixels(normal, null); // 3x: source pixel (i, j) centre at (3i+1, 3j+1)
  await normal.close();
  for (const [W, H] of [[1280, 720], [1920, 1080]]) {
    const p = await open('?crt=1', W, H);
    const r = await rect(p);
    const w = Math.round(Math.min(W, H * 16 / 9)), h = Math.round(w * 9 / 16);
    const want = [(W - w) / 2, (H - h) / 2, w, h];
    const px = await pixels(p, `crt-${W}x${H}.png`);
    let diff = 0;
    for (let j = 0; j < 240; j++) for (let i = 0; i < 320; i++) {
      const sx = Math.floor(r[0] + (i + 0.5) * r[2] / 320), sy = Math.floor(r[1] + (j + 0.5) * r[3] / 240);
      const a = (sy * W + sx) * 4, c = ((3 * j + 1) * 960 + 3 * i + 1) * 4;
      for (let k = 0; k < 3; k++) if (px[a + k] !== ref[c + k]) { diff++; break; }
    }
    const sx = r[2] / 320, sy = r[3] / 240;
    console.log(`${W}x${H}: canvas ${r.join(',')} (want ${want.join(',')}), scale ${sx} x ${sy}, ` +
      `pixel aspect ${(sx / sy).toFixed(4)} (4:3 stretch = 1.3333), squeezed to 4:3: ${diff} of 76800 source pixels differ`);
    await p.close();
  }
  // C key: live switch, time of day kept, address updated
  const p = await open('', 1280, 720);
  await p.evaluate(() => { window.__mark = 1; });
  const t0 = await p.evaluate(() => window.__village.info() && document.getElementById('view').getBoundingClientRect().width);
  await p.keyboard.press('c');
  const on = await p.evaluate(() => [location.search, document.getElementById('view').getBoundingClientRect().width, window.__mark]);
  await p.keyboard.press('c');
  const off = await p.evaluate(() => [location.search, document.getElementById('view').getBoundingClientRect().width, window.__mark]);
  console.log(`C key: normal width ${t0} -> on ${JSON.stringify(on)} -> off ${JSON.stringify(off)} (__mark 1 = no reload)`);
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
