#!/usr/bin/env python3
"""Regression check: render eval/check/cases.json through the real app (headless Chromium, scripts/eval/render.cjs), measure each
render and compare with eval/check/baseline.json. Run it before every push that touches the look or the pipeline.

    python3 scripts/eval/check.py                 # build wasm, render, compare (exit 1 on a regression)
    python3 scripts/eval/check.py --no-build      # web/pkg already built
    python3 scripts/eval/check.py --update        # accept the current renders as the new baseline
    python3 scripts/eval/check.py --compare DIR   # also pixel-compare with the PNGs of an earlier run (refactors: expect 0);
                                                  # DIR = a copy of eval/out/check made before the change (it is overwritten)
    python3 scripts/eval/check.py --chart         # also the ColorChecker score (builds sf-eval, see build-sf-eval.sh)
    python3 scripts/eval/check.py --cases v4_cat,wall_burn
    python3 scripts/eval/check.py --auto          # the cases the changes since the deploy branch can move (see AUTO_* below)

Metrics per render (PNG of the app canvas, read as Display P3 as render.cjs writes it; exports: sRGB JPEG):
  bands    mean Lab a*/b* per L* band 3-20 / 20-40 / 40-60 / 60-80 / 80-101 (colour casts by tone: magenta fur, teal shadows)
  L        mean L*
  edges    "created edges": Sobel energy of the render not explained by a global tone map of the scene-linear source (posterisation,
           halos, contour lines); compare a case with its own baseline only, the level depends on the photo
  tex      median |L* - blur(L*, 1.5 px)| on the light areas (L* > 70): highlight texture
A case with "export": "export" | "exportIG" also exports (the raw decode / jpegli / border path) and measures the JPEG, its mat
(border, IG padding) cropped and downscaled to the preview's long side, as <case>_export (no edges: other pixels than the
source luma).
Outputs go to eval/out/check/ (git-ignored): <case>.png, <case>_export.jpg, metrics.json.
"""
import argparse, json, os, re, socket, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, sobel
from skimage import color

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'eval', 'out', 'check')
CACHE = os.path.join(ROOT, 'eval', 'out', 'cache')
BASELINE = os.path.join(ROOT, 'eval', 'check', 'baseline.json')
BANDS = ((3, 20), (20, 40), (40, 60), (60, 80), (80, 101))
# Allowed drift vs baseline (absolute): band a*/b* and mean L* in Lab units, created edges, texture.
TOL = {'band': 1.0, 'L': 1.0, 'edges': 0.05, 'tex': 0.03, 'chart': 0.15}


# --auto (user 2026-11-08: "a check for any change, even a tiny one, takes ages"): the full set took ~15 min (18 cases, full-size
# exports 85-100 s each); since 2026-12-11 it is 12 cases in ~190 s (eval/check/cases.json: the colour cases at a 600 px preview,
# ~4-10 s each; the two spatial ones at 2000 px; no full-size export). Measured: a 3 % red gain in the input pass moved a* by
# 1.2-3 units (tolerance 1.0) in every small case tried (v4_sea, v4_sea_frontier, v4_sky_bright, v4_buddha_ht, v4_orf).
# A change that only touches the interface, the overlays
# (film frame, dust: no case turns them on) or the docs cannot move a render's pixels, except through a default: the smoke set
# renders the default look once in the preview (v4_sea) and once through an export (jpeg_export_ig). Anything else
# (engine, wasm, app.js, the look's modules, the harness itself) runs the full set. Two Chromiums at once save only ~20 %
# (4 preview cases: 72 s at --jobs 1, 58 s at 2, 53 s at 4: SwiftShader is CPU bound), so --jobs stays 1.
DEPLOY = 'origin/claude/spektrafilm-mobile-web-har40e'
# Files that can move a render: the served app (web/, with the engine built into web/pkg: ENGINE), the check's own cases, baseline and
# harness, and the case photos. Docs, other scripts and unused samples cannot.
AUTO_RENDER = re.compile(r'^(web/|eval/check/|scripts/eval/(check\.py|render\.cjs)$)')
ENGINE = re.compile(r'^engine/(Cargo\.(toml|lock)|crates/(?!spektrafilm-eval/).*\.(rs|wgsl|toml))$')
AUTO_UI = re.compile(r'^((README|CHANGELOG)\.md|VERSION|CLAUDE\.md|eval/.*\.md|scripts/mascot/.*|web/index\.html|'
                     r'web/lib/(ui2|pill|motion|picture|mascot|rullino|ruler|tips|filmframe|dust|debuglog|android|resume|catalog|skin|scale|filmbands|rollview)\.js)$')
