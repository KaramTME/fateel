// Small SDF sculptor for pixel art: primitives in, per-sample buffers out. gcc -O3 -march=native -ffast-math -shared -fPIC
#include <math.h>
#include <string.h>
#include <stdlib.h>
typedef struct{float x,y,z;}V;
static inline V v(float x,float y,float z){V r={x,y,z};return r;}
static inline V sub(V a,V b){return v(a.x-b.x,a.y-b.y,a.z-b.z);} static inline V add(V a,V b){return v(a.x+b.x,a.y+b.y,a.z+b.z);} static inline V mul(V a,float k){return v(a.x*k,a.y*k,a.z*k);}
static inline float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} static inline float len(V a){return sqrtf(dot(a,a));} static inline V nrm(V a){float l=len(a);return mul(a,1.f/(l>1e-6f?l:1e-6f));}
static inline float cl(float x,float a,float b){return x<a?a:x>b?b:x;}
// prim: type, group, mat, k(smooth), a[3], b[3], r[4], R[9]  => 24 floats
// type 0 ellipsoid(a=c, b=radii, R) 1 roundcone(a,b,r0,r1) 2 rounded box(a=c,b=half,r0=round,R) 3 torus(a=c,r0 major,r1 minor,R axis z) ; +10 = carve from its group
typedef struct{int t,g,m;float k;V a,b;float r[4];float R[9];V bc;float br;}P;
static P ps[512];static int np;
static float g_minx,g_maxx,g_miny,g_maxy;
static int ALL[512];void load(const float*f,int n){np=n;for(int i=0;i<n;i++)ALL[i]=i;for(int i=0;i<n;i++){const float*q=f+i*24;P*p=ps+i;p->t=q[0];p->g=q[1];p->m=q[2];p->k=q[3];p->a=v(q[4],q[5],q[6]);p->b=v(q[7],q[8],q[9]);memcpy(p->r,q+10,16);memcpy(p->R,q+14,36);
  int t=p->t%10; if(t==0){p->bc=p->a;p->br=fmaxf(p->b.x,fmaxf(p->b.y,p->b.z));} else if(t==1){p->bc=mul(add(p->a,p->b),.5f);p->br=len(sub(p->a,p->b))*.5f+fmaxf(p->r[0],p->r[1]);} else if(t==2){p->bc=p->a;p->br=len(p->b)+p->r[0];} else {p->bc=p->a;p->br=p->r[0]+p->r[1];}}}
static inline V rot(const float*R,V p){return v(R[0]*p.x+R[1]*p.y+R[2]*p.z,R[3]*p.x+R[4]*p.y+R[5]*p.z,R[6]*p.x+R[7]*p.y+R[8]*p.z);}
static float prim(const P*p,V q){switch(p->t%10){
 case 0:{V l=rot(p->R,sub(q,p->a));V u=v(l.x/p->b.x,l.y/p->b.y,l.z/p->b.z);V w=v(u.x/p->b.x,u.y/p->b.y,u.z/p->b.z);float k0=len(u),k1=len(w);return k1<1e-6f?-fminf(p->b.x,fminf(p->b.y,p->b.z)):k0*(k0-1.f)/k1;}
 case 1:{V ba=sub(p->b,p->a),pa=sub(q,p->a);float l2=dot(ba,ba),rr=p->r[0]-p->r[1],a2=l2-rr*rr,il2=1.f/fmaxf(l2,1e-6f);float y=dot(pa,ba),z=y-l2;V x=sub(mul(pa,l2),mul(ba,y));float x2=dot(x,x),y2=y*y*l2,z2=z*z*l2;float k=(rr>0?1:rr<0?-1:0)*rr*rr*x2;
  if((z>0?1:-1)*a2*z2>k)return sqrtf(x2+z2)*il2-p->r[1]; if((y>0?1:-1)*a2*y2<k)return sqrtf(x2+y2)*il2-p->r[0]; return (sqrtf(x2*a2*il2)+y*rr)*il2-p->r[0];}
 case 2:{V l=rot(p->R,sub(q,p->a));V d=v(fabsf(l.x)-p->b.x,fabsf(l.y)-p->b.y,fabsf(l.z)-p->b.z);V m=v(fmaxf(d.x,0),fmaxf(d.y,0),fmaxf(d.z,0));return len(m)+fminf(fmaxf(d.x,fmaxf(d.y,d.z)),0)-p->r[0];}
 default:{V l=rot(p->R,sub(q,p->a));float a=sqrtf(l.x*l.x+l.y*l.y)-p->r[0];return sqrtf(a*a+l.z*l.z)-p->r[1];}}}
