// A simulated long run with journeys: memory, geometries, draw calls, and how the time splits between the village on
// screen, the woods/journey, the workshop stop and the seaside stop, and which kinds of journey were taken, in order. Software GL: render times are not meaningful.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/long-run.js . [hours=6]
const { chromium } = require('playwright');
(async () => {
  const [repo, hoursArg] = process.argv.slice(2);
  const hours = +(hoursArg || 6);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${require('path').resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.calm(false); });
  const heap = () => p.evaluate(() => { gc(); return +(performance.memory.usedJSHeapSize / 1048576).toFixed(2); });
  // the first departure with no key press: how long until the train leaves for the journey?
  const first = await p.evaluate(() => {
    const v = window.__village; let t = 0, seen = false;
    for (; t < 400; t++) { v.soak(1, 0); const s = v.tripState(); if (s.active) { seen = true; break; } }
    return { seenTripAfterSeconds: seen ? t : null, kind: v.tripState().kind, train: v.trainState().state };
  });
  console.log('first departure (no key): trip active after', JSON.stringify(first));
  const tot = { village: 0, journey: 0, workshop: 0, seaside: 0, trips: 0, seconds: 0 }, order = [first.kind];
  console.log('heap MB start', await heap());
  for (let m = 30; m <= hours * 60; m += 30) {
    const r = await p.evaluate(() => {
      const v = window.__village, c = { village: 0, journey: 0, workshop: 0, seaside: 0, trips: 0, kinds: [] };
      let was = v.tripState().active;
      for (let i = 0; i < 1800; i++) {
        v.soak(1, 0);
        const s = v.tripState();
        if (s.active && !was) { c.trips++; c.kinds.push(s.kind); }
        was = s.active;
        if (Math.abs(s.camX - s.villageX) < 330) c.village++;
        else if (Math.abs(s.camX - 687) < 60) c[s.kind === 'seaside' ? 'seaside' : 'workshop']++;
        else c.journey++;
      }
      const sk = v.soak(30, 300);
      return { c, ms: sk.stepMs, info: v.info() };
    });
    for (const k of ['village', 'journey', 'workshop', 'seaside', 'trips']) tot[k] += r.c[k];
    order.push(...r.c.kinds);
    tot.seconds += 1800;
    console.log(`sim ${m / 60} h: heap ${await heap()} MB, step ${r.ms.toFixed(3)} ms, geoms ${r.info.geometries}, tex ${r.info.textures}, programs ${r.info.programs}, calls ${r.info.calls} (${r.info.callsNoShadow})`);
  }
  const pc = k => (100 * tot[k] / tot.seconds).toFixed(1) + '%';
  console.log(`time split over ${hours} h: village on screen ${pc('village')}, woods/journey ${pc('journey')}, workshop stop ${pc('workshop')}, seaside stop ${pc('seaside')}; journeys ${tot.trips}`);
  console.log('journey kinds in order (first few):', order.slice(0, 12).join(', '), '| workshop', order.filter(k => k === 'workshop').length, 'seaside', order.filter(k => k === 'seaside').length);
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