AUTO_SMOKE = ['v4_sea', 'jpeg_export_ig']


# Area checks (user 2026-11-12: "se modifichi solo la grana, controlli la grana; se modifichi il ritaglio, il ritaglio; se
# modifichi gli slider, gli slider"): each part of the app has its own check (scripts/eval/areas), run by --auto when a file of
# its area changed since the deploy branch; the photo cases only for what can move the look. geometry (pure functions, < 1 s)
# always runs. Area: (files, what it checks).
AREAS = {
    'geometry': (re.compile(r'^(web/lib/(tilt|cropui|filmframe|leak|phonelens)\.js|scripts/eval/areas/geometry\.mjs)$'),
                 'Raddrizza, Ritaglia, quarter turns, frame margins: invariants (node, < 1 s)'),
    'grain': (re.compile(r'^(web/pkg/.*|web/lib/(look|films)\.js|eval/grain/ours\.(py|cjs)|scripts/eval/areas/grain\.py|eval/check/grain_baseline\.json)$'),
              'a wedge with edges, Gold and Tri-X on the scanners: grain strength, colour, size, sharpness (~30 s)'),
    'sliders': (re.compile(r'^(web/app\.js|web/pkg/.*|web/lib/(look|films|lens|lens-gpu|leak|hypertone|invert|output|color|sliders)\.js|'
                           r'scripts/eval/areas/sliders\.cjs|eval/check/sliders_baseline\.json)$'),
                'every slider moves the image its way and by its size (~1 min)'),
    'switch': (re.compile(r'^(web/app\.js|web/pkg/.*|web/lib/(look|films|invert|common)\.js|scripts/eval/areas/switch\.cjs)$'),
               'another scanner or stock on an open photo: the pixels of a fresh page, the film not developed again (~20 s)'),
    'ui': (re.compile(r'^(web/index\.html|web/app\.js|web/lib/(ui2|pill|tips|motion|picture|sliders|ruler|rullino|viewport|cropui|filmframe|mascot|histogram|'
                      r'presets|library|util|skin|scale|filmbands|rollview)\.js|scripts/eval/areas/ui\.cjs)$'),
           'the interface driven by touch and by keys, phone upright and on its side, desktop, reduced motion (~1 min)'),
    'motion': (re.compile(r'^(web/index\.html|web/app\.js|web/lib/(motion|picture|ui2|pill|tips|viewport|cropui|loupe|mascot|library|skin|filmbands|rollview)\.js|scripts/eval/areas/motion\.cjs)$'),
               'the transitions: only what the compositor moves, at rest at the end, interrupted without a jump, taps taken meanwhile, reduced motion (~25 s)'),
    'export': (re.compile(r'^(web/index\.html|web/app\.js|web/lib/(ui2|pill|motion|picture|cropui|tilt|hypertone|filmframe|leak|phonelens|dust|encoder|library|viewport|roll|rollview)\.js|'
                          r'scripts/eval/areas/export\.cjs)$'),
               'the exported file: the same from Ritaglia, untouched by what moves meanwhile, offered as what it is (~1 min)'),
    'kept': (re.compile(r'^(web/app\.js|web/lib/(ui2|pill|motion|picture|library|films|phonelens|exif|raw|presets|resume|catalog|roll|rollview|filmbands)\.js|scripts/eval/areas/kept\.cjs)$'),
             'nothing asked for is lost on a slow network or a slow render: a stock, a preset, a slider, an unsaved file, the last photo or roll on a phone (~90 s)'),
    'memory': (re.compile(r'^(web/app\.js|web/pkg/.*|web/lib/(common|raw|lens-gpu)\.js|scripts/eval/areas/memory\.cjs)$'),
               'opens, turns, sliders, exports destroy no big GPU buffer, and hold only the known ones (~50 s)'),
    'movie': (re.compile(r'^(web/app\.js|web/lib/(cine|movie|phonelens|catalog|peek)\.js|web/vendor/fcv/.*|scripts/eval/areas/movie(\.cjs|_clip\.mov))$'),
              'a video: opened, its preview running and resting, Punto undone, the file with every frame and its sound, Ferma, a photo after it (~1 min)'),
}


