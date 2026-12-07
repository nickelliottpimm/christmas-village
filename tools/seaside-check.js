// Seaside terminus check: is the train completely hidden while it waits, with no pop or glimpse as it goes in, is
// turned round, and comes out? Every frame (30 a second, simulated) is rendered twice, with the train and its steam and
// without, and the two pictures are compared pixel for pixel. A difference means some of the train is on screen.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/seaside-check.js . [crt=0|1] [time=0.5]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, crtArg, timeArg] = process.argv.slice(2);
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: crtArg === '1' ? { width: 1280, height: 720 } : { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html${crtArg === '1' ? '?crt=1' : ''}`);
  await p.waitForFunction(() => window.__village);
  await p.evaluate(t => { const v = window.__village; v.pause(true); v.drift(false); v.set(t); v.train('none'); v.trip('seaside'); }, +(timeArg || 0.5));
  const r = await p.evaluate(() => {
    const v = window.__village, rows = [];
    // run to the coast without rendering, then watch every frame
    for (let t = 0; t < 400; t += 1 / 30) { v.soak(1 / 30, 0); const s = v.tripState(); if (s.active && s.kind === 'seaside' && s.camX > 520 && v.trainState().state === 'in') break; if (Math.round(t * 30) % 30 === 0) v.info(); }
    const diff = (A, B) => { let n = 0; for (let i = 0; i < A.d.length; i += 4) if (A.d[i] !== B.d[i] || A.d[i + 1] !== B.d[i + 1] || A.d[i + 2] !== B.d[i + 2]) n++; return n; };
    let leftStation = 0;
    for (let f = 0; f < 30 * 120; f++) {
      v.soak(1 / 30, 0);
      const tr = v.trainState(), s = v.tripState();
      v.hideTrain(false); const A = v.grab(); v.hideTrain(true); const B = v.grab(); v.hideTrain(false);
      rows.push([f, tr.state, tr.dir, +tr.a.toFixed(1), diff(A, B), tr.inside ? 1 : 0, s.camX]);
      if (tr.dir < 0 && tr.state === 'in' && tr.a < 1000 && rows[rows.length - 1][4] === 0 && f > 200) leftStation++;
      if (tr.dir < 0 && tr.state === 'in' && rows[rows.length - 1][3] < 560) break; // well clear of the station, heading home
    }
    return rows;
  });
  // summarise: runs of frames with and without a visible train
  let runs = [], cur = null;
  for (const [f, st, dir, a, d, ins, cam] of r) {
    const vis = d > 0;
    if (!cur || cur.vis !== vis) { cur = { vis, from: f, to: f, st: new Set(), minD: d, maxD: d, a0: a }; runs.push(cur); }
    cur.to = f; cur.st.add(`${st}${dir > 0 ? '>' : '<'}`); cur.minD = Math.min(cur.minD, d); cur.maxD = Math.max(cur.maxD, d); cur.a1 = a;
  }
  console.log(`frames ${r.length} (${(r.length / 30).toFixed(1)} s simulated)${crtArg === '1' ? ', CRT mode' : ''}`);
  for (const c of runs) console.log(`  frames ${c.from}-${c.to} (${((c.to - c.from + 1) / 30).toFixed(2)} s): ${c.vis ? 'TRAIN VISIBLE' : 'hidden (0 pixels differ)'}, states ${[...c.st].join(' ')}, differing pixels ${c.minD}..${c.maxD}`);
  const flip = r.findIndex((x, i) => i && x[2] !== r[i - 1][2]);
  console.log(`turn-round at frame ${r[flip]?.[0]} (dir ${r[flip - 1]?.[2]} -> ${r[flip]?.[2]}), differing pixels at that frame and either side: ${[flip - 1, flip, flip + 1].map(i => r[i]?.[4]).join(', ')}`);
  const hiddenRuns = runs.filter(c => !c.vis);
  const long = hiddenRuns.sort((a, b) => (b.to - b.from) - (a.to - a.from))[0];
  console.log(`longest hidden run: frames ${long.from}-${long.to}; flip inside it: ${flip >= long.from && flip <= long.to}; visible runs: ${runs.filter(c => c.vis).length} (expect 2: going in, coming out)`);
  console.log('errors:', JSON.stringify(errs.filter(e => !/GL Driver Message/.test(e))));
  await b.close();
})();
