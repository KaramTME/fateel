"""The Wick: a deep-sea fish with a furnace in its belly and a burning fuse for a lure. Anchor = centre of its body."""
import math,numpy as np,sprite
from sprite import Model
from pose import S
W=H=160; AX,AY=80,88
ANIMS=dict(calm=(14,9,True),uneasy=(12,11,True),tense=(10,14,True),critical=(8,18,True),leap=(8,18,True),burst=(13,16,False))
FIRE='#5c1320 #b3261e #f0522a #ff8f2e #ffc84a #fff0a8 #ffffff'
def cracks(width,plate):
    def f(l,n,p,A):
        x,y,z=l[:,0]*3.1,l[:,1]*3.1,l[:,2]*3.1
        a=np.sin(x*1.9+1.3*np.sin(y*1.7+z))+np.sin(y*2.3+1.1*np.sin(z*1.9+x*1.2))*.9; b=np.abs(a)
        hot=b<width*(.55+.9*np.clip(.35-l[:,1],0,1.2)); warm=b<width*1.9+.03
        return np.where(hot,plate,-1),np.where(hot,.35-b/max(width,.01)*.35,np.where(warm&(width>0),-.12,np.where((np.sin(l[:,0]*8)*np.sin(l[:,1]*7+2)*np.cos(l[:,2]*8)>.45),.10,0.)))
    return f
