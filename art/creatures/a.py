"""Crab, octopus, isopod, turtle"""
import math,numpy as np
from sprite import Model
from pose import Pose,S
def crab(P):
    m=Model(); t=P.t
    m.mat('sh','#3a0f2a #6b1a33 #a52a35 #d9432f #f56a3c #ff9a5c #ffd0a0',spec=.35,pat=lambda l,n,p,A:(None,np.where((np.sin(l[:,0]*9)*np.sin(l[:,2]*8+1.5)>.62)&(l[:,1]>.25),.20,0.)))
    m.mat('be','#5a2a3c #96505a #cf8c7c #f3c2a0 #ffe6c8'); m.mat('cl','#3a0f2a #7a1d33 #b83232 #e8512f #ff7f46 #ffb27a #ffe0bb',spec=.4); m.mat('tip','#1c1030 #3a1c44 #5c3058 #8a5070',spec=.3); m.mat('bar','#2f3a5c #5b6b90 #93a6c4 #d2dfee'); m.mat('hole','#120818 #1c0f28')
    y=20+P.bob*.6; x=P.shake
    with m.at((x,y,0),(0,0,P.lean)):
        q=1+P.sq
        m.group(); m.ball('sh',(0,0,0),(20/q**.5,12.5*q,14),k=3); m.ball('sh',(0,3.5,-1),(15,11*q,11),k=3); m.ball('be',(0,-5.5,2.5),(16,7.5,12.6),k=1.)
        for i,(a,b) in enumerate(((-10,7.5),(8,10.5),(13,5.5))): m.group(); m.cone('bar',(a,b,6),(a*1.12,b+3.2,7.2),2.9-i*.4,1.5); m.ball('hole',(a*1.13,b+4.0,7.6),(1.0,.9,1.))
        for sx in(-1,1): m.group(); m.cone('sh',(sx*6.5,8,8),(sx*7.6,14.5+S(t,.1*sx)*.5,9.5),2.4,2.6)
        P.eyes(m,[(-7.8,18.2+S(t,-.1)*.5,10.5),(7.8,18.2+S(t,.1)*.5,10.5)],5.6,'#a52a35 #d9432f #f56a3c')
        m.mouth((0,1.6,15.5),P.mouth)
        for sx,big in((-1,1.22),(1,.88)):
            up=P.arms; w=P.wave*(1 if sx>0 else -1)
            el=(sx*24,2+6*up,7); ha=(sx*(27-3*max(up,0)),6+17*up+2*w*(up>.6),12)
            if P.dead: el=(sx*22,-9,9); ha=(sx*27,-14,14)
            m.group(); m.tube('sh',[(sx*15,0,6),el,ha],3.6,3.2,1.5)
            op=.25+.22*S(t,.2*sx,2 if P.mood in('typing','happy','win') else 1); 
            if P.mood=='scared': op=.05
            with m.at((ha[0],ha[1]+4*big,ha[2]+1),(0,0,-sx*(.25+.25*up)),big):
                m.group(); m.ball('cl',(0,2,0),(7,7.8,5.4),k=2); m.cone('cl',(-sx*2.5,6,0),(-sx*(4.5-op*4),14,1),4.2,1.6,k=2); 
                m.group(); m.cone('tip',(sx*3.4,6,1),(sx*(1.8+op*9),13.2,1.6),2.9,1.2,k=1)
    for sx in(-1,1):
        for i in range(3):
            a=.25+i*.42; w=S(t,.33*i+(.5 if sx>0 else 0),2 if P.mood in('happy','win','scared') else 1)*.7*(0 if P.dead else 1); fx=sx*(15+i*4.6); fz=9-i*8; lift=max(0,P.bob-1.6)*.7
            m.group(); m.tube('cl',[(x+sx*13,y-4,fz*.7),(x+sx*(19+i*3.5),y-3+i*.8+w,fz),(fx+sx*3.5+x*.3,1.2+lift+max(0,w),fz+2)],2.6,1.1,1)
    return m
