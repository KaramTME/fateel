"""Seahorse, jelly, nautilus, nudibranch"""
import math,numpy as np
from sprite import Model
from pose import Pose,S
pi=math.pi
def fast(P,*a): return 2 if P.mood in (a or ('happy','win','typing','scared')) else 1
def curve(pts,n):
    """Catmull-Rom through pts (any number of channels), n segments"""
    p=np.array(pts,float); p=np.vstack([2*p[0]-p[1],p,2*p[-1]-p[-2]]); out=[]
    for i in range(n+1):
        u=i/n*(len(p)-3); j=min(int(u),len(p)-4); f=u-j; a,b,c,d=p[j:j+4]; out.append(.5*(2*b+(c-a)*f+(2*a-5*b+4*c-d)*f*f+(3*b-a-3*c+d)*f**3))
    return out
def worm(m,mat,q,k=.8):
    """tube with its radius in the 4th channel"""
    for a,b in zip(q,q[1:]): m.cone(mat,a[:3],b[:3],max(a[3],.4),max(b[3],.4),k)
def fan(m,mat,base,a0,a1,n,L,t,z=0.,spd=1,r=(.9,1.7),amp=.12,ph=0.):
    """webbed fin: ridged rays with a scalloped edge, each ray late on the one before"""
    m.group()
    for i in range(n):
        f=i/max(n-1,1); a=a0+(a1-a0)*f+amp*S(t,ph-i*.09,spd); l=L*(.72+.28*math.sin(pi*(.15+.7*f)))
        m.cone(mat,base,(base[0]+l*math.cos(a),base[1]+l*math.sin(a),base[2]+z*l),r[0],r[1],k=.5)
