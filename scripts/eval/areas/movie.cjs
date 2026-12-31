// Area check: a video among the photos (app.js "video", lib/movie.js, lib/cine.js): it opens, its preview runs and rests while the crop is edited, Punto is one
// undo step and the last one asked for wins, the file has every frame, its size, its speed and its sound, Ferma works from the first instant and costs
// nothing that was finished, and a photo after it is a plain photo. Not the look.
//   node scripts/eval/areas/movie.cjs <baseUrl> <photo>
// movie_clip.mov, 1 s of ffmpeg's own pattern and tone: ffmpeg -f lavfi -i testsrc2=size=256x144:rate=30:duration=1 -f lavfi -i sine=frequency=500:duration=1
//   -c:v libx264 -g 15 -crf 28 -pix_fmt yuv420p -c:a aac -b:a 48k -movflags use_metadata_tags
//   and -metadata for the four com.apple.quicktime keys an iPhone writes: creationdate, location.ISO6709 (a round one, nobody's), make, model
const { chromium } = (() => { for (const m of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright not found'); })();
const [baseUrl, photo] = process.argv.slice(2), fs = require('fs'), path = require('path');
const clip = { name: 'clip.mov', mimeType: 'video/quicktime', buffer: fs.readFileSync(path.join(__dirname, 'movie_clip.mov')) };
let bad = 0, done = 0;
const ok = (name, pass, seen = '') => { done++; if (!pass) { bad++; console.log(`  ${name}: ${seen}`); } };

(async () => {
  const t0 = Date.now(), browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] }), errs = [];
  const c = await browser.newContext({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), p = await c.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { localStorage.setItem('fcf_hint', '1'); navigator.canShare = () => true; navigator.share = ({ files }) => { window.shared = files[0]; return Promise.reject(new DOMException('closed', 'AbortError')); }; });
  await p.goto(`${baseUrl}?preview=256`);
  const says = (rx, ms = 40000) => p.waitForFunction((s) => new RegExp(s).test(document.getElementById('status').textContent), rx.source, { timeout: ms });
  const settled = async () => { await says(/^\d+×\d+ · /); await p.waitForTimeout(300); await says(/^\d+×\d+ · /); };
  const hash = (id) => p.evaluate((id) => { const c = document.getElementById(id); if (!c.width) return 0; const a = new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer); let h = 0; for (const v of a) h = Math.imul(h ^ v, 0x01000193); return h; }, id);
  const at = (id) => p.evaluate((id) => document.getElementById(id).value, id);
  const reel = (on, ms = 20000) => p.waitForFunction((on) => (document.getElementById('reel').style.display === 'block') === on, on, { timeout: ms }).then(() => true, () => false);
  const move = (id, ...vs) => p.evaluate(([id, vs]) => { const e = document.getElementById(id); for (const v of vs) { e.value = v; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); } }, [id, vs]);
  const files = () => p.evaluate(async () => { const o = []; for await (const [n, h] of (await navigator.storage.getDirectory()).entries()) o.push((await h.getFile()).size); return o; });
  /** The file offered, read by the app's own library: its frames, size, length and sound. */
  const offered = async () => {
    await p.click('#u2share');
    return p.evaluate(async () => {
      const MB = await import('./vendor/fcv/vendor/mediabunny-1.65.1.min.mjs'), f = window.shared;
      const lastOf = async (f, at = 0, end = f.size) => { let t = ''; while (at < end) { const d = new DataView(await f.slice(at, at + 16).arrayBuffer()), n = d.getUint32(0); t = String.fromCharCode(...new Uint8Array(d.buffer, 4, 4)); const size = n === 1 ? Number(d.getBigUint64(8)) : n; if (t === 'moov') return `moov ${at + size - end} ${await lastOf(f, at + 8, at + size)}`; at += size; } return `${t} ${at - end}`; };
      try {
        const i = new MB.Input({ source: new MB.BlobSource(f), formats: MB.ALL_FORMATS }), v = await i.getPrimaryVideoTrack(), a = await i.getPrimaryAudioTrack(), ts = [];
        for await (const k of new MB.EncodedPacketSink(v).packets()) ts.push(k.timestamp);
        return { name: f.name, n: ts.length, size: `${v.displayWidth}x${v.displayHeight}`, step: Math.round(1000 * (ts.at(-1) - ts[0]) / (ts.length - 1)), end: await v.computeDuration(), first: ts[0], sound: a ? await a.computeDuration() : 0, tags: await i.getMetadataTags(), last: await lastOf(f) };
      } catch (e) { return { name: String(e) }; }
    });
  };
  const sheet = async () => { if (!await p.$('#u2full')) { await p.click('#u2export'); await p.waitForTimeout(300); } }, develop = async () => { await sheet(); await p.click('#u2full'); };
  const closed = async () => { await p.click('.u2x'); await p.waitForTimeout(300); };

  await says(/^Pronto/); await p.setInputFiles('#pick', photo); await settled(); const plain = await hash('view');

  await p.setInputFiles('#pick', clip); ok('a video opens and its preview runs', await reel(true)); ok('with its own controls', await p.evaluate(() => document.body.classList.contains('movie') && !document.getElementById('gauge').closest('.row').hidden));
  const seen = new Set(); for (let i = 0; i < 60 && seen.size < 4; i++) { seen.add(await hash('reel')); await p.waitForTimeout(60); } ok('the frames change', seen.size > 3, seen.size);

  // Punto by the tool's own dial: one step to undo, with the exposure it brought
  const first = await hash('view'), ev = await at('ev');
  await p.click('.u2t[data-t=gauge]'); await p.waitForTimeout(400); await p.evaluate(() => { const r = document.querySelector('.u2tool[data-id=moment] .u2range') ?? document.getElementById('moment'); if (r.id === 'moment') return; r.value = 0.1; r.oninput(); r.onchange(); });
  if (await at('moment') === '0.5') { await p.click('.u2t[data-t=moment]'); await p.waitForTimeout(400); await p.evaluate(() => { const r = document.querySelector('.u2tool[data-id=moment] .u2range'); r.value = 0.1; r.oninput(); r.onchange(); }); }
  await p.waitForTimeout(800); await settled(); ok('Punto shows another moment', await hash('view') !== first && await at('moment') === '0.1', await at('moment'));
  const early = await hash('view'); await p.click('#u2undo'); await p.waitForTimeout(800); await settled();
  ok('one Annulla gives back the moment, its frame and its exposure', await hash('view') === first && await at('moment') === '0.5' && await at('ev') === ev, [await at('moment'), await at('ev'), ev].join());
  await move('moment', 0.95, 0.1); await p.waitForTimeout(1200); await settled(); ok('two moments in a row: the last one', await hash('view') === early);

  // the crop: one still frame
  await reel(true); await p.click('.u2t[data-t=crop]'); await p.waitForTimeout(1500); ok('it rests while the crop is edited', await reel(false, 100)); await p.click('.u2t[data-t=moment]'); ok('and runs again after', await reel(true));

  // Ferma with the same tap, nothing left on the disk; then the whole file
  await sheet(); await p.evaluate(() => { document.getElementById('u2full').click(); document.getElementById('u2stop').click(); }); await says(/^Fermato/, 15000).catch(() => {}); ok('stopped before it began', /^Fermato/.test(await p.textContent('#status')), await p.textContent('#status')); ok('no file left', !(await files()).length, await files());
  await develop(); await p.waitForSelector('#u2share', { timeout: 40000 }).catch(() => {}); let f = await offered();
  ok('16 mm: 24 frames in a second', f.n === 24 && f.step === 42 && f.first === 0 && Math.abs(f.end - 1) < 0.02, JSON.stringify(f)); ok('its sound beside it', Math.abs(f.sound - 1) < 0.05, f.sound);
  const tag = (k) => f.tags?.raw?.[`com.apple.quicktime.${k}`]; ok('when, where and with what it was shot', tag('creationdate') === '2026-07-14T18:05:09+0200' && +new Date(f.tags.creationTime) === Date.UTC(2026, 6, 14, 16, 5, 9) && tag('location.ISO6709') === '+41.9000+012.5000+020.000/' && tag('model') === 'iPhone 15', JSON.stringify(f.tags));
  ok('where Apple looks: moov/meta, the last box, whole', f.last === 'moov 0 meta 0', f.last);
  ok('its size: the crop, less the gate’s play', /^1[89]\dx14\d$/.test(f.size), f.size);
  // the next one stopped half way leaves the first whole; finished, it takes its place
  await closed(); await move('gauge', 0); await p.waitForTimeout(400); await settled(); await develop(); await says(/fotogramma [5-9]\//); await p.click('#u2stop'); await says(/^Fermato/, 10000); await closed(); await sheet(); const again = await offered(); ok('another one stopped: the finished one is still whole', again.n === 24, JSON.stringify(again));
  await develop(); await p.waitForFunction(() => /^Esportato/.test(document.getElementById('status').textContent) && document.getElementById('u2share'), null, { timeout: 40000 }).catch(() => {}); f = await offered(); ok('Super 8: 18 frames in a second', f.n === 18 && f.step === 56 && Math.abs(f.sound - 1) < 0.05, JSON.stringify(f)); ok('one file on the disk', (await files()).length === 1, await files());
  await closed();

  // a frame and a mat of its own (none to begin with, whatever the photos have), on the file as on screen
  const around = () => p.evaluate(() => ['borderPct', 'frame', 'matRatio'].map((id) => document.getElementById(id).value).join()); ok('a video starts with no frame and no mat', await around() === '0,0,0', await around());
  await move('frame', 5); await move('borderPct', 3); await move('matRatio', '0.5625'); await develop(); await p.waitForFunction(() => /^Esportato/.test(document.getElementById('status').textContent) && document.getElementById('u2share'), null, { timeout: 40000 }).catch(() => {}); f = await offered();
  const [fw, fh] = (f.size ?? '1x1').split('x').map(Number); ok('the file is 9:16 with them', Math.abs(fw / fh / 0.5625 - 1) < 0.03 && fw > 190 && f.n === 18, JSON.stringify(f)); await closed(); await move('matRatio', '0'); await move('borderPct', 0); await move('frame', 0); await p.waitForTimeout(800);

  // no padded row at any width a crop asks for: Safari reads them as if there were none, and the picture slides (cine.js STRIDE)
  const rows = await p.evaluate(async (b64) => {
    const VF = VideoFrame, seen = []; window.VideoFrame = new Proxy(VF, { construct: (T, a) => { if (a[1]?.layout) seen.push([a[1].codedWidth, a[1].layout[0].stride]); return new T(...a); } });
    try {
      const m = await import('./lib/movie.js'), f = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'r.mov'), k = await m.openClip(f, () => {});
      for (const s of [1, 0.99, 0.97, 0.9, 0.52]) await m.readFrames(k, m.pickFrames(k, 24, 0, 1), s, 0, null, async () => {});
    } finally { window.VideoFrame = VF; }
    return seen;
  }, clip.buffer.toString('base64')); ok('rows with no padding', rows.length >= 5 && rows.every(([w, s]) => w === s), JSON.stringify(rows));

  // what does not open leaves the video in hand; a photo after it has nothing of it
  await reel(true); const video = await hash('view'); await p.setInputFiles('#pick', { ...clip, name: 'rotto.mov', buffer: clip.buffer.subarray(0, 9000) }); await says(/^Errore/, 10000).catch(() => {}); ok('a broken video says so', /non si apre/.test(await p.textContent('#status')), await p.textContent('#status')); ok('the one before is still there', await hash('view') === video && await p.evaluate(() => !document.getElementById('export').disabled));
  await p.setInputFiles('#pick', photo); await p.waitForFunction(() => !document.body.classList.contains('movie')); await settled(); await p.waitForTimeout(700); ok('a photo after a video: a plain photo', await hash('view') === plain && await reel(false, 100), `${await hash('view')} ${plain}`);

  // the finished video nobody saved: still there after a photo is developed and saved, and after the page is closed
  await develop(); await says(/^Esportata/); await p.waitForSelector('#u2share'); await p.evaluate(() => { navigator.share = ({ files }) => { window.shared = files[0]; return Promise.resolve(); }; });
  await p.click('#u2share'); await p.waitForTimeout(600); ok('the photo is the one saved', /\.jpe?g$/.test(await p.evaluate(() => window.shared.name)));
  await p.evaluate(() => { navigator.share = ({ files }) => { window.shared = files[0]; return Promise.reject(new DOMException('closed', 'AbortError')); }; });
  await sheet(); f = await offered(); ok('a photo saved leaves the video before it to save', f.n === 18, JSON.stringify(f));
  await p.reload(); await says(/^Pronto/); await p.waitForSelector('#helloMade:not([hidden])', { timeout: 5000 }).catch(() => {});
  if (await p.isVisible('#u2made')) { await p.click('#u2made'); f = await p.evaluate(async () => ({ name: window.shared.name, size: (await window.shared.arrayBuffer()).byteLength })); } else f = { name: 'none' };
  ok('and the page closed: it is offered again, whole', /^clip_.*\.mp4$/.test(f.name) && f.size > 1000, JSON.stringify(f));
  await p.setInputFiles('#pick', photo); await settled(); await sheet(); ok('also beside a photo opened first', await p.isVisible('#u2share')); await closed();

  // the page closes: a video comes back whole, or, too big to keep, with its settings when it is opened again (resume.js)
  for (const room of [1e12, 1e4]) {
    const q = await (await browser.newContext({ viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })).newPage(); q.on('pageerror', (e) => errs.push(e.message));
    await q.addInitScript((quota) => { localStorage.setItem('fcf_hint', '1'); navigator.storage.estimate = async () => ({ quota, usage: 0 }); }, room);
    const still = async () => { await q.waitForFunction(() => /^\d+×\d+ · /.test(document.getElementById('status').textContent), null, { timeout: 40000 }); await q.waitForTimeout(500); }, now = () => q.evaluate(() => ['movie', 'gauge', 'grain'].map((id) => (id === 'movie' ? document.body.classList.contains(id) : document.getElementById(id).value)).join());
    await q.goto(`${baseUrl}?preview=256`); await q.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent)); await q.setInputFiles('#pick', clip); await still();
    await q.evaluate(() => { for (const [id, v] of [['gauge', 0], ['grain', 3]]) { const e = document.getElementById(id); e.value = v; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); } }); await still(); await q.waitForTimeout(2500); const was = await now();
    await q.reload(); await q.waitForSelector('#u2resume', { timeout: 5000 }).catch(() => {}); const says = await q.textContent('#helloResume');
    if (room > 1e9) await q.click('#u2resume'); else { const [fc] = await Promise.all([q.waitForEvent('filechooser', { timeout: 5000 }), q.click('#u2resume')]); await fc.setFiles(clip); }
    await still(); await q.waitForTimeout(600); ok(room > 1e9 ? 'a closed page gives the video back' : 'a big one: its settings, once opened again', await now() === was && /^true,0,3$/.test(was) && /Riapri/.test(says) === room < 1e9, `${says}: ${await now()}, not ${was}`); await q.context().close();
  }
  await browser.close();
  ok('page errors', !errs.length, errs.join(' | '));
  console.log(`movie: ${bad ? `${bad} problem(s)` : 'OK'} (${done} checks, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('movie: ERR ' + (e?.stack || e)); process.exit(2); });
