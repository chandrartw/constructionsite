// One lighting model for everything: sky table, aerial perspective, baked far shadows. Every material passes through world().
import { THREE, SUN } from './core.js';
export const SUN_I = 5.2;                                     // sun irradiance (scene units)
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true;
export const U = {
  uTime: { value: 0 }, uSun: { value: SUN }, uSky: { value: null }, uFarA: { value: blank }, uMidB: { value: blank },
  uTreeSh: { value: blank }, uTreeShM: { value: new THREE.Matrix4() }, uTreeShOn: { value: 0 }, uShC: { value: new THREE.Vector4(0, 0, 0, 1e6) }, uWind: { value: 1 }, uClouds: { value: blank }, uCloudsT: { value: blank }, uCloudRot: { value: 0 }
};
// ---- physically based clear sky table (single scattering + soft multiple scattering term)
export function skyTable() {
  const W = 128, H = 128, d = new Float32Array(W * H * 4), Re = 6360, Ra = 6460, bR = [5.8e-3, 13.5e-3, 33.1e-3], bM = 7.5e-3, bO = [.65e-3, 1.88e-3, .085e-3];
  const S = [Math.cos(Math.asin(SUN.y)), SUN.y, 0];         // azimuth is stored relative to the sun
  const od = (r, mu, n) => { const b = r * mu, c = r * r - Ra * Ra, L = -b + Math.sqrt(Math.max(0, b * b - c)); let R = 0, M = 0, O = 0; const s = L / n; for (let i = 0; i < n; i++) { const t = (i + .5) * s, h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - Re; R += Math.exp(-h / 8) * s; M += Math.exp(-h / 1.2) * s; O += Math.max(0, 1 - Math.abs(h - 25) / 15) * s; } return [R, M, O]; };
  for (let j = 0; j < H; j++) {
    const e = Math.pow(j / (H - 1), 2) * Math.PI / 2, y = Math.sin(e + 1e-3), ce = Math.cos(e);
    for (let i = 0; i < W; i++) {
      const a = i / (W - 1) * Math.PI, dir = [ce * Math.cos(a), y, ce * Math.sin(a)], mu = dir[0] * S[0] + dir[1] * S[1];
      const r0 = Re + 2.0, b = r0 * y, L = -b + Math.sqrt(b * b - r0 * r0 + Ra * Ra), n = 28; let R = 0, M = 0, O = 0; const o = [0, 0, 0];
      const pR = 3 / (16 * Math.PI) * (1 + mu * mu), g = .76, pM = 3 / (8 * Math.PI) * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
      let t0 = 0; for (let k = 0; k < n; k++) {
        const t1 = L * Math.pow((k + 1) / n, 2), t = (t0 + t1) / 2, s = t1 - t0; t0 = t1; const x = dir[0] * t, yy = r0 + dir[1] * t, z = dir[2] * t, r = Math.hypot(x, yy, z), h = r - Re;
        const dR = Math.exp(-h / 8) * s, dM = Math.exp(-h / 1.2) * s; R += dR; M += dM; O += Math.max(0, 1 - Math.abs(h - 25) / 15) * s;
        const q = od(r, (x * S[0] + yy * S[1]) / r, 7);
        for (let c = 0; c < 3; c++) { const T = Math.exp(-(bR[c] * (R + q[0]) + bM * 1.1 * (M + q[1]) + bO[c] * (O + q[2]))), Tv = Math.exp(-(bR[c] * R + bM * 1.1 * M + bO[c] * O)); o[c] += T * (bR[c] * dR * pR + bM * dM * pM) + Tv * .055 * (bR[c] * dR + bM * dM) * Math.exp(-bR[c] * 9); }
      }
      const p = (j * W + i) * 4; for (let c = 0; c < 3; c++)d[p + c] = o[c] * SUN_I * 1.15; d[p + 3] = 1;
    }
  }
  const h = new Uint16Array(d.length); for (let i = 0; i < d.length; i++)h[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(h, W, H, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
export const COMMON = /*glsl*/`
uniform float uTime; uniform vec3 uSun; uniform sampler2D uSky;
#ifndef PI
#define PI 3.14159265359
#endif
vec3 skyAt(vec3 d){ vec2 s=normalize(uSun.xz),h=normalize(d.xz+1e-5); float a=acos(clamp(dot(s,h),-1.,1.))/PI; float e=sqrt(asin(clamp(d.y,0.,1.))/(PI*.5));
  return texture2D(uSky,vec2(a*(127./128.)+.5/128.,e*(127./128.)+.5/128.)).rgb; }
// height fog integral for exp(-y/H)
float fogInt(float y0,float y1,float d,float H){ float a=(y1-y0)/H; float e0=exp(-clamp(y0/H,-3.,60.)),e1=exp(-clamp(y1/H,-3.,60.)); return d*(abs(a)<1e-3?e0:(e0-e1)/a); }
vec3 aerial(vec3 col,vec3 wp){
  vec3 v=wp-cameraPosition; float d=length(v); vec3 dir=v/max(d,1e-3);
  float y0=cameraPosition.y,y1=wp.y; if(abs(y1-y0)<.5)y1=y0+.5;
  float r=fogInt(y0,y1,d,7000.), m=fogInt(y0,y1,d,900.), g=fogInt(y0+14.,y1+14.,d,46.);
  vec3 tR=vec3(5.8,13.5,33.1)*1.15e-6*r; float tM=5.2e-5*m+smoothstep(200.,2600.,d)*9.e-5*g;
  vec3 T=exp(-tR-tM);
  vec3 hd=normalize(vec3(dir.x,max(dir.y,.0)+.035,dir.z)); vec3 S=skyAt(hd); float mu=max(dot(dir,uSun),0.);
  vec3 sR=S*vec3(.62,.80,1.02), sM=mix(S,vec3(dot(S,vec3(.33)))*vec3(1.10,1.02,.92),.45)*(1.+.9*pow(mu,6.));
  vec3 inS=(sR*tR+sM*tM)/(tR+tM+1e-9);
  return col*T+inS*(1.-T);
}`;
const SHV = `varying vec3 vWP;`;
const SHF = /*glsl*/`varying vec3 vWP; uniform mat3 normalMatrix; uniform sampler2D uTreeSh; uniform mat4 uTreeShM; uniform float uTreeShOn; uniform vec4 uShC; uniform sampler2D uMidB,uFarA;
float farSun(vec3 p){
  float w=smoothstep(uShC.w*.80,uShC.w*.95,length(p-uShC.xyz)); if(w<=0.) return 1.;
  float s=1.; vec2 m=p.xz/2048.+.5; vec2 e=abs(p.xz);
  float bk=max(e.x,e.y)<1000.?texture2D(uMidB,m).r:texture2D(uFarA,p.xz/16384.+.5).r;
  if(uTreeShOn>.5){ vec3 q=(uTreeShM*vec4(p,1.)).xyz; if(all(lessThan(abs(q.xy-.5),vec2(.499)))){ float t=0.; vec2 px=vec2(1./4096.); float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283; mat2 R=mat2(cos(a),-sin(a),sin(a),cos(a));
     for(int i=0;i<6;i++){float r=sqrt((float(i)+.5)/6.)*2.6; float b=float(i)*2.4; t+=step(q.z-.0022,texture2D(uTreeSh,q.xy+R*vec2(cos(b),sin(b))*r*px).r);} s=t/6.; } }
  return mix(1.,min(s,bk),w); }`;
let patched = false;
export function world(mat, o = {}) {
  if (!patched) { patched = true; const c = THREE.ShaderChunk; // one sun, two shadow maps: [1] is small and redrawn every frame round the player, [0] is wide and kept until something in it changes
    c.lights_fragment_begin = c.lights_fragment_begin.replace(/#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_DIR_LIGHTS[\s\S]*?#pragma unroll_loop_end/, `directionalLight=directionalLights[0]; getDirectionalLightInfo( directionalLight, directLight );
#ifdef WORLD_LIT
 directLight.color*=farSun(vWP);
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
 directLight.color*=( directLight.visible && receiveShadow ) ? sunShadow() : 1.0;
#endif
 RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`);
    c.shadowmap_pars_fragment += `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
float sunShadow(){ vec2 e=abs(vDirectionalShadowCoord[1].xy*2.-1.); float b=smoothstep(.84,.97,max(e.x,e.y)),s=0.;
 if(b<1.) s+=(1.-b)*getShadow(directionalShadowMap[1],directionalLightShadows[1].shadowMapSize,directionalLightShadows[1].shadowIntensity,directionalLightShadows[1].shadowBias,directionalLightShadows[1].shadowRadius,vDirectionalShadowCoord[1]);
 if(b>0.) s+=b*getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowIntensity,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
 return s; }
#endif`; }
  mat.defines = { ...(mat.defines || {}), WORLD_LIT: 1 }; mat.fog = false;
  mat.onBeforeCompile = (s, r) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + SHV + '\nuniform float uTime;uniform float uWind;\n' + (o.vPars || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vMain || ''))
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (o.vNormal || ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
 { vec4 wq=vec4(transformed,1.);
 #ifdef USE_INSTANCING
 wq=instanceMatrix*wq;
 #endif
 vWP=(modelMatrix*wq).xyz; }`);
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + '\n' + SHF + '\n' + (o.fPars || ''))
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb=aerial(gl_FragColor.rgb,vWP);');
    if (o.fMap) f = f.replace('#include <map_fragment>', '#include <map_fragment>\n' + o.fMap);
    if (o.fRough) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + o.fRough);
    if (o.fMetal) f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + o.fMetal);
    if (o.fNormal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + o.fNormal);
    if (o.fAO) f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + o.fAO);
    if (o.fEnd) f = f.replace('#include <opaque_fragment>', o.fEnd + '\n#include <opaque_fragment>');
    s.fragmentShader = f; mat.userData.shader = s;
  };
  const key = o.key || JSON.stringify([o.vMain, o.vNormal, o.fMap, o.fNormal, o.fRough, o.fMetal, o.fAO, o.fEnd, o.vPars, o.fPars]); mat.customProgramCacheKey = () => key; return mat;
}
export const std = (p, o) => world(new THREE.MeshStandardMaterial(p), o);

export function makeSky() {
  U.uSky.value = skyTable();
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: { ...U, uDisc: { value: 1 } },
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; gl_Position.z=p.w*.999999; }`,
    fragmentShader: COMMON + /*glsl*/`varying vec3 vD; uniform sampler2D uClouds,uCloudsT; uniform float uCloudRot,uDisc;
    void main(){ vec3 d=normalize(vD); vec3 c=skyAt(vec3(d.x,max(d.y,.0),d.z));
      float mu=dot(d,uSun);
      vec3 disc=vec3(1.,.93,.80)*(smoothstep(.99994,.99998,mu)*420.+pow(max(mu,0.),1800.)*5.+pow(max(mu,0.),220.)*.35)*uDisc;
      float e=asin(clamp(d.y,-1.,1.))*180./PI; float v=pow(clamp((e+2.)/92.,0.,1.),1./1.7); float u=atan(d.x,-d.z)/(2.*PI)+uCloudRot;
      vec2 dx=dFdx(vec2(u,v)),dy=dFdy(vec2(u,v)); if(abs(dx.x)>.5)dx.x-=sign(dx.x); if(abs(dy.x)>.5)dy.x-=sign(dy.x);
      vec3 q=textureGrad(uClouds,vec2(u,1.-v),dx,dy).rgb; q=q*q*8.; float T=textureGrad(uCloudsT,vec2(u,1.-v),dx,dy).r;
      float hz=smoothstep(.2,7.,e); T=mix(1.,T,hz); q*=hz;
      c=(c+disc)*mix(T,T*T,.0)+q*vec3(.45,.45,.46)+(1.-T)*skyAt(vec3(0.,1.,0.))*vec3(.62,.58,.55);
      if(d.y<0.&&uDisc<.5) c=mix(c*.55,vec3(.20,.21,.12)*1.5,smoothstep(0.,-.12,d.y));
      gl_FragColor=vec4(c,1.); }` });
  const o = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m); o.frustumCulled = false; o.renderOrder = 50; o.layers.enable(1); return o;
}
