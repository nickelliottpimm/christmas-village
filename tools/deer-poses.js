// Deer pose sheets and a free-running frame sequence, cropped round the deer at 3x the 320x240 base.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/deer-poses.js . handoff
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  const clip = { x: 60, y: 300, width: 260, height: 180 }; // the deer at the forest edge
  const shot = async (file, bw) => {
    await p.evaluate(bw => document.getElementById('view').classList.toggle('bw', bw), !!bw);
    await p.screenshot({ path: path.join(out, file), clip });
  };
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(true); v.train('none'); v.set(0.5); });
  for (const pose of ['graze', 'up', 'lookL', 'lookR', 'walk']) {
    await p.evaluate(pose => { window.__village.deer(pose); window.__village.set(0.5); window.__village.deer(pose); }, pose);
    await shot(`deer-${pose}.png`); await shot(`deer-${pose}-bw.png`, true);
  }
  // free running: one frame every 2 simulated seconds for 40 s
  await p.evaluate(() => { const v = window.__village; v.deer('free'); v.set(0.5); });
  const states = [];
  for (let i = 0; i < 20; i++) {
    await p.evaluate(() => { const v = window.__village; v.soak(2, 1e9); v.set; });
    await p.evaluate(() => window.__village.info()); // render the current frame
    states.push(await p.evaluate(() => window.__village.deerState().join(' ')));
    await shot(`seq-${String(i).padStart(2, '0')}.png`);
  }
  console.log(states.map((s, i) => `t=${2 * (i + 1)}s: ${s}`).join('\n'));
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
