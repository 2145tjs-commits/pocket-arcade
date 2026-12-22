// Builds every room of the pools in code, then path-traces its light into lightmaps and a grid of light probes.
// Two layers are kept apart so the game can fade them: S (sky and everything the sun bounces) and F (the building's own lamps).
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <string>
#include <algorithm>
#include <thread>
#include <atomic>
#include <cstring>
#include <functional>
using namespace std;
struct V{float x,y,z;V(float a=0,float b=0,float c=0):x(a),y(b),z(c){}
 V operator+(V o)const{return{x+o.x,y+o.y,z+o.z};}V operator-(V o)const{return{x-o.x,y-o.y,z-o.z};}V operator*(float s)const{return{x*s,y*s,z*s};}V operator*(V o)const{return{x*o.x,y*o.y,z*o.z};}};
static float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}static V cross(V a,V b){return{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}static float len(V a){return sqrtf(dot(a,a));}static V norm(V a){return a*(1/max(1e-9f,len(a)));}
enum{TILE,POOL,DECK,CONC,PLAST,RUST,STEEL,LAMP,WOOD,RUBBER,LINE,FABRIC,LANTERN,PAINT,DEADLAMP,GLOW,BLACK=255};
static V albedo(int m){switch(m){case TILE:return{.70,.70,.65};case POOL:return{.36,.60,.63};case DECK:return{.52,.47,.39};case CONC:return{.36,.35,.32};case PLAST:return{.60,.58,.51};case RUST:return{.27,.16,.10};case STEEL:return{.45,.46,.46};case WOOD:return{.33,.23,.14};case RUBBER:return{.05,.05,.05};case LINE:return{.06,.08,.10};case FABRIC:return{.28,.26,.23};case PAINT:return{.24,.36,.35};case DEADLAMP:return{.5,.5,.46};case BLACK:return{0,0,0};}return{.5,.5,.5};}
static V emission(int m){if(m==LAMP)return{8.4,8.3,5.3};if(m==LANTERN)return{26,13,4.2};if(m==GLOW)return{1.5,2.7,2.35};return{0,0,0};}
struct Q{V o,u,v,n;int m;int cx,cy,cw,ch;float uu,vv;};
struct Box{float a[6];};struct Pit{float x0,z0,x1,z1,h0,h1;};struct Door{int side;float u;int kind;};struct Water{float x0,z0,x1,z1;};struct Hole{float u0,u1,y0,y1;int kind;};
static const V SUN=norm(V(.80f,.47f,.36f));static const V SUNE(25,18.2,11.2);
struct Room{string name;float W,D,H,base=0;vector<Q>q;vector<Box>solids;vector<Pit>pits;vector<Door>doors;vector<Water>water;vector<Q>win;float dens=15;float tile=2.4;int wallLo=TILE,wallHi=PLAST,floorM=DECK,ceilM=PLAST;vector<Hole>holes[4];vector<array<float,4>>sky;
 void quad(V o,V u,V v,int m){V n=norm(cross(u,v));q.push_back({o,u,v,n,m,0,0,0,0,len(u),len(v)});}
 void box(float x0,float y0,float z0,float x1,float y1,float z1,int m,bool solid=true,int skip=0){ // skip bits: 1 bottom, 2 top
  if(!(skip&2))quad({x0,y1,z1},{x1-x0,0,0},{0,0,z0-z1},m);if(!(skip&1))quad({x0,y0,z0},{x1-x0,0,0},{0,0,z1-z0},m);
  quad({x0,y0,z1},{x1-x0,0,0},{0,y1-y0,0},m);quad({x1,y0,z0},{x0-x1,0,0},{0,y1-y0,0},m);quad({x1,y0,z1},{0,0,z0-z1},{0,y1-y0,0},m);quad({x0,y0,z0},{0,0,z1-z0},{0,y1-y0,0},m);
  if(solid)solids.push_back({{x0,y0,z0,x1,y1,z1}});}
 void tube(V a,V b,float r,int m,int k=8){V d=norm(b-a),s=fabsf(d.y)>.9f?V(1,0,0):V(0,1,0),e=norm(cross(d,s)),f=cross(d,e);for(int i=0;i<k;i++){float t0=i*6.28318f/k,t1=(i+1)*6.28318f/k;V p0=e*(cosf(t0)*r)+f*(sinf(t0)*r),p1=e*(cosf(t1)*r)+f*(sinf(t1)*r);quad(a+p0,p1-p0,b-a,m);}}
 void solid(float a,float b,float c,float d,float e,float f){solids.push_back({{a,b,c,d,e,f}});}
 void rail(float x0,float z0,float x1,float z1,float y=0,float h=1.02f){V a(x0,y,z0),b(x1,y,z1);V d=b-a;float L=len(d);int n=max(1,(int)roundf(L/1.4f));for(int i=0;i<=n;i++){V p=a+d*(float(i)/n);tube(p,p+V(0,h,0),.021f,STEEL);}
  tube(a+V(0,h,0),b+V(0,h,0),.024f,STEEL);tube(a+V(0,h*.52f,0),b+V(0,h*.52f,0),.016f,STEEL);solid(min(x0,x1)-.04f,y,min(z0,z1)-.04f,max(x0,x1)+.04f,y+h,max(z0,z1)+.04f);}
 // a rectangle with rectangular holes, cut on a grid. at(a,b) gives the point; tone(b0,b1) the material
 void holed(float a0,float a1,float b0,float b1,const vector<Hole>&hs,vector<float>cutsB,function<V(float,float)>at,function<int(float,float,float,float)>mat){vector<float>A{a0,a1},B{b0,b1};for(auto&h:hs){A.push_back(h.u0);A.push_back(h.u1);B.push_back(h.y0);B.push_back(h.y1);}for(float c:cutsB)if(c>b0&&c<b1)B.push_back(c);
  auto fix=[](vector<float>&v){sort(v.begin(),v.end());v.erase(unique(v.begin(),v.end(),[](float a,float b){return fabsf(a-b)<1e-4f;}),v.end());};fix(A);fix(B);
  for(size_t j=0;j+1<B.size();j++){size_t i=0;while(i+1<A.size()){auto in=[&](size_t k){float ca=(A[k]+A[k+1])/2,cb=(B[j]+B[j+1])/2;for(auto&h:hs)if(ca>h.u0&&ca<h.u1&&cb>h.y0&&cb<h.y1)return true;return false;};if(in(i)){i++;continue;}size_t e=i+1;while(e+1<A.size()&&!in(e)&&A[e+1]-A[i]<9)e++;
   V o=at(A[i],B[j]);quad(o,at(A[e],B[j])-o,at(A[i],B[j+1])-o,mat(A[i],A[e],B[j],B[j+1]));i=e;}}}
 void door(int s,float u,int kind=0){doors.push_back({s,u,kind});if(kind)holes[s].push_back({u-1.2f,u+1.2f,1.25f,2.25f,2});else holes[s].push_back({u-1,u+1,0,2.4f,1});}
 void window(int s,float u0,float u1,float y0,float y1){holes[s].push_back({u0,u1,y0,y1,0});}
 void shell(vector<Hole>floorHoles={}){ // floor, walls with doors and windows, ceiling with skylights
  holed(0,W,0,D,floorHoles,{},[&](float a,float b){return V(a,base,D-b);},[&](float,float,float,float){return floorM;});
  vector<Hole>ch;for(auto&s:sky)ch.push_back({s[0],s[2],s[1],s[3],0});
  holed(0,W,0,D,ch,{},[&](float a,float b){return V(a,H,b);},[&](float,float,float,float){return ceilM;});
  const float wl=.7f;for(auto&s:sky){quad({s[2],H,s[3]},{s[0]-s[2],0,0},{0,wl,0},ceilM);quad({s[0],H,s[1]},{s[2]-s[0],0,0},{0,wl,0},ceilM);quad({s[2],H,s[1]},{0,0,s[3]-s[1]},{0,wl,0},ceilM);quad({s[0],H,s[3]},{0,0,s[1]-s[3]},{0,wl,0},ceilM);
   for(int k=1;k<3;k++){float z=s[1]+(s[3]-s[1])*k/3;box(s[0],H+wl-.08f,z-.025f,s[2],H+wl,z+.025f,RUST,false);}Q w{{s[0],H+wl,s[1]},{s[2]-s[0],0,0},{0,0,s[3]-s[1]},{0,-1,0},0};win.push_back(w);}
  for(int s=0;s<4;s++){float L=s<2?D:W;auto at=[&](float a,float y,float out){return s==0?V(-out,y,D-a):s==1?V(W+out,y,a):s==2?V(a,y,-out):V(W-a,y,D+out);}; // a runs so that cross(u,v) faces the room
   vector<Hole>hs;for(auto h:holes[s]){if(s==0||s==3){float a=L-h.u1,b=L-h.u0;h.u0=a;h.u1=b;}hs.push_back(h);}
   holed(0,L,base,H,hs,{0,tile},[&](float a,float y){return at(a,y,0);},[&](float,float,float y0,float y1){return (y0+y1)/2<tile?wallLo:wallHi;});
   for(auto&h:hs){float t=h.kind?.2f:.38f;int m=h.kind==1?STEEL:h.kind==2?CONC:wallHi;V a=at(h.u0,h.y0,0),b=at(h.u1,h.y0,0),c=at(h.u1,h.y1,0),d=at(h.u0,h.y1,0),O=at(0,0,t)-at(0,0,0);
    quad(a,b-a,O,m);quad(a,O,V(0,h.y1-h.y0,0),m);quad(c,O,V(0,h.y0-h.y1,0),m);quad(d,O,c-d,m);
    if(h.kind==0){Q w{a+O,b-a,d-a,norm(cross(b-a,d-a)),0};win.push_back(w);V e=norm(b-a),n=w.n;int nu=max(1,(int)roundf((h.u1-h.u0)/.75f)),nv=max(1,(int)roundf((h.y1-h.y0)/.95f));for(int k=1;k<nu;k++){V p=a+O*.8f+(b-a)*(float(k)/nu);tube(p,p+V(0,h.y1-h.y0,0),.026f,RUST,4);}for(int k=1;k<nv;k++){V p=a+O*.8f+V(0,(h.y1-h.y0)*k/nv,0);tube(p,p+(b-a),.022f,RUST,4);}(void)e;(void)n;}
    else{V p=a+O;q.push_back({p,b-a,d-a,norm(cross(b-a,d-a)),BLACK,0,0,0,0,len(b-a),len(d-a)});if(h.kind==2){V e=(b-a);for(int k=1;k<4;k++){V r=a+O*.5f+e*(k/4.f);tube(r,r+V(0,h.y1-h.y0,0),.014f,RUST,4);}}}}}}
 void pool(float x0,float z0,float x1,float z1,float h0,float h1,int m=POOL){ // floor slopes from h0 at z0 to h1 at z1
  quad({x0,h1,z1},{x1-x0,0,0},{0,h0-h1,z0-z1},m);quad({x0,h0,z0},{x1-x0,0,0},{0,-h0,0},m);quad({x1,h1,z1},{x0-x1,0,0},{0,-h1,0},m);
  auto side=[&](float x,float dir){int n=max(1,(int)((z1-z0)/3));for(int k=0;k<n;k++){float a=z0+(z1-z0)*k/n,b=z0+(z1-z0)*(k+1)/n,ya=h0+(h1-h0)*k/n,yb=h0+(h1-h0)*(k+1)/n,yl=min(ya,yb);if(dir>0)quad({x,yl,b},{0,0,a-b},{0,-yl,0},m);else quad({x,yl,a},{0,0,b-a},{0,-yl,0},m);}};
  // faces look into the basin
  {int n=max(1,(int)((z1-z0)/3));for(int k=0;k<n;k++){float a=z0+(z1-z0)*k/n,b=z0+(z1-z0)*(k+1)/n,ya=h0+(h1-h0)*k/n,yb=h0+(h1-h0)*(k+1)/n,yl=min(ya,yb);quad({x0,yl,b},{0,0,a-b},{0,-yl,0},m);quad({x1,yl,a},{0,0,b-a},{0,-yl,0},m);}}(void)side;
  pits.push_back({x0,z0,x1,z1,h0,h1});
  const float e=.3f,h=.035f;box(x0-e,0,z0-e,x1+e,h,z0,TILE,false,1);box(x0-e,0,z1,x1+e,h,z1+e,TILE,false,1);box(x0-e,0,z0,x0,h,z1,TILE,false,1);box(x1,0,z0,x1+e,h,z1,TILE,false,1);}
 void lamp(float x,float y,float z,bool alongZ,bool on,bool hang=false){float a=alongZ?.09f:.62f,b=alongZ?.62f:.09f;box(x-a-.03f,y-.05f,z-b-.03f,x+a+.03f,y,z+b+.03f,PAINT,false,1);quad({x-a,y-.055f,z-b},{2*a,0,0},{0,0,2*b},on?LAMP:DEADLAMP);
  if(hang){float d=alongZ?0:.5f,e=alongZ?.5f:0;tube({x-d,y,z-e},{x-d,H,z-e},.008f,RUST,4);tube({x+d,y,z+e},{x+d,H,z+e},.008f,RUST,4);}}
 void ladder(float x,float z,float nx,float bot){for(float s:{-.25f,.25f}){tube({x-nx*.45f,0,z+s},{x-nx*.45f,.72f,z+s},.021f,STEEL);tube({x-nx*.45f,.72f,z+s},{x-nx*.2f,.9f,z+s},.021f,STEEL);tube({x-nx*.2f,.9f,z+s},{x+nx*.07f,.72f,z+s},.021f,STEEL);tube({x+nx*.07f,.72f,z+s},{x+nx*.07f,bot,z+s},.021f,STEEL);}for(float y=-.28f;y>bot;y-=.3f)box(x+nx*.07f-.04f,y-.015f,z-.25f,x+nx*.07f+.04f,y+.015f,z+.25f,STEEL,false);}
};
/* ---- tracing ---- */
struct Node{V lo,hi;int l,r,n;};struct Hit{float t;int q;float u,v;bool back;};
struct BVH{vector<Node>N;vector<int>I;const vector<Q>*Qs;vector<V>lo,hi;
 int build(int a,int b){Node nd;nd.lo={1e9,1e9,1e9};nd.hi={-1e9,-1e9,-1e9};V cl=nd.lo,ch=nd.hi;for(int i=a;i<b;i++){int k=I[i];nd.lo={min(nd.lo.x,lo[k].x),min(nd.lo.y,lo[k].y),min(nd.lo.z,lo[k].z)};nd.hi={max(nd.hi.x,hi[k].x),max(nd.hi.y,hi[k].y),max(nd.hi.z,hi[k].z)};V c=(lo[k]+hi[k])*.5f;cl={min(cl.x,c.x),min(cl.y,c.y),min(cl.z,c.z)};ch={max(ch.x,c.x),max(ch.y,c.y),max(ch.z,c.z)};}
  int id=N.size();N.push_back(nd);if(b-a<=3){N[id].l=a;N[id].n=b-a;return id;}V e=ch-cl;int ax=e.x>e.y&&e.x>e.z?0:e.y>e.z?1:2;auto key=[&](int k){V c=lo[k]+hi[k];return ax==0?c.x:ax==1?c.y:c.z;};
  float best=1e30;int cut=(a+b)/2;sort(I.begin()+a,I.begin()+b,[&](int p,int q2){return key(p)<key(q2);});{int n=b-a;vector<float>R(n);V l(1e9,1e9,1e9),h(-1e9,-1e9,-1e9);auto grow=[&](int k){l={min(l.x,lo[k].x),min(l.y,lo[k].y),min(l.z,lo[k].z)};h={max(h.x,hi[k].x),max(h.y,hi[k].y),max(h.z,hi[k].z)};V d=h-l;return d.x*d.y+d.y*d.z+d.z*d.x;};for(int i=n-1;i>0;i--)R[i]=grow(I[a+i]);l={1e9,1e9,1e9};h={-1e9,-1e9,-1e9};for(int i=1;i<n;i++){float s=grow(I[a+i-1])*i+R[i]*(n-i);if(s<best){best=s;cut=a+i;}}}
  N[id].n=0;int L=build(a,cut),R=build(cut,b);N[id].l=L;N[id].r=R;return id;}
 void init(const vector<Q>&q){Qs=&q;for(size_t i=0;i<q.size();i++){V p[4]={q[i].o,q[i].o+q[i].u,q[i].o+q[i].v,q[i].o+q[i].u+q[i].v};V a=p[0],b=p[0];for(V c:p){a={min(a.x,c.x),min(a.y,c.y),min(a.z,c.z)};b={max(b.x,c.x),max(b.y,c.y),max(b.z,c.z)};}lo.push_back(a-V(1e-4,1e-4,1e-4));hi.push_back(b+V(1e-4,1e-4,1e-4));I.push_back(i);}build(0,I.size());}
 bool hit(V o,V d,float tm,Hit*h)const{int st[64],s=0;st[s++]=0;V iv(1/(fabsf(d.x)<1e-8f?1e-8f:d.x),1/(fabsf(d.y)<1e-8f?1e-8f:d.y),1/(fabsf(d.z)<1e-8f?1e-8f:d.z));bool any=false;while(s){const Node&n=N[st[--s]];float x0=(n.lo.x-o.x)*iv.x,x1=(n.hi.x-o.x)*iv.x,y0=(n.lo.y-o.y)*iv.y,y1=(n.hi.y-o.y)*iv.y,z0=(n.lo.z-o.z)*iv.z,z1=(n.hi.z-o.z)*iv.z;float a=max(max(min(x0,x1),min(y0,y1)),min(z0,z1)),b=min(min(max(x0,x1),max(y0,y1)),max(z0,z1));if(b<0||a>b||a>tm)continue;
  if(!n.n){st[s++]=n.l;st[s++]=n.r;continue;}for(int i=0;i<n.n;i++){int k=I[n.l+i];const Q&q=(*Qs)[k];float dn=dot(d,q.n);if(fabsf(dn)<1e-7f)continue;float t=dot(q.o-o,q.n)/dn;if(t<=1e-4f||t>=tm)continue;V p=o+d*t-q.o;float u=dot(p,q.u)/(q.uu*q.uu),v=dot(p,q.v)/(q.vv*q.vv);if(u<0||u>1||v<0||v>1)continue;if(!h)return true;tm=t;*h={t,k,u,v,dn>0};any=true;}}return any;}};
struct Rng{uint32_t s;float f(){s^=s<<13;s^=s>>17;s^=s<<5;return (s>>8)*(1/16777216.f);}};
static V skyL(V d){float y=d.y;V zen(.62,.92,1.55),hor(1.75,1.62,1.35),gr(.30,.36,.17);if(y<0)return gr;float k=powf(1-y,3.f);V c=zen*(1-k)+hor*k;float m=max(0.f,dot(d,SUN));return c+V(2.4,1.7,.9)*powf(m,24);}
static V cosDir(V n,float a,float b){float r=sqrtf(a),p=6.2831853f*b;V t=norm(cross(fabsf(n.y)>.9f?V(1,0,0):V(0,1,0),n)),s=cross(n,t);return norm(t*(r*cosf(p))+s*(r*sinf(p))+n*sqrtf(max(0.f,1-a)));}
static void par(int n,function<void(int)>f){atomic<int>k{0};vector<thread>t;int c=thread::hardware_concurrency();for(int i=0;i<c;i++)t.emplace_back([&]{int j;while((j=k++)<n)f(j);});for(auto&x:t)x.join();}
static float QUAL=1;
static void bake(Room&R){
 int S=1024;auto&q=R.q;vector<int>ord(q.size());for(size_t i=0;i<q.size();i++)ord[i]=i;float den=R.dens;
 for(;;){for(auto&k:q){if(k.m==BLACK){k.cw=k.ch=0;continue;}k.cw=max(2,(int)ceilf(k.uu*den)+1);k.ch=max(2,(int)ceilf(k.vv*den)+1);if(k.uu<.12f)k.cw=2;if(k.vv<.12f)k.ch=2;if(k.uu*k.vv<.12f){k.cw=min(k.cw,k.uu>1?6:3);k.ch=min(k.ch,k.vv>1?6:3);}}
  sort(ord.begin(),ord.end(),[&](int a,int b){return q[a].ch>q[b].ch;});int x=1,y=1,row=0;bool ok=true;for(int i:ord){auto&k=q[i];if(!k.cw)continue;if(k.cw+2>S){ok=false;break;}if(x+k.cw+1>S){x=1;y+=row+2;row=0;}if(y+k.ch+1>S){ok=false;break;}k.cx=x;k.cy=y;x+=k.cw+2;row=max(row,k.ch);}
  if(ok)break;den*=.95f;}
 printf("%s: %zu quads, %.1f texels/m\n",R.name.c_str(),q.size(),den);fflush(stdout);
 BVH B;B.init(q);struct T{int q;V p;};vector<T>tx(S*S,{-1,{}});
 for(size_t i=0;i<q.size();i++){auto&k=q[i];for(int b=0;b<k.ch;b++)for(int a=0;a<k.cw;a++){float u=min(max(a/float(k.cw-1),.02f),.98f),v=min(max(b/float(k.ch-1),.02f),.98f);u=max(min(u,1-.012f/k.uu),min(.5f,.012f/k.uu));v=max(min(v,1-.012f/k.vv),min(.5f,.012f/k.vv));tx[(k.cy+b)*S+k.cx+a]={(int)i,k.o+k.u*u+k.v*v+k.n*.004f};}}
 vector<int>lamps;for(size_t i=0;i<q.size();i++){V e=emission(q[i].m);if(e.x>0)lamps.push_back(i);}
 vector<V>sun(S*S),dS(S*S),dF(S*S),iS(S*S),iF(S*S);vector<V>dirv(S*S);vector<char>bad(S*S,0);
 auto lookup=[&](const vector<V>&m,const Hit&h){const Q&k=q[h.q];int a=k.cx+(int)(h.u*(k.cw-1)+.5f),b=k.cy+(int)(h.v*(k.ch-1)+.5f);return m[b*S+a];};
 auto direct=[&](V p,V n,Rng&r,V&s,V&f,V*dir){int ns=max(4,int(10*QUAL));for(auto&w:R.win){float A=w.uu>0?w.uu*w.vv:len(cross(w.u,w.v));int m=ns;V sm;for(int i=0;i<m;i++){V t=w.o+w.u*((i%4+r.f())/4)+w.v*(((i/4)%3+r.f())/3)-p;float d2=dot(t,t),d=sqrtf(d2);t=t*(1/d);float c=dot(t,n),cl=fabsf(dot(t,w.n));if(c<=0)continue;if(B.hit(p,t,d-.01f,0))continue;V L=skyL(t)*(c*cl*A/(d2+.05f)/m);sm=sm+L;if(dir)*dir=*dir+t*(L.x+L.y+L.z);}s=s+sm;}
  for(int li:lamps){const Q&w=q[li];V c0=w.o+w.u*.5f+w.v*.5f;float D=len(c0-p);if(D>26)continue;float A=w.uu*w.vv;int m=D<3?12:D<8?6:3;m=max(2,int(m*QUAL));V e=emission(w.m);float sm=0;V dd;for(int i=0;i<m;i++){V t=w.o+w.u*((i+r.f())/m)+w.v*r.f()-p;float d2=dot(t,t),d=sqrtf(d2);t=t*(1/d);float c=dot(t,n),cl=-dot(t,w.n);if(w.m!=LAMP&&w.m!=GLOW)cl=fabsf(cl);if(c<=0||cl<=0)continue;if(B.hit(p,t,d-.01f,0))continue;float g=c*cl*A/(d2+.01f)/m;sm+=g;dd=dd+t*g;}f=f+e*sm;if(dir)*dir=*dir+dd*(e.x+e.y+e.z);}};
 par(S,[&](int y){Rng r{uint32_t(y*7919+13)};for(int i=0;i<8;i++)r.f();for(int x=0;x<S;x++){int k=y*S+x;if(tx[k].q<0)continue;V p=tx[k].p,n=q[tx[k].q].n;
  float c=dot(n,SUN);if(c>0){int hitc=0,m=6;for(int i=0;i<m;i++){V d=norm(SUN+V(r.f()-.5f,r.f()-.5f,r.f()-.5f)*.012f);V j=p+(q[tx[k].q].u*((r.f()-.5f)/q[tx[k].q].cw)+q[tx[k].q].v*((r.f()-.5f)/q[tx[k].q].ch));if(!B.hit(j,d,1e9,0))hitc++;}sun[k]=SUNE*(c*hitc/m/3.14159f);}
  V s,f,dv;direct(p,n,r,s,f,&dv);dS[k]=s*(1/3.14159f);dF[k]=f*(1/3.14159f);dirv[k]=dv*(1/3.14159f);}});
 // bounces: every texel gathers what the last bounce left on whatever it can see. (light values are irradiance / pi)
 int NB=5;vector<V>pS(S*S),pF(S*S);for(int i=0;i<S*S;i++){pS[i]=sun[i]+dS[i];pF[i]=dF[i];}
 for(int b=0;b<NB;b++){vector<V>nS(S*S),nF(S*S);int M=int((b==0?110:b==1?56:30)*QUAL);par(S,[&](int y){Rng r{uint32_t(y*104729+b*977+7)};for(int i=0;i<8;i++)r.f();for(int x=0;x<S;x++){int k=y*S+x;if(tx[k].q<0)continue;V p=tx[k].p,n=q[tx[k].q].n;V s,f,dv;int back=0;float jx=r.f(),jy=r.f();for(int i=0;i<M;i++){float a=fmodf((i+.5f)/M+jx/M,1.f),e=fmodf(i*.61803399f+jy,1.f);V d=cosDir(n,a,e);Hit h;if(!B.hit(p,d,1e9,&h))continue;if(h.back){back++;continue;}const Q&w=q[h.q];if(w.m==BLACK)continue;V al=albedo(w.m),A=al*lookup(pS,h),C=al*lookup(pF,h);s=s+A;f=f+C;dv=dv+d*(A.x+A.y+A.z+C.x+C.y+C.z);}
   nS[k]=s*(1.f/M);nF[k]=f*(1.f/M);dirv[k]=dirv[k]+dv*(1.f/M);if(b==0&&back>M*.35f)bad[k]=1;}});
  // smooth each bounce a little inside its own surface: it is all low-frequency light
  auto blur=[&](vector<V>&m){vector<V>o=m;for(auto&k:q)if(k.cw>4&&k.ch>4)for(int y=0;y<k.ch;y++)for(int x=0;x<k.cw;x++){V a;float w=0;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){int xx=x+i,yy=y+j;if(xx<0||yy<0||xx>=k.cw||yy>=k.ch)continue;int t=(k.cy+yy)*S+k.cx+xx;if(bad[t])continue;float g=expf(-(i*i+j*j)*.28f);a=a+m[t]*g;w+=g;}if(w>0)o[(k.cy+y)*S+k.cx+x]=a*(1/w);}m=o;};blur(nS);blur(nF);
  for(int i=0;i<S*S;i++){iS[i]=iS[i]+nS[i];iF[i]=iF[i]+nF[i];}pS=nS;pF=nF;}
 for(int i=0;i<S*S;i++){iS[i]=iS[i]+dS[i];iF[i]=iF[i]+dF[i];}
 // spots buried under something: take the light of the nearest good neighbour; then pad the charts so filtering never reads a gap
 for(auto&k:q)for(int it=0;it<24;it++){bool ch=false;for(int y=0;y<k.ch;y++)for(int x=0;x<k.cw;x++){int t=(k.cy+y)*S+k.cx+x;if(bad[t]!=1)continue;V a,c,d;int w=0;for(int e=0;e<4;e++){int xx=x+(e==0)-(e==1),yy=y+(e==2)-(e==3);if(xx<0||yy<0||xx>=k.cw||yy>=k.ch)continue;int g=(k.cy+yy)*S+k.cx+xx;if(bad[g]==1)continue;a=a+iS[g];c=c+iF[g];d=d+dirv[g];w++;}if(w){iS[t]=a*(.9f/w);iF[t]=c*(.9f/w);dirv[t]=d*(1.f/w);bad[t]=2;ch=true;}}for(int y=0;y<k.ch;y++)for(int x=0;x<k.cw;x++){int t=(k.cy+y)*S+k.cx+x;if(bad[t]==2)bad[t]=0;}if(!ch)break;}
 vector<uint8_t>oS(S*S*3),oF(S*S*3),oD(S*S*3,128);const float KS=4.f,KF=2.f;auto enc=[](float v,float k){return (uint8_t)min(255.f,255*sqrtf(max(0.f,v/k))+.5f);};
 auto put=[&](int t,int s,const Q&k){oS[t*3]=enc(iS[s].x,KS);oS[t*3+1]=enc(iS[s].y,KS);oS[t*3+2]=enc(iS[s].z,KS);oF[t*3]=enc(iF[s].x,KF);oF[t*3+1]=enc(iF[s].y,KF);oF[t*3+2]=enc(iF[s].z,KF);V dv=dirv[s];float up=dot(dv,k.n),tot=max(1e-5f,max(up,len(dv)*.35f));V e=norm(k.u),g=norm(k.v);oD[t*3]=(uint8_t)(127.5f+127*max(-1.f,min(1.f,dot(dv,e)/tot*.5f)));oD[t*3+1]=(uint8_t)(127.5f+127*max(-1.f,min(1.f,dot(dv,g)/tot*.5f)));};
 for(auto&k:q)if(k.cw)for(int y=-1;y<=k.ch;y++)for(int x=-1;x<=k.cw;x++){int xx=min(max(x,0),k.cw-1),yy=min(max(y,0),k.ch-1);put((k.cy+y)*S+k.cx+x,(k.cy+yy)*S+k.cx+xx,k);}
 auto ppm=[&](const char*s,vector<uint8_t>&d){string f="out/"+R.name+"_"+s+".ppm";FILE*o=fopen(f.c_str(),"wb");fprintf(o,"P6\n%d %d\n255\n",S,S);fwrite(d.data(),1,d.size(),o);fclose(o);};ppm("S",oS);ppm("F",oF);ppm("D",oD);
 // probes: the light in the air (for haze, legs, and anything that moves), S and F, on a one-metre grid
 float low=0;for(auto&p:R.pits)low=min(low,min(p.h0,p.h1));low=min(low,R.base);int nx=ceilf(R.W)+1,ny=min(9,(int)ceilf((R.H-low)/1.1f)+1),nz=ceilf(R.D)+1;vector<uint8_t>pr(nx*ny*nz*8);par(nz,[&](int z){Rng r{uint32_t(z*31337+5)};for(int i=0;i<8;i++)r.f();for(int y=0;y<ny;y++)for(int x=0;x<nx;x++){V p(min(max(R.W*x/(nx-1),.15f),R.W-.15f),min(max(low+(R.H-low)*y/(ny-1),low+.15f),R.H-.15f),min(max(R.D*z/(nz-1),.15f),R.D-.15f));V s,f;int M=160;for(int i=0;i<M;i++){float a=1-2*(i+.5f)/M,e=i*2.399963f,c=sqrtf(1-a*a);V d(cosf(e)*c,a,sinf(e)*c);Hit h;if(!B.hit(p,d,1e9,&h)){s=s+skyL(d);continue;}if(h.back)continue;const Q&w=q[h.q];if(w.m==BLACK)continue;V al=albedo(w.m);V su=lookup(sun,h);s=s+al*(lookup(iS,h)+su);f=f+al*lookup(iF,h)+emission(w.m);}s=s*(1.f/M);f=f*(1.f/M);uint8_t*o=&pr[((z*ny+y)*nx+x)*8];o[0]=enc(s.x,KS);o[1]=enc(s.y,KS);o[2]=enc(s.z,KS);o[3]=255;o[4]=enc(f.x,KF);o[5]=enc(f.y,KF);o[6]=enc(f.z,KF);o[7]=255;}});
 // what each doorway sees of its own room: the light it gives to the room beyond
 vector<array<float,6>>dl;for(auto&d:R.doors){V c,n;float y=d.kind?1.75f:1.2f;if(d.side==0){c={-.15f,y,d.u};n={1,0,0};}else if(d.side==1){c={R.W+.15f,y,d.u};n={-1,0,0};}else if(d.side==2){c={d.u,y,-.15f};n={0,0,1};}else{c={d.u,y,R.D+.15f};n={0,0,-1};}V s,f;int M=600;Rng r{777};V t=norm(cross(V(0,1,0),n));for(int i=0;i<M;i++){V p=c+t*((r.f()-.5f)*1.7f)+V(0,(r.f()-.5f)*(d.kind?.8f:2.f),0);V w=cosDir(n,r.f(),r.f());Hit h;if(!B.hit(p,w,1e9,&h)||h.back||q[h.q].m==BLACK)continue;V al=albedo(q[h.q].m);s=s+al*(lookup(iS,h)+lookup(sun,h));f=f+al*lookup(iF,h)+emission(q[h.q].m);}dl.push_back({s.x/M,s.y/M,s.z/M,f.x/M,f.y/M,f.z/M});}
 // geometry
 vector<float>vb;vector<uint32_t>ib;for(auto&k:q){if(k.m==BLACK)continue;uint32_t b=vb.size()/12;for(int c=0;c<4;c++){float u=(c==1||c==2),v=c>=2;V p=k.o+k.u*u+k.v*v;V t=norm(k.u);float a[12]={p.x,p.y,p.z,k.n.x,k.n.y,k.n.z,(k.cx+u*(k.cw-1)+.5f)/S,(k.cy+v*(k.ch-1)+.5f)/S,float(k.m),t.x,t.y,t.z};vb.insert(vb.end(),a,a+12);}uint32_t e[6]={b,b+1,b+2,b,b+2,b+3};ib.insert(ib.end(),e,e+6);}
 FILE*o=fopen(("out/"+R.name+".bin").c_str(),"wb");uint32_t hd[2]={(uint32_t)vb.size(),(uint32_t)ib.size()};fwrite(hd,4,2,o);fwrite(vb.data(),4,vb.size(),o);fwrite(ib.data(),4,ib.size(),o);fwrite(pr.data(),1,pr.size(),o);fclose(o);
 o=fopen(("out/"+R.name+".json").c_str(),"w");fprintf(o,"{\"name\":\"%s\",\"W\":%g,\"D\":%g,\"H\":%g,\"base\":%g,\"low\":%g,\"probe\":[%d,%d,%d],\"sunny\":%d,\"doors\":[",R.name.c_str(),R.W,R.D,R.H,R.base,low,nx,ny,nz,(int)R.win.size());for(size_t i=0;i<R.doors.size();i++)fprintf(o,"%s{\"s\":%d,\"u\":%g,\"k\":%d,\"S\":[%.4f,%.4f,%.4f],\"F\":[%.4f,%.4f,%.4f]}",i?",":"",R.doors[i].side,R.doors[i].u,R.doors[i].kind,dl[i][0],dl[i][1],dl[i][2],dl[i][3],dl[i][4],dl[i][5]);
 fprintf(o,"],\"solids\":[");for(size_t i=0;i<R.solids.size();i++){auto&a=R.solids[i].a;fprintf(o,"%s[%.3f,%.3f,%.3f,%.3f,%.3f,%.3f]",i?",":"",a[0],a[1],a[2],a[3],a[4],a[5]);}fprintf(o,"],\"pits\":[");for(size_t i=0;i<R.pits.size();i++){auto&p=R.pits[i];fprintf(o,"%s[%g,%g,%g,%g,%g,%g]",i?",":"",p.x0,p.z0,p.x1,p.z1,p.h0,p.h1);}
 fprintf(o,"],\"water\":[");for(size_t i=0;i<R.water.size();i++){auto&w=R.water[i];fprintf(o,"%s[%g,%g,%g,%g]",i?",":"",w.x0,w.z0,w.x1,w.z1);}fprintf(o,"],\"win\":[");for(size_t i=0;i<R.win.size();i++){auto&w=R.win[i];fprintf(o,"%s[%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f]",i?",":"",w.o.x,w.o.y,w.o.z,w.u.x,w.u.y,w.u.z,w.v.x,w.v.y,w.v.z);}
 fprintf(o,"],\"lamps\":[");int c=0;for(int l:lamps){if(q[l].m!=LAMP)continue;V p=q[l].o+q[l].u*.5f+q[l].v*.5f;fprintf(o,"%s[%.2f,%.2f,%.2f]",c++?",":"",p.x,p.y,p.z);}fprintf(o,"]}");fclose(o);}
