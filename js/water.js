// Lake: planar reflection, depth absorption from the real lake bed, wind patches, sun glitter.
import { THREE, LAKE, SUN } from './core.js';
import { COMMON, U, SUN_I } from './shading.js';
export class Water {
  constructor(terrain, nrm) {
    const W = 512, d = new Uint16Array(W * W), S = 1100; for (let j = 0; j < W; j++)for (let i = 0; i < W; i++) { const x = (i + .5) / W * S - S / 2, z = (j + .5) / W * S - S / 2 - 400; d[j * W + i] = THREE.DataUtils.toHalfFloat(terrain.mid.at(x, z) - LAKE); }
    const bed = new THREE.DataTexture(d, W, W, THREE.RedFormat, THREE.HalfFloatType); bed.magFilter = bed.minFilter = THREE.LinearFilter; bed.needsUpdate = true;
    this.rt = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType, samples: 0 }); this.cam = new THREE.PerspectiveCamera(); this.cam.layers.set(1); this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LAKE);
    const m = this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: true, uniforms: { ...U, uRef: { value: this.rt.texture }, uRM: { value: new THREE.Matrix4() }, uBed: { value: bed }, uNrm: { value: nrm }, uRip: { value: this.rip = [...Array(14)].map(() => new THREE.Vector4(0, 0, -99, 0)) }, uSw: { value: this.sw = new THREE.Vector3(0, 0, 0) } },
      vertexShader: `varying vec3 vWP; uniform mat4 uRM; varying vec4 vR; void main(){ vec4 w=modelMatrix*vec4(position,1.); vWP=w.xyz; vR=uRM*w; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: COMMON + /*glsl*/`varying vec3 vWP; varying vec4 vR; uniform mat4 uRM; uniform sampler2D uRef,uBed,uNrm,uNoise,uMidB;
      uniform vec4 uRip[14]; uniform vec3 uSw; float gFoam=0.;
      vec2 ripples(vec2 q){ vec2 r=vec2(0.); for(int i=0;i<14;i++){ float a=uTime-uRip[i].z; if(a<0.||a>5.) continue; vec2 v=q-uRip[i].xy; float d=length(v),f=a*1.15+.12; if(d>f+.8) continue; float w=.16+a*.07; float x=(d-f)/w; float e=exp(-x*x*.5)*uRip[i].w*exp(-a*.75)/(1.+d*.35); r+=v/max(d,.01)*sin(x*3.4+1.2)*e; gFoam+=exp(-d*d/(.10+a*.30))*uRip[i].w*exp(-a*2.6)*.75; } return r; }
      vec2 wv(vec2 p){ return texture2D(uNrm,p).xy*2.-1.; }
      void main(){ vec2 q=vWP.xz; float bd=texture2D(uBed,(q+vec2(0.,400.))/${S}.+.5).r; float dep=-bd; if(dep<-.12) discard;
       vec3 V=cameraPosition-vWP; float dist=length(V); V/=dist; float t=uTime;
       // cat's paws: slow moving patches of ruffled and glassy water
       vec4 g1=texture2D(uNoise,q/460.+t*vec2(.0011,.0007)),g2=texture2D(uNoise,q*vec2(1.,.45)/170.-t*vec2(.0021,.0010)); float gust=smoothstep(.40,.68,g1.r*.62+g2.g*.42);
       float shoreK=smoothstep(0.,6.,dep); float amp=mix(.22,1.,gust)*mix(.35,1.,shoreK);
       vec2 n=wv(q/21.+t*vec2(.011,.006))*.9+wv(q.yx/9.1-t*vec2(.019,.013))*.8+wv(q/3.7+t*vec2(.031,-.024))*.75+wv(q.yx/1.55+t*vec2(-.05,.043))*.5*smoothstep(90.,10.,dist);
       float fadeN=1./(1.+dist/210.); vec2 nn=n*amp*.085*mix(.30,1.,fadeN);
       if(uSw.z>0.&&dist<70.) nn+=ripples(q)*.55; vec3 N=normalize(vec3(nn.x,1.,nn.y)); float vz=max(dot(N,V),0.02);
       float rg=.0012+.010*amp*(1.-fadeN);                                  // unresolved slope variance
       float F=.02+.98*pow(1.-max(vz,sqrt(rg)*.55),5.); 
       vec2 uv=vR.xy/vR.w; vec2 off=nn*vec2(.55,.0)+vec2(0.,abs(nn.y)*1.0+sqrt(rg)*.10); off*=clamp(14./dist+.28,.0,.62);
       // a tilted facet at grazing angles always mirrors something higher up, never the void below the bank
       vec4 hz_=uRM*vec4(vWP-vec3(V.x,0.,V.z)*4e4,1.); float hy=hz_.y/hz_.w,sd=uv.y>hy?1.:-1.,lim=sd*(uv.y-hy)+.0015; vec3 R=vec3(0.); float bl=sqrt(rg)*.16*amp+.016*amp*exp(-dist*.02); for(int i=-3;i<=3;i++){ float f=float(i)/3.; vec2 su=uv+off+vec2(f*(1.-abs(f))*bl*.5,f*bl); su.y=hy+sd*max(sd*(su.y-hy),lim); R+=texture2D(uRef,clamp(su,.002,.998)).rgb*(1.-.22*abs(f)); } R/=6.12;
       vec3 L=uSun; vec3 HV=normalize(L+V); vec2 sl=HV.xz/HV.y-nn; float s2=rg*1.9+.0011; float D=exp(-dot(sl,sl)/s2)/(PI*s2*pow(HV.y,4.)); float sunv=texture2D(uMidB,q/2048.+.5).r; vec3 spec=vec3(1.,.90,.74)*${SUN_I.toFixed(1)}*D*.02*1.4/(4.*max(vz,.12))*sunv*.6;
       // body colour: absorption over the path to the bed plus green-blue scattering
       float path=max(dep,0.)*(1.+1./max(V.y,.25)*.8); vec3 ab=exp(-path*vec3(.62,.20,.17)); vec3 bedc=vec3(.20,.17,.115)*(.7+.6*texture2D(uNoise,q/5.).r)*(.75+.5*pow(texture2D(uNrm,q/3.1+t*.02).b,8.)*exp(-dep*.5)); float sky=dot(skyAt(vec3(0.,1.,0.)),vec3(.33)); float Es=(.48*${SUN_I.toFixed(1)}*sunv/PI+sky*.9); vec3 sc=vec3(.010,.047,.050)*Es*1.15*(1.+.35*gust);
       vec3 body=bedc*Es*ab*.8+sc*(1.-ab);
       // the bank shades the first metre of water: a dark, uneven waterline instead of a bright seam
       float bank=smoothstep(1.7,.1,dep+(texture2D(uNoise,q/13.).r-.5)*1.2)*smoothstep(25.,110.,dist)*smoothstep(.22,.05,V.y); R=mix(R,vec3(.030,.036,.018)*Es,bank); body=mix(body,vec3(.030,.034,.018)*Es,bank);
       vec3 c=mix(body,R,F)+spec;
       float edge=smoothstep(-.10,.05,dep+ .05*sin(t*.9+dot(q,vec2(.31,.23)))*texture2D(uNoise,q/11.).r); float fo=smoothstep(.12,.0,abs(dep-.02-.03*sin(t*.8+q.x*.4)))*smoothstep(.45,.7,texture2D(uNoise,q/2.3+t*.01).b); c+=fo*.10*Es*exp(-dist*.03); if(gFoam>.01){ float fn=smoothstep(.95,.25,texture2D(uNoise,q*1.7+t*.05).g+.55-min(gFoam,1.)*.9); c=mix(c,vec3(.80,.84,.86)*Es,clamp(gFoam,0.,1.)*fn*.75); }
       gl_FragColor=vec4(aerial(c,vWP),edge*(1.-.42*uSw.z*exp(-dot(q-uSw.xy,q-uSw.xy)*.55)*(1.-F))); }` });
    const g = new THREE.PlaneGeometry(1000, 760, 1, 1); g.rotateX(-Math.PI / 2); this.mesh = new THREE.Mesh(g, m); this.mesh.position.set(0, LAKE, -400); this.mesh.renderOrder = 60;
  }
  ripple(x, z, s) { const v = this.rip[this.ri = ((this.ri || 0) + 1) % 14]; v.set(x, z, U.uTime.value, s); }
  render(renderer, scene, cam, rings = []) {
    if (cam.position.y < LAKE + .05) return; { // while the view is steady every second frame reuses the last reflection: uRM still says where it was taken from
      const l = this.last || (this.last = { p: new THREE.Vector3(), q: new THREE.Quaternion(), f: 0, on: false }); if (l.on && l.f === cam.projectionMatrix.elements[5] && l.p.distanceToSquared(cam.position) < .04 && Math.abs(l.q.dot(cam.quaternion)) > .999986) { l.on = false; return; } l.on = true; l.p.copy(cam.position); l.q.copy(cam.quaternion); l.f = cam.projectionMatrix.elements[5]; } const c = this.cam; const p = cam.position, tgt = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).add(p), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    // skip when the lake is not in view
    const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); if (!f.intersectsBox(new THREE.Box3(new THREE.Vector3(-420, LAKE - .1, -700), new THREE.Vector3(470, LAKE + .1, -215)))) return;
    c.position.set(p.x, 2 * LAKE - p.y, p.z); c.up.set(up.x, -up.y, up.z); c.lookAt(tgt.x, 2 * LAKE - tgt.y, tgt.z); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
    this.mat.uniforms.uRM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const pl = this.plane.clone().applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant + .3), P = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(cp.x) + P[8]) / P[0], (Math.sign(cp.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); cp.multiplyScalar(2 / cp.dot(q)); P[2] = cp.x; P[6] = cp.y; P[10] = cp.z + 1; P[14] = cp.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const v = this.mesh.visible, sa = renderer.shadowMap.autoUpdate; this.mesh.visible = false; renderer.shadowMap.autoUpdate = false; for (const m of rings) m.geometry = m.coarse; renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null); for (const m of rings) m.geometry = m.fine; this.mesh.visible = v; renderer.shadowMap.autoUpdate = sa;
  }
  setSize(w, h) { this.last = null; this.rt.setSize(Math.max(64, w >> 1), Math.max(64, h >> 1)); }
}
