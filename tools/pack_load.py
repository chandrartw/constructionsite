"""Load-time packing. usage: python3 tools/pack_load.py [imp dir]
 - height maps {far,mid}_h.webp from tools/pack.py -> prediction residuals, {far,mid}_p.webp (the _h files are removed)
 - ground textures -> one 512 px strip each for colour and normals, used until the full set has arrived
 - with an <imp dir> from tools/bake_trees.mjs: the distant-tree atlas"""
import sys, json, os, numpy as np
from PIL import Image
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'); LAY = ['grass', 'meadow', 'litter', 'dirt', 'sand', 'cliff', 'rubble']
def heights(nm, q):
    src = f'{A}/{nm}_h.webp'
    if not os.path.exists(src): return
    a = np.array(Image.open(src).convert('RGB')).astype(np.int64); w = (a[..., 0] * 256 + a[..., 1] + q // 2) // q
    p = np.pad(w, ((1, 0), (1, 0))); r = w - (p[1:, :-1] + p[:-1, 1:] - p[:-1, :-1]); z = np.where(r >= 0, 2 * r, -2 * r - 1); assert z.max() < 1 << 24
    Image.fromarray(np.dstack([z >> 8 & 255, z & 255, z >> 16]).astype('u1')).save(f'{A}/{nm}_p.webp', lossless=True, quality=100, method=5, exact=True)
    m = json.load(open(f'{A}/terrain.json')); m[nm]['q'] = q; json.dump(m, open(f'{A}/terrain.json', 'w'), separators=(',', ':')); os.remove(src)
def strips():
    lin = lambda v: np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4); srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - .055)
    for k in 'cn':
        out = []
        for l in LAY:
            v = np.array(Image.open(f'{A}/tex/{l}_{k}.webp').convert('RGB')) / 255; v = lin(v) if k == 'c' else v; h = v.reshape(512, 2, 512, 2, 3).mean((1, 3)); out.append(srgb(h) if k == 'c' else h)
        Image.fromarray((np.vstack(out) * 255 + .5).astype('u1')).save(f'{A}/tex/start_{k}.webp', quality=80, method=6)
def trees(d):
    c = np.fromfile(d + '/imp_c.raw', 'u1').reshape(1536, 2048, 4); n = np.fromfile(d + '/imp_n.raw', 'u1').reshape(1536, 2048, 4)
    Image.fromarray(c[..., :3]).save(f'{A}/tex/trees_c.webp', quality=90, method=6); Image.fromarray(n[..., :3]).save(f'{A}/tex/trees_n.webp', quality=90, method=6); Image.fromarray(c[..., 3]).convert('RGB').save(f'{A}/tex/trees_a.webp', lossless=True, method=6)
heights('far', 4); heights('mid', 1); strips()
if len(sys.argv) > 1: trees(sys.argv[1])
