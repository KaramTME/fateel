"""python3 art/build.py [name ...]  -> client/public/art/atlas.{json,webp} + _n, _e. Frames are cached in /tmp/art-cache."""
import sys,os,json,hashlib,numpy as np
from PIL import Image
R=os.path.dirname(os.path.abspath(__file__)); sys.path[:0]=[R+'/engine',R+'/creatures']
import sprite; from pose import Pose
LEN=dict(idle=14,typing=10,scared=8,happy=10,hurt=8,out=8,win=14); FPS=dict(idle=9,typing=10,scared=14,happy=14,hurt=12,out=6,win=15)
WHERE=dict(crab='a',octopus='a',isopod='a',turtle='a',seahorse='b',jelly='b',nautilus='b',slug='b',manta='c',eel='c',lobster='c',hammerhead='c')
def key(*f): return hashlib.md5(b''.join(open(x,'rb').read() for x in f)).hexdigest()[:10]
eng=[R+'/engine/sdf.c',R+'/engine/sprite.py',R+'/creatures/pose.py']; os.makedirs('/tmp/art-cache',exist_ok=True)
def frames(name,mod,fn):
    k=f'/tmp/art-cache/{name.replace("/","_")}-{key(*eng,R+f"/creatures/{mod}.py")}.npz'
    if os.path.exists(k): return np.load(k)['f']
    f=np.stack(fn()); np.savez_compressed(k,f=f); return f
def main():
    items=[]
    for n,mod in WHERE.items():
        if not os.path.exists(R+f'/creatures/{mod}.py'): continue
        M=__import__(mod)
        if not hasattr(M,n): continue
        for md,c in LEN.items(): items.append((f'{n}/{md}',FPS[md],md!='hurt',44,76,frames(f'{n}/{md}',mod,lambda:[np.stack(sprite.draw(getattr(M,n)(Pose(md,i/c)))) for i in range(c)])))
    if os.path.exists(R+'/creatures/wick.py'):
        import wick
        for a,(c,fps,loop) in wick.ANIMS.items(): items.append((f'wick/{a}',fps,loop,wick.AX,wick.AY,frames(f'wick/{a}','wick',lambda:[np.stack(wick.frame(a,i/c)) for i in range(c)])))
    # trim every frame to the common box of its animation, share duplicates, shelf-pack
    W=2048; cells=[]; anims={}
    for name,fps,loop,ax,ay,f in items:
        al=f[:,0,...,3].max(0)>0; ys,xs=np.nonzero(al); x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1; f=f[:,:,y0:y1,x0:x1]; anims[name]=dict(sheet='creatures',fps=fps,loop=loop,ax=int(ax-x0),ay=int(ay-y0),frames=[None]*len(f))
        for i in range(len(f)): cells.append((f.shape[2],f.shape[3],name,i,f[i]))
    cells.sort(key=lambda c:(-c[0],-c[1])); x=y=h=1; seen={}
    for c in cells:
        b=c[4].tobytes()
        if b in seen: anims[c[2]]['frames'][c[3]]=seen[b]; continue
        if x+c[1]+1>W: x=1; y+=h+1; h=0
        seen[b]=anims[c[2]]['frames'][c[3]]=[x,y,c[1],c[0]]; h=max(h,c[0]); x+=c[1]+1
    H=y+h+1; S=np.zeros((3,H,W,4),np.uint8)
    for c in cells: X,Y,w,hh=anims[c[2]]['frames'][c[3]]; S[:,Y:Y+hh,X:X+w]=c[4]
    out=R+'/../client/public/art/'; os.makedirs(out,exist_ok=True)
    for i,s in enumerate(('','_n','_e')):
        im=Image.fromarray(S[i])
        if s!='_n': im=im.quantize(256,method=Image.Quantize.FASTOCTREE,dither=0)
        else: S[i][...,:3]=(S[i][...,:3]//16)*16+8; im=Image.fromarray(S[i]).quantize(200,method=Image.Quantize.FASTOCTREE,dither=0)
        im.convert('RGBA').save(out+f'atlas{s}.webp',lossless=True,quality=100,method=6)
    json.dump(dict(sheets=dict(creatures=dict(image='atlas.webp',n='atlas_n.webp',e='atlas_e.webp',w=W,h=H)),anims=anims),open(out+'atlas.json','w'),separators=(',',':'))
    print(W,H,len(cells),'frames',{s:os.path.getsize(out+f'atlas{s}.webp')//1024 for s in('','_n','_e')},'KB')
main()
