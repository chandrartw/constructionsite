// Shared state, maths, noise and asset loading.
import * as THREE from 'three';
export { THREE };
export const LAKE = -14, SITE = 80;                 // water level, half-size of the diggable site (m)
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapA = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
export function RNG(s) { s |= 0; const f = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.r = (a, b) => a + (b - a) * f(); f.pick = a => a[f() * a.length | 0]; f.n = () => (f() + f() + f() + f() - 2) * 1.2; return f; }
const hsh = (x, y, s) => { let h = s + Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function vnoise(x, y, s = 0) { const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); return lerp(lerp(hsh(xi, yi, s), hsh(xi + 1, yi, s), fx), lerp(hsh(xi, yi + 1, s), hsh(xi + 1, yi + 1, s), fx), fy) * 2 - 1; }
export function fbm(x, y, o = 4, s = 0) { let a = 1, r = 0, n = 0; for (let i = 0; i < o; i++) { r += a * vnoise(x, y, s + i * 17); n += a; a *= .5; const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6; x = t; } return r / n; }

// sun: azimuth 62 deg clockwise from north (-z), elevation 29 deg; same numbers as tools/bake_*.cpp
const el = 29 * Math.PI / 180, az = 62 * Math.PI / 180;
export const SUN = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
export const BASE = new URL('..', import.meta.url).href;
export const progress = { done: 0, total: 1, cb: null, tick(l) { this.done++; this.cb && this.cb(this.done / this.total, l); } };

// every download starts at once; whoever needs a file later picks up the copy that is already on its way
const early = new Map(); export const preload = l => { for (const u of l) { const p = fetchPixels(u); p.catch(() => { }); early.set(u, p); } progress.total = l.length; };
export const pixels = url => { const p = early.get(url); early.delete(url); return p || fetchPixels(url); };
async function fetchPixels(url) {
  const r = await fetch(BASE + 'assets/' + url); if (!r.ok) throw new Error('Could not load ' + url);
  const bm = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0); bm.close();
  progress.tick(url); return g.getImageData(0, 0, c.width, c.height);
}
export function tex(img, { srgb = false, wrap = THREE.RepeatWrapping, aniso = 8, mips = true, wrapT = wrap } = {}) {
  const t = new THREE.DataTexture(new Uint8Array(img.data.buffer), img.width, img.height, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = wrap; t.wrapT = wrapT; t.anisotropy = aniso;
  t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mips; t.needsUpdate = true; return t;
}
export function layers(imgs, srgb) {
  const w = imgs[0].width, d = new Uint8Array(w * w * 4 * imgs.length); imgs.forEach((m, i) => d.set(m.data, i * w * w * 4));
  const t = new THREE.DataArrayTexture(d, w, w, imgs.length); t.format = THREE.RGBAFormat; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
// height maps are stored as what is left after predicting each sample from its left, upper and upper-left neighbours (tools/pack_load.py)
export function heights(img, { lo, hi, q }) { const w = img.width, n = w * img.height, v = new Int32Array(n), o = new Float32Array(n), d = img.data, k = (hi - lo) / 65535 * q; for (let i = 0; i < n; i++) { const p = i * 4, z = d[p + 2] << 16 | d[p] << 8 | d[p + 1], x = i % w; v[i] = (z & 1 ? -(z + 1 >> 1) : z >> 1) + (x ? v[i - 1] : 0) + (i >= w ? v[i - w] : 0) - (x && i >= w ? v[i - w - 1] : 0); o[i] = lo + v[i] * k; } return o; }
