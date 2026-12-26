// Area check: the export is of what the screen said when it was asked for, whole and to the byte, and its file is offered as that:
// from Ritaglia as from Base, with everything moved while it runs, after later edits and on another photo, on a phone on its side, and
// with another photo asked for in the Libreria meanwhile. Not the look: the pixels are the photo cases'.
//   node scripts/eval/areas/export.cjs <baseUrl> <photo>
const { chromium } = (() => { for (const m of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright not found'); })();
const [baseUrl, photo] = process.argv.slice(2);
const TOUCH = { isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, PHONE = { viewport: { width: 393, height: 659 }, ...TOUCH }, SIDE = { width: 734, height: 343 }, DESK = { viewport: { width: 1440, height: 900 } };
const LONG = 1560;   // the test photo's long side, px: a 1:1 crop of a 3:2 one is 1040, just over a tile (app.js EXPORT_TILE 1024): 2 x 2 tiles, three of them slivers, a few seconds
let bad = 0, done = 0;
const ok = (name, pass, seen = '') => { done++; if (!pass) { bad++; console.log(`  ${name}${seen === '' ? '' : `: ${seen}`}`); } };

/** In the page: `url` drawn at `long` px on its long side, as a JPEG (base64). */
const shrink = async ([b64, long]) => {
  const bmp = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob()), k = long / Math.max(bmp.width, bmp.height), c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); const a = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
  let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode(...a.subarray(i, i + 32768)); return btoa(s);
};
/** Everything an export reads, moved (the crop, the turn's tilt, the sliders, Hyper Tone, the frame, the mat, the dust, the quality). */
const moveAll = () => {
  const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
  for (const [id, v] of Object.entries({ ev: 2, temp: 1500, grain: 0, vibrance: 80, htHi: 0, htLo: 1, tilt: 9, dust: 0.9, frame: 1, borderPct: 6, borderColor: '#336699', matRatio: '0.5625', quality: 60 })) set(id, v);
  document.querySelector('[data-crop-format="6"]').click(); document.getElementById('scanNone').click();
};

(async () => {
  const t0 = Date.now(), browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] }), errs = [];
  const open = async (view, preview, setUp = () => {}) => {
    const c = await browser.newContext(view); await setUp(c); const p = await c.newPage(); p.setDefaultTimeout(90000);
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.addInitScript(() => { localStorage.setItem('fcf_hint', '1'); navigator.canShare = () => true; navigator.share = async ({ files: [f] }) => { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer())), b = await createImageBitmap(f); window.__shared = { name: f.name, size: `${b.width}x${b.height}`, sha: [...h.subarray(0, 8)].map((x) => x.toString(16)).join('') }; }; });
    await p.goto(`${baseUrl}?preview=${preview}`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent));
    return { p, vis: (s) => p.locator(s).first().isVisible(),
      quiet: async () => { for (let n = 0, t = Date.now(); n < 2;) { if (Date.now() - t > 60000) throw new Error('never quiet: ' + await p.evaluate(() => document.getElementById('status').textContent)); await p.waitForTimeout(200); n = await p.evaluate(() => localStorage.getItem('fcf_busy') === null && !document.getElementById('export').disabled && /^\d+×\d+ /.test(document.getElementById('status').textContent)) ? n + 1 : 0; } },
      running: () => p.waitForFunction(() => /tile 2\//.test(document.getElementById('status').textContent), null, { polling: 10 }),
      ended: () => p.waitForFunction(() => /^Export(ata| fallito)/.test(document.getElementById('status').textContent) || !/^Esporto/.test(document.getElementById('status').textContent)),
      set: (v) => p.evaluate((v) => { for (const [id, x] of Object.entries(v)) { const e = document.getElementById(id); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } }, v) };
  };
  let u = await open(PHONE, 400), { p } = u;
  const jpg = async (long) => Buffer.from(await p.evaluate(shrink, [require('fs').readFileSync(photo).toString('base64'), long]), 'base64'), big = { name: 'grande.jpg', mimeType: 'image/jpeg', buffer: await jpg(LONG) }, mid = { ...big, buffer: await jpg(1100) }, small = { name: 'piccola.jpg', mimeType: 'image/jpeg', buffer: await jpg(500) };
  /** Export, `during` it once the second tile starts, save: { name, size, sha }. */
  const save = async (during) => {
    await p.click('#u2export'); await p.click('#u2full'); await p.waitForFunction(() => /^Esporto/.test(document.getElementById('status').textContent), null, { polling: 10 }); if (during) { await u.running(); await during(); }
    await u.ended(); const said = await p.evaluate(() => document.getElementById('status').textContent);
    if (await p.waitForSelector('#u2share', { timeout: 2000 }).catch(() => null)) { await p.evaluate(() => { window.__shared = null; }); await p.click('#u2share'); await p.waitForFunction(() => window.__shared); }
    else await p.evaluate((sha) => { window.__shared = { size: 'no file', sha }; }, said);
    await p.evaluate(() => document.querySelector('.u2x')?.click()); await p.waitForTimeout(260); return p.evaluate(() => window.__shared);
  };
  // the crop: the same file from Ritaglia as from Base; and with everything moved meanwhile
  await p.setInputFiles('#pick', big); await u.quiet(); await p.click('#u2look'); await p.waitForTimeout(330); await p.click('.u2pktabs [data-tab=scan]'); await p.click('.u2pkscans [data-scan=scanFrontier]'); await u.quiet(); await p.click('#u2pkdone'); await p.waitForTimeout(330); await u.set({ htHi: 5, htLo: 5, dust: 0.3, frame: 3 }); await u.quiet();
  await p.click('.u2t[data-t=crop]'); await p.waitForTimeout(260); await p.click('[data-crop-format="2"]'); await u.quiet();
  const crop = await save(), [w, h] = crop.size.split('x').map(Number); ok('exported from Ritaglia: the crop', Math.abs(Math.min(w, h) - Math.max(w, h) * 42.4 / 49.4) <= 2, crop.size);   // 1:1 in Intera: 36 mm + the gaps, and + the rails (filmframe.js)
  await p.click('.u2t[data-t=ev]'); await u.quiet(); const base = await save(); ok('the same file from Ritaglia as from Base', crop.sha === base.sha, `${crop.size} ${crop.sha}, ${base.size} ${base.sha}`);
  const moved = await save(() => p.evaluate(moveAll)); ok('what moves during an export does not change it', moved.sha === base.sha, `${moved.size} ${moved.sha}, not ${base.size} ${base.sha}`);
  // the format of the Bordo: the whole picture on a sheet of 4:5, no wider than it need be (the frame off, no width: it touches the sides)
  await p.setInputFiles('#pick', big); await u.quiet(); await u.set({ frame: 0, borderPct: 0, matRatio: '0.8' }); await u.quiet();
  const post = await save(), [pw, ph] = post.size.split('x').map(Number), seen = await p.evaluate(() => { const v = document.getElementById('view'), m = document.getElementById('matLayer').getBoundingClientRect(); return { r: m.width / m.height, view: v.width / v.height }; });
  ok('Bordo at 4:5: the file', Math.abs(pw - ph * 0.8) <= 1.5, post.size); ok('Bordo at 4:5: the screen too', Math.abs(seen.r - 0.8) < 0.005, JSON.stringify(seen));
  await u.set({ matRatio: '0', borderPct: 1 });
  // a finished file goes with its photo and its edits
  await p.setInputFiles('#pick', small); await u.quiet(); await p.click('#u2export'); await p.click('#u2full'); await p.click('.u2x'); await u.ended(); await p.waitForTimeout(100);
  const pill = () => p.evaluate(() => { const e = document.getElementById('u2pill'); return e.hidden ? '' : e.querySelector('span').textContent; }), sheet = async () => { await p.click('#u2export'); await p.waitForTimeout(260); const s = await p.evaluate(() => ({ full: document.getElementById('u2full').classList.contains('u2gopri'), old: document.getElementById('u2share')?.classList.contains('u2gopri') === false, says: document.getElementById('u2share')?.textContent })); await p.click('.u2x'); await p.waitForTimeout(260); return s; };
  await p.waitForFunction(() => document.querySelector('#u2pill span').textContent === 'La foto è pronta', null, { timeout: 20000 }).catch(() => {});   // `ended` may look before a loaded machine has begun
  ok('a finished export says so', await pill() === 'La foto è pronta', await pill());
  await p.click('.u2t[data-t=grain]'); await p.waitForTimeout(260); await p.click('[data-step="1"]'); await p.waitForTimeout(700); ok('after an edit it is the one before', /prima/.test(await pill()), await pill());
  let s = await sheet(); ok('after an edit: a new export first, the old file by its name', s.full && s.old && /«piccola»/.test(s.says) && /prima/.test(s.says), JSON.stringify(s));
  await p.click('#u2undo'); await u.quiet(); s = await sheet(); ok('the edit undone: the file to save', !s.full && !s.old, JSON.stringify(s));
  await p.setInputFiles('#pick', { ...small, name: 'altra.jpg' }); await u.quiet(); s = await sheet(); ok('on another photo: a new export first, the old file by its name', s.full && s.old && /«piccola»/.test(s.says), JSON.stringify(s));
  // on its side the result is in sight
  await p.setViewportSize(SIDE); await p.waitForTimeout(300); await p.click('#u2export'); await p.click('#u2full'); await p.waitForFunction(() => document.querySelector('#u2share.u2gopri')); await p.waitForTimeout(100);
  const r = await p.evaluate(() => { const b = document.getElementById('u2share').getBoundingClientRect(); return [b.top, b.bottom, innerHeight].map(Math.round); }); ok('on its side: Salva in sight', r[0] >= 0 && r[1] <= r[2], r.join()); await p.context().close();

  // a film's profile that never comes (weak signal) holds nothing else: a preset asks for one; the undo and the export after it go on without
  u = await open({ ...PHONE, serviceWorkers: 'block' }, 256, async (c) => { await c.route(/portra_160/, () => new Promise(() => {})); await c.addInitScript(() => localStorage.setItem('fcf_presets', JSON.stringify([{ name: 'P', ver: 2, v: { vibrance: 50 }, film: 'kodak_portra_160', scanner: 'none' }]))); });
  p = u.p; const at = () => p.evaluate(() => [document.getElementById('vibrance').value, document.getElementById('stock').value].join()), wear = async () => { await p.click('#u2look'); await p.click('.u2pktabs [data-tab=presets]'); await p.waitForTimeout(330); await p.click('.u2papply'); await p.waitForTimeout(400); await p.click('#u2pkdone'); await p.waitForTimeout(330); };
  await p.setInputFiles('#pick', small); await u.quiet(); await p.click('.u2t[data-t=grain]'); await p.waitForTimeout(260); await p.click('[data-step="1"]'); await p.waitForTimeout(700); await wear(); await p.click('#u2undo'); await p.waitForTimeout(2500); ok('a profile that never comes: Annulla works', await at() === '0,kodak_gold_200', await at());
  await wear(); const got = await save(); ok('a profile that never comes: the export too', got.size !== 'no file', got.sha); await p.context().close();

  // the desktop's Libreria: another photo asked for during an export opens after it; until then the one on screen is marked and edited
  u = await open(DESK, 256); p = u.p; await p.setInputFiles('#pick', [{ ...mid, name: 'a.jpg' }, { ...small, name: 'b.jpg' }]); await p.waitForTimeout(1500); await p.click('#lbstrip [title="a.jpg"]'); await u.quiet();
  const cur = () => p.evaluate(() => document.querySelector('#lbstrip .cur')?.title), vib = () => p.evaluate(() => +document.getElementById('vibrance').value);
  const file = p.waitForEvent('download').catch(() => null); await p.click('#u2export'); await p.click('#u2full'); await u.running(); await p.click('.u2x'); await p.waitForTimeout(260); await p.click('#lbstrip [title="b.jpg"]'); await p.waitForTimeout(50); const during = await cur();
  await p.evaluate(() => { const r = document.querySelector('.u2tool[data-id=vibrance] .u2range'); r.value = 40; r.oninput(); r.onchange(); });
  ok('during an export the strip marks the photo on screen', during === 'a.jpg', during); ok('the export is of its photo', /^a_/.test((await file)?.suggestedFilename() ?? '')); await p.waitForFunction(() => document.querySelector('#lbstrip .cur')?.title === 'b.jpg', null, { timeout: 5000 }).catch(() => {}); await u.quiet();
  ok('then the one asked for opens', await cur() === 'b.jpg' && await vib() === 0, `${await cur()} ${await vib()}`); await p.click('#lbstrip [title="a.jpg"]'); await p.waitForTimeout(300); await u.quiet(); ok('an edit made meanwhile is the first photo\'s', await vib() === 40, await vib());

  // a photo over the export's size, read a strip at a time: the whole one's pixels, no seam (common.js forEachStrip), in every turn
  const off = await p.evaluate(async ([b64, shrinkTo]) => {
    const { decodeRGBA, forEachStrip } = await import('./lib/common.js'), b = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob(), { resizeWidth: 5712, resizeHeight: 4284 }), out = [];
    for (let rot = 0; rot < 4; rot++) { const a = decodeRGBA(b, shrinkTo, rot); let most = 0, rows = 0; forEachStrip(b, (d, y0, n) => { rows += n; for (let i = 0, o = y0 * a.w * 4; i < d.length; i++) most = Math.max(most, Math.abs(d[i] - a.data[o + i])); }, rot, shrinkTo); out.push(rows === a.h ? most : -1); }
    return out;
  }, [small.buffer.toString('base64'), 4080]); ok('a 24 MP photo read in strips: the whole one within 2/255', off.every((d) => d >= 0 && d <= 2), off.join());

  await browser.close();
  ok('page errors', !errs.length, errs.join(' | '));
  console.log(`export: ${bad ? `${bad} problem(s)` : 'OK'} (${done} checks, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('export: ERR ' + (e?.stack || e)); process.exit(2); });
