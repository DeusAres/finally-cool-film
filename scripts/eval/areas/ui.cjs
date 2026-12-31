// Area check: UI 2's flows, driven as a person does (touch, mouse, keys) on the smallest phone, the phone on its side and the
// desktop: what each must leave on screen, in the edit state and in the store. Not the look: the pixels are the photo cases'.
//   node scripts/eval/areas/ui.cjs <baseUrl> <photo>
const { chromium } = (() => { for (const m of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright not found'); })();
const [baseUrl, photo] = process.argv.slice(2);
const TOUCH = { isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const PHONE = { viewport: { width: 360, height: 640 }, ...TOUCH }, SIDE = { width: 734, height: 343 }, DESK = { viewport: { width: 1440, height: 900 } };
const REACH = 44;     // a finger's target, px (Apple's guideline)
const PREVIEW = 400;  // the preview's long side: small, the flows are what is checked (a choice, for the time)
let bad = 0, done = 0;
const ok = (name, pass, seen = '') => { done++; if (!pass) { bad++; console.log(`  ${name}${seen === '' ? '' : `: ${seen}`}`); } };

// --- in the page
/** Buttons in sight whose REACH px (up, down, left, right of the centre of what shows) are not all theirs; not those a strip has
 * scrolled half away. */
const shortReach = (reach) => [...document.querySelectorAll('header button, #u2 button, #u2 .u2pick, #stage .chip, #stage button, #stage label.btn, #u2mascot canvas, .u2modal button')].filter((e) => {
  const modal = document.querySelector('.u2modal'), r = e.getBoundingClientRect(), d = reach / 2 - 1;
  const clip = parseFloat(getComputedStyle(e).clipPath.split(' ')[2]) || 0, x = r.left + r.width / 2, under = e.matches('.u2band') ? parseFloat(getComputedStyle(e).getPropertyValue('--e')) * (1 - e.style.getPropertyValue('--w')) : 0, y = r.top + (r.height - clip - under) / 2;   // the mascot's hidden part, a closed band's under the next
  const page = e.closest('.u2pklist > *')?.getBoundingClientRect(); if (page && (page.right <= 0 || page.left >= innerWidth)) return false;   // the picker's pages beside the one in sight
  const strip = (e.closest('.u2bands, .u2tools, #cropFormats, #gridFormats') ?? document.body).getBoundingClientRect();
  if (e.closest('.u2bands') && (y - d < strip.top || y + d > strip.bottom)) return false;
  if (!r.width || e.disabled || getComputedStyle(e).visibility === 'hidden' || (modal && !modal.contains(e)) || x - d < strip.left || x + d > strip.right) return false;
  return [[-d, 0], [d, 0], [0, -d], [0, d]].some(([dx, dy]) => { const h = document.elementFromPoint(x + dx, y + dy); return !h || !e.contains(h); });
}).map((e) => `${e.id || e.getAttribute('aria-label') || e.textContent.trim()} ${Math.round(e.offsetWidth)}x${Math.round(e.offsetHeight)}`);
/** Names and values wider than their box. */
const cutText = () => [...document.querySelectorAll('#u2 .u2t span:not(.v), #u2 .u2seg button, #u2 .u2name, #u2 .u2val')].filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent.trim());
const boxOf = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
/** Every animation frame from now on: the film frame lies around the image on the canvas (window.__off: the sizes when it did not). */
const watchFrame = async () => {
  const { frameMargins, FRAME_STYLES } = await import('./lib/filmframe.js'), $ = (id) => document.getElementById(id);
  window.__off = []; window.__seen = 0;
  const look = () => {
    const v = $('view'), f = $('frameLayer'), style = FRAME_STYLES[+$('frame').value];
    if (style !== 'none' && getComputedStyle(f).display !== 'none') {
      const { mx, my } = frameMargins(style, v.width, v.height, { nero: +$('neroPct').value / 100, limato: +$('filedWidth').value / 100 }[style]);
      window.__seen++;
      if (f.width !== v.width + 2 * mx || f.height !== v.height + 2 * my) window.__off.push(`${v.width}x${v.height} in ${f.width}x${f.height}`);
    }
    requestAnimationFrame(look);
  };
  look();
};

(async () => {
  const t0 = Date.now(), browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] }), errs = [];
  /** A page and its helpers. The first photo's hint is off unless asked: it would cover the messages checked. */
  const open = async (view, { hint = false, ...opts } = {}) => {
    const p = await (await browser.newContext({ ...view, ...opts })).newPage(); p.setDefaultTimeout(60000);
    p.on('pageerror', (e) => errs.push(e.stack.split('\n').slice(0, 3).join(' '))); p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.addInitScript((hint) => { if (!hint) localStorage.setItem('fcf_hint', '1'); }, hint);
    await p.goto(`${baseUrl}?preview=${PREVIEW}`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent));
    const cdp = view.hasTouch && await p.context().newCDPSession(p);
    return {
      p, box: (s) => p.evaluate(boxOf, s), vis: (s) => p.locator(s).first().isVisible(), val: (id) => p.evaluate((id) => +document.getElementById(id).value, id),
      pill: () => p.evaluate(() => { const e = document.getElementById('u2pill'); return e.hidden ? '' : e.querySelector('span').textContent; }),
      quiet: async () => { for (let n = 0, t = Date.now(); n < 2;) { if (Date.now() - t > 60000) throw new Error('never quiet: ' + await p.evaluate(() => document.getElementById('status').textContent)); await p.waitForTimeout(200); n = await p.evaluate(() => localStorage.getItem('fcf_busy') === null && !document.getElementById('export').disabled && /^\d+×\d+ /.test(document.getElementById('status').textContent)) ? n + 1 : 0; } },
      touch: (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) }),
      // the desktop's groups are tabs; the phone has one strip: a group's first tool, or the picker for the presets (and for the scanner while there is none)
      group: async (g) => { if (await p.locator('#u2pkdone').isVisible()) { await p.click('#u2pkdone'); await p.waitForTimeout(330); } if (!view.hasTouch) await p.click(`.u2nav [data-g=${g}]`); else if (g === 'presets') { await p.click('.u2t[data-t=ev]'); await p.waitForTimeout(330); await p.click('#u2look'); await p.click('.u2pktabs [data-tab=presets]'); } else if (g === 'scanner' && !(await p.locator('.u2t[data-t=labD]').count())) { await p.click('#u2look'); await p.click('.u2pktabs [data-tab=scan]'); } else await p.click(`.u2t[data-t=${{ base: 'ev', scanner: 'labD', transform: 'grid', effects: 'texture' }[g]}]`); await p.waitForTimeout(330); },
      tool: async (t) => { await p.click(`.u2t[data-t=${t}]`); await p.waitForTimeout(330); },
    };
  };
  const drag = async (u, from, by, steps = 5) => { await u.touch('touchStart', from); for (let i = 1; i <= steps; i++) await u.touch('touchMove', [from[0] + by[0] * i / steps, from[1] + by[1] * i / steps]); };
  const same = (a, b) => Math.abs(a - b) < 1e-6;

  // ---------- phone
  let u = await open(PHONE), { p } = u;
  ok('welcome: the panel and Esporta are away', !(await u.vis('#u2')) && !(await u.vis('#u2export')));
  ok('welcome: finger reach', !(await p.evaluate(shortReach, REACH)).length, (await p.evaluate(shortReach, REACH)).join(', '));
  await p.click('#helloFilm [data-film=kodak_ultramax_400]'); await p.waitForTimeout(400);
  await p.setInputFiles('#pick', photo); await u.quiet(); await p.waitForTimeout(300);
  ok('the film chosen before the photo is the photo\'s', await p.evaluate(() => document.getElementById('stock').value) === 'kodak_ultramax_400');
  // text enlarged by half (the phone's setting): the tools' names whole, none over the next, each reached; at its own size a fifth of the strip each
  const strip = () => p.evaluate(() => { const L = [...document.querySelectorAll('.u2dock .u2t')], w = document.querySelector('.u2dock .u2tools').clientWidth; return { even: L.every((e) => Math.abs(e.offsetWidth - w / 5) <= 1), whole: L.every((e) => e.querySelector('span').offsetWidth <= e.offsetWidth - 5) }; });
  ok('the strip: five even tools', (await strip()).even); const big = await p.addStyleTag({ content: '* { text-size-adjust: 150% !important; }' }); await p.waitForTimeout(200);
  const tools = await p.$$eval('.u2dock .u2t', (L) => L.slice(0, 7).map((e) => e.dataset.t)), unseen = []; ok('enlarged text: the names whole, side by side', (await strip()).whole);
  for (const t of tools) { await p.evaluate((t) => document.querySelector(`.u2dock .u2t[data-t=${t}]`).click(), t); await p.waitForTimeout(450); unseen.push(...await p.evaluate((t) => { const d = document.querySelector('.u2dock .u2tools').getBoundingClientRect(), r = document.querySelector(`.u2dock .u2t[data-t=${t}]`).getBoundingClientRect(); return r.left < d.left - 2 || r.right > d.right + 2 ? [t] : []; }, t), ...await p.evaluate(cutText)); }
  ok('enlarged text: each tool in hand in sight, its name whole', !unseen.length, unseen.join(', ')); await big.evaluate((e) => e.remove()); await p.evaluate((t) => document.querySelector(`.u2dock .u2t[data-t=${t}]`).click(), tools[0]); await p.waitForTimeout(450);
  ok('no render times on the photo', !(await u.vis('#status')) && !/ms/.test(await u.pill()));
  await u.group('transform'); await u.tool('tilt'); await p.click('#rotR'); await u.quiet();   // upright: it runs on under the panel
  ok('a quarter turn', await p.evaluate(() => { const v = document.getElementById('view'); return v.width < v.height; }));
  // the strip turns five by five and shows no sixth (the drawing): what it holds, Tutti lists
  await p.click('#u2all'); await p.waitForTimeout(330); const lost = await p.evaluate(() => { const all = [...document.querySelectorAll('.u2cell')].map((e) => e.dataset.go); return [...document.querySelectorAll('#u2 .u2t')].map((e) => e.dataset.t).filter((t) => !all.includes(t)); });
  ok('Tutti: every tool of the strip', !lost.length, lost.join()); { const s2 = await p.evaluate(shortReach, REACH); ok('Tutti: finger reach', !s2.length, s2.join(', ')); } await p.click('.u2x'); await p.waitForTimeout(260);
  // every tool: reach, whole words, the same thing in the same place; and looking at the tools renders nothing
  await u.group('base'); await u.quiet();   // out of Trasforma: the output frame again
  const places = {}, n0 = await p.evaluate(() => document.getElementById('status').textContent);
  for (const t of await p.$$eval('.u2t', (e) => e.map((x) => x.dataset.t).filter((t) => !['grid', 'tilt', 'crop', 'border', 'frame'].includes(t)))) {   // Trasforma's five: below
    await u.tool(t);
    const short = await p.evaluate(shortReach, REACH), cut = await p.evaluate(cutText);
    ok(`${t}: finger reach`, !short.length, short.join(', ')); ok(`${t}: text cut`, !cut.length, cut.join(', '));
    if (await u.vis('.u2range')) for (const s of ['.u2range', '.u2ask', '[data-step="-1"]', '[data-step="1"]', '.u2reset']) {
      const { l, t: top } = await u.box(`#u2 ${s}`), at = `${Math.round(l)},${Math.round(top)}`;
      places[s] ??= at; ok(`${t}: ${s} out of its place`, places[s] === at, `${at}, not ${places[s]}`);
    }
  }
  ok('going through the tools renders nothing', await p.evaluate(() => document.getElementById('status').textContent) === n0);
  // a slider: the photo in full while it moves; steps are one undo; Azzera
  await u.group('base'); await u.tool('ev');
  const ev0 = await u.val('ev'), track = await u.box('.u2dial'), mid = track.l + track.w / 2, y = track.t + track.h / 2, said = () => p.evaluate(() => document.querySelector('.u2tool:not(.u2out) .u2val').textContent);
  ok('Esposizione starts from 0, the Auto of the photo', await said() === '0', await said());
  await p.mouse.move(mid, y); await p.mouse.down(); await p.mouse.move(mid - 25, y, { steps: 3 }); await p.waitForTimeout(250); await p.mouse.move(mid - 45, y, { steps: 3 }); await p.waitForTimeout(120);   // the wheel: turned to the left, more
  { const v = await u.box('#view'), q = await u.box('#u2'); ok('dragging, the whole photo is in sight', v.t >= 0 && v.b <= q.t && v.h > 200, JSON.stringify([v, q])); }
  await p.mouse.up(); await p.waitForTimeout(100);
  const ev1 = await u.val('ev'); ok('the wheel turned', ev1 > ev0 && await said() === `+${(ev1 - ev0).toFixed(1).replace('.', ',')}`, `${ev1}, ${await said()}`);
  for (let i = 0; i < 3; i++) await p.click('[data-step="1"]');
  ok('three steps', same(await u.val('ev'), ev1 + 0.3), await u.val('ev'));
  await p.click('#u2undo'); await u.quiet(); ok('one undo takes the run of steps', same(await u.val('ev'), ev1), await u.val('ev'));
  await p.click('.u2reset'); await u.quiet(); ok('Azzera', same(await u.val('ev'), ev0) && !(await u.vis('.u2reset')));
  // let go moving, it runs on and stops by itself, one undo in all; turned past its end it stays there
  const turn = async (from, by, n) => { await u.touch('touchStart', [from, y]); for (let i = 1; i <= n; i++) { await u.touch('touchMove', [from + by * i / n, y]); await p.waitForTimeout(12); } };
  await turn(mid + 60, -90, 7); await p.waitForTimeout(300); await u.touch('touchEnd'); await u.quiet(); await p.click('#u2undo'); await u.quiet();   // once before: the first turn also measures the negative, too slow here to be a flick
  await turn(mid + 60, -90, 7); await u.touch('touchEnd'); const left = +(ev0 + 90 / 90).toFixed(1);   // 90 px of finger are 1 EV (ruler.js wheelOf)
  await p.waitForTimeout(900); await u.quiet(); const ran = await u.val('ev'); await p.waitForTimeout(300); ok('let go moving, the wheel runs on, and stops', ran > left && same(await u.val('ev'), ran), `${left}, ${ran}, ${await u.val('ev')}`);
  await p.click('#u2undo'); await u.quiet(); ok('in one undo', same(await u.val('ev'), ev0), await u.val('ev'));
  // caught while it runs on: still the same turn; another button touched meanwhile: it is done, and that button's (an undo) comes after
  await turn(mid + 60, -90, 7); await u.touch('touchEnd'); await turn(mid + 20, -40, 4); await p.waitForTimeout(120); await u.touch('touchEnd'); await p.waitForTimeout(300); await u.quiet(); const caught = await u.val('ev');
  await p.click('#u2undo'); await u.quiet(); ok('caught on its way: one undo for both', caught > ev0 && same(await u.val('ev'), ev0), `${caught}, ${await u.val('ev')}`);
  await turn(mid + 60, -90, 7); await u.touch('touchEnd'); await p.evaluate(() => { const b = document.getElementById('u2undo'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); }); await p.waitForTimeout(500); await u.quiet(); ok('undone while it runs on: back where it was', same(await u.val('ev'), ev0), await u.val('ev'));
  for (let i = 0; i < 3; i++) { await turn(track.r - 10, -track.w + 20, 8); await u.touch('touchEnd'); await p.waitForTimeout(500); } await u.quiet(); ok('turned past its end: the last value', same(await u.val('ev'), 3), await u.val('ev'));
  for (let i = 0; i < 2; i++) { await p.touchscreen.tap(mid, y); await p.waitForTimeout(80); } await u.quiet(); ok('a double tap on it: Azzera', same(await u.val('ev'), ev0), await u.val('ev')); await p.waitForTimeout(400);
  await p.click('#u2undo'); await u.quiet(); while (!same(await u.val('ev'), ev0)) { await p.click('#u2undo'); await u.quiet(); }
  await p.click('.u2ask'); ok('Cosa fa', await u.vis('.tip')); await p.touchscreen.tap(180, 150); await p.waitForTimeout(50); ok('Cosa fa closes', !(await u.vis('.tip'))); await p.waitForTimeout(350);   // else the next touch is a double tap's second
  // the photo under a finger: held, the original; moved, a pan, and Adatta to come back
  await u.touch('touchStart', [170, 150]); await p.waitForTimeout(500); ok('a held photo shows the original', await u.vis('#badge')); await u.touch('touchEnd'); await p.waitForTimeout(80); ok('until it is let go', !(await u.vis('#badge')));
  ok('Adatta away when fitted', !(await u.vis('#fit'))); await drag(u, [170, 150], [40, 0]); await p.waitForTimeout(450);
  ok('a pan is not a hold', !(await u.vis('#badge'))); await u.touch('touchEnd'); await p.click('#fit'); await p.waitForTimeout(50); ok('Adatta fits', !(await u.vis('#fit')));
  // a double tap zooms once; still under a finger that trembles, or that moves once the original shows; the window left with it held
  await p.waitForTimeout(350); for (let i = 0; i < 2; i++) { await p.touchscreen.tap(170, 150); await p.waitForTimeout(60); } await p.waitForTimeout(400); ok('a double tap zooms, once', await u.vis('#fit')); await p.click('#fit'); await p.waitForTimeout(350);
  const at = () => p.evaluate(() => document.getElementById('view').style.transform), rest = await at();
  await u.touch('touchStart', [170, 150]); await u.touch('touchMove', [174, 153]); await p.waitForTimeout(450); await u.touch('touchMove', [210, 190]); ok('holding the original does not drag it', await u.vis('#badge') && await at() === rest);
  await p.evaluate(() => dispatchEvent(new Event('blur'))); ok('the window left: the original is let go', !(await u.vis('#badge'))); await u.touch('touchEnd');
  // a drag the system takes away is an undo step like any other
  const e0 = await u.val('ev'); await u.touch('touchStart', [mid, y]); for (const d of [15, 30, 45]) await u.touch('touchMove', [mid - d, y]); await u.touch('touchCancel'); await p.waitForTimeout(100); const e1 = await u.val('ev');
  await p.click('#u2undo'); await u.quiet(); ok('a drag taken away by the system can be undone', e1 > e0 && same(await u.val('ev'), e0), `${e0} ${e1} ${await u.val('ev')}`);
  // Trasforma: the whole photo above the panel in each tool; the crop; the frame around the image on the canvas, always
  await p.evaluate(watchFrame); await u.group('transform');
  const above = async (t) => { const v = await u.box('#matLayer').then((m) => (m.w ? m : u.box('#view'))), q = await u.box('#u2'); ok(`${t}: the photo is under the panel`, v.b <= q.t, `${Math.round(v.b)} > ${Math.round(q.t)}`); };
  for (const t of ['grid', 'tilt', 'crop', 'border', 'frame']) {
    await u.tool(t); if (t !== 'crop') await u.quiet(); await above(t);
    const short = await p.evaluate(shortReach, REACH), cut = await p.evaluate(cutText); ok(`${t}: finger reach`, !short.length, short.join(', ')); ok(`${t}: text cut`, !cut.length, cut.join(', '));
  }
  await u.tool('crop'); await u.quiet();
  const c0 = await u.box('#cropBox'); await drag(u, [c0.r, c0.b], [-60, -60]); await u.touch('touchEnd'); await p.waitForTimeout(100);
  ok('a corner crops', (await u.box('#cropBox')).w < c0.w - 30); await p.click('#cropFormats button:nth-child(3)'); await p.waitForTimeout(100);
  const c1 = await u.box('#cropBox'); ok('1:1', Math.abs(c1.w - c1.h) < 2);
  await p.click('.u2t[data-t=frame]'); await p.click('#frameChips [data-f="3"]'); await u.quiet(); await above('Cornice intera');   // at once: before the cropped render lands
  let short = await p.evaluate(shortReach, REACH); ok('Cornice intera: finger reach', !short.length, short.join(', '));
  const [off, seen] = await p.evaluate(() => [[...new Set(window.__off)], window.__seen]); ok('the frame lies around the image on the canvas', seen > 0 && !off.length, off.join('; ') || 'not seen');
  await p.click('#u2undo'); await u.quiet();
  // presets and Azzera tutte, with their way back
  await u.group('presets'); await p.fill('.u2pname', 'Prova'); await p.click('.u2psave'); await p.waitForTimeout(50);
  const kept = await p.evaluate(() => localStorage.getItem('fcf_presets')); ok('a preset saved is the one worn', /Prova/.test(kept) && await p.locator('.u2pitem.on').count() === 1);
  await p.click('.u2pdel'); await p.click('#u2pill button'); ok('Elimina, Annulla: the same presets', await p.evaluate(() => localStorage.getItem('fcf_presets')) === kept);
  const look = () => p.evaluate(() => ['grain', 'ev', 'frame', 'borderPct'].map((id) => document.getElementById(id).value).join()); await u.group('base'); await u.tool('grain'); await p.click('[data-step="1"]'); await p.waitForTimeout(700); const l0 = await look();
  await p.click('#u2menu'); await p.waitForTimeout(260); short = await p.evaluate(shortReach, REACH); ok('menu: finger reach', !short.length, short.join(', '));
  await p.click('#u2resetall'); await p.waitForTimeout(60); ok('Azzera tutte', await look() !== l0); await p.click('#u2pill button'); await u.quiet(); ok('Azzera tutte, Annulla', await look() === l0, `${await look()}, not ${l0}`);
  // nothing to reset: said, and no Annulla that would undo something else; an edit after it takes its Annulla away
  await p.click('.u2reset'); await u.quiet(); for (let i = 0; i < 2; i++) { await p.click('#u2menu'); await p.click('#u2resetall'); await p.waitForTimeout(260); }
  const film = () => p.evaluate(() => document.getElementById('stock').value), f0 = await film(); ok('nothing to reset: no Annulla', !(await u.vis('#u2pill button')) && await film() === f0, await u.pill());
  await p.click('[data-step="1"]'); await p.click('#u2menu'); await p.click('#u2resetall'); await p.waitForTimeout(260); const offered = await u.vis('#u2pill button'); await p.click('[data-step="1"]'); await p.waitForTimeout(250); ok('Annulla of a reset: only while it is the last edit', offered && !(await u.vis('#u2pill button')));
  // the Cornice reset with the rest: its button, its options, the next start
  await p.evaluate(() => { const e = document.getElementById('frame'); e.value = 3; e.dispatchEvent(new Event('input')); }); await p.waitForTimeout(700); await p.click('#u2menu'); await p.click('#u2resetall'); await p.waitForTimeout(260);
  ok('Azzera tutte takes the Cornice away', await p.evaluate(() => localStorage.getItem('fcf_frame') === 'none' && document.querySelector('#frameChips .on').dataset.f === '0' && document.getElementById('frameOptsRow').hidden));
  // presets without a name: each its own; a store that keeps nothing: said
  await u.group('presets'); const presetNames = () => p.evaluate(() => JSON.parse(localStorage.getItem('fcf_presets')).map((x) => x.name).sort().join()); for (let i = 0; i < 3; i++) await p.click('.u2psave'); await p.click('.u2pdel[data-i="2"]'); await p.click('.u2psave');
  ok('presets without a name do not replace one another', await presetNames() === 'Preset 1,Preset 2,Preset 3,Prova', await presetNames());
  await p.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await p.click('.u2psave'); ok('a preset not kept is not said saved', /non salvato/.test(await u.pill()), await u.pill()); await p.evaluate(() => { Storage.prototype.setItem = window.__set; });
  await u.group('base');
  // Effetti: Vignettatura's button is its falloff, asleep with no vignette; Azzera clears both; Mescola moves the dust, and turns it on
  await u.group('effects'); await u.tool('vignette'); const own = '.u2tool:not(.u2out) .u2auto', vig = () => p.evaluate((o) => [document.getElementById('vignette').value, document.getElementById('falloff').value, document.querySelector(o).textContent, document.querySelector(o).disabled].join(), own);
  ok('no falloff without a vignette', await vig() === '0,0,Morbida,true', await vig()); await p.click('[data-step="1"]'); await p.click(own); await p.click(own); await u.quiet(); ok('its button walks the falloff', await vig() === '0.01,1,Netta,false', await vig());
  await p.click('#u2undo'); await p.waitForTimeout(300); await u.quiet(); ok('one undo step a tap', await vig() === '0.01,0.5,Media,false', await vig()); await p.click('.u2tool:not(.u2out) .u2reset'); await u.quiet(); ok('Azzera clears the two', await vig() === '0,0,Morbida,true', await vig());
  await u.tool('leak'); await p.waitForTimeout(260); const leak = () => p.evaluate((o) => [document.getElementById('leak').value, document.getElementById('leakDraw').value, document.querySelector(o).textContent].join(), own); const k0 = await leak(); await p.click(own); await u.quiet(); const k1 = await leak(); await p.click(own); await u.quiet(); const k2 = await leak();
  ok("Light leak's button turns it on, then draws another", [k0, k1, k2].join(' ') === '0,0,Banda 0.6,0,Banda 0.6,1,Vampata', [k0, k1, k2].join(' ')); await p.click('.u2tool:not(.u2out) .u2reset'); await u.quiet(); ok('Azzera takes the leak away', await leak() === '0,0,Banda', await leak());
  const marks = () => p.evaluate(() => { const c = document.getElementById('dustLayer'); if (!c.width) return 0; let h = 0; for (const x of c.getContext('2d').getImageData(0, 0, c.width, c.height).data) h = (h * 31 + x) | 0; return h; });
  await u.tool('dust'); await p.waitForTimeout(260); await p.click(own); const m1 = await marks(); await p.click(own); const m2 = await marks(); ok('Mescola turns the dust on, then moves it', m1 !== 0 && m2 !== 0 && m1 !== m2 && await p.evaluate(() => document.getElementById('dust').value) === '0.27', `${m1} ${m2}`);
  await p.click('#u2undo'); await p.waitForTimeout(300); await u.quiet(); const m3 = await marks(); ok('Annulla brings the marks back', m3 === m1, `${m3}, not ${m1}`);
  await p.click('.u2tool:not(.u2out) .u2reset'); await u.group('base');
  // a sheet: the focus in and back, pulled down; the histogram, from fine adjustment, stays until it is turned off
  await p.click('#u2menu'); await p.waitForTimeout(260); ok('the focus goes into the sheet', await p.evaluate(() => !!document.activeElement.closest('.u2sheet')));
  const grab = await u.box('.u2grab'); await drag(u, [100, grab.t + 20], [0, 110]); await u.touch('touchEnd'); await p.waitForTimeout(260); ok('pulled down, it closes and gives the focus back', !(await u.vis('.u2modal')) && await p.evaluate(() => document.activeElement.id) === 'u2menu');
  const menuHisto = async () => { await p.click('#u2menu'); await p.waitForTimeout(260); await p.click('#u2histmenu'); await p.waitForTimeout(260); return u.vis('#histo'); };
  ok('no histogram until asked', !(await u.vis('#histo'))); const room = await u.box('#stage'); ok('the menu shows the histogram', await menuHisto());
  const hist = await u.box('#histo'), room2 = await u.box('#stage'); ok("the histogram lies in the stage's top left corner and takes no room", hist.l - room.l < 12 && hist.t - room.t < 12 && Math.abs((room2.b - room2.t) - (room.b - room.t)) < 1, JSON.stringify([hist, room, room2])); ok('and hides it', !(await menuHisto())); await p.click('.u2tool:not(.u2out) .u2val'); await p.click('#u2finehist'); ok('the histogram', await u.vis('#histo')); short = await p.evaluate(shortReach, REACH); ok('fine adjustment: finger reach', !short.length, short.join(', '));
  await p.click('.u2tool:not(.u2out) .u2fback'); await p.waitForTimeout(330); ok('and it stays with the tools', await u.vis('#histo')); await p.click('.u2tool:not(.u2out) .u2val'); await p.click('#u2finehist'); ok('until it is turned off', !(await u.vis('#histo'))); await p.click('.u2tool:not(.u2out) .u2fback'); await p.waitForTimeout(330);
  // an export with its sheet closed, dust and the film's frame on it: the file is still there to save
  await p.evaluate(() => { for (const [id, v] of [['dust', 0.3], ['frame', 3]]) { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } });
  await p.evaluate(() => { navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = d.files[0].size; }; });
  await p.click('#u2export'); await p.waitForTimeout(260); await p.click('#u2full'); await p.waitForTimeout(50); await p.click('.u2x');
  await p.waitForFunction(() => { const e = document.getElementById('u2pill'); return !e.hidden && /pronta/.test(e.textContent); }).catch(() => {}); ok('an export goes on with the sheet closed', /pronta/.test(await u.pill()), await u.pill());
  if (/pronta/.test(await u.pill())) { await p.click('#u2pill button'); await p.waitForTimeout(100); ok('Salva, in one tap', await p.evaluate(() => window.__shared > 1e4)); await p.click('#u2export'); ok('a saved file is not offered again', !(await u.vis('#u2share'))); await p.click('.u2x'); await p.waitForTimeout(260); }
  // a file that is no photo, then a good one
  await p.setInputFiles('#pick', { name: 'rotto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no') }); await p.waitForFunction(() => !document.getElementById('u2pill').hidden && !document.querySelector('#u2pill.busy')); ok('a broken file, in Italian', /non si apre/.test(await u.pill()), await u.pill());
  await p.click('#u2pill'); ok('the log lies over the message', await p.evaluate(() => { const r = document.getElementById('u2pill').getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + 10)?.closest('#logPanel'); })); await p.keyboard.press('Escape'); ok('Escape closes the log', !(await u.vis('#logPanel')));
  await p.setInputFiles('#pick', { name: 'rotto.dng', mimeType: '', buffer: Buffer.from('49492a00ffffff7f0000', 'hex') }); await p.waitForFunction(() => /raw/.test(document.getElementById('u2pill').textContent), null, { timeout: 5000 }).catch(() => {}); ok('a broken raw, in Italian', /raw è rovinato/.test(await u.pill()), await u.pill());
  await p.setInputFiles('#pick', photo); await u.quiet(); await p.waitForTimeout(200); ok('a good one takes the message away, and offers what it replaced', /^(Aperta un.altra foto.*)?$/.test(await u.pill()), await u.pill());
  // the narrowest screens: the page as wide as the window, the header, a slider's row and a sheet inside it
  for (const width of [320, 344]) {
    await p.setViewportSize({ width, height: 568 }); await p.waitForTimeout(300); const wide = () => p.evaluate((w) => (innerWidth !== w || document.documentElement.scrollWidth > w ? [`page ${innerWidth}`] : []).concat([...document.querySelectorAll('header button, #u2 .u2tool button, .u2x')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > w).map((e) => e.id || e.className)), width);
    await u.tool('ev'); let out = await wide(); ok(`${width} px: inside the screen`, !out.length, out.join()); short = await p.evaluate(shortReach, REACH); ok(`${width} px: finger reach`, !short.length, short.join(', '));
    await u.group('effects'); for (const t of ['vignette', 'leak', 'dust']) { await u.tool(t); await p.waitForTimeout(260); const w = await p.evaluate(() => { const b = document.querySelector('.u2tool:not(.u2out) .u2auto'); return [b.firstElementChild.offsetWidth, b.clientWidth]; }); ok(`${width} px: ${t}'s button holds its word`, w[0] <= w[1], w.join(' in ')); } await u.group('base');
    await p.click('#u2menu'); await p.waitForTimeout(260); out = await wide(); ok(`${width} px: a sheet inside the screen`, !out.length, out.join()); await p.click('.u2x'); await p.waitForTimeout(260);
  }
  // on its side: the photo beside the panel
  await p.setViewportSize(SIDE); await p.waitForTimeout(300); const v = await u.box('#view'), q = await u.box('#u2'); ok('on its side: the photo beside the panel', v.r <= q.l && v.b <= SIDE.height && v.w > 100, JSON.stringify([v, q]));
  short = await p.evaluate(shortReach, REACH); ok('on its side: finger reach', !short.length, short.join(', '));
  await p.context().close();

  // ---------- phone, reduced motion: nothing slides, blurs or breathes
  u = await open(PHONE, { reducedMotion: 'reduce', hint: true }); p = u.p;
  await p.evaluate(() => { window.__moved = []; const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { if (k.some((f) => [f.translate, f.rotate, f.scale].some((v) => v && v !== 'none') || (f.transform && !/^none$|\(0px\)/.test(f.transform) && f.transform !== 'matrix(1, 0, 0, 1, 0, 0)') || /blur\((?!0)/.test(f.filter ?? ''))) window.__moved.push(this.className || this.id); return a.call(this, k, o); }; });
  await p.setInputFiles('#pick', photo); await p.waitForTimeout(150); const busy = await p.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().iterations === Infinity).length); await u.quiet();
  ok('the first photo tells the gesture', /Tieni il dito/.test(await u.pill()), await u.pill());
  await u.group('scanner'); await u.group('presets'); await u.group('base'); await u.tool('grain');
  const moved = await p.evaluate(() => window.__moved); ok('reduced motion: nothing slides', !busy && !moved.length, `${busy} endless, ${moved.join()}`); await p.context().close();

  // ---------- desktop
  u = await open(DESK); p = u.p;
  ok('desktop welcome: no column', !(await u.vis('#u2'))); await p.setInputFiles('#pick', photo); await u.quiet();
  ok('desktop: the column, no render times', await u.vis('#u2') && !(await u.vis('#status')));
  const press = (q) => p.evaluate((q) => { document.querySelector(q).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); return !!document.querySelector('#u2pk')?.getClientRects().length; }, q);
  await p.locator('#u2rec > *').first().click(); await p.waitForTimeout(400); const onPill = await press('#u2pill'); await press('#stage'); await p.waitForTimeout(400); ok("desktop: the message on the photo leaves the films open, the photo closes them", onPill && !(await u.vis('#u2pk')), String(onPill));
  await u.group('transform'); const names = await p.$$eval('#u2 .tilthead label', (e) => e.filter((x) => x.getClientRects().length).map((x) => x.textContent).join()); ok('desktop: every block of Trasforma has its name', names === 'Griglia,Raddrizza,Ritaglia,Bordo,Cornice', names); await u.group('base'); await u.quiet();
  const d0 = await u.val('ev'); await p.locator('#u2 [data-id=ev] .u2range').focus(); await p.keyboard.press('ArrowRight'); await u.quiet(); ok('an arrow moves the slider', same(await u.val('ev'), d0 + 0.1));
  await p.keyboard.press('Control+z'); await u.quiet(); ok('Ctrl+Z', same(await u.val('ev'), d0)); await p.keyboard.press('Control+Shift+Z'); await u.quiet(); ok('Ctrl+Shift+Z', same(await u.val('ev'), d0 + 0.1));
  await u.group('effects'); await p.keyboard.press('Control+z'); await u.quiet(); ok('Ctrl+Z after a click on a tab', same(await u.val('ev'), d0), await u.val('ev')); await u.group('base');
  // fast undos over the turns, with a render running: as many steps as taps
  const size = () => p.evaluate(() => { const v = document.getElementById('view'); return [v.width, v.height].join('x'); }), s0 = await size(); await u.group('transform'); for (let i = 0; i < 2; i++) { await p.click('#rotR'); await u.quiet(); } await u.group('base'); await u.quiet();
  await p.evaluate(async () => { const r = document.querySelector('.u2tool[data-id="vibrance"] .u2range'), w = (t) => new Promise((k) => setTimeout(k, t)); r.value = 60; r.oninput(); r.onchange(); await w(100); for (let i = 0; i < 3; i++) { document.getElementById('u2undo').click(); await w(30); } });
  await p.waitForTimeout(600); await u.quiet(); ok('three fast undos over two turns', await size() === s0 && await u.val('vibrance') === 0 && await p.locator('#u2undo').isDisabled(), `${await size()}, not ${s0}`);
  // Trasforma without a finger: a dial's arrows and wheel, the colour picker, a format by Enter: each an undo step
  await u.group('transform'); await u.quiet(); const state = () => p.evaluate(() => ['tilt', 'borderPct', 'borderColor', 'matRatio', 'frameNo'].map((id) => document.getElementById(id).value).join() + document.getElementById('cropOut').textContent);
  await p.evaluate(() => { for (let i = 0; i < 3; i++) document.getElementById('tiltMore').click(); }); const by = await u.val('tilt'); await p.waitForTimeout(800); await u.quiet(); await p.click('#u2undo'); await u.quiet(); ok('Raddrizza\'s +: a tenth each, one undo for a run', same(by, 0.3) && same(await u.val('tilt'), 0), `${by}, ${await u.val('tilt')}`);
  for (const [name, act] of [['arrows', async () => { await p.focus('#tiltRuler'); await p.keyboard.press('ArrowRight'); }], ['wheel', async () => { await p.hover('#borderRuler'); await p.mouse.wheel(0, -100); }], ['colour picker', () => p.locator('#borderSwatches .u2pick input[type=color]').evaluate((e) => { e.value = '#336699'; e.dispatchEvent(new Event('input')); })], ['the format of the Bordo', () => p.selectOption('#matRatio', '0.8')], ['the frame number', async () => { await p.click('#frameChips [data-f="3"]'); await p.waitForTimeout(700); await p.selectOption('#frameNo', '7'); }], ['Enter on a format', async () => { await p.focus('[data-crop-format="2"]'); await p.keyboard.press('Enter'); }]]) {
    const was = await state(); await act(); await p.waitForTimeout(700); const now = await state(), step = await p.locator('#u2undo').isEnabled(); if (step) await p.click('#u2undo'); await p.waitForTimeout(150); ok(`undo after ${name}`, step && now !== was && await state() === was, `${was} > ${now} > ${await state()}`);
  }
  await u.group('base'); await u.quiet();
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.down('o'); await p.waitForTimeout(50); ok('O shows the original', await u.vis('#badge')); await p.keyboard.up('o'); await p.waitForTimeout(50); ok('until it is let go (desktop)', !(await u.vis('#badge')));
  await p.click('#u2menu'); await p.waitForTimeout(260); await p.keyboard.press('Escape'); await p.waitForTimeout(260); ok('Escape closes a sheet', !(await u.vis('.u2modal')));
  const file = p.waitForEvent('download').catch(() => null); await p.click('#u2export'); await p.waitForTimeout(260); await p.click('#u2ig'); ok('Instagram downloads', /_ig.*\.jpg$/.test((await file)?.suggestedFilename() ?? ''));
  await p.waitForTimeout(1300); ok('and the sheet closes', !(await u.vis('.u2modal')));
  const two = require('fs').readFileSync(photo); await p.setInputFiles('#pick', [1, 2].map((n) => ({ name: `foto${n}.jpg`, mimeType: 'image/jpeg', buffer: two }))); await p.waitForTimeout(800);
  const pics = () => p.evaluate(() => [...document.querySelectorAll('#lbstrip .lbc:not(.cur) img')].map((i) => i.getAttribute('src'))), redone = (was) => p.waitForFunction((was) => { const c = [...document.querySelectorAll('#lbstrip .lbc.look:not(.cur) img')].map((i) => i.getAttribute('src')); return c.length === 2 && c.every((x) => !was.includes(x)); }, was, { timeout: 20000 }).then(() => true, () => false);
  ok('more photos: all on the sheet beside the photo', await u.vis('#lbstrip') && !(await u.vis('#lbgrid')) && await p.locator('#lbstrip .lbc').count() === 3 && /^3 foto$/.test(await p.textContent('#lball')) && /3$/.test(await p.textContent('#u2export')), await p.locator('#lbstrip .lbc').count());
  ok('the ones never opened are developed as they would open', await redone([])); { const was = await pics(); await p.evaluate(() => { const e = document.getElementById('stock'); e.value = 'kodak_portra_400'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await u.quiet(); ok('and follow the film', await redone(was)); await p.click('#u2undo'); await u.quiet(); }
  await p.click('#lball'); await p.waitForTimeout(1200); ok('the title opens the Libreria', await u.vis('#lbgrid') && await p.locator('#lbgrid .lbc').count() === 3);
  await p.click('#lbseg [data-v=dev]'); await p.waitForTimeout(400); const cur = () => p.evaluate(() => document.querySelector('#lbstrip .cur')?.title), c0a = await cur(); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(400); await u.quiet().catch(() => {}); ok('an arrow after a click on Sviluppo: the photo before', await cur() !== c0a, await cur()); await p.waitForTimeout(600);
  // Usa queste correzioni per tutte, and its Annulla: the other photos take the look, their exposure stays theirs
  await u.group('base'); await u.quiet(); await p.locator('#u2 [data-id=vibrance] .u2range').focus(); await p.keyboard.press('ArrowRight'); await u.quiet(); await p.waitForTimeout(1500); const vib = await u.val('vibrance');   // its cell follows its render
  const marked = () => p.locator('#lbstrip .lbc.ed').count(), before = await marked();
  await p.click('#u2forlook'); await p.waitForTimeout(400); ok('for all: every other photo is marked', await marked() === 3, await marked());
  await p.click('#u2pill button'); await p.waitForTimeout(300); ok('and its Annulla takes it back', before < 3 && await marked() === before, `${await marked()}, not ${before}`);
  await p.click('#u2forlook'); await p.waitForTimeout(300); await p.locator('#lbcap button:enabled').first().click(); await p.waitForTimeout(500); await u.quiet().catch(() => {}); ok('the next photo opens with it', vib > 0 && same(await u.val('vibrance'), vib), `${await u.val('vibrance')}, not ${vib}`); await p.waitForTimeout(600);
  await p.reload(); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent)); await p.waitForTimeout(600); ok('the Libreria after a reload', await p.locator('#lbgrid .lbc').count() === 3);

  await browser.close();
  ok('page errors', !errs.length, errs.join(' | '));
  console.log(`ui: ${bad ? `${bad} problem(s)` : 'OK'} (${done} checks, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('ui: ERR ' + (e?.stack || e)); process.exit(2); });
