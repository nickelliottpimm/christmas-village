// Real-time frame rate with ?debug=1 (software GL in a container: compare builds, not absolute numbers).
// Samples the overlay once a second: 8 s of village, then a trip is started (J) and sampled for a while.
// usage: NODE_PATH=$(npm root -g) node tools/fps-check.js <dist folder> [seconds-of-trip, default 100]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [dist, secs = '100'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--enable-precise-memory-info'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  await p.goto(`file://${path.resolve(dist)}/index.html?debug=1&time=0.5&drift=0`);
  await p.waitForFunction(() => window.__village);
  const rows = [];
  const read = async phase => {
    const t = await p.evaluate(() => document.querySelector('pre')?.textContent || '');
    const m = t.match(/fps ([\d.]+)\ndraw calls (\d+) \(with shadow pass (\d+)\)\ntriangles (\d+)\nJS heap ([\d.]+) MB/), v = t.match(/trip (on, view at (\d+)|off|requested)/);
    if (m) rows.push({ phase, fps: +m[1], calls: +m[2], peak: +m[3], tris: +m[4], heap: +m[5], view: v && v[2] ? +v[2] : null });
  };
  await p.waitForTimeout(3000);
  for (let i = 0; i < 8; i++) { await p.waitForTimeout(1000); await read('village'); }
  await p.keyboard.press('j');
  for (let i = 0; i < +secs; i++) {
    await p.waitForTimeout(1000);
    await read('trip');
  }
  const avg = a => a.length ? (a.reduce((s, x) => s + x, 0) / a.length).toFixed(1) : 'n/a';
  const bucket = (name, f) => { const r = rows.filter(f); console.log(`${name.padEnd(34)} n=${String(r.length).padStart(3)} fps avg ${avg(r.map(x => x.fps))} min ${r.length ? Math.min(...r.map(x => x.fps)) : 'n/a'}, calls avg ${avg(r.map(x => x.calls))} peak ${r.length ? Math.max(...r.map(x => x.peak)) : 'n/a'}, tris ${avg(r.map(x => x.tris))}, heap ${avg(r.map(x => x.heap))} MB`); };
  bucket('village, no trip', x => x.phase === 'village');
  bucket('trip, view in the village (<=130)', x => x.phase === 'trip' && x.view !== null && x.view <= 130);
  bucket('trip, woods and scene (170-1170)', x => x.phase === 'trip' && x.view !== null && x.view > 130 && x.view < 1210);
  bucket('trip, village again (>=1210)', x => x.phase === 'trip' && x.view !== null && x.view >= 1210);
  await b.close();
})();
