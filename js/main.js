import { THREE, progress } from './core.js'; import { World } from './world.js'; import { Post } from './post.js';
const cv = document.getElementById('c'); const r = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' }); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.info.autoReset = false;
const G = window.G = { THREE, r }; const cam = G.cam = new THREE.PerspectiveCamera(52, 1, .15, 24000); cam.layers.enable(0);
const w = G.world = new World(r); await w.load(); const post = G.post = new Post(r); G.size = (a, b, s = 4) => { w.forest.uATC.value = s ? 1 : 0; post.samples = s; r.setPixelRatio(1); r.setSize(a, b, false); cam.aspect = a / b; cam.updateProjectionMatrix(); post.setSize(a, b); w.water.setSize(a, b); }; G.size(innerWidth, innerHeight);
G.view = (p, t, f = 52) => { cam.position.set(...p); cam.fov = f; cam.updateProjectionMatrix(); cam.lookAt(...t); cam.updateMatrixWorld(); };
G.draw = (dt = .016) => { r.info.reset(); cam.updateMatrixWorld(); w.terrain.flush(r); w.update(cam, cam.position, dt); w.water.render(r, w.scene, cam); post.render(w.scene, cam, 1); return r.info.render; };
const {Game}=await import('./game.js'); const g=G.g=await new Game(w).init(); G.sim=(t,ctl)=>{for(let i=0;i<t*60;i++){g.tick(ctl);} g.rocks.interp(1);g.props.interp(1);for(const v of g.vehicles)v.render(1);g.fx.update(t);};
G.ready = true;
