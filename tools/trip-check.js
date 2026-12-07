// Travel test: watches whole trips in simulated time. Screenshots of one loop at its stages, a trace of the
// train, view and loaded chunks, the view's per-frame steps (in render pixels), and memory across several trips.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/trip-check.js . handoff [trips]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, out, nTrips = '4'] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.set(0.5); v.train('none'); });
  const mem = () => p.evaluate(() => { gc(); const i = window.__village.info(); return { heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2), geometries: i.geometries, textures: i.textures, programs: i.programs, calls: i.calls }; });
  console.log('start', JSON.stringify(await mem()));
  for (let trip = 1; trip <= +nTrips; trip++) {
    await p.evaluate(() => window.__village.trip());
    // step at 30 fps, recording view steps; shoot the first trip at its stages
    const r = await p.evaluate(async shoot => {
      const v = window.__village, log = [], shots = [];
      let last = '', maxStep = 0, steps = {}, prevX = v.tripState().camX, sawActive = false, t = 0;
      for (; t < 400; t += 1 / 30) {
        v.soak(1 / 30, 0); if (Math.round(t * 30) % 30 === 0) v.info(); // render once a simulated second
        const ts = v.tripState(), tr = v.trainState(), step = Math.abs(ts.camX - prevX) * 2; // render px moved
        prevX = ts.camX; maxStep = Math.max(maxStep, step); steps[step] = (steps[step] || 0) + 1;
        if (ts.active) sawActive = true;
        const k = `${tr.state}${ts.active ? ' trip' : ''}`;
        if (k !== last) { log.push(`${t.toFixed(1)}s ${k}, view ${ts.camX}, chunks [${ts.chunks}]`); last = k;
          if (shoot && (tr.state === 'dwell' || (tr.state === 'in' && ts.active))) shots.push(t); }
        if (shoot && ts.active && [300, 1000].some(x => Math.abs(ts.camX - x) < 0.3) && !shots.includes('w' + Math.round(ts.camX))) shots.push('w' + Math.round(ts.camX));
        if (sawActive && !ts.active && tr.state === 'gap') break;
      }
      return { log, maxStep, steps, t };
    }, false);
    console.log(`trip ${trip}: ${r.t.toFixed(0)} s simulated; view steps per frame (render px: frames) ${JSON.stringify(r.steps)}`);
    if (trip === 1) console.log('  ' + r.log.join('\n  '));
    console.log(`  after trip ${trip}`, JSON.stringify(await mem()));
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