def lerp(a,b,k): return a+(b-a)*k
def mix(r1,r2,k): return sprite.ramp(r1)*(1-k)+sprite.ramp(r2)*k
def fish(h,t,spin=0.,stretch=0.,yaw=-.42,white=0.):
    m=Model(); fast=[1,1,2,2][int(min(h,3))]; k=h/3; sh=[0,.25,.9,1.9][int(min(h,3))]*(1 if int(t*24)%2 else -1); pul=[.012,.02,.035,.05][int(min(h,3))]*S(t,0,fast)
    skin=mix('#0a0a26 #171a48 #28327a #3f52a8 #6079cc #92b0ea #cfe4ff','#24081c #521234 #8a1f3c #c23a3a #ea6a3e #ffa456 #ffe0a0',k**1.4)
    fin=mix('#2a0c33 #6a1c4e #b8385a #f0643e #ffa84a #ffe08a','#5c1320 #a8261e #ee502a #ff9030 #ffd05a #fff4b8',k)
    if white: skin=skin*(1-white)+np.array([255,244,200])*white
    m.mat('lava',FIRE,emi=1.,lift=.25+.12*k,rim=0); m.mat('sk',skin,spec=.35,pat=cracks([.0,.10,.23,.42][int(min(h,3))]+pul*1.5,0)); m.mat('jaw',skin*.92,spec=.2,pat=cracks([.0,.06,.18,.36][int(min(h,3))],0)); m.mat('fin',fin,emi=.12+.4*k,spec=.1,pat=lambda l,n,p,A:(None,np.where(np.sin(l[:,1]*13)>.5,-.16,.0)))
    m.mat('tooth','#6b5a78 #b8a8c0 #eee4e4 #ffffff',spec=.2); m.mat('rope','#3a2032 #7a4a3a #b98a54 #e8c98a',pat=lambda l,n,p,A:(None,np.where(np.sin(l[:,0]*9+l[:,1]*2)>.35,-.22,.05))); m.mat('ember',FIRE,emi=1.,lift=.45); m.mat('gum','#2b0a12 #5c1320 #96202a #d63a2e',emi=.25+.6*k,lift=.1+.3*k)
    in_=1+[0,.05,.15,.30][int(min(h,3))]+pul; bx,by=sh,1.5*S(t)*(1-.6*k)
    with m.at((bx,by,0),(0,yaw+.06*S(t,.2),spin+.05*S(t,.1)*(1+k)),1.):
        sx,sy=1/(1+stretch*.5),1+stretch
        R=21*in_
        m.group(); m.ball('sk',(0,1,0),(R*1.06*sx,R*sy,R*1.02*sx),k=4); m.ball('sk',(0,8,8),(R*.80*sx,R*.62,R*.72),k=5); m.cone('sk',(0,1,-R*.7),(0,3,-R*1.5),R*.55,4,k=6)
        for i,(a,b,c) in enumerate(((0,1.02,-.15),(0,.93,-.55),(0,.72,-.9))): m.cone('sk',(a,R*b*sy-1,R*c),(a,R*b*sy+5-i,R*c-5),4-i*.6,1.2,k=2.5)
        # jaw: heavy underbite round a furnace
        op=[.10,.22,.42,.85][int(min(h,3))]+.10*S(t,.1,fast)*(.5+k); jy=-5-op*9
        m.group(); m.ball('gum',(0,-4,8),(R*.80,R*.42,R*.72)); m.ball('lava',(0,-5.5-op*2,10),(R*.58,R*.30*(.5+op),R*.62))
        m.group(); m.ball('jaw',(0,jy-5,7),(R*.94,8.4,R*.86),k=4); m.ball('jaw',(0,jy+4.5,8),(R*.76,7.0,R*.92),k=2,cut=True)
        m.group(); m.tube('sk',[(-R*.80,2.0+op*2,R*.42),(-R*.52,4.5+op*3,R*.84),(0,5.6+op*3.4,R*1.02),(R*.52,4.5+op*3,R*.84),(R*.80,2.0+op*2,R*.42)],3.4,3.4,1.5)
        m.group()
        for i in range(7):
            a=(i-3)*.40; x,z=math.sin(a)*R*.84,math.cos(a)*R*.86+4.4; big=5.4 if i in(1,5) else 3.6 if i%2 else 4.4
            m.cone('tooth',(x,jy+.4,z),(x*.97,jy+1+big,z+.6),1.75,.5)
        for i in range(6):
            a=(i-2.5)*.38; x,z=math.sin(a)*R*.80,math.cos(a)*R*.88+3; m.cone('tooth',(x,3.6+op*3.2,z),(x,.6+op*2.2,z+.5),1.4,.4)
        # eyes on ridges
        o=[.42,.8,1.,1.][int(min(h,3))]; o=.12 if (h<1 and .82<t<.9) else o
        for s_ in(-1,1): m.group(); m.ball('sk',(s_*R*.55,14*in_+.8,R*.58),(8.2,7.2,6.6),k=2)
        look=(.2*S(t),-.15) if h<2 else (.35*S(t,0,2),.1)
        for s_ in(-1,1): m.eye((s_*R*.56,14.2*in_,R*.80),(7.0,6.4 if h<2 else 7.0,5.),look=look,open=o,brow=(-.0 if h<1 else .55*s_ if h<3 else .0),pupil=[.52,.46,.34,.24][int(min(h,3))],lid='#28327a #3f52a8 #6079cc' if h<2 else '#8a1f3c #c23a3a #ea6a3e',iris='#1a0a20',white='#ffe9b0' if h<3 else '#fff6da')
        # fins
        fl=S(t,0,fast+1)
        for s_ in(-1,1):
            for j in range(4): a=.55-j*.42+.32*fl; m.group() if j==0 else None; m.cone('fin',(s_*R*.86,-1-j*1.5,-1),(s_*(R*.86+13*math.cos(a)),-1-j*2+14*math.sin(a),-5-j),2.7,1.1,k=2.2)
        for j in range(5): a=(j-2)*.42+.12*fl; m.group() if j==0 else None; m.cone('fin',(0,3,-R*1.45),(4*fl,3+15*math.sin(a),-R*1.45-14*math.cos(a)),3,1.2,k=2.2)
        # fuse: burns down as it gets hotter
        L=[1.,.86,.66,.42][int(min(h,3))]; pts=[]
        for j in range(9): u=j/8*L; pts.append((2.0*S(t,-u*.4)*u*(1+k),20*in_+25*math.sin(u*2.0)+3*u,6+30*u*u+3*S(t,.2-u*.3)*u))
        m.group(); m.ball('sk',(0,19*in_,6),(4.6,3.4,4.6)); m.group(); m.tube('rope',pts,2.5,1.9,.6); e=pts[-1]; m.group(); m.ball('ember',e,3.0+.5*S(t,0,3)+h*.3)
        m.spark(m._pt(e),1+(h>=1),int(t*12*(1+k)))
        r=np.random.RandomState(int(t*24)+7)
        for j in range([1,3,5,8][int(min(h,3))]): p=m._pt(e)+np.array([r.uniform(-9,9),r.uniform(-3,12),2])*(1+.3*h); m.spark(p,1,j)
    return m
