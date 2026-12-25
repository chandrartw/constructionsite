// Offline terrain bake: macro shapes -> stream-power river incision -> talus -> site/lake carving
// g++ -O3 -march=native -fopenmp bake_terrain.cpp -o bake_terrain && ./bake_terrain outdir
#include <cstdio>
#include <cmath>
#include <vector>
#include <algorithm>
#include <string>
#include <cstdint>
#include <queue>
using namespace std;
typedef float F;
static inline F clampf(F x,F a,F b){return x<a?a:(x>b?b:x);}
static inline F mix(F a,F b,F t){return a+(b-a)*t;}
static inline F ss(F a,F b,F x){F t=clampf((x-a)/(b-a),0,1);return t*t*(3-2*t);}
static inline uint32_t h2(int x,int y,uint32_t s){uint32_t h=s+x*374761393u+y*668265263u;h=(h^(h>>13))*1274126177u;return h^(h>>16);}
static F gn(F x,F y,uint32_t s){int xi=floorf(x),yi=floorf(y);F fx=x-xi,fy=y-yi;
 auto g=[&](int i,int j){uint32_t h=h2(xi+i,yi+j,s);F a=(h&0xffff)/65536.f*6.2831853f;return cosf(a)*(fx-i)+sinf(a)*(fy-j);};
 F u=fx*fx*fx*(fx*(fx*6-15)+10),v=fy*fy*fy*(fy*(fy*6-15)+10);
 return 1.5f*mix(mix(g(0,0),g(1,0),u),mix(g(0,1),g(1,1),u),v);}