/* ---- the rooms ---- */
static void hall(Room&R,bool wet){R.W=15;R.D=27;R.H=7.2f;R.dens=14;R.wallHi=CONC;R.ceilM=CONC;R.door(2,7.5f);R.door(3,4);R.door(0,9);R.door(0,20,1);
 if(!wet)for(int k=0;k<7;k++)R.window(1,2.2f+k*3.4f,4.8f+k*3.4f,2.7f,6.35f);else for(int k=0;k<4;k++)R.sky.push_back({5.4f,2.9f+k*6.1f,9.0f,5.7f+k*6.1f});
 float px0=3.2f,px1=11.4f,pz0=4.6f,pz1=22.8f;R.shell({{px0,px1,R.D-pz1,R.D-pz0,0}});float a=wet?-.72f:-1.12f,b=wet?-.80f:-2.75f;R.pool(px0,pz0,px1,pz1,a,b);if(wet)R.water.push_back({px0,pz0,px1,pz1});
 int ns=wet?3:5;for(int k=0;k<ns;k++){float y=a*(k+1)/(ns+1);R.box(px0,a-.05f,pz0+k*.34f,px0+2.6f,y,pz0+(k+1)*.34f,TILE,true,1);}R.rail(px0+2.7f,pz0-.35f,px0+2.7f,pz0+ns*.34f+.1f);
 for(int l=1;l<4;l++){float x=px0+(px1-px0)*l/4;V o(x-.12f,b+.004f,pz1-1.2f);float t=(pz1-1.2f-pz0-1.6f);float slope=(a-b)/(pz1-pz0);o.y=b+slope*1.2f+.005f;R.quad(o,{.24f,0,0},{0,slope*t,-t},LINE);}
 for(int k=0;k<8;k++){float z=1.8f+k*3.4f;R.box(14.55f,0,z-.2f,15,7.2f,z+.2f,CONC,true,1);R.box(0,6.45f,z-.17f,14.55f,7.2f,z+.17f,CONC,false,2);}
 R.ladder(px1,20.5f,-1,max(b+.3f,-1.6f));R.ladder(px0,20.5f,1,max(b+.3f,-1.6f));if(!wet){R.rail(px0-.45f,13,px0-.45f,19.6f);R.rail(px0,pz1+.45f,px1,pz1+.45f);}
 for(int l=0;l<4;l++){float x=px0+1+l*2.05f;R.box(x-.27f,0,pz0-1.15f,x+.27f,.42f,pz0-.6f,CONC,true,1);R.box(x-.3f,.42f,pz0-1.2f,x+.3f,.47f,pz0-.52f,RUBBER,false);}
 for(int k=0;k<3;k++)R.box(.02f,k*.0f,11.5f+k*0,1.5f-k*.5f,.38f*(k+1),17.6f,CONC,true,1); // three concrete tiers along the wall
 R.box(12.4f,.40f,24.2f,14.2f,.45f,24.65f,WOOD);for(float x:{12.6f,14.f})R.box(x-.03f,0,24.25f,x+.03f,.4f,24.6f,RUST,false);R.box(13.0f,0,8.2f,13.5f,.06f,8.8f,FABRIC,false);
 R.tube({.18f,6.1f,0},{.18f,6.1f,27},.07f,RUST);R.tube({.18f,0,23.5f},{.18f,6.1f,23.5f},.05f,RUST);
 for(int k=0;k<4;k++)R.lamp(k%2?10.6f:4.2f,5.3f,5.5f+k*5.6f,true,k==(wet?0:3),true);}