def octopus(P):
    m=Model(); t=P.t
    spots=lambda l,n,p,A:(None,np.where((np.sin(l[:,0]*7+1)*np.sin(l[:,1]*8)*np.cos(l[:,2]*6)>.42),.17,np.where(l[:,1]<-.55,-.05,0.)))
    m.mat('sk','#20104a #3f2283 #6a3bb4 #9659d8 #bf84f0 #e6bcff #ffe8ff',spec=.45,pat=spots); m.mat('te','#20104a #3f2283 #6334ac #8c50d0 #b57aec #deb0ff',spec=.25); m.mat('su','#7a2f6e #c45a92 #ff9cbc #ffd5de'); m.mat('ho','#2a0c33 #5a1650 #96246d')
    x=P.shake; y=21+P.bob; q=1+P.sq*1.2
    with m.at((x,y,0),(0,0,P.lean)):
        m.group(); m.ball('sk',(0,13*q,-2),(16.5/q**.5,16*q,15.5),k=6); m.ball('sk',(0,0,2),(13.5,9,11.5),k=6); m.ball('sk',(-9.2,3,8),(5.4,5.2,4.4),k=2.5); m.ball('sk',(9.2,3,8),(5.4,5.2,4.4),k=2.5)
        m.group(); m.cone('te',(13,-2,4),(17,-4.4,8.5),3,3.6,k=1); m.ball('ho',(17.6,-4.6,10.4),(2.2,2.2,2.2))
        P.eyes(m,[(-8,4.6,11.2),(8,4.6,11.2)],5.9,'#3f2283 #6a3bb4 #9659d8'); m.mouth((0,-2.2,14.5),P.mouth)
    n=8
    for i in range(n):
        a=math.pi*(2*i+1)/n+.0; c,s_=math.sin(a),math.cos(a); ph=i/n; fr=s_>0; spd=2 if P.mood in('happy','win','typing') else 1
        pts=[]; L=8; up=max(0,P.arms) if (abs(c)>.85 and s_>-.5) else 0
        if P.dead: up=0
        for j in range(L+1):
            u=j/L; r=5+u*21; w=S(t,ph-u*.7,spd)*2.4*u*(0.25 if P.dead else 1); gx=x*(1-u)+c*r+w*s_*1.0; gz=s_*r*.72-c*w; gy=(y-7)*(1-u)**2.1+1.9*(1-u*.45)+max(0,S(t,ph-u*.6,spd))*2.0*u*(not P.dead)
            if u>.6: k=(u-.6)/.4; gy+=k*k*6.5*(0.2 if P.dead else 1); gx-=c*k*k*3.2
            if up: gx=x+(1 if c>0 else -1)*(9+15*math.sin(u*1.7)); gy=(y-5)+up*24*u**1.3+3*S(t,u*.6,2)*u-3*math.sin(u*3); gz=8+3*u
            pts.append((gx,gy,gz))
        m.group(); m.tube('te',pts,4.7,1.5,1.2)
        if fr or up:
            for j in range(2,L): 
                p=pts[j]; m.ball('su',(p[0]+c*.4,p[1]-(.3 if not up else 0),p[2]+4.3-j*.32),(1.35-j*.06,1.2-j*.05,1.0))
    return m
def isopod(P):
    m=Model(); t=P.t
    m.mat('pl','#1b1f47 #37406f #5f6b9c #8d9ac4 #b9c4e2 #e2e9f8 #ffffff',spec=.35,pat=lambda l,n,p,A:(None,np.where(np.abs(np.sin(l[:,0]*2.2))>.965,-.12,0.))); m.mat('ed','#2a1c50 #54408a #8b76c4 #c0b0ea'); m.mat('leg','#3a2350 #6b4a82 #a987b4 #dcc0da'); m.mat('an','#4a2c60 #8a5f9c #caa4d0'); m.mat('be','#3a3358 #6b6490 #a49dc0')
    x=P.shake; y=9+P.bob*.7; q=1+P.sq
    N=7
    for i in range(N-1,-1,-1):
        u=i/(N-1); 
        with m.at((x*(1-u*.6)+1.5*S(t,-u*.4)*u, y+u*22*q-(u**2)*4+ (0 if not P.dead else -6*u), 9-u*19),(-.62+u*.75,0,P.lean*(1+u))):
            wd=16.5+3.5*math.sin(u*math.pi*.9)-u*u*4; m.group(); m.ball('pl',(0,4,0),(wd,10.5*q,6.4),k=1); m.ball('ed',(0,-1.5,.8),(wd+1.2,5.2,5.6),k=.8)
            for sx in(-1,1): m.cone('ed',(sx*(wd-4),0,0),(sx*(wd+2.2),-6,-1),3.4,1.4,k=1.5)
    for sx in(-1,1):
        for i in range(4):
            w=S(t,i*.27+(.5 if sx>0 else 0),2 if P.mood in('typing','happy','win','scared') else 1)*(0 if P.dead else 1); m.group(); m.tube('leg',[(x+sx*11,y+1,8-i*6),(x+sx*(20+i*1.0),y+3+w,10-i*6),(sx*(21+i*1.6)+x*.4,1+max(0,w)*1.4+max(0,P.bob-1.6)*.6,12-i*6)],2.3,.9,.8)
        a=max(0,P.arms)
        m.group(); m.tube('an',[(x+sx*6,y+9,14),(x+sx*13,y+17+5*a,18+S(t,.1*sx)),(x+sx*(20+3*S(t,.2*sx)),y+20+13*a-(10 if P.dead else 0),17),(x+sx*(27+2*S(t,.3*sx)),y+17+19*a-(16 if P.dead else 0),14)],1.7,.6,.6)
        if a>.5: m.group(); m.tube('leg',[(x+sx*10,y+4,12),(x+sx*19,y+6+7*a,15),(x+sx*(20-2*P.wave),y+9+14*a,16)],2.7,1.4,.8)
    with m.at((x,y,0),(0,0,P.lean)):
        m.group(); m.ball('pl',(0,6,12),(13.5,9.2*q,7.4),k=3); m.ball('be',(0,-.5,13),(9,4.4,5.4),k=2)
        P.eyes(m,[(-7.6,6.6,17),(7.6,6.6,17)],(5.6,4.7,3.6),'#37406f #5f6b9c #8d9ac4',iris='#141033'); m.mouth((0,0.6,19),P.mouth)
    return m
