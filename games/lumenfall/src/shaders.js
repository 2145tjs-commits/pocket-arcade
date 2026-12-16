'use strict';
// Lumenfall renderer — GLSL ES 3.00 port of the Lumenfall Iris pack.
const GLSL = {};

GLSL.common = `
precision highp float; precision highp int; precision highp sampler2D;
precision highp sampler2DArray; precision highp sampler2DShadow;
uniform mat4 uProj, uInvProj, uView, uInvView, uShadowMat;
uniform vec3 uCamPos, uSunDir, uLightDir;
uniform float uTime, uRain, uWetness, uNear, uFar, uFogFar, uMoonPhase, uEyeSky, uBlind, uShadowRadius;
uniform int uEyeInWater;uniform int uDim; // 0 overworld, 1 nether, 2 end
uniform vec2 uRes;
#define PI 3.14159265
#define TAU 6.28318531
#define SD 0.85
#define MAT_GENERIC 1
#define MAT_LEAVES 2
#define MAT_PLANT 3
#define MAT_TORCH 4
#define MAT_GLASS 5
#define MAT_ENTITY 6
#define MAT_GRASS 7
#define MAT_FLOWER 8
#define MAT_HAND 9
#define HAND_DEPTH 0.012
float saturate(float x){return clamp(x,0.,1.);}
vec3 saturate(vec3 x){return clamp(x,0.,1.);}
float luminance(vec3 c){return dot(c,vec3(0.2126,0.7152,0.0722));}
vec3 toLinear(vec3 c){return pow(c,vec3(2.2));}
vec3 toGamma(vec3 c){return pow(max(c,0.),vec3(1./2.2));}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715))));}
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec2 hash22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
float hash13(vec3 p3){p3=fract(p3*.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
float valueNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p,int oct){float s=0.,a=.5;for(int i=0;i<oct;i++){s+=valueNoise(p)*a;p=p*2.03+vec2(17.1,9.7);a*=.5;}return s;}
vec2 octEncode(vec3 n){n/=abs(n.x)+abs(n.y)+abs(n.z);vec2 e=n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.);return e;}
vec3 octDecode(vec2 e){vec3 n=vec3(e,1.-abs(e.x)-abs(e.y));float t=saturate(-n.z);n.xy+=vec2(n.x>=0.?-t:t,n.y>=0.?-t:t);return normalize(n);}
vec3 screenToView(vec3 s){vec4 v=uInvProj*vec4(s*2.-1.,1.);return v.xyz/v.w;}
vec3 viewToScreen(vec3 v){vec4 c=uProj*vec4(v,1.);return c.xyz/c.w*.5+.5;}
vec3 viewToPlayer(vec3 v){return mat3(uInvView)*v;}
vec3 playerToView(vec3 p){return mat3(uView)*p;}
float linearizeDepth(float d){return 2.*uNear*uFar/(uFar+uNear-(d*2.-1.)*(uFar-uNear));}
float henyeyGreenstein(float mu,float g){float g2=g*g;return (1.-g2)/(4.*PI*pow(1.+g2-2.*g*mu,1.5));}
vec2 vogelDisk(int i,int n,float phi){float r=sqrt((float(i)+.5)/float(n));float t=float(i)*2.39996323+phi*TAU;return r*vec2(cos(t),sin(t));}
bool outsideScreen(vec2 uv){return uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.;}
`;

GLSL.sky = `
const vec3 TAU_R=vec3(0.045,0.121,0.30);
const vec3 TAU_M=vec3(0.04);
const vec3 TAU_O=vec3(0.026,0.042,0.002);
const float SUN_E=3.2;
const float MOON_E=0.06;
float airmass(float y){y=clamp(y,0.,1.);return 1./(y+0.15*pow(max(93.885-degrees(acos(y)),0.0001),-1.253));}
vec3 transmittance(float y){return exp(-(TAU_R+TAU_M+TAU_O)*airmass(y));}
float moonBrightness(){return 0.3+0.7*(1.-abs(uMoonPhase-4.)/4.);}
vec3 skyScatter(vec3 dir,vec3 ld,float E){
  float mu=dot(dir,ld);
  vec3 tauT=TAU_R+TAU_M+TAU_O;
  float am=airmass(max(dir.y,0.)+0.002);
  vec3 sunT=transmittance(max(ld.y,0.))*smoothstep(-0.14,0.02,ld.y);
  float pR=0.0596831*(1.+mu*mu), pM=henyeyGreenstein(mu,0.76);
  vec3 path=(1.-exp(-tauT*am))/tauT;
  vec3 single=(TAU_R*pR+TAU_M*pM)*path*sunT*3.0;
  vec3 ms=TAU_R*path*0.32*smoothstep(-0.3,0.15,ld.y)*mix(vec3(1.),sunT,0.5);
  return E*(single+ms);
}
vec3 starField(vec3 dir){
  float a=uTime*0.0035;mat2 r=mat2(cos(a),-sin(a),sin(a),cos(a));
  vec3 d=dir;d.xy=r*d.xy;
  vec3 p=d*220.;vec3 c=floor(p);float h=hash13(c);
  if(h<0.9965)return vec3(0.);
  vec3 f=fract(p)-.5;float s=smoothstep(0.32,0.,length(f));
  float tw=0.7+0.3*sin(uTime*3.+h*400.);
  return mix(vec3(0.7,0.8,1.),vec3(1.,0.85,0.7),hash13(c+7.))*s*tw*0.06*((h-0.9965)*285.+0.2);
}
vec3 getSky(vec3 dir,bool bodies){
  if(uDim==1){ // the Nether: a hot, smoky red haze in every direction
    float h=0.5+0.5*dir.y;
    return mix(vec3(0.09,0.018,0.012),vec3(0.16,0.04,0.02),h)*(0.85+0.15*fbm(dir.xz*3.+uTime*0.02,2));
  }
  if(uDim==2){ // the End: a dark violet void with faint streaks
    float st=fbm(dir.xz*6.+dir.y*3.,3);
    return vec3(0.012,0.008,0.02)+vec3(0.04,0.03,0.06)*smoothstep(0.55,0.8,st);
  }
  vec3 d=dir; float below=saturate(-d.y*3.); d.y=max(d.y,0.);d=normalize(d+vec3(0.,0.0001,0.));
  vec3 col=skyScatter(d,uSunDir,SUN_E);
  vec3 moonDir=-uSunDir;
  col+=skyScatter(d,moonDir,MOON_E*moonBrightness())*vec3(0.6,0.75,1.1);
  col+=vec3(0.0016,0.0024,0.005);
  if(bodies){
    float night=smoothstep(0.06,-0.2,uSunDir.y)*(1.-uRain);
    col+=starField(dir)*night*step(0.,dir.y);
    float mu=dot(dir,uSunDir);
    vec3 sunT=transmittance(max(uSunDir.y,0.))*smoothstep(-0.03,0.03,uSunDir.y);
    col+=smoothstep(0.99962,0.99978,mu)*sunT*SUN_E*60.*(1.-uRain*0.9);
    float mm=dot(dir,moonDir);
    if(mm>0.9994){
      vec3 up=abs(moonDir.y)<0.99?vec3(0,1,0):vec3(1,0,0);
      vec3 mx=normalize(cross(up,moonDir)),my=cross(moonDir,mx);
      vec2 q=vec2(dot(dir,mx),dot(dir,my))/0.0346;
      float r2=dot(q,q);
      if(r2<1.){
        vec3 nrm=vec3(q,sqrt(1.-r2));
        float ph=uMoonPhase/8.*TAU;
        vec3 ldir=normalize(vec3(sin(ph),0.,-cos(ph)));
        float lit=smoothstep(-0.05,0.1,dot(nrm,ldir));
        float crater=0.75+0.25*fbm(q*3.+11.,3);
        col+=vec3(0.9,0.93,1.)*lit*crater*0.9*(1.-uRain*0.9)*smoothstep(-0.05,0.05,moonDir.y)+vec3(0.003);
      }
    }
  }
  col=mix(col,vec3(luminance(col))*vec3(0.85,0.9,1.)*0.55,uRain*0.75);
  col*=mix(1.,0.35,below);
  return col;
}
void getLightColors(out vec3 direct,out vec3 ambient){
  if(uDim==1){direct=vec3(0.);ambient=vec3(0.34,0.17,0.11)*0.85;return;}
  if(uDim==2){direct=vec3(0.);ambient=vec3(0.22,0.19,0.30)*0.8;return;}
  float sy=uSunDir.y;
  vec3 sunC=SUN_E*transmittance(max(sy,0.))*smoothstep(-0.02,0.08,sy);
  vec3 moonC=MOON_E*vec3(0.55,0.68,1.)*moonBrightness()*smoothstep(-0.02,0.08,-sy)*2.2;
  direct=(sy>0.?sunC:moonC)*(1.-uRain*0.88);
  vec3 up=getSky(vec3(0.,1.,0.),false);
  vec3 hz=getSky(normalize(vec3(-uSunDir.x,0.15,-uSunDir.z)),false);
  ambient=(up*0.55+hz*0.45)*2.4+vec3(0.0016,0.0022,0.0045);
}
`;

