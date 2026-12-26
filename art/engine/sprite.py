"""Turns a sculpted SDF model into a hand-inked looking pixel sprite: voted materials, hue-shifted ramps,
coloured outlines, stamped eyes and mouths, plus tangent normals and an emissive layer for the game's lights."""
import ctypes, os, subprocess, math, numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); SO='/tmp/sdf.so'
if not os.path.exists(SO) or os.path.getmtime(SO)<os.path.getmtime(HERE+'/sdf.c'):
    subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-fopenmp','-shared','-fPIC',HERE+'/sdf.c','-o',SO+str(os.getpid()),'-lm']); os.replace(SO+str(os.getpid()),SO)
lib=ctypes.CDLL(SO); F=ctypes.POINTER(ctypes.c_float)
def hx(s): s=s.lstrip('#'); return np.array([int(s[i:i+2],16) for i in (0,2,4)],np.float32)
def ramp(s): return np.stack([hx(x) for x in s.split()])
def rotm(rx=0,ry=0,rz=0):
    cx,sx,cy,sy,cz,sz=math.cos(rx),math.sin(rx),math.cos(ry),math.sin(ry),math.cos(rz),math.sin(rz)
    return (np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]]))
INK=hx('#070a1e')
BAY=(np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]],np.float32)+.5)/16-.5 # ordered dither, centred on 0
class Mat:
    def __init__(s,r,spec=.0,emi=0.,pat=None,soft=0.,lift=0.,rim=.35): s.r=ramp(r) if isinstance(r,str) else r; s.spec,s.emi,s.pat,s.soft,s.lift,s.rim=spec,emi,pat,soft,lift,rim
class Model:
    def __init__(s): s.p=[]; s.mats=[]; s.names={}; s.g=0; s.eyes=[]; s.mouths=[]; s.fx=[]; s.M=np.eye(4)
    def mat(s,name,*a,**k):
        s.names[name]=len(s.mats); s.mats.append(Mat(*a,**k)); return name
    # transform stack: every primitive goes through the current matrix (rigid + uniform scale)
    def at(s,t=(0,0,0),r=(0,0,0),k=1.):
        m=np.eye(4); m[:3,:3]=rotm(*r)*k; m[:3,3]=t; return _T(s,m)
    def _pt(s,p): return (s.M@np.array([*p,1.]))[:3]
    def _k(s): return np.cbrt(abs(np.linalg.det(s.M[:3,:3])))
    def group(s): s.g+=1; return s
    def _add(s,t,m,k,a,b,r,R): s.p.append([t,s.g,s.names[m],k*s._k(),*a,*b,*(list(r)+[0]*(4-len(r))),*np.asarray(R).flatten(),0])
    def ball(s,m,c,r,k=0.,rot=(0,0,0),cut=False):
        r=(r,r,r) if np.isscalar(r) else r; q=s._k(); s._add(10 if cut else 0,m,k,s._pt(c),[x*q for x in r],[],(s.M[:3,:3]/q@rotm(*rot)).T)
    def cone(s,m,a,b,r0,r1=None,k=0.,cut=False):
        q=s._k(); s._add(11 if cut else 1,m,k,s._pt(a),s._pt(b),[r0*q,(r0 if r1 is None else r1)*q],np.eye(3))
    def box(s,m,c,h,r=.5,k=0.,rot=(0,0,0),cut=False):
        q=s._k(); s._add(12 if cut else 2,m,k,s._pt(c),[x*q for x in h],[r*q],(s.M[:3,:3]/q@rotm(*rot)).T)
    def ring(s,m,c,R,r,k=0.,rot=(0,0,0)):
        q=s._k(); s._add(3,m,k,s._pt(c),[0,0,0],[R*q,r*q],(s.M[:3,:3]/q@rotm(*rot)).T)
    def tube(s,m,pts,r0,r1,k=1.):
        n=len(pts)-1
        for i in range(n): s.cone(m,pts[i],pts[i+1],r0+(r1-r0)*i/n,r0+(r1-r0)*(i+1)/n,k)
    def eye(s,c,r,look=(0,0),open=1.,low=0.,brow=0.,pupil=.5,lid=None,iris='#10122e',white='#f4fbff',hi=True,style='round'):
        """eyeball seated in 3D; open 0..1 upper lid, low 0..1 lower lid (happy squint), brow = slant"""
        n=f'_eye{len(s.eyes)}'; s.mat(n,'#8fa5c8 #f4fbff'); s.group(); rr=(r,r,r) if np.isscalar(r) else r; s.ball(n,c,rr)
        s.eyes.append(dict(mat=s.names[n],look=look,open=open,low=low,brow=brow,pupil=pupil,lid=lid,iris=hx(iris),white=hx(white),hi=hi,style=style))
    def mouth(s,c,kind,ink='#1a0b24',fill='#5c1734',tongue='#e8577e',w=1): s.mouths.append((s._pt(c),kind,hx(ink),hx(fill),hx(tongue),w))
    def spark(s,c,size,phase=0,cols=('#fff3c2','#ffd766','#f56a2c')): s.fx.append((s._pt(c),size,phase,[hx(x) for x in cols]))
