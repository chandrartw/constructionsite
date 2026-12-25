// Progress: the whole site (earth, rocks, props, machines, jobs) is kept in this browser with IndexedDB.
import { THREE } from './core.js'; import { N } from './terrain.js'; import { RAPIER } from './physics.js';
const F = ['H', 'S', 'L', 'D', 'P', 'loose'], V = 1; const arr = t => [t.x, t.y, t.z, t.w];
const open = () => new Promise((ok, no) => { const q = indexedDB.open('ridgeline', 1); q.onupgradeneeded = () => q.result.createObjectStore('site'); q.onsuccess = () => ok(q.result); q.onerror = q.onblocked = () => no(q.error); });
const io = async (mode, f) => { const d = await open(); try { return await new Promise((ok, no) => { const t = d.transaction('site', mode), r = f(t.objectStore('site')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
export class Save {
  constructor(g, mis) { this.g = g; this.m = mis; this.base = {}; for (const f of F) this.base[f] = g.terrain[f].slice(); this.first = this.capture(); this.ok = false; this.busy = false; }
  capture() {
    const g = this.g, t = g.terrain, B = this.base, cell = []; const [H, S, L, D, P, Q] = F.map(f => t[f]), [h, s, l, d, p, q] = F.map(f => B[f]); for (let i = 0; i < H.length; i++) if (H[i] !== h[i] || P[i] !== p[i] || L[i] !== l[i] || D[i] !== d[i] || S[i] !== s[i] || Q[i] !== q[i]) cell.push(i);
    const c = { i: Uint32Array.from(cell) }; for (const f of F) { const a = t[f], o = c[f] = new Float32Array(cell.length); for (let k = 0; k < cell.length; k++)o[k] = a[cell[k]]; }
    const pl = g.player, v = pl && pl.veh; let pp = null; if (pl) { const e = v ? v.toWorld(v.exit[0], 0, v.exit[2]) : pl.p; pp = { x: e.x, y: pl.swim || pl.fly || v ? null : e.y, z: e.z, yaw: pl.yaw, tool: pl.tool }; }
    return { v: V, t: Date.now(), c, stats: { ...g.stats }, broken: g.rocks.broken, moved: g.earth.moved, pl: pp,
      rocks: g.rocks.list.map(k => ({ p: k.planes.map(a => a.slice()), s: k.size, e: k.seed, b: arr(k.b.translation()), q: arr(k.b.rotation()), h: k.hp, m: k.max, l: !!k.slide, u: k.quarry, y: k.y0 })), face: g.face.save(),
      props: g.props.list.map(o => ({ b: arr(o.b.translation()), q: arr(o.b.rotation()), l: !!o.locked })),
      veh: g.vehicles.map(o => ({ s: { ...o.s }, tool: o.tool, fill: o.fill, sand: o.fillSand, h: o.h && o.h.slice(), vol: o.vol, bs: o.sand, out: o.outT, pile: o.pile })),
      mis: { cur: this.m.cur, all: this.m.all, l: this.m.list.map(m => ({ done: m.done, p: m.p, total: m.total, n: m.n, v: m.id === 'quarry' ? m.v : undefined })) } };
  }
  apply(d) {
    const g = this.g, t = g.terrain, pl = g.player; if (d.v !== V || d.props.length !== g.props.list.length || d.veh.length !== g.vehicles.length) throw new Error('save does not match this site');
    if (g.crane.att) g.crane.attach(); if (pl.veh) { pl.veh.v = 0; pl.exit(); } if (pl.held) pl.drop(); this.m.anim = null; this.m.fit = null; g.falls.length = 0;
    for (const f of F) { t[f].set(this.base[f]); const a = t[f], o = d.c[f]; for (let k = 0; k < o.length; k++)a[d.c.i[k]] = o[k]; } t.touch(0, 0, N, N); g.face.restore(d.face); g.earth.act = null; g.phys.changed([0, 0, N - 1, N - 1]);
    for (const k of [...g.rocks.list]) g.rocks.remove(k); const v3 = a => new THREE.Vector3(a[0], a[1], a[2]), qt = a => new THREE.Quaternion(a[0], a[1], a[2], a[3]); for (const r of d.rocks) { const k = g.rocks.add(r.p.map(a => a.slice()), r.s, v3(r.b), qt(r.q), r.e, null, r.h); if (k) { k.max = r.m; k.slide = r.l; k.quarry = r.u; k.y0 = r.y; if (r.u !== 1) k.b.sleep(); } }
    g.solids = g.solids.filter(s => !s.mod); g.props.list.forEach((o, i) => { const r = d.props[i], p = v3(r.b), q = qt(r.q); o.locked = r.l; o.held = r.l ? this.m : null; o.b.setBodyType(r.l ? RAPIER.RigidBodyType.KinematicPositionBased : RAPIER.RigidBodyType.Dynamic, true); o.b.setTranslation(p, true); o.b.setRotation(q, true); if (!r.l) { o.b.setLinvel({ x: 0, y: 0, z: 0 }, true); o.b.setAngvel({ x: 0, y: 0, z: 0 }, true); o.b.sleep(); } o.prev.p.copy(p); o.cur.p.copy(p); o.prev.q.copy(q); o.cur.q.copy(q); if (r.l) g.solids.push({ x: p.x, z: p.z, yaw: 0, w: 5.4, l: 4.2, h: 3, oz: 0, mod: true }); });
    g.vehicles.forEach((o, i) => { const r = d.veh[i]; o.v = o.w = 0; o.auto = null; if (o.vel) for (const k in o.vel) o.vel[k] = 0; Object.assign(o.s, r.s); if (o.kind === 'exc') { o.setTool(r.tool); o.pourAll = false; o.fill = r.fill; o.fillSand = r.sand; o.drawLoad(); } if (o.kind === 'truck') { o.h.set(r.h); o.vol = r.vol; o.sand = r.bs; o.awake = 60; } if (o.kind === 'dozer') o.pile = 0; if (o.kind === 'crane') { o.outT = r.out; o.hook.set(r.s.hx, r.s.hy, r.s.hz); o.hv.set(0, 0, 0); } o.fit(0, true); o.save(); o.syncCols(true); });
    Object.assign(g.stats, d.stats); g.rocks.broken = d.broken; g.earth.moved = d.moved; const M = this.m; M.cur = d.mis.cur; M.all = d.mis.all; M.list.forEach((m, i) => { const r = d.mis.l[i] || { done: false, p: 0, v: 0 }; m.done = r.done; m.p = r.p; if (r.total !== undefined) m.total = r.total; if (r.n !== undefined) m.n = r.n; if (r.v !== undefined) m.v = r.v; }); M.all = M.list.every(m => m.done); if (M.active.done) M.next();
    if (d.pl) { const q = d.pl, y = Math.max(q.y ?? -1e9, t.heightAt(q.x, q.z)) + .02; pl.p.set(q.x, y, q.z); pl.pp.copy(pl.p); pl.vel.set(0, 0, 0); pl.vy = 0; pl.yaw = pl.pyaw = q.yaw; pl.cy = q.yaw; pl.sy = y; pl.body.setTranslation({ x: q.x, y: y + .88, z: q.z }, true); pl.setTool(q.tool); }
    g.rocks.interp(1); g.props.interp(1); for (const v of g.vehicles) v.render(1);
  }
  async write() { if (this.busy || this.hold) return this.ok; this.busy = true; try { const d = this.capture(); await io('readwrite', s => s.put(d, 'a')); this.ok = true; } catch (e) { this.ok = false; } this.busy = false; return this.ok; }
  async load() { try { const d = await io('readonly', s => s.get('a')); this.ok = true; if (!d) return false; this.apply(d); return true; } catch (e) { console.warn('No saved site loaded:', e && e.message); try { this.apply(this.first); } catch (_) { } return false; } }
  restart() { this.apply(this.first); return this.write(); }
}
