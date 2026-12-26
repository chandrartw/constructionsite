// Terrain: far raster (16 km), mid raster (2 km), live diggable site grid (160 m @ 25 cm).
import { THREE, RNG, SITE, LAKE, clamp, lerp, sstep, fbm, vnoise, pixels, layers, tex, heights, BASE } from './core.js';
import { world, U } from './shading.js';
export const N = SITE * 8 + 1, CELL = .25, CH = 32, NC = (N - 1) / CH;
const cub = (t, o) => { const t2 = t * t, t3 = t2 * t; o[0] = (-t + 2 * t2 - t3) * .5; o[1] = (2 - 5 * t2 + 3 * t3) * .5; o[2] = (t + 4 * t2 - 3 * t3) * .5; o[3] = (t3 - t2) * .5; }, wa = [0, 0, 0, 0], wb = [0, 0, 0, 0];
class Raster { constructor(m, h) { Object.assign(this, m); this.h = h; }
  at(x, z) { const n = this.n, u = clamp((x - this.org) / this.cell, 1, n - 3), v = clamp((z - this.org) / this.cell, 1, n - 3), i = u | 0, j = v | 0; cub(u - i, wa); cub(v - j, wb); let r = 0; for (let q = 0; q < 4; q++) { const o = (j - 1 + q) * n + i - 1; r += wb[q] * (wa[0] * this.h[o] + wa[1] * this.h[o + 1] + wa[2] * this.h[o + 2] + wa[3] * this.h[o + 3]); } return r; }
  normalTex() { const { n, h, cell } = this, d = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++)for (let i = 0; i < n; i++) { const a = j * n, l = i ? i - 1 : 0, r = i < n - 1 ? i + 1 : i, t = j ? j - 1 : 0, b = j < n - 1 ? j + 1 : j; const x = (h[a + l] - h[a + r]) / ((r - l) * cell), z = (h[t * n + i] - h[b * n + i]) / ((b - t) * cell), k = 1 / Math.sqrt(1 + x * x + z * z), p = (a + i) * 4; d[p] = (x * k * .5 + .5) * 255 + .5; d[p + 1] = (z * k * .5 + .5) * 255 + .5; d[p + 3] = 255; } return tex({ data: { buffer: d.buffer }, width: n, height: n }, { wrap: THREE.ClampToEdgeWrapping }); }
}
// the lake only needs the outline of the hills: same vertices, one in every 2 x 2 (or 4 x 4)
const coarse = (g, idx, n, st) => { if (n % st) st = 2; if (n % st) return g; const w = n + 1, full = new Uint8Array(n * n); for (let k = 0; k < idx.length; k += 6) full[(idx[k] / w | 0) * n + idx[k] % w] = 1; const out = []; for (let j = 0; j < n; j += st) for (let i = 0; i < n; i += st) { let all = 1; for (let b = 0; b < st; b++) for (let a = 0; a < st; a++) all &= full[(j + b) * n + i + a]; const q = (s, x, y) => { const o = y * w + x; out.push(o, o + s * w, o + s, o + s, o + s * w, o + s * w + s); }; if (all) q(st, i, j); else for (let b = 0; b < st; b++) for (let a = 0; a < st; a++) if (full[(j + b) * n + i + a]) q(1, i + a, j + b); } const c = new THREE.BufferGeometry(); c.setAttribute('position', g.attributes.position); c.setAttribute('normal', g.attributes.normal); c.setIndex(out); c.boundingSphere = g.boundingSphere; return c; };
const strip = (m, srgb) => layers(LAY.map((_, i) => ({ width: m.width, data: m.data.subarray(i * m.width * m.width * 4, (i + 1) * m.width * m.width * 4) })), srgb);
const LAY = ['grass', 'meadow', 'litter', 'dirt', 'sand', 'cliff', 'rubble'];
export class Terrain {
  static fetchInfo() { return Terrain.info = fetch(BASE + 'assets/terrain.json').then(r => r.json()); }
  static files = ['far_p.webp', 'mid_p.webp', 'far_a.webp', 'far_b.webp', 'mid_a.webp', 'mid_b.webp', 'tex/start_c.webp', 'tex/start_n.webp'];
  constructor() { this.group = new THREE.Group(); this.dirty = null; this.lodCount = [0, 0, 0]; }
  async load() {
    const meta = this.meta = await (Terrain.info || Terrain.fetchInfo());
    const [fh, mh, fa, fb, ma, mb, sc, sn] = await Promise.all(Terrain.files.map(pixels));
    this.far = new Raster(meta.far, heights(fh, meta.far)); this.mid = new Raster(meta.mid, heights(mh, meta.mid));
    this.forestPix = ma; this.farPix = fa; this.roads = meta.roads;
    const C = { wrap: THREE.ClampToEdgeWrapping };
    const u = this.uni = { tAlb: { value: strip(sc, true) }, tNrm: { value: strip(sn, false) }, uFarN: { value: this.far.normalTex() }, uMidN: { value: this.mid.normalTex() }, uFarB: { value: tex(fb, C) }, uMidA: { value: tex(ma, C) }, uNoise: { value: this.noiseTex() } };
    U.uFarA.value = tex(fa, C); U.uMidB.value = tex(mb, C); U.uNoise = u.uNoise;
    { const k = new THREE.DataTexture(new Uint8Array([128, 0, 0, 255]), 1, 1); k.needsUpdate = true; this.uni.uMark = { value: k }; } this.initSite(); this.buildSite(); this.buildRings(); return this;
  }
  // The game starts on half-size ground textures. The full set follows in the background and is swapped in.
  full() { return this._full || (this._full = (async () => { for (const [k, u, srgb] of [['c', 'tAlb', true], ['n', 'tNrm', false]]) { const t = layers(await Promise.all(LAY.map(l => pixels(`tex/${l}_${k}.webp`))), srgb), old = this.uni[u].value; this.uni[u].value = t; old.dispose(); } })().catch(e => { this._full = null; console.warn('Full ground textures did not load', e); })); }
  noiseTex() { const n = 256, d = new Uint8Array(n * n * 4), f = (x, y, c, o, s) => { let a = 1, r = 0, t = 0; for (let k = 0; k < o; k++) { const q = c << k, u = x / n * q, v = y / n * q, ui = Math.floor(u), vi = Math.floor(v); let fu = u - ui, fv = v - vi; fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv); const g = (i, j) => { let h = s + k * 7 + Math.imul(((ui + i) % q), 374761393) + Math.imul(((vi + j) % q), 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }; r += a * lerp(lerp(g(0, 0), g(1, 0), fu), lerp(g(0, 1), g(1, 1), fu), fv); t += a; a *= .55; } return r / t; };
    for (let j = 0; j < n; j++)for (let i = 0; i < n; i++) { const p = (j * n + i) * 4; const q = v => clamp((v - .5) * 1.7 + .5, 0, 1) * 255; d[p] = q(f(i, j, 4, 6, 1)); d[p + 1] = q(f(i, j, 8, 5, 91)); d[p + 2] = q(f(i, j, 32, 3, 51)); d[p + 3] = q(f(i, j, 3, 3, 71)); } return tex({ data: { buffer: d.buffer }, width: n, height: n }); }
  // ---- heights
  detail(x, z) { return .16 * fbm(x * .21, z * .21, 3, 5) + .05 * vnoise(x * 1.3, z * 1.3, 9); }
  baseAt(x, z) { const m = Math.max(Math.abs(x), Math.abs(z)); if (m > 1000) return this.far.at(x, z); let h = this.mid.at(x, z); if (m < 420) h += this.detail(x, z) * sstep(420, 300, m); return h; }
  heightAt(x, z) { const u = (x + SITE) / CELL, v = (z + SITE) / CELL; if (u < 0 || v < 0 || u >= N - 1 || v >= N - 1) return this.baseAt(x, z); const i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * N + i, H = this.H; return (a + b < 1) ? H[o] + a * (H[o + 1] - H[o]) + b * (H[o + N] - H[o]) : H[o + N + 1] + (1 - a) * (H[o + N] - H[o + N + 1]) + (1 - b) * (H[o + 1] - H[o + N + 1]); }
  normalAt(x, z, e = .5, out = new THREE.Vector3()) { return out.set(this.heightAt(x - e, z) - this.heightAt(x + e, z), 2 * e, this.heightAt(x, z - e) - this.heightAt(x, z + e)).normalize(); }
  forestAt(x, z) { const far = Math.max(Math.abs(x), Math.abs(z)) > 1000, p = far ? this.farPix : this.forestPix, r = far ? this.far : this.mid, i = clamp(Math.round((x - r.org) / r.cell), 0, r.n - 1), j = clamp(Math.round((z - r.org) / r.cell), 0, r.n - 1); return p.data[(j * r.n + i) * 4 + 1] / 255; }
  roadAt(x, z) { const r = this.mid; if (Math.max(Math.abs(x), Math.abs(z)) > 1000) return 0; const i = Math.round((x - r.org) / r.cell), j = Math.round((z - r.org) / r.cell); return this.forestPix.data[(j * r.n + i) * 4] / 255; }
  // ---- site grid. H height, S sand 0..1, L loose, D bare-soil 0..1, P compaction
  // a stockpile is built from tipped loads: cones on its flanks, tongues that ran down the face, scarps where it let go
  stock(x, z, s) {
    if (!this.tips) { const R = RNG(61), T = this.tips = []; for (const [cx, cz, r, n] of [[-41, 27, 11.5, 13], [-28, 32, 8.5, 9], [-51, 19, 7.5, 8], [-38, 38, 7.5, 7]]) for (let i = 0; i < n; i++) { const a = i / n * 6.283 + R.r(-.3, .3), d = r * R.r(.62, 1.02); T.push([cx + Math.cos(a) * d * 1.2, cz + Math.sin(a) * d, R.r(.65, 1.25), R() * 9]); } }
    const w = .5 * fbm(x * .55, z * .55, 3, 71), g = fbm(x * .16 + 3, z * .16, 3, 72); if (s > .05) { const k = sstep(.05, .9, s) * sstep(4.7, 3.4, s); s += k * (.34 * g + .30 * w); const sc = fbm(x * .30, z * .30, 2, 74); s -= k * .20 * sstep(.05, .14, sc) * sstep(.42, .16, sc); s += .055 * vnoise(x * 2.1, z * 2.1, 75) * sstep(.1, .6, s); }
    for (const t of this.tips) { const dx = x - t[0], dz = z - t[1]; if (dx * dx + dz * dz > 9) continue; const a = Math.atan2(dz, dx), d = Math.hypot(dx, dz) * (1 + .10 * Math.sin(a * 3 + t[3]) + .05 * Math.sin(a * 7 + t[3] * 2)) + .12 * w; const c = t[2] - Math.sqrt(d * d + .10) * .66 + .2; const q = c - s; if (q > -.5) s = q > .5 ? c : s + (q + .5) * (q + .5) / 2; }
    return Math.max(0, s);
  }
  initSite() {
    const n2 = N * N; this.H = new Float32Array(n2); this.S = new Float32Array(n2); this.L = new Float32Array(n2); this.D = new Float32Array(n2); this.P = new Float32Array(n2); this.loose = new Float32Array(n2);
    const H = this.H; for (let j = 0; j < N; j++)for (let i = 0; i < N; i++) {
      const x = i * CELL - SITE, z = j * CELL - SITE, o = j * N + i; let h = this.baseAt(x, z); const n = fbm(x * .05, z * .05, 4, 33), n2 = fbm(x * .35, z * .35, 3, 12);
      const pd = Math.cbrt(Math.pow(Math.abs(x) / 73, 3) + Math.pow(Math.abs(z + 2) / 53, 3)) + .10 * n + .03 * n2; let d = sstep(1.05, .93, pd); d = Math.max(d, this.roadAt(x, z));
      const q = Math.hypot((x - 66) / 47, (z - 34) / 37) + .1 * n; d = Math.max(d, sstep(1.12, 1.0, q));
      // sand deposit: overlapping dunes in the south-west
      let s = 0; for (const [cx, cz, r, hh, e] of [[-41, 27, 13.5, 4.6, 1.25], [-28, 32, 10, 3.3, 1.1], [-51, 19, 8.5, 2.5, 1], [-38, 38, 9, 2.6, 1.4]]) { const dd = Math.hypot((x - cx) / e, z - cz) / r + .05 * n2 + .05 * n; s = Math.max(s, hh * Math.max(0, 1 - Math.pow(dd, 1.35))); }
      s = this.stock(x, z, s);
      if (s > 0) { h += s; this.S[o] = sstep(0, .12, s); this.L[o] = .15; this.loose[o] = s; d = 1; } else { const m = Math.hypot((x + 40) / 1.15, z - 29); this.S[o] = sstep(23, 15, m + 5 * n + 2 * n2) * .75; }
      // rubble toe under the quarry wall
      H[o] = h; this.D[o] = d;
    }
    this.A = new Uint8Array(n2 * 4); this.B = new Uint8Array(n2 * 4); this.pack(0, 0, N, N);
    const F = (d, f, t) => { const q = new THREE.DataTexture(d, N, N, f, t); q.magFilter = q.minFilter = t === THREE.FloatType ? THREE.NearestFilter : THREE.LinearFilter; q.needsUpdate = true; return q; };
    this.tH = F(this.H, THREE.RedFormat, THREE.FloatType); this.tA = F(this.A, THREE.RGBAFormat, THREE.UnsignedByteType); this.tB = F(this.B, THREE.RGBAFormat, THREE.UnsignedByteType);
    Object.assign(this.uni, { uH: { value: this.tH }, uSA: { value: this.tA }, uSB: { value: this.tB } }); U.uH = this.uni.uH; U.uSA = this.uni.uSA;
    this.cmin = new Float32Array(NC * NC); this.cmax = new Float32Array(NC * NC); for (let c = 0; c < NC * NC; c++)this.bound(c);
  }
  bound(c) { const cx = c % NC, cz = c / NC | 0; let a = 1e9, b = -1e9; for (let j = 0; j <= CH; j += 2)for (let i = 0; i <= CH; i += 2) { const h = this.H[(cz * CH + j) * N + cx * CH + i]; if (h < a) a = h; if (h > b) b = h; } this.cmin[c] = a - .5; this.cmax[c] = b + .5; }
  pack(x0, y0, x1, y1) { const { H, S, L, D, P, A, B } = this; for (let j = y0; j < y1; j++)for (let i = x0; i < x1; i++) { const o = j * N + i, l = i ? o - 1 : o, r = i < N - 1 ? o + 1 : o, t = j ? o - N : o, b = j < N - 1 ? o + N : o, x = (H[l] - H[r]) / ((r - l) * CELL), z = (H[t] - H[b]) / ((b - t) / N * CELL), k = 1 / Math.sqrt(1 + x * x + z * z), p = o * 4; A[p] = (x * k * .5 + .5) * 255 + .5; A[p + 1] = (z * k * .5 + .5) * 255 + .5; A[p + 2] = clamp(S[o], 0, 1) * 255; A[p + 3] = clamp(D[o], 0, 1) * 255; B[p] = clamp(L[o], 0, 1) * 255; B[p + 1] = clamp(P[o], 0, 1) * 255; B[p + 2] = 0; B[p + 3] = 255; } }
  touch(x0, y0, x1, y1) { x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(N, x1 + 2); y1 = Math.min(N, y1 + 2); const d = this.dirty; if (!d) this.dirty = [x0, y0, x1, y1]; else { d[0] = Math.min(d[0], x0); d[1] = Math.min(d[1], y0); d[2] = Math.max(d[2], x1); d[3] = Math.max(d[3], y1); } }
  flush(renderer) {
    const d = this.dirty; if (!d) return; this.dirty = null; const [x0, y0, x1, y1] = d; if (x1 <= x0 || y1 <= y0) return; { const cx = (x0 + x1) / 2 * CELL - SITE, cz = (y0 + y1) / 2 * CELL - SITE, b = this.near, r = Math.hypot(x1 - x0, y1 - y0) * CELL / 2; if (!b || !b.hit(cx, this.heightAt(cx, cz), cz, -r - b.w * .16)) this.moved = true; } this.pack(x0, y0, x1, y1);
    for (let cz = Math.max(0, (y0 - 1) / CH | 0); cz <= Math.min(NC - 1, y1 / CH | 0); cz++)for (let cx = Math.max(0, (x0 - 1) / CH | 0); cx <= Math.min(NC - 1, x1 / CH | 0); cx++)this.bound(cz * NC + cx);
    const gl = renderer.getContext(); const up = (t, fmt, ty, data) => { const w = renderer.properties.get(t).__webglTexture; if (!w) return; renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D, w); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, N); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, fmt, ty, data); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); };
    up(this.tH, gl.RED, gl.FLOAT, this.H); up(this.tA, gl.RGBA, gl.UNSIGNED_BYTE, this.A); up(this.tB, gl.RGBA, gl.UNSIGNED_BYTE, this.B);
  }
  // ---- meshes
  material(site) {
    const fPars = /*glsl*/`
precision highp sampler2DArray; uniform sampler2DArray tAlb,tNrm; uniform sampler2D uFarN,uMidN,uFarB,uMidA,uNoise,uSA,uSB,uMark;
vec3 gN; vec3 gT; float gAO,gRough;
struct Lay{vec3 c;vec3 n;};
vec2 gCr=vec2(0.); float canop=0.;
// jittered crowns: x = height across the crown, y = random; gCr = slope. Fades to its mean before it can alias.
vec2 crowns(vec2 p,float s,float dist){ vec2 g=p/s,ig=floor(g),f=g-ig; float bd=9.,br=.5; vec2 bv=vec2(0.); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 c=vec2(i,j),h=fract(sin(vec2(dot(ig+c,vec2(127.1,311.7)),dot(ig+c,vec2(269.5,183.3))))*43758.5453); vec2 v=c+h*.85+.07-f; float r=.55+.45*h.x,d=dot(v,v)/(r*r); if(d<bd){bd=d;bv=v/r;br=h.y;} } float k=1.-smoothstep(.0,1.,length(fwidth(g))*1.1); float H=sqrt(max(0.,1.-bd*1.15)); gCr=vec2(-bv.x,-bv.y)*vec2(-1.,1.)*0.; gCr=bv*1.5*k*step(bd,.95); return vec2(mix(.52,H,k),mix(.5,br,k)); }
Lay lay(vec2 p,float l,vec2 dx,vec2 dy){ Lay o; o.c=textureGrad(tAlb,vec3(p,l),dx,dy).rgb; o.n=textureGrad(tNrm,vec3(p,l),dx,dy).rgb; o.n.xy=o.n.xy*2.-1.; return o; }
// two octaves of the same photo texture, swapped by noise, to break repetition
Lay lay2(vec2 p,float l,vec2 dx,vec2 dy,float k,float far){ mat2 R=mat2(.8,-.6,.6,.8); Lay a=lay(p,l,dx,dy); if(k>.02||far>.02){ mat2 Q=R*.37; Lay b=lay(Q*p+.31,l,Q*dx,Q*dy); float w=max(k,far); a.c=mix(a.c,b.c,w); vec2 bn=transpose(R)*b.n.xy; a.n=mix(a.n,vec3(bn,b.n.z),w);} return a; }
vec3 lum(vec3 c,float g){ return mix(vec3(dot(c,vec3(.3,.59,.11))),c,g); }`;
    const fMap = /*glsl*/`{
 vec3 P=vWP; vec2 q=P.xz; vec2 ddx=dFdx(q),ddy=dFdy(q); float dist=length(P-cameraPosition); float e=max(abs(q.x),abs(q.y));
 vec2 mark=vec2(0.); vec3 gSl=vec3(0.); vec3 nMid; float sand=0.,dirt=0.,loose=0.,pack=0.,forest,road=0.; gAO=1.;
 vec4 nz=texture2D(uNoise,q/61.),nf=texture2D(uNoise,q/9.7+.37),nl=texture2D(uNoise,q/640.+.13),nv=texture2D(uNoise,q/3100.+.4);
 #ifdef SITE_GRID
  vec2 su=(q/${SITE}.*.5+.5)*(${N - 1}./${N}.)+.5/${N}.; vec4 A=texture2D(uSA,su),B=texture2D(uSB,su); nMid=vec3(A.x*2.-1.,0.,A.y*2.-1.); nMid.y=sqrt(max(.0004,1.-dot(nMid.xz,nMid.xz))); nMid=normalize(nMid); sand=A.z; dirt=A.w; loose=B.x; pack=B.y; vec4 ma=texture2D(uMidA,q/2048.+.5+.5/1024.); forest=ma.g; gAO=mix(ma.b,1.,.75);
 #else
  if(e<1000.){ vec2 mu=q/2048.+.5+.5/1024.; vec2 n2=texture2D(uMidN,mu).xy*2.-1.; nMid=vec3(n2.x,0.,n2.y); vec4 ma=texture2D(uMidA,mu); road=ma.r; forest=ma.g; gAO=ma.b; dirt=smoothstep(.25,.75,road+(nf.r-.5)*.5); }
  else { vec2 fu=q/16384.+.5+.5/2048.; vec2 n2=texture2D(uFarN,fu).xy*2.-1.; nMid=vec3(n2.x,0.,n2.y); vec4 fa=texture2D(uFarA,fu); forest=fa.g; gAO=fa.b; }
  nMid.y=sqrt(max(.0004,1.-dot(nMid.xz,nMid.xz))); nMid=normalize(nMid);
 #endif
 float up=nMid.y, H=P.y; vec3 c=vec3(0.); vec2 dn=vec2(0.); float rough=.95;
 float farK=smoothstep(40.,220.,dist);
 float volc=smoothstep(3300.,2300.,length(q-vec2(-500.,-6300.))+nl.r*900.)*step(1000.,e);
 float ashK=smoothstep(560.,980.,H+(nl.g-.5)*420.)*volc;
 float steep=mix(smoothstep(.70,.58,up+(nz.g-.5)*.10+(nf.r-.5)*.06),smoothstep(.745,.655,up+(nz.g-.5)*.12+(nf.g-.5)*.13),step(e,130.));
 #ifdef SITE_GRID
  steep*=1.-sand; steep*=smoothstep(.0,.25,1.-loose);
  steep=max(steep,smoothstep(.90,.80,up)*dirt*(1.-sand)*(1.-loose)*smoothstep(1.6,3.2,H+nz.r));
 #endif
 float hl=smoothstep(130.,190.,e)*(1.-smoothstep(900.,1000.,e)); if(hl>0.){ float br=texture2D(uNoise,vec2(q.x*.7+P.y*.4,q.y*.7-P.y*.4)/47.).r*.6+texture2D(uNoise,vec2(q.x+P.y,q.y)/173.+.6).g*.55; steep*=mix(1.,smoothstep(.47,.60,br),hl); }
 float shore=smoothstep(1.5,.15,H-(${LAKE}.)+(nz.r-.5)*1.3)*step(e,1000.);
 dirt=max(dirt,shore*.8);
 // --- grassland: green valley floor drying to golden savanna on sunny slopes
 float dry=clamp(.40+(nl.r-.5)*1.5+(nv.g-.5)*.9+(1.-up)*.7-smoothstep(120.,-10.,H)*.22+(nz.r-.5)*.35,0.,1.);
 float wg=(1.-dirt)*(1.-steep)*(1.-ashK);
 if(wg>.01){ Lay a=lay2(q/2.6,0.,ddx/2.6,ddy/2.6,smoothstep(.45,.6,nz.g),farK); Lay b=lay2(q/2.9+.5,1.,ddx/2.9,ddy/2.9,smoothstep(.4,.6,nf.g)*.8,farK); float m=smoothstep(.35,.65,nz.r+(a.n.z-b.n.z)*.3); 
  vec3 gc=mix(a.c,b.c*1.25,m*.55); float l=dot(gc,vec3(.3,.59,.11)); vec3 lush=vec3(.085,.128,.030),gold=vec3(.330,.265,.105); vec3 tint=mix(lush,gold,dry*.92); gc=mix(gc,tint*(l/.17),mix(.62,.88,farK)); gc*=mix(1.,.80+.4*nf.r,1.-farK*.6); 
  // forest floor
  float ff=smoothstep(.25,.6,forest+(nz.b-.5)*.3); if(ff>.01){ Lay t=lay2(q/2.2,2.,ddx/2.2,ddy/2.2,smoothstep(.45,.6,nz.g),farK); vec3 nd=lum(t.c,.6)*vec3(.80,.60,.40)*.72; float um=smoothstep(.35,.7,nz.b*.6+nf.r*.5); nd=mix(nd,gc*.62,um*.65); gc=mix(gc,nd,ff); a.n=mix(a.n,t.n,ff);
   // unresolved canopy beyond the individually placed trees
   float cn=smoothstep(1150.,1500.,max(e,0.)); if(cn>0.){ vec2 cr=crowns(q,11.,dist); float bl=texture2D(uNoise,q/210.).b; vec3 cc=mix(vec3(.030,.048,.020),vec3(.092,.122,.044),cr.x*.75+bl*.35); cc=mix(cc,cc*vec3(1.30,1.08,.75),nl.g*.8); float cm=cn*smoothstep(.40,.56,forest*.95+(cr.y-.5)*.55+(nz.b-.5)*.25); gc=mix(gc,cc,cm); canop=cm; dn+=gCr*cm; } }
  // hollows stay damp: darker and greener; spurs are bleached. Unresolved heather and bracken only as a soft tint.
  { float far=smoothstep(110.,260.,dist)*step(130.,e); if(far>0.){ float hol=smoothstep(.97,.72,gAO+(nz.g-.5)*.10); gc=mix(gc,gc*vec3(.50,.66,.52),hol*far*.85); gc*=mix(1.,1.12,smoothstep(.93,1.,gAO)*far); float br=texture2D(uNoise,q/27.+.2).r*.55+texture2D(uNoise,q/113.+.6).g*.45; gc=mix(gc,gc*vec3(.62,.66,.60),smoothstep(.44,.66,br)*far*.55*(1.-forest)); } }
  c+=gc*wg; dn+=mix(a.n.xy,b.n.xy,m*.5)*wg*.9; }
 // --- bare soil, haul roads
 float wd=dirt*(1.-steep)*(1.-sand);
 if(wd>.01){ Lay a=lay2(q/2.4,3.,ddx/2.4,ddy/2.4,smoothstep(.4,.6,nz.g),farK); vec3 so=lum(a.c,.8)*vec3(1.62,1.36,1.10); so*=mix(.78,1.18,nz.r)*mix(.9,1.1,nf.r); so=mix(so,so*vec3(1.12,1.0,.86),nl.r); so*=mix(1.,.66,loose); so*=mix(1.,.86,pack*.7); float damp_=smoothstep(.52,.74,nl.b*.45+nz.g*.35+nf.r*.25)*(1.-loose); so*=mix(vec3(1.),vec3(.62,.58,.56),damp_*.75); rough=mix(rough,.78,damp_);
  float gr=smoothstep(.55,.75,nz.b*.5+nf.g*.5)*(1.-loose)*.7; if(gr>.01){ Lay r=lay(q/1.7,6.,ddx/1.7,ddy/1.7); so=mix(so,lum(r.c,.35)*vec3(1.9,1.72,1.5),gr*smoothstep(.45,.7,r.n.z)*.55); a.n.xy=mix(a.n.xy,r.n.xy,gr*.5);} 
  so=mix(so,so*.30,shore); rough=mix(rough,.45,shore*smoothstep(.75,.1,H-(${LAKE}.)));
  c+=so*wd; dn+=a.n.xy*wd*(mix(.85,.40,pack)*mix(.55,1.15,nf.g)+loose*1.3); }
 #ifdef SITE_GRID
 { float px=1./4096.; vec2 mu=q/160.+.5; float mk=smoothstep(.10,.45,pack)*(1.-steep)*smoothstep(.4,.9,dirt); if(mk>.01&&dist<130.){ vec2 m0=texture2D(uMark,mu).rg; float mx=texture2D(uMark,mu+vec2(px,0.)).r-texture2D(uMark,mu-vec2(px,0.)).r,mz=texture2D(uMark,mu+vec2(0.,px)).r-texture2D(uMark,mu-vec2(0.,px)).r; mark=vec2(mx,mz)*mk; c*=mix(1.,.70,m0.g*mk*smoothstep(-.02,.2,.62-m0.r)); } }
 #endif
 // --- sand
 if(sand>.01){ float ws=sand*(1.-steep*(1.-sand)); Lay a=lay2(q/2.1,4.,ddx/2.1,ddy/2.1,.0,farK); vec3 sc=a.c*vec3(1.02,.99,.93)*mix(.88,1.08,nz.r); sc*=mix(1.,.80,loose);
  #ifdef SITE_GRID
  // grains that ran down the face leave streaks along the fall line; between them the crust breaks into lumps
  float sl=length(nMid.xz),fk=1.-smoothstep(26.,60.,dist); vec2 fd=nMid.xz/max(sl,.001),sd=vec2(-fd.y,fd.x); float run=smoothstep(.22,.46,sl)*fk; if(run>.01){ float f0=0.,f1=0.,f2=0.; for(int i=0;i<6;i++){ vec2 o=q+fd*(float(i)-2.5)*.20; f0+=texture2D(uNoise,o/3.1).r; f1+=texture2D(uNoise,(o+sd*.045)/3.1).r; f2+=texture2D(uNoise,(o+sd*.045)/1.15+.3).g-texture2D(uNoise,(o-sd*.0)/1.15+.3).g; } f0/=6.; f1/=6.; f2/=6.; float gx=(f1-f0)*7.+f2*2.2; gSl+=vec3(sd.x,0.,sd.y)*-gx*run*ws; sc*=mix(1.,mix(.80,1.14,smoothstep(.36,.62,f0)),run); }
  { float cl=smoothstep(.38,.72,nf.g*.6+nz.b*.45)*fk*(1.-run*.7); vec2 e2=vec2(.035,0.); float b0=texture2D(uNoise,q/1.9).b,bx=texture2D(uNoise,(q+e2)/1.9).b,bz=texture2D(uNoise,(q+e2.yx)/1.9).b; float th=smoothstep(.48,.60,b0); gSl+=vec3(b0-bx,0.,b0-bz)*2.4*cl*ws*(.4+th); sc*=mix(1.,.93+.10*th,cl); }
  float wet=smoothstep(.30,-.2,nl.b*.3+nz.g*.7-.35+(1.-smoothstep(.0,1.3,H-1.))*-.25); sc*=mix(vec3(1.),vec3(.74,.70,.66),clamp(wet+loose*.35,0.,1.)*.75);
  #endif
  c+=sc*ws; dn+=a.n.xy*ws*(1.05+loose*.9); }
 // --- rock faces, triplanar
 float wr=steep*(1.-sand); if(wr>.01){ vec3 bl=pow(abs(nMid),vec3(4.)); bl/=bl.x+bl.y+bl.z; float s=e<130.?7.5:e<1000.?26.:38.; vec3 rp=P/s; if(hl>0.) rp+=(vec3(nz.r,nz.g,nz.b)-.5)*vec3(.55,.35,.55)*hl; vec2 ux=rp.zy,uz=rp.xy; Lay ax=lay(ux,5.,dFdx(ux),dFdy(ux)),az=lay(uz,5.,dFdx(uz),dFdy(uz)); vec3 rc=ax.c*(bl.x+bl.y*.5)+az.c*(bl.z+bl.y*.5); vec2 rn=ax.n.xy*bl.x+az.n.xy*bl.z; 
  vec3 r2=textureGrad(tAlb,vec3(rp.xy*.23+rp.z*.23,5.),dFdx(rp.xy)*.23,dFdy(rp.xy)*.23).rgb; rc*=mix(.75,1.3,dot(r2,vec3(.33))*1.6); if(hl>0.){ vec2 wq=mat2(.82,-.57,.57,.82)*rp.xy*.31+rp.z*.27; vec3 r3=textureGrad(tAlb,vec3(wq,5.),dFdx(rp.xy)*.31,dFdy(rp.xy)*.31).rgb; vec3 fl=mix(rc,r3*1.05,.62); fl=mix(vec3(.26,.245,.22),fl,.62)*mix(.50,1.0,smoothstep(.3,.7,nf.g*.5+nz.g*.5)); rc=mix(rc,fl,hl); rn*=1.-.55*hl; } rc=lum(rc,.9)*mix(vec3(1.02,.94,.84),vec3(1.20,.95,.72),smoothstep(.45,.75,nz.r))*1.05; if(e>1000.) rc*=vec3(.62,.58,.50);
  float mo=smoothstep(.55,.8,up+nf.r*.25)*(1.-dirt); rc=mix(rc,vec3(.075,.095,.03),mo*.7);
  c+=rc*wr; vec3 tx=normalize(vec3(nMid.z,0.,-nMid.x)+1e-4); gT=tx*rn.x*1.1*wr+vec3(0.,1.,0.)*rn.y*1.1*wr; } else gT=vec3(0.);
 // --- volcano ash cone with radial gullies
 #ifndef SITE_GRID
 if(ashK>.0){ float fl=texture2D(uFarB,q/16384.+.5).r; vec3 as=mix(vec3(.170,.138,.108),vec3(.285,.232,.178),nl.b*.6+.4*nz.r*step(dist,1500.)); as=mix(as,vec3(.100,.082,.066),fl*.7); as=mix(as,vec3(.27,.235,.205),smoothstep(1250.,1560.,H)*.5); c+=as*ashK*(1.-steep); }
 #endif

 vec3 nn=nMid; float ds=mix(1.,.35,farK); vec3 T=normalize(vec3(nn.y,-nn.x,0.)),Bt=cross(T,nn); nn=normalize(nn+(T*dn.x-Bt*dn.y)*.85*ds+gT*ds+gSl-vec3(mark.x,0.,mark.y)*1.9);
 gN=nn; gRough=rough; diffuseColor.rgb=c; }`;
    const o = { uniforms: this.uni, fPars, fMap, key: 'terr' + (site ? 's' : 'r'), fNormal: 'normal=normalize((viewMatrix*vec4(gN,0.)).xyz);', fRough: 'roughnessFactor=gRough;', fEnd: 'outgoingLight-=reflectedLight.directSpecular*max(canop,.5)+reflectedLight.indirectSpecular*.85;', fAO: 'reflectedLight.indirectDiffuse*=gAO; reflectedLight.indirectSpecular*=gAO;' };
    if (site) { o.vPars = `attribute vec2 aOff; uniform highp sampler2D uH;`; o.vMain = `{ ivec2 t=ivec2(aOff)+ivec2(position.xz); float h=texelFetch(uH,clamp(t,ivec2(0),ivec2(${N - 1})),0).r; transformed=vec3(float(t.x)*${CELL}-${SITE}.,h+position.y,float(t.y)*${CELL}-${SITE}.); }`; }
    const m = world(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 1 }), o); if (site) m.defines.SITE_GRID = 1; return m;
  }
  buildSite() {
    const mat = this.material(true); const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    dep.onBeforeCompile = s => { s.uniforms.uH = this.uni.uH; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aOff; uniform highp sampler2D uH;').replace('#include <begin_vertex>', `ivec2 t=ivec2(aOff)+ivec2(position.xz); float h=texelFetch(uH,clamp(t,ivec2(0),ivec2(${N - 1})),0).r; vec3 transformed=vec3(float(t.x)*${CELL}-${SITE}.,h+position.y,float(t.y)*${CELL}-${SITE}.);`); };
    this.site = [1, 2, 4].map(st => {
      const n = CH / st, pos = [], idx = []; for (let j = 0; j <= n; j++)for (let i = 0; i <= n; i++)pos.push(i * st, 0, j * st); const q = (i, j) => j * (n + 1) + i;
      for (let j = 0; j < n; j++)for (let i = 0; i < n; i++)idx.push(q(i, j), q(i, j + 1), q(i + 1, j), q(i + 1, j), q(i, j + 1), q(i + 1, j + 1));
      const sk = (list) => { const b = pos.length / 3; list.forEach(([i, j]) => pos.push(i * st, -1.2, j * st)); for (let k = 0; k < list.length - 1; k++) { const a = q(...list[k]), c = q(...list[k + 1]); idx.push(a, b + k, c, c, b + k, b + k + 1); } };
      const r = [...Array(n + 1).keys()]; sk(r.map(i => [n - i, 0])); sk(r.map(i => [i, n])); sk(r.map(i => [0, i])); sk(r.map(i => [n, n - i]));
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(idx); const a = new THREE.InstancedBufferAttribute(new Float32Array(NC * NC * 2), 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aOff', a); g.instanceCount = 0;
      const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dep; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.group.add(m); m.castShadow = false; return m;
    });
    // the same tiles again for the shadow passes: tiles that can shade the live map come first
    this.siteS = this.site.map(o => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', o.geometry.attributes.position); g.setAttribute('normal', o.geometry.attributes.normal); g.setIndex(o.geometry.index); g.setAttribute('aOff', new THREE.InstancedBufferAttribute(new Float32Array(NC * NC * 2), 2).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dep; m.frustumCulled = false; m.castShadow = true; m.nearN = m.farN = 0; m.onBeforeShadow = (r, s, c, sc) => { g.instanceCount = sc.live ? m.nearN : m.farN; }; m.onAfterShadow = () => { g.instanceCount = 0; }; this.group.add(m); return m; });
    this.lodOf = new Uint8Array(NC * NC); this.lodAt = null; this.lodK = 1;
  }
  // Detail levels change in batches, every few metres of travel, so a kept shadow map always matches the ground it falls on.
  // Returns true when any tile changed. cull() then sends only the tiles in view, and to each shadow map only those that can reach it.
  relod(cam) { const p = cam.position; if (this.lodAt && this.lodAt.distanceToSquared(p) < 9) return false; (this.lodAt || (this.lodAt = new THREE.Vector3())).copy(p); let ch = false; const k = this.lodK; for (let c = 0; c < NC * NC; c++) { const d = Math.hypot(p.x - ((c % NC + .5) * 8 - SITE), p.z - (((c / NC | 0) + .5) * 8 - SITE), (p.y - this.cmax[c]) * .7) / k, l = d < 36 ? 0 : d < 82 ? 1 : 2; if (this.lodOf[c] !== l) { this.lodOf[c] = l; ch = true; } } return ch; }
  cull(cam, near, far) {
    const f = this._f || (this._f = new THREE.Frustum()), sp = this._s || (this._s = new THREE.Sphere()); f.setFromProjectionMatrix((this._pm || (this._pm = new THREE.Matrix4())).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const n = [0, 0, 0], a = [0, 0, 0], late = []; const put = (m, i, c) => { const v = m.geometry.attributes.aOff.array; v[i * 2] = (c % NC) * CH; v[i * 2 + 1] = (c / NC | 0) * CH; };
    for (let c = 0; c < NC * NC; c++) { const l = this.lodOf[c], x = (c % NC + .5) * 8 - SITE, z = ((c / NC | 0) + .5) * 8 - SITE, h = (this.cmax[c] - this.cmin[c]) / 2 + .6, y = (this.cmax[c] + this.cmin[c]) / 2 - .6, r = Math.hypot(5.7, h); sp.center.set(x, y, z); sp.radius = r; if (f.intersectsSphere(sp)) put(this.site[l], n[l]++, c); if (near.hit(x, y, z, r)) put(this.siteS[l], a[l]++, c); else if (far.hit(x, y, z, r)) late.push(c); }
    this.siteS.forEach((m, l) => { m.nearN = a[l]; }); for (const c of late) { const l = this.lodOf[c]; put(this.siteS[l], a[l]++, c); } this.siteS.forEach((m, l) => { m.farN = a[l]; m.geometry.attributes.aOff.needsUpdate = true; m.visible = a[l] > 0; }); this.site.forEach((m, l) => { m.geometry.instanceCount = n[l]; m.geometry.attributes.aOff.needsUpdate = true; m.visible = n[l] > 0; });
  }
  // Low draws the hills beyond the site from every second vertex
  lite(on) { for (const m of this.rings) m.geometry = m.fine = on ? m.half : m.full; }
  buildRings() {
    const mat = this.material(false); this.rings = [];
    const defs = [[80, 160, 1], [160, 320, 2], [320, 640, 4], [640, 1280, 8], [1280, 2560, 16], [2560, 5120, 20], [5120, 8160, 40]];
    for (const [a, b, cell] of defs) {
      const T = 4, tw = 2 * b / T, n = Math.round(tw / cell); for (let tz = 0; tz < T; tz++)for (let tx = 0; tx < T; tx++) {
        const x0 = -b + tx * tw, z0 = -b + tz * tw, pos = new Float32Array((n + 1) * (n + 1) * 3), nor = new Float32Array(pos.length), idx = []; let used = new Uint8Array((n + 1) * (n + 1));
        for (let j = 0; j < n; j++)for (let i = 0; i < n; i++) { const mx = x0 + (i + .5) * tw / n, mz = z0 + (j + .5) * tw / n; if (Math.max(Math.abs(mx), Math.abs(mz)) < a) continue; const o = j * (n + 1) + i; idx.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2); used[o] = used[o + 1] = used[o + n + 1] = used[o + n + 2] = 1; }
        if (!idx.length) continue; let lo = 1e9, hi = -1e9; for (let j = 0; j <= n; j++)for (let i = 0; i <= n; i++) { const o = j * (n + 1) + i; if (!used[o]) continue; const x = x0 + i * tw / n, z = z0 + j * tw / n, m = Math.max(Math.abs(x), Math.abs(z)); let y = this.baseAt(x, z); if (m < a + cell * .5) y -= a < 100 ? .05 : cell * .10; if (m > b - cell * .5) y -= cell * .04; pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z; nor[o * 3 + 1] = 1; lo = Math.min(lo, y); hi = Math.max(hi, y); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + tw / 2, (lo + hi) / 2, z0 + tw / 2), Math.hypot(tw * .7071, (hi - lo) / 2));
        const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = a < 200; m.layers.enable(1); m.matrixAutoUpdate = false; this.group.add(m); this.rings.push(m); m.full = m.fine = g; m.half = coarse(g, idx, n, 2); m.coarse = coarse(g, idx, n, n >= 80 ? 4 : 2);
      }
    }
  }
}
