// Screenshots of the trip's woods: both dead stands and a thinned stretch, each by day, by night, in black and white
// and in CRT mode (stretched at 1280x720, and squeezed back to 4:3). 960x720 = 3x the 320x240 base.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/woods-shots.js . handoff
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const places = [['stand1', 320], ['stand2', 920], ['thin', 470]]; // the train stands on the line at each
  const shoot = async (query, size, list) => {
    const p = await b.newPage({ viewport: size });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(`file://${path.resolve(repo)}/dist/index.html${query}`);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    for (const [name, X, t, bw] of list) {
      await p.evaluate(([X, t, bw]) => {
        const v = window.__village;
        v.pause(true); v.drift(false); v.calm(true); v.set(t); v.train('@' + (X + 4)); v.view(X); v.set(t);
        document.getElementById('view').classList.toggle('bw', bw);
      }, [X, t, !!bw]);
      await p.screenshot({ path: path.join(out, `${name}.png`) });
    }
    await p.close();
  };
  for (const [name, X] of places) {
    await shoot('', { width: 960, height: 720 }, [[`woods-${name}-day`, X, 0.5], [`woods-${name}-night`, X, 0.92], [`woods-${name}-bw-day`, X, 0.5, 1], [`woods-${name}-bw-night`, X, 0.92, 1]]);
    await shoot('?crt=1', { width: 1280, height: 720 }, [[`woods-${name}-crt-night`, X, 0.92], [`woods-${name}-crt-day`, X, 0.5]]);
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
