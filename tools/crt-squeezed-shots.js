// CRT mode shots squeezed back to 4:3 (what the RF modulator gives): day, dusk, night, with the CRT overlay off and on. Colour only.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/crt-squeezed-shots.js . handoff
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const [repo, out] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html?crt=1`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(true); v.deer('up'); });
  for (const [label, time] of [['day', 0.5], ['dusk', 0.78], ['night', 0.95]]) {
    for (const on of [0, 1]) {
      if (on !== (await p.evaluate(() => document.getElementById('scan').hidden ? 0 : 1))) await p.keyboard.press('v');
      await p.evaluate(time => { const v = window.__village; v.set(time); v.deer('up'); v.set(time); }, time);
      const shot = (await p.screenshot()).toString('base64');
      const sq = await p.evaluate(async d => { const im = new Image(); im.src = 'data:image/png;base64,' + d; await im.decode(); const c = document.createElement('canvas'); c.width = 960; c.height = 720; const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, 960, 720); return c.toDataURL('image/png'); }, shot);
      fs.writeFileSync(path.join(out, `crt-${label}${on ? '-overlay-on' : ''}-squeezed-4x3.png`), Buffer.from(sq.split(',')[1], 'base64'));
    }
  }
  await b.close();
})();
