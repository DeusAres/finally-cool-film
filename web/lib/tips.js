// Tooltips on the controls' labels: what a control does and where it acts (scene → film → lab / scanner → output). Mouse:
// hover; touch: a long press (a tap is left to the label's own gestures: double tap = 0, a chip's tap = choose). One bubble,
// placed above the label (below it near the top of the screen). No DOM state elsewhere: app.js calls attachTips once.

import { MOTION, enter } from './motion.js';

const TIPS = {
  // Cinepresa (a video's own)
  gauge: 'La pellicola della cinepresa. Più è piccola, più si vedono grana, bordi scuri e imperfezioni: Super 8 per i primi piani, 16 mm anche per i panorami. Cambia anche la forma del fotogramma e la velocità: 18 al secondo il Super 8, 24 gli altri.',
  wear: 'Quello che la pellicola ha passato: il quadro che balla un poco, la luce che trema, polvere, peli e graffi. A 0 è appena sviluppata.',
  moment: 'Quale momento del video vedi qui e su cui si misura l’esposizione. Il video si sviluppa sempre tutto.',
  // Scanner
  scanNone: 'La pellicola così com’è: colori e luci come li ha registrati il negativo.',
  scanFrontier: 'Come una scansione fatta da un laboratorio con un Frontier: più contrasto, colori un po’ più sobri.',
  scanNoritsu: 'Come una scansione Noritsu: bianchi più aperti, ombre più calde, colori più pieni.',
  scanPrint: 'Come al cinema: il negativo stampato su pellicola da proiezione (Kodak 2383) e proiettato. Neri pieni, colori ricchi, pelle calda.',
  scanSlide: 'La diapositiva davanti alla lampada, com’è uscita dallo sviluppo: niente stampa né scanner. Per chiara e scura conta l’Esposizione.',
  nbBright: 'Schiarisce o scurisce i toni di mezzo. I bianchi e i neri restano dove sono.',
  labD: 'Come chiedere al laboratorio una stampa più chiara (+) o più scura (−).',
  labGrad: 'Il contrasto della stampa: Soft più morbido, Hard più deciso.',
  labHi: 'Le luci: Hard le apre di più, Soft le tiene più basse.',
  labLo: 'Le ombre: Soft le schiarisce, Hard le rende più profonde.',
  labSat: 'Quanto sono intensi i colori.',
  labBright: 'Ravviva verdi, azzurri, blu e viola, senza toccare la pelle e i grigi.',
  htHi: 'Recupera i cieli e le zone molto chiare senza toccare il resto.',
  htLo: 'Apre le zone grandi in ombra senza toccare il resto.',
  hypersharp: 'Rende più nitidi i contorni, lasciando stare la grana.',
  mshift: 'Sposta i colori verso il magenta o verso il verde, come un filtro.',
  yshift: 'Sposta i colori verso il giallo (più caldo) o il blu (più freddo).',
  // Colore
  temp: 'Il colore della luce quando hai scattato. Con un raw è già quella misurata allo scatto, e il numero la dice (un JPEG o un video non la porta: vale la luce per cui è fatta la pellicola, 5500 K di giorno, 3200 K per le Vision3 T). Qui la sposti, a destra più calda (tramonto, lampadine), a sinistra più fredda (ombra, cielo coperto).',
  vibrance: 'Ravviva i colori spenti senza esagerare quelli già vivi né la pelle.',
  // Pellicola
  stock: 'Il negativo su cui scatti: colori, contrasto e latitudine sono quelli della pellicola scelta (profili spektrafilm). Il laboratorio e lo scanner restano gli stessi.',
  grain: 'La grana della pellicola. Al valore di partenza è quella vera della pellicola scelta; verso destra cresce.',
  halation: 'L’alone rossastro che la pellicola fa attorno alle luci forti. 1 è quello vero.',
  texture: 'Fa risaltare i dettagli piccoli (pelle, foglie, muri), o li ammorbidisce verso sinistra. Il rumore della foto resta com’è.',
  clarity: 'Più stacco fra le zone di luce e d’ombra, o più morbidezza verso sinistra. Non tocca i dettagli piccoli: per quelli c’è Texture.',
  sharp: 'Più o meno nitidezza dell’immagine di partenza.',
  ev: 'Quanta luce prende la pellicola. Auto misura come il telefono, ma con un raw non dà più luce di quella che ebbe lo scatto (di notte la foto resta notte). Nelle foto scure (interni, sera) dare più luce rende i colori più puliti senza schiarire la foto.',
  auto: 'Rimette l’esposizione automatica: la misura del telefono, limitata dalla luce dello scatto (ISO e tempo del raw).',
  // Obiettivo
  ca: 'Le frange colorate ai bordi, tipiche di un obiettivo vero.',
  vignette: 'Gli angoli più scuri, come con un obiettivo vero. Il tasto al centro decide il bordo: Morbida sfuma fin verso il centro, Netta resta negli angoli.',
  falloff: 'Come scuriscono gli angoli (con la Vignettatura accesa): 0 morbido e graduale, 100 più netto.',
  leak: 'La luce entrata nella macchina prima dello sviluppo: rossa dove è poca, arancio e gialla dove è tanta. Il tasto cambia forma: Banda, Vampata, Bordo, Fori, Angolo, ogni volta diverse.',
  dust: 'Polvere e piccoli segni, come su un negativo vero: pochi granelli all’inizio, poi anche pelucchi e graffi. Mescola li mette altrove.',
  frame: 'Il bordo della pellicola attorno alla foto: nero sottile, limato a mano (il grezzo è più largo e sfocato, con un filo di luce) o la striscia intera coi fori. La Polvere ci finisce sopra; il Bordo colorato va fuori.',
  // File / Trasforma
  quality: 'La qualità del JPEG quando esporti. Più alta = file più grande.',
  borderPct: 'Il bordo attorno alla foto, in percentuale del suo lato lungo. È anche nella foto salvata.',
  border: 'Aggiunge una cornice bianca alla foto esportata.',
  tilt: 'Raddrizza la foto fino a 45°, ritagliando i bordi.',
  cropLabel: 'Trascina gli angoli del riquadro per ritagliare, o il riquadro per spostarlo; scegli un formato qui sotto. Fuori da Trasforma la foto diventa il ritaglio. Doppio tocco: foto intera.',
  cropLock: 'Lucchetto chiuso: il riquadro tiene le sue proporzioni mentre lo ridimensioni.',
  cropTurn: 'Gira il formato del riquadro: da verticale a orizzontale e viceversa.',
  cropReset: 'Torna alla foto intera.',
};

