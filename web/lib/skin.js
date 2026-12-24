// The look of UI 2 (Provino, user 2026-12-24): every colour, corner and type size in one place. ui2.js, rollview.js and filmbands.js say what is
// where; this says how it looks. Two tones, one switch (`setTone`): light like the sheet a contact print lies on, dark and neutral around a
// photo being judged (no tint of its own to bias the eye). Text on its ground is 4.5:1 or more in both (computed: scripts/eval/areas/ui.cjs).
import { store } from './util.js';

const TONE_KEY = 'fcf_backdrop';   // 'dark' | 'grey' | 'white': 4.74's backdrops and their stored values, now with the panels
/** The opened photo's ground, one tap each: [id, icon, its name]. Grey: the sRGB middle behind the photo, the panels dark. */
export const TONES = [['dark', 'moon', 'Fondo scuro'], ['grey', 'halfdisc', 'Fondo grigio'], ['white', 'sun', 'Fondo chiaro']];
// 4.74's two-way switch kept its light (grey) choice in fcf_light
export const toneChosen = () => { const t = store.get(TONE_KEY) || (store.get('fcf_light') === '1' ? 'grey' : 'dark'); return TONES.some(([id]) => id === t) ? t : 'dark'; };
export const chooseTone = (id) => { store.set(TONE_KEY, id); };
/** Put tone `id` on the page. The dials are drawn on canvases (ruler.js): they hear of it from the event. */
export function setTone(id) {
  if (document.body.dataset.tone === id) return;
  document.body.dataset.tone = id;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).getPropertyValue('--bg').trim();   // Safari's own bar
  dispatchEvent(new Event('fcf-tone'));
}

/** The frame in hand on a contact sheet: circled in red pencil, as on a real one. */
export const PENCIL = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 130' preserveAspectRatio='none'%3E%3Cpath d='M14 9C40 3 78 4 93 11c5 30 4 80 1 108-22 7-66 7-86 2C2 90 3 36 9 12c10-7 40-9 66-6' fill='none' stroke='%23E23A28' stroke-width='3.6' vector-effect='non-scaling-stroke' stroke-linecap='round'/%3E%3C/svg%3E")`;

