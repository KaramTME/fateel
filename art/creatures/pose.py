"""Moods as body numbers, shared by every creature."""
import math
S=lambda t,o=0,n=1: math.sin(2*math.pi*(t*n+o))
class Pose:
    """mood -> body numbers, shared by every creature so they act alike but look nothing alike"""
    def __init__(s,mood,t):
        s.mood,s.t=mood,t; s.bob=1.3*S(t); s.sq=.035*S(t,.2); s.lean=.03*S(t,.1); s.arms=0.; s.open=1.; s.low=0.; s.brow=0.; s.look=(.25*S(t,.0),-.1); s.pupil=.56; s.mouth='smile_s'; s.shake=0.; s.dead=False; s.wave=S(t)
        if mood=='idle':
            if .80<t<.92: s.open=.0 if .83<t<.89 else .45
        elif mood=='typing': s.look=(.15*S(t,0,2),-.95); s.bob=.8*S(t,0,2); s.open=.85; s.mouth='chew' if t%.5<.25 else 'flat_s'; s.arms=.35+.25*S(t,0,2); s.lean=.05*S(t)
        elif mood=='scared': s.shake=1.*(1 if int(t*8)%2 else -1); s.pupil=.30; s.look=(.0,.15); s.bob=-1.2; s.sq=-.07+.02*S(t,0,4); s.arms=.55; s.mouth='wavy' if int(t*8)%2 else 'wavy2'; s.brow=0
        elif mood=='happy': j=abs(math.sin(math.pi*t*2)); s.bob=j*6; s.sq=.10*(j-.35); s.arms=1.; s.low=.52; s.mouth='open'; s.lean=.12*S(t); s.wave=S(t,0,2)
        elif mood=='win': j=abs(math.sin(math.pi*t*2)); s.bob=j*8; s.sq=.13*(j-.35); s.arms=1.15; s.low=.5 if t<.5 else 0; s.mouth='open_b'; s.lean=.18*S(t); s.wave=S(t,0,3); s.pupil=.6
        elif mood=='hurt': d=(1-t); s.shake=2.2*d*S(t,0,4); s.bob=3*d; s.sq=.12*d*S(t,.25,2); s.open=.0 if t<.75 else .5; s.mouth='wail'; s.arms=.9*d+.2; s.lean=-.16*d
        elif mood=='out': s.dead=True; s.bob=.6*S(t); s.sq=-.12+.012*S(t); s.lean=.10; s.arms=-.6; s.mouth='flat'; s.open=.0
    def eyes(s,m,pts,r,lid,**k):
        for i,c in enumerate(pts):
            sg=-1 if c[0]<0 else 1; m.eye(c,r,look=(s.look[0],s.look[1]),open=s.open,low=s.low,brow=(s.brow*sg if s.brow else (.0 if s.mood!='scared' else -.0*sg)),pupil=s.pupil,lid=lid,style='dead' if s.dead else 'round',**k)
