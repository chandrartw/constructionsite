// Rapier wrapper: lazily tiled terrain colliders that follow the live ground, kinematic helpers.
import RAPIER from '../vendor/rapier.mjs'; import { THREE, SITE } from './core.js';
export { RAPIER };
export const G_TERR = 1, G_ROCK = 2, G_VEH = 4, G_CHAR = 8, G_PROP = 16; export const grp = (m, f) => (m << 16) | f;
// the bundle keeps the physics engine in a file of its own; start fetching it with everything else
let wasm; const engine = globalThis.RAPIER_WASM = () => wasm || (wasm = fetch(new URL('rapier.bin', import.meta.url)).then(async r => { if (!r.ok) throw new Error('Could not load the physics engine'); const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2); return h[0] === 31 && h[1] === 139 ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; }));
if (typeof BUNDLED !== 'undefined') engine().catch(() => { });
const TS = 8, TN = 16;
export class Physics {
  static async create(t) { await RAPIER.init(); return new Physics(t); }
  constructor(t) { this.t = t; this.w = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.w.timestep = 1 / 60; this.w.integrationParameters.numSolverIterations = 6; this.tiles = new Map(); this.stale = new Set(); this.ground = this.w.createRigidBody(RAPIER.RigidBodyDesc.fixed()); this.frame = 0; this.q = new RAPIER.EventQueue(true); }
  tile(k) { const [cx, cz] = k.split(',').map(Number); const old = this.tiles.get(k); if (old) this.w.removeCollider(old.c, false); const h = new Float32Array((TN + 1) * (TN + 1)), s = TS / TN; for (let i = 0; i <= TN; i++)for (let j = 0; j <= TN; j++)h[i * (TN + 1) + j] = this.t.heightAt(cx * TS + i * s, cz * TS + j * s); const d = RAPIER.ColliderDesc.heightfield(TN, TN, h, { x: TS, y: 1, z: TS }).setTranslation((cx + .5) * TS, 0, (cz + .5) * TS).setFriction(.95).setRestitution(.02).setCollisionGroups(grp(G_TERR, G_ROCK | G_PROP | G_CHAR)); this.tiles.set(k, { c: this.w.createCollider(d, this.ground), f: this.frame }); }
  near(x, z, r = 2) { for (let i = Math.floor((x - r) / TS); i <= Math.floor((x + r) / TS); i++)for (let j = Math.floor((z - r) / TS); j <= Math.floor((z + r) / TS); j++) { const k = i + ',' + j, t = this.tiles.get(k); if (!t) this.tile(k); else { t.f = this.frame; if (this.stale.has(k)) { this.stale.delete(k); this.tile(k); } } } }
  changed(d) { const c = .25; for (let i = Math.floor((d[0] * c - SITE - .5) / TS); i <= Math.floor((d[2] * c - SITE + .5) / TS); i++)for (let j = Math.floor((d[1] * c - SITE - .5) / TS); j <= Math.floor((d[3] * c - SITE + .5) / TS); j++) { const k = i + ',' + j; if (this.tiles.has(k)) this.stale.add(k); } this.wakeRect = d; }
  step() { this.frame++; this.w.step(this.q); if (this.frame % 300 === 0) for (const [k, t] of this.tiles) if (this.frame - t.f > 600) { this.w.removeCollider(t.c, false); this.tiles.delete(k); this.stale.delete(k); } }
  ray(o, d, max, filt) { const r = new RAPIER.Ray(o, d); return this.w.castRayAndGetNormal(r, max, true, undefined, filt); }
}