def changed_files():
    """Files changed since the deploy branch (committed or not)."""
    git = lambda *a: subprocess.run(['git', '-C', ROOT, *a], capture_output=True, text=True, check=True).stdout.split()
    files = set(git('diff', '--name-only', f'{DEPLOY}...HEAD') + git('diff', '--name-only', 'HEAD'))
    # web/pkg is built, not in git: the engine sources it is built from stand for it (until 6.6 an engine change alone ran no check)
    if any(ENGINE.match(f) for f in files):
        files.add('web/pkg/')
    return sorted(files)


def auto_areas(changed):
    """The area checks the changes call for (geometry always), with the file that called each."""
    out = {'geometry': 'always'}
    for name, (rx, _) in AREAS.items():
        hit = next((f for f in changed if rx.match(f)), None)
        if hit:
            out[name] = hit
    return out


def run_area(name, port, update):
    """Run one area check; '' when it passed, else its report."""
    py, node = sys.executable, 'node'
    if name == 'geometry':
        cmd = [node, os.path.join(ROOT, 'scripts', 'eval', 'areas', 'geometry.mjs')]
    elif name == 'grain':
        cmd = [py, os.path.join(ROOT, 'scripts', 'eval', 'areas', 'grain.py')] + (['--update'] if update else [])
    elif name in ('switch', 'ui', 'motion', 'export', 'kept', 'memory', 'movie'):
        cmd = [node, os.path.join(ROOT, 'scripts', 'eval', 'areas', name + '.cjs'), f'http://127.0.0.1:{port}/index.html', sliders_photo()]
    else:
        cmd = [node, os.path.join(ROOT, 'scripts', 'eval', 'areas', 'sliders.cjs'), f'http://127.0.0.1:{port}/index.html', sliders_photo()] + (['--update'] if update else [])
    t0 = time.time()
    r = subprocess.run(cmd, capture_output=True, text=True, cwd=ROOT)
    out = (r.stdout + r.stderr).strip()
    print(f'area {name:9s} {out.splitlines()[-1] if out else "(no output)"} [{time.time() - t0:.0f} s]')
    return '' if r.returncode == 0 else out


def sliders_photo():
    """The sliders check's photo: a real Gold 200 scan (samples/kg200/IMG_1510) at 900 px (a small frame: ~3 min for every slider
    on SwiftShader instead of ~15 at the preview's 2000), fixed mtime (the grain seed)."""
    dst = os.path.join(ROOT, 'eval', 'out', 'areas', 'sliders_photo.jpg')
    if not os.path.exists(dst):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        im = Image.open(os.path.join(ROOT, 'samples', 'kg200', 'IMG_1510.jpeg')).convert('RGB')
        k = 900 / max(im.size)
        im.resize((round(im.size[0] * k), round(im.size[1] * k)), Image.LANCZOS).save(dst, quality=95)
    os.utime(dst, (1_700_000_000, 1_700_000_000))
    return dst


def auto_cases(cases, changed):
    """The photo cases for the changes: the smoke set unless a file that can change a render (AUTO_RENDER, or a case's photo)
    changed outside the interface (AUTO_UI)."""
    photos = {c['photo'] for c in cases.values()}
    other = [f for f in changed if (AUTO_RENDER.match(f) or f in photos) and not AUTO_UI.match(f)]
    if other:
        print(f'--auto: full set ({len(other)} file(s) that can change a render, e.g. {", ".join(other[:3])})')
        return cases
    print(f'--auto: smoke set {AUTO_SMOKE} (nothing that renders changed beyond the interface: {", ".join(changed) or "nothing"})')
    return {k: v for k, v in cases.items() if k in AUTO_SMOKE}


