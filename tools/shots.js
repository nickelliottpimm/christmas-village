// Handoff screenshots at 3x the 320x240 base (zoom 2), 16:9 normal mode at 1280x720, and one ?crt=1 shot.
// The clock is paused for each shot and the train placed, so shots are repeatable apart from falling snow.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/shots.js . handoff
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out] = process.argv.slice(2);
  const url = `file://${path.resolve(repo)}/dist/index.html`;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const errs = [];
  const shoot = async (query, size, list) => {
    const p = await b.newPage({ viewport: size });
    p.on('pageerror', e => errs.push(String(e)));
    p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(url + query);
    await p.waitForFunction(() => window.__village);
    await p.addStyleTag({ content: 'nav{display:none!important}' });
    for (const [name, t, train, bw, safe] of list) {
      await p.evaluate(([t, train, bw, safe]) => {
        const v = window.__village;
        v.pause(true); v.drift(false); v.train(train); v.set(t);
        document.getElementById('view').classList.toggle('bw', bw);
        document.getElementById('guide').hidden = !safe;
      }, [t, train, !!bw, !!safe]);
      await p.screenshot({ path: path.join(out, `${name}.png`) });
    }
    const info = await p.evaluate(() => window.__village.info());
    await p.close();
    return info;
  };
  // [name, time of day, train position (fraction of loop), black and white, safe-area guide]
  // train: 'halt' parks it at the halt, 'none' hides it, a number 0..1 runs it along the line
  const info = await shoot('', { width: 960, height: 720 }, [
    ['day', 0.5, 'halt'], ['dusk', 0.745, 0.35], ['night', 0.92, 'halt'],
    ['bw-day', 0.5, 'halt', 1], ['bw-night', 0.92, 'halt', 1], ['safe', 0.5, 'halt', 0, 1],
    ['halt-empty-day', 0.5, 'none'], ['halt-empty-night', 0.92, 'none'],
    ['train-steep-day', 0.5, 'steep'], ['train-steep-night', 0.92, 'steep'],
  ]);
  await shoot('', { width: 1280, height: 720 }, [['wide-16x9-day', 0.5, 'halt'], ['wide-16x9-night', 0.92, 'halt']]);
  await shoot('?crt=1', { width: 1280, height: 720 }, [['crt-1280x720', 0.92, 'halt', 0, 1]]);
  await shoot('?crt=1', { width: 1920, height: 1080 }, [['crt-1920x1080', 0.92, 'halt', 0, 1]]);
  console.log('frame', JSON.stringify(info));
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
