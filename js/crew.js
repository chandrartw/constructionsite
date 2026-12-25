// The rest of the crew: each has a post, a set of poses and a helmet colour; one walks a round. They greet the player and step clear of machines.
import { THREE, clamp, wrapA, damp } from './core.js'; import { Worker } from './worker.js';
const HELMET = { yellow: 0xf0b90e, orange: 0xe25a17, blue: 0x1c5cab, red: 0xb9271f, green: 0x2b8747, white: 0xf1f3f4 };
const POST = [ // x, z, facing, helmet, skin tone, height, poses
  { x: -11.2, z: 38.5, yaw: 2.9, helmet: 'yellow', skin: 0, h: 1.00, poses: ['cross', 'hip', 'stand'] },
  { x: 21.6, z: -11.4, yaw: 1.4, helmet: 'blue', skin: 2, h: 1.02, poses: ['kneel', 'think'] },
  { x: 20.4, z: -9.6, yaw: 1.9, helmet: 'orange', skin: 1, h: .98, poses: ['think', 'cross', 'hip'] },
  { x: -45.5, z: 17.0, yaw: -2.2, helmet: 'red', skin: 3, h: 1.03, poses: ['hip', 'cross', 'stand'] },
  { x: -7.6, z: 41.0, yaw: -1.2, helmet: 'green', skin: 1, h: .97, poses: ['squat', 'stand'] },
  { round: [[-4, 33], [8, 27], [14, 14], [12, 2], [2, -6], [-10, 2], [-13, 18], [-10, 30]], helmet: 'orange', skin: 0, h: 1.0, poses: ['stand', 'think'] }
];
export class Crew {
  constructor(g) { this.g = g; this.list = POST.map((p, i) => { const w = new Worker(g.scene, { crew: true, helmet: HELMET[p.helmet], skin: p.skin, scale: p.h }); const s = p.round ? p.round[0] : [p.x, p.z]; return { ...p, w, x: s[0], z: s[1], hx: s[0], hz: s[1], yaw: p.yaw || 0, home: p.yaw || 0, pose: p.poses[0], k: 0, t: 6 + i * 2.3, v: 0, n: 1, wv: 0, wait: 0, y: null }; }); }
  ground(x, z) { return this.g.terrain.heightAt(x, z); }
  update(dt, pl, cam, play) {
    const g = this.g; for (const c of this.list) {
      const dx = pl.p.x - c.x, dz = pl.p.z - c.z, d = Math.hypot(dx, dz); let tx = null, tz = null, sp = 0, run = 0;
      // keep out from under machines
      for (const v of g.vehicles) { const ex = c.x - v.s.x, ez = c.z - v.s.z, l = Math.hypot(ex, ez), R = Math.max(v.box.w, v.box.l) / 2 + 2.6, act = Math.abs(v.v) > .15; if (l < R && (act || l < R - 1.8)) { tx = c.x + ex / (l || 1) * 2; tz = c.z + ez / (l || 1) * 2; sp = act ? 3.4 : 1.3; run = 1; c.away = 3; } }
      c.away = Math.max(0, (c.away || 0) - dt); const greet = play && !pl.veh && d < 6.5 && !run; if (greet && !c.met && d < 5.5) { c.met = 60; c.wv = 2.6; } if (c.met) c.met = Math.max(0, c.met - dt); c.wv = Math.max(0, c.wv - dt);
      if (!run && !c.away) { if (c.round) { if (c.wait > 0) c.wait -= dt; else if (c.wv <= 0 && !(greet && d < 2.2)) { const q = c.round[c.n]; if (Math.hypot(q[0] - c.x, q[1] - c.z) < .4) { c.n = (c.n + 1) % c.round.length; if (c.n % 3 === 0) { c.wait = 6 + Math.random() * 5; c.pose = c.poses[c.k = (c.k + 1) % c.poses.length]; } } else { tx = q[0]; tz = q[1]; sp = 1.3; } } } else if (Math.hypot(c.hx - c.x, c.hz - c.z) > .35) { let free = true; for (const v of g.vehicles) if (Math.hypot(c.hx - v.s.x, c.hz - v.s.z) < Math.max(v.box.w, v.box.l) / 2 + 3) free = false; if (free) { tx = c.hx; tz = c.hz; sp = 1.25; } } }
      let want = c.yaw; if (tx !== null) { want = Math.atan2(tx - c.x, tz - c.z); if (Math.abs(wrapA(want - c.yaw)) > 1.2 && !run) sp *= .15; } else if (c.wv > 0 || greet && d < 3.2 && c.pose !== 'kneel' && c.pose !== 'squat') want = Math.atan2(dx, dz); else if (!c.round) want = c.home; c.yaw += wrapA(want - c.yaw) * (1 - Math.exp(-(run ? 8 : 4) * dt)); c.v = damp(c.v, tx === null ? 0 : sp, 7, dt); if (c.v > .03) { const nx = c.x + Math.sin(c.yaw) * c.v * dt, nz = c.z + Math.cos(c.yaw) * c.v * dt; if (!g.solidAt(nx, nz, .3)) { c.x = nx; c.z = nz; } else if (c.round && tx !== null) c.n = (c.n + 1) % c.round.length; }
      if ((c.t -= dt) < 0) { c.t = 9 + Math.random() * 9; if (!c.round) c.pose = c.poses[c.k = (c.k + 1) % c.poses.length]; }
      const w = c.w, h = this.ground(c.x, c.z); c.y = c.y === null ? h : damp(c.y, h, 12, dt); w.root.position.set(c.x, c.y, c.z); w.root.rotation.y = c.yaw; const far = cam.position.distanceTo(w.root.position); w.root.visible = far < 190; if (far > 70 && (c.sk = ((c.sk || 0) + 1) % 3)) { c.acc = (c.acc || 0) + dt; continue; } const D = dt + (c.acc || 0); c.acc = 0;
      const look = d < 9 && play ? clamp(wrapA(Math.atan2(dx, dz) - c.yaw), -1, 1) : 0; c.lk = damp(c.lk || 0, c.pose === 'kneel' && d > 4 ? 0 : look, 4, D); w.update(D, { speed: c.v, grounded: true, turn: c.tr = damp(c.tr || 0, clamp(wrapA(c.yaw - (c.y1 ?? c.yaw)) / Math.max(D, .004), -6, 6), 8, D), ground: (x, z) => this.ground(x, z), look: c.lk, pose: c.v > .12 ? null : c.wv > 0 ? 'wave' : c.pose }); c.y1 = c.yaw; w.meshes.forEach(m => m.castShadow = far < 60);
    } }
}
