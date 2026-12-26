"""Manta, eel, lobster, hammerhead"""
import math,numpy as np
import sprite
from sprite import Model
from pose import Pose,S
sprite.MOUTHS.update({
 'c_wide':['k............k','.kk........kk.','...kkkkkkkk...'],
 'c_wideo':['kkkkkkkkkkkk','kwwwwwwwwwwk','kffffffffffk','.kffttttffk.','..kkttttkk..','....kkkk....'],
 'c_under':['k........k','.kkkkkkwk.','......kwk.'],
 'c_undero':['.kkkkkkkk.','kffffffffk','kffffffwfk','kfttttfwfk','.kkkkkkkk.'],
 'c_grin':['kkkkkkkkkkkk','kwkwkwwkwkwk','.kwkwkkwkwk.','..kkkkkkkk..'],
 'c_grino':['.kkkkkkkkkk.','kwwkwwkwwkwk','kfkffkffkffk','kffttttttffk','.kwkttttkwk.','..kkkkkkkk..']})
FAST=('happy','win','scared')
def _mouth(P,idle,big):
    return {'smile_s':idle,'open':big,'open_b':big}.get(P.mouth,P.mouth)
def _path(f,n): return [f(i/n) for i in range(n+1)]
def manta(P):
    m=Model(); t=P.t; q=1+P.sq
    m.mat('bk','#0c0b30 #171a52 #232f7c #3350a6 #4d7ccb #7db2e6',spec=.25,lift=.05)
    m.mat('be','#3a3a78 #6b74b4 #a3b4dc #d2e0f2 #eef6fb',lift=.20); m.mat('st','#7fb4e8 #c4ecff',emi=.45); m.mat('gi','#39407e #5a66a6'); m.mat('in','#4a2a78 #7d4aa8 #b478cc')
    x=P.shake; a=P.arms; y=(33-2.5*max(a,0) if not P.dead else 21)+P.bob; fast=2 if P.mood in FAST else 1; am=1.25 if fast==2 else 1.
    # whip tail, drawn from the body to the floor with travelling lag
    def tail(u):
        w=S(t,-u*.7,fast)*(4.5 if not P.dead else .6)*u
        return (x*(1-u)+w+11*math.sin(u*4.6)*u**.5, (y-11)*(1-u)**1.1+2.2+(0 if u<.75 else (u-.75)*(26 if not P.dead else 4)), -5+6*math.sin(u*3))
    m.group(); m.tube('bk',_path(tail,12),3.4,.95,.8)
    with m.at((x,y,0),(-.10 if not P.dead else -.35,0,P.lean*1.3)):
        for sx in(-1,1):
            N=9; ds=3.45; px,py,pz=5.,3.,-1.; sec=[]
            for j in range(N+1):
                u=j/N; fl=S(t,-u*.38+.02*sx,fast)*am*(0 if P.dead else 1)
                th=(.16+.34*fl*(.4+u)+.36*max(a,0)*(1-.1*u)+.55*u*u) if not P.dead else -.30-1.0*u
                sec.append((px,py,pz,th,u)); px+=ds*math.cos(th); py+=ds*math.sin(th); pz+=ds*(.10+.75*u*u)
            m.group()
            for (X,Y,Z,th,u) in sec:
                c=14.5*(1-u)**.72+1.9; m.ball('bk',(sx*(X+c*.16*math.sin(th)),Y-c*.38+3.2,Z-1.2),(4.6-1.2*u,c*q,3.4-1.3*u),k=2.2,rot=(0,-sx*.25*u,sx*th))
            for j,(u0,v) in enumerate(((2,.80),(3,.70),(4,.84),(5,.62),(6,.60),(6,-.2),(5,-.80),(3,-.86),(7,.1))): # constellation
                X,Y,Z,th,u=sec[u0]; c=14.5*(1-u)**.72+1.9
                s_=1.1 if j%3==0 else .75; m.ball('st',(sx*(X+c*.16*math.sin(th)-c*v*math.sin(th)),Y-c*.38+3.2+c*v*q*math.cos(th),Z+(3.0-1.*u)*math.sqrt(max(.05,1-v*v))-.6),(s_,s_,s_))
            m.group()
            for (X,Y,Z,th,u) in sec[:7]:
                c=(14.5*(1-u)**.72+1.9)*(.70-.34*u); m.ball('be',(sx*(X-1),Y-c*.38-.6+1.2*u,Z+1.8),(4.4-1.4*u,c*q,2.8-.8*u),k=2.5,rot=(0,0,sx*th))
            for i in range(3): m.group(); m.cone('gi',(sx*(4.2+i*1.3),-2.8-i*2.6,6.4-i*.7),(sx*(8.0+i*.4),-1.6-i*2.6,5.4-i*.7),.62,.4)
            m.group(); m.ball('bk',(sx*4.4,-13.2*q+S(t,.1*sx)*.4,-1),(3,4.4,2),k=1,rot=(0,0,sx*.35))
        m.group(); m.ball('be',(0,-3,2),(9,10.5*q,5),k=3)
        m.group(); m.ball('bk',(0,9.5*q,2),(13,7.4*q,7.2),k=3); m.ball('bk',(0,4,-3),(12,9,5),k=3)
        for (sx_,sy,r) in ((-3.2,14.2,1.),(1.2,15.3,.7),(4.6,13.8,.8)): m.ball('st',(sx_,sy*q,6.3),(r,r,r))
        m.group(); m.ball('be',(0,3.6,5.2),(10.2,5.2*q,5.4),k=2)
        for sx in(-1,1): # horn lobes unfurl when excited, droop when out
            l=S(t,.15*sx,fast)*.9; o=max(a,0)*2.2; d=-9 if P.dead else 0
            m.group(); m.tube('bk',[(sx*8.6,13*q,4),(sx*(11.6+o*.5),17.5*q+d*.4,6.5),(sx*(11.2+o+l*.6),22*q+d*.9,8.6),(sx*(8.2+o*1.7+l),25*q+d*1.3,10.4)],3.3,1.7,1.4)
            m.ball('in',(sx*(10.2+o*1.1+l*.6),21*q+d*.9,10.6),(1.3,2.7,1.2),rot=(0,0,sx*.35))
        P.eyes(m,[(-9.6,8.8*q,8.2),(9.6,8.8*q,8.2)],(5,5.2,4),'#171a52 #232f7c #3350a6'); m.mouth((0,2.4,11),_mouth(P,'c_wide','c_wideo'))
    return m
