#!/usr/bin/env python3
"""Packs baked rasters + CC0 source textures into the web assets. usage: pack.py <bakedir> <extdir> <assets>  [what...]"""
import sys,numpy as np,json,shutil
from PIL import Image,ImageDraw,ImageFilter
B,X,A=sys.argv[1:4]; what=set(sys.argv[4:]) or {'terrain','sky','tex','veg'}
rd=lambda n,s:np.fromfile(f'{B}/{n}.f32','f4').reshape(s,s)
def noise(n,cells,seed,oct=5,gain=.55):
    r=np.random.default_rng(seed);o=np.zeros((n,n),'f4');a=1;t=0
    for i in range(oct):
        c=cells*2**i
        if c>n:break
        g=r.normal(size=(c+4,c+4)).astype('f4');im=Image.fromarray(g).resize((int(n*(c+4)/c),)*2,Image.BICUBIC);k=int(n*1.5/c)
        o+=a*np.asarray(im)[k:k+n,k:k+n];t+=a*a;a*=gain
    return o/np.sqrt(t)/.75
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def h16(h,lo,hi,f):
    v=np.clip((h-lo)/(hi-lo)*65535,0,65535).astype('u4');Image.fromarray(np.dstack([v>>8,v&255,np.zeros_like(v)]).astype('u1')).save(f,lossless=True,exact=True)
u8=lambda *c:Image.fromarray((np.clip(np.dstack(c),0,1)*255+.5).astype('u1'))
if 'terrain' in what:
    meta={}
    for nm,n,c in(('far',2048,8.),('mid',1024,2.)):
        h=rd(nm+'_h',n);lo,hi=float(h.min())-1,float(h.max())+1;h16(h,lo,hi,f'{A}/{nm}_h.webp');meta[nm]=dict(n=n,cell=c,org=-n*c/2,lo=lo,hi=hi)
        gy,gx=np.gradient(h,c);sl=np.hypot(gx,gy);ax=(np.arange(n)*c-n*c/2);x,z=np.meshgrid(ax,ax);d=np.hypot(x,z)
        # forest density from world-anchored noise (same formula in both rasters)
        F=noise(2048,14,5,5,.6) if nm=='far' else None
        if nm=='far':farF=F
        else:
            k=1024-128;F=np.asarray(Image.fromarray(farF[k:k+256,k:k+256]).resize((1024,1024),Image.BICUBIC)).copy()
        F2=noise(n,64 if nm=='far' else 40,8,4)
        moist=-.10+.95*F+.22*F2+.35*ss(-.1,.6,z/900)+.25*np.exp(-((h-120)/160)**2)
        vol=np.hypot(x+500,z+6300);tree=ss(1500,900,h-150*F)*ss(1500,2600,vol+300*F2)
        # hollows collect water and soil, spurs dry out: woods fill the gullies and thin out toward the crests
        def blur(r):
            v=h.astype('f8')
            for ax_ in(0,1):
                q=np.cumsum(np.pad(v,[(r+1,r) if k==ax_ else (0,0) for k in(0,1)],mode='edge'),axis=ax_);v=(np.take(q,range(2*r+1,n+2*r+1),ax_)-np.take(q,range(0,n),ax_))/(2*r+1)
            return v.astype('f4')
        cv=np.clip((blur(int(40/c))-h)/5,-1,1)*.5+np.clip((blur(int(170/c))-h)/26,-1.2,1)*.6;steepk=ss(.18,.45,sl)
        moist=moist+cv*(.45+1.0*steepk)+.10*steepk-.20*ss(180,440,h)*steepk
        dens=ss(-.05,.50,moist+.18*F2)*ss(1.12,.80,sl)*tree
        if nm=='mid':
            road=rd('mid_road',n);rx,rz=np.abs(x)/92,np.abs(z+2)/72;pd=(rx**3+rz**3)**(1/3)
            shore=h+14.
            # keep the view to the lake open, frame it with groves
            view=np.exp(-((x+10)/(95+.35*np.maximum(-z,0)))**2)*(z<20)
            g=dens*(1-.93*view)
            g=np.maximum(g,ss(52,84,z+.15*x+22*F2)*ss(420,260,d)*ss(-1.1,.2,F2+.9*F)*.95)
            dens=g*ss(.98,1.22,pd)*ss(5,11,road)*ss(.8,2.6,shore)
            q=np.hypot((x-66)/52,(z-34)/42);dens*=ss(1.0,1.3,q)
            roadm=ss(4.6,2.6,road+.6*F2)
            u8(roadm,dens,rd('mid_ao',n)).save(f'{A}/mid_a.webp',lossless=True);u8(rd('mid_sh',n),ss(1,16,rd('far_flow',2048)[896:1152,896:1152].repeat(4,0).repeat(4,1)),0*h).save(f'{A}/mid_b.webp',quality=90)
        else:
            fl=rd('far_flow',n);u8(rd('far_sh',n),dens,rd('far_ao',n)).save(f'{A}/far_a.webp',quality=92);u8(ss(3,15,fl),0*h,0*h).save(f'{A}/far_b.webp',quality=88)
    meta['roads']=json.load(open(f'{B}/roads.json'));json.dump(meta,open(f'{A}/terrain.json','w'))
