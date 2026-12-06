// Antler contact sheets (round 3): every reindeer in the village (the stag, at every heading and head turn) and in the workshop (the sleigh team, at every
// step of the head pattern), day and night, enlarged 2x on a grey ground. Each must show two separate antlers. Writes antlers-village.png and antlers-workshop.png.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/antler-sheet.js . [folder, default handoff]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out = 'handoff'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver/.test(m.text())) errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.calm(true); v.train('none'); });
  const sheet = async (file, cells, cols, w, h) => {
    const html = '<body style="margin:0;background:#2a2a2e;color:#ddd;font:11px monospace">' + cells.map(([l, d]) => `<div style="display:inline-block;margin:2px;vertical-align:top"><div>${l}</div><img src="data:image/png;base64,${d}" style="width:${w * 2}px;height:${h * 2}px;image-rendering:pixelated"></div>`).join('') + '</body>';
    const q = await b.newPage({ viewport: { width: cols * (w * 2 + 6), height: Math.ceil(cells.length / cols) * (h * 2 + 24) + 4 } });
    await q.setContent(html); await q.screenshot({ path: path.join(out, file) }); await q.close();
  };
  // the village's stag: 4 headings x (head up, turned left, turned right), day and night
  let cells = [];
  for (const [tl, time] of [['day', 0.5], ['night', 0.95]]) for (const pose of ['up', 'lookL', 'lookR']) for (const dir of [0, 1, 2, 3]) {
    await p.evaluate(([pose, dir, time]) => { const v = window.__village; v.set(time); v.deer(pose, dir); v.set(time); v.deer(pose, dir); }, [pose, dir, time]);
    cells.push([`${tl} ${pose} facing ${dir}`, (await p.screenshot({ clip: { x: 130, y: 280, width: 130, height: 110 } })).toString('base64')]);
  }
  await sheet('antlers-village.png', cells, 6, 130, 110);
  // the workshop's team: the head pattern's steps (each deer sits at its own offset, so the three show different steps at once)
  cells = [];
  for (const [tl, time] of [['day', 0.5], ['night', 0.95]]) {
    await p.evaluate(time => { const v = window.__village; v.set(time); v.view(687, 'workshop'); v.set(time); }, time);
    for (const c of [0.5, 3.6, 5.0, 7.0, 8.6, 11.5, 13.9, 14.6]) {
      await p.evaluate(([c, time]) => { const v = window.__village; v.workshopClock(c); v.set(time); }, [c, time]);
      cells.push([`${tl}, clock ${c} s`, (await p.screenshot({ clip: { x: 640, y: 110, width: 220, height: 160 } })).toString('base64')]);
    }
  }
  await sheet('antlers-workshop.png', cells, 4, 220, 160);
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
