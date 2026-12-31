// The look of UI 2 (Provino, user 2026-12-24): every colour, corner and type size in one place. ui2.js, rollview.js and filmbands.js say what is
// where; this says how it looks. Two tones, one switch (`setTone`): light like the sheet a contact print lies on, dark and neutral around a
// photo being judged (no tint of its own to bias the eye). Text on its ground is 4.5:1 or more in both (computed: scripts/eval/areas/ui.cjs).
import { DESK, store } from './util.js';

const TONE_KEY = 'fcf_backdrop';   // 'dark' | 'grey' | 'white': 4.74's backdrops and their stored values, now with the panels
/** The opened photo's ground, one tap each: [id, icon, its name]. Grey: the sRGB middle behind the photo, the panels dark. */
export const TONES = [['dark', 'moon', 'Fondo scuro'], ['grey', 'halfdisc', 'Fondo grigio'], ['white', 'sun', 'Fondo chiaro']];
// 4.74's two-way switch kept its light (grey) choice in fcf_light. Never chosen: as drawn, light on the desktop (D2), dark on the phone (E3d)
export const toneChosen = () => { const t = store.get(TONE_KEY) || (store.get('fcf_light') === '1' ? 'grey' : DESK.matches ? 'white' : 'dark'); return TONES.some(([id]) => id === t) ? t : 'dark'; };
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

