# finally cool film

Porting mobile web di [spektrafilm](https://github.com/andreavolpato/spektrafilm): simulazione spettrale
di pellicola → scansione, nel browser via WebAssembly + WebGPU. Focus: Kodak Gold 200 da foto iPhone.

## Struttura

| Path | Cosa |
|---|---|
| `engine/` | motore Rust da [spektrafilm-rs](https://github.com/turbasvin/spektrafilm-rs) @ `9dd59b0` (GPL-3.0) + patch wasm/WebGPU (`spike/patches/`) + wrapper `spektrafilm-wasm` |
| `web/` | app: `index.html` (MVP) e `bench.html` (test GPU / diagnostica) |
| `web/data/` | profili pellicola (Gold 200 e le altre negative, `web/lib/films.js`) / Portra Endura, LUT spettrale, filtri neutri (CC BY-SA 4.0) |
| `spike/` | report della prova iniziale e patch al motore upstream |

## App

Novità di ogni versione: [`CHANGELOG.md`](CHANGELOG.md).

Una foto entra come luce della scena, viene registrata da una pellicola, poi scansionata. Ogni passo ha i suoi controlli:

| Passo | Cosa fa | Dove |
|---|---|---|
| **Ingresso** | JPEG / HEIC → luce della scena con un'inversa fissa; DNG, ORF Olympus, NEF Nikon → luce lineare Rec.2020 con la luce dello scatto | `web/lib/color.js`, `orf.js`, `nef.js` |
| **Obiettivo** | aberrazione, vignettatura, falloff, temperatura della luce, vividezza, texture, chiarezza | `web/lib/lens.js`, `lens-gpu.js` |
| **Pellicola** | 19 negative (due da cinepresa): sensibilità spettrale, curve, coloranti, maschera, diffusione e aloni, carattere | `web/lib/films.js`, `web/data/profiles/`, motore |
| **Grana** | cristalli e nuvolette di ogni pellicola, nel negativo | `eval/grain/README.md`, motore `grain_hash` |
| **Scanner** | Frontier SP-3000, Noritsu HS-1800 (ottica, AutoSetup, gradazione, colore, tasti del laboratorio) o Nessuno (inversione neutra) | `web/lib/look.js`, `invert.js`, motore `frontier.rs` |
| **Uscita** | sRGB, polvere e graffi, bordo e cornici, IG, JPEG (jpegli) con EXIF | `web/lib/output.js`, `dust.js`, `encoder.js` |

- Preview ed export usano lo stesso codice: l'export è a tasselli, e grana, polvere e obiettivo dipendono dalla posizione sul fotogramma
  da 36 mm, non dai pixel.
- I valori tarati stanno in `web/lib/look.js` (scanner, Gold) e `web/lib/films.js` (pellicole), ciascuno con la sua fonte; la storia delle tarature in `eval/V4.md`.
- Tocca la riga di stato per il **log**; se la scheda muore durante un export, al riavvio il log si apre da solo.

### Validazione

- Harness `eval/` (`sf-eval chart` e `sf-eval image`, vedi `eval/README.md`): renderizza la carta colori o una foto DNG
  con le impostazioni dell'app e misura il risultato. Non include grana, polvere, lens, Texture e Chiarezza.
- Spec di accettazione `eval/gold200_spec.json` (`eval/SPEC.md`): **confidenza bassa sui valori assoluti**. Nessuna carta Gold 200
  misurata disponibile; i target sono priori da curve qualitative, recensioni e tolleranze larghe. Non leggerli come misure.
- Score carta attuale: **97.2** (`eval/calib/CALIB.md`, ultima calibrazione con guardia AutoSetup e black point 0.022).

## Versione

Il numero mostrato nell'app (`v4.0 · dd/mm hh:mm`) viene dal file `VERSION`: si alza la seconda cifra a ogni rilascio; all’avvio e al ritorno in primo piano l’app legge `version.txt` (senza cache) e si ricarica da sola se c’è un deploy nuovo (con una foto aperta: “tocca per aggiornare”)
(v1.1, v1.2…) e la prima per i cambi grossi. L'id del commit resta solo nei parametri anti-cache dei file.

## Build locale

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.100
./scripts/build-web.sh          # → web/pkg
python3 -m http.server -d web   # WebGPU richiede https o localhost
```

## Deploy

`.github/workflows/pages.yml` builda e pubblica `web/` su GitHub Pages a ogni push su `main` o sul branch `claude/spektrafilm-mobile-web-har40e`, e manualmente (workflow_dispatch).
Una tantum: Settings → Pages → Source: **GitHub Actions**.

## Licenza

GPL-3.0 (derivato di spektrafilm / spektrafilm-rs). Profili e LUT: CC BY-SA 4.0.