def seahorse(P):
    m=Model(); t=P.t; up=max(0,P.arms); D=P.dead; f=fast(P)
    def rings(l,n,p,A):
        be=n@np.array([-.45,-.10,.89])>.77; return np.where(be,m.names['be'],-1),np.where(l[:,0]>.66,np.where(be,-.24,-.17),np.where(l[:,0]<.3,.06,0.))
    def face(l,n,p,A): return None,np.where((np.sin(l[:,0]*9+1)*np.sin(l[:,1]*8)>.6)&(l[:,1]>.1),-.12,0.)
    m.mat('bo','#2a1038 #6a2440 #b04a2c #e2862a #f8b838 #ffe070 #fff4b4',spec=.2,lift=.16,pat=rings); m.mat('be','#6a2c48 #b4603e #e8a04c #fcd47c #fff0b8',lift=.27); m.mat('hd','#2a1038 #6a2440 #b04a2c #e2862a #f8b838 #ffe070 #fff4b4',spec=.35,pat=face); m.mat('sn','#3a1540 #84303c #c8622c #f09c34 #ffcc50 #ffec98',pat=lambda l,n,p,A:(None,np.where(np.abs(l[:,0]-.45)<.13,-.16,0.)))
    ray=lambda l,n,p,A:(None,(l[:,0]-.55)*.42)
    m.mat('fi','#10164a #13476e #158a94 #30c8b4 #84f2cc #dcffe4',pat=ray); m.mat('ro','#1c2150 #38467c #5e74a4 #90a8c6 #c4d8de',lift=.10,pat=lambda l,n,p,A:(None,np.where(np.sin(l[:,0]*7+2)*np.sin(l[:,2]*6)*np.sin(l[:,1]*6+1)>.35,-.16,0.))); m.mat('co','#5a1650 #b42a68 #f4587c #ffa0a0'); m.mat('ho','#2a0c33 #5a1a40')
    b=P.bob; x=P.shake; hy=(41+b)*(1+.4*P.sq); ln=P.lean*1.1+(.26 if D else 0); hx=-1-26*P.lean*.8+x
    if D: hy=29+b; hx=-6
    # the tail holds the rock while the body stretches away from it
    m.group(); m.ball('ro',(-11,4.4,2),(9,6.6,6.6),k=2); m.ball('ro',(-1.5,2.4,4),(6,3.6,5),k=2); m.group(); m.ball('co',(-16,10,4),(2.,2.8,1.8)); m.ball('co',(-13.2,11.6,2.6),(1.7,2.5,1.5))
    sw=S(t,-.12)*1.1*(not D); k=hy/41
    sp=curve([(hx+4,hy-5,-1,6.4),(hx*.8+6,31*k,-1,7.4),(x*.7+4+sw*.4,24.5*k,1,10),(x*.5+4.5,17.5*k,1,8.6),(x*.3+8.5+sw,11.5*k**.6,-1,6.2),(10.5,5.8,2,4.6),(6,2.8,8,3.8),(-1.5,3.6,11,3.2),(-8,6.6,9.5,2.7),(-11.5,4.4,9.6,2.2),(-9,2.6,11.4,1.7)],24)
    for i,q in enumerate(sp): q[3]*=1.05 if i%2 else .97
    # back fin first, behind the body
    c=sp[5]; fan(m,'fi',(c[0]+5,c[1]-1,c[2]-4),.85,-.75,7,15.5,t,-.25,2 if not D else 1,r=(1.1,1.9),amp=.13 if not D else .03)
    m.group(); worm(m,'bo',sp,.5)
    for sx in(-1,1): # side fins are the arms
        a=(-.35+1.25*up+(.30*S(t,.1*sx,f) if not D else -.6)); a=min(a,.12+.3*S(t,.1,f)) if sx<0 and up>.8 else a; c=sp[4]; bx=c[0]+(8 if sx>0 else -9.5)
        ang=[a-.55,a+.6]; ang=[pi-q for q in ang] if sx<0 else ang; fan(m,'fi',(bx,c[1]+(3 if sx>0 else -1.5),c[2]+(6.5 if sx>0 else 7.5)),ang[0],ang[1],5,13+2*up,t,.12,f,amp=.10 if not D else 0,ph=.2)
    with m.at((hx,hy,7),(0,0,ln)):
        fan(m,'fi',(2.5,7.5,-3),2.15,.35,6,12.5+1.5*up-(3 if P.mood=='scared' or D else 0),t,-.15,f,r=(1.2,1.8),amp=.10,ph=.15)
        for i in range(3): m.group(); a=.15-i*.42; m.cone('fi',(8.5-i*.7,3-i*5,-4),(14.5-i*1.2+S(t,-.2-i*.1,f)*.6,5.4-i*6.2,-6),1.8,.8)
        m.group(); m.ball('hd',(0,1.5,0),(11.6,9.8,9.6),k=3); m.ball('hd',(-1.5,-4,3),(8.6,6.2,7),k=3); m.cone('hd',(2.5,8,-1),(3,11.5,-2),4.6,2.6,k=2)
        s=(-13.4,-5.4+S(t,.3)*.5+(2.5*up if up>.8 else 0),16); m.group(); m.cone('sn',(-3,-2.6,8),(s[0]*.82,s[1]*.9,15),4.3,2.5,k=1); m.ball('sn',s,(3.6,4.3,3.4),k=1.); 
        m.group(); m.ball('ho',(s[0]-1.2,s[1]+.6,s[2]+2.7),(1.9,2.6 if P.mouth in('open','open_b','wail','chew') else 1.7,1.6))
        P.eyes(m,[(-7.4,3.4,7.6),(6.2,3.4,8.4)],5.6,'#b04a2c #e2862a #f8b838'); m.mouth((3.4,-5.4,11),P.mouth)
    return m