// what is not the same with a video open (body.movie)
const MOVIE_TIPS = {
  temp: 'Il colore della luce della scena: a destra più calda (tramonto, lampadine), a sinistra più fredda (ombra, cielo coperto). 5500 K è la luce di giorno, 3200 K le lampadine.',
  ev: 'Quanta luce prende la pellicola. Auto la misura sul momento che vedi, e vale per tutto il video. Nelle scene scure dare più luce rende i colori più puliti senza schiarire il video.',
  texture: 'Fa risaltare i dettagli piccoli (pelle, foglie, muri), o li ammorbidisce verso sinistra. Il rumore del video resta com’è.',
  leak: 'La luce entrata nella cinepresa: arriva all’inizio e alla fine del video, e ogni tanto nel mezzo. Il tasto cambia forma: Banda, Vampata, Bordo, Fori, Angolo.',
  tilt: 'Raddrizza il video fino a 45°, ritagliando i bordi.',
  cropLabel: 'Trascina gli angoli del riquadro per ritagliare, o il riquadro per spostarlo; scegli un formato qui sotto. Il taglio vale per tutto il video. Doppio tocco: senza ritaglio.',
  cropReset: 'Toglie il ritaglio.',
};

const HOVER_MS = 400;        // mouse: rest on a label this long (a pass over it shows nothing)
const PRESS_MS = 450;        // touch: hold this long (shorter than iOS's own long-press menu, which the CSS turns off anyway)
const MOVE_PX = 10;          // a touch that moves more is a scroll, not a press
const SHOW_MS = 2000, READ_MS = 45;   // a touch tooltip goes after this and this per letter (~22 letters a second: a choice), or at the next touch
const GAP_PX = 8;            // between the label and the bubble
const CLICK_AFTER_MS = 500;  // the click a press's release may still fire arrives within this (none at all on some browsers)

