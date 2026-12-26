const HEAD = `#version 300 es
precision highp float; precision highp int;
`;
const COMMON = `
uniform vec4 uRes;      // width, height, horizon row, time
uniform vec4 uAmb;      // ambient level, caustic level, flash, bio glow
uniform vec4 uLP[4];    // lights: screen x, screen y, depth, radius
uniform vec4 uLC[4];    // rgb, strength
uniform vec4 uWave;     // bioluminescent wave: centre x, y, radius, strength
uniform vec4 uWaveC;
uniform vec4 uSpot;     // x, y, radius, strength
uniform vec4 uRing;     // ring centre and radii
uniform sampler2D uCaus;
float bayer(ivec2 p){ int x=p.x&3,y=p.y&3; int a=(x^y)&1, b=y&1, c=((x>>1)^(y>>1))&1, d=(y>>1)&1; return (float(a*8+b*4+c*2+d)+.5)/16.; }
float floorY(float v){ float e=exp(-v/70.); return -99.01*(log(e)-16.*log(1.-.8*e)+15.*log(1.-.75*e)-log(1.)+16.*log(.2)-15.*log(.25)); }
float floorS(float v){ return 1.-.8*exp(-v/70.); }
float caustic(vec2 g){ float t=uRes.w; vec2 a=g*vec2(.0052,.0058)+vec2(t*.0105,t*.006), b=g.yx*vec2(.0061,.0049)+vec2(-t*.0085,t*.0092);
  return min(texture(uCaus,a).r, texture(uCaus,b).r)*1.7; }
float dapple(vec2 g){ float t=uRes.w; return texture(uCaus,g*.00063+vec2(t*.0016,-t*.0011),3.).r; }
vec3 lights(vec3 p, vec3 n, float wrap){ vec3 s=vec3(0); for(int i=0;i<4;i++){ if(uLC[i].a<=.001) continue; vec3 L=uLP[i].xyz-p; float d=length(L); float a=max(0.,1.-d/uLP[i].w); a=a*a*(1.+1.6*a);
  s+=uLC[i].rgb*uLC[i].a*a*max(0.,(dot(n,L/max(d,.01))+wrap)/(1.+wrap)); } return s; }
float wave(vec2 p){ float d=abs(length((p-uWave.xy)*vec2(1.,1.45))-uWave.z); return uWave.w*exp(-d*d/(700.+uWave.w*900.)); }
vec3 lift(vec3 c){ float m=max(c.r,max(c.g,c.b)); return c/(m+.16); }
// warm light on blue silt would turn grey: let most of it bounce off brightness alone
vec3 bounce(vec3 c, float keep){ float m=dot(c,vec3(.25,.5,.25)); return mix(vec3(m/(m+.13))*1.02,lift(c),keep); }
vec3 fogCol(float v){ return mix(vec3(.034,.115,.265),vec3(.02,.06,.16),clamp(v/260.,0.,1.)); }
`;

export const FULL_VERT = HEAD + `in vec2 aQ; uniform vec4 uFlip; void main(){ vec2 p=aQ*2.-1.; gl_Position=vec4(p.x,p.y*uFlip.x,0.,1.); }`;