def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def pinned(photo):
    """A copy of the photo with a fixed mtime: the app's grain seed hashes name | size | lastModified, so a fresh checkout (other
    mtimes) would otherwise render a different grain and no two runs could be compared pixel for pixel."""
    d = os.path.join(CACHE, 'photos')
    os.makedirs(d, exist_ok=True)
    dst = os.path.join(d, os.path.basename(photo))
    src = os.path.join(ROOT, photo)
    if not os.path.exists(dst) or os.path.getsize(dst) != os.path.getsize(src):
        with open(src, 'rb') as f, open(dst, 'wb') as g:
            g.write(f.read())
    os.utime(dst, (1_700_000_000, 1_700_000_000))
    return dst


def render(port, photo, ui, out_png, query='', export=None):
    if export:
        ui = dict(ui, _export=out_png[:-4] + '_export.jpg', _exportBtn=export)
    r = subprocess.run(['node', os.path.join(ROOT, 'scripts', 'eval', 'render.cjs'), f'http://127.0.0.1:{port}/index.html{query}',
                        pinned(photo), out_png, json.dumps(ui)], capture_output=True, text=True)
    line = next((l for l in (r.stdout + r.stderr).splitlines() if l.startswith(('OK', 'ERR'))), 'ERR no output')
    return line


def source_luma(photo, side):
    """log2 scene luma of the photo at preview size `side` (eval/dng2npy.mjs, cached); None if unavailable."""
    os.makedirs(CACHE, exist_ok=True)
    npy = os.path.join(CACHE, f'{os.path.basename(photo)}_{side}.npy')
    if not os.path.exists(npy):
        r = subprocess.run(['node', os.path.join(ROOT, 'eval', 'dng2npy.mjs'), os.path.join(ROOT, photo), npy, str(side)],
                           capture_output=True, text=True, cwd=ROOT)
        if r.returncode or not os.path.exists(npy):
            return None
    x = np.load(npy).astype(np.float64)
    return np.log2(np.maximum(x @ [0.2627, 0.6780, 0.0593], 1e-6))


# The app's preview long side (web/lib/util.js, the one source), or the case's ?preview= (util.js: the small colour cases):
# the source luma and the exports are measured at that size.
PREVIEW_TUNED = int(re.search(r'PREVIEW_TUNED = (\d+)', open(os.path.join(ROOT, 'web', 'lib', 'util.js')).read()).group(1))


def side_of(case):
    m = re.search(r'[?&]preview=(\d+)', case.get('query', ''))
    return int(m.group(1)) if m else PREVIEW_TUNED


def rgb_to_xyz(primaries, white=(0.3127, 0.3290)):
    """Linear RGB -> XYZ (Y of white = 1) from xy primaries, as web/lib/color.js derives its matrices."""
    xyz = lambda x, y: np.array([x / y, 1.0, (1 - x - y) / y])
    P = np.stack([xyz(*p) for p in primaries], 1)
    return P * np.linalg.solve(P, xyz(*white))


# Display P3 primaries (web/lib/color.js PRIMARIES.p3); the transfer function is sRGB's.
P3_TO_XYZ = rgb_to_xyz([(0.68, 0.32), (0.265, 0.69), (0.15, 0.06)])
MAT_TOL = 6     # code values: a mat pixel differs from the corner's paper colour by JPEG noise only
MAT_INSET = 8   # px dropped inside the found box: the JPEG's 8x8 blocks ring up to a block edge (measured: 4 px with 2)


def crop_mat(rgb):
    """The image inside a uniform mat (export border, IG padding): the box of pixels that differ from the corner's colour."""
    diff = np.abs(rgb.astype(int) - rgb[0, 0].astype(int)).max(2) > MAT_TOL
    ys, xs = np.nonzero(diff.any(1))[0], np.nonzero(diff.any(0))[0]
    i = MAT_INSET
    return rgb[ys[0] + i:ys[-1] + 1 - i, xs[0] + i:xs[-1] + 1 - i] if len(ys) > 4 * i and len(xs) > 4 * i else rgb


def lab_of(path, side):
    """Lab of a render: the canvas PNG holds Display P3 code values; an exported JPEG is sRGB (web/lib/icc.js), its mat
    cropped and downscaled to the preview's size."""
    im = Image.open(path)
    p3 = path.endswith('.png')
    im = im.convert('RGB')
    if not p3:
        im = Image.fromarray(crop_mat(np.asarray(im)))
        im.thumbnail((side, side), Image.LANCZOS)
    if not p3:
        return color.rgb2lab(np.asarray(im) / 255.0)
    enc = np.asarray(im) / 255.0
    lin = np.where(enc <= 0.04045, enc / 12.92, ((enc + 0.055) / 1.055) ** 2.4)
    return color.xyz2lab(lin @ P3_TO_XYZ.T)