def eel(P):
    m=Model(); t=P.t; q=1+P.sq
    m.mat('sk','#0b2348 #0e4a66 #128080 #24b08a #70d880 #c8f48c',spec=.35); m.mat('be','#2c6a5a #6fb070 #c0e07c #f0f8a8'); m.mat('sp','#0c1c44 #123a5e #17586e'); m.mat('fi','#4a1450 #94245c #e04e58 #ff8c50 #ffc766',lift=.16); m.mat('to','#c8d8e8 #ffffff'); m.mat('ho','#0a1834 #123a50')
    a=max(P.arms,0); x=P.shake; fast=2 if P.mood in FAST else 1; k_=0 if P.dead else 1
    H=(44 if not P.dead else 17)*q+P.bob+a*2
    hx_,hz=x+(1.5*S(t,-.1) if not P.dead else 15)-P.lean*14, 9 if not P.dead else 13
    C=26; T=1.62
    def body(u): # tail tip -> coils -> neck
        if u<.60:
            v=u/.60; an=2*math.pi*T*(v-1)-math.pi*.62; R=21-8.5*v;
            p=[R*math.cos(an)*1.03, 5.2+9.5*v*v*q, R*math.sin(an)*-.62-1]
            if v<.20: b=(1-v/.20); w=S(t,-b*.3,2 if (fast==2 or P.mood=='typing') else 1)*k_; p[1]+=b*b*(7+13*a+2.5*w)*(k_*.9+.1); p[0]+=b*b*(3.+2.5*w)
            return p
        v=(u-.60)/.40; e=v*v*(3-2*v); s0=body(.5999)
        sway=(8.5*math.sin(v*math.pi*2.0-.2)+1.8*S(t,-v*.5,fast))*(1-v**4)*(1-.35*a)*k_
        return [s0[0]*(1-e)+hx_*e-sway, s0[1]+(H-4-s0[1])*v, s0[2]*(1-e)+(hz-5)*e+5*math.sin(v*math.pi)]
    N=38; pts=_path(body,N)
    rad=lambda u: 1.6+4.9*min(1,u/.26)**.8 if u<.55 else 6.5+.8*(u-.55)
    # ribbon fin rides the spine: up on the coils, out on the bends of the neck
    fin=[]
    for i,p in enumerate(pts):
        u=i/N; o=pts[min(i+1,N)]; b=pts[max(i-1,0)]; dx,dy=o[0]-b[0],o[1]-b[1]; l=math.hypot(dx,dy) or 1; v=min(1,max(0,(u-.52)/.16)); v=v*v*(3-2*v); r=rad(u); w=S(t,-u*3.2,fast)*k_
        nx,ny=(dy/l)*v,(1-v)-(dx/l)*v; h=r+(2.0+1.6*min(1,u*4)+.8*w+1.2*a*v)*(1 if u<.97 else .6); fin.append(((p[0]+nx*(r-.8),p[1]+ny*(r-.8),p[2]-1.2*v-.5),(p[0]+nx*h,p[1]+ny*h,p[2]-2.2*v-.5)))
    for A,B in ((0,int(N*.30)),(int(N*.30),int(N*.60)),(int(N*.60),N)):
        m.group()
        for i in range(A,B+1): m.cone('fi',fin[i][0],fin[i][1],2.1,1.25 if i%2 else 1.7,k=1.6)
        for i in range(A,B): m.cone('fi',fin[i][1],fin[i+1][1],.9,.9,k=.8); m.cone('fi',[(a_+b_)/2 for a_,b_ in zip(*fin[i])],[(a_+b_)/2 for a_,b_ in zip(*fin[i+1])],1.5,1.5,k=.8)
    for A,B in ((0,int(N*.30)),(int(N*.30),int(N*.60)),(int(N*.60),N)):
        m.group()
        for i in range(A,B): m.cone('sk',pts[i],pts[i+1],rad(i/N),rad((i+1)/N),k=.8)
        for i in range(A,B): # leopard spots + pale throat bands
            u=i/N; p=np.array(pts[i]); r=rad(u); d=np.array(pts[i+1])-p; d/=np.linalg.norm(d)
            if i>3 and (i%2==0 or u<.58):
                for j,an in enumerate(((-.75,.15,1.0) if i%4 else (-.3,.6,1.35)) if u>.58 else ((-.15,.95) if i%2 else (.45,-.7,1.4))):
                    s_=np.cross(d,(0,.29,.96)); s_/=np.linalg.norm(s_)+1e-6; f=np.cross(s_,d); n=f*math.cos(an)+s_*math.sin(an)
                    if u>.62 and j==1: continue
                    z=2.0 if (i+j)%3 else 1.4; m.ball('sp',p+n*(r-.55),(z,z,z))
            if u>.62: m.ball('be',(p[0],p[1],p[2]+r*.42),(r*.62,2.6,r*.68),k=.4)
    with m.at((hx_,H,hz),(.0,0,P.lean*1.2-(.25 if P.dead else 0)+.05*S(t,-.2)*k_)):
        jw=1.1*max(0,a-.5)+.5*(P.mood=='typing')*(.5+.5*S(t,0,2))
        for i in range(6): # head crest
            u=i/5; w=S(t,-u*.5,fast)*k_; m.group() if i==0 else None; m.cone('fi',(-2.5+u*9,8.6-u*u*4.5,1-u*4),(-1.5+u*13+.8*w,12+2.6*math.sin(u*2.4)-u*u*5+a*1.4+w*.7,-u*5),2.0,1.15 if i%2 else 1.6,k=1.3)
        m.group(); m.ball('sk',(0,1.5,-1),(11,8.8*q,9.6),k=3); m.ball('sk',(0,-1.6,5),(9.4,5.6,7),k=3)
        for (X,Y,r) in ((-3,8.2,1.5),(2.6,8.8,1.2),(-8.8,-2.4,1.3),(9,-2,1.6),(-.4,5.2,1.0)): m.ball('sp',(X,Y*q,math.sqrt(max(0,1-(X/11)**2-((Y-1.5)/8.8)**2))*9.4-1),(r,r,r))
        for sx in(-1,1): m.group(); m.cone('sk',(sx*2.6,.2,10.4),(sx*3.4,1.2,13.2),1.5,1.0); m.ball('ho',(sx*3.5,1.3,14.),(.7,.7,.6))
        m.group(); m.ball('be',(0,-6.4-jw,5.4),(9.6,4.0,9.0),k=1.5); m.ball('sk',(0,-6.6-jw,2.2),(10.2,4.0,7.6),k=1.5)
        P.eyes(m,[(-6.6,4.4,6.6),(6.6,4.4,6.6)],(5.2,5.2,4),'#0e4a66 #128080 #24b08a',iris='#1a1036'); m.mouth((0,-3.6-jw,14),_mouth(P,'c_under','c_undero'))
    return m
