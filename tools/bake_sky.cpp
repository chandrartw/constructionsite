// Offline volumetric cloud panorama. Output: rgb = in-scattered cloud light (sun + sky), a = transmittance.
// Equirect azimuth 0..360 (0=north/-z, clockwise), elevation -2..90 deg (sqrt-warped toward the horizon)
#include <cstdio>
#include <cmath>
#include <vector>
#include <algorithm>
#include <cstdint>
#include <string>
using namespace std;typedef float F;
static inline F cl(F x,F a,F b){return x<a?a:(x>b?b:x);} static inline F mix(F a,F b,F t){return a+(b-a)*t;} static inline F ss(F a,F b,F x){F t=cl((x-a)/(b-a),0,1);return t*t*(3-2*t);}
const int N=128;static vector<F> vol(N*N*N),wor(N*N*N);
static inline uint32_t hh(int x,int y,int z,uint32_t s){uint32_t h=s+x*374761393u+y*668265263u+z*2147483647u;h=(h^(h>>13))*1274126177u;h=(h^(h>>15))*2246822519u;return h^(h>>16);}
static F vn(F x,F y,F z,int per,uint32_t s){int xi=floorf(x),yi=floorf(y),zi=floorf(z);F fx=x-xi,fy=y-yi,fz=z-zi;auto w=[&](int a){return ((a%per)+per)%per;};
 auto g=[&](int i,int j,int k){uint32_t h=hh(w(xi+i),w(yi+j),w(zi+k),s);F u=(h&1023)/511.5f-1,v=((h>>10)&1023)/511.5f-1,q=((h>>20)&1023)/511.5f-1;return u*(fx-i)+v*(fy-j)+q*(fz-k);};
 F u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10),t=fz*fz*fz*(fz*(fz*6-15)+10);
 return mix(mix(mix(g(0,0,0),g(1,0,0),u),mix(g(0,1,0),g(1,1,0),u),v),mix(mix(g(0,0,1),g(1,0,1),u),mix(g(0,1,1),g(1,1,1),u),v),t);}