static Room make(int id){Room R;
 if(id==0){R.name="hall";hall(R,false);}
 if(id==1){R.name="basin";hall(R,true);}
 if(id==2){R.name="corridor";R.W=2.6f;R.D=36;R.H=2.75f;R.dens=20;R.tile=2.1f;R.door(2,1.3f);R.door(3,1.3f);R.door(0,12);R.door(1,26);R.shell();for(int k=0;k<9;k++)R.lamp(1.3f,2.75f,2+k*4,true,!(k==3||k==6));R.tube({.16f,2.5f,0},{.16f,2.5f,36},.055f,RUST);R.tube({.32f,2.58f,0},{.32f,2.58f,36},.035f,RUST);for(int k=0;k<6;k++)R.box(.02f,2.4f,3.f+k*6,.42f,2.44f,3.05f+k*6,RUST,false);R.box(2.1f,.42f,6,2.5f,.46f,8,WOOD);R.box(2.15f,0,6.2f,2.45f,.42f,6.26f,RUST,false);R.box(2.15f,0,7.7f,2.45f,.42f,7.76f,RUST,false);R.box(1.24f,.001f,0,1.36f,.004f,36,STEEL,false,1);}
 if(id==3){R.name="showers";R.W=9;R.D=12;R.H=3;R.dens=18;R.tile=3;R.door(2,4.5f);R.door(1,9.6f);R.door(0,2.2f);R.shell();for(int k=0;k<4;k++)for(int s=0;s<2;s++){float z=3+k*2.1f,x0=s?6.1f:0,x1=s?9:2.9f;if(s&&k==3)continue;R.box(x0,0,z,x1,2.05f,z+.12f,TILE,true,1);float x=s?8.86f:.14f,d=s?-1:1;if(k<3){R.tube({x,.9f,z+1.1f},{x,2.2f,z+1.1f},.014f,STEEL);R.tube({x,2.2f,z+1.1f},{x+d*.28f,2.24f,z+1.1f},.014f,STEEL);R.tube({x+d*.28f,2.24f,z+1.1f},{x+d*.30f,2.17f,z+1.1f},.055f,STEEL);R.box(min(x,x+d*.06f),1.0f,z+1.03f,max(x,x+d*.06f),1.14f,z+1.17f,STEEL,false);}}
  R.box(4.35f,.001f,2.8f,4.65f,.006f,11.4f,STEEL,false,1);R.tube({0,2.8f,.5f},{9,2.8f,.5f},.05f,RUST);R.tube({3.1f,2.86f,0},{3.1f,2.86f,12},.04f,RUST);R.lamp(4.5f,3,3.2f,true,true);R.lamp(4.5f,3,6.5f,true,false);R.lamp(4.5f,3,9.8f,true,true);R.box(5.6f,0,.35f,6.2f,.5f,.9f,FABRIC,true,1);}
 if(id==4){R.name="stair";R.W=6;R.D=12.5f;R.H=4.4f;R.dens=18;R.tile=4.4f;R.ceilM=CONC;R.door(2,3);R.door(0,1.8f);R.door(1,1.8f,1);float z0=3.4f,z1=12.5f;R.window(1,8.2f,9.4f,3.0f,4.0f);R.shell({{0,6,0,R.D-z0,0}});int n=16;for(int k=0;k<n;k++){float y=-.19f*(k+1),z=z0+k*.33f;R.quad({0,y,z},{6,0,0},{0,.19f,0},TILE);R.quad({0,y,z+.33f},{6,0,0},{0,0,-.33f},DECK);R.solid(0,-4,z,6,y,z+.33f);}
  float zb=z0+n*.33f,yb=-.19f*(n+1);R.quad({0,yb,zb},{6,0,0},{0,.19f,0},TILE);R.quad({0,yb,z1},{6,0,0},{0,0,zb-z1},POOL);for(int k=0;k<4;k++){float a=z0+(z1-z0)*k/4,b=z0+(z1-z0)*(k+1)/4;R.quad({0,yb,b},{0,0,a-b},{0,-yb,0},POOL);R.quad({6,yb,a},{0,0,b-a},{0,-yb,0},POOL);}
  {vector<Hole>h{{2,4,yb,yb+2.2f,0}};R.holed(0,6,yb,0,h,{},[&](float a,float y){return V(6-a,y,z1);},[&](float,float,float,float){return POOL;});R.quad({4,yb,z1+1.5f},{-2,0,0},{0,2.2f,0},GLOW);R.quad({2,yb+2.2f,z1},{2,0,0},{0,0,1.5f},TILE);R.quad({4,yb,z1+1.5f},{0,2.2f,0},{0,0,-1.5f},TILE);R.quad({2,yb,z1},{0,2.2f,0},{0,0,1.5f},TILE);R.quad({2,yb,z1+1.5f},{2,0,0},{0,0,-1.5f},DECK);}
  R.pits.push_back({0,z0,6,z1,yb,yb});R.water.push_back({0,z0,6,z1});for(float x:{.09f,3.f,5.91f}){V a(x,.95f,z0-.3f),b(x,.95f-.19f*n,z0+n*.33f-.3f);R.tube(a,b,.024f,STEEL);for(int k=0;k<5;k++){V p=a+(b-a)*(k/5.f);R.tube(p-V(0,.95f,0),p,.018f,STEEL);}}R.solid(2.95f,-4,z0-.3f,3.05f,.95f,z0+5);R.lamp(3,4.4f,1.6f,false,true);}
 if(id==5){R.name="columns";R.W=20;R.D=20;R.H=3.5f;R.base=-.62f;R.dens=15;R.tile=3.5f;R.floorM=POOL;R.ceilM=PLAST;R.door(2,10);R.door(3,6);R.door(0,10);R.door(1,14);for(auto p:{array<float,2>{5,5},{13,5},{9,9},{5,13},{13,13}})R.sky.push_back({p[0],p[1],p[0]+2,p[1]+2});R.shell();
  for(int i=0;i<4;i++)for(int j=0;j<4;j++){float x=4+i*4,z=4+j*4;R.box(x-.3f,-.62f,z-.3f,x+.3f,3.5f,z+.3f,TILE,true,3);}
  auto land=[&](float x0,float z0,float x1,float z1,int ax,float dir){R.box(x0,-.62f,z0,x1,0,z1,DECK,true,1);for(int k=0;k<3;k++){float y=-.155f*(k+1),a=.32f*k,b=.32f*(k+1);if(ax==2)R.box(x0,-.62f,dir>0?z1+a:z0-b,x1,y,dir>0?z1+b:z0-a,TILE,true,1);else R.box(dir>0?x1+a:x0-b,-.62f,z0,dir>0?x1+b:x0-a,y,z1,TILE,true,1);}};
  land(8.6f,0,11.4f,1.3f,2,1);land(4.6f,18.7f,7.4f,20,2,-1);land(0,8.6f,1.3f,11.4f,0,1);land(18.7f,12.6f,20,15.4f,0,-1);R.water.push_back({0,0,20,20});R.lamp(2,3.5f,17,true,true);R.lamp(17.5f,3.5f,2.5f,false,true);R.lamp(17.5f,3.5f,9.5f,true,false);R.rail(8.65f,.15f,8.65f,1.25f);R.rail(11.35f,.15f,11.35f,1.25f);}
 if(id==6){R.name="lockers";R.W=8;R.D=13;R.H=2.75f;R.dens=18;R.tile=1.3f;R.wallLo=PAINT;R.door(2,4);R.door(3,4);R.door(1,6.6f);R.door(0,6.5f,1);R.shell();auto row=[&](float x,float z0,int n,float face){for(int k=0;k<n;k++){float z=z0+k*.42f;R.box(x,.08f,z,x+.45f,1.88f,z+.405f,PAINT,false,1);for(int v=0;v<4;v++){float X=face>0?x+.452f:x-.002f;R.box(min(X,X+face*.004f),1.55f+v*.05f,z+.1f,max(X,X+face*.004f),1.565f+v*.05f,z+.3f,RUBBER,false);}}R.box(x+.02f,0,z0,x+.43f,.08f,z0+n*.42f,RUBBER,false,1);R.solid(x,0,z0,x+.45f,1.9f,z0+n*.42f);};
  row(.02f,.6f,11,1);row(2.55f,8,8,1);row(2.1f,8,8,-1);row(7.53f,8.4f,9,-1);R.box(5.0f,.42f,8.6f,5.35f,.46f,11.4f,WOOD);R.box(5.1f,0,8.8f,5.25f,.42f,8.86f,RUST,false);R.box(5.1f,0,11.1f,5.25f,.42f,11.16f,RUST,false);
  // somebody lived here for a while: a mattress, crates, tins, a lantern still burning
  R.box(.75f,0,10.0f,1.65f,.17f,11.95f,FABRIC,true,1);R.box(.8f,.17f,11.45f,1.5f,.27f,11.85f,FABRIC,false,1);R.box(.35f,0,9.0f,.8f,.38f,9.5f,WOOD,true,1);R.box(.42f,.38f,9.08f,.56f,.40f,9.22f,RUST,false,1);R.box(.43f,.40f,9.09f,.55f,.52f,9.21f,LANTERN,false,1);R.box(.42f,.52f,9.08f,.56f,.55f,9.22f,RUST,false);for(int k=0;k<7;k++){float x=1.0f+fmodf(k*.37f,.7f),z=9.0f+fmodf(k*.53f,.6f);R.tube({x,0,z},{x,.11f,z},.037f,STEEL);R.quad({x-.03f,.11f,z+.03f},{.06f,0,0},{0,0,-.06f},STEEL);}
  R.lamp(4,2.75f,3,false,true);R.lamp(5.6f,2.75f,9.5f,true,false);R.lamp(1.4f,2.75f,6,true,false);R.tube({0,2.6f,12.6f},{8,2.6f,12.6f},.05f,RUST);}
 if(id==7){R.name="well";R.W=12;R.D=12;R.H=15;R.dens=13;R.tile=2.4f;R.wallHi=CONC;R.ceilM=CONC;R.door(2,2);R.door(1,9.4f);R.door(3,6);R.door(0,6,1);R.sky.push_back({3.2f,3.4f,7.4f,7.0f});R.shell({{3,9,3,9,0}});R.pool(3,3,9,9,-4.6f,-4.6f);R.rail(2.6f,2.6f,9.4f,2.6f);R.rail(2.6f,9.4f,9.4f,9.4f);R.rail(2.6f,2.6f,2.6f,9.4f);R.rail(9.4f,2.6f,9.4f,9.4f);
  for(int k=0;k<4;k++){float y=3.4f+k*2.9f;R.box(0,y,0,12,y+.32f,.7f,CONC,false);R.box(0,y,11.3f,12,y+.32f,12,CONC,false);R.box(0,y,.7f,.7f,y+.32f,11.3f,CONC,false);R.box(11.3f,y,.7f,12,y+.32f,11.3f,CONC,false);}
  R.box(9.7f,0,5.4f,10.3f,5.0f,6.6f,CONC,true,1);R.box(6.4f,5.0f,5.3f,10.6f,5.2f,6.7f,CONC,false);R.tube({6.5f,6.1f,5.35f},{10.5f,6.1f,5.35f},.022f,STEEL);R.tube({6.5f,6.1f,6.65f},{10.5f,6.1f,6.65f},.022f,STEEL);for(float x:{6.6f,8.5f,10.4f}){R.tube({x,5.2f,5.35f},{x,6.1f,5.35f},.02f,STEEL);R.tube({x,5.2f,6.65f},{x,6.1f,6.65f},.02f,STEEL);}for(float y=.4f;y<5.8f;y+=.32f)R.box(10.32f,y,5.75f,10.36f,y+.03f,6.25f,STEEL,false);R.lamp(1.2f,3.4f,8,true,true);}
 return R;}
int main(int c,char**v){if(c>2)QUAL=atof(v[2]);int only=c>1?atoi(v[1]):-1;for(int i=0;i<8;i++){if(only>=0&&i!=only)continue;Room R=make(i);bake(R);}}