/** Water, light from above and the sea floor. alpha = 1 - glow */
export const BACK_FRAG = HEAD + COMMON + `
uniform sampler2D uFloor, uFloorN; uniform vec4 uPl[12]; uniform vec4 uPl2[12]; out vec4 o;
void main(){
  vec2 px=floor(gl_FragCoord.xy)+.5; float v=px.y-uRes.z; float bx=bayer(ivec2(px)); vec3 c; float glow=0.;
  if(v<0.){
    float t=clamp(px.y/uRes.z,0.,1.); c=mix(vec3(.030,.085,.21),vec3(.075,.225,.43),t*t);
    float cx=(px.x-uRes.x*.46)/uRes.x; c+=vec3(.05,.15,.2)*exp(-cx*cx*9.)*(1.-t*.55);
    c*=.86+.3*texture(uCaus,vec2(px.x*.0016+uRes.w*.002,px.y*.0009),4.).r; c*=.75+.35*uAmb.x; c*=mix(.5,1.,smoothstep(.0,.85,t)); c=mix(c,fogCol(0.),smoothstep(.55,1.,t));
  } else {
    int fv=int(v); if(fv>527) fv=1055-fv; ivec2 tx=ivec2(int(px.x-floor(uRes.x*.5))+480,fv); vec3 alb=texelFetch(uFloor,clamp(tx,ivec2(0),ivec2(959,527)),0).rgb; vec4 nn=texelFetch(uFloorN,clamp(tx,ivec2(0),ivec2(959,527)),0);
    vec3 n; n.xy=nn.xy*2.-1.; n.z=sqrt(max(.05,1.-dot(n.xy,n.xy)));
    float s=floorS(v); vec2 g=vec2((px.x-uRes.x*.5)/s,floorY(v)); float up=clamp((n.y+n.z)*.707,0.,1.);
    float ca=caustic(g)*up, da=smoothstep(.16,.50,dapple(g));
    float mid=1.-.42*(1.-smoothstep(.55,1.25,length((px-uSpot.xy*0.-uRing.xy)/max(uRing.zw,vec2(1.)))));
    float amb=(.34+.38*da)*uAmb.x*mid; vec3 base=alb*vec3(.80,.86,1.14); 
    c=base*(amb+uAmb.y*mid*ca*(.4+.95*da)); c+=lift(base)*vec3(.10,.30,.36)*uAmb.y*mid*mid*ca*ca*(.12+.42*da);
    // contact shade and the Wick's moving shadows behind the columns
    float sh=1.; vec3 L0=uLP[0].xyz; vec2 lg=vec2(L0.x,(L0.y+L0.z)*.5); float lh=(L0.z-L0.y)*.5; vec2 q0=vec2(px.x,px.y);
    float occ=1.;
    for(int i=0;i<12;i++){ vec4 q=uPl[i]; if(q.z<=0.) continue; vec2 d=(q0-q.xy)*vec2(1.,1.36); float r=length(d+vec2(-3.,-4.)); occ*=1.-.62*(1.-smoothstep(q.z*.86,q.z*1.42,r));
      vec2 a=(q0-q.xy)*vec2(1.,1.414), b=(lg-q.xy)*vec2(1.,1.414); float k=clamp(uPl2[i].x/max(lh,1.),0.,1.); b=mix(a,b,k); vec2 ab=b-a; float h=clamp(-dot(a,ab)/max(dot(ab,ab),.01),0.,1.); sh*=smoothstep(q.z*.72,q.z*1.08,length(a+ab*h)); }
    c*=occ; vec3 P=vec3(px,px.y); vec3 N=vec3(n.x,-n.y,n.z); 
    vec3 l0=vec3(0); { vec3 L=uLP[0].xyz-P; float d=length(L); float a=max(0.,1.-d/uLP[0].w); a=a*a*(1.+1.6*a); l0=uLC[0].rgb*uLC[0].a*a*max(0.,(dot(N,L/max(d,.01))+.12)/1.12); }
    vec3 ls=lights(P,N,.12); ls+=l0*(sh-1.); c*=mix(vec3(1.),vec3(.85,.42,.26),clamp((ls.r-ls.b)*1.7,0.,1.)); float wm=clamp((ls.r-ls.b)*2.,0.,1.); c+=bounce(base,.16)*ls*mix(vec3(1.),vec3(1.12,.66,.34),wm)*mix(.4,1.,occ); 
    if(nn.b>.5){ float pu=.55+.45*sin(uRes.w*1.3+g.x*.05+g.y*.07); c=alb*(.35+.65*pu); glow=.5*pu; }
    float w=wave(px); c+=lift(base)*uWaveC.rgb*w*(.25+ca*1.1); glow=max(glow,w*ca*.7);
    float sp=uSpot.w*(1.-smoothstep(uSpot.z*.75,uSpot.z,length((px-uSpot.xy)*vec2(1.,1.5)))); c+=base*sp*.75;
    float f=exp(-(v+4.*texture(uCaus,vec2(px.x*.011,.2),2.).r)/40.); c=mix(c,fogCol(0.),f); c=mix(c,c*vec3(.72,.82,1.),smoothstep(120.,480.,v)*.5);
  }
  float fr=length((px-uLP[1].xy)*vec2(1.,1.3)); c+=uAmb.z*(vec3(.9,.42,.12)*exp(-fr/70.)+vec3(.10,.06,.03)); o=vec4(c,1.-glow);
}`;

