// HDR pipeline: MSAA scene -> half-res ground-truth AO -> bloom -> filmic grade -> sharpen
import { THREE } from './core.js';
const VS = `varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const pass = (fs, u, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, ...extra });
export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.q.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.q); this.ao = true; this.samples = 4; this.exposure = 1;
    const T = v => ({ value: v });
    this.mAO = pass(/*glsl*/`varying vec2 v; uniform sampler2D tD; uniform mat4 uIP; uniform vec2 uR; uniform float uK;
      vec3 vp(vec2 u){ float d=texture2D(tD,u).r; vec4 p=uIP*vec4(vec3(u,d)*2.-1.,1.); return p.xyz/p.w; }
      void main(){ float d0=texture2D(tD,v).r; if(d0>=.99999){gl_FragColor=vec4(1.,0.,0.,1.);return;} vec3 P=vp(v); if(-P.z>140.){gl_FragColor=vec4(1.,-P.z,0.,1.);return;}
       vec3 a=vp(v+vec2(uR.x,0.))-P,b=P-vp(v-vec2(uR.x,0.)),c=vp(v+vec2(0.,uR.y))-P,d=P-vp(v-vec2(0.,uR.y)); vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d)); vec3 V=normalize(-P);
       float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float occ=0.; float RAD=1.15; float pr=clamp(RAD*uK/(-P.z),4.*uR.y,.22);
       for(int s=0;s<3;s++){ float ph=(float(s)+n)*3.14159/3.; vec2 o=vec2(cos(ph)*uR.x/uR.y,sin(ph)); vec3 D=vec3(cos(ph),sin(ph),0.); vec3 oD=D-dot(D,V)*V, ax=cross(D,V), pN=N-ax*dot(N,ax); float ln=length(pN)+1e-5; float sg=sign(dot(oD,pN)); float cn=clamp(dot(pN,V)/ln,-1.,1.); float nA=sg*acos(cn);
         for(int k=0;k<2;k++){ float sd=k==0?-1.:1.; float hc=-1.; for(int i=0;i<5;i++){ float t=(float(i)+fract(n*7.+float(s)*.37)+.1)/5.; t*=t; vec3 S=vp(v+o*sd*(t*pr+uR.y*1.2))-P; float L=length(S); float w=clamp(1.-L*L/(RAD*RAD*1.6),0.,1.); hc=max(hc,mix(-1.,dot(S/L,V),w)); }
           float h=sd*acos(clamp(hc,-1.,1.)); h=nA+clamp(h-nA,-1.5708,1.5708); occ+=ln*.25*(cn+2.*h*sin(nA)-cos(2.*h-nA)); } }
       float ao=clamp(occ/3.,0.,1.); ao=mix(ao,1.,smoothstep(70.,140.,-P.z)); gl_FragColor=vec4(ao,-P.z,0.,1.); }`, { tD: T(null), uIP: T(new THREE.Matrix4()), uR: T(new THREE.Vector2()), uK: T(1) });
    this.mBl = pass(`varying vec2 v; uniform sampler2D t; uniform vec2 d; void main(){ vec2 c=texture2D(t,v).rg; float s=c.r,w=1.; for(int i=1;i<=3;i++)for(int k=-1;k<=1;k+=2){ vec2 q=texture2D(t,v+d*float(i*k)).rg; float g=exp(-float(i*i)*.16)*step(abs(q.g-c.g),.04*c.g+.08); s+=q.r*g; w+=g;} gl_FragColor=vec4(s/w,c.g,0.,1.); }`, { t: T(null), d: T(new THREE.Vector2()) });
    this.mDown = pass(`varying vec2 v; uniform sampler2D t; uniform vec2 p; uniform float f; vec3 S(vec2 o){ return min(texture2D(t,v+o*p).rgb,vec3(40.)); } void main(){ vec3 a=S(vec2(-1.,-1.)),b=S(vec2(1.,-1.)),c=S(vec2(-1.,1.)),d=S(vec2(1.,1.)); if(f>.5){ vec4 w=1./(1.+vec4(max(a.r,max(a.g,a.b)),max(b.r,max(b.g,b.b)),max(c.r,max(c.g,c.b)),max(d.r,max(d.g,d.b)))); gl_FragColor=vec4((a*w.x+b*w.y+c*w.z+d*w.w)/dot(w,vec4(1.)),1.);} else gl_FragColor=vec4((a+b+c+d)*.25,1.); }`, { t: T(null), p: T(new THREE.Vector2()), f: T(0) });
    this.mUp = pass(`varying vec2 v; uniform sampler2D t; uniform vec2 p; void main(){ vec3 s=texture2D(t,v).rgb*4.; s+=(texture2D(t,v+vec2(p.x,0.)).rgb+texture2D(t,v-vec2(p.x,0.)).rgb+texture2D(t,v+vec2(0.,p.y)).rgb+texture2D(t,v-vec2(0.,p.y)).rgb)*2.; s+=texture2D(t,v+p).rgb+texture2D(t,v-p).rgb+texture2D(t,v+vec2(p.x,-p.y)).rgb+texture2D(t,v+vec2(-p.x,p.y)).rgb; gl_FragColor=vec4(s/16.,.62); }`, { t: T(null), p: T(new THREE.Vector2()) }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor });
    this.mOut = pass(/*glsl*/`varying vec2 v; uniform sampler2D t,tAO,tB; uniform vec2 p; uniform float uE,uT,uF; uniform vec2 uR2;
      vec3 S(vec2 u){ return texture2D(t,u).rgb; }
      vec3 aces(vec3 c){ c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c; c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081); return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
      vec3 tm(vec3 c){ return aces(c*1.02); }
      void main(){ vec3 c=S(v); float z=0.;
        // joint-bilateral upsample of AO
        vec2 a0=texture2D(tAO,v).rg; float ao=a0.r; float l=dot(c,vec3(.3,.59,.11)); 
        vec3 tint=pow(vec3(ao),vec3(.92,1.,1.06)*1.15); c*=mix(tint,vec3(1.),smoothstep(.55,3.2,l)*.55);
        c+=(texture2D(tB,v).rgb-c*0.)*.030; c*=uE;
        vec2 q=v-.5; c*=1.-dot(q,q)*.38;
        c=tm(c);
        // grade: warm highlights, slightly cool shadows, gentle contrast
        float L=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(L),c,1.08); c+=vec3(-.004,.000,.010)*(1.-smoothstep(0.,.35,L)); c*=mix(vec3(1.),vec3(1.018,1.0,.972),smoothstep(.3,.9,L));
        c=clamp(c,0.,1.); c=mix(c,c*c*(3.-2.*c),.10); c=mix(c,vec3(0.),uF);
        c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
        float n=fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5453); c+=(n-.5)/170.; gl_FragColor=vec4(c,1.); }`, { t: T(null), tAO: T(null), tB: T(null), p: T(new THREE.Vector2()), uE: T(1), uT: T(0), uF: T(0), uR2: T(new THREE.Vector2()) });
    this.mSh = pass(/*glsl*/`varying vec2 v; uniform sampler2D t; uniform vec2 p; uniform float k; void main(){ vec3 c=texture2D(t,v).rgb,a=texture2D(t,v+vec2(p.x,0.)).rgb,b=texture2D(t,v-vec2(p.x,0.)).rgb,d=texture2D(t,v+vec2(0.,p.y)).rgb,e=texture2D(t,v-vec2(0.,p.y)).rgb; vec3 mn=min(c,min(min(a,b),min(d,e))),mx=max(c,max(max(a,b),max(d,e))); vec3 w=sqrt(clamp(min(mn,1.-mx)/max(mx,1e-3),0.,1.))*k; gl_FragColor=vec4(clamp((c+(a+b+d+e)*w)/(1.+4.*w),0.,1.),1.); }`, { t: T(null), p: T(new THREE.Vector2()), k: T(-.13) });
  }
  setSize(w, h) {
    this.w = w; this.h = h;[this.main, this.a1, this.a2, this.ldr, ...(this.b || [])].forEach(t => t && t.dispose()); const H = { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(w, h, { ...H, depthBuffer: true, samples: this.samples }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const a = w >> 1, b = h >> 1; this.a1 = new THREE.WebGLRenderTarget(a, b, H); this.a2 = new THREE.WebGLRenderTarget(a, b, H); this.ldr = new THREE.WebGLRenderTarget(w, h, { ...H, type: THREE.UnsignedByteType });
    this.b = []; let x = w, y = h; for (let i = 0; i < 6; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.b.push(new THREE.WebGLRenderTarget(x, y, H)); }
  }
  run(m, t) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.sc, this.cam); }
  render(scene, cam, time, fade = 0) {
    const r = this.r, { main, a1, a2, b } = this; r.autoClear = false; r.setRenderTarget(main); r.clear(); r.render(scene, cam);
    const u = this.mAO.uniforms; if (this.ao) { u.tD.value = main.depthTexture; u.uIP.value.copy(cam.projectionMatrixInverse); u.uR.value.set(1 / this.w, 1 / this.h); u.uK.value = cam.projectionMatrix.elements[5] * .5; this.run(this.mAO, a1); for (let i = 0; i < 2; i++) { this.mBl.uniforms.t.value = a1.texture; this.mBl.uniforms.d.value.set(1 / a1.width, 0); this.run(this.mBl, a2); this.mBl.uniforms.t.value = a2.texture; this.mBl.uniforms.d.value.set(0, 1 / a1.height); this.run(this.mBl, a1); } } else { r.setRenderTarget(a1); r.setClearColor(0xffffff, 1); r.clear(); r.setClearColor(0, 1); }
    let s = main; const d = this.mDown.uniforms; b.forEach((t, i) => { d.t.value = s.texture; d.p.value.set(1 / s.width, 1 / s.height); d.f.value = i === 0 ? 1 : 0; this.run(this.mDown, t); s = t; });
    for (let i = b.length - 1; i > 0; i--) { this.mUp.uniforms.t.value = b[i].texture; this.mUp.uniforms.p.value.set(1 / b[i].width, 1 / b[i].height); this.run(this.mUp, b[i - 1]); }
    const o = this.mOut.uniforms; o.t.value = main.texture; o.tAO.value = a1.texture; o.tB.value = b[0].texture; o.uE.value = this.exposure; o.uT.value = time % 7; o.uF.value = fade; this.run(this.mOut, this.ldr);
    this.mSh.uniforms.t.value = this.ldr.texture; this.mSh.uniforms.p.value.set(1 / this.w, 1 / this.h); this.run(this.mSh, null);
  }
}