static F fbm(F x,F y,int o,uint32_t s,F gain=.5f){F a=1,r=0,n=0;for(int i=0;i<o;i++){r+=a*gn(x,y,s+i*17);n+=a;a*=gain;F t=x*1.6f-y*1.2f;y=x*1.2f+y*1.6f;x=t;}return r/n;}
static F ridged(F x,F y,int o,uint32_t s){F a=1,r=0,n=0,w=1;for(int i=0;i<o;i++){F v=1-fabsf(gn(x,y,s+i*31));v*=v;r+=a*v*w;w=clampf(v*1.6f,0,1);n+=a;a*=.5f;F t=x*1.6f-y*1.2f;y=x*1.2f+y*1.6f;x=t;}return r/n;}
static F smax(F a,F b,F k){F h=clampf(.5f+.5f*(a-b)/k,0,1);return mix(b,a,h)+k*h*(1-h);}
static F smin(F a,F b,F k){return -smax(-a,-b,k);}
const F VX=-500,VZ=-6300;            // volcano
const F LAKE=-14.f;                  // water level
// smooth uplift field: how high the ranges want to be (rivers carve the ridges themselves)
static F corridor(F x,F z){F d=sqrtf(x*x+z*z),ang=atan2f(x+30,-z);return 1-expf(-powf((ang+.06f)/.27f,2))*(1-.6f*ss(4500,7000,d));}
static F uplift(F x,F z){
  F d=sqrtf(x*x+z*z);F wx=x+500*fbm(x/2300,z/2300,3,11),wz=z+500*fbm(x/2300,z/2300,3,12);
  F u=.45f+.75f*fbm(wx/2600,wz/2600,3,5); u=clampf(u,.12f,1.3f);
  F amp=ss(300,1300,d)*(260+330*ss(1200,4200,d));
  auto bump=[&](F cx,F cz,F rx,F rz,F H,F rot){F c=cosf(rot),s=sinf(rot);F dx=wx-cx,dz=wz-cz;F u=(dx*c+dz*s)/rx,v=(-dx*s+dz*c)/rz;return H*expf(-(u*u+v*v));};
  F b=bump(-1050,-900,420,340,300,.5f)+bump(-1900,-1900,760,520,420,.7f)+bump(1080,-950,380,360,260,-.4f)+bump(1900,-2100,800,520,440,-.6f)
     +bump(-3700,-4300,1700,900,560,.6f)+bump(3500,-5000,1800,900,520,-.5f)+(700+0)*ss(300,3600,z)*(.6f+.4f*u);
  return (u*amp*.75f+b)*(.10f+.90f*corridor(x,z))*ss(200,900,d)+4;
}
static F volcano(F x,F z){
  F r=sqrtf((x-VX)*(x-VX)+(z-VZ)*(z-VZ)); F a=atan2f(z-VZ,x-VX);
  F rr=r*(1+.05f*sinf(a*3+1)+.05f*fbm(cosf(a)*2,sinf(a)*2,3,77));
  F v=-150+2150*expf(-rr/1900.f)*(1-.10f*ss(900,0,rr));
  F rim=1545+34*sinf(a*2+.6f)+18*sinf(a*5); v=smin(v,rim,60); if(rr<220) v-=90*ss(220,60,rr);
  return v;
}
static F sdEll(F x,F z,F cx,F cz,F rx,F rz){F u=(x-cx)/rx,v=(z-cz)/rz;return (sqrtf(u*u+v*v)-1)*min(rx,rz);}
static F segd(F px,F pz,F ax,F az,F bx,F bz,F&t){F dx=bx-ax,dz=bz-az;t=clampf(((px-ax)*dx+(pz-az)*dz)/(dx*dx+dz*dz),0,1);F ex=px-ax-dx*t,ez=pz-az-dz*t;return sqrtf(ex*ex+ez*ez);}
// road control points; heights are taken from the terrain itself, then smoothed
static const F RA[][2]={{-58,10},{-92,6},{-124,-10},{-150,-42},{-170,-80},{-204,-108},{-246,-118},{-292,-120},{-344,-138},{-400,-180}};
static const F RB[][2]={{-124,-10},{-166,-2},{-208,22},{-246,62},{-268,112},{-312,150},{-372,168},{-440,206},{-520,262},{-600,330}};
struct P3{F x,z,y;};static vector<P3> roads[2];
static F lakeSd(F x,F z){F q=x*.8f+z*.6f,w=z*.8f-x*.6f;F n=46*fbm(q/190,w/190,5,91);F a=sdEll(x,z,20,-440,330,205);F b=sdEll(x,z,-270,-330,150,90);F c=sdEll(x,z,270,-560,190,120);return smin(smin(a,b,70),c,70)+n;}
static F natural(F x,F z,F h){
  F d=sqrtf(x*x+z*z);F q=x*.8f+z*.6f,w=z*.8f-x*.6f;F n1=fbm(q/85,w/85,5,201),n2=fbm(q/19,w/19,4,203);
  F L=lakeSd(x,z);
  F t=LAKE+(L>0?.2f*powf(L,.8f):-13*(1-expf(L/30)))+n1*4.5f*ss(4,90,L)+n2*.7f*ss(4,40,L);
  t+=48*ss(70,420,z)+.05f*max(z-300,0.f);
  t+=25*expf(-(powf((x-138+8*n1)/66,2)+powf((z-50)/80,2)));
  t+=9*expf(-(powf((x+30)/120,2)+powf((z-150)/60,2)));
  return mix(t,h,ss(430,900,d+60*n1)*ss(-5,90,L));
}
static F roadAt(F x,F z,F&y){F best=1e9;y=0;for(auto&R:roads)for(size_t i=0;i+1<R.size();i++){F t;F d=segd(x,z,R[i].x,R[i].z,R[i+1].x,R[i+1].z,t);if(d<best){best=d;y=mix(R[i].y,R[i+1].y,t);}}return best;}
static F nearShape(F x,F z,F h0){
  F q=x*.8f+z*.6f,w=z*.8f-x*.6f;F n1=fbm(q/60,w/60,4,221),n2=fbm(q/14,w/14,4,203);
  F h=natural(x,z,h0);
  F ax=fabsf(x)/72,az=fabsf(z+2)/52;F pd=powf(ax*ax*ax+az*az*az,1/3.f)+.10f*n1;
  F bench=.022f*z+.5f+.25f*n1+.06f*n2;
  h=mix(bench,h,ss(1.0f,1.42f,pd));
  F e=sdEll(x,z,66,34,44,34)+7*n1+2.4f*n2;            // quarry pit in the eastern hill
  if(e<14){F fl=.6f+.02f*z+.25f*n2;F wall=.62f*ss(-1.5f,2.6f,e)+.38f*ss(6.5f,9.5f,e);h=mix(min(h,fl),h,h>fl?wall:ss(-1,3,e));}
  F ry;F rd=roadAt(x,z,ry);F bank=min(fabsf(h-ry)*1.6f,14.f)+2.5f;h=mix(ry+.05f*n2,h,ss(3.f,3.f+bank,rd));
  return h;
}
static void save(const string&f,const vector<F>&v){FILE*o=fopen(f.c_str(),"wb");fwrite(v.data(),4,v.size(),o);fclose(o);}
struct Grid{int n;F c;F org;vector<F>h;F X(int i)const{return org+i*c;}
 F at(F x,F z)const{F u=clampf((x-org)/c,1,n-3),v=clampf((z-org)/c,1,n-3);int i=u,j=v;F a=u-i,b=v-j;
  auto w=[](F t,F*o){F t2=t*t,t3=t2*t;o[0]=(-t+2*t2-t3)*.5f;o[1]=(2-5*t2+3*t3)*.5f;o[2]=(t+4*t2-3*t3)*.5f;o[3]=(t3-t2)*.5f;};F wa[4],wb[4];w(a,wa);w(b,wb);F r=0;for(int q=0;q<4;q++)for(int p=0;p<4;p++)r+=wa[p]*wb[q]*h[(j-1+q)*n+i-1+p];return r;}};