def jelly(P):
    m=Model(); t=P.t; up=max(0,P.arms); D=P.dead; f=fast(P,'happy','win','typing'); pu=S(t,.1,f)*(0 if D else 1)
    def skin(l,n,p,A):
        q=l*A[p,7:10]+A[p,4:7]-A[p.min(),4:7]; u=q[:,0]; v=q[:,1]*.955-q[:,2]*.2955; az=np.arctan2(q[:,0],q[:,2]+4)
        org=np.zeros(len(u),bool); halo=np.zeros(len(u))
        for cx,cy in((0,13.2),(-5.2,9.8),(5.2,9.8),(0,6.6)):
            d=np.hypot((u-cx)/1.45,v-cy); org|=np.hypot((u-cx)/1.4,v-cy)<2.05; halo=np.maximum(halo,np.exp(-(d/4.2)**2))
        can=np.abs(np.sin(az*5.5)); e1=-5.5+1.6*np.cos(az*11); e2=1.2+2.2*np.cos(az*5.5)
        new=np.where(org,m.names['gl'],np.where(q[:,1]<e1,m.names['cy'],np.where(q[:,1]<e2,m.names['vi'],-1)))
        return new,halo*.12+np.where((can<.14)&~org&(halo<.2),.13,0.)
    M='#1c1050 #451c84 #7e2aa8 #c03cbc #f060c4 #ff94d6 #ffcdea'; m.mat('bl',M,spec=.35,soft=.22,pat=skin); m.mat('vi','#1a1258 #38289a #6440c8 #9466ea #c094ff #e6c8ff',spec=.3,soft=.22); m.mat('cy','#141858 #1c449a #2482cc #40c0ea #8cecf6 #d8fff8',soft=.25,emi=.22); m.mat('gl','#ff9a4c #ffd070 #fff2b4',emi=1.,lift=.2)
    m.mat('or','#3a1670 #8a2ca4 #dc4cb4 #ff86c4 #ffc2dc',lift=.05); m.mat('fr','#6a2a9c #c44cc0 #ff8cc8 #ffd0e4 #fff0f4',lift=.1); m.mat('th','#1c3a90 #2a86cc #4cd0ec #b0fcf4',lift=.14,emi=.35); m.mat('tp','#ff9a4c #ffe08c',emi=1.,lift=.3)
    y=(39+P.bob+pu*.8) if not D else 19+P.bob; x=P.shake; rx=20.5*(1+.05*pu)*(1.1 if D else 1); ry=18*(1-.06*pu)*(1+P.sq); ln=P.lean*1.2
    # thin tentacles trail furthest behind the pulse
    for i in range(9):
        a=2*pi*(i+.5)/9; c,s=math.cos(a),math.sin(a); pts=[]; L=8; ln_=(28+5*((i*5)%3)/2)
        for j in range(L+1):
            u=j/L; w=S(t,.13*i-u*.75-.1,f)*3.2*u*(.15 if D else 1); g=y-9-u*ln_; gx=x*(1-u)+c*(15-3.5*u+2.5*u*pu*-1)+w; gz=s*12*(1-.3*u)
            if D: g=max(1.4,y-9-u*24); gx=x+c*(15+u*13)+2*S(t,i*.3-u,1)*u; gz=s*(12+8*u)
            pts.append((gx,max(g,2.+.6*(i%3)),gz))
        m.group(); m.tube('th',pts,1.25,.8,.4); m.ball('tp',pts[-1],1.35)
    # frilled oral arms, the outer pair are the arms
    for i,(sx,zz) in enumerate(((-1,7),(1,7),(-.35,9),(.4,8.4))):
        out=abs(sx)==1; pts=[]; L=9; h=up if out else 0
        for j in range(L+1):
            u=j/L; w=S(t,.21*i-u*.6,f)*2.6*u*(.15 if D else 1); gx=x*(1-u*.7)+sx*(8.5+3*u)+w; g=y-8-u*(20 if out else 24); gz=zz
            if h>.3: sg=1 if sx>0 else -1; k=min(1,h); gx=(1-k)*gx+k*(x+sg*(13+15*math.sin(u*1.75))+w*.4); g=(1-k)*g+k*(y-9+30*u**1.35-5*math.sin(u*pi)+1.8*S(t,u*.6,2)*u); gz=zz+4*u
            if D: g=max(2.,y-10-u*16); gx=x+sx*(9+u*(12 if out else 6)); gz=zz+7*u
            pts.append((gx,g,gz))
        m.group(); m.tube('or',pts,3.3,1.2,1)
        for j in range(1,L+1): 
            q=pts[j]; d=(j%2)*2-1; r=2.5-.13*j; dx,dy=(d,0) if h<.6 else (d*.6,-d*.6); m.ball('fr',(q[0]+dx*(2.2-.1*j),q[1]+dy*2,q[2]+1.4),(r,r*.72,r*.8),k=.5)
    with m.at((x,y,0),(0,0,ln)):
        m.group(); m.ball('bl',(0,0,0),(rx,ry,18),k=5); m.ball('bl',(0,-5.5,0),(rx+1.6,7.4,19.4),k=5)
        for i in range(14): a=2*pi*(i+.5)/14; m.group(); m.ball('cy',(math.cos(a)*(rx-.4),-10.4+.7*S(t,i/7-.2,f),math.sin(a)*18),(4.3,3.6+.5*pu,3.4))
        P.eyes(m,[(-8.2,-1.2,15.4),(8.2,-1.2,15.4)],5.5,'#38289a #6440c8 #9466ea'); m.mouth((0,-4.6,19.5),P.mouth)
    return m
