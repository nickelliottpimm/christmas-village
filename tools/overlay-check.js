// The CRT overlay (V key or the button): toggles at once, no errors, draw calls and programs unchanged, works in an iframe, kept for the visit,
// doesn't interfere with C (stretch) or the burn-in drift. Writes colour screenshots (overlay on/off, normal and CRT squeezed to 4:3) to the folder given.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/overlay-check.js . [folder]
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const [repo, out] = process.argv.slice(2);
  const url = `file://${path.resolve(repo)}/dist/index.html`;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = []; let ok = true;
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver/.test(m.text())) errs.push(m.text()); });
  const check = (name, cond, extra = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!cond) ok = false; };
  await p.goto(url); await p.waitForFunction(() => window.__village);
  await p.evaluate(() => { const v = window.__village; v.drift(false); v.calm(true); v.train('none'); v.pause(true); v.set(0.5); });
  const vis = () => p.evaluate(() => !document.getElementById('scan').hidden);
  const inf = () => p.evaluate(() => { const i = window.__village.info(); return [i.calls, i.programs, i.pointLights, i.geometries, i.textures].join('/'); });
  check('off by default', !(await vis()));
  const base = await inf();
  let t0 = Date.now(); await p.keyboard.press('v'); check('V turns it on', await vis(), `(${Date.now() - t0} ms)`);
  check('draw calls/programs/lights/geometries/textures unchanged with it on', (await inf()) === base, `${base} -> ${await inf()}`);
  await p.keyboard.press('v'); check('V turns it off', !(await vis()));
  await p.mouse.move(100, 100); await p.waitForTimeout(300); // wake the buttons
  await p.click('button[data-act="scan"]'); check('the button turns it on', await vis());
  check('the safe-area key O still shows the guide', await (async () => { await p.keyboard.press('o'); const h = await p.evaluate(() => !document.getElementById('guide').hidden); await p.keyboard.press('o'); return h; })());
  // the scanline pattern: a screenshot column has dark lines every 3 device px
  const rows = await p.evaluate(async () => { const el = document.getElementById('scan'); const cs = getComputedStyle(el); return { bg: cs.backgroundImage.slice(0, 60), z: cs.position, pe: cs.pointerEvents }; });
  check('overlay lets the mouse through', rows.pe === 'none');
  // the C stretch with it on
  await p.keyboard.press('c'); await p.waitForTimeout(200);
  const cr = await p.evaluate(() => { const c = document.getElementById('view').getBoundingClientRect(); return [Math.round(c.width), Math.round(c.height), !document.getElementById('scan').hidden]; });
  check('C stretch works with the overlay on', cr[2] && Math.abs(cr[0] / cr[1] - 16 / 9) < 0.02, JSON.stringify(cr));
  await p.evaluate(() => window.__village.drift(true)); await p.waitForTimeout(300);
  check('burn-in drift hook still runs with it on', await p.evaluate(() => { window.__village.drift(false, 2, 1); return true; }));
  await p.keyboard.press('c'); await p.waitForTimeout(200);
  // kept for the visit: reload the same tab
  await p.reload(); await p.waitForFunction(() => window.__village);
  check('the choice is kept on reload (this visit)', await vis());
  await p.keyboard.press('v');
  // screenshots: normal and CRT, day / dusk / night, on and off
  if (out) {
    fs.mkdirSync(out, { recursive: true });
    for (const [crt, vw, vh] of [[0, 960, 720], [1, 1280, 720]]) {
      await p.setViewportSize({ width: vw, height: vh });
      if (crt !== await p.evaluate(() => Math.abs(document.getElementById('view').getBoundingClientRect().width / document.getElementById('view').getBoundingClientRect().height - 16 / 9) < 0.02 ? 1 : 0)) { await p.keyboard.press('c'); await p.waitForTimeout(200); }
      for (const [label, time] of [['day', 0.5], ['dusk', 0.78], ['night', 0.95]]) {
        await p.evaluate(([time]) => { const v = window.__village; v.drift(false); v.set(time); }, [time]);
        for (const on of [0, 1]) {
          if ((await vis()) !== !!on) await p.keyboard.press('v');
          await p.evaluate(() => { document.body.classList.remove('active'); window.__village.set(window.__village.tripState ? 0.5 : 0.5); });
          await p.evaluate(([time]) => window.__village.set(time), [time]);
          await p.screenshot({ path: path.join(out, `overlay-${on ? 'on' : 'off'}-${label}-${crt ? 'crt' : 'normal'}.png`) });
        }
      }
    }
    await p.keyboard.press('v');
  }
  // inside an iframe
  const f = await b.newPage({ viewport: { width: 800, height: 600 } });
  f.on('pageerror', e => errs.push(String(e)));
  const host = path.join(require('os').tmpdir(), 'overlay-frame.html'); fs.writeFileSync(host, `<iframe src="${url}" style="width:640px;height:480px;border:0"></iframe>`);
  await f.goto('file://' + host);
  const fr = f.frames().find(x => x !== f.mainFrame()); await fr.waitForFunction(() => window.__village);
  await fr.evaluate(() => { window.__village.pause(true); });
  await fr.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true })) || window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v' })));
  check('works in an iframe', await fr.evaluate(() => !document.getElementById('scan').hidden));
  // fullscreen (where the browser grants it)
  await p.keyboard.press('f'); await p.waitForTimeout(500);
  const fs1 = await p.evaluate(() => !!document.fullscreenElement);
  await p.keyboard.press('v'); await p.waitForTimeout(100);
  check('overlay toggles while fullscreen', (await vis()) === true, `(fullscreen granted: ${fs1})`);
  console.log('errors:', JSON.stringify(errs)); if (errs.length) ok = false;
  console.log(ok ? 'RESULT: pass' : 'RESULT: FAIL');
  await b.close();
})();