if 'sky' in what:
    a=np.fromfile(f'{B}/sky.f32','f4');H=int(np.sqrt(a.size/16));a=a.reshape(H,4*H,4)[::-1]
    Image.fromarray((np.sqrt(np.clip(a[...,:3]/8,0,1))*255+.5).astype('u1')).save(f'{A}/clouds.webp',quality=93)
    Image.fromarray((np.clip(a[...,3],0,1)*255+.5).astype('u1')).convert('RGB').save(f'{A}/clouds_t.webp',quality=90)
if 'tex' in what:
    S=1024;L=lambda p:Image.open(f'{X}/{p}')
    f=lambda im:np.asarray(im.resize((S,S),Image.LANCZOS)).astype('f4')/255
    def out(n,alb,nrm,ht):
        Image.fromarray((np.clip(alb,0,1)*255).astype('u1')).save(f'{A}/tex/{n}_c.webp',quality=88)
        Image.fromarray((np.clip(np.dstack([nrm[...,0],nrm[...,1],ht]),0,1)*255).astype('u1')).save(f'{A}/tex/{n}_n.webp',quality=90)
    def stretch(h):lo,hi=np.percentile(h,[1,99]);return np.clip((h-lo)/(hi-lo),0,1)
    def flat(a,k):  # remove low-frequency tint so tiling does not show
        im=Image.fromarray((np.tile(a,(3,3,1))*255).astype('u1')).filter(ImageFilter.GaussianBlur(110));lo=np.asarray(im)[S:2*S,S:2*S]/255.;return np.clip(a-k*(lo-a.mean((0,1))),0,1)
    g=f(L('t3d/ground037_alb_ht.png'));n=f(L('t3d/ground037_nrm_rgh.png'));out('grass',flat(g[...,:3],.8),n,stretch(g[...,3]))
    r=f(L('t3d/rock023_alb_ht.png'));n=f(L('t3d/rock023_nrm_rgh.png'));out('cliff',flat(r[...,:3],.7),n,stretch(r[...,3]))
    for nm in('grass','leaves','sand'):
        c=f(L(f'hterr/{nm}_albedo.png').convert('RGB'));n=f(L(f'hterr/{nm}_normal.png').convert('RGB'));h=f(L(f'hterr/{nm}_depth.png').convert('L'))
        out({'grass':'meadow','leaves':'litter','sand':'dirt'}[nm],flat(c,.85),n,stretch(h))
    c=f(L('hterr/Rocks07_col.png').convert('RGB'));n=f(L('hterr/Rocks07_nrm.jpg').convert('RGB'));h=f(L('hterr/Rocks07_disp.jpg').convert('L'));out('rubble',flat(c,.8),n,stretch(h))
    # fine sand: synthesised grain + soft slump ripples
    rg=np.random.default_rng(3)
    def per(cells,o,sd):
        r=np.random.default_rng(sd);fx=np.fft.fftfreq(S)*S;k=np.hypot(*np.meshgrid(fx,fx));w=np.exp(-((np.log2(k+1e-3)-np.log2(cells))/o)**2);v=np.fft.ifft2(np.fft.fft2(r.normal(size=(S,S)))*w).real;return v/v.std()
    hh=.5*per(6,.9,1)+.35*per(26,1.,2)+.30*per(150,.8,3)+.42*per(420,.6,4)
    peb=per(120,.35,9);peb=ss(2.1,2.9,peb);hh=hh+peb*1.6;gy=np.roll(hh,-1,0)-np.roll(hh,1,0);gx=np.roll(hh,-1,1)-np.roll(hh,1,1)
    nn=np.dstack([-gx*.33,gy*.33,np.ones_like(hh)]);nn/=np.linalg.norm(nn,axis=2,keepdims=True)
    t=np.clip(.5+.13*per(420,.8,11)+.06*per(30,1,12)+.05*per(4,1,13),0,1)[...,None];col=np.array([.50,.40,.27])*(1-t)+np.array([.80,.69,.51])*t
    dk=ss(1.5,2.6,per(460,.5,21))[...,None];col=col*(1+.10*per(480,.6,33)[...,None])*(1-.45*dk);col=col*(1-peb[...,None])+peb[...,None]*np.array([.52,.49,.45])
    out('sand',col,nn*.5+.5,stretch(hh))