def turtle(P):
    m=Model(); t=P.t
    def shell(l,n,p,A):
        a=np.arctan2(l[:,2],l[:,0])/(2*math.pi)*7; r=np.sqrt(l[:,0]**2+l[:,2]**2); seam=(np.abs(a-np.round(a))<.045)&(r>.42)|(np.abs(r-.44)<.045)|(np.abs(r-.86)<.04); return None,np.where(seam,-.30,np.where((np.abs(a-np.floor(a)-.5)<.2)&(np.abs(r-.63)<.10),.12,0.))
    m.mat('sh','#10182e #1d3a4c #2c6466 #3f9080 #6cbc92 #b0e0a0 #ecf8c0',spec=.25,pat=shell); m.mat('rim','#3a2a2e #6e5234 #a98442 #dcb95e #fbe79a'); m.mat('sk','#123a34 #1c6048 #38905a #6cc06a #aee486 #e6fab4',spec=.2,pat=lambda l,n,p,A:(None,np.where((np.sin(l[:,0]*8+p)*np.sin(l[:,1]*9)>.55),-.13,0.))); m.mat('be','#6b6034 #b0a050 #e8dc88 #fff7c4')
    m.mat('ven','#b03a1e #ff8a34 #ffd766',emi=.9)
    x=P.shake; y=17+P.bob; q=1+P.sq
    with m.at((x,y,0),(0,0,P.lean)):
        with m.at((0,5,-7),(.95,0,0)):
            m.group(); m.ball('sh',(0,1.5,0),(21/q**.5,14.5*q,19),k=2); m.group(); m.ring('rim',(0,0,0),18.4,3.4,rot=(math.pi/2,0,0)); 
            m.group(); m.cone('ven',(1,14.5,-1),(1,16.4,-1),2.4,1.6)
        m.group(); m.ball('be',(0,-1.5,3),(13,12*q,8),k=2)
        hd=(0,14+1.2*S(t,.15)-(12 if P.dead else 0),13+(2 if P.dead else 0))
        m.group(); m.cone('sk',(0,5,6),hd,5.4,6,k=3); m.ball('sk',hd,(10.6,9.2*q,9.4),k=3); m.ball('sk',(hd[0],hd[1]-3.2,hd[2]+3.6),(8,5.4,6.6),k=3)
        with m.at(hd): P.eyes(m,[(-6.4,1.6,6),(6.4,1.6,6)],(4.8,5.2,4),'#1c6048 #38905a #6cc06a'); m.mouth((0,-4.6,10),P.mouth)
        for sx in(-1,1):
            a=P.arms; f=S(t,0 if a<.8 else .0,1 if a<.8 else 2)*.22; m.group()
            an=-.35+f+1.15*a if not P.dead else -.9
            m.tube('sk',[(sx*11,3,5),(sx*18,3+7*an,8),(sx*(28-3*max(an,0)),3+17*an,7),(sx*(33-7*max(an,0)),1+25*an,5)],5.0,1.9,2)
            m.group(); m.tube('sk',[(sx*8,-8,3),(sx*13,-13+f*4-P.bob*.3,7),(sx*17,-15.5-P.bob*.5+f*3,10)],4.8,3.4,2)
    return m