static F worley(F x,F y,F z,int per,uint32_t s){int xi=floorf(x),yi=floorf(y),zi=floorf(z);F m=9;auto w=[&](int a){return ((a%per)+per)%per;};for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)for(int k=-1;k<2;k++){uint32_t h=hh(w(xi+i),w(yi+j),w(zi+k),s);F a=xi+i+(h&1023)/1024.f-x,b=yi+j+((h>>10)&1023)/1024.f-y,c=zi+k+((h>>20)&1023)/1024.f-z;m=min(m,a*a+b*b+c*c);}return 1-min(1.f,sqrtf(m));}
static F samp(const vector<F>&v,F x,F y,F z){x*=N;y*=N;z*=N;int i=floorf(x),j=floorf(y),k=floorf(z);F a=x-i,b=y-j,c=z-k;auto g=[&](int p,int q,int r){return v[((k+r)&(N-1))*N*N+((j+q)&(N-1))*N+((i+p)&(N-1))];};return mix(mix(mix(g(0,0,0),g(1,0,0),a),mix(g(0,1,0),g(1,1,0),a),b),mix(mix(g(0,0,1),g(1,0,1),a),mix(g(0,1,1),g(1,1,1),a),b),c);}
const F LO=1750,HI=3900,RE=6360e3;
static F dens(F x,F y,F z,bool det){ // metres
  F h=(y-LO)/(HI-LO);if(h<0||h>1)return 0;
  F cov=samp(vol,x/46000+.13f,.37f,z/46000+.61f)*.75f+samp(vol,x/17000+.6f,.7f,z/17000)*.5f;  // -1..1
  F d2=sqrtf(x*x+z*z);
  cov+=-.02f+.10f*ss(9000,30000,d2)-.10f*ss(9000,2500,d2);
  F top=.22f+.75f*ss(.0f,.5f,cov);
  F prof=ss(0,.07f,h)*ss(top,top*.45f,h);
  F b=samp(vol,x/6200,y/5200,z/6200)*.55f+.62f*samp(wor,x/4300,y/4300,z/4300);
  F v=(b+cov*1.05f-.30f)*prof;
  if(v<=0)return 0; if(!det)return min(v*2.2f,1.f);
  F e=samp(wor,x/1050+.3f,y/1050,z/1050)*.6f+samp(wor,x/390,y/390,z/390)*.4f;
  v-=(1-e)*.24f*(1-.6f*ss(.0f,.35f,v)); return cl(v*3.2f,0,1);
}
static F cirrus(F x,F z){F u=x*.8f+z*.6f,w=z*.8f-x*.6f;F s=samp(vol,u/60000,.2f,w/17000)*.6f+samp(vol,u/21000+.3f*samp(vol,x/30000,.5f,z/30000),.5f,w/5200)*.5f+samp(vol,u/9000,.8f,w/1500)*.22f;F m=samp(vol,x/70000+.4f,.9f,z/70000+.1f);return cl((s+.55f*m+.02f)*.55f,0,.42f);}
int main(int c,char**v){string o=v[1];int W=atoi(v[2]),H=atoi(v[3]);
 #pragma omp parallel for
 for(int k=0;k<N;k++)for(int j=0;j<N;j++)for(int i=0;i<N;i++){F x=i/(F)N,y=j/(F)N,z=k/(F)N;F a=1,r=0,n=0;int p=4;for(int q=0;q<5;q++){r+=a*vn(x*p,y*p,z*p,p,q*7+1);n+=a;a*=.55f;p*=2;}vol[k*N*N+j*N+i]=r/n*2.1f;
  r=0;a=1;n=0;p=6;for(int q=0;q<3;q++){r+=a*worley(x*p,y*p,z*p,p,q*13+3);n+=a;a*=.5f;p*=2;}wor[k*N*N+j*N+i]=cl((r/n-.18f)*1.5f,0,1);}
 F el=29*M_PI/180,az=62*M_PI/180;F S[3]={sinf(az)*cosf(el),sinf(el),-cosf(az)*cosf(el)};
 vector<F>img(W*H*4);
 #pragma omp parallel for schedule(dynamic,4)
 for(int j=0;j<H;j++)for(int i=0;i<W;i++){
  F e=(j+.5f)/H;e=(-2+92*powf(e,1.7f))*M_PI/180;F a=(i+.5f)/W*2*M_PI;F d[3]={sinf(a)*cosf(e),sinf(e),-cosf(a)*cosf(e)};
  F T=1,C[3]={0,0,0};F mu=d[0]*S[0]+d[1]*S[1]+d[2]*S[2];
  auto hg=[&](F g){return (1-g*g)/(4*M_PI*powf(1+g*g-2*g*mu,1.5f));};F ph=mix(hg(.8f),hg(-.2f),.45f),ph2=mix(hg(.4f),hg(-.1f),.5f);
  auto hit=[&](F alt){F b=RE*d[1],c0=RE*RE-(RE+alt)*(RE+alt);return -b+sqrtf(b*b-c0);};
  if(e>-.025f){F t0=hit(LO),t1=hit(HI);t1=min(t1,t0+26000);if(t0<95000){int n=110;F dt=(t1-t0)/n;F jit=(hh(i,j,1,9)&1023)/1024.f;F t=t0+jit*dt;
   for(int s=0;s<n&&T>.01f;s++,t+=dt){F x=d[0]*t,z=d[2]*t,y=d[1]*t+(x*x+z*z)/(2*RE);F D=dens(x,y,z,true);if(D<=0)continue;
     F od=0,sl=60;for(int q=0;q<6;q++){F l=sl*(q==0?.5f:1);od+=dens(x+S[0]*sl*1.2f,y+S[1]*sl*1.2f,z+S[2]*sl*1.2f,q<3)*sl*.9f;sl*=1.75f;(void)l;}
     const F sg=.016f;F b0=expf(-od*sg),b1=.45f*expf(-od*sg*.28f),b2=.22f*expf(-od*sg*.07f);
     F h=(y-LO)/(HI-LO);F pw=1-.72f*expf(-D*3.0f);F sun=(b0*ph*1.0f+b1*ph2+b2*.08f)*pw*21;
     F am=.34f+.60f*ss(0,.8f,h);
     F L[3]={sun*1.0f+am*.62f,sun*.86f+am*.76f,sun*.70f+am*1.0f};
     F tr=expf(-D*sg*dt*1.15f);F fd=expf(-t/52000);          // aerial fade handled with alpha later
     for(int k=0;k<3;k++)C[k]+=T*(1-tr)*L[k]*fd;T*=1-(1-tr)*fd;}}
   F tc=hit(8800);if(tc<150000){F x=d[0]*tc,z=d[2]*tc;F q=cirrus(x,z)*expf(-tc/60000);F L=(ph*3+ph2*1.6f+.32f);for(int k=0;k<3;k++)C[k]+=T*q*L*(k==0?1.05f:k==1?.98f:.92f);T*=1-q*.8f;}}
  F*p=&img[(j*W+i)*4];p[0]=C[0];p[1]=C[1];p[2]=C[2];p[3]=T;}
 FILE*f=fopen((o+"/sky.f32").c_str(),"wb");fwrite(img.data(),4,img.size(),f);fclose(f);}