/** One instanced quad per sprite; everything shares this shader. */
export const SPRITE_VERT = HEAD + `
in vec2 aQ; in vec4 i0,i1,i2,i3,i4,i5; uniform vec4 uRes; out vec2 vUV; out vec2 vP; flat out vec4 v1,v2,v3,v4,v5;
void main(){ vec2 pad=vec2(ceil(abs(i5.x)),0.); vec2 q=mix(-pad,i0.zw+pad,aQ); vP=i0.xy+q; vUV=q/i0.zw; v1=i1; v2=i2; v3=i3; v4=i4; v5=i5; vec2 c=vP/uRes.xy*2.-1.; gl_Position=vec4(c,0.,1.); }`;
export const SPRITE_FRAG = HEAD + COMMON + `
in vec2 vUV; in vec2 vP; flat in vec4 v1,v2,v3,v4,v5; uniform sampler2D uA0,uN0,uE0,uA1,uN1,uE1; out vec4 o;
// v1 = texel rect, v2 = sheet, base row, light mode, flip, v3 = tint + opacity, v4 = desaturate, emissive gain, flash, ambient gain, v5 = sway amount, phase, speed, bio
void main(){
  vec2 px=floor(gl_FragCoord.xy); vec2 uv=vUV; if(v5.x!=0.){ float h=1.-uv.y; float s=v5.x*pow(clamp(h,0.,1.),1.4)*sin(uRes.w*v5.z+v5.y-h*3.1)+v5.x*.35*h*sin(uRes.w*v5.z*1.7+v5.y*2.-h*7.); uv.x-=floor(s+.5)/v1.z; }
  if(uv.x<0.||uv.x>=1.||uv.y<0.||uv.y>=1.) discard; if(v2.w>.5) uv.x=1.-uv.x-1e-4;
  float by=bayer(ivec2(px)); if(v3.a<by) discard;
  ivec2 t=ivec2(v1.xy+floor(uv*v1.zw)); vec4 a; vec4 nn; vec3 e;
  if(v2.x<.5){ a=texelFetch(uA0,t,0); nn=texelFetch(uN0,t,0); e=texelFetch(uE0,t,0).rgb; } else { a=texelFetch(uA1,t,0); nn=texelFetch(uN1,t,0); vec4 ee=texelFetch(uE1,t,0); e=ee.rgb*ee.a; }
  if(a.a<.5) discard; vec3 b=a.rgb; float g=dot(b,vec3(.3,.55,.15)); b=mix(b,vec3(g*.8,g*.95,g*1.15),v4.x)*v3.rgb; vec3 c; float glow=max(e.r,max(e.g,e.b))*min(1.,v4.y);
  vec3 n; n.xy=nn.xy*2.-1.; n.z=sqrt(max(.05,1.-dot(n.xy,n.xy))); if(v2.w>.5) n.x=-n.x; vec2 P2=px+.5; float ground=v2.y;
  if(v2.z>1.5){ c=b*(v2.z>2.5?1.:uAmb.x)+e*(v4.y-1.)*step(1.,v4.y); if(v4.w<0.){ float q=clamp(P2.y/uRes.z,0.,1.2); c*=mix(.62,1.,smoothstep(0.,.8,q)); c=mix(c,fogCol(0.),clamp(-v4.w*smoothstep(.45,1.02,q),0.,1.)); } }
  else { vec3 P=vec3(P2,v2.z<.5?ground*2.-P2.y:P2.y); vec3 N=vec3(n.x,-n.y,n.z); float up=clamp((n.y+n.z)*.707,0.,1.);
    float vv=max(1.,ground-uRes.z); vec2 gp=vec2((P2.x-uRes.x*.5)/floorS(vv),floorY(vv)+(ground-P2.y)*.4); float ca=caustic(gp)*up, da=smoothstep(.22,.42,dapple(gp));
    c=b*((.42+.36*da)*uAmb.x*v4.w+uAmb.y*ca*(.3+.7*da)*v4.w); c+=lift(b)*vec3(.09,.26,.32)*uAmb.y*ca*ca*.5*v4.w; c+=bounce(b,.72)*lights(P,N,.22)*(.35+.65*v4.w); if(v4.w<.7){ float rim=clamp(up*.8+(1.-n.z)*.7-.25+n.x*-.35,0.,1.); c+=vec3(.035,.17,.36)*rim*rim*.75*uAmb.x; }
    float w=wave(vec2(P2.x,ground))*(.35+abs(v5.w)); c+=lift(b)*uWaveC.rgb*w; glow=max(glow,w*abs(v5.w)*.8);
    float sp=uSpot.w*(1.-smoothstep(uSpot.z*.8,uSpot.z,length((vec2(P2.x,ground)-uSpot.xy)*vec2(1.,1.5)))); c+=b*sp*.6;
    if(v5.w<0.){ // creatures are painted already: keep their colours, add only a breath of the world's light
      vec3 k=-log(1.-min(b,vec3(.995))*.7769)/1.5; vec3 l=lights(P,N,.75); c=k*(mix(1.,uAmb.x,.35)*v4.w+.10*ca*uAmb.y)+k*l*.55+l*pow(1.-n.z,2.)*.22+vec3(.02,.10,.16)*pow(1.-n.z,2.)*up+lift(b)*uWaveC.rgb*w*.6; }
    c=mix(c,fogCol(0.),exp(-vv/46.)*(v5.w<0.?.06:.8)); c=mix(c,e*v4.y,step(.02,glow)*step(w*abs(v5.w)*.8,glow-.001)); }
  c=mix(c,vec3(1.,.97,.86),v4.z); if(v2.z<.5) c+=uAmb.z*vec3(.5,.24,.08)*exp(-length(P2-uLP[1].xy)/80.); o=vec4(c,1.-clamp(glow,0.,1.));
}`;