GLSL.water = `
const vec3 WATER_ABSORB=vec3(0.36,0.075,0.052)/WATER_CLARITY;
#define MAX_RIPPLES 32
uniform vec4 uRipples[MAX_RIPPLES]; // player-space x, z, age (s), strength
uniform int uRippleCount;
// Expanding ring trains from swimmers, waders and splashes. Returns the surface slope (xz).
vec2 entityRipples(vec2 p){
  vec2 g=vec2(0.);
  for(int i=0;i<MAX_RIPPLES;i++){
    if(i>=uRippleCount)break;
    vec4 r=uRipples[i];vec2 v=p-r.xy;float d=length(v);
    float front=r.z*1.9+0.15;if(d>front+0.6)continue;
    float x=d-front;
    float env=x>0.?exp(-x*x*14.):exp(-x*x*0.9);
    env*=exp(-r.z*1.15)*r.w/(1.+front*0.45);
    g+=v/max(d,1e-3)*cos(x*11.)*env*smoothstep(0.,0.25,d);
  }
  return g;
}
float waveHeight(vec2 p,int iters){
  float t=uTime*WAVE_SPEED;float w=0.,ws=0.,weight=1.,freq=0.8,speed=1.5,it=0.;
  for(int i=0;i<iters;i++){
    vec2 d=vec2(sin(it),cos(it));float x=dot(d,p)*freq+t*speed;
    float wave=exp(sin(x)-1.);float dx=wave*cos(x);
    w+=wave*weight;ws+=weight;p-=d*dx*weight*0.42/freq;
    weight*=0.8;freq*=1.21;speed*=1.07;it+=1232.399963;
  }
  return w/ws;
}
vec2 rainRipple(vec2 p){
  if(uRain<0.01)return vec2(0.);
  vec2 g=vec2(0.);vec2 cell=floor(p*0.9);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 c=cell+vec2(x,y);vec2 h=hash22(c);
    vec2 center=(c+h)/0.9;float ph=fract(uTime*0.9+h.x*7.);
    vec2 v=p-center;float d=length(v);
    float r=ph*0.75;float ring=sin((d-r)*28.)*exp(-pow((d-r)*9.,2.))*(1.-ph);
    g+=v/max(d,1e-3)*ring;
  }
  return g*uRain*0.6;
}
vec3 waterNormal(vec2 p,float dist,int iters){
  float e=0.05;float H=WAVE_HEIGHT*0.18;
  p*=1.0;
  float h0=waveHeight(p,iters),hx=waveHeight(p+vec2(e,0.),iters),hz=waveHeight(p+vec2(0.,e),iters);
  vec3 n=normalize(vec3((h0-hx)*H/e,1.,(h0-hz)*H/e));
  n.xz+=rainRipple(p)*0.25;
  n=normalize(mix(n,vec3(0.,1.,0.),saturate(dist/180.)));
  return n;
}
`;

GLSL.shadow = `
uniform sampler2DShadow uShadowCmp;
uniform sampler2D uShadowRaw;
uniform sampler2D uShadowWater;
float shadowF(vec3 pp){vec2 c=(uShadowMat*vec4(pp,1.)).xy;return length(c)*SD+(1.-SD);}
float worldTexel(float f){return uShadowRadius*2./float(SHADOW_RES)*f*f/(1.-SD);}
float uvPerBlock(float f){return 0.5*(1.-SD)/(f*f*uShadowRadius);}
vec3 toShadow(vec3 pp){vec4 c=uShadowMat*vec4(pp,1.);float f=length(c.xy)*SD+(1.-SD);c.xy/=f;return c.xyz*.5+.5;}
bool outsideShadow(vec3 s){return s.x<0.||s.y<0.||s.x>1.||s.y>1.||s.z>1.;}
vec3 causticNormal(vec2 p){
  float e=0.04,H=0.22;
  float h0=waveHeight(p,5),hx=waveHeight(p+vec2(e,0.),5),hz=waveHeight(p+vec2(0.,e),5);
  return normalize(vec3((h0-hx)*H/e,1.,(h0-hz)*H/e));
}
float causticAt(vec2 p,float depth){
  float e=0.06;depth=min(depth,4.)*1.6;p*=2.4;
  vec3 L=-uLightDir;
  vec3 n0=causticNormal(p),nx=causticNormal(p+vec2(e,0.)),nz=causticNormal(p+vec2(0.,e));
  vec3 r0=refract(L,n0,0.75),rx=refract(L,nx,0.75),rz=refract(L,nz,0.75);
  vec2 a0=p+r0.xz/max(-r0.y,0.1)*depth,ax=p+vec2(e,0.)+rx.xz/max(-rx.y,0.1)*depth,az=p+vec2(0.,e)+rz.xz/max(-rz.y,0.1)*depth;
  vec2 u=ax-a0,v=az-a0;float area=abs(u.x*v.y-u.y*v.x);
  float c=e*e/max(area,1e-5);return clamp(pow(c,1.6),0.,10.);
}
// returns rgb visibility, sss in .a of out param
vec3 sampleShadow(vec3 pp,vec3 n,float dither,bool sss,out float blockerD){
  blockerD=0.;
  float f=shadowF(pp);float wt=worldTexel(f);
  vec3 off=n*(wt*1.6+0.015);if(sss)off=uLightDir*(wt*2.+0.05);
  vec3 sc=toShadow(pp+off);
  if(outsideShadow(sc))return vec3(-1.);
  f=shadowF(pp+off);float upb=uvPerBlock(f);
  float bias=wt*0.5/(4.*uShadowRadius)+0.00005;
  float ref=sc.z-bias;
  float sum=0.;float cnt=0.;
  for(int i=0;i<6;i++){
    vec2 o=vogelDisk(i,6,dither)*0.9*upb;
    float d=texture(uShadowRaw,sc.xy+o).r;
    if(d<ref){sum+=d;cnt+=1.;}
  }
  vec3 vis;
  if(cnt<0.5){vis=vec3(1.);}
  else{
    float bd=(ref-sum/cnt)*4.*uShadowRadius;blockerD=bd;
    float pen=clamp(bd*0.018*SUN_SOFTNESS,wt*0.6,1.2);
    float s=0.;
    for(int i=0;i<SHADOW_SAMPLES;i++){
      vec2 o=vogelDisk(i,SHADOW_SAMPLES,dither)*pen*upb;
      s+=texture(uShadowCmp,vec3(sc.xy+o,ref));
    }
    vis=vec3(s/float(SHADOW_SAMPLES));
  }
  #ifdef CAUSTICS
  float wd=texture(uShadowWater,sc.xy).r;
  if(wd<ref-0.0004){
    float depth=(ref-wd)*4.*uShadowRadius;
    vec3 surf=pp+uLightDir*depth+uCamPos;
    float c=causticAt(surf.xz,depth);
    vis*=exp(-WATER_ABSORB*depth)*mix(1.,c,CAUSTIC_STRENGTH*saturate(depth*0.9));
  }
  #endif
  return vis;
}
float shadowSimple(vec3 pp,vec3 n){
  float f=shadowF(pp);float wt=worldTexel(f);
  vec3 sc=toShadow(pp+n*(wt*1.6+0.02));
  if(outsideShadow(sc))return -1.;
  float bias=wt*0.5/(4.*uShadowRadius)+0.00005;
  return texture(uShadowCmp,vec3(sc.xy,sc.z-bias));
}
`;

