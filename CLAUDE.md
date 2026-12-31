# Working rules (finally-cool-film)

Personal, recreational project: Kodak Gold 200 + Frontier scan emulation, Rust/wasm engine on WebGPU, web app in `web/`.
The user writes Italian; answer in Italian, short, human bullet points.

## Goals (user, 2026-12-23) and when each is done
1. Every film has its own character: the user looks at their photos on Gold, Portra 400, X-Tra and says so. Done ("diciamo di sì", 2026-12-23).
2. Frontier and Noritsu each add their own touch: told apart on the same photo, and both liked. Same answer.
3. The page does not close on the iPhone 15: ten photos in a row opened, edited, exported. Likely fixed (6.12-6.15), not confirmed: a new crash log comes
   before any other work.
4. The interface is beautiful and consistent: film, edit, undo, export on the phone without explanations or cut text.
5. Fast, and the saved photo is the one on screen: the `export` area passes, a scanner switch takes under a second.
6. The photos cannot be told from analogue ones (user, 2026-12-26: "voglio tutto non distinguibile da analogica"). Done when a fresh `giurato`, shown only our photos and asked "film or digital?",
   no longer says "digital" with certainty: "film" or "maybe" is a pass (user, 2026-12-27). One judge a round, clean context, short answer: save tokens. How: `eval/giuria/README.md`.
   First what is wrong in general, on most photos; only then the fine tuning (user, 2026-12-27). A fault is measured on real scans before it is touched.

## Rules against going round in circles (user, 2026-12-23: goals "chiari e precisi", not work that is "ripetitivo")
1. One release, one theme, written in one sentence before starting.
2. A bug that ruins or loses photos ships alone, at once; it does not wait behind other work.
3. At most two quality rounds a release. Only what loses photos or edits, blocks the app or is worse than what is online blocks it; the rest goes on the list.
4. Once a release is frozen, every changed line answers a written blocker.
5. A colour is touched only if the difference shows in a before/after on at least 2 of 3 ordinary photos; at most two attempts a defect, then it is closed.
6. Never two finished releases waiting: publish or drop the first.

Known and left alone unless the user complains: X-Tra's greenish shadows (needs a photo of theirs), C200's warm dark greys (fixing them alone worsens it against
X-Tra), the Frontier's vivid reds moving with exposure (no fixed setting follows them), Phoenix / Sun-kissed being estimates (no real scans to fit).

## Branches and publishing
- `claude/spektrafilm-mobile-web-har40e` is the deploy branch (GitHub Pages). There is no `main`.
- Work on a side branch; publish (push to the deploy branch, bump `VERSION`) as soon as a release is ready: checks pass and
  nothing needs the user's review (a look change to judge, an open design question). Do not ask for an OK (user,
  2026-11-14: "pusha e basta"); ask only when something needs their review. Notify once GitHub Pages serves it (~3-4 min
  after the push).
- v4 is the default app since 4.0 (user's decision, without the planned blind test); v3 was removed in 5.2.

## How to change existing code
1. Read it all first (code, comments, `eval/*.md`, CHANGELOG.md entry). Many numbers have a measured reason; find it.
2. Understand why it is the way it is, and what it was fixing.
3. Say what is wrong with it (bug, duplication, dead path, number without a source) before changing it.
4. Fix while rewriting: no copy-paste of a broken pattern next to the fixed one.

## Code principles
- One source of truth: a parameter or formula lives in one place (e.g. `web/lib/look.js`, read by the app and by eval/appconst.py);
  callers import it. No re-stated constants in two files.
- No magic numbers: every tuned constant gets a comment with what it does and where the value came from (measurement,
  datasheet, user choice). Unverified values are marked as such.
- Stage boundaries: scene → film conversion → film + grain → lab → scanner look → output. A control belongs to exactly
  one stage; do not let a slider act in two stages (v3 did: do not go back).
- Match the surrounding style (comment density, naming); small functions over flags; delete dead code instead of
  commenting it out.
- Prefer measuring to guessing: `scripts/eval/check.py` (browser), `engine/target/release/sf-eval` (CPU, fast).

## Verification
- `python3 scripts/eval/check.py --auto --no-build` before every publish (after `scripts/build-web.sh` if the engine changed; ~3.5 min for
  everything: run it in the background). It runs the areas the changes touch beside the photo cases (scripts/eval/areas, check.py
  AREAS): geometry always, grain, sliders, switch, ui (the interface driven), motion (the transitions), export (the file is what was asked for), kept (nothing asked for is lost), movie (a video opened, previewed, developed), memory (GPU); the photo cases only for what can move the look: a smoke set unless something that
  renders changed beyond the interface (AUTO_RENDER / AUTO_UI / ENGINE), the full set then. One area alone: `--area NAME --area-only`.
  It shows what changed; an intended change is fine, an unexplained one is a bug. Never `--update` blindly (only `--update --cases
  NAMES` / `--area NAME --area-only --update` for the explained ones); never `--cases __none__`.
- Engine tests: `cargo test --release --workspace --exclude spektrafilm-wasm --features spektrafilm-gpu/wgpu-backend` in engine/, with
  VK_ICD_FILENAMES on Playwright's vk_swiftshader_icd.json (else the GPU tests skip silently) and LD_LIBRARY_PATH as
  scripts/eval/build-sf-eval.sh prints it.
- Quick measures of one thing: `eval/mtf/bench.py` (a stock's sharpness, 2 s), `eval/grain/ours.py` (grain and edges, 5 s a render).
- Show the user before/after images for any look change; numbers alone are not enough.
- Long jobs: check progress periodically and keep the user posted.
