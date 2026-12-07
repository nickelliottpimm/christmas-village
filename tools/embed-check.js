// Embedded test: tools/embed-test.html's four frames (or ?src=URL). Each frame sizes itself from the iframe's own window, fullscreen and wake lock being
// refused breaks nothing, and the V overlay button works inside it. usage (after npm run build): NODE_PATH=$(npm root -g) node tools/embed-check.js . [site-url]
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [repo, site] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 2000, height: 1200 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error' && !/GL Driver/.test(m.text())) errs.push(m.text()); });
  let ok = true; const check = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + (x ? '  ' + x : '')); if (!c) ok = false; };
  for (let i = 0; i < 4; i++) {
    await p.goto(`file://${path.resolve(repo)}/tools/embed-test.html?only=${i}${site ? '&src=' + encodeURIComponent(site) : ''}`);
    const f = p.frames().find(x => x !== p.mainFrame()); await f.waitForFunction(() => window.__village, null, { timeout: 60000 });
    const el = await f.frameElement(), w = await el.getAttribute('width'), h = await el.getAttribute('height');
    await f.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.set(0.5); });
    const s = await f.evaluate(() => { const c = document.getElementById('view'); return [innerWidth, innerHeight, c.width, c.height, Math.round(c.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().height)]; });
    const scale = Math.max(1, Math.floor(Math.min(s[0] / 320, s[1] / 240)));
    check(`${w}x${h}: own window ${s[0]}x${s[1]}, canvas ${s[2]}x${s[3]} drawn ${s[4]}x${s[5]}`, s[0] === +w && s[1] === +h && s[2] === Math.ceil(s[0] / scale) && s[4] === s[2] * scale);
    await el.scrollIntoViewIfNeeded(); await el.click({ position: { x: 5, y: 5 }, force: true }); await el.focus(); await f.evaluate(() => window.focus());
    await f.evaluate(() => document.dispatchEvent(new Event('mousemove')));
    await p.keyboard.press('f'); await p.waitForTimeout(150);
    const fsg = await f.evaluate(() => !!document.fullscreenElement); if (fsg) { await f.evaluate(() => document.exitFullscreen()); await p.waitForTimeout(500); await el.click({ position: { x: 5, y: 5 }, force: true }); }
    check(`${w}x${h}: F pressed (${fsg ? 'granted' : 'refused'}), nothing broke`, await f.evaluate(() => !!window.__village.info()));
    await el.click({ position: { x: 5, y: 5 }, force: true }); const k0 = await f.evaluate(() => !document.getElementById('scan').hidden); await p.keyboard.press('v'); await p.waitForTimeout(100); const k = await f.evaluate(() => !document.getElementById('scan').hidden); if (!k) console.log('   debug', k0, await f.evaluate(() => [document.hasFocus(), document.activeElement && document.activeElement.tagName])); await p.keyboard.press('v');
    await f.evaluate(() => { document.body.classList.add('active'); });
    await f.evaluate(() => document.querySelector('button[data-act="scan"]').click()); const bt = await f.evaluate(() => !document.getElementById('scan').hidden);
    check(`${w}x${h}: V key works`, k); check(`${w}x${h}: V button works`, bt);
    await f.evaluate(() => document.querySelector('button[data-act="scan"]').click());
  }
  console.log('errors:', JSON.stringify(errs)); if (errs.length) ok = false;
  console.log(ok ? 'RESULT: pass' : 'RESULT: FAIL'); await b.close();
})();