class _T:
    def __init__(s,m,M): s.m,s.N=m,M
    def __enter__(s): s.old=s.m.M; s.m.M=s.old@s.N; return s.m
    def __exit__(s,*a): s.m.M=s.old
MOUTHS={ # k ink, f fill, t tongue, w white
 'smile':['k......k','.k....k.','..kkkk..'],'smile_s':['k....k','.k..k.','..kk..'],'open':['kkkkkkkk','kwwwwwwk','kffffffk','.kfttfk.','..kkkk..'],
 'open_b':['.kkkkkkkk.','kwwwwwwwwk','kffffffffk','kffttttffk','.kfttttfk.','..kkkkkk..'],'o':['.kkk.','kfffk','kfffk','kfffk','.kkk.'],'o_s':['.kk.','kffk','.kk.'],
 'wavy':['.kk..kk..','k..kk..kk'],'wavy2':['kk..kk..k','..kk..kk.'],'grit':['kkkkkkkkk','kwwkwwkwk','kwwkwwkwk','kkkkkkkkk'],'frown':['..kkkk..','.k....k.','k......k'],'flat':['kkkkkk'],'flat_s':['kkkk'],
 'scream':['..kkkk..','.kffffk.','kffffffk','kffffffk','kffttffk','.kttttk.','..kkkk..'],'chew':['.kkkk.','k....k'],'smirk':['.....k','.kkkk.'],'cat':['k..kk..k','.kk..kk.'],'wail':['..kkkkk..','.kfffffk.','kffffftfk','kffttttfk','kkkkkkkkk']}
