# Sharpness: each stock's own, from its data sheet (6.7)

Until 6.6 every stock spread the light alike (spektrafilm's one set of figures), and the GPU and the CPU did not agree on the tail's shape.
Kodak and Fuji publish each film's MTF; the engine's emulsion scatter is now fitted on it: two gaussians, shared by the layers, each layer with
its own share of the wide one (the red layer lies deepest and is always the softest).

- `bench.py [film]`: the engine's own MTF: sine gratings through the film on the CPU (sf-eval, ~2 s), layer by layer, read as a sheet's is.
  Before: 0.6 at 20 c/mm and still 0.34 at 80 (green); the sheets: ~1.0 and ~0.35.
- `fit.py`: the sheets' values and the fit (16 s for all). Fit against sheet: within ~0.05 from 20 to 100 c/mm; at 10 the sheets rise to
  1.1-1.2 (adjacency), ours to 0.95-1.03 (the DIR couplers' reach is spektrafilm's: left).

| stock | source |
|---|---|
| Ektar 100, Portra 160 / 400 / 800, Tri-X, T-Max 100 / 400 | Kodak's sheet, per layer |
| C200, X-Tra 400, Pro 400H | Fuji's sheet: one curve, taken as the green layer's; red and blue at the Portras' ratio (assumed) |
| Ektachrome 100, Kodachrome 64 | Kodak's E-4000, per layer; E-88 (06/2009), one curve, as Fuji's above |
| Gold 200, Ultramax 400 | no MTF published. The real charts' edges (../grain/edges.py) against Portra 400's on the same rolls: 0.85 / 0.9 at 20 c/mm on both scanners = a further 4.4 / 3.7 um |
| HP5, Delta 3200 = Tri-X; FP4 = T-Max 400 | estimates: no sheet; the real charts put them there, but that session's focus varies (T-Max 100 came out softest) |
| Phoenix, Sun-kissed = Gold | assumed, no data |

## Film x lens x scanner
Edges of the same negatives, MTF at 20 c/mm, real / ours without a lens: Noritsu Gold .39 / .69, Ultramax .43 / .76, Portra 400 .48 / .81,
Ektar .51 / .82; Frontier .32 / .56, .32 / .67, .36 / .64, .39 / .67. The ratio is 0.56-0.62 (Ultramax on the Frontier 0.48), and at 10, 20 and 30 c/mm it is one gaussian's, 8 um: the
taking lens and its focus, not the film nor the scanner. The phone has its own: on three sample raws the sharpest edges (5th-10th percentile)
measure 3-8 um, so the app adds 4 (look.js `LENS_BLUR_UM`).