GLSL.raytrace = `
float edgeFade(vec2 uv){vec2 e=smoothstep(0.,0.08,uv)*smoothstep(1.,0.92,uv);return e.x*e.y;}
vec3 rayTrace(vec3 vp,vec3 dir,float dither,sampler2D depthTex,int steps,out bool hit){
  hit=false;float stepL=0.12+0.04*dither;vec3 pos=vp,prev=vp;
  for(int i=0;i<steps;i++){
    stepL*=1.28;prev=pos;pos+=dir*stepL;
    vec3 sp=viewToScreen(pos);
    if(outsideScreen(sp.xy)||sp.z>=1.||pos.z>-uNear)break;
    float d=texture(depthTex,sp.xy).r;if(d<HAND_DEPTH)continue;
    float sz=screenToView(vec3(sp.xy,d)).z;
    if(pos.z<sz&&sz-pos.z<stepL*2.2+0.25){
      vec3 a=prev,b=pos;
      for(int j=0;j<5;j++){vec3 m=(a+b)*.5;vec3 ms=viewToScreen(m);float dz=screenToView(vec3(ms.xy,texture(depthTex,ms.xy).r)).z;if(m.z<dz)b=m;else a=m;}
      sp=viewToScreen(b);
      if(texture(depthTex,sp.xy).r>=1.)return sp;
      hit=true;return sp;
    }
  }
  return vec3(0.);
}
`;

GLSL.clouds = `
float cloudDensity(vec3 p){
  float lo=CLOUD_ALT,hi=CLOUD_ALT+70.;
  float h=(p.y-lo)/(hi-lo);if(h<0.||h>1.)return 0.;
  vec2 q=p.xz*0.0042+vec2(uTime*0.004,uTime*0.0016);
  float cov=mix(CLOUD_COVERAGE,0.82,uRain);
  float base=fbm(q,4);
  float shape=saturate(h*5.)*saturate((1.-h)*2.2);
  float d=saturate((base-(1.-cov))*3.2)*shape;
  if(d>0.)d=saturate(d-(fbm(q*5.3+h*1.7,2)-0.5)*0.35);
  return d;
}
vec4 renderClouds(vec3 dir,vec3 direct,vec3 ambient,float dither){
  if(dir.y<=0.02)return vec4(0.,0.,0.,1.);
  float lo=CLOUD_ALT,hi=CLOUD_ALT+70.;float cy=uCamPos.y;
  float t0=max((lo-cy)/dir.y,0.),t1=(hi-cy)/dir.y;if(t1<=0.)return vec4(0.,0.,0.,1.);
  t1=min(t1,t0+700.);
  float stepL=(t1-t0)/float(CLOUD_STEPS);
  float T=1.;vec3 S=vec3(0.);float mu=dot(dir,uLightDir);
  float phase=mix(henyeyGreenstein(mu,0.65),henyeyGreenstein(mu,-0.25),0.35)*4.*PI;
  for(int i=0;i<CLOUD_STEPS;i++){
    vec3 p=uCamPos+dir*(t0+stepL*(float(i)+dither));
    float d=cloudDensity(p);if(d<=0.001)continue;
    float od=0.;for(int j=1;j<=3;j++)od+=cloudDensity(p+uLightDir*float(j)*float(j)*7.);
    float ext=d*stepL*0.035;
    float sun=exp(-od*1.4)*(1.-exp(-d*2.))*1.6+exp(-od*0.35)*0.25;
    vec3 L=direct*sun*phase+ambient*(0.55+0.45*saturate((p.y-lo)/70.));
    S+=T*(1.-exp(-ext))*L;T*=exp(-ext);if(T<0.03)break;
  }
  float fade=smoothstep(4000.,1800.,t0);
  return vec4(S*fade,mix(1.,T,fade));
}
`;

// ---------- programs ----------
const VS_FULL = `
out vec2 vUV;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUV=p;gl_Position=vec4(p*2.-1.,0.,1.);}
`;

GLSL.terrainVS = `
layout(location=0) in vec3 aPos;layout(location=1) in uvec4 aInfo;layout(location=2) in uvec4 aLight;
uniform vec3 uChunkOffset;uniform mat3 uHandRot;uniform int uShadowPass;
out vec2 vUV;out vec3 vPlayer;out vec3 vLight;
flat out int vTile,vMat,vFlags;flat out vec3 vN,vT,vB;
const vec3 NRM[6]=vec3[6](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1));
const vec3 TAN[6]=vec3[6](vec3(0,0,-1),vec3(0,0,1),vec3(1,0,0),vec3(1,0,0),vec3(1,0,0),vec3(-1,0,0));
const vec3 BIT[6]=vec3[6](vec3(0,-1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1),vec3(0,-1,0),vec3(0,-1,0));
void main(){
  vec3 p=aPos+uChunkOffset;
  int face=int(aInfo.x);vTile=int(aInfo.y);vMat=int(aInfo.z);uint c=aInfo.w;vFlags=int(aLight.w);
  vUV=vec2(float(c&1u),float(c>>1u));
  vN=uHandRot*NRM[face];vT=uHandRot*TAN[face];vB=uHandRot*BIT[face];
  vLight=vec3(aLight.xyz)/255.;
  #ifdef WAVING
  if((vFlags&1)!=0&&vMat!=MAT_HAND){
    vec3 wp=p+uCamPos;float t=uTime*(1.+uRain*1.5);
    bool plant=vMat==MAT_PLANT||vMat==MAT_FLOWER;
    float amp=(plant?0.085:0.03)*(1.+uRain*1.2);
    vec2 w=vec2(sin(wp.x*0.63+wp.z*0.31+t*1.9)+0.5*sin(t*3.1+wp.z*1.7),cos(wp.z*0.71+wp.x*0.22+t*1.6)+0.5*sin(t*2.7+wp.x*1.3));
    p.xz+=w*amp;if(!plant)p.y+=sin(t*2.2+wp.x+wp.z)*amp*0.4;
  }
  #endif
  vPlayer=p;
  if(uShadowPass==1){
    vec4 cc=uShadowMat*vec4(p,1.);float f=length(cc.xy)*SD+(1.-SD);cc.xy/=f;gl_Position=cc;
  }else gl_Position=uProj*uView*vec4(p,1.);
}
`;