def nautilus(P):
    m=Model(); t=P.t; up=max(0,P.arms); D=P.dead; f=fast(P); b=P.bob; x=P.shake; info={}
    def flame(l,n,p,A):
        o=np.array([info.get(int(i),(0,0,0,0)) for i in range(p.max()+1)]); q=o[p]; ed=(n*q[:,:3]).sum(1); s=q[:,3]+l[:,0]; ph=np.abs(((s*.46+.09*np.sin(ed*6+s*2.1))%1)-.5)*2
        lim=np.clip((ed+.50)*.62,0,.62)*np.clip((s-4.5)/3,0,1); return np.where((s<1)|(s>20.8),m.names['um'],np.where((ph<lim)|(s>19.8),m.names['fl'],-1)),np.where(ph<lim,0,np.where(ed<-.62,-.22,0.))
    m.mat('sh','#2e1c50 #6a4674 #b0808a #e0b898 #f6dcac #ffeec0 #fff6da',spec=.12,lift=.14,pat=flame); m.mat('fl','#3a1034 #7a2034 #b83a28 #dc5c28 #f0843a #ffb468',spec=.2,lift=.10); m.mat('um','#1a1030 #33183e #5a2848 #7c3c4c')
    m.mat('ho','#2a0e34 #5a1e3c #923a34 #c2623a #e2904e #f8c480',spec=.1,pat=lambda l,n,p,A:(None,np.where(np.sin(l[:,0]*11)*np.sin(l[:,2]*10+l[:,1]*5)>.45,.16,0.)-np.where(np.abs(l[:,0])<.05,.14,0))); m.mat('sk','#3a1640 #7c3450 #c06a60 #ec9e7c #ffcda0 #ffecc8',spec=.15,lift=.12)
    m.mat('te','#4a1c48 #a04860 #e08470 #fcb88c #ffe2b8',lift=.16,pat=lambda l,n,p,A:(None,np.where(l[:,0]>.68,-.15,.04)))
    y=33+b if not D else 27+b; R0=36.; ex=2.6; lean=P.lean*.9+(.22 if D else 0)+.03*S(t,-.15)
    with m.at((x*.8+8.5,y,-7),(0,.46,lean),1+P.sq*.35):
        m.group(); n=22; th=[(1-i/n)*2*pi*1.62 for i in range(n+1)]; pts=[]
        for a in th: R=R0*ex**(-a/(2*pi)); g=math.radians(192)+a; pts.append((math.cos(g)*.61*R,math.sin(g)*.61*R,0,.405*R,g))
        rot=m.M[:3,:3]; cp,sp=math.cos(.30),math.sin(.30)
        for i in range(n):
            g=(pts[i][4]+pts[i+1][4])/2; o=rot@np.array([math.cos(g),math.sin(g),0]); info[len(m.p)]=(o[0],o[1]*cp-o[2]*sp,o[1]*sp+o[2]*cp,i); m.cone('sh',pts[i][:3],pts[i+1][:3],pts[i][3],pts[i+1][3],.6)
        m.group(); m.ball('um',(0,0,3.),(1.7,1.7,1.6))
    hx,hy=x-10.5,y-10+S(t,-.08)*.5-(3 if D else 0)
    with m.at((hx,hy,13),(0,0,P.lean*1.2)):
        m.group(); m.ball('sk',(0,0,0),(13.4,10.6*(1+P.sq),9),k=2)
        hd=-1.5 if P.mood=='scared' or D else 0; m.group(); m.ball('ho',(0,9+hd+.5*S(t,.2),.5),(14.4,7.4,10.4),k=2); m.ball('ho',(0,13+hd,-3),(10.5,6.6,8),k=3)
        P.eyes(m,[(-7.8,1.2,8),(7.8,1.2,8)],5.5,'#5a1e3c #923a34 #c2623a'); m.mouth((0,-4.4,10),P.mouth)
    # a beard of short tentacles, tips curl late
    N=11
    for i in range(N):
        u0=(i/(N-1)-.5)*2; row=i%2; big=abs(u0)>.75; pts=[]; L=7; ln=(13+3*((i*3)%4)/3)*(1 if not row else .85)
        for j in range(L+1):
            u=j/L; w=S(t,i*.17-u*.55,f)*2.0*u*(.2 if D else 1); gx=hx*(1)+u0*(9.5+7*u)+w; g=hy-7-u*ln; gz=15-3*row+5*u
            if u>.6: k=(u-.6)/.4; g+=k*k*6; gx+=(1 if u0>=0 else -1)*k*3.2
            if big and up>.3: k=min(1,up); sg=1 if u0>0 else -1; ax=hx+sg*(10+12*math.sin(u*1.9)); ay=hy-5+25*u**1.3+1.8*S(t,u*.7+.2*sg,2)*u; gx=(1-k)*gx+k*ax; g=(1-k)*g+k*ay
            if D: gx=hx+u0*(9+13*u); g=max(1.5,hy-7-u*15)
            pts.append((gx,max(g,1.6),gz))
        m.group(); m.tube('te',pts,2.5,1.15,.7)
    return m