static void streamPower(Grid&g,int iters,F K,F dt,F Kd,F talus,vector<F>&areaOut,const vector<F>*U=nullptr){
  int n=g.n,N=n*n;vector<int>rec(N),ord(N);vector<F>A(N);vector<char>vis;
  int dx[8]={1,-1,0,0,1,1,-1,-1},dy[8]={0,0,1,-1,1,-1,1,-1};
  vector<F>f(N);
  for(int it=0;it<iters;it++){
    // priority flood (gives routing through pits)
    if(it%4==0){
      vis.assign(N,0);typedef pair<F,int>P;priority_queue<P,vector<P>,greater<P>>q;int k=0;
      for(int i=0;i<n;i++)for(int e:{i,(n-1)*n+i,i*n,i*n+n-1})if(!vis[e]){vis[e]=1;rec[e]=e;q.push({g.h[e],e});}
      while(!q.empty()){auto p=q.top();q.pop();int c=p.second;ord[k++]=c;int x=c%n,y=c/n;f[c]=p.first;
        for(int d=0;d<8;d++){int X=x+dx[d],Y=y+dy[d];if(X<0||Y<0||X>=n||Y>=n)continue;int m=Y*n+X;if(vis[m])continue;vis[m]=1;rec[m]=c;q.push({max(g.h[m],p.first+1e-3f*(1+(h2(m,it,7)&255))),m});}}
      // steepest receivers on the flooded surface
      #pragma omp parallel for
      for(int c=0;c<N;c++){int x=c%n,y=c/n;if(x==0||y==0||x==n-1||y==n-1)continue;F bs=0;int b=rec[c];for(int d=0;d<8;d++){int m=(y+dy[d])*n+x+dx[d];F s=(f[c]-f[m])/(d<4?1.f:1.41421f);if(s>bs){bs=s;b=m;}}rec[c]=b;}
    }
    if(U){
      #pragma omp parallel for
      for(int c=0;c<N;c++)g.h[c]+=(*U)[c]*dt;}
    fill(A.begin(),A.end(),g.c*g.c);for(int k=N-1;k>=0;k--){int c=ord[k];if(rec[c]!=c)A[rec[c]]+=A[c];}
    for(int k=0;k<N;k++){int c=ord[k],r=rec[c];if(r==c)continue;int ddx=abs(c%n-r%n),ddy=abs(c/n-r/n);F L=g.c*((ddx+ddy)==2?1.41421f:1.f);F q=K*dt*powf(A[c],.45f)/L; if(!U&&q>.12f)q=.12f;if(g.h[c]>g.h[r])g.h[c]=(g.h[c]+q*g.h[r])/(1+q);}
    // hillslope diffusion + talus
    vector<F>&o=f;o=g.h;
    #pragma omp parallel for
    for(int y=1;y<n-1;y++)for(int x=1;x<n-1;x++){int c=y*n+x;F l=o[c-1]+o[c+1]+o[c-n]+o[c+n]-4*o[c];F t=0;for(int d=0;d<8;d++){int m=c+dy[d]*n+dx[d];F L=g.c*(d<4?1:1.41421f);F s=o[c]-o[m];F lim=talus*L;if(s>lim)t-=(s-lim)*.1f;if(-s>lim)t+=(-s-lim)*.1f;}g.h[c]=o[c]+Kd*l+t;}
  }
  areaOut=A;
}
static void lightBake(const Grid&g,F sx,F sy,F sz,vector<F>&sh,vector<F>&ao,F maxd){
  int n=g.n;sh.assign(n*n,1);ao.assign(n*n,1);F hl=sqrtf(sx*sx+sz*sz);F ux=sx/hl,uz=sz/hl,tn=sy/hl;
  #pragma omp parallel for schedule(dynamic,16)
  for(int y=0;y<n;y++)for(int x=0;x<n;x++){F h=g.h[y*n+x];F px=x,py=y;auto smp=[&](F u,F v){u=clampf(u,0,n-1.001f);v=clampf(v,0,n-1.001f);int i=u,j=v;F a=u-i,b=v-j;return mix(mix(g.h[j*n+i],g.h[j*n+i+1],a),mix(g.h[(j+1)*n+i],g.h[(j+1)*n+i+1],a),b);};
    F s=1;F t=1.5f;while(t*g.c<maxd){F H=smp(px+ux*t,py+uz*t);F ray=h+.4f*g.c*.2f+tn*t*g.c;F gap=(ray-H)/(t*g.c);s=min(s,.5f+gap/.016f);if(s<=0)break;t*=1.035f;t+=.35f;if(px+ux*t<0||py+uz*t<0||px+ux*t>=n||py+uz*t>=n)break;}
    sh[y*n+x]=ss(0,1,clampf(s,0,1));
    F acc=0;for(int k=0;k<12;k++){F a=(k+.5f*((x+y)&1))*6.2831853f/12;F mx=0;for(F r=1.5f;r*g.c<maxd*.25f&&r<90;r*=1.7f){F H=smp(px+cosf(a)*r,py+sinf(a)*r);mx=max(mx,(H-h)/(r*g.c));}F st=mx/sqrtf(1+mx*mx);acc+=1-st;}ao[y*n+x]=acc/12;}
}
int main(int c,char**v){string o=c>1?v[1]:".";
  vector<F>A;
  Grid k;k.n=1024;k.c=16;k.org=-8192;k.h.resize(k.n*k.n);vector<F>U(k.n*k.n);
  #pragma omp parallel for
  for(int j=0;j<k.n;j++)for(int i=0;i<k.n;i++){F x=k.X(i),z=k.X(j);U[j*k.n+i]=uplift(x,z)/60*.60f;k.h[j*k.n+i]=12*fbm(x/300,z/300,5,301);}
  streamPower(k,130,.0085f,1.f,.018f,.72f,A,&U);
  Grid g;g.n=2048;g.c=8;g.org=-8192;g.h.resize(g.n*g.n);
  #pragma omp parallel for
  for(int j=0;j<g.n;j++)for(int i=0;i<g.n;i++){F x=g.X(i),z=g.X(j);F v=volcano(x,z);F h=k.at(x,z)+14*fbm(x/140,z/140,5,302)-20;F rw=ss(35,190,h);h+=rw*(105*(ridged(x/620+.3*fbm(x/500,z/500,3,71),z/620,4,305)-.46f)+26*fbm(x/170,z/170,3,306));/* spurs and hollows for the rivers to cut */ g.h[j*g.n+i]=smax(h,v+7*fbm(x/90,z/90,4,303),50);}
  streamPower(g,40,.0080f,1.f,.045f,.84f,A);
  // roads follow terrain
  for(int r=0;r<2;r++){const F(*R)[2]=r?RB:RA;int n=10;for(int i=0;i+1<n;i++)for(int s=0;s<12;s++){F t=s/12.f;auto P=[&](int q,int c){return R[max(0,min(n-1,q))][c];};auto cr=[&](int c){F a=P(i-1,c),b=P(i,c),d=P(i+1,c),e=P(i+2,c);return .5f*(2*b+(d-a)*t+(2*a-5*b+4*d-e)*t*t+(3*b-a-3*d+e)*t*t*t);};P3 p{cr(0),cr(1),0};p.y=natural(p.x,p.z,g.at(p.x,p.z));roads[r].push_back(p);}
    if(r==0){roads[0][0].y=.7f;}else roads[1][0].y=roads[0][24].y;
    for(int it=0;it<90;it++){auto o=roads[r];for(size_t i=1;i+1<o.size();i++)roads[r][i].y=(o[i-1].y+2*o[i].y+o[i+1].y)/4;if(r==1)roads[1][0].y=roads[0][24].y;}}
  // cliff/rib roughness
  #pragma omp parallel for
  for(int j=0;j<g.n;j++)for(int i=0;i<g.n;i++){F x=g.X(i),z=g.X(j);g.h[j*g.n+i]+=3.f*fbm(x/60,z/60,3,411);}
  vector<F>raw=g.h;
  #pragma omp parallel for
  for(int j=0;j<g.n;j++)for(int i=0;i<g.n;i++){F x=g.X(i),z=g.X(j);if(fabsf(x)<1100&&fabsf(z)<1100)g.h[j*g.n+i]=nearShape(x,z,raw[j*g.n+i]);}
  Grid m;m.n=1024;m.c=2;m.org=-1024;m.h.resize(m.n*m.n);Grid gr=g;gr.h=raw;
  #pragma omp parallel for
  for(int j=0;j<m.n;j++)for(int i=0;i<m.n;i++){F x=m.X(i),z=m.X(j);F e=ss(1024,900,max(fabsf(x),fabsf(z)));F b=gr.at(x,z)+e*(1.6f*fbm(x/22,z/22,4,401)+3.2f*(ridged(x/90,z/90,4,403)-.5f));F f=g.at(x,z);m.h[j*m.n+i]=mix(f,nearShape(x,z,b),e);}
  F el=29*M_PI/180,az=62*M_PI/180;F sx=sinf(az)*cosf(el),sy=sinf(el),sz=-cosf(az)*cosf(el);
  vector<F>s1,a1,s2,a2;lightBake(g,sx,sy,sz,s1,a1,5000);lightBake(m,sx,sy,sz,s2,a2,900);
  #pragma omp parallel for
  for(int j=0;j<m.n;j++)for(int i=0;i<m.n;i++){Grid&G=g;int I=(m.X(i)-G.org)/G.c,J=(m.X(j)-G.org)/G.c;s2[j*m.n+i]=min(s2[j*m.n+i],s1[J*G.n+I]+.0f);}
  vector<F>rd(m.n*m.n),fl(g.n*g.n);
  for(int j=0;j<m.n;j++)for(int i=0;i<m.n;i++){F y;rd[j*m.n+i]=roadAt(m.X(i),m.X(j),y);}
  for(size_t k=0;k<fl.size();k++)fl[k]=log2f(A[k]/64+1);
  {FILE*f=fopen((o+"/roads.json").c_str(),"w");fprintf(f,"[");for(int r=0;r<2;r++){fprintf(f,"%s[",r?",":"");for(size_t i=0;i<roads[r].size();i+=3)fprintf(f,"%s[%.1f,%.1f,%.2f]",i?",":"",roads[r][i].x,roads[r][i].z,roads[r][i].y);fprintf(f,"]");}fprintf(f,"]");fclose(f);}
  save(o+"/far_h.f32",g.h);save(o+"/far_sh.f32",s1);save(o+"/far_ao.f32",a1);save(o+"/far_flow.f32",fl);
  save(o+"/mid_h.f32",m.h);save(o+"/mid_sh.f32",s2);save(o+"/mid_ao.f32",a2);save(o+"/mid_road.f32",rd);
}