GLSL.terrainShadowFS = `
uniform sampler2DArray uBlockTex;
in vec2 vUV;in vec3 vPlayer;in vec3 vLight;flat in int vTile,vMat,vFlags;flat in vec3 vN,vT,vB;
void main(){
  if(vMat==MAT_GLASS||vMat==MAT_TORCH)discard;
  if((vFlags&2)!=0&&texture(uBlockTex,vec3(vUV,float(vTile))).a<0.5)discard;
}
`;

GLSL.terrainGFS = `
uniform sampler2DArray uBlockTex;uniform int uHand;
in vec2 vUV;in vec3 vPlayer;in vec3 vLight;flat in int vTile,vMat,vFlags;flat in vec3 vN,vT,vB;
layout(location=0) out vec4 oAlb;layout(location=1) out vec4 oNrm;layout(location=2) out vec4 oLight;
const vec3 BTINT[14]=vec3[14](vec3(0.),vec3(0.33,0.60,0.21),vec3(0.46,0.66,0.30),vec3(0.27,0.47,0.17),vec3(0.36,0.42,0.22),vec3(0.26,0.76,0.13),vec3(0.70,0.66,0.27),vec3(0.62,0.54,0.31),vec3(0.72,0.67,0.29),vec3(0.38,0.58,0.40),vec3(0.50,0.64,0.56),vec3(0.42,0.72,0.32),vec3(0.33,0.70,0.24),vec3(0.46,0.60,0.45));
vec3 biomeTint(vec3 wp,int t){
  float n=valueNoise(wp.xz/110.)*0.7+valueNoise(wp.xz/31.)*0.3;
  if(t==31)return vec3(0.8);
  if(t<=0||t>13)return mix(vec3(0.36,0.66,0.24),vec3(0.58,0.68,0.27),n);
  return BTINT[t]*(0.9+0.2*n);
}
void main(){
  vec4 tex=texture(uBlockTex,vec3(vUV,float(vTile)));
  if((vFlags&2)!=0&&tex.a<0.5)discard;
  vec3 alb=tex.rgb;
  vec3 wp=vPlayer+uCamPos;
  int bt=vFlags>>3;
  if(vMat==MAT_GRASS||vMat==MAT_PLANT)alb*=biomeTint(wp,bt)*1.25;
  else if(vMat==MAT_LEAVES)alb*=bt==31?vec3(1.):biomeTint(wp,bt)*vec3(0.92,1.02,0.9);
  vec3 n=normalize(vN);
  bool cut=(vFlags&2)!=0;
  float smooth_=cut?(vMat==MAT_GLASS?0.95:0.25):tex.a;
  float metal=0.;if(!cut&&tex.a>0.89){metal=1.;smooth_=0.72;}
  #ifdef NORMAL_MAP
  if(vMat!=MAT_PLANT&&vMat!=MAT_FLOWER&&vMat!=MAT_TORCH&&vMat!=MAT_GLASS){
    ivec3 tc=ivec3(clamp(ivec2(vUV*16.),0,15),vTile);
    float h0=luminance(texelFetch(uBlockTex,tc,0).rgb);
    float hx=luminance(texelFetch(uBlockTex,ivec3((tc.x+1)&15,tc.y,vTile),0).rgb);
    float hy=luminance(texelFetch(uBlockTex,ivec3(tc.x,(tc.y+1)&15,vTile),0).rgb);
    float dist=length(vPlayer);
    vec2 g=vec2(hx-h0,hy-h0)*1.6*saturate(1.-dist/48.);
    n=normalize(n-g.x*normalize(vT)-g.y*normalize(vB));
  }
  #endif
  if(vMat==MAT_PLANT||vMat==MAT_FLOWER)n=vec3(0.,1.,0.);
  int mat=uHand==1?MAT_HAND:vMat;
  float emis=vMat==MAT_TORCH?1.:0.;
  oAlb=vec4(alb,float(mat)/255.);
  oNrm=vec4(octEncode(n),smooth_,metal+emis*2.);
  oLight=vec4(vLight.x,vLight.y,vLight.z,vMat==MAT_LEAVES||vMat==MAT_PLANT||vMat==MAT_FLOWER?1.:0.);
}
`;

GLSL.entityVS = `
layout(location=0) in vec3 aPos;layout(location=1) in vec3 aNrm;
uniform mat4 uModel;uniform int uShadowPass;
out vec3 vPlayer;out vec3 vN;out vec3 vObj;
void main(){
  vec4 p=uModel*vec4(aPos,1.);vPlayer=p.xyz;vN=normalize(mat3(uModel)*aNrm);vObj=aPos;
  if(uShadowPass==1){vec4 cc=uShadowMat*p;float f=length(cc.xy)*SD+(1.-SD);cc.xy/=f;gl_Position=cc;}
  else gl_Position=uProj*uView*p;
}
`;
GLSL.entityShadowFS = `void main(){}`;
GLSL.entityGFS = `
uniform vec3 uColor;uniform vec3 uColor2;uniform vec2 uEntLight;uniform int uFace;uniform float uHurt;uniform int uMat;uniform vec3 uTexScale;uniform float uEmis;
in vec3 vPlayer;in vec3 vN;in vec3 vObj;
layout(location=0) out vec4 oAlb;layout(location=1) out vec4 oNrm;layout(location=2) out vec4 oLight;
void main(){
  vec3 q=floor((vObj+0.5)*uTexScale);
  float h=hash13(q+floor(uColor*31.));
  vec3 c=uColor*(0.82+h*0.3);
  if(uFace==1&&vObj.z>0.499){
    vec2 f=(vObj.xy+0.5)*8.;ivec2 fi=ivec2(f);
    if(fi.y==4&&(fi.x==2||fi.x==5))c=uColor2;
    if(fi.y==2&&fi.x>=3&&fi.x<=4)c=uColor*0.45;
  }
  if(uFace==2&&vObj.z>0.499){
    vec2 f=(vObj.xy+0.5)*8.;ivec2 fi=ivec2(f);
    if(fi.y>=2&&fi.y<=3&&fi.x>=2&&fi.x<=5)c=uColor2;
    if(fi.y==2&&(fi.x==3||fi.x==4))c=uColor2*0.4;
    if(fi.y==5&&(fi.x==1||fi.x==6))c=vec3(0.05);
  }
  if(uFace==3&&vObj.z>0.499){ // creeper
    vec2 f=(vObj.xy+0.5)*8.;ivec2 fi=ivec2(f);
    if(fi.y>=4&&fi.y<=5&&(fi.x==1||fi.x==2||fi.x==5||fi.x==6))c=uColor2;
    if(fi.y>=1&&fi.y<=3&&(fi.x==3||fi.x==4))c=uColor2;
    if(fi.y>=0&&fi.y<=2&&(fi.x==2||fi.x==5))c=uColor2;
  }
  if(uFace==5&&vObj.z>0.499){ // villager: green eyes, a heavy brow
    vec2 f=(vObj.xy+0.5)*8.;ivec2 fi=ivec2(f);
    if(fi.y==4&&(fi.x==2||fi.x==5))c=uColor2;
    if(fi.y==5&&fi.x>=1&&fi.x<=6)c*=0.7;
  }
  if(uFace==6&&vObj.z>0.499){ // enderman and dragon: a strip of glowing purple eyes
    vec2 f=(vObj.xy+0.5)*8.;ivec2 fi=ivec2(f);
    if(fi.y==4&&(fi.x==1||fi.x==2||fi.x==5||fi.x==6))c=uColor2*1.6;
    if(fi.y==3&&(fi.x==2||fi.x==5))c=uColor2*0.7;
  }
  if(uFace==4&&vObj.z>0.499){ // spider: eight red eyes
    vec2 f=(vObj.xy+0.5)*8.;ivec2 fi=ivec2(f);
    if((fi.y==4&&(fi.x==1||fi.x==2||fi.x==5||fi.x==6))||(fi.y==5&&(fi.x==3||fi.x==4))||(fi.y==3&&(fi.x==2||fi.x==5)))c=uColor2;
  }
  c=mix(c,vec3(1.,0.15,0.1),uHurt*0.6);
  oAlb=vec4(c,float(uMat)/255.);
  oNrm=vec4(octEncode(normalize(vN)),0.25,uEmis*2.);
  oLight=vec4(uEntLight,1.,0.);
}
`;

