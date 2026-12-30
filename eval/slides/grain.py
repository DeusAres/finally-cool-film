"""A film's crystal area (films.js `grain.area`) from the diffuse rms granularity on its data sheet: 1000 x the deviation of the visual density at a gross
density of 1.0 through a 48 um aperture. The other way round, the figure our areas give. One population of crystals (GRAIN_BW, GRAIN_SLIDE), whose
variance the engine's formula gives (grain_hash.rs grain_dev); the dye clouds' blur is much smaller than the aperture: left out.
    python3 grain.py"""
import json, os, sys, numpy as np
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
APERTURE = np.pi * 24 ** 2                                       # um2
COUPLING, LAYERS = .7, np.array([1, 1, 3.])                      # look.js GRAIN: layer_coupling, layer_area
def rms(film, area, uniformity=(.97, .99, .97), dmin=.03):      # engine GrainParams' defaults
    d = json.load(open(f'{ROOT}/web/data/profiles/{film}.json'))['data']; a = lambda k: np.nan_to_num(np.array(d[k], float))
    curves, cd, base = a('density_curves'), a('channel_density'), a('base_density'); curves = curves - curves.min(0)
    wl = np.arange(380, 785, 5); seen = np.exp(-.5 * ((wl - 555) / 43) ** 2) * (cd.sum(1) > 0)   # the eye's V(lambda), near enough (a gaussian)
    vis = lambda c: -np.log10((seen * 10 ** -(cd @ c + base)).sum() / seen.sum())
    c = min(curves, key=lambda c: abs(vis(c) - 1)); g = np.array([(vis(c + e) - vis(c - e)) / .02 for e in .01 * np.eye(3)])
    top = curves.max(0) + dmin; p = (c + dmin) / top; var = top ** 2 * p * (1 - p * np.array(uniformity)) * area * LAYERS / APERTURE
    w = (1 - COUPLING) * g + COUPLING * g.mean()                 # each layer's own noise in the visual density, the coupling in it
    return 1000 * np.sqrt((w ** 2 * var).sum()), c
if __name__ == '__main__':
    for film, sheet in (('kodak_ektachrome_100', 8), ('kodak_kodachrome_64', 10)):   # E-4000, E-88 (06/2009)
        r, c = rms(film, 1); print(f'{film:22s} rms {sheet} at layers {c.round(2)}: area {(sheet / r) ** 2:.4f}')