if 'veg' in what:
    # pine spray card: twig with needle fascicles, 4x supersampled
    def spray(seed,W=1024,H=512,ssn=3,lush=1.):
        r=np.random.default_rng(seed);w,h=W*ssn,H*ssn
        col=np.zeros((h,w,3),'f4');im=Image.new('RGBA',(w,h),(58,72,30,0));d=ImageDraw.Draw(im)
        twigs=[]
        def twig(x,y,a,l,wd,dep):
            n=max(4,int(l/14/ssn*1.0));pts=[(x,y)]
            for i in range(n):
                a+=r.normal(0,.05)+(.012 if dep else 0)*np.sign(-np.sin(a));x+=np.cos(a)*l/n;y+=np.sin(a)*l/n;pts.append((x,y))
                if dep<2 and i>0 and r.random()<(.62 if dep==0 else .33):
                    sg=1 if i%2 else -1;twig(x,y,a+sg*r.uniform(.45,.85),l*r.uniform(.24,.36)*(1-.45*i/n if dep==0 else .8),wd*.6,dep+1)
            twigs.append((pts,wd,dep))
        twig(w*.015,h*.5,0,w*.74,5*ssn,0)
        order=[]
        for pts,wd,dep in twigs:
            m=len(pts)
            for i in range(m-1):
                f=i/(m-1);p,q=pts[i],pts[i+1];an=np.arctan2(q[1]-p[1],q[0]-p[0])
                if dep==0 and f<.18:continue
                dn=int(6*lush) if f<.75 else int(13*lush)
                for k in range(dn):
                    t=r.random();sx=p[0]+(q[0]-p[0])*t;sy=p[1]+(q[1]-p[1])*t;s=r.choice([-1,1]);b=an+s*abs(r.normal(.55,.28))*(1.15-.45*f);L=r.uniform(36,66)*ssn*(.8 if dep else 1.)
                    order.append((r.random(),sx,sy,b,L,f))
        order.sort()
        for z,sx,sy,b,L,f in order[:len(order)//2]:pass
        def needle(z,sx,sy,b,L,f):
            sh=.50+.62*z;c=np.array([62,80,40])*sh+np.array([40,38,6])*max(0,f-.55)*z+r.normal(0,5,3);c=np.clip(c,8,190).astype(int)
            bx,by=sx+np.cos(b)*L*.55,sy+np.sin(b)*L*.55+L*.03;ex,ey=sx+np.cos(b+.05)*L,sy+np.sin(b+.05)*L+L*.10
            d.line([(sx,sy),(bx,by),(ex,ey)],fill=(*c,255),width=max(1,int(1.25*ssn)))
        k=int(len(order)*.55)
        for o in order[:k]:needle(*o)
        for pts,wd,dep in twigs:
            for i in range(len(pts)-1):d.line([pts[i],pts[i+1]],fill=(86,66,46,255),width=max(2,int(wd*(1-.6*i/len(pts)))))
        for o in order[k:]:needle(*o)
        a=np.asarray(im).astype('f4');al=a[...,3:]/255;rgb=a[...,:3]*al
        rs=lambda v:v.reshape(H,ssn,W,ssn,-1).mean((1,3))
        al2=rs(al);c=rs(rgb)/np.maximum(al2,1e-3)
        # bleed colour outward to avoid dark fringes
        fill=np.array(c);m=(al2[...,0]>.02)
        bl=Image.fromarray(np.clip(np.dstack([c*al2,al2*255]),0,255).astype('u1'),'RGBA')
        acc=np.zeros((H,W,4),'f4')
        for rad in(2,6,18,50):
            b=np.dstack([np.asarray(Image.fromarray((np.clip((c*al2)[...,i],0,255)).astype('u1')).filter(ImageFilter.GaussianBlur(rad))).astype('f4') for i in range(3)]+[np.asarray(Image.fromarray((al2[...,0]*255).astype('u1')).filter(ImageFilter.GaussianBlur(rad))).astype('f4')/255])
            acc=acc*1.0+b*(acc[...,3:]<.02)
        fb=acc[...,:3]/np.maximum(acc[...,3:],1e-3);c=np.where(m[...,None],c,fb)
        return np.clip(c,0,255).astype('u1'),al2[...,0]
    rows=[spray(11),spray(23),spray(37,lush=.75),spray(58,lush=1.2)]
    C=np.vstack([np.hstack([rows[0][0],rows[1][0]]),np.hstack([rows[2][0],rows[3][0]])]);AL=np.vstack([np.hstack([rows[0][1],rows[1][1]]),np.hstack([rows[2][1],rows[3][1]])])
    Image.fromarray(np.dstack([C,(AL*255).astype('u1')]),'RGBA').save(f'{A}/tex/spray.png');Image.fromarray(C).save(f'{A}/tex/spray_c.webp',quality=88);Image.fromarray((AL*255).astype('u1')).save(f'{A}/tex/spray_a.webp',lossless=True)
    import os;os.remove(f'{A}/tex/spray.png')
    # pine bark
    n=512;fx=np.fft.fftfreq(n)*n;kx,ky=np.meshgrid(fx,fx);r=np.random.default_rng(4)
    def an(cx,cy,o,sd):
        k=np.hypot(kx/cx,ky/cy);w=np.exp(-(np.log2(k+1e-3)/o)**2);v=np.fft.ifft2(np.fft.fft2(np.random.default_rng(sd).normal(size=(n,n)))*w).real;return v/v.std()
    
    pr=np.random.default_rng(6);gx_,gy_=9,5;yy,xx=np.mgrid[0:n,0:n]/n;xx=xx+.012*an(20,8,1,21);yy=yy+.03*an(12,6,1,22);d1=np.full((n,n),9.);d2=d1.copy()
    for a in range(gx_):
        for b in range(gy_):
            px=(a+pr.random()*.8+.5*(b%2))/gx_;py=(b+pr.random()*.8)/gy_;dx=np.abs(xx-px)%1;dx=np.minimum(dx,1-dx)*gx_;dy=np.abs(yy-py)%1;dy=np.minimum(dy,1-dy)*gy_*.8;dd=np.hypot(dx,dy);d2=np.where(dd<d1,d1,np.minimum(d2,dd));d1=np.minimum(d1,dd)
    pl=ss(.03,.34,d2-d1);fine=.5*an(60,14,1,3)+.5*an(120,60,1,5)
    h=pl+.10*fine;c=np.array([.17,.125,.095])*(1-pl[...,None])+np.array([.46,.36,.285])*pl[...,None];c*=(1+.13*fine+.10*an(4,3,1,8))[...,None]
    gy=np.roll(h,-1,0)-np.roll(h,1,0);gx=np.roll(h,-1,1)-np.roll(h,1,1);nn=np.dstack([-gx*2.2,gy*2.2,np.ones_like(h)]);nn/=np.linalg.norm(nn,axis=2,keepdims=True)
    Image.fromarray((np.clip(c,0,1)*255).astype('u1')).save(f'{A}/tex/bark_c.webp',quality=85);Image.fromarray(((nn*.5+.5)*255).astype('u1')).save(f'{A}/tex/bark_n.webp',quality=88)
if 'tex' in what or 'water' in what:
    # wind-sea patch: random-phase Phillips-like spectrum, tileable
    n=512;fx=np.fft.fftfreq(n)*n;kx,ky=np.meshgrid(fx,fx);k=np.hypot(kx,ky)+1e-6;r=np.random.default_rng(12);c=(kx*.8+ky*.6)/k
    sp=np.where(k>2.5,k**-1.72,0)*(.25+.75*np.abs(c)**1.6)*np.exp(-(k/150)**2);ph=np.exp(2j*np.pi*r.random((n,n)));hh=np.fft.ifft2(sp*ph).real;hh/=hh.std();hh=hh+.16*hh**2
    gx=(np.roll(hh,-1,1)-np.roll(hh,1,1));gy=(np.roll(hh,-1,0)-np.roll(hh,1,0));s=np.hypot(gx,gy).std();nn=np.dstack([-gx/s*.30,-gy/s*.30,np.ones_like(hh)]);nn/=np.linalg.norm(nn,axis=2,keepdims=True)
    Image.fromarray(((nn*.5+.5)*255).astype('u1')).save(f'{A}/tex/water_n.webp',quality=94)