def lobster(P):
    m=Model(); t=P.t; q=1+P.sq
    def edge(name,at,w):
        def f(l,n,p,A): return np.where(np.abs(l[:,1]-at-.10*np.abs(l[:,0]))<w,m.names[name],-1),np.where(np.sin(l[:,0]*11)*np.sin(l[:,1]*9+1)>.72,.13,0.)
        return f
    m.mat('cy','#0f4a8c #1c8cc8 #42d0ec #a4f6f4',spec=.3); m.mat('co','#0c0d3c #14207a #1c3cc0 #2a66ee #55a0fa #a0dcff',spec=.45,lift=.07,pat=edge('cy',-.40,.07)); m.mat('lb','#0c0d3c #14207a #1c3cc0 #2a66ee #55a0fa #a0dcff',spec=.35,lift=.06); m.mat('ti','#5a1440 #a82c50 #f0584c #ff9068 #ffc8a0',spec=.35); m.mat('pl','#1c2f80 #3566c0 #6aa8e4 #b0e0f4',lift=.12); m.mat('an','#6a1c50 #c23c54 #ff7c58 #ffb488')
    a=P.arms; x=P.shake; y=P.bob; fast=2 if P.mood in FAST else 1; k_=0 if P.dead else 1; dn=-9 if P.dead else 0
    # tail: segments leave the hips, swing behind and fan out to the right
    TL=[]
    for i in range(6):
        u=i/5; w=S(t,-u*.35,fast)*k_; TL.append((x*(1-u)+2+u*21+w*.6*u,(12+y*.6)*(1-u)+4.8+u*u*(12+3*a+1.8*w)*(k_*.75+.25)-3*math.sin(u*3.1),-9-3*math.sin(u*3)))
    for i in range(5,0,-1):
        p=TL[i]; pr=TL[i-1]; r=8.0-i*.75; ang=math.atan2(p[1]-pr[1],p[0]-pr[0])-math.pi/2
        if i==5:
            for j,f in enumerate((-1.05,1.05,-.55,.55,0)):
                f=f*(1+.12*S(t,-.4,fast)*k_+.15*a)*(1 if k_ else .7); d=ang+f; L=9.5-abs(f)*1.2; m.group(); m.ball('lb',(p[0]-math.sin(d)*L*.72,p[1]+math.cos(d)*L*.72,p[2]-abs(f)*2),(3.6,L*.62,1.7),rot=(0,0,d)); m.ball('cy',(p[0]-math.sin(d)*L*1.02,p[1]+math.cos(d)*L*1.02,p[2]-abs(f)*2),(3.0,L*.36,1.4),k=.6,rot=(0,0,d))
        m.group(); m.ball('lb',p,(r,4.3,r*.8),k=.5,rot=(0,0,ang)); m.ball('cy',(p[0]+math.sin(ang)*2.6,p[1]-math.cos(ang)*2.6,p[2]+.2),(r+.5,1.7,r*.8+.4),k=.3,rot=(0,0,ang))
    # walking legs
    for sx in(-1,1):
        for i in range(3):
            w=S(t,.3*i+(.5 if sx>0 else 0),2 if fast==2 else 1)*k_; m.group(); m.tube('lb',[(x+sx*7,14+y*.6-i*1.5+dn*.4,5-i*2),(x+sx*(14.5+i*2),14.5-i*2.6+w*.8+y*.3+dn*.5,8-i*3),(sx*(15+i*3.2)+x*.3,1.4+max(0,w)*1.1+max(0,y-2)*.5,10-i*4)],2.4,1.2,.8); m.ball('ti',(sx*(15+i*3.2)+x*.3,1.3+max(0,w)*1.1+max(0,y-2)*.5,10.3-i*4),(1.4,1.5,1.4))
    with m.at((x,y+dn,0),(0,0,P.lean)):
        for i in range(3): m.group(); yy=9.5+i*4.0; m.ball('lb',(0,yy*q,1+i*.5),(8.4+i*1.2,4.0,7.6+i*.7),k=.5); m.ball('pl',(0,yy*q,4.4+i*.6),(5.6+i*.9,3.1,5.0+i*.4),k=.4)
        m.group(); m.ball('co',(0,28.5*q,1),(12.6/q**.5,13.4*q,10.4),k=3); m.ball('lb',(0,36*q,4),(10.4,8.4*q,8.4),k=3.5)
        m.ball('pl',(0,30*q,7.4),(7.2,4.2*q,5.8),k=1.4); m.cone('lb',(0,41*q,7),(0,48.5*q,11.5),3.4,.9,k=2.5)
        for sx in(-1,1): m.cone('cy',(sx*4.6,42*q,8),(sx*6.2,46*q,10),1.6,.7,k=.8)
        for sx in(-1,1): m.group(); m.cone('lb',(sx*6,35*q,8),(sx*8.2,37.6*q,10.4),3.2,3.4,k=1)
        P.eyes(m,[(-8.4,38.0*q,11.6),(8.4,38.0*q,11.6)],(5.1,5.3,4.4),'#14207a #1c3cc0 #2a66ee'); m.mouth((0,29.4*q,14),{'smile_s':'smile'}.get(P.mouth,P.mouth))
        for sx in(-1,1): # antennae: long whips with lag, plus short feelers
            def ant(u):
                w=S(t,-u*.55+.08*sx,fast)*(3.6*u*u)*k_
                if P.dead: return (sx*(5+27*u),41+8*math.sin(u*3)-20*u*u,11)
                return (sx*(4.5+27*u**1.15-5*a*u)+w,41+(21+3*a)*math.sin(u*2.15)-3*max(a,0)*u-(1.5 if P.mood=='scared' else 0),12-8*u)
            m.group(); m.tube('an',_path(ant,10),1.35,.62,.5)
        for sx,big in((-1,1.14),(1,.92)):
            w=P.wave*sx*k_; up=max(a,0); op=(.30+.22*S(t,.2*sx,2 if P.mood in('typing','happy','win') else 1))*(P.mood!='scared')
            el=(sx*(20-1*up),17+9*up,8); ha=(sx*(24.5-2.6*up),23+13*up+1.4*w*(up>.6),12); tilt=-sx*(.16+.10*up)+.05*w
            if P.dead: el=(sx*18,14,10); ha=(sx*17,19.5,12); tilt=-sx*1.72; op=.15
            m.group(); m.tube('lb',[(sx*9.5,25*q,6),el,ha],2.9,2.6,1); m.ball('cy',el,(3.5,3.0,3.5),k=.6)
            with m.at(ha,(0,0,tilt),big): # long tapering pincers, nothing like a round crab claw
                m.group(); m.ball('lb',(0,4.6,0),(5.0,7.0,4.0),k=2); m.ball('cy',(0,-.6,0),(3.9,1.6,3.7),k=.5); m.cone('lb',(sx*1.6,8,0),(sx*2.2,12,.4),3.5,2.9,k=1.5); m.tube('ti',[(sx*2.2,12.2,.5),(sx*2.0,16.5,.8),(sx*.2,20,1)],2.8,.9,.8)
                for j in range(2): m.ball('pl',(sx*(.1-1.2*j),4.2+j*3.2,3.7),(1.2,1.2,.8))
                m.group(); m.cone('lb',(-sx*2.6,7,1),(-sx*(3.6+op*4),11,1.4),2.6,2.1,k=.5); m.tube('ti',[(-sx*(3.6+op*4),11.2,1.4),(-sx*(3.7+op*7),14.6,1.6),(-sx*(1.6+op*7.5),18,1.6)],2.1,.8,.8)
    return m
