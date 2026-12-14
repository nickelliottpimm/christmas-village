// Travel shadow check (round 3): runs whole trips of each kind from the morning (the first stop by day), frame by frame at 30 fps (every frame rendered, at a
// small window so it is quick), and watches the ground shadows' fade:
//  - while the view moves, the shadow map is never redrawn while the shadows show (a redraw is what makes them jump);
//  - at each stop the map is redrawn while they are fully out, and only then do they fade back in, smoothly;
//  - they come back fully at every stop, and stay full while the view is still.
// usage (from the repo root, after npm run build): NODE_PATH=$(npm root -g) node tools/shadow-check.js . [kinds, comma-separated] [start time]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [repo, kindsArg = 'workshop,seaside,fair', startArg = '0.28'] = process.argv.slice(2);   // start: the time of day the trip is asked for (0.28: the first stop by day, about 0.58; home at dusk)
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 320, height: 240 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(() => { const v = window.__village; v.pause(true); v.drift(false); v.set(0.45); v.train('none'); });
  let fail = false;
  for (const kind of kindsArg.split(',')) {
    await p.evaluate(a => { const v = window.__village; v.set(a.t); v.trip(a.k); }, { k: kind, t: +startArg });
    const r = await p.evaluate(() => {
      const v = window.__village;
      let prevX = v.tripState().camX, prev = v.shadowState(), sawActive = false, t = 0;
      const out = { frames: 0, movingFrames: 0, movingShown: 0, jumpsShown: 0, maxRise: 0, maxFall: 0, stops: [], fullWhileStill: 0, stillFrames: 0, log: [] };
      let stop = null, lastMove = -1;
      for (; t < 420; t += 1 / 30) {
        v.soak(1 / 30, 1);                                  // one step, one render (the shadow pass only when the loop asks for it)
        const ts = v.tripState(), s = v.shadowState(), moved = ts.camX !== prevX && Math.abs(ts.camX - prevX) < 100,   // (not the loop's shift home: nothing moves on screen)
           drew = s.draws !== prev.draws;
        prevX = ts.camX; out.frames++;
        if (ts.active) sawActive = true;
        const d = s.intensity - prev.intensity;
        out.maxRise = Math.max(out.maxRise, d); out.maxFall = Math.max(out.maxFall, -d);
        if (moved) { out.movingFrames++; lastMove = t; if (s.intensity > 0.001) out.movingShown++; if (drew && prev.intensity > 0.001) out.jumpsShown++; }
        // a stop: the hold has just been let go
        if (prev.hold && !s.hold) stop = { at: +t.toFixed(2), view: ts.camX, drewAtK: null, full: null, movedAfter: 0 };
        if (stop) {
          if (drew && stop.drewAtK === null) stop.drewAtK = +prev.intensity.toFixed(4);   // the strength shown when the redraw landed
          if (moved) stop.movedAfter++;
          if (s.intensity >= 0.999 && stop.full === null) { stop.full = +(t - stop.at).toFixed(2); }
          if (s.hold || (stop.full !== null)) { out.stops.push(stop); stop = null; }
        }
        // still (no view step for 3 s, not held): the shadows should be full
        if (!s.hold && t - lastMove > 3 && lastMove >= 0) { out.stillFrames++; if (s.intensity >= 0.999) out.fullWhileStill++; }
        prev = s;
        if (sawActive && !ts.active && v.trainState().state === 'gap') break;
      }
      out.t = +t.toFixed(1);
      return out;
    });
    const bad = r.jumpsShown > 0 || r.stops.some(s => s.drewAtK === null || s.drewAtK > 0.001 || s.full === null || s.movedAfter > 0) || r.stillFrames !== r.fullWhileStill || r.maxRise > 0.06;
    if (bad) fail = true;
    console.log(`${kind}: ${r.t} s, ${r.frames} frames; the view moved in ${r.movingFrames}, the shadows showed in ${r.movingShown} of those (fading out); ` +
      `redraws while shown and moving ${r.jumpsShown}; biggest step in strength per frame: up ${r.maxRise.toFixed(3)}, down ${r.maxFall.toFixed(3)}; ` +
      `still frames ${r.stillFrames}, full in ${r.fullWhileStill}`);
    for (const s of r.stops) console.log(`  stop at ${s.at} s (view ${s.view}): redrawn at strength ${s.drewAtK}, full again after ${s.full} s, view steps after the stop ${s.movedAfter}`);
  }
  console.log('errors:', JSON.stringify(errs));
  console.log(fail ? 'RESULT: FAIL' : 'RESULT: pass');
  await b.close();
})();