/** The text that explains control `id` (undefined: none). */
export const tipText = (id) => (document.body.classList.contains('movie') && MOVIE_TIPS[id]) || TIPS[id];

let bubble = null, timer = 0, hideTimer = 0;
function hide() { clearTimeout(timer); clearTimeout(hideTimer); if (bubble) bubble.hidden = true; }
function make() {
  bubble = document.createElement('div');
  bubble.className = 'tip'; bubble.setAttribute('role', 'tooltip'); bubble.hidden = true;
  document.body.append(bubble);
  // the next touch anywhere, a scroll, or the page going away closes a tooltip
  addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && !bubble.hidden) hide(); }, { capture: true });
  addEventListener('scroll', hide, { capture: true, passive: true });
  addEventListener('blur', hide);
}
function show(el, text) {
  if (!bubble) make();
  const was = !bubble.hidden;
  bubble.textContent = text; bubble.hidden = false;
  const r = el.getBoundingClientRect(), b = bubble.getBoundingClientRect();
  const x = Math.min(Math.max(GAP_PX, r.left), innerWidth - b.width - GAP_PX);
  const y = r.top - b.height - GAP_PX >= GAP_PX ? r.top - b.height - GAP_PX : r.bottom + GAP_PX;
  if (!was) enter(bubble, { dur: MOTION.quick });
  bubble.style.left = `${x}px`; bubble.style.top = `${y}px`;
}
/** Show `text` by `el` now, for the time it takes to read it (a tap on a control's "?", ui2.js). */
export function showTip(el, text) {
  clearTimeout(timer); clearTimeout(hideTimer);
  show(el, text); hideTimer = setTimeout(hide, SHOW_MS + READ_MS * text.length);
}

/** What explains control `id` as the tooltip of `el`: a mouse at rest on it, a long press. */
export function bindTip(el, id) {
  el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { clearTimeout(timer); timer = setTimeout(() => show(el, tipText(id)), HOVER_MS); } });
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  let suppress = 0;   // until then, a click on the label is the release of a tooltip press: not a tap on the control
  el.addEventListener('click', (c) => { if (performance.now() < suppress) { c.preventDefault(); c.stopImmediatePropagation(); } }, { capture: true });
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') { hide(); return; }
    const x0 = e.clientX, y0 = e.clientY;
    let shown = false;
    clearTimeout(timer);
    timer = setTimeout(() => { shown = true; showTip(el, tipText(id)); }, PRESS_MS);
    const move = (m) => { if (Math.hypot(m.clientX - x0, m.clientY - y0) > MOVE_PX) clearTimeout(timer); };
    const end = (u) => {
      if (!shown) clearTimeout(timer);
      if (shown && u.type === 'pointerup') suppress = performance.now() + CLICK_AFTER_MS;
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  });
}

/** Attach the tooltips to every control label / chip in `root` that has a text in TIPS. */
export function attachTips(root = document) {
  for (const el of root.querySelectorAll('label[for], label[id], button[id]')) {
    const id = el.htmlFor || (el.id === 'tiltLabel' ? 'tilt' : el.id);
    if (id in TIPS) bindTip(el, id);
  }
}