GLSL.waterFS = `
in vec2 vUV;in vec3 vPlayer;in vec3 vLight;flat in int vTile,vMat,vFlags;flat in vec3 vN,vT,vB;
layout(location=0) out vec4 oW;
void main(){
  vec3 n=normalize(vN);float dist=length(vPlayer);
  #ifdef WATER_WAVES
  if(n.y>0.5){vec3 wp=vPlayer+uCamPos;n=waterNormal(wp.xz,dist,WAVE_ITERS);}
  #endif
  if(n.y>0.5&&uRippleCount>0){vec2 g=entityRipples(vPlayer.xz);n=normalize(n+vec3(g.x,0.,g.y)*1.1);}
  oW=vec4(octEncode(n),dist,0.5+vLight.x*0.5);
}
`;

GLSL.deferredVS = `
out vec2 vUV;flat out vec3 vDirect;flat out vec3 vAmbient;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUV=p;gl_Position=vec4(p*2.-1.,0.,1.);getLightColors(vDirect,vAmbient);}
`;

GLSL.deferredFS = `
uniform sampler2D uGAlbedo,uGNormal,uGLight,uDepth;
uniform vec3 uSel;uniform float uSelOn,uBreak,uFlicker,uHeldLight;uniform vec2 uHandLight;
in vec2 vUV;flat in vec3 vDirect;flat in vec3 vAmbient;
layout(location=0) out vec4 oCol;
float puddle(vec3 wp,vec3 n,float sky){
  float up=smoothstep(0.8,0.98,n.y),exp_=smoothstep(0.86,0.99,sky);
  float nz=fbm(wp.xz*0.11,3);
  return uWetness*up*exp_*smoothstep(0.52,0.6,nz+uWetness*0.22);
}
float ggx(vec3 n,vec3 v,vec3 l,float rough){
  vec3 h=normalize(v+l);float NdotH=saturate(dot(n,h)),NdotL=saturate(dot(n,l)),NdotV=saturate(dot(n,v))+1e-4;
  float a=rough*rough,a2=a*a;float d=NdotH*NdotH*(a2-1.)+1.;float D=a2/(PI*d*d);
  float k=a*0.5;float G=NdotL/(NdotL*(1.-k)+k)*NdotV/(NdotV*(1.-k)+k);
  return D*G/(4.*NdotV)*PI;
}
float schlick(float c,float f0){return f0+(1.-f0)*pow(1.-saturate(c),5.);}
float contactShadow(vec3 vp,vec3 vl,float dither){
  vec3 pos=vp;float stepL=0.06;
  for(int i=0;i<10;i++){
    pos+=vl*stepL*(1.+dither*0.5);stepL*=1.18;
    vec3 sp=viewToScreen(pos);if(outsideScreen(sp.xy))return 1.;
    float d=texture(uDepth,sp.xy).r;if(d<HAND_DEPTH)continue;
    float sz=screenToView(vec3(sp.xy,d)).z;
    if(pos.z<sz-0.02&&sz-pos.z<0.35)return 0.;
  }
  return 1.;
}
float ssao(vec3 vp,vec3 vn,float dither){
  float occ=0.;
  for(int i=0;i<SSAO_SAMPLES;i++){
    vec2 r=hash22(vec2(float(i)*7.13+dither*13.,dither*3.1+float(i)));
    float ph=r.x*TAU,ct=sqrt(r.y),st=sqrt(1.-r.y);
    vec3 t=normalize(cross(abs(vn.y)<0.9?vec3(0,1,0):vec3(1,0,0),vn)),b=cross(vn,t);
    vec3 dir=t*cos(ph)*st+b*sin(ph)*st+vn*ct;
    float sc=mix(0.08,1.,pow((float(i)+dither)/float(SSAO_SAMPLES),2.))*0.7;
    vec3 p=vp+dir*sc+vn*0.02;
    vec3 sp=viewToScreen(p);if(outsideScreen(sp.xy))continue;
    float d=texture(uDepth,sp.xy).r;if(d<HAND_DEPTH)continue;
    float sz=screenToView(vec3(sp.xy,d)).z;
    occ+=step(p.z+0.03,sz)*smoothstep(0.,1.,0.7/abs(vp.z-sz));
  }
  return 1.-occ/float(SSAO_SAMPLES)*0.85;
}
void main(){
  float depth=texture(uDepth,vUV).r;
  vec3 vp=screenToView(vec3(vUV,depth));vec3 pp=viewToPlayer(vp);vec3 wdir=normalize(viewToPlayer(screenToView(vec3(vUV,1.))));
  float dither=ign(gl_FragCoord.xy);
  if(depth>=1.){
    vec3 sky=getSky(wdir,true);
    #ifdef CLOUDS
    if(uDim==0){vec4 cl=renderClouds(wdir,vDirect,vAmbient,dither);sky=sky*cl.a+cl.rgb;}
    #endif
    oCol=vec4(sky,1.);return;
  }
  vec4 ga=texture(uGAlbedo,vUV),gn=texture(uGNormal,vUV),gl=texture(uGLight,vUV);
  int mat=int(ga.a*255.+0.5);
  vec3 alb=toLinear(ga.rgb);vec3 n=octDecode(gn.xy);float smooth_=gn.z;float metal=mod(gn.w,2.);float emis=step(1.5,gn.w);
  float sky=gl.r,blk=gl.g,vao=gl.b;bool sss=gl.a>0.5;
  vec3 V=-normalize(pp);vec3 wp=pp+uCamPos;
  if(mat==MAT_HAND){sky=uHandLight.x;blk=max(uHandLight.y,uHeldLight);}
  blk=max(blk,saturate((uHeldLight*15.-length(pp))/15.));
  // wet surfaces & puddles
  float wet=uWetness*smoothstep(0.86,0.99,sky);
  float pud=mat==MAT_HAND?0.:puddle(wp,n,sky);
  alb*=mix(1.,0.62,max(wet*0.7,pud));
  smooth_=max(smooth_,mix(wet*0.45,0.96,pud));
  if(pud>0.){vec2 rr=rainRipple(wp.xz);n=normalize(n+vec3(rr.x,0.,rr.y)*0.4*pud);}
  vec3 L=uLightDir;float NdotL=dot(n,L);
  // ----- sun / moon -----
  vec3 sun=vec3(0.);
  if(luminance(vDirect)>1e-5){
    vec3 vis=vec3(1.);
    float bd=0.;
    if(mat==MAT_HAND){vis=vec3(smoothstep(0.85,0.95,sky));}
    else{
      #ifdef SHADOWS
      if(NdotL>0.||sss){
        vis=sampleShadow(pp,n,dither,sss&&NdotL<=0.,bd);
        if(vis.x<0.)vis=vec3(smoothstep(0.85,0.95,sky));
      }else vis=vec3(0.);
      #else
      vis=vec3(smoothstep(0.85,0.95,sky));
      #endif
      #ifdef CONTACT_SHADOWS
      if(NdotL>0.&&luminance(vis)>0.01&&length(pp)<40.)vis*=contactShadow(vp+mat3(uView)*n*0.01,normalize(mat3(uView)*L),dither);
      #endif
    }
    float diff=saturate(NdotL);
    if(sss){
      float trans=exp(-bd*1.3)*(mat==MAT_LEAVES?0.55:0.7);
      float mu=dot(-V,L);float fwd=henyeyGreenstein(mu,0.55)*4.*PI;
      diff=mat==MAT_LEAVES?mix(diff,0.5,0.35):0.65;
      sun+=vDirect*vis*alb*trans*fwd*0.35;
    }
    sun+=vDirect*vis*alb*diff*(1.-metal);
    if(smooth_>0.05){
      float f0=metal>0.5?0.9:0.04;float F=schlick(dot(normalize(V+L),V),f0);
      vec3 spec=vec3(ggx(n,V,L,max(1.-smooth_,0.05)))*F*saturate(NdotL);
      if(metal>0.5)spec*=alb;
      sun+=vDirect*vis*min(spec,vec3(40.));
    }
  }
  // ----- ambient -----
  float ao=mix(1.,vao,0.75)*(0.35+0.65*vao);
  #ifdef SSAO
  if(mat!=MAT_HAND)ao*=ssao(vp,normalize(mat3(uView)*n),dither);
  #endif
  float skyL=pow(sky,3.2);
  float up=n.y*0.5+0.5;
  vec3 amb=vAmbient*(uDim>0?1.:skyL)*(0.55+0.45*up)*AMBIENT_STRENGTH;
  amb+=vec3(0.0025,0.0028,0.0035)*(1.-skyL);
  float bl=pow(blk,2.6)*BLOCKLIGHT_STRENGTH*uFlicker;
  vec3 blkC=vec3(1.,0.58,0.27)*bl*1.15;
  vec3 col=sun+alb*(amb+blkC)*ao*(1.-metal*0.6);
  if(emis>0.5)col+=alb*alb*EMISSIVE_STRENGTH*uFlicker;
  // selection outline + breaking cracks
  if(uSelOn>0.5&&mat!=MAT_HAND){
    vec3 q=pp-uSel;
    if(all(greaterThan(q,vec3(-0.004)))&&all(lessThan(q,vec3(1.004)))){
      vec3 e=min(q,1.-q);vec3 an=abs(n);
      float d=an.x>0.5?min(e.y,e.z):an.y>0.5?min(e.x,e.z):min(e.x,e.y);
      float px=length(pp)*0.0018+0.004;
      col=mix(col,vec3(0.),smoothstep(px*2.,px,d)*0.85);
      if(uBreak>0.){
        vec2 uv=an.x>0.5?q.zy:an.y>0.5?q.xz:q.xy;
        float c=abs(valueNoise(uv*7.+31.)-0.5)+abs(valueNoise(uv*15.+7.)-0.5)*0.5;
        col*=1.-smoothstep(uBreak*0.12,uBreak*0.12-0.02,c)*0.85;
      }
    }
  }
  oCol=vec4(col,1.);
}
`;