def slug(P):
    m=Model(); t=P.t; up=max(0,P.arms); D=P.dead; f=fast(P); b=P.bob; x=P.shake; q=1+P.sq
    def back(l,n,p,A):
        w=n[:,1]; e=.02+.13*np.sin(l[:,0]*2*pi); return np.where((np.abs(w-e+.18)<.085)&(p>p.min()+2),m.names['ln'],-1),np.where((np.sin(l[:,0]*6.3)*np.sin(l[:,1]*7)>.6)&(w>.1),-.13,0.)
    B='#1c1450 #41308c #7060c4 #a498e8 #cfc6f8 #e9e2ff #f8f4ff'; m.mat('bo',B,spec=.15,lift=.13,pat=back); m.mat('hd',B,spec=.15,lift=.05); m.mat('ln','#2a2a9c #3c6ce0 #48c8f8 #b0fcff',emi=.6)
    m.mat('sk','#2a1a6c #5a40b4 #9478e4 #ccb4fc #f4e8ff'); m.mat('se','#b0321c #ff7a2c #ffb84c',emi=.35,lift=.12); m.mat('ce','#241664 #4c2cae #6c5ce8 #6cb0f8 #a8ecff',lift=.03,pat=lambda l,n,p,A:(None,(l[:,0]-.5)*.35)); m.mat('ti','#d8401c #ff7a24 #ffae3c #ffe27c',emi=1.,lift=.18)
    m.mat('rh','#4a1c80 #a03cc0 #e868d8 #ff9ce0 #ffd8f0',lift=.13); m.mat('bs','#ff8ab4 #ffa8c4',lift=.2)
    hop=max(0,b-1.6); y0=hop*.9
    sp=curve([(x-7-10*P.lean,14.5+b*.7+2.5*up*(up>.8),13,11.6),(x*.8-1.5,17+b*.6,3,13),(x*.5+6.5,17.5+b*.5+S(t,-.15),-7,12),(x*.3+15,14+b*.4+S(t,-.3)*1.2,-15,9),(23,10+b*.3+S(t,-.45)*1.6,-20,5.4),(30,8.5+y0+S(t,-.6)*2.4,-22,1.8)],12)
    if D: sp=[np.array([a[0],a[1]*.72,a[2],a[3]]) for a in sp]
    m.group()
    for a,c in zip(sp,sp[1:]): m.cone('bo',a[:3],c[:3],a[3]*q,c[3]*q,1.5)
    h0=sp[0]
    # ruffled skirt, a wave runs down it
    for sd in(-1,1):
        n=17
        for i in range(n):
            u=i/(n-1); a=np.array(sp[min(int(u*12),11)]); c=np.array(sp[min(int(u*12)+1,12)]); r=a+(c-a)*(u*12-min(int(u*12),11)); d=c[:3]-a[:3]; nx,nz=-d[2],d[0]; h=math.hypot(nx,nz)+1e-6; nx,nz=sd*nx/h,sd*nz/h
            w=S(t,i*.27-(0 if sd>0 else .3),f)*(0 if D else 1); wv=math.sin(i*2.1)
            o=r[3]*1.02+2.6; px,pz=r[0]+nx*o,r[2]+nz*o; py=2.8+y0*.95+1.2*wv+.8*w+u*2; m.group(); m.ball('sk',(px-nx*2,py+.8,pz-nz*2),(3.6,2.3,3.4),k=1); m.ball('se',(px+nx*.9,py-.3,pz+nz*.9),(2.6,1.35,2.6))
    for i in range(9): a=pi*(i+.5)/9; m.group(); wv=1.*math.sin(i*2.1)+.7*S(t,i*.2,f)*(not D); m.ball('se',(h0[0]+15*math.cos(a),2.9+y0*.95+wv,h0[2]+11*math.sin(a)),(2.8,1.4,2.4)); m.ball('sk',(h0[0]+12.5*math.cos(a),3.6+y0*.95+wv,h0[2]+9*math.sin(a)),(3.6,2.2,3),k=.6)
    # rows of cerata: they swing late, stand up when it is thrilled and fold when it is afraid
    for i in range(5):
        u=.26+i*.147; k=u*12; a=np.array(sp[int(k)]); c=np.array(sp[int(k)+1]); r=a+(c-a)*(k-int(k))
        for j in range(4):
            an=(j-1.5)*.60+(.15 if i%2 else -.15); wv=S(t,-.11*i-.05*j,f)*.16*(0 if D else 1); fl=an*(1.05+(.45 if D else 0)-.22*up*(up>.8))+wv+P.lean; L=(14-abs(j-1.5)*1.5-max(0,i-2)*1.8)*(1+.16*up*(up>.8)-(.22 if P.mood=='scared' else 0)-(.3 if D else 0))
            bs=(r[0]+math.sin(an)*r[3]*.86,r[1]+math.cos(an)*r[3]*.86*q,r[2]); dx,dy=math.sin(fl),math.cos(fl); md=(bs[0]+dx*L*.6,bs[1]+dy*L*.6,bs[2]-1); e=(bs[0]+dx*L+1.6*wv*4,bs[1]+dy*L,bs[2]-1.4)
            m.group(); m.cone('ce',bs,md,1.7,2.7,k=.6); m.cone('ti',md,e,2.6,.7,k=.3)
    h=sp[0]
    with m.at((h[0],h[1],h[2]+2),(0,0,P.lean)):
        m.group(); m.ball('hd',(0,0,0),(13.4,10.8*q,9.6),k=3); m.ball('hd',(0,-4,2),(11.4,6.6,8.8),k=3)
        for sx in(-1,1):
            w=S(t,-.12+.06*sx,f); sc=P.mood=='scared'; tx=sx*(9.5+(4 if sc else 0)-2*up*(up>.8))+w*1.3+(4*sx if D else 0); ty=24+2.5*up*(up>.8)-(5 if sc else 0)-(9 if D else 0); g=curve([(sx*5.4,7,1),(sx*7.2+w*.4,14,1.6),(tx,ty,0)],7)
            m.group(); m.cone('hd',(sx*5.2,6,1),g[2],3,2.2,k=1); m.tube('rh',g[1:],1.9,1.1,.4)
            for j in range(2,8): r=4.3-abs(j-3.6)*.62; d=g[j]-g[j-1]; m.ball('rh',g[j],(r,.95,r*.8),k=.25,rot=(0,0,-math.atan2(d[0],d[1])))
            m.group(); a=-.35+1.35*up+.22*S(t,.1*sx,f)-(.15 if D else 0); dz=-3.5 if D else 0; g=[(sx*10,-3.4,5),(sx*(14.5+1.5*math.cos(a)),-3.6+4*a-dz*.4,7.5+dz),(sx*(16+4.5*math.cos(a)),-3+10.5*a-dz,7.5+dz)]; m.tube('hd',g,3,1.6,1); m.ball('ti',g[-1],2.1,k=.3)
        m.group(); 
        P.eyes(m,[(-7.2,1.8,8),(7.2,1.8,8)],5.6,'#41308c #7060c4 #a498e8'); m.mouth((0,-3.8,11),P.mouth)
    return m