/** soft contact shadows, blended before the palette pass */
export const SHADOW_FRAG = HEAD + `in vec2 vUV; in vec2 vP; flat in vec4 v1,v2,v3,v4,v5; out vec4 o; void main(){ vec2 d=vUV*2.-1.; float a=(1.-smoothstep(v1.x,1.,length(d)))*v3.a; o=vec4(v3.rgb*a,a); }`;

export const BLOOM_FRAG = HEAD + `uniform sampler2D uSrc; uniform vec4 uDir; out vec4 o;
void main(){ vec2 uv=gl_FragCoord.xy*uDir.xy; vec3 s=vec3(0); if(uDir.w>.5){ for(int y=0;y<4;y++) for(int x=0;x<4;x++){ vec4 c=texelFetch(uSrc,ivec2(floor(gl_FragCoord.xy))*4+ivec2(x,y),0); s+=c.rgb*(1.-c.a); } s/=16.; }
 else { float w[5]=float[5](.227,.194,.121,.054,.016); s=texture(uSrc,uv).rgb*w[0]; vec2 d=uDir.z>.5?vec2(uDir.x,0.):vec2(0.,uDir.y); for(int i=1;i<5;i++) s+=(texture(uSrc,uv+d*float(i)).rgb+texture(uSrc,uv-d*float(i)).rgb)*w[i]; }
 o=vec4(s,1.); }`;

