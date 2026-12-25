// Area check: the GPU memory. WebKit keeps a destroyed buffer or texture for as long as a bind group that used it waits for the
// garbage collector (bug 326687, engine wgpu_backend.rs alloc_preview), and a phone's tab dies of it. So once the app has made its
// buffers (one open, turn, slider and export: the warm-up), the same steps again must destroy nothing big that a bind group
// used, and what is held must be the known set: one buffer or texture per role (HELD), nothing of a stage's own.
//   node scripts/eval/areas/memory.cjs <baseUrl> <photo>
const { chromium } = (() => { for (const m of ['playwright', '/opt/node-tools/node_modules/playwright']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright not found'); })();
const [baseUrl, photo] = process.argv.slice(2);
// Bytes from which a resource counts: over the per-frame uniforms and kernels (at most a few KB), under every image of the check's
// 600 px preview (its smallest, the reduced preview's film, 540 KB).
const BIG = 2e5;
// Big resources held at rest, at most, by label: the chain's three buffers and its readback, the film cache (developed and exposed,
// full and reduced), the preview, the export tile's window; the rest are tables.
const HELD = { img_a: 1, img_b: 1, img_c: 1, readback: 1, film_cache: 4, frame: 1, full_window: 1, scan_lut: 1, tc_lut: 1, input_gain_lut: 1 };
const WALK = ['open', 'bands', 'turn', 'slider', 'export', 'turn', 'open', 'export'];
(async () => {
  const t0 = Date.now(), browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] }), errs = [];
  const p = await browser.newPage({ viewport: { width: 400, height: 800 }, acceptDownloads: true }); p.setDefaultTimeout(300000); p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript((BIG) => {
    localStorage.setItem('fcf_scanner', 'frontier');
    const G = window.__gpu = { live: new Set(), lost: [] }, info = new WeakMap(), D = GPUDevice.prototype;
    const track = (o, label, bytes) => {
      const r = { label, bytes, bound: false }, destroy = o.destroy.bind(o);
      info.set(o, r); if (bytes >= BIG) G.live.add(r);
      o.destroy = () => { if (G.live.delete(r) && r.bound) G.lost.push(`${r.label} ${(r.bytes / 1e6).toFixed(1)} MB`); destroy(); };
      return o;
    };
    const { createBuffer, createTexture, createBindGroup } = D, { createView } = GPUTexture.prototype;
    D.createBuffer = function (d) { return track(createBuffer.call(this, d), d.label, d.size); };
    D.createTexture = function (d) { const t = createTexture.call(this, d); return track(t, d.label, t.width * t.height * (d.format === 'rgba16float' ? 8 : 4)); };
    GPUTexture.prototype.createView = function (d) { const v = createView.call(this, d); info.set(v, info.get(this)); return v; };
    D.createBindGroup = function (d) { for (const { resource: r } of d.entries) { const i = info.get(r?.buffer ?? r); if (i) i.bound = true; } return createBindGroup.call(this, d); };
  }, BIG);
  await p.goto(`${baseUrl}?preview=600`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent));
  const idle = async () => { for (let n = 0; n < 3;) { await p.waitForTimeout(150); n = await p.evaluate(() => localStorage.getItem('fcf_busy') === null && !document.getElementById('export').disabled) ? n + 1 : 0; } };
  const step = {
    open: () => p.setInputFiles('#pick', photo),
    turn: () => p.evaluate(() => document.getElementById('rotL').click()),
    // a film slider and Hyper Sharpness (the unsharp mask), dragged: the reduced preview, then the full one at rest
    slider: () => p.evaluate(async () => {
      for (const [id, v] of [['ev', 0.5], ['hypersharp', 0.6]]) { const e = document.getElementById(id); e.value = v; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); await new Promise((r) => setTimeout(r, 400)); }
    }),
    // the picker: the films' previews (lib/peek.js), two of them chosen
    bands: async () => { await p.click('#u2look'); await p.waitForTimeout(5000); for (const f of ['kodak_portra_400', 'fujifilm_c200']) { await p.evaluate((f) => document.querySelector(`#u2pk [data-film=${f}]`).click(), f); await p.waitForTimeout(1500); } await p.click('#u2pkdone'); },
    export: async () => { const [dl] = await Promise.all([p.waitForEvent('download'), p.evaluate(() => document.getElementById('export').click())]); await dl.delete(); },
  };
  const run = async (s) => { await step[s](); await p.waitForTimeout(300); await idle(); return p.evaluate(() => __gpu.lost.splice(0)); };
  for (const s of ['open', 'slider', 'turn', 'export']) await run(s);
  let bad = 0;
  for (const s of WALK) {
    const lost = await run(s);
    if (lost.length) { bad++; console.log(`  ${s}: destroyed ${lost.join(', ')}`); }
  }
  const held = await p.evaluate(() => [...__gpu.live].map(({ label, bytes }) => [label, bytes])), count = {};
  for (const [l] of held) count[l] = (count[l] || 0) + 1;
  for (const [l, n] of Object.entries(count)) if (n > (HELD[l] || 0)) { bad++; console.log(`  ${n} x ${l} held at rest (expected ${HELD[l] || 0})`); }
  await browser.close();
  if (errs.length) { bad++; console.log('  page errors: ' + errs.join(' | ')); }
  console.log(`memory: ${bad ? `${bad} problem(s)` : 'OK'} (${WALK.length} steps, ${(held.reduce((s, [, b]) => s + b, 0) / 1e6).toFixed(0)} MB held, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('memory: ERR ' + (e?.stack || e)); process.exit(2); });