BAY=np.array([[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]],np.float32)/16-.47
def draw(m,W=88,H=88,ax=44,ay=76,S=4,pitch=.30,yaw=0.,light=(-.45,.8,.62),outline=True,dither=.10,contrast=1.):
    P=np.array(m.p,np.float32); lib.load(P.ctypes.data_as(F),len(P)); buf=np.zeros((H*S,W*S,10),np.float32); L=np.array(light,np.float32)
    lib.render(W,H,S,*[ctypes.c_float(x) for x in (ax,ay,pitch,yaw)],L.ctypes.data_as(F),buf.ctypes.data_as(F))
    hit=buf[...,6]>=0; pi=np.clip(buf[...,6],0,None).astype(int); mid=P[pi,2].astype(int); gid=P[pi,1].astype(int); n=buf[...,1:4]; Lv=L/np.linalg.norm(L)
    dif=np.clip(n@Lv,0,1)*(.35+.65*np.clip(buf[...,5],0,1)); amb=.5+.5*n[...,1]; shade=(.07+.58*dif+.24*amb)*(.42+.58*buf[...,4])
    hv=Lv+np.array([0,0,1]); hv/=np.linalg.norm(hv); sp=np.clip(n@hv,0,1)
    emi=np.zeros(shade.shape,np.float32); lo=buf[...,7:10]
    for i,mt in enumerate(m.mats):
        k=(mid==i)&hit
        if not k.any(): continue
        if mt.lift: shade[k]+=mt.lift
        if mt.spec: shade[k]+=mt.spec*np.clip((sp[k]-.965)*40,0,1)
        if mt.soft: shade[k]=shade[k]*(1-mt.soft)+mt.soft*(.35+.5*(1-n[k][:,2])) # jelly: brighter at the edge
        if mt.pat:
            r=mt.pat(lo[k],n[k],pi[k],P); new,off=r if isinstance(r,tuple) else (r,None)
            if new is not None: q=mid[k]; q=np.where(new>=0,new,q); mid[k]=q
            if off is not None: shade[k]+=off
    emv=np.array([mt.emi for mt in m.mats],np.float32)
    # vote per art pixel
    def cells(a): return a.reshape(H,S,W,S,*a.shape[2:]).swapaxes(1,2).reshape(H,W,S*S,*a.shape[2:])
    c_hit,c_mid,c_sh,c_n,c_d,c_g=cells(hit),cells(mid),cells(shade),cells(n),cells(buf[...,0]),cells(gid)
    cov=c_hit.mean(2); solid=cov>=.5; nm=len(m.mats); cnt=np.stack([((c_mid==i)&c_hit).sum(2) for i in range(nm)],2)
    pref=np.array([1.25 if mt.emi>0 else 1. for mt in m.mats]); mm=(cnt*pref).argmax(2); sel=(c_mid==mm[...,None])&c_hit; w=np.maximum(sel.sum(2),1)
    sh=(c_sh*sel).sum(2)/w; nn=(c_n*sel[...,None]).sum(2)/w[...,None]; dd=np.where(solid,(c_d*sel).sum(2)/w,-99.); gg=np.where(solid,np.max(np.where(sel,c_g,-1),2),-1)
    sh=(sh-.5)*contrast+.5
    # ink between overlapping parts: the part behind gets darker next to an edge
    dark=np.zeros((H,W),np.float32); lite=np.zeros((H,W),np.float32)
    for dy,dx,wt in ((0,1,1),(0,-1,1),(1,0,.8),(-1,0,1.)):
        od=np.roll(dd,(dy,dx),(0,1)); og=np.roll(gg,(dy,dx),(0,1)); os_=np.roll(solid,(dy,dx),(0,1))
        dark=np.maximum(dark,np.where(solid&os_&(od-dd>1.6)&(og!=gg),wt,0)); dark=np.maximum(dark,np.where(solid&os_&(od-dd>4.),wt*.9,0))
    out=np.zeros((H,W,4),np.float32); em=np.zeros((H,W,4),np.float32); by=np.tile(BAY,(H//4+1,W//4+1))[:H,:W]; idx=np.zeros((H,W),int)
    up=~np.roll(solid,1,0); rt=~np.roll(solid,-1,1); lf=~np.roll(solid,1,1)
    for i,mt in enumerate(m.mats):
        k=solid&(mm==i)
        if not k.any(): continue
        K=len(mt.r); s=sh[k]+by[k]*dither/1.; s=s-.26*dark[k]+mt.rim*.30*(rt[k]&(nn[k][:,1]>-.3))
        q=np.clip((s*K).astype(int),0,K-1); out[k,:3]=mt.r[q]; out[k,3]=255
        if emv[i]>0: em[k,:3]=mt.r[q]*emv[i]; em[k,3]=255
    # eyes
    for e in m.eyes: _eye(e,solid&(mm==e['mat']),out,em)
    cp,sp_=math.cos(pitch),math.sin(pitch); cy,sy=math.cos(yaw),math.sin(yaw)
    def proj(p): x=p[0]*cy-p[2]*sy; z=p[0]*sy+p[2]*cy; return ax+x, ay-(p[1]*cp-z*sp_), p[1]*sp_+z*cp
    for (p,kind,ink,fill,tg,w_) in m.mouths:
        x,y,z=proj(p); g=MOUTHS[kind]; x0=int(round(x-len(g[0])/2)); y0=int(round(y-len(g)/2))
        for j,row in enumerate(g):
            for i,ch in enumerate(row):
                X,Y=x0+i,y0+j
                if ch!='.' and 0<=X<W and 0<=Y<H and solid[Y,X] and dd[Y,X]<z+4: out[Y,X,:3]={'k':ink,'f':fill,'t':tg,'w':hx('#f4fbff')}[ch]
    if outline: # ink the silhouette with a very dark version of the neighbouring colour
        base=out[...,3]>0; acc=np.zeros((H,W,3),np.float32); c=np.zeros((H,W),np.float32)
        for dy,dx in ((0,1),(0,-1),(1,0),(-1,0)):
            s=np.roll(base,(dy,dx),(0,1)); acc+=np.roll(out[...,:3],(dy,dx),(0,1))*s[...,None]; c+=s
        k=(~base)&(c>0); col=acc[k]/c[k][:,None]; out[k,:3]=col*.16+INK*.84; out[k,3]=255
    for (p,size,ph,cols) in m.fx: _spark(proj(p),size,ph,cols,out,em)
    nrm=np.zeros((H,W,4),np.uint8); nrm[...,0]=np.clip(nn[...,0]*127+128,0,255); nrm[...,1]=np.clip(nn[...,1]*127+128,0,255); nrm[...,2]=np.clip(nn[...,2]*127+128,0,255); nrm[...,3]=np.where(solid,255,0)
    return out.clip(0,255).astype(np.uint8),nrm,em.clip(0,255).astype(np.uint8)
def _eye(e,mask,out,em):
    ys,xs=np.nonzero(mask)
    if len(ys)<4: return
    x0,x1,y0,y1=xs.min(),xs.max(),ys.min(),ys.max(); w,h=x1-x0+1,y1-y0+1; cx=(x0+x1)/2; cy=(y0+y1)/2
    lid=ramp(e['lid']) if e['lid'] else ramp('#2a1840 #5a3aa6'); ink=INK
    out[mask,:3]=e['white']; bot=mask&~np.roll(mask,-1,0); out[bot,:3]=e['white']*.72+hx('#5a7fc0')*.28
    top=mask&~np.roll(mask,1,0); 
    if e['style']=='dead':
        for y,x in zip(ys,xs):
            a,b=abs(x-cx),abs(y-cy)
            out[y,x,:3]=ink if abs(a-b)<.8 and a<=min(w,h)/2-.5 else lid[-1]*.8
        return
    pw=max(2,round(w*e['pupil'])); ph=max(2,round(h*e['pupil']*1.12)); lx,ly=e['look']
    px=int(round(x0+(w-pw)/2+lx*(w-pw)/2*.9)); py=int(round(y0+(h-ph)/2-ly*(h-ph)/2*.9))
    for j in range(ph):
        for i in range(pw):
            if pw>3 and ph>3 and (i in(0,pw-1)) and (j in(0,ph-1)): continue
            X,Y=px+i,py+j
            if 0<=Y<mask.shape[0] and 0<=X<mask.shape[1] and mask[Y,X]: out[Y,X,:3]=e['iris'] if not (j==ph-1 and pw>3) else e['iris']*.6+hx('#4a6ad0')*.4
    if e['hi']:
        for (i,j) in ((0,0),(1,0),(0,1)) if pw>=5 else ((0,0),):
            X,Y=px+i+(1 if pw>=4 else 0),py+j+(1 if ph>=5 else 0)
            if 0<=Y<mask.shape[0] and 0<=X<mask.shape[1] and mask[Y,X]: out[Y,X,:3]=255
    out[top,:3]=out[top,:3]*.45+hx('#27407a')*.55
    cut=(1-e['open'])*h
    for y,x in zip(ys,xs):
        edge=cut+e['brow']*(x-cx)/max(w,1)*h*.6; d=(y-y0)-edge
        if e['open']<.12: d2=(y-cy)-(1.2 if abs(x-cx)<w*.3 else .2); out[y,x,:3]=ink if abs(d2)<.55 else lid[-1] if d2<0 else lid[-2]
        elif d<-1: out[y,x,:3]=lid[-1]
        elif d<0 and (cut>.5 or e['brow']): out[y,x,:3]=ink
        if e['low']>0:
            b=(y1-y)-(e['low']*h-((x-cx)/max(w/2,1))**2*h*.32)
            if b<0: out[y,x,:3]=lid[-2] if b<-1 else ink
SP=[['..o..','..y..','oywyo','..y..','..o..'],['o...o','.y.y.','..w..','.y.y.','o...o'],['...o...','...y...','..yw...','oywwwyo','...wy..','...y...','...o...'],['..o....','o..y..o','.yywyy.','..www..','.yywyy.','o..y..o','....o..']]
def _spark(p,size,ph,cols,out,em):
    g=SP[(ph%2)+(2 if size>1 else 0)]; x0=int(round(p[0]-len(g[0])/2)); y0=int(round(p[1]-len(g)/2))
    for j,row in enumerate(g):
        for i,ch in enumerate(row):
            X,Y=x0+i,y0+j
            if ch!='.' and 0<=X<out.shape[1] and 0<=Y<out.shape[0]: c=cols['wyo'.index(ch)]; out[Y,X]=(*c,255); em[Y,X]=(*c,255)
def montage(frames,scale=3,bg='#12295f',cols=8):
    from PIL import Image
    h,w=frames[0].shape[:2]; r=(len(frames)+cols-1)//cols; I=Image.new('RGB',(w*min(cols,len(frames)),h*r),bg)
    for i,f in enumerate(frames): im=Image.fromarray(f); I.paste(im,((i%cols)*w,i//cols*h),im)
    return I.resize((I.width*scale,I.height*scale),0)