GLSL.vlFS = `
uniform sampler2D uWaterDepth;
in vec2 vUV;flat in vec3 vDirect;flat in vec3 vAmbient;
layout(location=0) out vec4 oVL;
void main(){
#if defined(VOLUMETRIC) && defined(SHADOWS)
  float d=texture(uWaterDepth,vUV).r;
  if(d<HAND_DEPTH)d=1.;
  vec3 pp=viewToPlayer(screenToView(vec3(vUV,d)));
  float dist=d>=1.?uShadowRadius:length(pp);vec3 dir=normalize(pp);
  float maxD=min(dist,uShadowRadius*0.9);float stepL=maxD/float(VL_STEPS);
  float dither=ign(gl_FragCoord.xy);bool uw=uEyeInWater==1;
  vec3 acc=vec3(0.);
  for(int i=0;i<VL_STEPS;i++){
    float t=stepL*(float(i)+dither);vec3 p=dir*t;
    vec3 sc=toShadow(p);
    float vis=1.;
    if(!outsideShadow(sc)){
      vis=texture(uShadowCmp,vec3(sc.xy,sc.z-0.0003));
      float wd=texture(uShadowWater,sc.xy).r;
      if(wd<sc.z-0.0005&&!uw)vis*=0.;
      else if(wd<sc.z-0.0005){float wdp=(sc.z-wd)*4.*uShadowRadius;acc+=vis*exp(-WATER_ABSORB*(t+wdp))*(0.6+0.8*valueNoise((p.xz+uCamPos.xz+p.y*0.3)*0.7+uTime*0.6));continue;}
    }
    if(uw)acc+=vis*exp(-WATER_ABSORB*t);
    else{float h=p.y+uCamPos.y;acc+=vec3(vis*exp(-max(h-SEA_LEVEL-12.,0.)/38.));}
  }
  acc*=stepL;
  float mu=dot(dir,uLightDir);vec3 vl;
  if(uw){float ph=mix(1.,henyeyGreenstein(mu,0.6)*4.*PI,0.6);vl=vDirect*vec3(0.25,0.75,0.8)*ph*acc*0.02*VL_DENSITY;}
  else{
    float low=saturate(1.-abs(uSunDir.y)*3.5);
    float ph=mix(1.,henyeyGreenstein(mu,0.72)*4.*PI,0.7);
    vl=vDirect*ph*acc*0.0016*VL_DENSITY*(1.+uRain*3.+low*2.5)*mix(0.35,1.,uEyeSky);
  }
  oVL=vec4(vl,1.);
#else
  oVL=vec4(0.);
#endif
}
`;