def measure(png, Ls, side):
    lab = lab_of(png, side)
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    m = {'L': round(float(L.mean()), 2), 'bands': {}}
    for lo, hi in BANDS:
        k = (L >= lo) & (L < hi)
        m['bands'][f'{lo}-{hi}'] = [round(float(a[k].mean()), 2), round(float(b[k].mean()), 2), round(float(k.mean()), 3)] if k.mean() > 0.005 else None
    lit = L > 70
    m['tex'] = round(float(np.median(np.abs(L - gaussian_filter(L, 1.5))[lit])), 3) if lit.mean() > 0.005 else None
    m['edges'] = None
    if Ls is not None and Ls.shape == L.shape:
        bins = np.clip(((Ls - Ls.min()) / (Ls.max() - Ls.min()) * 400).astype(int), 0, 399)
        sums, cnt = np.bincount(bins.ravel(), L.ravel(), 400), np.bincount(bins.ravel(), minlength=400)
        F = gaussian_filter((sums / np.maximum(cnt, 1))[bins], 1.0)   # the render's global tone map of the source (bin means)
        R = gaussian_filter(L, 1.0)
        g = lambda z: np.hypot(sobel(z, 0), sobel(z, 1))
        m['edges'] = round(float(np.maximum(g(R) - 1.5 * g(F) - 2.0, 0).mean()), 3)
    return m


def chart_score():
    lib = subprocess.run([os.path.join(ROOT, 'scripts', 'eval', 'build-sf-eval.sh')], capture_output=True, text=True, check=True).stdout.strip()
    env = dict(os.environ, LD_LIBRARY_PATH=lib)
    out = os.path.join(OUT, 'chart')
    subprocess.run([os.path.join(ROOT, 'engine', 'target', 'release', 'sf-eval'), 'chart', '--params', os.path.join(ROOT, 'eval', 'calib', 'look_v3.22.json'),
                    '--out', out, '--spec', os.path.join(ROOT, 'eval', 'gold200_spec.json'), '--data', os.path.join(ROOT, 'web', 'data')],
                   env=env, capture_output=True, check=True)
    return round(json.load(open(os.path.join(out, 'report.json')))['score'], 2)


