import { THREE, SUN, pixels, tex } from './core.js';
import { U, SUN_I, makeSky } from './shading.js';
import { Terrain } from './terrain.js'; import { Water } from './water.js'; import { Forest } from './trees.js'; import { Grass } from './grass.js'; import { Scenery } from './scenery.js';
export class World {
  constructor(renderer) { this.r = renderer; this.scene = new THREE.Scene(); }
  async load() {
    const { scene, r } = this; const CL = { wrap: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, srgb: false };
    const [cl, ct, sc, sa, bc, bn, wn] = await Promise.all(['clouds.webp', 'clouds_t.webp', 'tex/spray_c.webp', 'tex/spray_a.png', 'tex/bark_c.webp', 'tex/bark_n.webp', 'tex/water_n.webp'].map(pixels));
    U.uClouds.value = tex(cl, CL); U.uCloudsT.value = tex(ct, CL);
    this.sky = makeSky(); scene.add(this.sky);
    { const s = new THREE.Scene(), k = makeSky(); k.material.uniforms.uDisc = { value: 0 }; s.add(k); const p = new THREE.PMREMGenerator(r); this.env = p.fromScene(s, 0, .1, 100).texture; scene.environment = this.env; }
    this.terrain = await new Terrain().load(); scene.add(this.terrain.group);
    this.water = new Water(this.terrain, tex(wn)); scene.add(this.water.mesh);
    this.forest = new Forest(this.terrain, { sprayC: tex(sc, { srgb: true, wrap: THREE.ClampToEdgeWrapping }), sprayA: tex(sa, { wrap: THREE.ClampToEdgeWrapping }), barkC: tex(bc, { srgb: true }), barkN: tex(bn) }); this.forest.build(r); scene.add(this.forest.group); this.gg = new THREE.Group(); scene.add(this.gg); this.grass = new Grass(this.terrain, this.gg); this.scenery = new Scenery(scene, this.terrain.uni.uNoise.value); this.scenery.place(this.terrain);
    const L = this.sun = new THREE.DirectionalLight(new THREE.Color(1, .885, .72), SUN_I); L.castShadow = true; const sh = L.shadow; sh.mapSize.set(4096, 4096); this.setShadow(52); sh.camera.near = 1; sh.camera.far = 520; sh.bias = -.00025; sh.normalBias = .035; sh.radius = 1.6; L.layers.enable(1); scene.add(L, L.target);
  }
  setShadow(w) { this.shW = w; const c = this.sun.shadow.camera; c.left = c.bottom = -w; c.right = c.top = w; c.updateProjectionMatrix(); }
  update(cam, focus, dt) {
    U.uTime.value += dt; U.uCloudRot.value += dt * .00006;
    // snap the shadow box to whole texels so edges never crawl
    const L = this.sun, w = this.shW, tx = 2 * w / L.shadow.mapSize.x; const m = this._m || (this._m = new THREE.Matrix4().lookAt(SUN, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))), mi = this._mi || (this._mi = m.clone().invert()); const fwd = cam.getWorldDirection(new THREE.Vector3()); fwd.y = 0; fwd.normalize(); const c = focus.clone().addScaledVector(fwd, w * .55).applyMatrix4(mi); c.x = Math.round(c.x / tx) * tx; c.y = Math.round(c.y / tx) * tx; c.applyMatrix4(m); L.target.position.copy(c); L.position.copy(c).addScaledVector(SUN, 260); L.target.updateMatrixWorld(); U.uShC.value.set(c.x, c.y, c.z, w);
    this.terrain.updateLOD(cam); this.grass.update(cam); this.forest.update(cam);
  }
}