// The drawings' two faces (web/data/fonts, OFL), the phone's own until they are there.
const FONT = 'Inter, -apple-system, system-ui, sans-serif', MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';
// 'white' and .u2light: a light screen or sheet whatever the opened photo's ground
const LIGHT = '--bg: #E6E8E7; --fg: #14171A; --muted: #4E565B; --soft: #4E565B; --key: #FFFFFF; --accent: #C4281A; --line: #C2C8C7; --seg: #D3D7D6; --segon: #FFFFFF; --pri: #14171A; --onpri: #FFFFFF; --off: #7B8387; --veil: rgb(20 23 26 / .45); color-scheme: light;';
export const SKIN_CSS = `
@font-face { font-family: Inter; src: url(data/fonts/inter.woff2) format("woff2"); font-weight: 100 900; font-display: swap; }
@font-face { font-family: "JetBrains Mono"; src: url(data/fonts/jetbrains-mono-600.woff2) format("woff2"); font-weight: 600; font-display: swap; }
:root { --sab: env(safe-area-inset-bottom, 0px); }
body.ui2 { --bg: #1C1E20; --fg: #F0F2F1; --muted: #B4B9BD; --soft: #B4B9BD; --key: #2E3235; --accent: #FF9C8E; --line: #44494D; --seg: #2E3235; --segon: #565C61; --card: var(--bg);
  --pri: #F0F2F1; --onpri: #14171A; --off: #7B8387; --film: #101213; --veil: rgb(0 0 0 / .55); --chip: rgb(16 18 19 / .8); --r: 6px; --font: ${FONT}; color-scheme: dark;
  background: var(--bg); color: var(--fg); font-family: ${FONT}; -webkit-font-smoothing: antialiased; }
body.ui2[data-tone="white"], .u2light { ${LIGHT} } .u2light { background: var(--bg); color: var(--fg); }
html:has(body.ui2) { background: var(--film); }
/* the home-screen app draws under the status bar, whose clock iOS writes in white: a dark strip there on the light tone */
body.ui2:is([data-tone="white"], :has(.u2allsheet))::before { content: ""; position: fixed; z-index: 90; inset: 0 0 auto; height: env(safe-area-inset-top); background: var(--film); }
body.ui2 :is(button, input, select, .btn, .chip) { font-family: inherit; }
body.ui2 :is(button, [role=button], a, label):focus-visible, .u2range:focus-visible, .u2sl input:focus-visible { outline: 2px solid var(--fg); outline-offset: 2px; border-radius: var(--r); }
body.u2opening #u2slot { pointer-events: none; }   /* app.js whileOpening */
body.ui2[data-tone="grey"] #stage { background: #808080; }

/* --- header (drawings E1, E3): the sheet, undo and redo on the left, the photo's place in the roll in the middle, ··· and Salva on the right */
body.ui2 header { height: 48px; font-family: inherit; } body.ui2 header h1 { font: 650 17px/1.2 ${FONT}; letter-spacing: -.02em; }
body.ui2:not(.u2desk) header { padding: 0 12px 0 4px; } body.u2empty:not(.u2desk) header { height: 52px; padding: 0 4px 0 20px; }
.u2head { gap: 0; } .u2ib { width: 44px; padding: 0; border-radius: var(--r); } .u2ib:disabled { color: var(--off); }
body.ui2:not(.u2desk) .u2head { flex: 1; } body.ui2:not(.u2desk) #u2undo { margin: 0; } body.ui2:not(.u2desk) :is(#u2open, #u2light) { display: none; } body.u2desk #u2back, body.u2empty #u2back { display: none; }
#u2count { flex: 1; min-width: 0; text-align: center; font-size: 17px; font-weight: 650; letter-spacing: -.02em; white-space: nowrap; overflow: hidden; } body.u2desk #u2count { display: none; }
body.ui2:not(.u2desk) .u2head > * { order: 5; } body.ui2:not(.u2desk) .u2head > :is(#u2undo, #u2redo) { order: 1; } body.ui2:not(.u2desk) #u2back { order: 0; } body.ui2:not(.u2desk) #u2count { order: 2; } body.ui2:not(.u2desk) #u2menu { order: 4; }
body.ui2 .u2pri { width: auto; border: 0; background: var(--pri); color: var(--onpri); border-radius: var(--r); height: 44px; padding: 0 15px; margin-left: 4px; font-size: 16px; font-weight: 600; } .u2pri svg { display: none; }
body.ui2 .u2pri:disabled { background: var(--seg); color: var(--off); } .u2pri::after { display: none; }
@media (max-width: 374px) { #u2count { font-size: 15px; } }
/* the roll: the same row, how many photos where the sheet's icon was */
body.u2roll:not(.u2desk) header { height: 52px; } body.u2roll:not(.u2desk) :is(#u2back, #u2redo) { display: none; } body.u2roll:not(.u2desk) #u2menu { order: 0; } body.u2roll:not(.u2desk) #u2count { order: 1; text-align: left; font-size: 21px; } body.u2roll:not(.u2desk) #u2undo { order: 2; } body.u2roll:not(.u2desk) .u2pri { padding: 0 17px; }

/* --- the roll (rollview.js, drawing E1): the look of all, the contact sheet on black, the photo in hand */
#u2roll { display: none; } body.u2roll:not(.u2desk):not(.u2picking) #u2roll { display: flex; flex-direction: column; flex: 1; min-height: 0; }
/* behind the sheet the photo keeps its place, unseen: it is developed and measured there */
body.u2roll:not(.u2desk):not(.u2picking) #stage { position: fixed; inset: var(--stt, 0px) 0 var(--stb, 30%); visibility: hidden; pointer-events: none; } body.u2home #stage { background: none; } body.u2home #was { visibility: visible; } body.u2roll:not(.u2desk):not(.u2picking) #u2 { display: none; }
.u2rec { border-radius: var(--r); overflow: hidden; } .u2rec button { flex: 1; min-width: 0; height: 100%; border: 0; background: var(--key); color: var(--fg); display: flex; align-items: center; gap: 12px; padding: 0 14px; text-align: left; font: 600 16px/1.2 ${FONT}; cursor: pointer; }
.u2rec button:first-child { background: var(--label); color: #14110F; } .u2rec button:last-child { border-left: 1px solid #D4D8D7; } .u2rec span { flex: 1; min-width: 0; } .u2rec small { display: block; font-weight: 450; font-size: 13px; margin-bottom: 1px; } .u2rec b { display: block; font-weight: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .u2rec svg { flex: none; width: 18px; height: 18px; } .u2rec button:last-child small { color: var(--muted); }
#u2roll .u2rec { display: flex; flex: none; height: 60px; margin: 2px 12px 12px; }
.u2sheetg { display: grid; grid-template-columns: repeat(4, 1fr); row-gap: 4px; align-content: start; background: var(--film); padding: 8px 5px 4px; flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: none; overscroll-behavior: contain; } .u2sheetg::-webkit-scrollbar { display: none; }
.u2fr { position: relative; display: block; min-width: 0; padding: 0 3px; border: 0; background: none; color: #fff; cursor: pointer; }
.u2fr .im { position: relative; display: block; aspect-ratio: 3 / 4; background: #1D2022; overflow: hidden; } .u2fr img { display: block; width: 100%; height: 100%; object-fit: cover; } .u2fr img[hidden] { display: none; } .u2fr.ls .im { background: #08090A; } .u2fr.ls img { object-fit: contain; }
.u2fr .no { height: 22px; display: flex; justify-content: space-between; align-items: center; font: 600 12px ${MONO}; color: #DFE3E2; padding: 0 3px; white-space: nowrap; } .u2fr .no em { font-style: normal; } .u2fr .no .ad { color: #FFB4A8; } .u2fr.away img { visibility: hidden; } .u2fr.dead .no .ad { font: 500 10.5px ${FONT}; }
/* a video's, on both contact sheets: a notch in the picture's corner, as black as the sheet, with the camera and its length in the numbers' type */
.u2mv { position: absolute; right: 0; bottom: 0; display: flex; align-items: center; gap: 3px; height: 18px; padding: 1px 7px 0 5px; border-top-left-radius: 4px; background: var(--film); color: #DFE3E2; font: 600 11px/1 ${MONO}; } .u2mv svg { width: 14px; height: 14px; } .u2mv b { font: inherit; } .u2mv b:empty { display: none; }
.u2fr.cur::after { content: ""; position: absolute; left: -3px; top: -5px; width: calc(100% + 6px); height: calc(100% - 10px); z-index: 2; background: ${PENCIL} center / 100% 100% no-repeat; pointer-events: none; }
.u2fr.add { grid-column: span 2; min-height: 96px; margin: 0 3px 22px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 13px; border: 1.5px dashed #777F83; border-radius: 4px; padding: 0; color: #E6E8E7; } .u2fr.add svg { width: 22px; height: 22px; } .u2fr.add:nth-child(4n) { grid-column: 1 / -1; min-height: 64px; }
.u2pan { flex: none; padding: 9px 14px max(12px, var(--sab)); } .u2pt { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 32px; font-size: 16px; } .u2pt b { font-weight: 650; white-space: nowrap; }
.u2msc { display: flex; align-items: center; gap: 6px; min-width: 0; height: 44px; margin: -6px 0; padding: 0; border: 0; background: none; font-size: 14px; color: #3C4448; text-align: left; } .u2msc[hidden] { display: none; } .u2msc canvas { flex: none; width: 24px; height: 24px; margin: 0 4px; image-rendering: pixelated; } .u2msc span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.u2keys { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 8px; } .u2kn { font-size: 13px; font-weight: 500; color: var(--muted); margin-bottom: 5px; line-height: 16px; } .u2k3 { display: flex; height: 46px; align-items: center; background: var(--key); border-radius: var(--r); }
.u2k3 button { width: 46px; height: 46px; display: grid; place-items: center; border: 0; background: none; color: var(--fg); padding: 0; } .u2k3 button:disabled { color: var(--off); } .u2k3 svg { width: 22px; height: 22px; } .u2k3 b { flex: 1; text-align: center; font: 600 16px ${MONO}; }
.u2four { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 10px; } .u2four .u2sec { padding: 0 2px; }

/* --- the opened photo's panel (drawings E3): the film's line, the tool in hand, five tools and Tutti */
body.ui2 #u2 { background: var(--bg); border: 0; position: relative; z-index: 7; }
body.ui2:not(.u2desk) #u2 { padding-bottom: var(--sab); }
.u2lb { display: flex; align-items: center; height: 46px; padding: 0 4px; } body.u2desk .u2lb, body.u2trans .u2lb { display: none; }
.u2look { flex: 1; min-width: 0; height: 44px; border: 0; background: none; color: var(--fg); display: flex; align-items: center; justify-content: center; gap: 6px; font: 600 15.5px ${FONT}; }
.u2look span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .u2look svg { flex: none; width: 16px; height: 16px; }
.u2lb .u2ib { flex: none; } body:not(.u2many) :is(#u2prev, #u2next) { visibility: hidden; }
body.ui2:not(.u2desk) .u2slot { height: 92px; } .u2page { padding-top: 0; } body.u2trans:not(.u2desk) .u2slot { height: 148px; } body.u2trans.u2matted:not(.u2desk) .u2slot { height: auto; } body.u2matted:not(.u2desk) .u2page { position: relative; } body.ui2:not(.u2desk) .u2tool { height: auto; }
body.ui2:not(.u2desk) .u2nav { display: none; }
/* the histogram, once asked for (E5): over the photo, out of the way of its room and of the fingers (7.12, user: "come overlay sulla sinistra in
   alto"; it was a row over the tool). Not over the films' bands: their previews are not what it counts */
body.ui2:not(.u2desk):is(:not(.u2histo), .u2picking) #histo { display: none !important; }
body.u2histo:not(.u2desk) #histo { box-sizing: border-box; width: 116px; height: 50px; padding: 4px 0 0; background: #101214b8; border: 0; border-radius: 4px; }
/* fine adjustment (E5): the same tool, its value large over the scale; what was the strip says two more things */
.u2finebar { display: none; grid-template-columns: 1fr 1fr; gap: 10px; padding: 10px 12px max(2px, 8px - var(--sab)); } .u2finebar:has(#u2forall[hidden]) { grid-template-columns: 1fr; } #u2forall[hidden] { display: none; }
.u2fback { display: none; }
body.u2fine:not(.u2desk) :is(.u2lb, .u2dock) { display: none; } body.u2fine:not(.u2desk) .u2finebar { display: grid; } body.u2fine:not(.u2desk) .u2slot { height: 142px; }
.u2sec { height: 44px; border: 1.5px solid var(--fg); border-radius: var(--r); background: none; color: var(--fg); font: 600 15px ${FONT}; padding: 0 14px; display: flex; align-items: center; justify-content: center; gap: 7px; white-space: nowrap; } .u2sec svg { width: 20px; height: 20px; flex: none; }
.u2sec[aria-pressed="true"] { background: var(--fg); color: var(--bg); } .u2sec:disabled { color: var(--off); border-color: var(--line); }

/* a tool (E3): its name and what it does, its own button, the value (a tap: fine adjustment), Azzera; under them its scale between one step back and
   one on */
.u2name { font-size: 16px; font-weight: 650; } .u2val { font: 600 17px ${MONO}; }
body.ui2:not(.u2desk) .u2row { padding: 0 14px; grid-template-columns: minmax(min-content, 1fr) auto auto minmax(17px, auto); grid-template-areas: "name auto val rst" "track track track track"; grid-template-rows: 44px 48px; column-gap: 8px; }
body.ui2:not(.u2desk) .u2row::before { inset: 44px 12px 0; border-radius: var(--r); background: var(--key); }
body.ui2:not(.u2desk) .u2row .u2name { font-size: 16px; line-height: 1.12; -webkit-line-clamp: 2; justify-self: start; margin-right: 23px; }
body.ui2:not(.u2desk) .u2ask { grid-area: name; justify-self: start; display: grid; grid-template-columns: minmax(0, auto) 17px; gap: 6px; max-width: 100%; height: 44px; color: var(--muted); } .u2ask svg { width: 17px; height: 17px; } body.ui2:not(.u2desk) .u2ask span { display: block; visibility: hidden; overflow: hidden; font: 650 16px/1.12 ${FONT}; text-align: left; } body.ui2:not(.u2desk) .u2ask svg { order: 2; }
body.ui2:not(.u2desk) .u2row .u2val { width: auto; min-width: 58px; font-size: 17px; min-height: 44px; display: flex; align-items: center; justify-content: center; white-space: nowrap; cursor: pointer; color: var(--accent); }
.u2auto, .u2sauto { background: none; box-shadow: inset 0 0 0 1.5px var(--fg); color: var(--fg); border-radius: var(--r); font: 600 14.5px ${FONT}; }
body.ui2:not(.u2desk) .u2auto { width: auto; max-width: none; height: 44px; padding: 0 13px; box-shadow: none; position: relative; } body.ui2:not(.u2desk) .u2auto::before { content: ""; position: absolute; inset: 0; border: 1.5px solid currentColor; border-radius: var(--r); } .u2auto:disabled, .u2sauto:disabled { color: var(--off); box-shadow: inset 0 0 0 1.5px var(--line); }
.u2pkscan .u2sauto { font-size: 15px; } .u2sauto[aria-pressed="true"]:not(:disabled) { background: var(--pri) padding-box; color: var(--onpri); }
body.ui2:not(.u2desk) .u2row .u2reset { font-size: 14px; gap: 4px; color: var(--muted); }
/* where the words are large and the row is short the tool's name stays whole: Azzera gives its word up first (it wraps out of sight) and keeps its arrow */
body.ui2:not(.u2desk, .u2fine) .u2row .u2reset { flex-wrap: wrap; justify-content: flex-end; height: 44px; min-width: 17px; overflow: hidden; row-gap: 44px; align-content: flex-start; } body.ui2:not(.u2desk, .u2fine) .u2row .u2reset > * { min-height: 44px; display: flex; align-items: center; } .u2reset svg { width: 17px; height: 17px; }
body.ui2:not(.u2desk) .u2row .u2step { position: absolute; top: 44px; left: 12px; width: 48px; height: 48px; background: none; border-radius: var(--r); color: var(--fg); } body.ui2:not(.u2desk) .u2row .u2step[data-step="1"] { left: auto; right: 12px; }
.u2step svg { width: 22px; height: 22px; } .u2step:active { background: var(--seg); } .u2step:disabled { color: var(--off); }
body.ui2:not(.u2desk) .u2row .u2track { height: 48px; margin: 0 46px; }
/* the same in fine adjustment (E5) */
body.u2fine:not(.u2desk) .u2row { grid-template-columns: 46px minmax(0, 1fr) auto; grid-template-areas: "back name rst" "val val val" "track track track"; grid-template-rows: 44px 52px 46px; padding-left: 0; }
body.u2fine:not(.u2desk) .u2row .u2fback { display: grid; place-items: center; grid-area: back; width: 44px; height: 44px; margin-left: -10px; border: 0; background: none; color: var(--fg); padding: 0; } .u2fback svg { width: 22px; height: 22px; }
body.u2fine:not(.u2desk) .u2row::before { inset: 44px 12px 0; } body.u2fine:not(.u2desk) .u2row :is(.u2auto) { display: none; }
body.u2fine:not(.u2desk) .u2row .u2val { justify-content: center; font: 650 27px/1 ${FONT}; letter-spacing: -.03em; padding: 0 64px; margin-left: 14px; min-height: 52px; } body.u2fine:not(.u2desk) .u2row .u2step { height: 52px; width: 64px; } body.u2fine:not(.u2desk) .u2row .u2step svg { width: 26px; height: 26px; }
body.u2fine:not(.u2desk) .u2row .u2track { margin: 0 14px 0 28px; height: 46px; }
body.ui2:not(.u2desk) .u2track::before, body.ui2:not(.u2desk) :is(.u2fill, .u2zero) { display: none; }
/* the slider itself is under its wheel (ruler.js), for the keyboard and the screen reader */
body.ui2:not(.u2desk) .u2row .u2range { position: absolute; inset: 0; height: 100%; opacity: 0; pointer-events: none; } .u2track:has(.u2range:focus-visible) { outline: 2px solid var(--fg); outline-offset: 1px; border-radius: var(--r); }
.u2dial.dial { height: 100%; border-radius: 4px; } body.ui2[data-tone="white"] .dial { --rim: #14171a38; --shine: #fff0; }
/* the strip: five tools a turn, Tutti always there */
.u2dock { flex: none; display: flex; height: 62px; padding: 6px 6px 0; } body.u2desk .u2dock { display: none; }
.u2dock .u2tools { flex: 5; min-width: 0; gap: 0; padding: 0; scroll-padding: 0; -webkit-mask: none; scroll-snap-type: x mandatory; } .u2dock #u2all { flex: 1; min-width: 0; }
/* a fifth of the strip each; wider only for a name in enlarged text (they lay over each other), 6 px at least from one name to the next (8.20): the turn then stops at both its ends, so that its five are all reached */
.u2dock .u2tools .u2t { flex: 0 0 auto; min-width: 20%; padding-inline: 3px; } .u2dock .u2t:nth-child(5n+1) { scroll-snap-align: start; } .u2dock .u2t:is(:nth-child(5n), :last-child) { scroll-snap-align: end; }
.u2dock .u2t, #u2all { height: 54px; display: flex; flex-direction: column; align-items: center; padding: 7px 0 0; gap: 5px; border: 0; border-radius: 0; background: none; font: 500 12px/1.2 ${FONT}; letter-spacing: -.01em; color: var(--muted); white-space: nowrap; } #u2all { border-left: 1px solid var(--line); color: var(--fg); font-weight: 600; }
:is(.u2dock .u2t, #u2all) svg { width: 23px; height: 23px; } .u2dock .u2t.on { color: var(--fg); font-weight: 650; background: none; }
.u2t .v { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
body.ui2 .u2dock .u2t::after { display: none; }
/* 360 px phones: "Vignettatura" whole beside its button (measured) */
@media (max-width: 374px) { .u2dock .u2t { font-size: 11px; } body.ui2:not(.u2desk) .u2row { column-gap: 5px; } body.ui2:not(.u2desk) .u2row .u2name, body.ui2:not(.u2desk) .u2ask span { font-size: 15px; } body.ui2:not(.u2desk, .u2fine) .u2row .u2val { min-width: 48px; font-size: 16px; } body.ui2:not(.u2desk) .u2row .u2reset { font-size: 13px; } body.ui2:not(.u2desk) .u2auto { padding: 0 8px; } }
@media (max-width: 340px) { .u2dock .u2tools .u2t { font-size: 10.5px; padding-inline: 2px; } }   /* 320 px: the five of a turn whole, 4 px between the names */

/* --- over the photo */
.m-glow { background: var(--seg); z-index: -1; }
body.ui2 .chip { border: 0; border-radius: var(--r); background: var(--chip); color: #F0F2F1; } body.ui2 #zoomLabel { color: #C9CED1; } body.ui2 .chip { font-weight: 600; font-size: 14px; }
/* the photo stands clean (E3): the original is a held finger, Adatta is there only while it is zoomed; the desktop has its A/B */
body.ui2 #tools { bottom: 10px; right: 10px; } body.ui2:not(.u2desk) :is(#compare, #u2mascot) { display: none !important; }
body.u2holding #wrap { visibility: hidden; }
body.ui2[data-tone="white"] #matLayer { box-shadow: 0 0 0 1px #AAB1B3; }
body.ui2 #badge { top: 14px; background: var(--film); color: #F0F2F1; border-radius: 4px; padding: 8px 13px; font-size: 14px; }
#u2pill { position: fixed; z-index: 45; background: var(--film); color: #F0F2F1; border: 0; border-radius: var(--r); font-family: inherit; box-shadow: none; } #u2pill.stay { box-shadow: 0 0 0 1.5px #F0F2F1; } #u2pill i { background: #FF6B5B; } #u2pill button { color: #fff; font-family: inherit; text-decoration: underline; text-underline-offset: 3px; }

body.ui2:not(.u2desk) #u2pill { top: calc(56px + env(safe-area-inset-top)); } body.u2desk #u2pill { top: 78px; }
/* over the last band or the sheet's last row, not over what is being looked at */
body.u2picking:not(.u2desk) #u2pill { top: calc(72px + env(safe-area-inset-top)); } body.u2picking:not(.u2desk) #stage { background: var(--film); } body.u2roll:not(.u2desk):not(.u2picking) #u2pill { top: auto; bottom: calc(190px + max(12px, var(--sab))); }

/* --- Trasforma's blocks, segments, swatches, menus */
.u2tr { padding: 0 12px; } .u2tr .tilthead label { font-size: 16px; font-weight: 650; } .u2tr .iconbtn { box-shadow: inset 0 0 0 1.5px var(--line); } .u2tr .iconbtn:active { background-color: var(--seg); }
.u2tr .dial { background: var(--key); border-radius: var(--r); } .u2tr #tiltRuler { height: 56px; flex: 1; min-width: 0; } .tiltrow { display: flex; gap: 4px; margin-top: 4px; background: var(--key); border-radius: var(--r); } .tiltrow .u2step { width: 46px; height: 56px; flex: none; background: none; color: var(--fg); border-radius: var(--r); } .tiltrow .u2step:active { background: var(--seg); }
.u2tr output, .u2tr .tilthead output:is(#tiltOut, #cropOut, #frameOut) { color: var(--fg); font-family: inherit; font-size: 14px; font-weight: 600; } .u2tr output.on { color: var(--accent) !important; }
.u2seg { background: var(--seg); border-radius: var(--r); padding: 3px; margin: 0; } .u2seg button { color: var(--fg); border-radius: 4px; font: 550 15px ${FONT}; } .u2seg button.on { background: var(--segon); color: var(--fg); }
/* swatches: a 26 px dot in a finger's 44, ringed when chosen (E6) */
.u2sws { margin-left: -8px; } .u2sws :is(button, .u2pick) { box-shadow: none; overflow: visible; } .u2sws :is(button, .u2pick)::after { content: ""; position: absolute; inset: 0; border-radius: 50%; box-shadow: 0 0 0 1px #6B7377; pointer-events: none; } .u2sws button.on { outline: none; } .u2sws button.on::after { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4.5px var(--fg); }
.u2tr .u2menu { background-color: var(--seg) !important; color: var(--fg); border-radius: var(--r); border-width: 0; font: 550 13px/1.15 ${FONT}; } .u2menu.on { color: var(--accent); }
.u2tr #cropLock[aria-pressed="true"] { box-shadow: inset 0 0 0 1.5px var(--accent); } .u2say { color: var(--muted); }
/* the phone's Bordo (E7) and Cornice (E6): colour and format on the row under the scale, or under the styles */
body.ui2:not(.u2desk) .u2tr[data-tr=border] :is(.tilthead, #borderRuler) { display: none; } .matrow, .u2tr .frameopts:not([hidden]) { height: 56px; }
body.ui2:not(.u2desk) .u2tr .cornice { row-gap: 0; padding-top: 8px; } body.ui2:not(.u2desk) .cornice #frameChips button { font-size: 13.5px; padding: 0 4px; min-height: 44px; } body.ui2:not(.u2desk) .cornice #filedRow { padding-top: 6px; }
.matfmt { position: relative; display: flex; align-items: center; height: 44px; padding-left: 8px; border-radius: var(--r); background: var(--seg); font: 550 13px ${FONT}; white-space: nowrap; } .u2tr .matfmt .u2menu { background-color: transparent !important; padding-left: 4px; }
body.ui2:not(.u2desk) .u2tr #holeSwatches { flex: none; }

/* --- sheets: the header is the title, one main action */
.u2scrim { background: var(--veil); } .u2sheet { background: var(--bg); border: 0; border-radius: 14px 14px 0 0; color: var(--fg); } .u2hdl { background: var(--line); } .u2sheet h2 { font-size: 21px; font-weight: 650; letter-spacing: -.02em; } .u2x { color: var(--fg); }
.u2go { background: var(--key); border: 1.5px solid transparent; border-radius: var(--r); color: var(--fg); } .u2go b { font-weight: 650; } .u2go i { opacity: 1; color: var(--muted); }
.u2gopri { background: var(--pri); color: var(--onpri); } .u2gopri i { color: inherit; } .u2go:disabled { opacity: 1; color: var(--off); } .u2go:disabled i { color: var(--off); }
.u2sl { border-color: var(--line); } .u2sl .u2val { color: var(--fg); } .u2sl .u2track::before { background: var(--line); } .u2sl .u2fill { background: var(--fg); } .u2track input:not(.u2range)::-webkit-slider-thumb { box-shadow: 0 0 0 2px #14171A; }
body.ui2:not(.u2desk) .u2sl .u2track::before, body.ui2:not(.u2desk) .u2sl .u2fill { display: block; }
.u2st { font-variant-numeric: tabular-nums; } .u2bar { background: var(--seg); height: 6px; } .u2bar i { background: var(--fg); } .u2bar.wait i { animation: u2breathe 1.1s ease-in-out infinite alternate; } @media (prefers-reduced-motion: reduce) { .u2bar.wait i { animation: none; } } .u2credits a { color: inherit; }

/* --- the welcome */
body.ui2 #empty { color: var(--muted); gap: 12px; } #empty h2 { font-size: 27px !important; font-weight: 650 !important; letter-spacing: -.03em !important; }
#empty #helloFilm { flex: 0 1 252px; min-height: 182px; /* two bands, the chosen one and a cut one: the list goes on */ width: 100%; max-width: 452px; margin: 4px 0; } @media (min-width: 484px) { #empty #helloFilm { border-radius: var(--r); } }
@media (max-height: 720px) { #empty > img { width: 64px; height: 64px; } } @media (max-height: 650px) { body.ui2 #empty { gap: 9px; } }
body.ui2 #empty .btn { width: min(calc(100% - 32px), 420px); min-height: 52px; border-radius: var(--r); background: var(--pri); color: var(--onpri); font: 600 17px ${FONT}; padding: 0 20px; } body.ui2 #empty .btn.ghost { background: none; color: var(--fg); border: 1.5px solid var(--fg); }
:is(#helloResume, #helloDone, #helloMade):not([hidden]) { width: min(calc(100% - 32px), 420px); } #helloResume img { border-radius: 4px; }
.btn { border-radius: var(--r); } .btn.ghost { border-color: var(--line); } body.ui2 #logPanel { background: var(--bg); } body.ui2 #logPanel pre { background: var(--key); } body.ui2 #logPanel .btn { background: var(--pri); color: var(--onpri); border-radius: var(--r); } body.ui2 #logPanel .btn.ghost { background: none; color: var(--fg); border: 1.5px solid var(--fg); }
.tip { background: var(--film) !important; color: #F0F2F1 !important; border: 0 !important; border-radius: var(--r) !important; font-size: 14px !important; }
/* every control on one screen (E4): name over value, four to a row */
body:not(.u2desk) .u2allsheet .u2sheet { inset: 0; max-height: none; border-radius: 0; padding: env(safe-area-inset-top) 12px max(12px, var(--sab)); } body:not(.u2desk) .u2allsheet .u2grab { position: sticky; z-index: 1; top: 0; margin: 0 -12px; padding: 0 12px 0 4px; background: var(--bg); } .u2allsheet .u2hdl { display: none; }
.u2allsheet .u2sheet h2 { height: 48px; margin: 0; gap: 10px; font-size: 19px; white-space: nowrap; } .u2allsheet h2 img { width: 33px; height: 44px; object-fit: cover; } .u2allsheet .u2x { order: -1; margin: 0 -10px 0 0; } #u2allreset { margin-left: auto; font-size: 14px; letter-spacing: 0; padding: 0 10px; }
.u2allsheet h3 { display: flex; align-items: center; justify-content: space-between; height: 30px; margin: 0; font-size: 15px; font-weight: 650; } .u2allsheet h3:first-of-type { margin-top: 2px; }
.u2allsheet .u2sauto { height: 44px; margin: -7px 0; padding: 0 14px; box-shadow: none; background: none; border: 0; font-size: 14px; text-decoration: underline; text-underline-offset: 3px; } .u2allsheet .u2sauto[aria-pressed="true"] { background: none; color: var(--accent); }
.u2cells { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
.u2cell { height: 54px; padding: 0 7px; border: 0; border-radius: 4px; background: var(--key); color: var(--fg); text-align: left; overflow: hidden; }
.u2cell :is(small, b) { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .u2cell small { font-size: 12px; letter-spacing: -.025em; color: var(--muted); } .u2cell b { font-size: 14px; font-weight: 600; letter-spacing: -.02em; margin-top: 2px; } .u2cell.mod b { color: var(--accent); }
@media (max-width: 374px) { .u2cell { padding: 0 5px; } .u2cell b { font-size: 13px; } }
.u2ground { margin-top: 10px; } .u2ground > span { display: block; font-size: 13px; font-weight: 500; color: var(--muted); margin-bottom: 5px; } .u2ground small { margin-left: 8px; font-size: 13px; font-weight: 400; }
.u2duo { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 10px; } .u2duo .u2go { padding: 11px 12px; gap: 10px; min-width: 0; }
/* --- the desktop (drawings D2, D3): the header with the film and the scanner, the sheet on the left (library.js), the photo, the controls as a list */
#u2rec { display: none; } #u2light { display: none; } #u2forlook { display: none; }
body.u2desk header { height: 68px; padding: 0 20px; gap: 0; } body.u2desk header h1 { flex: none; font-size: 16px; letter-spacing: -.01em; display: flex; align-items: center; gap: 8px; margin-right: 26px; } body.u2desk header h1::before { content: ""; width: 28px; height: 28px; background: url(icons/favicon-64.png) center / contain no-repeat; }
body.u2desk:not(.u2empty) #u2rec { display: flex; flex: 0 1 400px; height: 52px; } body.u2desk.lblib #u2rec { display: none; } body.u2desk:not(.u2picking) #u2rec button:first-child { background: var(--key); color: var(--fg); } body.u2desk:not(.u2picking) #u2rec button:first-child small { color: var(--muted); } body.u2desk #u2rec button:last-child { border-color: var(--line); } body.u2picking #u2rec { box-shadow: 0 0 0 2px var(--fg); }
body.u2desk .u2head { gap: 8px; margin-left: auto; } body.u2desk:not(.u2empty) #u2light { display: flex; width: 216px; margin-right: 6px; } #u2light button { font-size: 14px; white-space: nowrap; } #u2light button:first-child { flex: 0 0 60%; } body.u2desk #u2menu { order: 1; } body.u2desk .u2pri { order: 2; margin-left: 0; padding: 0 17px; }
body.u2desk #u2 { border: 0; padding: 6px 20px 20px 0; background: none; --card2: var(--key); } body.u2desk.u2movie #u2 { padding-left: 16px; }
body.u2desk #histo { margin: 2px 0 0; height: 56px; box-sizing: border-box; padding: 4px 0 0; background: var(--film); border-radius: 4px; border: 0; }
body.u2desk .u2nav { padding: 0; margin: 10px 0; border-color: var(--line); display: flex; justify-content: space-between; } body.u2desk .u2nav button { flex: none; height: 44px; padding: 0; font: 400 14px ${FONT}; cursor: pointer; justify-content: center; color: var(--muted); } body.u2desk .u2nav svg { display: none; }
body:not(.movie) .u2nav [data-g=cine] { display: none; } body.u2desk.movie .u2nav button { font-size: 13px; }   /* six tabs in the room of five */
body.u2desk .u2nav button.on { color: var(--fg); font-weight: 650; box-shadow: inset 0 -2.5px var(--fg); }
.u2list .u2tool { border: 0; } .u2list .u2row { padding: 0; min-height: 37px; grid-template-columns: 118px minmax(0, 1fr) 66px; grid-template-areas: "name track val" "acts acts acts"; grid-template-rows: 37px auto; column-gap: 10px; align-items: center; } .u2list .u2name { font-size: 13.5px; font-weight: 400; line-height: 1.2; color: var(--fg); } .u2list .u2row.act .u2name { font-weight: 650; }
.u2list .u2row .u2val { width: auto; font: 600 13.5px ${FONT}; color: var(--fg); text-align: right; pointer-events: none; } .u2list .u2tool.mod .u2val { color: var(--accent); }
.u2list .u2track::before { height: 3px; background: #A7AFB1; } .u2list .u2fill { height: 3px; background: var(--accent); } .u2list .u2zero { width: 2px; height: 11px; top: 9.5px; background: var(--muted); } .u2list .u2row:not(.mod) .u2zero { display: none; }
.u2list .u2track input::-webkit-slider-thumb { background: #fff; border: 2px solid #14171A; box-shadow: none; }
/* under the row in hand: its steps, Azzera, Cosa fa; Auto, Mescola and the vignette's edge are there on every row that has one */
.u2list .u2acts { grid-area: acts; display: flex; gap: 6px; } .u2list .u2row.act .u2acts { padding: 2px 0 8px; } .u2list .u2row:has(.u2auto) .u2acts { padding: 2px 0 8px; }
.u2list .u2acts > * { position: static; display: none; } .u2list .u2row.act .u2acts > *, .u2list .u2acts > .u2auto { display: flex; align-items: center; justify-content: center; gap: 5px; width: auto; min-width: 38px; height: 32px; min-height: 0; margin: 0; padding: 0; border: 0; border-radius: 5px; background: var(--key); color: var(--fg); font: 400 13px ${FONT}; box-shadow: none; cursor: pointer; }
.u2list .u2row.act .u2step { order: 0; } .u2list .u2acts > .u2auto { order: 3; padding: 0 10px; font-weight: 600; } .u2list .u2row.act .u2reset { order: 1; padding: 0 10px; } .u2list .u2row.act .u2ask { order: 2; padding: 0 10px; font-size: 0; } .u2list .u2ask::after { content: "Cosa fa"; font-size: 13px; } .u2list .u2ask span { display: none; } .u2list .u2row.act .u2reset span { display: inline; } .u2list .u2acts svg { width: 16px; height: 16px; } .u2list .u2row.act .u2acts > :disabled { color: var(--off); }
.u2list .u2tool[data-id=scan] { padding: 0; margin-bottom: 10px; display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 8px; } .u2list .u2tool[data-id=scan] .u2top { display: none; } .u2list .u2tool[data-id=scan] .u2sayrow { display: contents; } .u2list .u2tool[data-id=scan] :is(.u2seg, .u2sauto) { margin: 0; } .u2list .u2tool[data-id=scan] .u2seg button { font-size: 14px; } .u2list .u2tool[data-id=scan] .u2sauto { grid-row: 1; grid-column: 2; height: 50px; border-width: 0; } .u2list .u2tool[data-id=scan] .u2say { display: none; }
body.u2desk .u2page { padding: 0 0 12px; scrollbar-color: var(--off) transparent; } body.u2desk .u2list .u2tr { padding: 6px 0 8px; } body.u2desk :is(.u2pnew, .u2plist) { padding-left: 0; padding-right: 0; }
body.u2desk #u2forlook:not([hidden]) { display: flex; flex: none; font-size: 14px; }
body.u2desk #compare { display: none; } body.u2desk .u2pnew :is(input, button) { font-size: 14px; }
.u2list .u2acts > * { white-space: nowrap; } .u2list .u2row.act .u2acts > .u2reset:disabled { display: none; } body.u2desk .u2pri { white-space: nowrap; }
body.u2desk .matrow { flex-wrap: wrap; height: auto; padding: 4px 0 4px 5px; } body.u2desk .matrow .matfmt { margin-left: -5px; }
@media (max-width: 1240px) { body.u2desk:not(.u2empty) header h1 { font-size: 0; gap: 0; margin-right: 14px; } body.u2desk .u2head { padding-left: 12px; } }   /* the header has no room for the name too */
body.u2desk .u2sheet { border: 0; border-radius: 12px; }
body.ui2:not(.u2fine) .u2row[data-id=gauge] .u2val { font: 600 15px ${FONT}; letter-spacing: -.02em; }   /* a name, not a number: "35 mm cinema" beside its Azzera */
/* on its side: the panel is a column, what is left of it stays empty under the strip */
body.ui2.u2side .u2slot { flex: none; } body.ui2.u2side #u2 { border-left: 1px solid var(--line); }
/* and the roll in two: the sheet, its panel beside it; the picker beside the photo; every control over the whole screen; the welcome's two buttons in a row */
body.u2side.u2roll:not(.u2picking) #u2roll { grid-column: 1 / -1; grid-row: 2; display: grid; grid-template: "sheet rec" auto "sheet pan" minmax(0, 1fr) / minmax(0, 1fr) 360px; } body.u2side .u2sheetg { grid-area: sheet; } body.u2side #u2roll .u2rec { grid-area: rec; } body.u2side .u2pan { grid-area: pan; }
body.ui2.u2side .u2allsheet .u2sheet { left: 0; width: auto; margin: 0; }
body.ui2.u2side #empty { flex-flow: row wrap; justify-content: center; align-content: safe center; gap: 8px 12px; } body.u2side #empty > :is(h2, .fine) { flex: 0 0 100%; margin: 0; text-align: center; } body.u2side #empty #helloFilm { flex: 0 0 min(100% - 32px, 640px); max-width: none; height: 132px; min-height: 0; } body.ui2.u2side #empty .btn { flex: 0 1 314px; min-height: 48px; }
`;