def diffs(case, cur, base):
    """List of human-readable regressions of `cur` vs `base` for one case."""
    out = []
    if abs(cur['L'] - base['L']) > TOL['L']:
        out.append(f"L {base['L']} -> {cur['L']}")
    for band, v in cur['bands'].items():
        w = base['bands'].get(band)
        if v and w and (abs(v[0] - w[0]) > TOL['band'] or abs(v[1] - w[1]) > TOL['band']):
            out.append(f"L*{band} a/b {w[0]:+.1f}/{w[1]:+.1f} -> {v[0]:+.1f}/{v[1]:+.1f}")
    for k in ('edges', 'tex'):
        if cur.get(k) is not None and base.get(k) is not None and abs(cur[k] - base[k]) > TOL[k]:
            out.append(f"{k} {base[k]} -> {cur[k]}")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-build', action='store_true')
    ap.add_argument('--update', action='store_true')
    ap.add_argument('--compare')
    ap.add_argument('--chart', action='store_true')
    ap.add_argument('--cases')
    ap.add_argument('--auto', action='store_true')
    ap.add_argument('--area', help='area checks to run too (comma-separated: ' + ', '.join(AREAS) + ')')
    ap.add_argument('--area-only', action='store_true', help='only the area checks (no photo case): a quick look at one area')
    ap.add_argument('--jobs', type=int, default=1)   # one Chromium at a time: two (plus a raw export) ran this container out of memory
    a = ap.parse_args()

    cases = json.load(open(os.path.join(ROOT, 'eval', 'check', 'cases.json')))['cases']
    areas = {n: 'asked' for n in a.area.split(',')} if a.area else {}
    if a.auto:
        changed = changed_files()
        areas = {**auto_areas(changed), **areas}
        for n, why in areas.items():
            print(f'--auto: area {n} ({why}): {AREAS[n][1]}')
    if a.area_only:
        cases = {}
    elif a.cases:
        cases = {k: v for k, v in cases.items() if k in a.cases.split(',')}
    elif a.auto:
        cases = auto_cases(cases, changed)
    os.makedirs(OUT, exist_ok=True)
    if not a.no_build:
        subprocess.run([os.path.join(ROOT, 'scripts', 'build-web.sh')], check=True, capture_output=True)

    port = free_port()
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '-d', os.path.join(ROOT, 'web'), '--bind', '127.0.0.1', str(port)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(1)
        t0 = time.time()
        # the areas, one after the other, beside the photo cases (6.8: two Chromiums, ~4 GB in all; ~3.5 min instead of ~5)
        side = ThreadPoolExecutor(1)
        todo = {n: side.submit(run_area, n, port, a.update) for n in areas}
        with ThreadPoolExecutor(a.jobs) as ex:
            res = dict(zip(cases, ex.map(lambda kv: render(port, kv[1]['photo'], kv[1]['ui'], os.path.join(OUT, kv[0] + '.png'), kv[1].get('query', ''), kv[1].get('export')), cases.items())))
        print(f'renders: {len(cases)} in {time.time() - t0:.0f} s')
        area_bad = {n: r for n, f in todo.items() if (r := f.result())}
    finally:
        srv.terminate()

    luma = {}
    metrics, bad = {}, []
    for k, c in cases.items():
        if not res[k].startswith('OK'):
            bad.append(f'{k}: {res[k]}')
            continue
        side = side_of(c)
        if (c['photo'], side) not in luma:
            luma[c['photo'], side] = source_luma(c['photo'], side)
        metrics[k] = measure(os.path.join(OUT, k + '.png'), luma[c['photo'], side], side)
        if c.get('export'):
            metrics[k + '_export'] = measure(os.path.join(OUT, k + '_export.jpg'), None, side)
    if a.chart:
        metrics['_chart'] = chart_score()
    json.dump(metrics, open(os.path.join(OUT, 'metrics.json'), 'w'), indent=1)

    base = json.load(open(BASELINE)) if os.path.exists(BASELINE) else {}
    for k, m in metrics.items():
        if k == '_chart':
            if '_chart' in base and abs(m - base['_chart']) > TOL['chart']:
                bad.append(f"chart score {base['_chart']} -> {m}")
            print(f'{k:18s} score {m}')
            continue
        d = diffs(k, m, base[k]) if k in base else ['(no baseline)']
        b = ' '.join(f"{v[0]:+.1f}/{v[1]:+.1f}" if v else '  -  ' for v in m['bands'].values())
        print(f"{k:18s} L {m['L']:5.1f} edges {m['edges']} tex {m['tex']} | a/b by tone {b}" + (' | ' + '; '.join(d) if d else ''))
        if d and k in base:
            bad.append(f"{k}: {'; '.join(d)}")
    if a.compare:
        for k in metrics:
            p, q = os.path.join(OUT, k + '.png'), os.path.join(a.compare, k + '.png')
            if k != '_chart' and not k.endswith('_export') and os.path.exists(q):   # exports: JPEGs, not compared here
                x, y = np.asarray(Image.open(p)).astype(int), np.asarray(Image.open(q)).astype(int)
                dm = int(np.abs(x - y).max()) if x.shape == y.shape else -1
                print(f'pixels {k:18s} max diff {dm}')
                if dm:
                    bad.append(f'{k}: pixels differ from {a.compare} (max {dm})')

    for n, r in area_bad.items():
        bad.append(f'area {n}:\n    ' + '\n    '.join(r.splitlines()[-12:]))
    if a.update:
        base.update(metrics)
        json.dump(base, open(BASELINE, 'w'), indent=1, sort_keys=True)
        print(f'baseline updated: {BASELINE}')
        return 0
    if bad:
        print('\nREGRESSIONS / ERRORS:\n  ' + '\n  '.join(bad))
        return 1
    print('\nOK: no regression')
    return 0


if __name__ == '__main__':
    sys.exit(main())