GLSL.compositeFS = `
uniform sampler2D uHdr,uGAlbedo,uGNormal,uGLight,uDepth,uWaterTex,uWaterDepth,uVL;
in vec2 vUV;flat in vec3 vDirect;flat in vec3 vAmbient;
layout(location=0) out vec4 oCol;
float schlick(float c,float f0){return f0+(1.-f0)*pow(1.-saturate(c),5.);}
float ggx(vec3 n,vec3 v,vec3 l,float rough){
  vec3 h=normalize(v+l);float NdotH=saturate(dot(n,h)),NdotL=saturate(dot(n,l)),NdotV=saturate(dot(n,v))+1e-4;
  float a=rough*rough,a2=a*a;float d=NdotH*NdotH*(a2-1.)+1.;float D=a2/(PI*d*d);
  float k=a*0.5;float G=NdotL/(NdotL*(1.-k)+k)*NdotV/(NdotV*(1.-k)+k);
  return D*G/(4.*NdotV)*PI;
}
vec3 waterInscatter(float dist,float skyL){
  vec3 sc=vec3(0.03,0.19,0.23);
  vec3 light=vAmbient*(0.2+0.8*skyL*skyL)+vDirect*0.07*skyL*skyL;
  return sc*light*(1.-exp(-(WATER_ABSORB+0.03)*dist));
}
float puddle(vec3 wp,vec3 n,float sky){
  float up=smoothstep(0.8,0.98,n.y),exp_=smoothstep(0.86,0.99,sky);
  float nz=fbm(wp.xz*0.11,3);
  return uWetness*up*exp_*smoothstep(0.52,0.6,nz+uWetness*0.22);
}
vec3 traceReflection(vec3 vp,vec3 R,float skyL,float dither){
  vec3 refl=mix(vAmbient*0.03,getSky(R,false),skyL*skyL);
  vec3 vR=normalize(playerToView(R));
  if(vR.z<0.){vec3 s=viewToScreen(vR*1000.);if(!outsideScreen(s.xy)&&texture(uDepth,s.xy).r>=1.)refl=mix(refl,texture(uHdr,s.xy).rgb*skyL*skyL,edgeFade(s.xy));}
  #ifdef SSR
  bool hit;vec3 hp=rayTrace(vp,vR,dither,uDepth,SSR_STEPS,hit);
  if(hit)refl=mix(refl,texture(uHdr,hp.xy).rgb,edgeFade(hp.xy));
  #endif
  return refl;
}
void main(){
  vec2 uv=vUV;vec3 color=texture(uHdr,uv).rgb;
  float d1=texture(uDepth,uv).r,d0=texture(uWaterDepth,uv).r;
  vec4 wt=texture(uWaterTex,uv);
  int mat=int(texture(uGAlbedo,uv).a*255.+0.5);
  bool hand=d1<HAND_DEPTH;
  vec3 vp0=screenToView(vec3(uv,d0)),vp1=screenToView(vec3(uv,d1));
  vec3 pp0=viewToPlayer(vp0);vec3 wdir=normalize(viewToPlayer(screenToView(vec3(uv,1.))));vec3 V=-wdir;
  float dither=ign(gl_FragCoord.xy);
  bool water=wt.w>0.25&&d0<d1-1e-7&&!hand;
  if(water){
    vec3 n=octDecode(wt.xy);float skyL=(wt.w-0.5)*2.;
    if(uEyeInWater==1){
      if(dot(n,V)<0.)n=-n;
      vec3 T=refract(wdir,-n,1.33);
      float F=schlick(abs(dot(V,n)),0.02);
      if(dot(T,T)<1e-4){color=waterInscatter(24.,uEyeSky)*1.4;}
      else{vec2 ruv=clamp(uv+(n.xz)*0.03,0.,1.);color=texture(uHdr,ruv).rgb*(1.-F)+waterInscatter(8.,uEyeSky)*F*2.;}
    }else{
      vec2 ruv=uv;
      #ifdef REFRACTION
      float lin0=-vp0.z,lin1=-vp1.z;
      vec3 vn=playerToView(n),vf=playerToView(vec3(0.,1.,0.));
      vec2 off=(vn.xy-vf.xy)*0.11*REFRACTION_STRENGTH*saturate((lin1-lin0)*0.3)/(1.+lin0*0.04);
      vec2 cand=uv+off;
      if(!outsideScreen(cand)&&texture(uDepth,cand).r>d0&&texture(uWaterTex,cand).w>0.25)ruv=cand;
      #endif
      vec3 under=texture(uHdr,ruv).rgb;float du=texture(uDepth,ruv).r;
      float dist=du>=1.?64.:length(screenToView(vec3(ruv,du))-vp0);
      under=under*exp(-WATER_ABSORB*dist)+waterInscatter(dist,skyL);
      vec3 R=reflect(wdir,n);R.y=max(R.y,0.01);R=normalize(R);
      vec3 refl=traceReflection(vp0,R,skyL,dither);
      float F=schlick(dot(n,V),0.02);
      color=mix(under,refl,F);
      float sh=smoothstep(0.85,0.95,skyL);
      #ifdef SHADOWS
      float s=shadowSimple(pp0,vec3(0.,1.,0.));if(s>=0.)sh=s;
      #endif
      color+=min(ggx(n,V,uLightDir,0.03)*schlick(dot(normalize(V+uLightDir),V),0.02)*vDirect*sh,vec3(80.));
    }
  }else if(d1<1.&&!hand){
    vec3 n=octDecode(texture(uGNormal,uv).xy);float s=texture(uGNormal,uv).z;float metal=mod(texture(uGNormal,uv).w,2.);
    vec4 gl=texture(uGLight,uv);vec3 wp=pp0+uCamPos;
    float wet=uWetness*smoothstep(0.86,0.99,gl.r);
    float pud=puddle(wp,n,gl.r);
    s=max(s,mix(wet*0.45,0.96,pud));
    if(pud>0.){vec2 rr=rainRipple(wp.xz);n=normalize(n+vec3(rr.x,0.,rr.y)*0.4*pud);}
    if(s>0.45&&mat!=MAT_PLANT&&mat!=MAT_FLOWER){
      vec3 R=reflect(wdir,n);
      vec3 refl=traceReflection(vp0,R,gl.r,dither);
      float w=smoothstep(0.45,0.85,s);
      float NdotV=saturate(dot(n,V));
      vec3 f0=metal>0.5?vec3(0.9):vec3(0.04);
      vec3 F=f0+(1.-f0)*pow(1.-NdotV,5.)*s;
      vec3 tint=metal>0.5?toLinear(texture(uGAlbedo,uv).rgb):vec3(1.);
      color=mix(color,refl*tint,F*w);
    }
  }
  // ----- fog -----
  float dist=length(pp0);
  if(hand){}
  else if(uEyeInWater==1){
    float fd=d0>=1.?60.:dist;
    color=color*exp(-WATER_ABSORB*fd)+waterInscatter(fd,uEyeSky);
  }else if(d0<1.){
    float border=smoothstep(uFogFar*0.72,uFogFar,length(pp0.xz));
    float low=saturate(1.-abs(uSunDir.y)*4.);
    float heightF=exp(-max(pp0.y+uCamPos.y-SEA_LEVEL-24.,0.)/55.);
    float dens=FOG_DENSITY*0.0011*(1.+uRain*7.+low*1.5)*heightF;
    float fogAmt=max(1.-exp(-dist*dens),border);
    vec3 fogCol=getSky(normalize(vec3(wdir.x,max(wdir.y,0.03),wdir.z)),false);
    fogCol*=mix(0.12,1.,uEyeSky*uEyeSky);
    if(border>0.){
      vec3 bg=texture(uHdr,uv).rgb;
      if(d1>=1.)fogCol=mix(fogCol,bg,0.);
    }
    color=mix(color,fogCol,fogAmt);
  }
  // ----- volumetric light (depth-aware upsample of the half-res buffer) -----
  #if defined(VOLUMETRIC) && defined(SHADOWS)
  if(!hand){
    vec2 hs=1./(uRes*0.5);vec3 vl=vec3(0.);float ws=0.;float dc=-vp0.z;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 o=vec2(x,y)*hs;float ds=linearizeDepth(texture(uWaterDepth,uv+o).r);
      float w=1./(1.+abs(ds-dc)*4./max(dc,1.));vl+=texture(uVL,uv+o).rgb*w;ws+=w;
    }
    color+=vl/ws;
  }
  #endif
  // rain streaks
  if(uRain>0.01&&uEyeInWater==0){
    float st=0.;
    for(int l=0;l<2;l++){
      float sc=l==0?220.:140.;float sp=l==0?9.:6.5;
      vec2 rp=vec2(uv.x*uRes.x/uRes.y*sc+uv.y*sc*0.12,uv.y*(l==0?5.:3.5)+uTime*sp);
      float cid=floor(rp.x);float h=hash12(vec2(cid,3.1+float(l)));
      float seg=fract(rp.y+h*13.);
      st+=step(0.93,hash12(vec2(cid,floor(rp.y+h*13.))))*smoothstep(0.,0.5,seg)*smoothstep(1.,0.85,seg)*smoothstep(0.5,0.15,abs(fract(rp.x)-0.5))*(l==0?0.5:0.8);
    }
    color+=st*uRain*uEyeSky*(vAmbient*0.18+0.004);
  }
  color*=mix(1.,exp(-dist*0.6),uBlind);
  if(!(luminance(color)<1e5))color=vec3(0.);
  oCol=vec4(color,1.);
}
`;

