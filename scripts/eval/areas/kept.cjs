// Area check: nothing asked for is lost, however slow the network or the first render: a stock tapped just before another photo, a preset
// whose profile is on its way, a slider moved while a photo is still developing, a file that does not open, a file not saved yet when the next
// export fails, a batch asked for during an export, a photo or a whole roll and its edits when the phone closes the page. Not the look: the pixels are the photo cases'.
//   node scripts/eval/areas/kept.cjs <baseUrl> <photo>
const { chromium } = (() => { for (const m of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright not found'); })();
const [baseUrl, photo] = process.argv.slice(2), fs = require('fs');
const PHONE = { viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }, DESK = { viewport: { width: 1440, height: 900 } };
const INDIGO = require('path').join(__dirname, '../../../samples/indigo/IDG_20261008_160856_907');
const HYPER_MS = 1200;   // what the app still had to do at rest for a photo taken away (app.js warmKnots) would have come by then
const SLOW_MS = 700;   // a profile's fetch on a slow network: longer than the taps below, shorter than the app's patience (app.js PROFILE_GRACE)
let bad = 0, done = 0;
const ok = (name, pass, seen = '') => { done++; if (!pass) { bad++; console.log(`  ${name}: ${seen}`); } };
const val = (id) => document.getElementById(id).value;

(async () => {
  const t0 = Date.now(), browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] }), errs = [];
  const buffer = fs.readFileSync(photo), file = (name) => ({ name, mimeType: 'image/jpeg', buffer });
  const open = async (view, setUp = () => {}) => {
    const c = await browser.newContext({ ...view, serviceWorkers: 'block' }); await setUp(c);
    await c.route(/portra_160/, async (r) => { await new Promise((d) => setTimeout(d, SLOW_MS)); await r.continue().catch(() => {}); });
    const p = await c.newPage(); p.setDefaultTimeout(40000); p.on('pageerror', (e) => { if (!/^test:/.test(e.message)) errs.push(e.message); });
    await p.addInitScript(() => { localStorage.setItem('fcf_hint', '1'); navigator.canShare = () => true; navigator.share = () => new Promise(() => {}); });
    await p.goto(`${baseUrl}?preview=256`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent));
    const quiet = async () => { for (let n = 0; n < 3;) { await p.waitForTimeout(150); n = await p.evaluate(() => localStorage.getItem('fcf_busy') === null && !document.getElementById('export').disabled && /^(\d+×\d+ |Export|Pellicola)/.test(document.getElementById('status').textContent)) ? n + 1 : 0; } };
    return { p, quiet, stock: (id) => p.evaluate((id) => { const e = document.getElementById('stock'); e.value = id; e.dispatchEvent(new Event('change', { bubbles: true })); }, id) };
  };
  const desk = async () => {   // two photos on the desktop's sheet, the first one open
    const u = await open(DESK, (c) => c.addInitScript(() => localStorage.setItem('fcf_presets', JSON.stringify([{ name: 'P', ver: 2, v: { vibrance: 50 }, film: 'kodak_portra_160', scanner: 'none' }]))));
    await u.p.setInputFiles('#pick', [file('a.jpg'), file('b.jpg')]); await u.p.waitForTimeout(800); await u.p.click('#lbstrip [title="a.jpg"]'); await u.quiet();
    u.go = async (n) => { await u.p.click(`#lbstrip [title="${n}"]`); await u.p.waitForTimeout(300); await u.p.waitForFunction((n) => document.querySelector('#lbstrip .cur')?.title === n, n); await u.p.waitForTimeout(SLOW_MS + 400); await u.quiet(); };
    return u;
  };
  const stockTap = async () => {
    const u = await desk(), { p } = u;
    await u.stock('kodak_portra_160'); await u.go('b.jpg'); await u.go('a.jpg'); const a = await p.evaluate(val, 'stock');
    ok('a stock tapped just before another photo stays the first one\'s', a === 'kodak_portra_160', a);
    await p.context().close();
  };
  const back = async () => {
    const u = await open(PHONE), { p } = u; await p.setInputFiles('#pick', file('a.jpg')); await u.quiet();
    await u.stock('kodak_portra_160'); await p.waitForTimeout(50); await u.stock('kodak_gold_200'); await p.waitForTimeout(SLOW_MS + 600); await u.quiet();
    const s = await p.evaluate(() => [document.getElementById('stock').value, localStorage.getItem('fcf_film') ?? 'kodak_gold_200'].join()); ok('back to the stock on screen: it stays', s === 'kodak_gold_200,kodak_gold_200', s); await p.context().close();
  };
  const preset = async () => {
    const u = await desk(), { p } = u; await p.click('.u2nav [data-g=presets]'); await p.waitForTimeout(330); await p.click('.u2papply'); await u.go('b.jpg'); await u.go('a.jpg');
    const s = [await p.evaluate(val, 'vibrance'), await p.evaluate(val, 'stock')].join(); ok('a preset put on just before another photo is whole on the first', s === '50,kodak_portra_160', s); await p.context().close();
  };
  const batch = async () => {
    const u = await desk(), { p } = u; await p.click('#u2export'); await p.click('#u2full'); await p.waitForFunction(() => /^Esporto/.test(document.getElementById('status').textContent), null, { polling: 5 });
    await p.evaluate(() => { document.querySelector('#lbseg [data-v=lib]').click(); document.getElementById('lbexp').click(); }); await p.waitForTimeout(100);
    const s = await p.evaluate(() => document.getElementById('lbtoast')?.textContent ?? ''); ok('a batch asked for during an export says why not', /in corso/.test(s), s); await p.context().close();
  };
  const reload = async () => {   // the Libreria after a reload, the file added again: what no render follows (the dust, Mescola, the mat) is there too
    const u = await open(DESK), { p } = u; await p.setInputFiles('#pick', photo); await u.quiet(); const seen = () => p.evaluate(() => { const c = document.getElementById('dustLayer'); let h = 0; if (c.width) for (const x of c.getContext('2d').getImageData(0, 0, c.width, c.height).data) h = (h * 31 + x) | 0; return [document.getElementById('dust').value, document.getElementById('borderPct').value, h].join(); });
    await p.evaluate(() => { for (const [id, v] of [['borderPct', 6], ['dust', 0.6]]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } });
    await p.click('.u2nav [data-g=effects]'); await p.waitForTimeout(330); await p.click('.u2tool[data-id=dust] .u2auto'); await p.waitForTimeout(1200); const was = await seen();
    await p.reload(); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent)); await p.waitForTimeout(300); await p.setInputFiles('#pick', photo); await p.waitForTimeout(600);
    if (await p.evaluate(() => document.body.classList.contains('lblib'))) await p.locator('#lbview .lbc').first().dblclick();
    await p.waitForFunction(() => /^\d+×\d+ /.test(document.getElementById('status').textContent) && !document.getElementById('export').disabled); await p.waitForTimeout(800); const is = await seen();
    ok('the dust and the mat are there after a reload', is === was && /^0.6,6,/.test(is), `${is}, not ${was}`); await p.context().close();
  };
  const scanAuto = async () => {   // the scanner's Auto stays on for the next photo, says what it did, and off gives the keys back
    const u = await open(PHONE), { p } = u, keys = () => p.evaluate(() => ['labD', 'labGrad', 'labHi', 'labLo', 'htHi', 'htLo'].map((i) => document.getElementById(i).value).join()), said = () => p.evaluate(() => document.querySelector('.u2tool[data-id=scan] .u2say').textContent);
    const settle = async () => { await p.waitForTimeout(300); await u.quiet(); await p.waitForTimeout(200); };
    await p.setInputFiles('#pick', photo); await settle(); await p.click('#u2look'); await p.waitForTimeout(400); await p.click('.u2pktabs [data-tab=scan]'); await p.click('.u2pkscans [data-scan=scanFrontier]'); await settle();
    await p.click('.u2sauto'); await settle(); const a = await said(); ok('the scanner\'s Auto says what it did', /^(Su questa foto ho |Questa foto era già a posto)/.test(a), a);
    await p.setInputFiles('#pick', file('b.jpg')); await settle(); const b = await said(); ok('and does it on the next photo', /^(Su questa foto ho |Questa foto era già a posto)/.test(b), b);
    await p.evaluate(() => { const e = document.getElementById('matRatio'); e.value = '0.5625'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(500);
    const r = await p.evaluate(() => [document.getElementById('matLayer').getBoundingClientRect().bottom, document.querySelector('#u2').getBoundingClientRect().top].map(Math.round)); ok('a 9:16 sheet is seen whole above the panel', r[0] <= r[1] + 1, r.join());
    // a key moved by hand (8.12): Auto looks again at a tap; and it does not stay on the next photo, opened on a stock no lab reads, nor stop Auto when a lab reads it
    const byHand = async () => { await p.evaluate(() => { const e = document.getElementById('labD'); e.value = '2'; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }); await settle(); }, k = await keys(); await byHand();
    const tapAuto = async () => { await p.click('#u2look'); await p.waitForTimeout(400); await p.click('.u2pktabs [data-tab=scan]'); await p.click('.u2pkauto .u2sauto'); await settle(); await p.click('#u2pkdone'); await p.waitForTimeout(400); };
    await tapAuto(); ok('a tap after a key moved by hand: Auto\'s keys again', await keys() === k, `${await keys()}, not ${k}`);
    await byHand(); await u.stock('kodak_vision3_250d'); await settle(); await p.setInputFiles('#pick', file('c.jpg')); await settle(); ok('a photo opened on a movie stock has not the keys of the one before', await keys() === '0,0,0,0,0,0', await keys());
    await u.stock('kodak_gold_200'); await settle(); ok('and has its own from Auto on a photo film', await keys() === k, `${await keys()}, not ${k}`);
    await p.click('#u2look'); await p.waitForTimeout(400); await p.click('.u2pktabs [data-tab=scan]'); await p.click('.u2pkauto .u2sauto'); await settle(); ok('off, its keys go back to 0', await keys() === '0,0,0,0,0,0', await keys()); await p.context().close();
  };
  const cine = async () => {   // a movie stock is printed (Cinema) or read alone, a choice of its own; the lab scanner chosen is there again with a photo film: by hand, by Annulla / Ripeti, from a preset, after a reload
    const u = await open(PHONE, (c) => c.addInitScript(() => { if (!localStorage.fcf_presets) localStorage.setItem('fcf_presets', JSON.stringify([{ name: 'C', ver: 2, v: {}, film: 'kodak_vision3_250d', scanner: 'noritsu' }])); })), { p } = u;
    const now = () => p.evaluate(() => `${document.getElementById('stock').value.replace('kodak_', '')} ${document.querySelector('[data-scanner][aria-checked=true]').dataset.scanner}`);
    const settle = async () => { await p.waitForTimeout(300); await u.quiet(); }, is = async (name, want) => {   // waited for: a stock's profile on its way leaves the page looking at rest (quiet), and the pages beside this one slow it down
      for (const t = Date.now(); Date.now() - t < 10000 && await now() !== want;) await p.waitForTimeout(100);
      await settle(); const s = await now(); ok(name, s === want, s);
    };
    await p.setInputFiles('#pick', file('a.jpg')); await settle(); await p.click('#u2look'); await p.waitForTimeout(400); await p.click('.u2pktabs [data-tab=scan]'); await p.waitForTimeout(500); await p.click('.u2pkscans [data-scan=scanFrontier]'); await is('a scanner chosen', 'gold_200 frontier');
    await u.stock('kodak_vision3_50d'); await is('a movie stock: its print', 'vision3_50d print');
    const bands = await p.evaluate(() => [...document.querySelectorAll('.u2pkscans .u2band')].map((b) => b.dataset.scan).join()); ok('no lab scanner among its own', bands === 'scanNone,scanPrint', bands);
    await p.click('.u2pkscans [data-scan=scanNone]'); await is('read alone', 'vision3_50d none');
    await p.click('#u2pkdone'); await p.waitForTimeout(400); await p.click('#u2undo'); await is('Annulla: its print', 'vision3_50d print'); await p.click('#u2undo'); await is('Annulla: the photo film and its scanner', 'gold_200 frontier'); await p.click('#u2redo'); await is('Ripeti: the movie stock', 'vision3_50d print');
    await p.click('#u2undo'); await is('Annulla: the photo film again', 'gold_200 frontier'); await u.stock('kodak_ektachrome_100'); await is('a slide: projected', 'ektachrome_100 slide');
    const one = await p.evaluate(() => [...document.querySelectorAll('[data-scanner]:not([hidden])')].map((b) => b.dataset.scanner).join()); ok('nothing else to choose for a slide', one === 'slide', one);
    await u.stock('kodak_ektar_100'); await is('a photo film again: the scanner is back', 'ektar_100 frontier');
    await p.click('#u2look'); await p.waitForTimeout(400); await p.click('.u2pktabs [data-tab=presets]'); await p.waitForTimeout(500); await p.click('.u2papply'); await is('a preset with a movie stock, from before the print', 'vision3_250d none'); await p.click('#u2pkdone'); await p.waitForTimeout(400);
    await p.reload(); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent)); await p.setInputFiles('#pick', file('b.jpg')); await is('after a reload', 'vision3_250d none');
    await u.stock('kodak_gold_200'); await is('and its scanner too', 'gold_200 frontier'); await p.context().close();
  };
  /** `photo` cut to 4:3 with a phone's EXIF (its Make and two focal lengths: lib/exif.js isPhone). */
  const phoneFile = async (p) => {
    const cut = Buffer.from(await p.evaluate(async (b64) => {
      const b = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob()), h = 480, w = 640, c = Object.assign(document.createElement('canvas'), { width: w, height: h });
      c.getContext('2d').drawImage(b, 0, 0, b.height * w / h, b.height, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.9).split(',')[1];
    }, buffer.toString('base64')), 'base64');
    const t = Buffer.alloc(82), tag = (at, id, type, n, v) => { t.writeUInt16LE(id, at); t.writeUInt16LE(type, at + 2); t.writeUInt32LE(n, at + 4); t.writeUInt32LE(v, at + 8); };
    t.write('II*\0', 0, 'latin1'); t.writeUInt32LE(8, 4); t.writeUInt16LE(2, 8); tag(10, 0x010F, 2, 6, 68); tag(22, 0x8769, 4, 1, 38);
    t.writeUInt16LE(2, 38); tag(40, 0x920A, 5, 1, 74); tag(52, 0xA405, 3, 1, 24); t.write('Apple\0', 68, 'latin1'); t.writeUInt32LE(676, 74); t.writeUInt32LE(100, 78);   // 6.76 mm, as 24
    const head = Buffer.from([0xFF, 0xE1, 0, t.length + 8, 0x45, 0x78, 0x69, 0x66, 0, 0]);
    return { name: 'tel.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([cut.subarray(0, 2), head, t, cut.subarray(2)]) };
  };
  const phoneLens = async () => {   // a phone's photo starts in 3:2 with a lens (lib/phonelens.js), wherever it is opened from; the others whole and without; a change of the first's goes to the roll's others
    const has = (p) => p.evaluate(() => { const v = document.getElementById('view'), r = v.width / v.height; return `${document.getElementById('ca').value},${document.getElementById('vignette').value},${Math.abs(r - 1.5) < 0.02 ? '3:2' : r.toFixed(2)},${document.getElementById('cropOut').textContent}`; });
    const LENS = '0.6,0.45,3:2,3:2';
    const d = await open(DESK), tel = await phoneFile(d.p); await d.p.setInputFiles('#pick', [file('a.jpg'), tel]); await d.p.waitForTimeout(800);
    await d.p.click('#lbstrip [title="tel.jpg"]'); await d.quiet(); let s = await has(d.p); ok('Libreria: a phone photo in 3:2 with its lens', s === LENS, s);
    await d.p.click('#lbstrip [title="a.jpg"]'); await d.p.waitForTimeout(500); await d.quiet(); s = await has(d.p); ok('Libreria: the next one without', /^0,0,.*,Libero$/.test(s), s); await d.p.context().close();
    const u = await open(PHONE), { p } = u; await p.evaluate(() => { document.getElementById('pick').multiple = true; }); await p.setInputFiles('#pick', [file('a.jpg'), tel, { ...tel, name: 'tel2.jpg' }]); await u.quiet();
    await p.waitForFunction(() => { const i = document.querySelector('.u2fr:nth-child(2) img'); return i?.naturalWidth && Math.abs(i.naturalWidth / i.naturalHeight - 1.5) < 0.02; }).then(() => ok('rullino: its thumbnail too', true), () => ok('rullino: its thumbnail too', false, 'not 3:2'));
    await p.click('.u2fr:nth-child(2)'); await p.waitForTimeout(500); await u.quiet(); s = await has(p); ok('rullino: a phone photo after another', s === LENS, s);
    await p.evaluate(() => { document.getElementById('vignette').value = 0; document.getElementById('resetAll').click(); }); await p.waitForTimeout(300); await u.quiet(); s = await has(p); ok('Azzera gives it back', s === LENS, s); await p.context().close();
  };
  const slider = async () => {
    const u = await open(PHONE), { p } = u; await p.setInputFiles('#pick', file('a.jpg'));
    // the strip's own slider (it is what takes the undo step), as soon as the photo shows: Auto and its first render are still to come
    const early = await p.evaluate(() => new Promise((done) => { const t = setInterval(() => {
      if (document.getElementById('tools').hidden) return;
      const r = document.querySelector('.u2tool[data-id=vibrance] .u2range'); if (!r) { document.querySelector('.u2t[data-t=vibrance]')?.click(); return; }
      clearInterval(t); r.value = 40; r.oninput(); r.onchange(); done(document.getElementById('export').disabled); }, 2); }));
    await u.quiet(); await p.waitForTimeout(300); const v = await p.evaluate(val, 'vibrance'), off = await p.evaluate(() => document.getElementById('u2undo').disabled);
    ok('a slider moved while the photo develops can be undone', early && v === '40' && !off, `${early ? 'early' : 'late'}, ${v}, Annulla ${off ? 'off' : 'on'}`); if (!off) { await p.click('#u2undo'); await u.quiet(); ok('and undone it is back', await p.evaluate(val, 'vibrance') === '0', await p.evaluate(val, 'vibrance')); } 
    // a file that does not open leaves the photo on screen as it was, its undo too
    await p.click('.u2t[data-t=grain]'); await p.waitForTimeout(260); await p.click('[data-step="1"]'); await p.waitForTimeout(800); await p.setInputFiles('#pick', { name: 'rotta.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('non una foto') }); await p.waitForTimeout(800);
    const still = await p.evaluate(() => !document.getElementById('u2undo').disabled && !document.getElementById('export').disabled); ok('a file that does not open leaves the undo of the photo on screen', still, 'Annulla or Esporta off');
    for (const type of ['', 'image/x-sony-arw']) {   // a raw of a maker the app does not read: said in words, whatever type the browser gives it
      await p.setInputFiles('#pick', { name: 'DSC1.ARW', mimeType: type, buffer: Buffer.from([73, 73, 42, 0, 8, 0, 0, 0, 0, 0]) }); await p.waitForTimeout(600);
      const says = await p.evaluate(() => document.getElementById('u2pill').textContent); ok(`a Sony raw (${type || 'no type'}): which one, what to do`, /Sony \(ARW\).*DNG/.test(says), says);
    }
    await p.context().close();
  };
  const tiff = async () => {   // Indigo's DNG under a TIFF's name or type (8.13): developed as the raw it is; a developed TIFF is not taken for one
    const u = await open(PHONE), { p } = u, dng = fs.readFileSync(INDIGO), log = () => p.evaluate(() => (localStorage.getItem('fcf_log') || '').split('\n').filter((l) => / raw \d+x\d+/.test(l)).length);
    for (const [name, mimeType] of [['IDG_1.tiff', 'image/tiff'], ['IDG_2', 'image/tiff'], ['IDG_3.TIF', '']]) {
      const n = await log(); await p.setInputFiles('#pick', { name, mimeType, buffer: dng }); await p.waitForTimeout(400); await u.quiet(); ok(`Indigo's DNG as ${name} (${mimeType || 'no type'}): a raw`, await log() === n + 1, await p.evaluate(() => document.getElementById('status').textContent));
    }
    const n = await log(), one = Buffer.from('49492a000800000001000001030001000000010000000000000000', 'hex'); await p.setInputFiles('#pick', { name: 'sviluppata.tiff', mimeType: 'image/tiff', buffer: one }); await p.waitForTimeout(800);
    ok('a developed TIFF is not read as a raw', await log() === n && !/raw/i.test(await p.evaluate(() => document.getElementById('u2pill').textContent)), await p.evaluate(() => document.getElementById('u2pill').textContent)); await p.context().close();
  };
  const metered = async () => {   // Auto's exposure follows the film (8.16), in a sunset's light: what a hand gave over it stays, and Annulla brings both back
    const shot = { name: 'IDG_s.dng', mimeType: '', buffer: fs.readFileSync(INDIGO.replace(/[^/]*$/, 'IDG_20261022_182651_466')) }, ev = (p) => p.evaluate(() => +document.getElementById('ev').value), says = (p) => p.evaluate(() => document.querySelector('output[for=ev]').textContent);
    const at = async (film) => { const u = await open(PHONE); await u.stock(film); await u.p.setInputFiles('#pick', shot); await u.p.waitForTimeout(400); await u.quiet(); return u; };
    const u = await at('ilford_delta_3200'), { p } = u, fast = await ev(p), v = await at('kodak_ektar_100'), slow = await ev(v.p); await v.p.context().close();
    await p.click('.u2tool[data-id=ev] [data-step="1"]'); await p.waitForTimeout(900); await u.quiet(); await u.stock('kodak_ektar_100'); await p.waitForTimeout(400); await u.quiet(); let s = [await ev(p), await says(p)];
    ok("another film's Auto, and the hand's 0.1 over it", fast > slow && Math.abs(s[0] - slow - 0.1) < 0.01 && s[1] === '+0,1', `${fast} -> ${s}, not ${slow} + 0.1`);
    await u.stock('ilford_delta_3200'); await p.waitForTimeout(400); await u.quiet(); s = [await ev(p), await says(p)]; ok('and back', Math.abs(s[0] - fast - 0.1) < 0.01 && s[1] === '+0,1', s.join()); await p.context().close();
  };
  const roll = async () => {   // photos picked together: each file is the one it gives alone, a broken one is named, the first photo comes back as it was, and a page closed before Salva still has them
    const c = await browser.newContext({ ...PHONE, serviceWorkers: 'block' }), dir = fs.mkdtempSync(require('path').join(require('os').tmpdir(), 'roll-')), at = (n, data) => { const f = `${dir}/${n}`; fs.writeFileSync(f, data); return f; };   // on the disk: one date, one grain
    const start = async () => { const p = await c.newPage(); p.setDefaultTimeout(40000); p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => { localStorage.setItem('fcf_hint', '1'); navigator.canShare = () => true;
      navigator.share = async ({ files }) => { const o = []; for (const f of files) o.push([f.name, ...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer())).slice(0, 6)].join(' ')); window.__shared = o; await new Promise(() => {}); }; });   // never settles: the app cannot know it was saved
    await p.goto(`${baseUrl}?preview=256`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent)); return p; };
    const still = async (p) => { for (let n = 0; n < 4;) { await p.waitForTimeout(150); n = await p.evaluate(() => localStorage.getItem('fcf_busy') === null && !document.getElementById('export').disabled && /^\d+×\d+ /.test(document.getElementById('status').textContent)) ? n + 1 : 0; } };
    const share = async (p, b) => { await p.evaluate(() => { window.__shared = null; }); await p.click(b); await p.waitForFunction(() => window.__shared); return p.evaluate(() => window.__shared); };
    const state = (p) => p.evaluate(() => [...['stock', 'ev', 'grain'].map((i) => document.getElementById(i).value), document.getElementById('u2undo').disabled].join());
    const small = Buffer.from(await browser.newContext().then(async (x) => { const q = await x.newPage(), s = await q.evaluate(async (d) => { const b = await createImageBitmap(await (await fetch(d)).blob(), { resizeWidth: 420 }), k = new OffscreenCanvas(b.width, b.height); k.getContext('2d').drawImage(b, 0, 0); const u = new Uint8Array(await (await k.convertToBlob({ type: 'image/jpeg' })).arrayBuffer()); let t = ''; for (const v of u) t += String.fromCharCode(v); return btoa(t); }, `data:image/jpeg;base64,${buffer.toString('base64')}`); await x.close(); return s; }), 'base64');
    const files = [at('a.jpg', small), at('rotta.jpg', 'non una foto'), at('b.jpg', small)];
    let p = await start(); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#helloMany')]); await fc.setFiles(files); await still(p);
    await p.click('#u2roll .u2rec button'); await p.waitForTimeout(400); await p.click('#u2pk [data-film=kodak_ektar_100]'); await p.waitForTimeout(400); await still(p); await p.click('#u2pkdone'); await p.waitForTimeout(400); await still(p); const was = await state(p);   // from the sheet: every photo's
    await p.click('#u2export'); await p.click('#u2rollgo'); await p.waitForSelector('#u2share.u2gopri'); const said = await p.evaluate(() => document.getElementById('u2st').textContent), got = await share(p, '#u2share'), is = await state(p);
    ok('a roll: the two good ones, the broken one named', got.length === 2 && /rotta\.jpg/.test(said), `${got.length}, ${said}`); ok('the first photo is back as it was', was === is, `${is}, not ${was}`); await still(p); await p.close();   // at rest: closed in the middle of a render, the next start says so (the log panel, app.js crashed)
   
    p = await start(); await p.waitForSelector('#u2done'); const again = await share(p, '#u2done'); ok('a page closed before Salva still has them', again.join() === got.join(), again.join());
    await p.setInputFiles('#pick', files[2]); await still(p); await p.click('#u2export'); await p.click('#u2full'); await p.waitForSelector('#u2share.u2gopri'); const alone = await share(p, '#u2share'); ok('a photo of a roll is the one it gives alone', alone[0] === got[1], `${alone[0]}, not ${got[1]}`);
    await c.close(); fs.rmSync(dir, { recursive: true });
  };
  const resume = async () => {   // iOS closes the page: the photo, its edits and its undo are offered at the next start, to the byte
    const c = await browser.newContext({ ...PHONE, serviceWorkers: 'block' });
    const start = async () => { const p = await c.newPage(); p.setDefaultTimeout(40000); p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('fcf_hint', '1')); await p.goto(`${baseUrl}?preview=256`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent)); return p; };
    const still = async (p) => { for (let n = 0; n < 4;) { await p.waitForTimeout(150); n = await p.evaluate(() => localStorage.getItem('fcf_busy') === null && !document.getElementById('export').disabled && /^\d+×\d+ /.test(document.getElementById('status').textContent)) ? n + 1 : 0; } };
    const now = (p) => p.evaluate(() => { const dust = () => { const c = document.getElementById('dustLayer'); if (!c.width) return 'clean'; let h = 0; for (const x of c.getContext('2d').getImageData(0, 0, c.width, c.height).data) h = (h * 31 + x) | 0; return h; }; const v = document.getElementById('view'), d = v.getContext('2d').getImageData(0, 0, v.width, v.height).data; let h = 0; for (const x of d) h = (h * 31 + x) | 0; return [document.getElementById('stock').value, document.getElementById('grain').value, document.getElementById('u2undo').disabled, v.width, h, dust()].join(); });
    let p = await start(); ok('nothing to resume at first', await p.evaluate(() => document.getElementById('helloResume').hidden), 'offered'); await p.setInputFiles('#pick', file('a.jpg')); await still(p);
    await p.evaluate(() => { const e = document.getElementById('stock'); e.value = 'kodak_ektar_100'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(400); await still(p);
    await p.click('.u2t[data-t=grain]'); await p.waitForTimeout(260); await p.click('[data-step="1"]'); await still(p); await p.waitForTimeout(700); await p.click('.u2t[data-t=dust]'); await p.waitForTimeout(260); await p.click('.u2tool:not(.u2out) .u2auto'); await p.waitForTimeout(100); await p.waitForTimeout(2200); const was = await now(p); await p.close();
    p = await start(); await p.click('#u2resume'); await p.waitForTimeout(300); await still(p); const is = await now(p); ok('the last photo resumes as it was', is === was && !/,true,/.test(is), `${is}, not ${was}`);
    for (let i = 0; i < 2; i++) { await p.click('#u2undo'); await p.waitForTimeout(300); await still(p); } await p.click('#u2undo'); await p.waitForTimeout(300); await still(p); const back = await now(p); ok('with its undo, to the first step', /^kodak_gold_200,.*,true,/.test(back), back); await p.waitForTimeout(1500); await p.close();
    p = await start(); await p.click('#u2forget'); await p.waitForTimeout(300); await p.close(); p = await start(); await p.waitForTimeout(300); ok('and put away it is gone', await p.evaluate(() => document.getElementById('helloResume').hidden), 'offered again');
    // closed by the system: the next log says what was under way (or that nothing was); after a page left as usual, nothing
    const said = async () => { const n = await start(), t = await n.evaluate(() => (/previous session was closed while (.*)/.exec(localStorage.getItem('fcf_log')) || [])[1] ?? 'nothing'); return [n, t]; }, die = async () => { const s = await c.newCDPSession(p); s.send('Page.crash').catch(() => {}); await new Promise((r) => setTimeout(r, 600)); };
    await die(); let t; [p, t] = await said(); ok('a page closed at rest is said', t === 'at rest', t); await p.evaluate(() => localStorage.setItem('fcf_busy', 'test')); await die(); [p, t] = await said(); ok('and one closed at work, with what it did', t === 'at work: test', t);
    await p.reload(); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent)); ok('a page left as usual is not', await p.evaluate(() => !/previous session was closed/.test(localStorage.getItem('fcf_log'))), 'said'); await c.close();
  };
  const rollBack = async () => {   // the page closed in the middle of a roll: all its photos come back, each with its own edits and undo, the one in hand in hand
    const c = await browser.newContext({ ...PHONE, serviceWorkers: 'block' });
    const start = async () => { const p = await c.newPage(); p.setDefaultTimeout(40000); p.on('pageerror', (e) => errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('fcf_hint', '1')); await p.goto(`${baseUrl}?preview=256`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent)); return p; };
    const still = async (p) => { for (let n = 0; n < 4;) { await p.waitForTimeout(150); n = await p.evaluate(() => localStorage.getItem('fcf_busy') === null && !document.getElementById('export').disabled && /^\d+×\d+ /.test(document.getElementById('status').textContent)) ? n + 1 : 0; } };
    const cell = async (p, n) => { await p.click(`#u2roll .u2fr:nth-child(${n})`); await p.waitForTimeout(300); await still(p); }, cur = (p) => p.evaluate(() => [...document.querySelectorAll('#u2roll .u2fr')].findIndex((x) => x.classList.contains('cur')) + 1), temp = (p) => p.evaluate(val, 'temp');
    let p = await start(); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#helloMany')]); await fc.setFiles([file('a.jpg'), { ...file('rotta.jpg'), buffer: Buffer.from('non una foto') }, file('b.jpg'), file('c.jpg')]); await still(p);
    // a film chosen from the sheet: every thumbnail is developed again with it
    const pics = () => p.evaluate(() => [1, 3, 4].map((n) => document.querySelector(`#u2roll .u2fr:nth-child(${n}) img`).getAttribute('src'))), all = async (was) => { for (let i = 0; i < 60; i++) { const now = await pics(); if (now.every((x, k) => x && x !== was[k])) return true; await p.waitForTimeout(250); } return false; };
    ok('the thumbnails are developed', await all([]), (await pics()).join()); const gold = await pics(); await p.click('#u2roll .u2rec button'); await p.waitForTimeout(400); await p.click('#u2pk [data-film=kodak_portra_400]'); await p.waitForTimeout(300); await still(p); await p.click('#u2pkdone'); await p.waitForTimeout(400);
    ok('and follow the film', await all(gold), (await pics()).join()); await still(p);
    const t0 = await temp(p); await cell(p, 3); await p.click('#u2roll [data-id=temp] [data-d="1"]'); await still(p); await p.waitForTimeout(700); const t3 = await temp(p); await cell(p, 4); await p.waitForTimeout(3500); ok('a roll with a file that does not open: the others do', await cur(p) === 4 && t3 !== t0, `${await cur(p)}, ${t0} ${t3}`); await p.close();
    p = await start(); const says = await p.textContent('#helloResume'); ok('a roll is offered back', /Riprendi il rullino/.test(says) && /3 foto/.test(says), says); await p.click('#u2resume'); await p.waitForTimeout(300); await still(p);
    ok('its photos, the one in hand in hand', await p.locator('#u2roll .u2fr:not(.add)').count() === 3 && await cur(p) === 3 && await temp(p) === t0, `${await cur(p)} ${await temp(p)}`);
    await p.click('#u2openit'); await p.waitForTimeout(500); const drawn = await p.evaluate(() => { const c = document.querySelector('.u2tool:not(.u2out) .u2dial canvas'); return c.width ? c.getContext('2d').getImageData(0, 0, c.width, c.height).data.filter((v, i) => i % 4 === 3 && v > 128).length : 0; }); ok('opened from the roll, the wheel is drawn', drawn > 100, drawn); await p.click('#u2back'); await p.waitForTimeout(500);
    await cell(p, 2); ok('each with its own edits', await temp(p) === t3, `${await temp(p)}, not ${t3}`); await p.click('#u2undo'); await p.waitForTimeout(300); await still(p); ok('and its undo', await temp(p) === t0, await temp(p));
    // Usa per tutte, and back
    await p.click('#u2openit'); await p.waitForTimeout(500); await p.click('.u2t[data-t=temp]'); await p.waitForTimeout(330); await p.click('.u2tool:not(.u2out) [data-step="1"]'); await p.waitForTimeout(700); await still(p); const mine = await temp(p); await p.click('.u2tool:not(.u2out) .u2val'); await p.waitForTimeout(330); await p.click('#u2forall'); await p.waitForTimeout(300); await p.click('.u2tool:not(.u2out) .u2fback'); await p.waitForTimeout(330); await p.click('#u2back'); await p.waitForTimeout(500);
    await cell(p, 1); ok('Usa per tutte: the others have it', mine !== t0 && await temp(p) === mine, `${await temp(p)}, not ${mine}`); await cell(p, 2);
    // Togli, then closed at once: what is left is kept
    await p.click('#u2dropit'); await p.waitForTimeout(300); await still(p); await p.waitForTimeout(2500); await p.close(); p = await start(); const left = await p.textContent('#helloResume'); ok('a photo taken out stays out', /2 foto/.test(left), left); await c.close();
  };
  // Copia / Incolla from one photo to another and to all; Togli tutte, its Annulla, and what the page keeps after it (8.14)
  const settings = async () => {
    const u = await open(PHONE), { p } = u; const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#helloMany')]); await fc.setFiles(['a', 'b', 'c'].map((n) => file(`${n}.jpg`))); await u.quiet();
    const now = () => p.evaluate(() => ['stock', 'grain', 'temp'].map((i) => document.getElementById(i).value).join()), cell = async (n) => { await p.click(`#u2roll .u2fr:nth-child(${n})`); await p.waitForTimeout(400); await u.quiet(); return now(); };
    const menu = async (id) => { await p.click('#u2menu'); await p.waitForTimeout(300); await p.click(id); await p.waitForTimeout(600); await u.quiet(); }, cells = () => p.locator('#u2roll .u2fr:not(.add)').count();
    const away = async () => { await p.click('#u2menu'); await p.waitForTimeout(300); await p.click('#u2clear'); await p.waitForFunction(() => document.body.classList.contains('u2empty')); await p.waitForTimeout(400); };
    const plain = await now(); await p.click('#u2openit'); await p.waitForTimeout(500); await p.evaluate(() => { const e = document.getElementById('grain'); e.value = '3'; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }); await u.stock('fujifilm_xtra_400'); await p.waitForTimeout(500); await u.quiet();
    const made = await now(); await menu('#u2copy'); await p.click('#u2back'); await p.waitForTimeout(500); await cell(2); await p.click('#u2pasteit'); await p.waitForTimeout(400); await u.quiet(); let s = await now(); ok('Incolla: the look copied from another photo', s === made && s !== plain, `${s}, not ${made}`);
    await p.click('#u2undo'); await p.waitForTimeout(400); await u.quiet(); s = [await now(), await cell(1), await cell(3)].join(' '); ok('its Annulla is that photo\'s alone', s === [plain, made, plain].join(' '), s);
    await menu('#u2pasteall'); s = [await now(), await cell(2)].join(' '); ok('Incolla su tutte', s === [made, made].join(' '), s);
    await p.waitForTimeout(1500); await away(); s = await p.evaluate(() => `${document.body.classList.contains('u2empty')},${document.getElementById('empty').offsetHeight > 0},${document.getElementById('view').offsetHeight}`); ok('Togli tutte: the welcome', s === 'true,true,0' && !await cells(), s);
    await undoes(p); await u.quiet(); s = `${await cells()} ${await now()}`; ok('and its Annulla: the three, as they were', s === `3 ${made}`, s);
    await p.waitForTimeout(1500); await away(); await p.waitForTimeout(HYPER_MS); await p.setInputFiles('#pick', file('d.jpg')); await p.waitForTimeout(400); await u.quiet(); s = await cells(); ok('another photo after it is alone', s === 1, s);
    await p.waitForTimeout(1500); await away(); await p.reload(); await p.waitForTimeout(1500); ok('nothing taken away is offered again', !(await p.isVisible('#u2resume')), 'Riprendi'); await p.context().close();
  };
  const opening = async () => {   // a stock chosen while another photo is on its way: it is that one's
    const u = await desk(), { p } = u; await u.go('b.jpg'); await u.go('a.jpg'); await p.click('#lbstrip [title="b.jpg"]'); await p.waitForTimeout(40); await u.stock('kodak_ektar_100'); await p.waitForTimeout(600); await u.quiet();
    const b = await p.evaluate(val, 'stock'); await u.go('a.jpg'); const a = await p.evaluate(val, 'stock'); ok('a stock chosen while a photo opens is that photo\'s', b === 'kodak_ektar_100' && a === 'kodak_gold_200', `${b}, ${a}`); await p.context().close();
  };
  const sheet = async () => {   // a stock chosen from the sheet, still on its way at Fatto: every photo's; Annulla takes it back from all, those looked at since too
    const u = await open(PHONE), { p } = u, cell = async (n) => { await p.click(`#u2roll .u2fr:nth-child(${n})`); await p.waitForTimeout(300); await u.quiet(); }, film = () => p.evaluate(val, 'stock');
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#helloMany')]); await fc.setFiles([file('a.jpg'), file('b.jpg'), file('c.jpg')]); await u.quiet();
    await p.click('#u2roll .u2rec button'); await p.waitForTimeout(400); await p.click('#u2pk [data-film=kodak_portra_160]'); await p.click('#u2pkdone'); await p.waitForTimeout(SLOW_MS + 600); await u.quiet();
    const on = [await film()]; await cell(2); on.push(await film()); await cell(1); await p.click('#u2undo'); await p.waitForFunction(() => document.getElementById('stock').value === 'kodak_gold_200', null, { timeout: 10000 }).catch(() => {}); await u.quiet();   // it waits for what is under way
    const off = [await film()]; for (const n of [2, 3]) { await cell(n); off.push(await film()); }
    ok('a stock chosen from the sheet and Fatto at once: every photo\'s', on.every((f) => f === 'kodak_portra_160'), on.join()); ok('and Annulla takes it back from all', off.every((f) => f === 'kodak_gold_200'), off.join());
    await p.click('#u2dropit'); await p.waitForTimeout(200); const fewer = await p.locator('#u2roll .u2fr:not(.add)').count(); await u.quiet(); await p.click('#u2pill button'); await p.waitForTimeout(300); const again = await p.locator('#u2roll .u2fr:not(.add)').count(); ok('Togli offers its Annulla while the next photo opens', fewer === 2 && again === 3, `${fewer}, ${again}`); await p.context().close();
  };
  const seen = async () => {   // on to photos whose thumbnail is not there yet: each is on screen once it is developed
    const u = await open(PHONE), { p } = u; const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#helloMany')]); await fc.setFiles([file('a.jpg'), file('b.jpg'), file('c.jpg')]); await u.quiet();
    const out = []; await p.click('#u2openit'); for (let i = 0; i < 2; i++) { await p.click('#u2next'); await p.waitForTimeout(300); await u.quiet(); out.push(await p.evaluate(() => getComputedStyle(document.getElementById('wrap')).visibility)); }
    ok('a photo opened before its thumbnail is on screen', out.every((v) => v === 'visible'), out.join());
    // the picker's previews are of the photo in hand: another one, with another film, is not under the last one's
    await p.click('#u2look'); await p.waitForTimeout(400); await p.click('.u2pkbar [data-tab=Ilford]'); await p.waitForTimeout(600); await u.quiet(); await p.click('.u2pkgo.prev'); await p.waitForTimeout(300); await u.quiet(); await p.waitForTimeout(2500);
    const other = await p.evaluate(() => [document.getElementById('stock').value, document.querySelectorAll('#peek canvas').length, document.querySelector('.u2pkbar .on').dataset.tab].join()); ok('from the picker to another photo: its film, no preview left over it', other === 'kodak_gold_200,0,Kodak', other); await p.context().close();
  };
  // what is taken away can be taken back: two photos in a row, a preset saved over another, the roll the welcome offered, the Libreria's
  const undoes = async (p) => { await p.click('#u2pill button'); await p.waitForTimeout(400); };
  const taken = async () => {
    const u = await open(PHONE), { p } = u; const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#helloMany')]); await fc.setFiles(['a', 'b', 'c', 'd'].map((n) => file(`${n}.jpg`))); await u.quiet();
    const row = () => p.evaluate(() => [...document.querySelectorAll('#u2roll .u2fr:not(.add) .ad')].map((e) => e.textContent || '-').join(' ')), cell = async (n) => { await p.click(`#u2roll .u2fr:nth-child(${n})`); await p.waitForTimeout(300); await u.quiet(); };
    for (const n of [2, 3]) { await cell(n); for (let i = 0; i < n; i++) await p.click('#u2roll [data-id=ev] [data-d="1"]'); await p.waitForTimeout(700); await u.quiet(); }
    await cell(2); const had = await row(); await p.click('#u2dropit'); await p.waitForTimeout(300); await u.quiet(); await p.click('#u2dropit'); await p.waitForTimeout(300); const less = await row(); await undoes(p); const back = await row();
    ok('Togli twice: one Annulla gives both back, with their edits', less.split(' ').length === 2 && back === had && /0,2 .*0,3/.test(back), `${had}; ${less}; ${back}`); await u.quiet(); await p.waitForTimeout(2200);
    // the page closes; another photo in the welcome's place of that roll
    await p.reload(); await p.waitForSelector('#u2resume'); await p.setInputFiles('#pick', file('z.jpg')); await u.quiet(); await p.waitForTimeout(1500); await undoes(p); await p.waitForTimeout(1500); await u.quiet();
    const again = await row(); ok('another photo instead of Riprendi: Torna a prima gives the roll back', again === had, again); await p.context().close();
  };
  const over = async () => {
    const u = await open(PHONE), { p } = u; await p.setInputFiles('#pick', file('a.jpg')); await u.quiet();
    const films = () => p.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => /preset/i.test(k)).flatMap((k) => JSON.parse(localStorage[k])).map((x) => [x.name, x.film ?? 'gold'])));
    const save = async () => { await p.click('#u2look'); await p.waitForTimeout(400); await p.click('.u2pktabs [data-tab=presets]'); await p.waitForTimeout(500); await p.fill('.u2pname', 'Estate'); await p.click('.u2psave'); await p.waitForTimeout(300); };
    await save(); const first = await films(); await p.click('#u2pkdone'); await p.waitForTimeout(400); await u.stock('kodak_ektar_100'); await p.waitForTimeout(500); await u.quiet(); await save(); const second = await films(); await undoes(p); const back = await films();
    ok('a preset saved over another: Annulla puts the first back', first !== second && back === first, `${first}; ${second}; ${back}`); await p.context().close();
  };
  const library = async () => {
    const u = await open(DESK), { p } = u; await p.setInputFiles('#pick', [file('a.jpg'), file('b.jpg')]); await p.waitForTimeout(800); await u.quiet();
    await p.evaluate(() => { const e = document.getElementById('ev'); e.value = +e.value + 0.5; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(900); await u.quiet(); const ev = await p.evaluate(val, 'ev');
    await p.keyboard.press('g'); await p.waitForTimeout(500); await p.keyboard.press('Delete'); await p.waitForTimeout(400); const n = () => p.locator('#lbgrid .lbc').count(), less = await n(); await undoes(p); const all = await n(); await p.keyboard.press('Enter'); await p.waitForTimeout(700); await u.quiet();
    const now = await p.evaluate(val, 'ev'); ok('Libreria, Delete: Annulla gives the photo back with its edits', less === 1 && all === 2 && now === ev, `${less}, ${all}, ${ev}, ${now}`); await p.context().close();
  };
  const broken = async () => {   // a file that does not open, in hand: what is saved as "this photo" is not another one
    const u = await open(PHONE), { p } = u; const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#helloMany')]); await fc.setFiles([file('a.jpg'), { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') }]); await u.quiet();
    const can = async () => { await p.click('#u2export'); await p.waitForTimeout(300); const s = await p.evaluate(() => ['u2rollgo', 'u2full', 'u2ig'].map((id) => +!document.getElementById(id).disabled).join('')); await p.click('.u2x'); await p.waitForTimeout(300); return s; };
    const good = await can(); await p.click('#u2roll .u2fr:nth-child(2)'); await p.waitForTimeout(1200); const bad = await can(); ok('a photo that does not open: not saved alone', good === '111' && bad === '100', `${good}, ${bad}`); await p.context().close();
  };
  const looked = async () => {   // what was given to the roll is taken back from a photo opened after it too; and a photo on its way says no number that is not its own
    const u = await open(PHONE), { p } = u; const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#helloMany')]); await fc.setFiles([file('a.jpg'), file('b.jpg')]); await u.quiet();
    const cell = async (n) => { await p.click(`#u2roll .u2fr:nth-child(${n})`); await p.waitForTimeout(300); await p.waitForFunction(() => !document.body.classList.contains('u2opening')); await u.quiet(); }, film = () => p.evaluate(val, 'stock'), both = async () => { const a = [await film()]; for (const n of [1, 2]) { await cell(n); a.push(await film()); } return a.join(); };
    await p.evaluate(() => { window.EV = new Set(); const look = () => { EV.add(document.querySelector('.u2k3[data-id=ev] b, .u2k3[data-id=ev] output, .u2k3[data-id=ev] span')?.textContent.trim()); requestAnimationFrame(look); }; look(); });
    await p.click('#u2roll .u2rec button'); await p.waitForTimeout(400); await p.click('#u2pk [data-film=kodak_ektar_100]'); await p.click('#u2pkdone');
    await p.waitForFunction(() => !document.getElementById('u2undo').disabled, null, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(600); await u.quiet();   // on a slow machine the film lands seconds after the tap
    await cell(2); const can = await p.evaluate(() => !document.getElementById('u2undo').disabled); ok('a photo opened after a change to all: Annulla is there', can);
    if (can) {
      await p.click('#u2undo'); await p.waitForFunction(() => document.getElementById('stock').value === 'kodak_gold_200', null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(300); await u.quiet();
      const back = await both(); ok('and takes it back from both', /^(kodak_gold_200,?){3}$/.test(back), back);
      await p.evaluate(() => document.getElementById('u2redo').click()); await p.waitForFunction(() => document.getElementById('stock').value === 'kodak_ektar_100', null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(300); await u.quiet();
      const on = await both(); ok('Ripeti gives it again', /^(kodak_ektar_100,?){3}$/.test(on), on);
    }
    // one of the two with another film: the header says whose it is
    const heads = () => p.evaluate(() => [...document.querySelectorAll('#u2roll .u2rec small')].map((e) => e.textContent).join()), alike = await heads(); await p.click('#u2openit'); await p.waitForTimeout(400); await p.evaluate(() => { const e = document.getElementById('stock'); e.value = 'kodak_gold_200'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(400); await u.quiet(); await p.click('#u2back'); await p.waitForTimeout(500);
    const apart = await heads(); ok('films that differ: the header says whose', alike === 'Pellicola,Scanner' && /^Pellicola · foto \d,Scanner$/.test(apart), `${alike}; ${apart}`);
    const said = await p.evaluate(() => [...EV].join()); ok('photos on their way: Esposizione reads 0 all along', said === '0', said); await p.context().close();
  };
  const unsaved = async () => {
    const u = await open(PHONE), { p } = u; await p.setInputFiles('#pick', file('a.jpg')); await u.quiet();
    await p.click('#u2export'); await p.click('#u2full'); await p.waitForSelector('#u2share'); await p.click('.u2x'); await p.waitForTimeout(260);
    await p.evaluate(() => { window.Worker.prototype.postMessage = () => { throw new Error('test: the encoder is gone'); }; });
    await p.click('#u2export'); await p.waitForTimeout(260); await p.click('#u2full'); await p.waitForFunction(() => !document.getElementById('u2full').disabled); await p.click('.u2x'); await p.waitForTimeout(260); await p.click('#u2export'); await p.waitForTimeout(260);
    const s = await p.evaluate(() => document.getElementById('u2share')?.textContent ?? 'none'); ok('a file not saved yet outlives a failed export', /Salva/.test(s), s); await p.context().close();
  };
  await Promise.all([stockTap(), back(), preset()]); await Promise.all([slider(), unsaved(), batch()]); await Promise.all([resume(), reload(), scanAuto()]); await Promise.all([roll(), rollBack(), looked()]); await Promise.all([broken(), taken(), over(), library()]); await Promise.all([tiff(), settings(), metered()]); await Promise.all([opening(), sheet(), seen(), phoneLens(), cine()]);
  await browser.close();
  ok('page errors', !errs.length, errs.join(' | '));
  console.log(`kept: ${bad ? `${bad} problem(s)` : 'OK'} (${done} checks, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('kept: ERR ' + (e?.stack || e)); process.exit(2); });