static float fieldl(V q,int*hit,const int*L,int nl){float best=1e9f;int bi=-1;int c=0;while(c<nl){int g=ps[L[c]].g;float d=1e9f;float md=1e9f;int mi=-1;for(;c<nl&&ps[L[c]].g==g;c++){int i=L[c];P*p=ps+i;float lb=len(sub(q,p->bc))-p->br;
   if(p->t>=10){ if(lb>p->k+1.f)continue; float e=-prim(p,q),k=p->k; if(k>0){float h=cl(.5f+.5f*(e-d)/k,0,1);float nd=d+(e-d)*h+k*h*(1-h);if(e>d&&e>-k*.3f){md=-1e9f;mi=i;}d=nd;}else if(e>d){d=e;mi=i;md=-1e9f;} continue;}
   if(lb>d+p->k+.5f)continue; float e=prim(p,q); if(e<md){md=e;mi=i;} float k=p->k; if(k>0&&d<1e8f){float h=cl(.5f+.5f*(d-e)/k,0,1);d=d+(e-d)*h-k*h*(1-h);}else d=fminf(d,e);}
  if(d<best){best=d;bi=mi;}} if(hit)*hit=bi;return best;}
static float field(V q,int*hit){return fieldl(q,hit,ALL,np);}
static V grad(V q){const float e=.12f;float a=field(v(q.x+e,q.y-e,q.z-e),0),b=field(v(q.x-e,q.y-e,q.z+e),0),c=field(v(q.x-e,q.y+e,q.z-e),0),d=field(v(q.x+e,q.y+e,q.z+e),0);return nrm(v(a-b-c+d,-a-b+c+d,-a+b-c+d));}
// out per sample: depth,nx,ny,nz(view space),ao,shadow,prim,lx,ly,lz (local coords)  -> 10 floats
void render(int W,int H,int S,float ax,float ay,float pitch,float yaw,const float*L,float*out){
 float cp=cosf(pitch),sp=sinf(pitch),cy=cosf(yaw),sy=sinf(yaw);V fw=v(-sy*cp,-sp,-cy*cp),up=v(-sy*sp,cp,-cy*sp),rt=v(cy,0,-sy);V Lw=nrm(add(add(mul(rt,L[0]),mul(up,L[1])),mul(fw,-L[2])));
 float qx[512],qy[512],qr[512];for(int i=0;i<np;i++){qx[i]=dot(ps[i].bc,rt);qy[i]=dot(ps[i].bc,up);qr[i]=ps[i].br+ps[i].k*1.2f+.4f;}
 #pragma omp parallel for schedule(dynamic,8)
 for(int j=0;j<H*S;j++)for(int i=0;i<W*S;i++){float*o=out+(j*W*S+i)*10;o[0]=-1e9f;o[6]=-1;float sx=(i+.5f)/S-ax,syy=ay-(j+.5f)/S;int A[512],na=0;for(int z=0;z<np;z++){float X=sx-qx[z],Y=syy-qy[z];if(X*X+Y*Y<qr[z]*qr[z])A[na++]=z;}if(!na)continue;V ro=add(add(mul(rt,sx),mul(up,syy)),mul(fw,-90.f));
  float t=0;int h=-1;int ok=0;for(int s=0;s<110;s++){float d=fieldl(add(ro,mul(fw,t)),0,A,na);if(d<.03f){ok=1;break;}t+=d*.88f;if(t>200)break;} if(!ok)continue;
  V q=add(ro,mul(fw,t));field(q,&h);if(h<0)continue;V n=grad(q);float ao=0,w=1,ws=0;for(int s=1;s<=5;s++){float e=s*1.5f;ao+=w*cl(field(add(q,mul(n,e)),0)/e,0,1);ws+=w;w*=.75f;}ao/=ws;
  float sh=1;float nl=dot(n,Lw);if(nl>0){float tt=1.2f;for(int s=0;s<26&&tt<45;s++){float d=field(add(q,add(mul(Lw,tt),mul(n,.4f))),0);if(d<.05f){sh=0;break;}sh=fminf(sh,7*d/tt);tt+=fmaxf(d,.5f);}}
  o[0]=90-t;o[1]=dot(n,rt);o[2]=dot(n,up);o[3]=-dot(n,fw);o[4]=ao;o[5]=sh;o[6]=h;P*p=ps+h;V l;int ty=p->t%10;
  if(ty==1){V ba=sub(p->b,p->a),pa=sub(q,p->a);float l2=dot(ba,ba);float y=dot(pa,ba)/fmaxf(l2,1e-6f);V x=sub(pa,mul(ba,y));l=v(cl(y,0,1),atan2f(x.z,x.x),x.y);}
  else{l=rot(p->R,sub(q,p->a));if(ty==0){l=v(l.x/p->b.x,l.y/p->b.y,l.z/p->b.z);}}o[7]=l.x;o[8]=l.y;o[9]=l.z;}}