GLSL.exposureFS = `
uniform sampler2D uComp,uExpo;uniform float uDt,uMaxLod;
layout(location=0) out vec4 oE;
void main(){
  vec3 a=textureLod(uComp,vec2(0.5),uMaxLod-1.).rgb*0.6+textureLod(uComp,vec2(0.5),uMaxLod).rgb*0.4;
  float target=clamp(0.18/max(luminance(a),1e-5),0.35,16.);
  float prev=texture(uExpo,vec2(0.5)).r;
  if(!(prev>0.)||prev>100.)prev=target;
  float speed=target>prev?1.1:2.2;
  oE=vec4(mix(prev,target,1.-exp(-uDt*speed)));
}
`;

GLSL.tonemapFS = `
uniform sampler2D uComp,uExpo;uniform float uHurt,uHealthLow;
in vec2 vUV;layout(location=0) out vec4 oCol;
vec3 acesFitted(vec3 c){
  const mat3 I=mat3(0.59719,0.07600,0.02840,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777);
  const mat3 O=mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602);
  c=I*c;vec3 a=c*(c+0.0245786)-0.000090537;vec3 b=c*(0.983729*c+0.4329510)+0.238081;return saturate(O*(a/b));
}
void main(){
  vec3 color=texture(uComp,vUV).rgb;
  #ifdef BLOOM
  vec3 bloom=vec3(0.);
  for(int i=2;i<=7;i++){
    float lod=float(i);vec2 px=exp2(lod)/uRes;
    bloom+=textureLod(uComp,vUV+px*vec2(0.5,0.5),lod).rgb+textureLod(uComp,vUV+px*vec2(-0.5,0.5),lod).rgb
          +textureLod(uComp,vUV+px*vec2(0.5,-0.5),lod).rgb+textureLod(uComp,vUV+px*vec2(-0.5,-0.5),lod).rgb;
  }
  bloom/=24.;
  color=mix(color,bloom,saturate(BLOOM_STRENGTH*(1.+float(uEyeInWater==1)*2.+uRain)));
  #endif
  float e=texture(uExpo,vec2(0.5)).r;
  color*=e*EXPOSURE;
  color=acesFitted(color);color=toGamma(color);
  float l=luminance(color);color=mix(vec3(l),color,SATURATION);
  color=saturate((color-0.5)*CONTRAST+0.5);
  vec2 v=vUV-0.5;color*=1.-dot(v,v)*0.55;
  float edge=smoothstep(0.2,0.75,length(v));
  color=mix(color,vec3(0.55,0.,0.),edge*uHurt*0.6);
  color=mix(color,color*vec3(1.,0.6,0.6),edge*uHealthLow*0.5);
  oCol=vec4(color,1.);
}
`;

GLSL.finalFS = `
uniform sampler2D uLdr;
in vec2 vUV;layout(location=0) out vec4 oCol;
vec3 fxaa(vec2 uv,vec2 inv){
  const vec3 lw=vec3(0.299,0.587,0.114);
  vec3 nw=texture(uLdr,uv+vec2(-1,-1)*inv).rgb,ne=texture(uLdr,uv+vec2(1,-1)*inv).rgb,sw=texture(uLdr,uv+vec2(-1,1)*inv).rgb,se=texture(uLdr,uv+vec2(1,1)*inv).rgb,m=texture(uLdr,uv).rgb;
  float lNW=dot(nw,lw),lNE=dot(ne,lw),lSW=dot(sw,lw),lSE=dot(se,lw),lM=dot(m,lw);
  float lMin=min(lM,min(min(lNW,lNE),min(lSW,lSE))),lMax=max(lM,max(max(lNW,lNE),max(lSW,lSE)));
  vec2 dir=vec2(-((lNW+lNE)-(lSW+lSE)),(lNW+lSW)-(lNE+lSE));
  float red=max((lNW+lNE+lSW+lSE)*0.03125,1./128.);float rcp=1./(min(abs(dir.x),abs(dir.y))+red);
  dir=clamp(dir*rcp,vec2(-8.),vec2(8.))*inv;
  vec3 A=0.5*(texture(uLdr,uv+dir*(1./3.-0.5)).rgb+texture(uLdr,uv+dir*(2./3.-0.5)).rgb);
  vec3 Bc=A*0.5+0.25*(texture(uLdr,uv-dir*0.5).rgb+texture(uLdr,uv+dir*0.5).rgb);
  float lB=dot(Bc,lw);return(lB<lMin||lB>lMax)?A:Bc;
}
void main(){
  vec2 inv=1./uRes;
  #ifdef FXAA
  vec3 c=fxaa(vUV,inv);
  #else
  vec3 c=texture(uLdr,vUV).rgb;
  #endif
  vec3 n=texture(uLdr,vUV+vec2(0.,inv.y)).rgb+texture(uLdr,vUV-vec2(0.,inv.y)).rgb+texture(uLdr,vUV+vec2(inv.x,0.)).rgb+texture(uLdr,vUV-vec2(inv.x,0.)).rgb;
  c=saturate(c+(c-n*0.25)*SHARPENING);
  c+=(ign(gl_FragCoord.xy)-0.5)/255.;
  oCol=vec4(c,1.);
}
`;