def hammerhead(P):
    m=Model(); t=P.t; q=1+P.sq
    m.mat('sk','#12123a #232c62 #37508e #5279b2 #7aa6cc #b0d8e4',spec=.3,lift=.05,pat=lambda l,n,p,A:(None,np.where(np.sin(l[:,0]*8+p)*np.sin(l[:,1]*7+2)>.66,-.12,0.))); m.mat('dk','#0e0e30 #1a2052 #2a3a78 #40609c #5c88b8',lift=.08); m.mat('be','#4a4a80 #8890b8 #c4cede #eaf0ec #fbfaf0',lift=.13); m.mat('gi','#141338 #232c62'); m.mat('ch','#a05a90 #e88cac')
    a=P.arms; x=P.shake; y=P.bob+(-7 if P.dead else 0); fast=2 if P.mood in FAST else 1; k_=0 if P.dead else 1
    # tail sweeps out behind on the right and ends in a lopsided crescent
    TL=[]
    for i in range(6):
        u=i/5; w=S(t,-u*.3,fast)*k_; TL.append((x*(1-u)+4+u*20,(13+y*.7)*(1-u)+6.5+u*u*9*(k_*.8+.2)-2.5*math.sin(u*3.1)+1.5*w*u,-7-4*u+4*w*u))
    m.group(); m.tube('sk',TL,8.4,3.0,2)
    e=TL[-1]; w=S(t,-.4,fast)*k_
    m.group(); m.tube('dk',[(e[0]-1,e[1],e[2]),(e[0]+3.5+w*.4,e[1]+7,e[2]-1),(e[0]+8+w*1.4,e[1]+16*(k_*.5+.5),e[2]-2)],3.6,1.1,1.5); m.tube('dk',[(e[0]-1,e[1],e[2]),(e[0]+3.6,e[1]-3.5,e[2]+1),(e[0]+7.5+w,e[1]-8,e[2]+1.5)],3.2,1.0,1.5)
    for sx in(-1,1): m.group(); m.tube('dk',[(x*.6+sx*6,6+y*.5*(y>0),4),(sx*9.4+x*.3,3.2+max(0,y-2)*.6,8),(sx*12.4+x*.3,2+max(0,y-2)*.7,11)],4.2,2.0,1.5)
    with m.at((x,y,0),(0,0,P.lean)):
        # dorsal fin, turned three-quarters so it reads as a sail behind the head
        w=S(t,-.15,fast)*k_; m.group()
        for i in range(6): u=i/5; m.ball('dk',(1.0+u*u*7+w*u*.8,40*q+u*17,-10-u*5),(8.2*(1-u)**.85+1.2,3.6,3.0-1.6*u),k=1.6)
        m.group(); m.ball('sk',(0,18.5*q,0),(13.4/q**.5,16*q,11.4),k=4); m.cone('sk',(0,25*q,1),(0,36*q,2),9.6,8,k=4)
        m.group(); m.ball('be',(0,15.5*q,3.6),(9.9,13*q,9.4),k=2); m.ball('be',(0,24.5*q,4.4),(8.4,7*q,8.4),k=3)
        for sx in(-1,1):
            for i in range(3): m.group(); m.cone('gi',(sx*(4.6+i*.9),27.4*q-i*2.9,12.3-i*.2),(sx*(7.6+i*.8),26.4*q-i*2.9,9.6),.75,.6)
            up=a; ww=P.wave*sx*k_*(a>.6); f=S(t,.2*sx,2 if P.mood=='typing' else 1)*1.0*k_ # stubby pectoral fins as arms
            p0=(sx*10.5,22*q,5); p1=(sx*(18+2.5*up),16.5+5.0*up+f,9+2*up); p2=(sx*(24.5+6*up),9.5+17*up+f*1.8+2.4*ww,9+3*up)
            if P.dead: p1=(sx*18,14,9); p2=(sx*24,8,11)
            m.group(); m.tube('sk',[p0,p1],4.6,4.0,2); m.tube('dk',[p1,p2],4.0,1.7,1.5); m.tube('dk',[p1,(p2[0]-sx*(3.6-1.2*up),p2[1]-2.6-2.*up,p2[2]-1)],3.2,1.2,1.5)
        with m.at((0,38*q+1.5*max(a,0),5),(.05,0,-P.lean*.35+.03*S(t,-.15)*k_)):
            m.group(); m.ball('sk',(0,.6,0),(15,7.6*q,9.6),k=4)
            for sx in(-1,1): dr=-3.0 if P.dead else .9*S(t,.1*sx)+1.2*max(a,0); m.tube('sk',[(sx*8,.4,2),(sx*16,.6+dr*.5,1),(sx*24.5,.2+dr,1.5)],6.2,5.8,3.5); m.ball('sk',(sx*8.6,3.2,7),(4.4,3.0,3.4),k=2)
            m.group(); m.ball('be',(0,-4.2,3.2),(12.4,5.8*q,8.2),k=2)
            for sx in(-1,1): m.group(); m.ball('gi',(sx*5.6,1.9,11.),(1.2,.75,1.)); m.ball('ch',(sx*10.6,-3.4,8.6),(1.9,1.2,1.4))
            dr=[(-3.0 if P.dead else .9*S(t,.1*s_)+1.2*max(a,0)) for s_ in(-1,1)]
            P.eyes(m,[(-24.8,.6+dr[0],5.2),(24.8,.6+dr[1],5.2)],(5.4,5.7,4.4),'#232c62 #37508e #5279b2'); m.mouth((0,-4.2,12.4),_mouth(P,'c_grin','c_grino'))
    return m
