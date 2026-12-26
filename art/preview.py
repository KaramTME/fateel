import sys,time;sys.path[:0]=[__file__.rsplit('/',1)[0]+'/engine',__file__.rsplit('/',1)[0]+'/creatures']
import importlib,sprite
mod=importlib.import_module(sys.argv[1]);names=sys.argv[2].split(',');fr=[];t0=time.time()
for n in names:
    for mood,t in (('idle',.1),('typing',.3),('scared',.2),('happy',.25),('hurt',.2),('win',.72),('out',.3),('idle',.86)): fr.append(sprite.draw(getattr(mod,n)(__import__('pose').Pose(mood,t)))[0])
print((time.time()-t0)/len(fr));sprite.montage(fr,3 if len(names)<4 else 3).save(sys.argv[3] if len(sys.argv)>3 else '/tmp/cr.png')