def boom(t):
    m=Model(); m.mat('hot','#96202a #e0452a #ff8a2e #ffc84a #fff0a8 #ffffff #ffffff',emi=1.,lift=.55-.95*t,rim=0,pat=lambda l,n,p,A:(None,np.sin(l[:,0]*6+p)*np.sin(l[:,1]*7)*.18)); m.mat('smoke','#0a0a26 #1c1140 #3a1f52 #6a2f52 #a84a44',spec=0,lift=.05); m.mat('shell','#0a0a26 #171a48 #28327a #3f52a8 #ff8f2e',emi=0); m.mat('bub','#1296a0 #2fe0d0 #a6fff0 #ffffff',emi=.5)
    r=np.random.RandomState(4); e=1-(1-t)**3
    fire=max(0,1-t*1.35)
    if fire>0:
        m.group()
        for i in range(17): an=i*2.4+r.uniform(-.2,.2); d=np.array([math.cos(an),math.sin(an),r.uniform(-.3,.4)]); q=e*(46*math.sqrt((i+.5)/17)+r.uniform(-3,3)); m.ball('hot',(d[0]*q,d[1]*q*.85+t*10,d[2]*q),max(1.,(24*fire**.7)*r.uniform(.55,1.)*(1-.35*e)),k=7*fire+.5)
        if t<.3: m.ball('hot',(0,0,0),34*(1-t*2.4)+4,k=6)
    if t>.22:
        s=(t-.22)/.78
        for i in range(16): a=i/16*6.283+r.uniform(-.2,.2); q=34+24*s*r.uniform(.7,1.2); m.group(); m.ball('smoke',(math.cos(a)*q,math.sin(a)*q*.72+s*16,-14),max(.8,11*(1-s)**.8*r.uniform(.6,1.)))
    for i in range(11):
        a=r.uniform(0,6.283); q=16+58*e*r.uniform(.6,1.); sz=max(.6,4.4*(1-t*.75)*r.uniform(.6,1.1)); m.group(); m.box('shell',(math.cos(a)*q,math.sin(a)*q*.8-24*t*t,12),(sz,sz*.6,sz*.7),.6,rot=(a+t*6,a*2+t*5,t*7))
    for i in range(14): a=r.uniform(0,6.283); q=10+52*e*r.uniform(.4,1.1); m.group(); m.ball('bub',(math.cos(a)*q,math.sin(a)*q*.6+30*t*t+8,16),max(.6,3.2*r.uniform(.4,1.)*(1-.5*t)))
    for i in range(int(22*(1-t))): a=r.uniform(0,6.283); q=66*e*r.uniform(.5,1.1); m.spark((math.cos(a)*q,math.sin(a)*q*.8,20),1+(i%3==0),i)
    return m
def frame(a,t):
    if a=='burst':
        if t<.14: return sprite.draw(fish(3,t*3,white=.55 if t<.07 else .95),W,H,AX,AY)
        return sprite.draw(boom((t-.14)/.86),W,H,AX,AY,pitch=.1)
    if a=='leap': return sprite.draw(fish(1.0 if False else 1,t,spin=-2*math.pi*t,stretch=.10),W,H,AX,AY)
    return sprite.draw(fish(dict(calm=0,uneasy=1,tense=2,critical=3)[a],t),W,H,AX,AY)
if __name__=='__main__':
    import sys
    f=[frame(a,t)[0] for a,t in (('calm',.1),('uneasy',.3),('tense',.2),('critical',.3),('leap',.2),('leap',.6),('burst',.05),('burst',.2),('burst',.35),('burst',.5),('burst',.7),('burst',.9))]; sprite.montage(f,2,cols=6).save('/tmp/wick.png')
