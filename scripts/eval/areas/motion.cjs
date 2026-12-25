// Area check: the transitions (web/lib/motion.js, picture.js), driven on the phone, the desktop and with reduced motion. What moves is only
// what the compositor moves; every motion ends at rest with nothing left on the element; one interrupted goes on from where it was seen; a
// tap meanwhile is taken; nothing is laid out while it runs. Not timed by the wall: a motion is paused at a moment and looked at there, so
// SwiftShader's slow frames do not matter.
//   node scripts/eval/areas/motion.cjs <baseUrl> <photo> [--numbers]   (--numbers: the main thread's work in each transition)
const { chromium } = (() => { for (const m of ['playwright', '/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright not found'); })();
const [baseUrl, photo, numbers] = process.argv.slice(2);
const PHONE = { viewport: { width: 393, height: 659 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, DESK = { viewport: { width: 1280, height: 800 } };
const JUMP_PX = 3;      // what an interruption may move at once (rounding, a slightly different shape), not seen as a jump (a choice)
const MID_MS = 60;      // into a motion: on its way, far from both ends
const LAYOUTS = 3;      // layouts a whole transition may cost after it has started: what leaves is taken away, a message is said (a choice)
const PEEKS_MS = 6000;   // the first previews of the films, on this container's software GPU (~0.3 s each, measured)
let bad = 0, done = 0;
const ok = (name, pass, seen = '') => { done++; if (!pass) { bad++; console.log(`  ${name}${seen === '' ? '' : `: ${seen}`}`); } };

// --- in the page
/** Every animation and CSS transition from now on: what it moves; and helpers. */
const watch = () => {
  const M = window.M = { props: {}, els: new Set(), $: (s) => document.querySelector(s) };
  const note = (el, props) => { for (const p of props) (M.props[p] ??= new Set()).add(el.id || String(el.className).split(' ')[0] || el.tagName); };
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (k, o) { note(this, k.flatMap(Object.keys)); M.els.add(this); return animate.call(this, k, o); };
  document.addEventListener('transitionrun', (e) => note(e.target, [e.propertyName]), true);
  M.finite = () => document.getAnimations().filter((a) => a.effect.getComputedTiming().iterations !== Infinity);
  /** All that moves, stopped `t` ms after its start. */
  M.at = (t) => { const l = M.finite(); for (const a of l) { a.pause(); a.currentTime = Math.min(t, a.effect.getComputedTiming().endTime - 0.01); } return l.length; };
  M.box = (e) => { const r = (typeof e === 'string' ? M.$(e) : e).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  M.apart = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
  M.end = () => { for (const a of M.finite()) a.finish(); };
  /** What a motion has left behind. */
  M.left = () => {
    const out = M.finite().map((a) => `moving: ${a.effect.target?.id || a.effect.target?.className}`);
    for (const e of M.els) if (e.isConnected) {
      const s = e.style, c = getComputedStyle(e);
      if (s.translate || s.rotate || s.scale && e.id !== 'u2bar' || s.opacity || s.clipPath || s.willChange || s.pointerEvents) out.push(`style on ${e.id || e.className}: ${e.getAttribute('style')}`);
      if (c.willChange !== 'auto' || c.translate !== 'none') out.push(`${e.id || e.className}: ${c.willChange} ${c.translate}`);
    }
    for (const e of document.querySelectorAll('.m-out, .u2out, .m-glow, .waiting')) out.push(`still there: ${e.className}`);
    if (!M.$('#was').hidden) out.push('the copy of the photo');
    return out;
  };
};

(async () => {
  const t0 = Date.now(), browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--use-angle=swiftshader'] }), errs = [];
  const open = async (view, opts = {}) => {
    const p = await (await browser.newContext({ ...view, ...opts })).newPage(); p.setDefaultTimeout(30000);
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => localStorage.setItem('fcf_hint', '1'));   // the first photo's hint would lie over what is tapped
    await p.addInitScript(watch);
    await p.goto(`${baseUrl}?preview=256`); await p.waitForFunction(() => /^Pronto/.test(document.getElementById('status').textContent));
    const cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable');
    const rest = () => p.waitForFunction(() => !M.left().length, null, { timeout: 5000 }).then(() => '', () => p.evaluate(() => M.left().join('; ')));
    return {
      p, rest,
      quiet: async () => { for (let n = 0; n < 2;) { await p.waitForTimeout(120); n = await p.evaluate(() => localStorage.getItem('fcf_busy') === null && !document.getElementById('export').disabled) ? n + 1 : 0; } },
      touch: (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) }),
      layouts: async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])),
    };
  };
  /** Interrupted `at` ms in by `then` (in the page, all in one task): how far `what` (gives the box looked at) jumps. */
  const jump = (p, what, then, at = MID_MS) => p.evaluate(({ what, then, at }) => {
    const box = new Function(`return ${what}`), n = M.at(at), a = box(); new Function(then)(); return n ? M.apart(a, box()) : `nothing moved, ${n}`;
  }, { what, then, at });
  const still = (name, j) => ok(name, typeof j === 'number' && j <= JUMP_PX, typeof j === 'number' ? `${j.toFixed(1)} px at once` : j);

  // ---------- phone
  let u = await open(PHONE), { p } = u, r;
  await p.setInputFiles('#pick', photo); await p.waitForFunction(() => !document.getElementById('tools').hidden);
  await u.quiet(); ok('a photo opened: at rest', !(r = await u.rest()), r);
  ok('it develops: the source fades out over the developed one', await p.evaluate(() => M.props.opacity?.has('was')));
  ok('the welcome has gone', await p.evaluate(() => getComputedStyle(M.$('#empty')).display === 'none'));

  // tools: one in the middle of another, five at once
  const TOOL = { base: 'ev', scanner: 'vibrance', effects: 'texture', transform: 'grid', more: 'vignette' };   // one of each group, all on one strip
  const tab = (g) => `M.$('.u2t[data-t=${TOOL[g]}]').click()`, live = `M.box([...document.querySelectorAll('.u2page')].find((e) => e.contains(window.pane)) ?? window.pane)`;
  await p.evaluate((t) => { new Function(t)(); window.pane = M.$('.u2page:not(.u2out)'); }, tab('scanner'));
  still('a tab changed during a slide', await jump(p, live, tab('effects')));
  ok('…: at rest', !(r = await u.rest()), r);
  await p.evaluate((ts) => ts.forEach((t) => new Function(t)()), ['base', 'scanner', 'effects', 'more', 'base'].map(tab));
  ok('five tabs at once: at rest', !(r = await u.rest()), r);
  ok('five tabs at once: the last one, alone', await p.evaluate(() => document.querySelectorAll('.u2page').length === 1 && M.$('.u2t.on').dataset.t === 'ev' && !!M.$('.u2tool[data-id=ev]')));
  await p.evaluate(() => { M.$('.u2t[data-t=grain]').click(); window.pane = M.$('.u2page:not(.u2out) .u2tool'); });
  still('a tool changed during a slide', await jump(p, 'M.box(window.pane)', `M.$('.u2t[data-t=temp]').click()`));
  // a tap on what is still sliding in is taken: real touches, nothing waited for
  await p.evaluate(() => M.$('.u2t[data-t=ev]').click()); await p.evaluate(() => M.at(110));
  const ev0 = await p.evaluate(() => +M.$('#ev').value), plus = await p.evaluate(() => M.box('.u2tool:not(.u2out) [data-step="1"]'));
  await p.touchscreen.tap((plus[0] + plus[2]) / 2, (plus[1] + plus[3]) / 2);
  ok('a tap on a pane still coming in', await p.evaluate(() => +M.$('#ev').value) > ev0);
  await p.evaluate(() => M.end()); ok('tools: at rest', !(r = await u.rest()), r); await u.quiet();

  // the bands: the picker comes up under the photo; a band tapped while it still does is taken; closed at once and opened again
  const W = '#u2pk [data-page=films]';
  const wheel = () => p.evaluate((W) => { const l = [...document.querySelectorAll(`${W} .u2band`)], f = M.box(W), mid = (f[1] + f[3]) / 2; return { film: M.$('#stock').value, open: l.filter((x) => +x.style.getPropertyValue('--w') > 0.5).map((x) => x.dataset.film).join(), middle: l.find((x) => { const r = x.parentElement.getBoundingClientRect(); return r.top <= mid && r.bottom > mid; })?.dataset.film, tab: M.$('.u2pkbar .on')?.dataset.tab, over: document.querySelectorAll('#peek canvas').length, status: M.$('#status').textContent, x: (f[0] + f[2]) / 2, y: f[3] - 30 }; }, W);
  const say = (s) => `${s.film}, open ${s.open}, middle ${s.middle}, ${s.tab}, over ${s.over}`;
  await p.evaluate(() => { M.$('#u2look').click(); M.at(100); }); const w0 = await wheel(); await u.touch('touchStart', [100, w0.y]); await u.touch('touchEnd');
  const taken = await p.evaluate(() => M.$('#stock').value); ok('a band tapped while the bands come up', taken !== w0.film, taken);
  await p.evaluate(() => { M.$('#u2pkdone').click(); M.$('#u2look').click(); M.$('#u2pkdone').click(); M.$('#u2look').click(); }); await p.evaluate(() => M.end()); await u.quiet(); ok('bands: at rest', !(r = await u.rest()), r);
  const w1 = await wheel(); ok('the chosen one open in the middle', w1.open === w1.film && w1.middle === w1.film, say(w1));
  ok('the photo has the more of the screen, large', await p.evaluate(() => { const s = M.box('#stage'), v = M.box('#view'); return s[3] - s[1] > innerHeight * 0.45 && (v[2] - v[0] > innerWidth * 0.9 || v[3] - v[1] > (s[3] - s[1]) * 0.8); }));
  // the wheel turned by a finger: the photo as each film leaves it, nothing chosen or rendered whole until it stops; the maker follows
  await p.waitForFunction(() => !document.querySelector('#status').textContent.startsWith('Sviluppo')); await p.waitForTimeout(PEEKS_MS); const w2 = await wheel();
  await u.touch('touchStart', [w2.x, w2.y]); for (let i = 1; i <= 20; i++) { await u.touch('touchMove', [w2.x, w2.y - 9 * i]); await p.waitForTimeout(16); } await p.waitForTimeout(500); const w3 = await wheel();
  ok('a finger turns the bands: the photo as the one in the middle, and chooses nothing', w3.open !== w2.open && w3.over === 1 && w3.film === w2.film && w3.status === w2.status, say(w3));
  await u.touch('touchEnd'); await p.waitForTimeout(700); await u.quiet(); await p.waitForTimeout(400); const w4 = await wheel();
  ok('let go: the one it stops on is chosen', w4.film === w4.open && w4.film === w4.middle && w4.film !== w2.film && !w4.over, say(w4)); ok('and settles', !(r = await u.rest()), r);
  // turned as fast as a finger can, stopping for a moment now and then (user, 2026-12-25: the page closed): one development at the end, one picture over the photo
  await p.evaluate(() => { window.__chosen = 0; M.$('#stock').addEventListener('change', () => window.__chosen++); window.__most = 0; new MutationObserver(() => { window.__most = Math.max(window.__most, M.$('#peek').children.length); }).observe(M.$('#peek'), { childList: true }); });
  for (let k = 0; k < 16; k++) { const up = k % 4 !== 3, y = up ? w2.y : w2.y - 150; await u.touch('touchStart', [w2.x, y]); for (let i = 1; i <= 4; i++) { await u.touch('touchMove', [w2.x, y + (up ? -1 : 1) * 34 * i]); await p.waitForTimeout(8); } await u.touch('touchEnd'); await p.waitForTimeout(k % 3 ? 40 : 200); }
  const during = await p.evaluate(() => window.__chosen); await p.waitForTimeout(1500); await u.quiet(); await p.waitForTimeout(400); const wf = await wheel(), fast = await p.evaluate(() => [window.__chosen, window.__most]);
  ok('turned fast: nothing developed until it stops, one picture over the photo', during === 0 && fast[0] === 1 && fast[1] <= 1 && wf.film === wf.middle, `${during}, then ${fast.join(', ')}; ${say(wf)}`);
  await p.click('.u2pkbar [data-tab=Fujifilm]'); await p.waitForTimeout(700); await u.quiet(); const w5 = await wheel(); ok('a maker: its first film', w5.film === 'fujifilm_c200' && w5.middle === w5.film && w5.tab === 'Fujifilm', say(w5));
  await p.click('.u2pkbar [data-tab=Altre]'); await p.evaluate(() => M.$('#u2pkdone').click()); ok('Fatto while they turn: the one asked for', (await wheel()).film === 'harman_phoenix_200', (await wheel()).film); await u.quiet();
  // the scanner beside them: by its name, or a finger sideways
  await p.evaluate(() => M.$('#u2look').click()); await u.rest(); await p.waitForTimeout(300);
  const page = () => p.evaluate(() => M.$('.u2pktabs .on').dataset.tab + Math.round(M.$('.u2pklist').scrollLeft / innerWidth)), w6 = await wheel();
  await p.click('.u2pktabs [data-tab=scan]'); await p.waitForTimeout(700); ok('the scanner by its name', await page() === 'scan1', await page()); const chosen = (await wheel()).film;
  for (const [way, to] of [[1, 'films0'], [-1, 'scan1'], [1, 'films0']]) {
    const x = way > 0 ? 60 : 330, y = w6.y - 60; await u.touch('touchStart', [x, y]); for (let i = 1; i <= 12; i++) { await u.touch('touchMove', [x + way * 22 * i, y]); await p.waitForTimeout(16); } await u.touch('touchEnd'); await p.waitForTimeout(900);
    ok('a finger sideways changes page and chooses nothing: ' + to, await page() === to && (await wheel()).film === chosen && await p.evaluate(() => document.getElementById('scanNone').getAttribute('aria-checked')) === 'true', `${await page()}, ${(await wheel()).film}`);
  }
  await p.evaluate(() => M.$('#u2pkdone').click()); ok('the bands away: at rest', !(r = await u.rest()), r);

  // a sheet: open, closed, open; the app under it at once
  await p.evaluate(() => M.$('#u2menu').click());
  const top = `M.box([...document.querySelectorAll('.u2sheet')].pop()).slice(1, 2)`;
  still('a sheet closed while it opens', await jump(p, top, `M.$('.u2x').click()`));
  still('opened again while it closes', await jump(p, top, `M.$('#u2menu').click()`, 50));
  ok('…: one sheet, at rest', !(r = await u.rest()) && await p.evaluate(() => document.querySelectorAll('.u2modal').length === 1 && Math.abs(M.box('.u2sheet')[3] - innerHeight) < 1), r);
  await p.evaluate(() => { M.$('.u2x').click(); M.at(40); });
  const eff = await p.evaluate(() => M.box('.u2t[data-t=grain]')); await p.touchscreen.tap((eff[0] + eff[2]) / 2, (eff[1] + eff[3]) / 2);
  ok('a tap through a sheet that is closing', await p.evaluate(() => M.$('.u2t.on').dataset.t === 'grain')); await p.evaluate(() => M.end()); await u.rest();
  // pulled: let go early it goes back, pushed back up too, a flick closes it
  const pull = async (ys, wait) => {
    const g = await p.evaluate(() => M.box('.u2grab')), y = g[1] + 15; await u.touch('touchStart', [90, y]);
    for (const d of ys) { await u.touch('touchMove', [90, y + d]); if (wait) await p.waitForTimeout(wait); }
    const at = await p.evaluate(() => M.box('.u2sheet')[1]); await p.evaluate(() => addEventListener('pointerup', () => { M.at(0.01); window.after = M.box('.u2sheet')[1]; }, { once: true })); await u.touch('touchEnd');
    return { pulled: at - g[1], jump: Math.abs(await p.evaluate(() => { const a = window.after; for (const x of M.finite()) x.play(); return a; }) - g[1] - ys.at(-1)) };   // from the finger: its last movement may land with the release
  };
  await p.evaluate(() => M.$('#u2menu').click()); await u.rest();
  let q = await pull([15, 30, 45], 60); ok('the sheet follows the finger', Math.abs(q.pulled - 45) < 2, q.pulled); still('let go early', q.jump);
  ok('let go early, it goes back', !(r = await u.rest()) && await p.evaluate(() => !!M.$('.u2modal') && Math.abs(M.box('.u2sheet')[3] - innerHeight) < 1), r);
  q = await pull([60, 120, 160, 120, 80], 25); ok('pushed back up, it stays', !(r = await u.rest()) && await p.evaluate(() => !!M.$('.u2modal')), r);
  q = await pull([12, 28, 50], 0); still('a flick', q.jump); await p.waitForFunction(() => !document.querySelector('.u2modal'), null, { timeout: 3000 }).catch(() => {}); ok('a flick closes it', await p.evaluate(() => !M.$('.u2modal')));

  // the photo: zoomed, back while it zooms, caught by a finger
  await p.evaluate(() => M.$('.u2t[data-t=ev]').click()); await u.rest();
  const fit0 = await p.evaluate(() => M.box('#view'));
  for (let i = 0; i < 2; i++) await p.touchscreen.tap(150, 200);
  ok('a double tap: the photo glides', await p.evaluate(() => M.finite().some((a) => a.effect.target.id === 'wrap')));
  still('Adatta while it zooms', await jump(p, `M.box('#view')`, `M.$('#fit').click()`));
  await p.evaluate(() => M.at(30)); await u.touch('touchStart', [150, 200]); const at0 = await p.evaluate(() => M.box('#view'));
  await u.touch('touchMove', [160, 200]); await u.touch('touchMove', [161, 200]); const at1 = await p.evaluate(() => M.box('#view')); await u.touch('touchEnd');
  ok('a finger takes the photo where it is', Math.abs(at1[0] - at0[0]) < 5 && Math.abs(at1[1] - at0[1]) < JUMP_PX, `${at0.map(Math.round)} ${at1.map(Math.round)}`);
  await p.waitForTimeout(350); await p.evaluate(() => { M.$('#fit').click(); }); ok('zoom: at rest', !(r = await u.rest()), r);
  ok('Adatta: where it was fitted', (await p.evaluate((b) => M.apart(b, M.box('#view')), fit0)) < 1);

  // turned, turned again on the way; the crop opened and applied
  await p.evaluate(() => M.$('.u2t[data-t=grid]').click()); await u.quiet(); await u.rest();
  const size0 = await p.evaluate(() => { const v = M.$('#view'); return [v.width, v.height].join(); });
  await p.evaluate(() => M.$('#rotR').click()); await p.waitForFunction(() => M.finite().some((a) => a.effect.target.id === 'was'));
  ok('a turn: the photo turns', await p.evaluate(() => { M.at(0.01); return Math.abs(parseFloat(getComputedStyle(M.$('#was')).rotate) + 90) < 1; }));
  await p.evaluate(() => { for (const a of M.finite()) a.play(); M.$('#rotR').click(); }); await u.quiet();
  ok('two turns: at rest, upside down', !(r = await u.rest()) && await p.evaluate(() => { const v = M.$('#view'); return [v.width, v.height].join(); }) === size0, r);
  await p.evaluate(() => { M.$('.u2t[data-t=crop]').click(); M.$('#cropFormats button:nth-child(3)').click(); }); await u.quiet(); await u.rest();
  const cut = await p.evaluate(() => M.box('#cropBox')); await p.evaluate(() => M.$('.u2t[data-t=ev]').click());
  await p.waitForFunction(() => { const v = M.$('#view'); return v.width === v.height && M.finite().some((a) => a.effect.target.id === 'wrap'); });
  ok('a crop applied: at rest', !(r = await u.rest()), r); ok('and it filled the screen from its box', await p.evaluate((c) => { const b = M.box('#view'); return b[2] - b[0] > c[2] - c[0] + 20; }, cut));

  // a slider dragged: nothing moves over the photo
  await p.evaluate(() => M.$('.u2t[data-t=ev]').click()); await u.quiet(); await u.rest(); const s = await p.evaluate(() => M.box('.u2tool:not(.u2out) .u2range')), y = (s[1] + s[3]) / 2, x = s[0] + (s[2] - s[0]) / 2;
  await u.touch('touchStart', [x, y]); const seen = []; for (let i = 1; i < 6; i++) { await u.touch('touchMove', [x + 6 * i, y]); await p.waitForTimeout(50); seen.push(...await p.evaluate(() => M.finite().map((a) => a.effect.target.id).filter((id) => /^(was|wrap|cropUI|view)$/.test(id)))); }
  await u.touch('touchEnd'); ok('a slider dragged: the photo has no transition', !seen.length, seen.join()); await u.quiet(); await u.rest();

  // the main thread during a transition: no layout of its own
  const cost = {};
  const measure = async (name, go) => {
    const work = async (f) => { await p.evaluate(f); await p.evaluate(() => new Promise((k) => requestAnimationFrame(() => requestAnimationFrame(k)))); const a = await u.layouts(); await p.waitForTimeout(400); const b = await u.layouts(); return Object.fromEntries(['LayoutCount', 'LayoutDuration', 'RecalcStyleCount', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration'].map((k) => [k, b[k] - a[k]])); };
    cost[name] = await work(go); ok(`${name}: laid out while it moves`, cost[name].LayoutCount <= LAYOUTS, `${cost[name].LayoutCount} times`);
  };
  await measure('a tool of another group', () => M.$('.u2t[data-t=texture]').click()); await measure('a tool', () => M.$('.u2t[data-t=clarity]').click());
  await measure('a sheet opens', () => M.$('#u2menu').click()); await measure('a sheet closes', () => M.$('.u2x').click());
  await measure('the bands come up', () => M.$('#u2look').click()); await p.evaluate(() => M.$('#u2pkdone').click()); await u.rest();
  if (numbers) console.log(JSON.stringify(cost));

  // a roll: a cell grows into the opened photo and the photo goes back into it; each turned back half way
  const file = (n) => ({ name: `f${n}.jpg`, mimeType: 'image/jpeg', buffer: require('fs').readFileSync(photo) }), seenIn = async (id) => p.evaluate((id) => M.finite().some((a) => a.effect.target.id === id), id);
  { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => { M.$('#u2menu').click(); M.$('#u2others').click(); })]); await c.setFiles([1, 2, 3].map(file)); }
  await p.waitForFunction(() => document.querySelectorAll('.u2fr img:not([hidden])').length === 3); await u.quiet(); ok('a roll: at rest', !(r = await u.rest()), r);
  await p.evaluate(() => M.$('#u2openit').click()); ok('opened: the photo grows out of its cell', await seenIn('was') && await p.evaluate(() => { M.at(0.01); const c = M.box('.u2fr.cur .im'), w = M.box('#was'); return w[2] - w[0] < innerWidth * 0.6; }));
  await p.evaluate(() => M.$('#u2back').click()); ok('…back while it does: at rest', !(r = await u.rest()) && await p.locator('#u2roll').isVisible(), r);
  await p.evaluate(() => M.$('#u2openit').click()); await u.rest(); await u.quiet(); await p.evaluate(() => M.$('#u2back').click()); ok('back: the photo goes into its cell', await seenIn('was'));
  { const [w, c] = await p.evaluate(() => { M.at(1e4); return [M.box('#was'), M.box('.u2fr.cur .im')]; }); ok('…and ends on it', Math.abs((w[0] + w[2]) / 2 - (c[0] + c[2]) / 2) < 3 && Math.abs((w[1] + w[3]) / 2 - (c[1] + c[3]) / 2) < 3, `${w.map(Math.round)} on ${c.map(Math.round)}`); }
  await p.evaluate(() => M.end()); ok('…: at rest', !(r = await u.rest()), r);
  await p.evaluate(() => M.$('.u2fr:nth-child(2)').click()); await p.evaluate(() => { M.$('#u2openit').click(); }); await u.quiet(); ok('one opened as it is chosen: at rest', !(r = await u.rest()) && await p.evaluate(() => M.$('#u2count').textContent) === '2 di 3', r);
  await p.evaluate(() => { M.$('#u2next').click(); }); await u.quiet(); ok('the next one: at rest', !(r = await u.rest()) && await p.evaluate(() => M.$('#u2count').textContent) === '3 di 3', r);
  const allowed = new Set(['translate', 'rotate', 'scale', 'opacity', 'transform', 'clipPath', 'clip-path']);
  const wrong = async () => p.evaluate((a) => Object.entries(M.props).filter(([k]) => !a.includes(k)).map(([k, v]) => `${k} (${[...v].join()})`), [...allowed]);
  r = await wrong(); ok('only what the compositor moves', !r.length, r.join('; ')); await p.context().close();

  // ---------- desktop: the Libreria and back, a card
  u = await open(DESK); p = u.p; await p.setInputFiles('#pick', [photo]); await u.quiet(); ok('desktop, a photo: at rest', !(r = await u.rest()), r);
  await p.waitForFunction(() => { const i = document.querySelector('#lbstrip .lbc img, #lbgrid img'); return i || true; }); await p.waitForTimeout(700);   // its thumbnail (library.js: 300 ms after the render)
  await p.keyboard.press('g'); await p.waitForTimeout(500); ok('to the Libreria: at rest', !(r = await u.rest()) && await p.locator('#lbview').isVisible(), r);
  await p.keyboard.press('d'); ok('to Sviluppo: the photo grows out of its cell', await p.evaluate(() => M.finite().some((a) => a.effect.target.id === 'was')));
  await p.keyboard.press('g'); await p.keyboard.press('d'); ok('there and back at once: at rest', !(r = await u.rest()) && !(await p.locator('#lbview').isVisible()), r);
  await p.evaluate(() => M.$('#u2menu').click()); still('the card closed while it opens', await jump(p, top, `M.$('.u2x').click()`)); ok('desktop: at rest', !(r = await u.rest()), r);
  r = await wrong(); ok('desktop: only what the compositor moves', !r.length, r.join('; ')); await p.context().close();

  // ---------- reduced motion: fades only
  u = await open(PHONE, { reducedMotion: 'reduce' }); p = u.p; await p.setInputFiles('#pick', photo); await p.waitForFunction(() => !document.getElementById('tools').hidden); await u.quiet();
  await p.evaluate(() => { M.$('.u2t[data-t=texture]').click(); M.$('.u2t[data-t=ev]').click(); M.$('#u2look').click(); M.$('#u2pk [data-film=kodak_portra_400]').click(); M.$('#u2pkdone').click(); M.$('#u2menu').click(); M.$('.u2x').click(); }); await u.quiet();
  for (let i = 0; i < 2; i++) await p.touchscreen.tap(150, 200); await p.evaluate(() => { M.$('.u2t[data-t=grid]').click(); M.$('#rotR').click(); }); await u.quiet(); ok('reduced motion: at rest', !(r = await u.rest()), r);
  r = await p.evaluate(() => Object.keys(M.props).filter((k) => k !== 'opacity')); ok('reduced motion: nothing moves', !r.length, r.join());

  await browser.close();
  ok('no error on the page', !errs.length, errs.slice(0, 3).join(' | '));
  console.log(`motion: ${bad ? `${bad} problem(s)` : 'ok'} (${done} checks, ${Math.round((Date.now() - t0) / 1000)} s)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('motion: ' + (e?.stack || e)); process.exit(1); });