/** palette, dithering, light shafts, shockwave, scanlines */
export const FINAL_FRAG = HEAD + `
uniform sampler2D uScene,uOld,uBloom,uLut,uCaus; uniform vec4 uRes,uOut,uShock,uPost,uOldS,uSpot,uCalm; out vec4 o;
float bayer(ivec2 p){ int x=p.x&3,y=p.y&3; int a=(x^y)&1, b=y&1, c=((x>>1)^(y>>1))&1, d=(y>>1)&1; return (float(a*8+b*4+c*2+d)+.5)/16.; }
// uOut: device px per art px, scanline strength, bloom, chroma. uPost: shaft strength, old mix, dither, vignette
vec3 scene(ivec2 p){ ivec2 m=ivec2(uRes.xy)-1; return texelFetch(uScene,clamp(p,ivec2(0),m),0).rgb; }
void main(){
  vec2 dv=vec2(gl_FragCoord.x,uRes.y*uOut.x-gl_FragCoord.y); vec2 cell=floor(dv/uOut.x); vec2 px=cell+.5; ivec2 ip=ivec2(cell); float by=bayer(ip);
  vec2 off=vec2(0); if(uShock.w>.001){ vec2 d=(px-uShock.xy)*vec2(1.,1.3); float r=length(d), k=r-uShock.z; off=normalize(d+.001)*exp(-k*k/180.)*uShock.w*9.; }
  ivec2 q=ivec2(floor(px-off)); vec3 c=scene(q); if(uOut.w>.05){ int s=int(ceil(uOut.w)); c.r=scene(q+ivec2(s,0)).r; c.b=scene(q-ivec2(s,0)).b; }
  if(uPost.y>.001 && by<uPost.y) c=texelFetch(uOld,ivec2(clamp(floor(px*uOldS.xy),vec2(0),uOldS.zw-1.)),0).rgb;
  c+=texture(uBloom,px/uRes.xy).rgb*uOut.z;
  // shafts lean with the light and break up slowly
  float t=uRes.w; float lean=px.x+px.y*.46; float b1=texture(uCaus,vec2(lean*.00135+t*.0011,.31+t*.0007),2.).r, b2=texture(uCaus,vec2(lean*.0036-t*.0016,.73),1.).r; float sh=smoothstep(.2,.5,b1)*(.45+.75*b2);
  float fall=exp(-px.y/(uRes.y*.40))*mix(.42,1.,smoothstep(.04,.24,px.y/uRes.y)); float inr=1.-smoothstep(.6,1.35,length((px-uCalm.xy)/uCalm.zw)); c+=vec3(.10,.27,.36)*sh*fall*uPost.x*(1.-.65*inr);
  if(uShock.w>.001){ float k=length((px-uShock.xy)*vec2(1.,1.3))-uShock.z; c+=vec3(.75,.42,.18)*(step(abs(k),1.6)+.5*step(abs(k+5.),1.1)*step(.4,by)+.35*exp(-k*k/60.))*uShock.w*uShock.w*.8; }
  float sx=px.x-uSpot.x-(uSpot.y-px.y)*.1, cone=uSpot.z*(.35+.65*clamp(px.y/max(uSpot.y,1.),0.,1.)); float inn=uSpot.w*(1.-smoothstep(cone*.72,cone,abs(sx)))*step(px.y,uSpot.y+uSpot.z*.5); float air=1.-smoothstep(uSpot.y-120.,uSpot.y-46.,px.y); c+=c*inn*.22+vec3(.10,.19,.22)*inn*(.18+.82*air);
  vec2 u=px/uRes.xy-.5; float vg=1.-uPost.w*smoothstep(.28,.86,length(u*vec2(1.08,1.))); c*=vg;
  c=clamp(c,0.,1.); c=1.-exp(-c*1.5); c/=1.-exp(-1.5); c+=(by-.5)*uPost.z*(.35+.65*smoothstep(.0,.25,max(c.r,max(c.g,c.b)))); c=clamp(c,0.,.999);
  vec3 i=floor(c*32.); c=texelFetch(uLut,ivec2(int(i.r)+int(i.b)*32,int(i.g)),0).rgb;
  float ln=mod(dv.y,uOut.x); float s1=uOut.x>1.5?(ln<1.?1.-uOut.y:(ln>uOut.x-1.01?1.+uOut.y*.25:1.)):1.; c*=s1; 
  if(uOut.x>2.5){ float m=mod(dv.x,3.); c*=1.+uOut.y*.28*vec3(m<1.?1.:-.5,m>=1.&&m<2.?1.:-.5,m>=2.?1.:-.5); }
  o=vec4(c,1.);
}`;
