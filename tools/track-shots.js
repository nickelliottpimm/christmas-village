// Screenshots of the loco on the track at set positions along a whole trip: at the village, in the woods, at the stop and on the way back.
// usage (after npm run build): NODE_PATH=$(npm root -g) node tools/track-shots.js . outdir prefix kind(workshop|seaside) time(0.5|0.92) [crt] [quick]
// crt: 1280x720 stretched, then squeezed to 4:3 (the squeezed picture is the one kept). quick: fewer positions.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
(async () => {
  const [repo, out, prefix, kind, time, crt, quick] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  const p = await b.newPage({ viewport: crt === '1' ? { width: 1280, height: 720 } : { width: 960, height: 720 } });
  const errs = [];
  p.on('pageerror', e => errs.push(String(e)));
  p.on('console', m => { if (m.type() === 'error' && !/GL Driver Message/.test(m.text())) errs.push(m.text()); });
  await p.goto(`file://${path.resolve(repo)}/dist/index.html${crt === '1' ? '?crt=1' : ''}`);
  await p.waitForFunction(() => window.__village);
  await p.addStyleTag({ content: 'nav{display:none!important}' });
  await p.evaluate(t => { const v = window.__village; v.pause(true); v.drift(false); v.calm(true); v.set(t); v.train('none'); v.trip(window.__kind = undefined); }, +time);
  await p.evaluate(k => window.__village.trip(k), kind);
  const outb = [['village-out', 40, 1], ['village-out-2', 120, 1], ['woods-a', 250, 1], ['woods-b', 330, 1], ['woods-c', 470, 1]];
  const back = kind === 'seaside' ? [['return-woods-c', 470, -1], ['return-woods-b', 330, -1], ['return-woods-a', 250, -1], ['return-village', 90, -1]]
    : [['woods2-a', 850, 1], ['woods2-b', 1000, 1], ['woods2-c', 1130, 1], ['village-return', 1260, 1], ['village-return-2', 1340, 1]];
  const plan = quick ? [outb[0], outb[2], outb[3], ...back.filter((_, i) => i % 2 === 0)] : [...outb, ['STOP', null, 0], ...back];
  for (const [name, X, dir] of plan) {
    const ok = await p.evaluate(([X, dir]) => {
      const v = window.__village;
      for (let i = 0; i < 40000; i++) {
        v.soak(1 / 30, 0);
        const q = v.trackProbe(), tr = v.trainState();
        if (X === null) { if (tr.state === 'dwell' && v.tripState().active && v.tripState().camX > 400) { for (let k = 0; k < 150; k++) v.soak(1 / 30, 0); break; } }
        else if (tr.dir === dir && (dir > 0 ? q.sx >= X : q.sx <= X) && tr.state !== 'dwell' && v.tripState().active) break;
        if (i === 39999) return false;
      }
      v.soak(1 / 30, 1); return true;
    }, [X, dir]);
    if (!ok) { console.log('could not reach', name); continue; }
    const probe = await p.evaluate(() => window.__village.trackProbe());
    const f = path.join(out, `${prefix}-${name}.png`);
    await p.screenshot({ path: f });
    if (crt === '1') execFileSync('python3', ['-c', `from PIL import Image; Image.open(${JSON.stringify(f)}).resize((960,720), Image.LANCZOS).save(${JSON.stringify(f)})`]);
    console.log(name, `loco X ${probe.sx.toFixed(0)} sy ${probe.sy.toFixed(1)}, drawn track ${probe.drawn === null ? 'none' : probe.drawn.toFixed(1)} (${probe.src})`);
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
