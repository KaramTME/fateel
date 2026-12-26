import sys; from sculpt import *; from PIL import Image
def show(sprites, path, k=3, bg=(18,41,95)):
    W=sum(s.shape[1]+4 for s in sprites); H=max(s.shape[0] for s in sprites); I=Image.new('RGB',(W,H),bg); x=0
    for s in sprites: im=Image.fromarray(s); I.paste(im,(x,H-s.shape[0]),im); x+=s.shape[1]+4
    I.resize((W*k,H*k),0).save(path)
if __name__=='__main__':
    a=[]
    for i in range(3):
        s=Sculpt().add(2,'basalt',(0,0,26),(40,37,16),r0=19,r1=4,seed=10+i,x=.62); a.append(s.draw(104,76,52,44,mossy={'basalt':.25})[0])
    s=Sculpt().add(5,'chim',(0,0,0),(6,0,60),r0=24,r1=8,amp=1.2,freq=.12,seed=4); a.append(s.draw(80,90,40,72)[0])
    s=Sculpt().ball('basalt',(0,0,10),(28,22,20),amp=5,freq=.05,seed=3).ball('basalt',(22,-8,4),(13,11,10),amp=3,freq=.08,seed=5,k=3); a.append(s.draw(96,70,48,44,mossy={'basalt':.3})[0])
    show(a,'/tmp/world/p.png')
