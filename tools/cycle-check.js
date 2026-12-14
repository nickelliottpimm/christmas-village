// The automatic cycle: fast-forwards several full cycles of the schedule (VISITS in src/village.js) with no keys, and checks the visits come in
// the scheduled order, nothing sticks, there are no errors, and the heap is level at every return to the village. Then a key override:
// W (seaside) and G (fair) are each taken next and the schedule carries on where it was.
// Arrivals: during the no-key run, every stop the train makes at a scene (a dwell that ends with the trip still on, so not the village
// halt) is recorded with its kind, where the view stood and how long the train stood; each of workshop, seaside and fair must be
// reached at its stop's view once per cycle, with no key pressed.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/cycle-check.js . [cycles=3]   (or the deployed page's address in place of .)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, cyclesArg = '3'] = process.argv.slice(2), cycles = +cyclesArg;
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await b.newPage({ viewport: { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
  await p.goto(/^https?:/.test(repo) ? repo : `file://${path.resolve(repo)}/dist/index.html`);   // a repo folder, or a page's address (the deployed site)
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.drift(false); v.calm(true); v.set(0.5); });
  const VISITS = await p.evaluate(() => window.__village.schedule());
  console.log('schedule', JSON.stringify(VISITS));
  const cdp = await p.context().newCDPSession(p);
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); await new Promise(r => setTimeout(r, 300)); await cdp.send('HeapProfiler.collectGarbage'); return p.evaluate(() => +(performance.memory.usedJSHeapSize / 1048576).toFixed(1)); };
  const target = VISITS.length * cycles;
  // run in slices: each slice goes on to the next return from a trip (or 600 s), then the heap is read after a full collection from outside the page
  const ends = [], arrivals = []; let t = 0, maxQuiet = 0, total = 0;
  while (total < target && t < 20000) {
    const r = await p.evaluate(TARGET => {
      const v = window.__village, arr = []; let t = 0, last = '', lastChange = 0, maxQuiet = 0, st = v.tripState().active, ended = false, prevState = v.trainState().state, dwellAt = 0, dwellKind = null;
      for (; t < 600; t += 1 / 30) {
        v.soak(1 / 30, 0); if (Math.round(t * 30) % 120 === 0) v.info();
        const ts = v.tripState(), tr = v.trainState(), key = `${tr.state}|${ts.active}|${ts.visitTotal}`;
        if (key !== last) { last = key; lastChange = t; }
        maxQuiet = Math.max(maxQuiet, t - lastChange);
        if (tr.state === 'dwell' && prevState !== 'dwell') { dwellAt = t; dwellKind = ts.kind; }
        if (prevState === 'dwell' && tr.state !== 'dwell' && ts.active && dwellKind) arr.push({ kind: dwellKind, view: ts.camX, stood: +(t - dwellAt).toFixed(1) });   // a scene's stop
        prevState = tr.state;
        if (st && !ts.active) { ended = true; break; }
        st = ts.active;
        if (ts.visitTotal >= TARGET && tr.state === 'gap') break;
      }
      return { t, maxQuiet, ended, total: v.tripState().visitTotal, arr };
    }, target);
    arrivals.push(...r.arr);
    t += r.t; maxQuiet = Math.max(maxQuiet, r.maxQuiet); total = r.total;
    if (r.ended) ends.push([+t.toFixed(0), await heap()]);
  }
  const r = { t, total, maxQuiet, visits: await p.evaluate(() => window.__village.tripState().visits), ends };
  console.log(`simulated ${r.t.toFixed(0)} s; visits taken: ${r.total}; longest stretch with no state change ${r.maxQuiet.toFixed(0)} s`);
  const want = Array.from({ length: Math.min(r.total, 64) }, (_, i) => VISITS[(r.total - Math.min(r.total, 64) + i) % VISITS.length]);
  const okOrder = JSON.stringify(r.visits) === JSON.stringify(want) && r.total >= target;
  const hs = r.ends.map(e => e[1]); console.log('heap (MB) at each return to the village:', hs.join(' '), '| spread', (Math.max(...hs) - Math.min(...hs)).toFixed(1));
  console.log('order', okOrder ? 'OK' : 'WRONG', JSON.stringify(r.visits.slice(-VISITS.length * 2)));
  const STOP_VIEW = { workshop: 687, seaside: 690, fair: 687 }, counts = {};
  for (const a of arrivals) { const ok = a.view === STOP_VIEW[a.kind]; counts[a.kind] = (counts[a.kind] || 0) + (ok ? 1 : 0); console.log(`  arrived at the ${a.kind} (no keys): the view at ${a.view} (its stop ${STOP_VIEW[a.kind]})${ok ? '' : ' WRONG'}, the train stood ${a.stood} s`); }
  const okArr = ['workshop', 'seaside', 'fair'].every(k => (counts[k] || 0) >= cycles);
  console.log('arrivals with no keys pressed', okArr ? 'OK' : 'WRONG', JSON.stringify(counts));
  console.log('heap after the run:', await heap(), 'MB');
  console.log('errors:', JSON.stringify(errs));
  // a key press (W, then G, as a viewer would press them) takes that trip next, then the schedule carries on from where it was
  let okOv = true;
  for (const [key, kind] of [['w', 'seaside'], ['g', 'fair']]) {
    const idx = await p.evaluate(() => window.__village.tripState().visitIdx);
    await p.keyboard.press(key);
    const ov = await p.evaluate(idx => {
      const v = window.__village, base = v.tripState().visitTotal;
      const until = n => { for (let t = 0; t < 900; t += 1 / 30) { v.soak(1 / 30, 0); const s = v.tripState(); if (s.visitTotal >= base + n && !s.active && v.trainState().state === 'gap') return; } };
      until(1); const taken = v.tripState().visits.slice(-1)[0], idxAfter = v.tripState().visitIdx;
      until(2); const next = v.tripState().visits.slice(-1)[0];
      return { idx, taken, idxAfter, next, expect: v.schedule()[idx] };
    }, idx);
    const ok = ov.taken === kind && ov.idxAfter === ov.idx && ov.next === ov.expect; okOv = okOv && ok;
    console.log(`override ${key.toUpperCase()}`, ok ? 'OK' : 'WRONG', JSON.stringify(ov));
  }
  console.log(okOrder && okArr && okOv && !errs.length && r.maxQuiet < 120 ? 'RESULT: pass' : 'RESULT: FAIL');
  await b.close();
})();