const FONT = '-apple-system, "Inter", system-ui, sans-serif';   // the phone's own; Inter where it is installed, as it was drawn
export const SKIN_CSS = `
body.ui2 { --bg: #1C1E20; --fg: #F0F2F1; --muted: #B4B9BD; --soft: #B4B9BD; --key: #2E3235; --accent: #FF9C8E; --line: #44494D; --seg: #2E3235; --segon: #565C61; --card: var(--bg);
  --pri: #F0F2F1; --onpri: #14171A; --off: #878E93; --film: #101213; --veil: rgb(0 0 0 / .55); --chip: rgb(16 18 19 / .8); --r: 6px; color-scheme: dark;
  background: var(--bg); color: var(--fg); font-family: ${FONT}; -webkit-font-smoothing: antialiased; }
body.ui2[data-tone="white"] { --bg: #E6E8E7; --fg: #14171A; --muted: #4E565B; --soft: #4E565B; --key: #FFFFFF; --accent: #C4281A; --line: #C2C8C7; --seg: #D3D7D6; --segon: #FFFFFF;
  --pri: #14171A; --onpri: #FFFFFF; --off: #858C90; --veil: rgb(20 23 26 / .45); color-scheme: light; }
html:has(body.ui2) { background: var(--film); }
/* the home-screen app draws under the status bar, whose clock iOS writes in white: a dark strip there on the light tone */
body.ui2[data-tone="white"]::before { content: ""; position: fixed; z-index: 90; inset: 0 0 auto; height: env(safe-area-inset-top); background: var(--film); }
body.ui2 :is(button, input, select, .btn, .chip) { font-family: inherit; }
body.ui2 :is(button, [role=button], a, label):focus-visible, .u2range:focus-visible, .u2sl input:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: var(--r); }
body.ui2[data-tone="grey"] #stage { background: #808080; }

/* --- header: what opens on the left, the photo's place in the roll in the middle, what goes out on the right */
body.ui2 header { height: 52px; font-family: inherit; } body.ui2 header h1 { font: 650 17px/1.2 ${FONT}; letter-spacing: -.02em; }
body.ui2:not(.u2desk) header { padding: 0 12px 0 4px; } body.u2empty:not(.u2desk) header { padding: 0 4px 0 20px; }
.u2head { gap: 0; } .u2ib { border-radius: var(--r); } .u2ib:disabled { color: var(--off); }
body.ui2:not(.u2desk) .u2head { flex: 1; } body.ui2:not(.u2desk) #u2undo { margin: 0; }
#u2count { flex: 1; min-width: 0; text-align: center; font-size: 16px; font-weight: 650; letter-spacing: -.02em; white-space: nowrap; } body.u2desk #u2count { display: none; }
body.ui2:not(.u2desk) .u2head > * { order: 5; } body.ui2:not(.u2desk) .u2head > :is(#u2open, #u2back) { order: 0; } body.ui2:not(.u2desk) .u2head > :is(#u2undo, #u2redo) { order: 1; } body.ui2:not(.u2desk) #u2count { order: 2; }
body.ui2:not(.u2desk) #u2light { order: 3; } body.ui2:not(.u2desk) #u2menu { order: 4; }
.u2pri { border: 0; background: var(--pri); color: var(--onpri); border-radius: var(--r); height: 44px; padding: 0 16px; margin-left: 4px; font-size: 16px; font-weight: 600; } .u2pri svg { display: none; }
.u2pri:disabled { background: var(--seg); color: var(--off); } .u2pri::after { display: none; }
@media (max-width: 374px) { .u2pri { padding: 0 11px; font-size: 15px; } #u2count { font-size: 14px; } }

/* --- the panel of the opened photo, under it: the film's line, the tool in hand, the strip of them all */
body.ui2 #u2 { background: var(--bg); border: 0; position: relative; z-index: 7; }
body.ui2:not(.u2desk) #u2 { padding-bottom: max(6px, calc(env(safe-area-inset-bottom) - 8px)); }
.u2lb { display: flex; align-items: center; height: 44px; padding: 0 4px; } body.u2desk .u2lb { display: none; }
.u2look { position: relative; flex: 1; min-width: 0; height: 44px; border: 0; background: none; color: var(--fg); display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 15.5px; font-weight: 600; letter-spacing: -.01em; }
.u2look span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .u2look i { flex: none; width: 14px; height: 20px; border-radius: 2px; background: var(--label); } .u2look svg { flex: none; width: 16px; height: 16px; }
.u2lb .u2ib { flex: none; } #u2prev, #u2next { display: none; } body.u2many :is(#u2prev, #u2next) { display: grid; }
.u2slot { height: 116px; } .u2page { padding-top: 0; }
.u2name { font-size: 16px; font-weight: 650; letter-spacing: -.01em; } .u2val { font-family: ui-monospace, "JetBrains Mono", Menlo, monospace; font-weight: 600; }
/* a tool: its name (a tap says what it does), its own button, the value (a tap: fine adjustment), Azzera; under them its scale between one step
   back and one on. Every part keeps its place whatever the tool */
body.ui2:not(.u2desk) .u2row { padding: 0 12px; grid-template-columns: minmax(0, 1fr) auto auto auto; grid-template-areas: "name auto val rst" "track track track track"; grid-template-rows: 48px 56px; column-gap: 6px; }
body.ui2:not(.u2desk) .u2row::before { inset: 48px 12px 12px; border-radius: var(--r); background: var(--key); opacity: 1; }
body.ui2:not(.u2desk) .u2row .u2name { font-size: 16px; line-height: 1.12; -webkit-line-clamp: 2; padding-left: 2px; justify-self: start; max-width: calc(100% - 24px); }
.u2ask { grid-area: name; justify-self: stretch; height: 44px; justify-content: flex-end; color: var(--muted); } .u2ask svg { width: 17px; height: 17px; } .u2ask span { display: none; }
body.ui2:not(.u2desk) .u2row .u2val { width: auto; min-width: 58px; font-size: 16px; min-height: 44px; display: flex; align-items: center; justify-content: flex-end; white-space: nowrap; cursor: pointer; color: var(--fg); } body.ui2:not(.u2desk) .u2row.mod .u2val { color: var(--accent); }
.u2auto, .u2sauto { background: none; box-shadow: inset 0 0 0 1.5px var(--fg); color: var(--fg); border-radius: 10px; font-size: 14.5px; }
body.ui2:not(.u2desk) .u2auto { width: auto; max-width: none; padding: 0 12px; } .u2auto:disabled { color: var(--off); box-shadow: inset 0 0 0 1.5px var(--line); }
.u2sauto[aria-pressed="true"] { background: var(--pri) padding-box; color: var(--onpri); }
body.ui2:not(.u2desk) .u2row .u2reset { width: 72px; font-size: 14px; gap: 4px; justify-content: flex-end; color: var(--muted); }
body.ui2:not(.u2desk) .u2row .u2step { position: absolute; top: 48px; left: 12px; width: 48px; height: 56px; background: none; border-radius: var(--r); color: var(--fg); } body.ui2:not(.u2desk) .u2row .u2step[data-step="1"] { left: auto; right: 12px; }
.u2step svg { width: 22px; height: 22px; } .u2step:active { background: var(--seg); } .u2step:disabled { color: var(--off); }
body.ui2:not(.u2desk) .u2row .u2track { height: 56px; margin: 0 48px; }
/* the scale: a tick every so many steps, longer where it is numbered, the film's own value the strong one; the red mark is the value */
body.ui2:not(.u2desk) .u2track::before, body.ui2:not(.u2desk) :is(.u2fill, .u2zero) { display: none; }
.u2ticks { position: absolute; inset: 0 14px; pointer-events: none; } body.u2desk .u2ticks { display: none; }
.u2ticks i { position: absolute; left: calc(var(--at) * 100%); top: 8px; width: 1.5px; height: 9px; margin-left: -.75px; background: var(--muted); opacity: .75; } .u2ticks .mj { height: 13px; opacity: 1; } .u2ticks .df { width: 3px; margin-left: -1.5px; height: 16px; background: var(--fg); opacity: 1; }
.u2ticks em { position: absolute; left: 50%; top: 28px; transform: translateX(-50%); font: 500 12px/1 ${FONT}; color: var(--muted); white-space: nowrap; }
body.ui2:not(.u2desk) .u2row .u2range { height: 56px; } body.ui2:not(.u2desk) .u2row .u2range::-webkit-slider-runnable-track { height: 56px; }
body.ui2:not(.u2desk) .u2row .u2range::-webkit-slider-thumb { height: 56px; margin: 0; border-radius: 0; box-shadow: none; background: linear-gradient(var(--accent) 0 0) 50% 5px / 3.5px 19px no-repeat; }
/* the strip: five and a half, that one fading away: there are more; Tutti stays */
.u2dock { flex: none; display: flex; height: 58px; padding: 0 6px; } body.u2desk .u2dock { display: none; }
.u2dock .u2tools { flex: 1; min-width: 0; gap: 0; padding: 0 18px 0 0; scroll-padding: 0; -webkit-mask: linear-gradient(90deg, #000 calc(100% - 30px), transparent); overscroll-behavior-x: contain; }
.u2dock .u2t { flex: 0 0 calc(100% / 5.55); min-width: 0; height: 58px; padding: 8px 0 0; gap: 5px; font: 500 12px/1.2 ${FONT}; letter-spacing: -.02em; color: var(--muted); border-radius: 0; background: none; }
.u2dock .u2t svg { width: 23px; height: 23px; } .u2dock .u2t.on { color: var(--fg); font-weight: 650; background: none; } .u2dock .u2t.on::before { content: ""; position: absolute; top: 1px; left: calc(50% - 12px); width: 24px; height: 2.5px; border-radius: 2px; background: var(--fg); }
.u2t .v { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
#u2all { flex: none; width: 56px; height: 58px; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 8px 0 0; border: 0; background: none; color: var(--fg); font: 600 12px/1.2 ${FONT}; } #u2all svg { width: 23px; height: 23px; }
@media (max-width: 374px) { .u2dock .u2t { font-size: 11px; } }
body.ui2:not(.u2desk) .u2nav { display: none; }
/* fine adjustment: the same tool, its value large, the scale the whole width; what was the strip says two more things */
.u2finebar { display: none; gap: 10px; padding: 3px 12px; height: 58px; } .u2finebar button { flex: 1; }
.u2fback { display: none; }
body.u2fine:not(.u2desk) :is(.u2lb, .u2dock) { display: none; } body.u2fine:not(.u2desk) .u2finebar { display: flex; } body.u2fine:not(.u2desk) .u2slot { height: 160px; } body.u2fine .u2tool { height: 160px; }
body.u2fine:not(.u2desk) .u2row { grid-template-columns: 40px minmax(0, 1fr) auto auto; grid-template-areas: "back name auto rst" "val val val val" "track track track track"; grid-template-rows: 48px 50px 54px; }
body.u2fine:not(.u2desk) .u2row .u2fback { display: grid; place-items: center; grid-area: back; width: 44px; height: 44px; margin-left: -8px; border: 0; background: none; color: var(--fg); padding: 0; } .u2fback svg { width: 22px; height: 22px; }
body.u2fine:not(.u2desk) .u2row::before { inset: 48px 12px 8px; }
body.u2fine:not(.u2desk) .u2row .u2val { justify-content: center; font: 650 27px/1 ${FONT}; letter-spacing: -.03em; padding: 0 64px; } body.u2fine:not(.u2desk) .u2row .u2step { height: 50px; width: 64px; }
body.u2fine:not(.u2desk) .u2row .u2track { margin: 0 14px; height: 54px; }
.u2sec { height: 44px; border: 1.5px solid var(--fg); border-radius: var(--r); background: none; color: var(--fg); font: 600 15px ${FONT}; padding: 0 14px; display: flex; align-items: center; justify-content: center; gap: 7px; white-space: nowrap; } .u2sec svg { width: 20px; height: 20px; flex: none; }
.u2sec[aria-pressed="true"] { background: var(--pri); color: var(--onpri); border-color: var(--pri); } .u2sec:disabled { color: var(--off); border-color: var(--line); }

/* --- over the photo */
body.ui2 .chip, .u2float { border: 0; border-radius: var(--r); background: var(--chip); color: #F0F2F1; } body.ui2 #zoomLabel { color: #C9CED1; } body.ui2 .chip { font-weight: 600; font-size: 14px; }
body.ui2 #tools { bottom: calc(var(--pb, 0px) + 8px); right: calc(var(--pr, 0px) + 8px); } body.ui2:not(.u2desk) #u2mascot { bottom: 0; left: 12px; }
body.ui2:not(.u2desk) #histo, body.ui2:not(.u2desk) #u2hist { top: calc(var(--pt, 0px) + 8px); right: calc(var(--pr, 0px) + 8px); } body.ui2:not(.u2desk) #histo { background: var(--chip); border-radius: var(--r); filter: brightness(.85); }
body.ui2 #badge { top: 14px; background: var(--film); color: #F0F2F1; border-radius: 4px; padding: 8px 13px; font-size: 14px; }
#u2pill { background: var(--film); color: #F0F2F1; border: 0; border-radius: var(--r); font-family: inherit; box-shadow: none; } #u2pill.stay { box-shadow: 0 0 0 1.5px #F0F2F1; } #u2pill i { background: #FF6B5B; } #u2pill button { color: #fff; font-family: inherit; text-decoration: underline; text-underline-offset: 3px; }

/* --- Trasforma's blocks, segments, swatches, menus */
.u2tr { padding: 0 12px; } .u2tr .tilthead label { font-size: 16px; font-weight: 650; } .u2tr .iconbtn { box-shadow: inset 0 0 0 1.5px var(--line); } .u2tr .iconbtn:active { background-color: var(--seg); }
.u2tr :is(#tiltRuler, #borderRuler, #neroRuler, #filedRuler) { background: var(--key); border-radius: var(--r); } .u2tr #tiltRuler { height: 56px; margin-top: 4px; }
.u2tr output, .u2tr .tilthead output:is(#tiltOut, #cropOut, #frameOut) { color: var(--fg); font-family: inherit; font-size: 14px; font-weight: 600; } .u2tr output.on { color: var(--accent) !important; }
.u2seg { background: var(--seg); border-radius: var(--r); } .u2seg button { color: var(--fg); border-radius: 4px; font: 550 14.5px ${FONT}; } .u2seg button.on { background: var(--segon); color: var(--fg); font-weight: 650; }
.u2sws :is(button, .u2pick) { box-shadow: inset 0 0 0 1.5px var(--line); } .u2sws button.on { outline-color: var(--fg); }
.u2tr .u2menu, #printAll { background-color: var(--seg) !important; color: var(--fg); border-radius: 9px; font: 550 13px/1.1 ${FONT}; } .u2menu.on { color: var(--accent); } #printAll[aria-pressed="true"] { background-color: var(--pri) !important; color: var(--onpri); }
.u2tr #cropLock[aria-pressed="true"] { box-shadow: inset 0 0 0 1.5px var(--accent); } .u2say { color: var(--muted); }

/* --- sheets: the header is the title, one main action */
.u2scrim { background: var(--veil); } .u2sheet { background: var(--bg); border: 0; border-radius: 14px 14px 0 0; color: var(--fg); } .u2hdl { background: var(--line); } .u2sheet h2 { font-size: 21px; font-weight: 650; letter-spacing: -.02em; } .u2x { color: var(--fg); }
.u2go { background: var(--key); border: 1.5px solid transparent; border-radius: var(--r); color: var(--fg); } .u2go b { font-weight: 650; } .u2go i { opacity: 1; color: var(--muted); }
.u2gopri { background: var(--pri); color: var(--onpri); } .u2gopri i { color: inherit; } .u2go:disabled { opacity: 1; color: var(--off); } .u2go:disabled i { color: var(--off); }
.u2sl { border-color: var(--line); } .u2sl .u2val { color: var(--fg); } .u2sl .u2track::before { background: var(--line); } .u2sl .u2fill { background: var(--fg); } .u2track input:not(.u2range)::-webkit-slider-thumb { box-shadow: 0 0 0 2px #14171A; }
body.ui2:not(.u2desk) .u2sl .u2track::before, body.ui2:not(.u2desk) .u2sl .u2fill { display: block; }
.u2bar { background: var(--seg); height: 6px; } .u2bar i { background: var(--fg); } .u2credits a { color: inherit; }

/* --- the welcome */
body.ui2 #empty { color: var(--muted); gap: 12px; } #empty h2 { font-size: 27px !important; font-weight: 650 !important; letter-spacing: -.03em !important; }
#empty #helloFilm { flex: 0 1 252px; min-height: 182px; /* two bands, the chosen one and a cut one: the list goes on */ width: 100%; max-width: 452px; margin: 4px 0; } @media (min-width: 484px) { #empty #helloFilm { border-radius: var(--r); } }
@media (max-height: 720px) { #empty > img { width: 64px; height: 64px; } }
body.ui2 #empty .btn { width: min(calc(100% - 32px), 420px); min-height: 52px; border-radius: var(--r); background: var(--pri); color: var(--onpri); font: 600 17px ${FONT}; padding: 0 20px; } body.ui2 #empty .btn.ghost { background: none; color: var(--fg); border: 1.5px solid var(--fg); }
:is(#helloResume, #helloDone):not([hidden]) { width: min(calc(100% - 32px), 420px); } #helloResume img { border-radius: 4px; }
.btn { border-radius: var(--r); } .btn.ghost { border-color: var(--line); } body.ui2 #logPanel { background: var(--bg); } body.ui2 #logPanel pre { background: var(--key); } body.ui2 #logPanel .btn { background: var(--pri); color: var(--onpri); border-radius: var(--r); } body.ui2 #logPanel .btn.ghost { background: none; color: var(--fg); border: 1.5px solid var(--fg); }
.tip { background: var(--film) !important; color: #F0F2F1 !important; border: 0 !important; border-radius: var(--r) !important; font-size: 14px !important; }
/* every control on one sheet: name over value, four to a row */
.u2allsheet .u2sheet { max-height: calc(100dvh - 24px); } .u2allsheet h3 { display: flex; align-items: center; justify-content: space-between; min-height: 34px; margin: 8px 0 4px; font-size: 15px; font-weight: 650; }
.u2allsheet .u2sauto { height: 44px; margin: -5px 0; } .u2cells { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; }
.u2cell { height: 54px; padding: 0 8px; border: 0; border-radius: var(--r); background: var(--key); color: var(--fg); text-align: left; overflow: hidden; }
.u2cell :is(small, b) { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: -.02em; } .u2cell small { font-size: 12.5px; color: var(--muted); } .u2cell b { font-size: 14.5px; font-weight: 650; margin-top: 2px; } .u2cell[data-go=stock]:first-child:has(+ [data-go=presets]) { grid-column: span 2; } .u2cell.mod b { color: var(--accent); }
#u2allreset { width: 100%; margin-top: 14px; }
/* --- the desktop: the header with the film and the scanner, the photos on the left (library.js), the photo, the controls as a list */
#u2rec { display: none; } body.u2desk header { height: 68px; padding: 0 16px; gap: 0; } body.u2desk header h1 { flex: none; } body.u2desk .u2head { gap: 4px; margin-left: auto; }
body.u2desk:not(.u2empty) #u2rec { display: flex; width: 340px; margin-left: 20px; } body.u2desk.lbon #u2rec { display: flex; width: 340px; margin-left: 12px; } body.u2desk.lblib #u2rec { display: none; }
.u2rec { border-radius: var(--r); overflow: hidden; } .u2rec button { flex: 1; min-width: 0; height: 52px; border: 0; background: var(--key); color: var(--fg); display: flex; align-items: center; gap: 8px; padding: 0 12px; text-align: left; cursor: pointer; }
.u2rec button:first-child { background: var(--label); color: #14110F; } .u2rec span { flex: 1; min-width: 0; } .u2rec small { display: block; font-size: 12.5px; } .u2rec b { display: block; font-size: 16px; font-weight: 650; letter-spacing: -.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .u2rec svg { flex: none; width: 18px; height: 18px; } .u2rec button:last-child small { color: var(--muted); }
body.u2desk .u2pri { margin-left: 8px; } body.u2desk #u2movie[aria-pressed="true"] { color: var(--accent); }
body.u2desk #u2 { border: 0; padding: 0 0 8px; } body.u2desk #histo { margin: 0 16px 6px; height: 92px; background: var(--film); border-radius: var(--r); }
body.u2desk .u2nav { padding: 0 8px; border-color: var(--line); } body.u2desk .u2nav button { flex: 1 1 auto; height: 44px; padding: 0 4px; font-size: 14.5px; letter-spacing: -.01em; cursor: pointer; } body.u2desk .u2nav button { justify-content: center; } body.u2desk .u2nav svg { display: none; }
body.u2desk .u2nav button.on { color: var(--fg); font-weight: 650; box-shadow: inset 0 -3px var(--fg); }
.u2list .u2tool { border: 0; } .u2list .u2row { padding: 6px 16px; min-height: 48px; grid-template-columns: 96px minmax(0, 1fr) auto 24px; } .u2list .u2name { font-size: 14px; color: var(--fg); } .u2list .u2tool.mod .u2name { font-weight: 650; }
.u2list .u2val { font: 600 14px ${FONT}; color: var(--fg); pointer-events: none; } .u2list .u2tool.mod .u2val { color: var(--accent); } .u2list .u2track::before { background: var(--off); } .u2list .u2fill { background: var(--accent); } .u2list .u2zero { background: var(--fg); }
.u2list .u2track input::-webkit-slider-thumb { background: var(--bg); border: 2.5px solid var(--fg); box-shadow: none; } .u2list .u2auto { height: 28px; box-shadow: inset 0 0 0 1.5px var(--fg); border-radius: var(--r); }
.u2list .u2reset { width: 24px; height: 28px; justify-content: center; } .u2list .u2tool[data-id=scan] { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 8px; } .u2list .u2tool[data-id=scan] .u2top { display: none; } .u2list .u2tool[data-id=scan] .u2sayrow { display: contents; } .u2list .u2tool[data-id=scan] .u2sauto { grid-row: 1; grid-column: 2; height: 50px; border-width: 0; border-radius: var(--r); margin: 8px 0 10px; } .u2list .u2tool[data-id=scan] .u2say { grid-column: 1 / -1; margin: 0 2px 8px; }
body.u2desk .u2sheet { border: 0; border-radius: 12px; } body.u2desk .u2page { scrollbar-color: var(--off) transparent; }
/* on its side: the panel is a column, what is left of it stays empty under the strip */
body.u2side .u2slot { flex: none; height: 116px; } body.ui2.u2side #u2 { border-left: 1px solid var(--line); }
`;
