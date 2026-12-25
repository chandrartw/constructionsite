// Earthworks on the live site grid: volume-conserving cut, fill and slumping (angle of repose).
import { SITE, clamp, sstep } from './core.js';
import { N, CELL } from './terrain.js';
const A = CELL * CELL; const ix = x => (x + SITE) / CELL;
export class Earth {
  constructor(t) { this.t = t; this.act = null; this.floor = new Float32Array(t.H); for (let i = 0; i < this.floor.length; i++)this.floor[i] = t.H[i] - Math.max(6, 0); this.listeners = []; this.moved = 0; }
  inside(x, z, m = 1.5) { return Math.abs(x) < SITE - m && Math.abs(z) < SITE - m; }
  wake(x0, y0, x1, y1) { const a = this.act; const P = 3; x0 = Math.max(2, x0 - P); y0 = Math.max(2, y0 - P); x1 = Math.min(N - 3, x1 + P); y1 = Math.min(N - 3, y1 + P); if (!a) this.act = [x0, y0, x1, y1, 40]; else { a[0] = Math.min(a[0], x0); a[1] = Math.min(a[1], y0); a[2] = Math.max(a[2], x1); a[3] = Math.max(a[3], y1); a[4] = 40; } }
  // remove everything above plane y(x,z) inside an oriented box; returns {v, sand}
  cut(cx, cz, ux, uz, halfL, halfW, yf, maxV = 1e9, soft = 0) {
    const t = this.t, r = Math.hypot(halfL, halfW), x0 = Math.max(3, Math.floor(ix(cx - r))), x1 = Math.min(N - 4, Math.ceil(ix(cx + r))), y0 = Math.max(3, Math.floor(ix(cz - r))), y1 = Math.min(N - 4, Math.ceil(ix(cz + r))); let v = 0, sv = 0, a = 1e9, b = 1e9, c = -1, d = -1;
    for (let j = y0; j <= y1; j++)for (let i = x0; i <= x1; i++) { const x = i * CELL - SITE - cx, z = j * CELL - SITE - cz, l = x * ux + z * uz, w = -x * uz + z * ux; if (Math.abs(l) > halfL || Math.abs(w) > halfW) continue; const o = j * N + i, y = Math.max(yf(l, w), this.floor[o]); let dh = t.H[o] - y; if (dh <= 0) continue; if (soft) dh = Math.min(dh, soft); if (v >= maxV) continue; const S = t.S[o]; t.H[o] -= dh; v += dh * A; sv += dh * A * S; const had = t.loose[o]; t.loose[o] = Math.max(0, had - dh); if (had - dh < .02) { t.S[o] = Math.max(0, S - dh * 1.2 * (had > 0 ? 1 : .15)); } t.D[o] = 1; t.P[o] *= .3; t.L[o] = Math.max(t.L[o], .55); if (i < a) a = i; if (i > c) c = i; if (j < b) b = j; if (j > d) d = j; }
    if (c >= 0) { t.touch(a, b, c, d); this.wake(a, b, c, d); this.moved += v; } return { v, sand: v ? sv / v : 0 };
  }
  // drop volume v (m3) as a soft mound of radius r
  add(cx, cz, v, sand = 0, r = .8, loose = .9) {
    if (v <= 0 || !this.inside(cx, cz)) return 0; const t = this.t, x0 = Math.max(3, Math.floor(ix(cx - r))), x1 = Math.min(N - 4, Math.ceil(ix(cx + r))), y0 = Math.max(3, Math.floor(ix(cz - r))), y1 = Math.min(N - 4, Math.ceil(ix(cz + r))); let s = 0; const w = []; for (let j = y0; j <= y1; j++)for (let i = x0; i <= x1; i++) { const d = Math.hypot(i * CELL - SITE - cx, j * CELL - SITE - cz) / r; const k = d < 1 ? (1 - d * d) * (1 - d * d) : 0; w.push(k); s += k; } if (!s) return 0; let q = 0;
    for (let j = y0; j <= y1; j++)for (let i = x0; i <= x1; i++) { const k = w[q++]; if (!k) continue; const o = j * N + i, dh = v * k / s / A; this.dep(o, dh, sand, loose); } t.touch(x0, y0, x1, y1); this.wake(x0, y0, x1, y1); return v;
  }
  dep(o, dh, sand, loose) { const t = this.t; t.H[o] += dh; const f = clamp(dh / .10, 0, 1); t.S[o] += (sand - t.S[o]) * f; t.L[o] += (loose - t.L[o]) * f; t.D[o] = Math.max(t.D[o], f); t.P[o] *= 1 - f; t.loose[o] += dh; }
  // blade / tracks pressing
  press(x, z, r, k, amount = 0) { const t = this.t, i0 = Math.round(ix(x)), j0 = Math.round(ix(z)), R = Math.ceil(r / CELL); if (i0 < R + 3 || j0 < R + 3 || i0 > N - R - 4 || j0 > N - R - 4) return; for (let j = -R; j <= R; j++)for (let i = -R; i <= R; i++) { if (i * i + j * j > R * R + .5) continue; const o = (j0 + j) * N + i0 + i; t.P[o] = Math.min(1, t.P[o] + k); t.L[o] = Math.max(0, t.L[o] - k * .8); t.D[o] = Math.min(1, t.D[o] + k * .10); if (amount && t.loose[o] > .02) { const d = Math.min(amount, t.loose[o]); t.H[o] -= d * .5; t.loose[o] -= d * .5; } } t.touch(i0 - R, j0 - R, i0 + R, j0 + R); }
  // thermal slumping; only loose material moves, undisturbed ground holds a steep face
  step() {
    const a = this.act; if (!a) return; if (--a[4] < 0) { this.act = null; return; } const { H, S, L, D, P, loose } = this.t; let mvd = 0, X0 = 1e9, Y0 = 1e9, X1 = -1, Y1 = -1; const rev = a[4] & 1; const nb = [1, -1, N, -N, N + 1, -N - 1, N - 1, -N + 1];
    for (let q = a[1]; q <= a[3]; q++) { const j = rev ? a[1] + a[3] - q : q; for (let p = a[0]; p <= a[2]; p++) { const i = rev ? a[0] + a[2] - p : p, o = j * N + i, h = H[o], lo = loose[o]; let best = 0, bo = 0, bd = 0; for (let k = 0; k < 8; k++) { const m = o + nb[k], len = k < 4 ? CELL : CELL * 1.41421; const rep = lo > .03 ? (S[o] > .5 ? .64 : .74) : 1.55; const ex = h - H[m] - rep * len; if (ex > best) { best = ex; bo = m; bd = len; } } if (best > .004) { let q2 = best * .40; if (lo > .03) q2 = Math.min(q2, lo); else q2 *= .5; H[o] -= q2; loose[o] = Math.max(0, lo - q2); this.dep(bo, q2, S[o] > .4 || lo > .03 ? S[o] : 0, Math.max(.5, L[o])); D[o] = 1; if (lo <= .03) L[o] = Math.max(L[o], .4); mvd += q2; if (i < X0) X0 = i; if (i > X1) X1 = i; if (j < Y0) Y0 = j; if (j > Y1) Y1 = j; } } }
    if (X1 >= 0) { this.t.touch(X0 - 1, Y0 - 1, X1 + 1, Y1 + 1); a[0] = Math.max(2, X0 - 3); a[1] = Math.max(2, Y0 - 3); a[2] = Math.min(N - 3, X1 + 3); a[3] = Math.min(N - 3, Y1 + 3); if (mvd > .02) a[4] = Math.max(a[4], 12); } else this.act = null; this.slump = mvd;
  }
  volumeAbove(x0, z0, x1, z1, y, sandOnly) { const t = this.t; let v = 0; for (let j = Math.ceil(ix(z0)); j <= ix(z1); j++)for (let i = Math.ceil(ix(x0)); i <= ix(x1); i++) { const o = j * N + i, d = t.H[o] - y; if (d > 0) v += d * A * (sandOnly ? t.S[o] : 1); } return v; }
}
