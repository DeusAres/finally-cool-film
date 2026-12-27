// The app on a wedge at the charts' pitch: node ours.cjs URL WEDGE OUT_DIR films(csv) scanners(csv) [um] [overrides.json]
// um: the wedge's pixel on the film (util.js FRAME_UM is replaced on the way to the page); overrides: {"lib/look.js": [["from", "to"], ...]}
const { chromium } = require('playwright'); const fs = require('fs');
const [url, photo, out, films, scans, um = '12', over] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader'] });
  const p = await b.newPage({ viewport: { width: 700, height: 700 } }); p.setDefaultTimeout(120000); p.on('pageerror', (e) => console.error('PAGEERR', e.message));
  const sub = over ? JSON.parse(fs.readFileSync(over)) : {}; const W = 960;
  (sub['lib/util.js'] ||= []).push(['export const FRAME_UM = 36000;', `export const FRAME_UM = ${+um * W};`]);
  for (const [f, l] of Object.entries(sub)) await p.route((u) => u.pathname.endsWith('/' + f), async (r) => { let t = await (await r.fetch()).text(); for (const [a, c] of l) { if (!t.includes(a)) throw new Error(`${f}: not found: ${a}`); t = t.replace(a, c); } r.fulfill({ body: t, contentType: 'text/javascript' }); });
  await p.addInitScript(() => { window.__r = 0; const h = () => { const e = document.getElementById('status'); if (!e) return requestAnimationFrame(h); new MutationObserver(() => { if (e.textContent.includes('(render ')) window.__r++; }).observe(e, { childList: true, characterData: true, subtree: true }); }; h(); });
  await p.goto(url + '?preview=' + W); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent));
  await p.setInputFiles('#pick', photo); await p.waitForFunction(() => !document.getElementById('export').disabled && window.__r > 0);
  const settle = async (n) => { await p.waitForFunction((n) => window.__r > n && localStorage.getItem('fcf_busy') === null, n, { polling: 30 }); for (;;) { const a = await p.evaluate(() => window.__r); await p.waitForTimeout(250); if (a === await p.evaluate(() => window.__r)) return; } };
  await settle(0);
  const set = async (fn, a) => { const n = await p.evaluate(() => window.__r); if (await p.evaluate(fn, a)) await settle(n); };
  for (const s of scans.split(',')) {
    await set((s) => { const e = document.querySelector(`[data-scanner=${s}]`); if (e.getAttribute('aria-checked') === 'true') return false; e.click(); return true; }, s);
    for (const f of films.split(',')) {
      await set((f) => { const e = document.getElementById('stock'); if (e.value === f) return false; e.value = f; e.dispatchEvent(new Event('change')); return true; }, f);
      // in sRGB, as the export and the real scans: the view's canvas is Display P3, and its own PNG read without the profile is duller (a* / b* a sixth less)
      const u = await p.evaluate(() => { const v = document.getElementById('view'), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; c.getContext('2d', { colorSpace: 'srgb' }).drawImage(v, 0, 0); return c.toDataURL('image/png'); }); fs.writeFileSync(`${out}/${s}_${f}.png`, Buffer.from(u.split(',')[1], 'base64'));
    }
  }
  await b.close();
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
