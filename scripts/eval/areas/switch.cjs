// Area check: switching scanner or stock on an open photo must give the very pixels a fresh page gives (nothing of the last scanner,
// stock or cached film left in), and a scanner switch must not develop the film again: it is much faster than the first render.
//   node scripts/eval/areas/switch.cjs <baseUrl> <photo>
const { chromium } = (() => { for (const m of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright not found'); })();
const [baseUrl, photo] = process.argv.slice(2);
const WALK = [['scan', 'frontier'], ['scan', 'noritsu'], ['stock', 'kodak_ektar_100'], ['scan', 'frontier'], ['stock', 'kodak_gold_200'], ['scan', 'none']];
const FAST = 0.6;   // a switch's share of the first render's time at most (a choice; measured ~0.15-0.4 on SwiftShader)
const hash = () => { const c = document.getElementById('view'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i++) h = (Math.imul(h, 31) + d[i]) | 0; return h; };
(async () => {
  const t0 = Date.now(), browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] }), errs = [];
  const open = async (scan, stock) => {
    const p = await (await browser.newContext({ viewport: { width: 900, height: 900 } })).newPage(); p.setDefaultTimeout(300000); p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(([scan, stock]) => {
      localStorage.setItem('fcf_scanner', scan); window.__t = []; window.__stock = stock;
      const watch = () => { const e = document.getElementById('status'); if (!e) return requestAnimationFrame(watch); new MutationObserver(() => { const m = /\((render|cache) (\d+)/.exec(e.textContent); if (m) window.__t.push(+m[2]); }).observe(e, { childList: true, characterData: true, subtree: true }); }; watch();
    }, [scan, stock]);
    await p.goto(`${baseUrl}?preview=600`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent));
    await p.setInputFiles('#pick', photo); await quiet(p);
    if (await p.evaluate(() => document.getElementById('stock').value) !== stock) await go(p, 'stock', stock);
    return p;
  };
  const quiet = async (p) => { for (;;) { const n = await p.evaluate(() => window.__t.length); await p.waitForTimeout(500); if (n && await p.evaluate((n) => window.__t.length === n && localStorage.getItem('fcf_busy') === null, n)) return; } };
  const go = async (p, what, v) => {
    await p.evaluate(() => { window.__t = []; });
    await p.evaluate(([what, v]) => { if (what === 'scan') document.querySelector(`[data-scanner=${v}]`).click(); else { const e = document.getElementById('stock'); e.value = v; e.dispatchEvent(new Event('change')); } }, [what, v]);
    await quiet(p); return p.evaluate(() => window.__t[0]);
  };
  const p = await open('none', 'kodak_gold_200'), first = await p.evaluate(() => window.__t[0]), fresh = {}; let bad = 0, scan = 'none', stock = 'kodak_gold_200';
  for (const [what, v] of WALK) {
    const ms = await go(p, what, v); if (what === 'scan') scan = v; else stock = v;
    const k = `${scan}/${stock}`; if (!(k in fresh)) { const q = await open(scan, stock); fresh[k] = await q.evaluate(hash); await q.context().close(); }
    // app.js warmHyper compiles a shader once, at rest on the Frontier: it must not fall on the next switch, whose time tells whether the film was developed again
    if (scan === 'frontier') await p.waitForFunction(() => /hyper tone shader ready/.test(localStorage.getItem('fcf_log')));
    if (await p.evaluate(hash) !== fresh[k]) { bad++; console.log(`  ${what} -> ${v}: not the pixels of a fresh page (${k})`); }
    if (what === 'scan' && ms > FAST * first) { bad++; console.log(`  scan -> ${v}: ${ms} ms, the first render ${first}: the film was developed again`); }
  }
  await browser.close();
  if (errs.length) { bad++; console.log('  page errors: ' + errs.join(' | ')); }
  console.log(`switch: ${bad ? `${bad} problem(s)` : 'OK'} (${WALK.length} switches, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('switch: ERR ' + (e?.stack || e)); process.exit(2); });
