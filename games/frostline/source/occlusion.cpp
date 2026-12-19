#include <algorithm>
#include <cmath>
#include <vector>
using namespace std;
const int N=512, directions=108;
struct v{float x,y,z;
 v operator*(float k){return{x*k,y*k,z*k};}
 v operator-(v t){return{x-t.x,y-t.y,z-t.z};}
 float dot(v t){return x*t.x+y*t.y+z*t.z;}
 v cross(v t){return{y*t.z-z*t.y,z*t.x-x*t.z,x*t.y-y*t.x};}
 v unit(){return *this*(1.f/sqrtf(dot(*this)+1e-12f));}
};
extern "C" void bake(int len,int nf,v* p,v* n,int *idx,float *factor,v *mid,float extent){
 vector<float> vis(len*directions,0),total(len*directions,0);
 #pragma omp parallel for num_threads(5)
 for(int k=0;k<directions;k++){
  float b=1-2*(k+.5f)/directions,r=sqrt(1-b*b),a=k*2.39996323;
  v z={cosf(a)*r,b,sinf(a)*r},x=z.cross({0,1,0}).unit(),y=z.cross(x);
  vector<float> depth(N*N,-1e6);vector<v>w(len);
  for(int i=0;i<len;i++){
   v g=(p[i]-*mid)*((N-8)/(extent*1.65f));
   w[i]={x.dot(g)+N*.5f,y.dot(g)+N*.5f,z.dot(g)};
  }
  for(int i=0;i<nf;i++){
   v a=w[idx[i*3]],b=w[idx[i*3+1]],c=w[idx[i*3+2]],s=b-a,t=c-a;
   int x0=max(0,int(ceilf(min({a.x,b.x,c.x})))),x1=min(N-1,int(max({a.x,b.x,c.x})));
   int y0=max(0,int(ceilf(min({a.y,b.y,c.y})))),y1=min(N-1,int(max({a.y,b.y,c.y})));
   float d=s.x*t.y-s.y*t.x;if(abs(d)<.00001)continue;
   for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
    float u=((x-a.x)*t.y-(y-a.y)*t.x)/d,vv=((y-a.y)*s.x-(x-a.x)*s.y)/d;
    if(u<0||vv<0||u+vv>1)continue;
    auto &value=depth[y*N+x];value=max(value,a.z+s.z*u+t.z*vv);
   }
  }
  for(int i=0;i<len;i++){
   float c=n[i].dot(z);if(c<.01f)continue;
   int m=int(w[i].x+.5f),h=int(w[i].y+.5f);if(m<0||m>=N||h<0||h>=N)continue;
   float gap=depth[h*N+m]-w[i].z;
   vis[k*len+i]=(gap>1.35f/max(.31f,c)&&gap<.34*N)?0:c;total[k*len+i]=c;
  }
 }
 for(int i=0;i<len;i++){float a=0,b=0;for(int k=0;k<directions;k++){a+=vis[k*len+i];b+=total[k*len+i];}factor[i]=.32f+.68f*(a+.01f)/(b+.01f);}
}
