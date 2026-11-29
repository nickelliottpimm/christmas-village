// Checks ?crt=1: at 1280x720 the picture fills the screen, and a screenshot squeezed to 960x720
// matches normal mode at 960x720 pixel for pixel. Falling snow and smoke are hidden (they are random).
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/crt-check.js . [outdir]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out = '.'] = process.argv.slice(2);
  const url = `file://${path.resolve(repo)}/dist/index.html`;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const grab = async (query, width, height, file) => {
    const p = await b.newPage({ viewport: { width, height } });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(url + query);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    const info = await p.evaluate(() => {
      const v = window.__village;
      v.pause(true); v.calm(true); v.set(0.5); v.train(0.1); v.set(0.5);
      const c = document.getElementById('view').getBoundingClientRect();
      const g = document.getElementById('guide'); g.hidden = false;
      const r = g.getBoundingClientRect(); g.hidden = true;
      return { canvas: [c.left, c.top, c.width, c.height], guide: [r.left, r.top, r.width, r.height], buffer: [document.getElementById('view').width, document.getElementById('view').height] };
    });
    const shot = await p.screenshot({ path: file && path.join(out, file) });
    // read back raw pixels in the page for comparison
    const px = await p.evaluate(async b64 => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      return Array.from(x.getImageData(0, 0, img.width, img.height).data);
    }, shot.toString('base64'));
    await p.close();
    return { info, px, width, height };
  };
  const crt = await grab('?crt=1', 1280, 720, 'crt-1280x720.png');
  const normal = await grab('', 960, 720, null);
  // squeeze 1280 -> 960 by nearest neighbour: each 4-px column block becomes 3 px, all from the same source pixel
  let diff = 0;
  for (let y = 0; y < 720; y++) for (let x = 0; x < 960; x++) {
    const sx = Math.floor((x + 0.5) * 4 / 3), a = (y * 1280 + sx) * 4, bb = (y * 960 + x) * 4;
    for (let k = 0; k < 3; k++) if (crt.px[a + k] !== normal.px[bb + k]) { diff++; break; }
  }
  console.log('crt canvas', JSON.stringify(crt.info));
  console.log('normal canvas', JSON.stringify(normal.info));
  console.log(`fills 1280x720: ${crt.info.canvas.join(',') === '0,0,1280,720'}`);
  console.log(`squeezed crt vs normal: ${diff} of ${960 * 720} pixels differ`);
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
