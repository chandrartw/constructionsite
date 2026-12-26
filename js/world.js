import { THREE, SUN, pixels, preload, tex } from './core.js';
import { U, SUN_I, makeSky } from './shading.js';
import { Terrain } from './terrain.js'; import { Water } from './water.js'; import { Forest } from './trees.js'; import { Grass } from './grass.js'; import { Scenery } from './scenery.js';
export class World {
  constructor(renderer) { this.r = renderer; this.scene = new THREE.Scene(); }
  async load() {
    const { scene, r } = this; const CL = { wrap: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, srgb: false };
    const mine = ['clouds.webp', 'clouds_t.webp', 'tex/spray_c.webp', 'tex/spray_a.webp', 'tex/bark_c.webp', 'tex/bark_n.webp', 'tex/water_n.webp', 'tex/trees_c.webp', 'tex/trees_n.webp', 'tex/trees_a.webp']; preload([...mine, ...Terrain.files]); Terrain.fetchInfo(); const [cl, ct, sc, sa, bc, bn, wn, tc, tn, ta] = await Promise.all(mine.map(pixels));
    U.uClouds.value = tex(cl, CL); U.uCloudsT.value = tex(ct, CL);
    this.sky = makeSky(); scene.add(this.sky);
    { const s = new THREE.Scene(), k = makeSky(); k.material.uniforms.uDisc = { value: 0 }; s.add(k); const p = new THREE.PMREMGenerator(r); this.env = p.fromScene(s, 0, .1, 100).texture; scene.environment = this.env; }
    this.terrain = await new Terrain().load(); scene.add(this.terrain.group);
    this.water = new Water(this.terrain, tex(wn)); scene.add(this.water.mesh);
    this.forest = new Forest(this.terrain, { sprayC: tex(sc, { srgb: true, wrap: THREE.ClampToEdgeWrapping }), sprayA: tex(sa, { wrap: THREE.ClampToEdgeWrapping }), barkC: tex(bc, { srgb: true }), barkN: tex(bn), far: [tc, tn], farA: ta }); this.forest.build(r); scene.add(this.forest.group); this.gg = new THREE.Group(); scene.add(this.gg); this.grass = new Grass(this.terrain, this.gg); this.scenery = new Scenery(scene, this.terrain.uni.uNoise.value); this.scenery.place(this.terrain);
    const L = this.sun = new THREE.DirectionalLight(new THREE.Color(1, .885, .72), SUN_I); L.castShadow = true; const sh = L.shadow; sh.mapSize.set(4096, 4096); sh.camera.near = 1; sh.camera.far = 520; sh.bias = -.00025; sh.normalBias = .035; sh.radius = 1.6; L.layers.enable(1); scene.add(L, L.target); sh.autoUpdate = false;
    // the live shadow map: same sun, small box. Its light adds nothing, it only carries the map (see sunShadow in shading.js)
    const S = this.sunN = new THREE.DirectionalLight(0, 0); S.castShadow = true; const s2 = S.shadow; s2.mapSize.set(2048, 2048); s2.camera.near = 1; s2.camera.far = 520; s2.camera.live = true; s2.bias = -.00025; s2.normalBias = .035; s2.radius = 2; S.layers.enable(1); scene.add(S, S.target);
    this.near = this.box(); this.far = this.box(); this.terrain.near = this.near; this.stale = true; this.age = 9; this.mark = 0;
  }
  setShadow(w, far, near) { this.shW = w; this.farW = w * 1.05; this.stale = true; for (const [l, n] of [[this.sun, far], [this.sunN, near]]) { const s = l.shadow; if (s.mapSize.x !== n) { s.mapSize.set(n, n); if (s.map) { s.map.dispose(); s.map = null; } } } }
  // a square column along the sun's rays; hit() tells whether a sphere can throw a shadow into it
  box() { const e = this.lm().i.elements; return { x: 0, y: 0, w: 1, hit(px, py, pz, r) { return Math.abs(e[0] * px + e[4] * py + e[8] * pz - this.x) < this.w + r && Math.abs(e[1] * px + e[5] * py + e[9] * pz - this.y) < this.w + r; } }; }
  lm() { if (!this._lm) { const m = new THREE.Matrix4().lookAt(SUN, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); this._lm = { m, i: m.clone().invert() }; } return this._lm; }
  // c is in light space; whole-texel steps keep edges from crawling
  aim(L, B, c, w) { const s = L.shadow, k = s.camera, tx = 2 * w / s.mapSize.x; if (k.right !== w) { k.left = k.bottom = -w; k.right = k.top = w; k.updateProjectionMatrix(); } const p = c.clone(); p.x = Math.round(p.x / tx) * tx; p.y = Math.round(p.y / tx) * tx; B.x = p.x; B.y = p.y; B.w = w; p.applyMatrix4(this.lm().m); L.target.position.copy(p); L.position.copy(p).addScaledVector(SUN, 260); L.target.updateMatrixWorld(); L.updateMatrixWorld(); }
  // focus: centre of the wide map; hero: centre of the live map, hw its half width; g: the game, asked whether anything beyond the live map moved
  update(cam, focus, dt, hero = focus, hw = 14, g = null) {
    U.uTime.value += dt; U.uCloudRot.value += dt * .00006; const w = this.shW, { m, i } = this.lm(), T = this.terrain;
    const fwd = cam.getWorldDirection(new THREE.Vector3()); fwd.y = 0; fwd.normalize(); const c = focus.clone().addScaledVector(fwd, w * .55).applyMatrix4(i), wp = c.clone().applyMatrix4(m); U.uShC.value.set(wp.x, wp.y, wp.z, w);
    this.aim(this.sunN, this.near, hero.clone().addScaledVector(fwd, hw * .22).applyMatrix4(i), hw);
    // redraw the wide map when the view leaves it, when the ground or its detail changes, or (at most ten times a second) when something out there moves
    const F = this.far, slack = this.farW - w * .955, out = Math.max(Math.abs(c.x - F.x), Math.abs(c.y - F.y)) > slack; if (T.relod(cam)) this.stale = true; this.age += dt; const k = g ? g.stamp(this.near) : 0; if (k !== this.mark || T.moved) this.moving = true;
    if (this.stale || out || this.moving && this.age > .1) { const d = this._c ? c.clone().sub(this._c) : null, l = d ? Math.hypot(d.x, d.y) : 0; if (out && l > 1e-4 && l < 12) { c.x += d.x / l * slack * .7; c.y += d.y / l * slack * .7; } if (this.stale || out) this.aim(this.sun, F, c, this.farW); this.sun.shadow.needsUpdate = true; this.stale = this.moving = T.moved = false; this.mark = k; this.age = 0; this.redraws = (this.redraws || 0) + 1; }
    this._c = wp.applyMatrix4(i); T.cull(cam, this.near, F); this.grass.update(cam); this.forest.update(cam, this.near);
  }
}
