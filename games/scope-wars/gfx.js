// Scope Wars on Lumenfall's renderer. Everything here draws into Lumenfall's G-buffer and shadow map, so Lumenfall's own
// sky, sun, soft shadows, clouds, water, god rays, fog, bloom and tone mapping (games/lumenfall/src/shaders.js) light the scene.
/* global Renderer, GLSL, VS_FULL, UNIT, SAMPLER_NAMES, M4 */
import { GN, SEA_Y, plantMeshes } from './world.js';
import { sniperMesh, rifleMesh, scopeMesh, knifeMesh, RIFLES, SCOPES } from './kit.js';

Object.assign(SAMPLER_NAMES, { uHeightTex: 15, uSplat: 16, uLeaves: 17, uNormTex: 18 });
const U = { height: 15, splat: 16, leaves: 17, norm: 18 };
export const PRESETS = {
  low: { resScale: .7, shadowRes: 1024, shadowSamples: 8, shadowRadius: 90, ssao: false, ssaoSamples: 6, ssr: false, ssrSteps: 12, vl: false, vlSteps: 8, clouds: true, cloudSteps: 8, caustics: false, contact: false, waveIters: 6, grass: 110, grassR: 26, lod: 34, strands: .6 },
  medium: { resScale: .9, shadowRes: 2048, shadowSamples: 10, shadowRadius: 110, ssao: true, ssaoSamples: 6, ssr: true, ssrSteps: 16, vl: true, vlSteps: 8, clouds: true, cloudSteps: 10, caustics: false, contact: false, waveIters: 8, grass: 180, grassR: 36, lod: 55, strands: .85 },
  high: { resScale: 1, shadowRes: 2048, shadowSamples: 16, shadowRadius: 120, ssao: true, ssaoSamples: 8, ssr: true, ssrSteps: 24, vl: true, vlSteps: 12, clouds: true, cloudSteps: 16, caustics: true, contact: true, waveIters: 10, grass: 256, grassR: 46, lod: 80, strands: 1 },
  ultra: { resScale: 1, shadowRes: 4096, shadowSamples: 24, shadowRadius: 140, ssao: true, ssaoSamples: 12, ssr: true, ssrSteps: 36, vl: true, vlSteps: 16, clouds: true, cloudSteps: 24, caustics: true, contact: true, waveIters: 12, grass: 340, grassR: 56, lod: 120, strands: 1 },
};

const MAPU = `
uniform vec3 uGrassA,uGrassB;uniform vec3 uLT[4];uniform vec4 uLayers;uniform float uSnow;uniform vec4 uBio;
uniform sampler2D uHeightTex,uSplat;
vec2 gridUV(vec2 xz){return ((xz+320.)*.5+.5)/${GN}.;}
float hAt(ivec2 c){return texelFetch(uHeightTex,clamp(c,ivec2(0),ivec2(${GN - 1})),0).r;}
float terrainH(vec2 xz){vec2 f=(xz+320.)*.5;ivec2 i=ivec2(floor(f));vec2 u=f-vec2(i);
  float a=hAt(i),b=hAt(i+ivec2(1,0)),c=hAt(i+ivec2(0,1)),d=hAt(i+ivec2(1,1));
  return u.x+u.y<1.?a+(b-a)*u.x+(c-a)*u.y:d+(c-d)*(1.-u.x)+(b-d)*(1.-u.y);}
vec3 grassCol(vec2 xz){return mix(uGrassA,uGrassB,smoothstep(.25,.75,fbm(xz*.045,3)))*(.82+.36*valueNoise(xz*.19));}
vec2 windAt(vec2 xz){float t=uTime;float g=valueNoise(xz*.045-vec2(t*.55,t*.3));g=.35+g*g*1.7;return vec2(1.,.45)*g*(.55+.45*sin(t*1.7+xz.x*.35+xz.y*.22))+vec2(sin(t*3.9+xz.x*1.7),cos(t*3.3+xz.y*1.9))*.14;}
void shadowPos(vec3 p){vec4 cc=uShadowMat*vec4(p,1.);float f=length(cc.xy)*SD+(1.-SD);cc.xy/=f;gl_Position=cc;}
uniform int uShadowPass;
`;
const FSMAP = MAPU.replace(/void shadowPos[^\n]*\n/, '');
const OUT = 'layout(location=0) out vec4 oAlb;layout(location=1) out vec4 oNrm;layout(location=2) out vec4 oLight;\n';
const TERR_VS = `
layout(location=0) in vec4 aP;layout(location=1) in vec3 aN;out vec3 vP;out vec3 vN;
void main(){vec3 p=aP.xyz-uCamPos;vP=p;vN=aN;if(uShadowPass==1)shadowPos(p);else gl_Position=uProj*uView*vec4(p,1.);}`;
const TERR_FS = `
uniform sampler2DArray uBlockTex,uNormTex;in vec3 vP;in vec3 vN;${OUT}
vec2 gx,gy;vec2 q0;float gG=0.;
void lay(int k,float w,float dist,inout vec3 A,inout vec3 N,inout float W){
  float L=uLayers[k];vec2 uv=q0*(k==2?.22:.62);vec2 dx=gx*(k==2?.22:.62),dy=gy*(k==2?.22:.62);
  vec4 t=textureGrad(uBlockTex,vec3(uv,L),dx,dy);vec4 far_=textureGrad(uBlockTex,vec3(uv.yx*.27+.37,L),dx.yx*.27,dy.yx*.27);
  float m=smoothstep(6.,45.,dist)*.6+.12;vec3 c=mix(t.rgb,far_.rgb,m);float h=mix(t.a,far_.a,m*.5);
  vec2 n=textureGrad(uNormTex,vec3(uv,L),dx,dy).xy*2.-1.;
  c*=uLT[k];
  if(k==0&&uBio.x>0.){vec3 g=grassCol(q0);c=mix(c,g*(.35+luminance(c)*1.9),uBio.x);}
  if(uBio.w>0.&&(L==13.||L==16.)){vec3 q=t.rgb;float st=max(q.r,max(q.g,q.b))-min(q.r,min(q.g,q.b));gG=max(gG,smoothstep(.45,.62,st)*w);}
  float ww=pow(w,1.4)*(h*.85+.15);A+=c*ww;N.xy+=n*ww;W+=ww;
}
void main(){
  vec3 wp=vP+uCamPos;vec3 n=normalize(vN);float dist=length(vP);vec4 s=texture(uSplat,gridUV(wp.xz));
  vec3 an=abs(n);q0=wp.xz;gx=dFdx(q0);gy=dFdy(q0);
  float jag=(fbm(wp.xz*1.3,3)-.5)*.5;float litter=saturate(s.r+jag*s.r*(1.-s.r)*4.),rock=saturate(s.g+jag*s.g*(1.-s.g)*4.),path=saturate(s.b+jag*s.b*(1.-s.b)*4.);
  float base=max(1.-litter-rock-path,0.);vec3 A=vec3(0.);vec3 N=vec3(0.);float W=1e-4;
  if(base>.01)lay(0,base,dist,A,N,W);if(litter>.01)lay(1,litter,dist,A,N,W);if(path>.01)lay(3,path,dist,A,N,W);
  if(rock>.01){vec2 sv=q0;vec2 a=gx,b=gy;if(an.y<.72){q0=an.x>an.z?wp.zy:wp.xy;gx=dFdx(q0);gy=dFdy(q0);}lay(2,rock,dist,A,N,W);q0=sv;gx=a;gy=b;}
  A/=W;N/=W;float bump=mix(.85,.25,smoothstep(10.,70.,dist));vec3 T=normalize(vec3(1.,-n.x/max(n.y,.2),0.)),B=normalize(vec3(0.,-n.z/max(n.y,.2),1.));
  n=normalize(n-T*N.x*bump-B*N.y*bump);
  A*=mix(1.,.86+.28*valueNoise(wp.xz*.07),1.-uSnow*.8);A*=1.-s.a*(uSnow>.5?.05:.24);
  float gl=uSnow>.5?mix(.32,.12,rock):.05+path*.12;
  A=mix(A,vec3(.33,.31,.3),smoothstep(260.,330.,length(wp.xz))*uBio.w*.4);float shore=smoothstep(SEA_LEVEL+.55,SEA_LEVEL+.05,wp.y);A*=1.-shore*.42;gl=max(gl,shore*.55);
  oAlb=vec4(A,float(MAT_GENERIC)/255.);oNrm=vec4(octEncode(n),gl,gG>.35?2.:0.);oLight=vec4(1.,0.,mix(1.,.9,s.a),0.);
}`;
const GRASS_VS = `
layout(location=0) in vec3 aB;uniform vec2 uGC;uniform float uGR;uniform int uGN;uniform float uGZoom,uFlow;out vec3 vP;out vec3 vC;out float vT;out vec3 vF;flat out vec3 vN;
void main(){vF=vec3(0.);
  float sp=2.*uGR/float(uGN);ivec2 g=ivec2(gl_InstanceID%uGN,gl_InstanceID/uGN)-uGN/2+ivec2(floor(uGC/sp));vec2 cell=vec2(g);
  vec2 r=hash22(cell+.5),r2=hash22(cell*1.7+91.3);vec2 xz=(cell+r)*sp;float d=length(xz-uGC);vP=vec3(0.);vC=vec3(0.);vT=0.;vN=vec3(0.,1.,0.);gl_Position=vec4(2.,2.,2.,1.);
  if(d>uGR)return;vec4 s=texture(uSplat,gridUV(xz));float bare=max(s.g,s.b);float dens=(1.-bare)*(1.-s.r*.72)*mix(1.,.16+s.a*1.4,uBio.y);
  if(r2.x>dens)return;float y=terrainH(xz);if(y<SEA_LEVEL+.2)return;vec3 root=vec3(xz.x,y-.03,xz.y)-uCamPos;
  vec4 cp=uProj*uView*vec4(root+vec3(0.,.3,0.),1.);if(cp.w<-1.||abs(cp.x)>cp.w*1.1+1.5)return;
  float patch_=valueNoise(xz*.33);float h=mix(.16+.2*patch_,.62+.45*patch_,s.a)*(.65+.7*r2.y)*smoothstep(1.,.78,d/uGR);if(uSnow>.5)h*=.8;
  float bl=aB.z,ang=(bl+r.x*4.)*1.7+r2.x*9.;vec2 sd=vec2(cos(ang),sin(ang)),f=vec2(-sd.y,sd.x);vec2 off=(hash22(cell+bl*7.3)-.5)*sp*1.7;root.xz+=off;root.y=terrainH(xz+off)-uCamPos.y-.03;
  h*=.7+.5*hash12(cell+bl*3.1);float t=aB.y,w=(.0052+.006*r2.y)*(1.+s.a*.6)*(1.+d*.028*uGZoom)*(1.-t*t);
  vec2 wd=windAt(xz)*h*h*.55;vec2 bend=f*(.18+.5*hash12(cell+bl))*h+wd;
  vec3 p=root+vec3(sd.x*aB.x*w+bend.x*t*t,h*t*(1.-.18*dot(bend,bend)*t),sd.y*aB.x*w+bend.y*t*t);
  float fl=hash12(cell*3.3+bl*17.7);bool head=uFlow>0.&&bl>1.5&&fl<uFlow;if(head){float hy=h*(.78+.2*r2.y),q=.046*(1.+d*.03*uGZoom);p=root+vec3(bend.x+aB.x*(t>.4&&t<.6?q*1.25:0.),hy+(t-.5)*q*2.2,bend.y);vF=vec3(aB.x*(t>.4&&t<.6?1.25:0.),(t-.5)*2.2,1.);t=1.;}
  vP=p;vT=t;vec3 c=grassCol(xz);float dry=hash12(cell+bl*9.7);c=mix(c,uGrassB*1.18,step(.82,dry)*.8);vC=c*mix(.42,1.16,t)*(.84+.3*dry);if(head){float w3=fract(fl*97.);vC=w3<.3?vec3(.98,.86,.34):w3<.55?vec3(.97,.95,.88):w3<.78?vec3(.72,.56,.95):vec3(.95,.5,.5);}
  vN=normalize(vec3(f.x*.42+wd.x*.4,1.,f.y*.42+wd.y*.4));gl_Position=uProj*uView*vec4(p,1.);
}`;
const GRASS_FS = `in vec3 vP;in vec3 vC;in float vT;in vec3 vF;flat in vec3 vN;${OUT}
void main(){vec3 c=vC;if(vF.z>.5){float r=length(vF.xy),a=atan(vF.y,vF.x);if(r>.5+.26*cos(a*5.))discard;c=r<.2?vec3(.85,.6,.12):c*(.72+.4*r);}oAlb=vec4(c,float(MAT_PLANT)/255.);oNrm=vec4(octEncode(vN),.12,0.);oLight=vec4(1.,0.,mix(.42,1.,vT),1.);}`;
const PROP_VS = `
layout(location=0) in vec3 aPos;layout(location=1) in vec4 aN;layout(location=2) in vec2 aUV;layout(location=3) in uvec4 aInfo;layout(location=4) in vec4 aTint;layout(location=5) in vec4 iA;layout(location=6) in vec4 iB;
uniform int uMode;uniform mat4 uModel;out vec3 vP;out vec3 vN;out vec2 vUV;out vec3 vL;out vec4 vT;out vec3 vO;flat out int vLayer,vFlags;
void main(){
  vec3 p=aPos,n=aN.xyz;vT=aTint;vO=aPos;
  if(uMode==0){float c=cos(iB.x),s=sin(iB.x);p*=iA.w;p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);n=vec3(n.x*c+n.z*s,n.y,-n.x*s+n.z*c);p+=iA.xyz-uCamPos;vO=p+uCamPos;vT.rgb*=(.84+.32*iB.y)*mix(vec3(1.),vec3(1.12,1.,.82),(iB.z-.5)*.6);}
  else if(uMode==1)p-=uCamPos;else{p=(uModel*vec4(p,1.)).xyz;n=mat3(uModel)*n;}
  if(aN.w>0.){vec2 w=windAt(p.xz+uCamPos.xz);float k=aN.w*aN.w;p.xz+=w*k*.34;p.y-=dot(w,w)*k*.05;float q=float(gl_VertexID%7);p+=vec3(sin(uTime*4.3+q+p.x),sin(uTime*3.7+q*1.7),cos(uTime*4.9+q))*aN.w*.016;}
  vP=p;vN=n;vUV=aUV;vLayer=int(aInfo.x);vL=vec3(float(aInfo.z)/255.,0.,float(aInfo.y)/255.);vFlags=int(aInfo.w);
  if(uShadowPass==1)shadowPos(p);else gl_Position=uProj*uView*vec4(p,1.);
}`;
const PROP_CUT = `float cut(vec4 t,vec2 uv){vec2 d=fwidth(uv)*256.;float l=max(0.,log2(max(d.x,d.y)));return t.a*(1.+l*.28);}`;
const PROP_SFS = `uniform sampler2DArray uLeaves;in vec2 vUV;flat in int vLayer;${PROP_CUT}
void main(){if(vLayer>=32&&vLayer<255){vec4 t=texture(uLeaves,vec3(vUV,float(vLayer-32)));if(cut(t,vUV)<.45)discard;}}`;
const PROP_FS = `uniform sampler2DArray uBlockTex,uNormTex,uLeaves;in vec3 vP;in vec3 vN;in vec2 vUV;in vec3 vL;in vec4 vT;in vec3 vO;flat in int vLayer,vFlags;uniform int uMat;${OUT}${PROP_CUT}
void main(){
  vec3 n=normalize(vN);vec3 a;float ao=vL.z;float gloss=vT.a;int mat=uMat>0?uMat:MAT_GENERIC;
  if(vLayer==255){a=vT.rgb;}
  else if(vLayer>=32){vec4 t=texture(uLeaves,vec3(vUV,float(vLayer-32)));if(cut(t,vUV)<.45)discard;a=t.rgb*1.62*vT.rgb*1.35;if(vLayer==32+4)a=mix(a,t.rgb*1.05,smoothstep(.72,.9,t.b));a=mix(vec3(luminance(a)),a,.8);if(uMat==0)mat=MAT_LEAVES;}
  else if((vFlags&2)!=0){vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;vec3 q=vO*.34;vec4 X=texture(uBlockTex,vec3(q.zy,float(vLayer))),Y=texture(uBlockTex,vec3(q.xz,float(vLayer))),Z=texture(uBlockTex,vec3(q.xy,float(vLayer)));
    a=(X.rgb*w.x+Y.rgb*w.y+Z.rgb*w.z)*vT.rgb*2.;vec2 nx=texture(uNormTex,vec3(q.zy,float(vLayer))).xy*2.-1.,ny=texture(uNormTex,vec3(q.xz,float(vLayer))).xy*2.-1.,nz=texture(uNormTex,vec3(q.xy,float(vLayer))).xy*2.-1.;
    n=normalize(n-(vec3(0.,nx.y,nx.x)*w.x+vec3(ny.x,0.,ny.y)*w.y+vec3(nz.xy,0.)*w.z)*1.1);
    if(uSnow>.5&&uMat==0){float k=smoothstep(.45,.75,n.y+(valueNoise(vO.xz*3.)-.5)*.35);a=mix(a,vec3(.9,.93,.97),k);gloss=mix(gloss,.3,k);}
    else if(uMat==0){float k=smoothstep(.55,.9,n.y+(fbm(vO.xz*2.,3)-.5)*1.2);a=mix(a,luminance(a)*vec3(.72,.86,.42)*1.25,k*.55*uBio.z);}}
  else{vec4 t=texture(uBlockTex,vec3(vUV,float(vLayer)));a=t.rgb*vT.rgb*2.;vec2 b=(texture(uNormTex,vec3(vUV,float(vLayer))).xy*2.-1.)*.9;vec3 px=dFdx(vP),py=dFdy(vP);vec2 ux=dFdx(vUV),uy=dFdy(vUV);
    vec3 r1=cross(py,n),r2=cross(n,px);vec3 T=r1*ux.x+r2*uy.x,B=r1*ux.y+r2*uy.y;float m=max(dot(T,T),dot(B,B));if(m>1e-12){float k=inversesqrt(m);n=normalize(n-T*k*b.x-B*k*b.y);}}
  oAlb=vec4(clamp(a,0.,1.),float(mat)/255.);oNrm=vec4(octEncode(n),gloss,((vFlags&4)!=0?1.:0.)+((vFlags&8)!=0?2.:0.));oLight=vec4(vL.x,0.,ao,(vFlags&1)!=0?1.:0.);
}`;
const SUIT_VS = `
layout(location=0) in vec3 aPos;layout(location=1) in vec4 aN;layout(location=2) in uvec4 aA;layout(location=3) in vec4 aB;
uniform mat4 uB[11];uniform vec3 uOff;uniform vec4 uS1,uS2;uniform vec3 uPal[5];uniform vec3 uVel;out vec3 vP;out vec3 vN;out vec3 vC;out vec2 vUV;flat out int vK;flat out float vR,vE;out float vAO;
void main(){
  mat4 M=uB[int(aA.x)];vec3 p=(M*vec4(aPos,1.)).xyz+uOff,n=normalize(mat3(M)*aN.xyz);int k=int(aA.y);float r=float(aA.z)/255.,r2=float(aA.w)/255.;vK=k;vR=r;vE=0.;vAO=1.;vUV=aB.xy;
  int ci=min(int(r*5.),4);vC=uPal[ci]*(.74+.5*r2);
  if(k==1){
    float t=aB.x,len=uS1.x*1.22*(.55+.9*aB.z)*(int(aA.x)==2?.8:1.);vec3 g=vec3(0.,uS2.x,0.);vec3 rd=normalize(vec3(fract(r*37.3)-.5,fract(r2*51.7)-.5,fract((r+r2)*23.1)-.5));
    vec3 d0=normalize(n*uS1.z+g*.45+rd*uS2.y*.7);vec2 w=windAt(p.xz+uCamPos.xz)*.22;float hang=1.-uS1.z*.5;
    vec3 q=p+n*.004+d0*len*t*(1.-.35*t)+(g*hang*.75+rd*uS2.y*.4+vec3(w.x,0.,w.y)-uVel*.09)*len*t*t;
    vec3 tg=normalize(d0+(g*hang+vec3(w.x,0.,w.y))*t*1.4+1e-4);vec3 toC=uShadowPass==1?uLightDir:normalize(-q);vec3 sd=normalize(cross(tg,toC)+1e-4);
    float sh=uS2.z,wd=uS1.y*(.7+.6*r2)*(sh<.5?1.-.25*t:sh<1.5?sin(clamp(t*1.02+.06,0.,1.)*PI)*1.5+.08:1.-t*.92);
    if(uShadowPass==0)wd=max(wd,length(q)*.00035*uProj[0][0]>0.?min(length(q)*.0011/uProj[1][1],.02):wd);
    q+=sd*(aB.y-.5)*2.*wd;p=q;vAO=mix(.34,1.,smoothstep(0.,.8,t));n=normalize(n*.75+vec3(0.,.35,0.)+sd*(aB.y-.5)*.8);if(fract(r*71.7+r2*13.)<uS2.w)vE=1.;
  }else if(k==0){vC=mix(uPal[0],uPal[2],.4)*.5;vAO=.55;}else if(k==2){vC=int(aA.x)==2?mix(uPal[1]*.42+.05,vec3(.13,.11,.08),step(.5,fract(aPos.y*17.+aPos.x*4.))):vec3(.15,.13,.1);vAO=.8;}else if(k==3)vC=vec3(.17,.135,.1);else vC=vec3(.75,.74,.7);
  vP=p;vN=n;if(uShadowPass==1)shadowPos(p);else gl_Position=uProj*uView*vec4(p,1.);
}`;
const SUIT_FS = `uniform int uMat;uniform float uAlpha,uHeat;uniform sampler2DArray uBlockTex;uniform vec4 uS1,uS2;in vec3 vP;in vec3 vN;in vec3 vC;in vec2 vUV;in float vAO;flat in int vK;flat in float vR,vE;${OUT}
void main(){
  if(uAlpha<.99&&ign(gl_FragCoord.xy+vR*40.)>uAlpha)discard;vec3 n=normalize(vN);vec3 c=vC;float g=.06;
  if(vK==1){if(uS2.z<.5){float f=hash12(vec2(floor(vUV.y*7.),floor(vR*999.)));if(vUV.x>.62+f*.4)discard;c*=.8+.4*hash12(vec2(floor(vUV.y*5.),vR*77.))*(.75+.25*sin(vUV.x*70.));}else if(uS2.z<1.5)c*=1.-.35*smoothstep(.09,.0,abs(vUV.y-.5));c*=mix(.62,1.12,vUV.x);}
  else if(vK==0)c*=.6+.8*texture(uBlockTex,vec3(vUV*vec2(3.,3.),9.)).r;
  else if(vK==4){if(length((vUV-0.)*0.)>1.)discard;g=.6;}
  float ht=uHeat>0.?smoothstep(uHeat,uHeat*.7,length(vP)):0.;c=mix(c*(vE>.5?1.25:1.),vec3(.8+.2*vAO),ht);
  oAlb=vec4(clamp(c,0.,1.),float(uMat)/255.);oNrm=vec4(octEncode(n),g,vE>.5||ht>.25?2.:0.);oLight=vec4(1.,0.,vAO,vK==1?1.:0.);
}`;
const SUIT_SFS = 'in vec2 vUV;flat in int vK;flat in float vR;uniform float uAlpha;void main(){if(uAlpha<.5)discard;}';
const FX_VS = `layout(location=0) in vec3 aP;layout(location=1) in vec3 aU;layout(location=2) in vec4 aC;out vec2 vUV;out vec4 vC;flat out int vK;out vec3 vP;
void main(){vP=aP;vUV=aU.xy;vK=int(aU.z);vC=aC;gl_Position=uProj*uView*vec4(aP,1.);}`;
const FX_FS = `in vec2 vUV;in vec4 vC;flat in int vK;in vec3 vP;${OUT}
void main(){float d=length(vUV);float e=2.;float dz=ign(gl_FragCoord.xy+floor(uTime*60.)*5.588);vec3 n=normalize(-vP);
  if(vK==0){if(abs(vUV.x)+abs(vUV.y)>1.)discard;e=0.;n=vec3(0.,1.,0.);}
  else if(vK==1){float a=exp(-d*d*4.)*vC.a+max(0.,1.-abs(vUV.x*vUV.y)*60.)*exp(-d*3.)*vC.a;if(a<dz||d>1.)discard;}
  else if(vK==2){float a=(1.-d*d)*vC.a*1.5;if(a<valueNoise(vUV*3.4+vC.rg*40.)*.75+dz*.3||d>1.)discard;e=0.;n=normalize(vec3(vUV.x,.8,vUV.y));}
  else if(vK==3){if(vC.a*(1.-vUV.x*vUV.x)<dz)discard;}
  else if(vK==4){float w=.42*sqrt(max(0.,1.-vUV.y*vUV.y))*smoothstep(-1.,-.4,vUV.y);if(abs(vUV.x)>w)discard;float b=abs(fract((vUV.y+abs(vUV.x)*.8)*9.)-.5);if(b<.08&&abs(vUV.x)>.05)discard;}
  oAlb=vec4(vC.rgb,float(MAT_ENTITY)/255.);oNrm=vec4(octEncode(n),.05,e);oLight=vec4(1.,0.,1.,1.);}`;
const WATER_VS = `layout(location=0) in vec2 aP;out vec2 vUV;out vec3 vPlayer;out vec3 vLight;flat out int vTile,vMat,vFlags;flat out vec3 vN,vT,vB;
void main(){vec3 p=vec3(aP.x,SEA_LEVEL,aP.y)-uCamPos;vPlayer=p;vUV=aP;vLight=vec3(1.);vTile=0;vMat=10;vFlags=0;vN=vec3(0.,1.,0.);vT=vec3(1.,0.,0.);vB=vec3(0.,0.,1.);if(uShadowPass==1)shadowPos(p);else gl_Position=uProj*uView*vec4(p,1.);}`;

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not load ' + src)); i.src = src; });
const pixels = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
export async function loadArt() {
  const [g, h, l] = await Promise.all(['tex/ground.jpg?v=2', 'tex/height.jpg?v=2', 'tex/leaves.webp?v=2'].map(loadImg));
  const G = pixels(g), H = pixels(h), Lf = pixels(l), n = g.width, layers = g.height / n, N = new Uint8Array(G.length);
  for (let k = 0; k < layers; k++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (k * n + y) * n, i = (o + x) * 4, at = (a, b) => H[((k * n + ((b + n) % n)) * n + ((a + n) % n)) * 4]; const dx = at(x + 1, y) - at(x - 1, y), dy = at(x, y + 1) - at(x, y - 1); N[i] = Math.max(0, Math.min(255, 128 + dx * 1.1)); N[i + 1] = Math.max(0, Math.min(255, 128 + dy * 1.1)); N[i + 2] = H[i]; N[i + 3] = 255; G[i + 3] = H[i]; }
  return { G, N, Lf, n, layers, ln: l.width, ll: l.height / l.width };
}

export class Gfx extends Renderer {
  constructor(canvas, art) { super(canvas); this.uploadArt(art); this.own(); }
  createBlockTexture() { this.blockTex = null; }
  arrayTex(unit, w, n, data, mip = true) { const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, w, w, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer, data.byteOffset, data.length)); if (mip) gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); return t; }
  uploadArt(a) { const gl = this.gl; this.blockTex = this.arrayTex(UNIT.blockTex, a.n, a.layers, a.G); this.normTex = this.arrayTex(U.norm, a.n, a.layers, a.N); this.leafTex = this.arrayTex(U.leaves, a.ln, a.ll, a.Lf); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
  defines(S) { return super.defines(S).replace(/VL_DENSITY ([\d.]+)/, (m, d) => 'VL_DENSITY ' + (+d * (S.beams ?? 1)).toFixed(2)).replace('CLOUD_COVERAGE 0.46', 'CLOUD_COVERAGE ' + (S.cover || .46).toFixed(2)).replace('FOG_DENSITY 1.0', 'FOG_DENSITY ' + (.6 * (S.fog || 1)).toFixed(2)).replace('AMBIENT_STRENGTH 1.0', 'AMBIENT_STRENGTH 1.45').replace('SATURATION 1.06', 'SATURATION 0.94').replace('CONTRAST 1.03', 'CONTRAST 1.0'); }
  compileAll(S) {
    const gl = this.gl, D = this.defines(S), C = GLSL.common, full = C + GLSL.sky + GLSL.water + GLSL.shadow + GLSL.raytrace + GLSL.clouds, mk = (name, vs, fs) => { const old = this.progs[name]; this.progs[name] = this.program(name, '#version 300 es\n' + D + vs, '#version 300 es\n' + D + fs); if (old) gl.deleteProgram(old.p); };
    const E = 'void main(){}', V = C + MAPU, FF = C + FSMAP;
    mk('terr', V + TERR_VS, FF + TERR_FS); mk('terrS', V + TERR_VS, C + E); mk('grass', V + GRASS_VS, C + GRASS_FS); mk('prop', V + PROP_VS, FF + PROP_FS); mk('propS', V + PROP_VS, C + PROP_SFS); mk('suit', V + SUIT_VS, C + SUIT_FS); mk('suitS', V + SUIT_VS, C + SUIT_SFS); mk('fx', C + FX_VS, C + FX_FS);
    mk('water', V + WATER_VS, C + GLSL.water + GLSL.waterFS); mk('waterS', V + WATER_VS, C + E);
    mk('deferred', full + GLSL.deferredVS, full + GLSL.deferredFS); mk('vl', full + GLSL.deferredVS, full + GLSL.vlFS); mk('composite', full + GLSL.deferredVS, full + GLSL.compositeFS); mk('exposure', C + VS_FULL, C + GLSL.exposureFS); mk('tonemap', C + VS_FULL, C + GLSL.tonemapFS); mk('final', C + VS_FULL, C + GLSL.finalFS);
  }
  buf(data, t = this.gl.ARRAY_BUFFER, use = this.gl.STATIC_DRAW) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, data, use); return b; }
  propVAO(m, inst) {
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = [this.buf(m.data)]; const A = (i, n, t, norm, off, int) => { gl.enableVertexAttribArray(i); int ? gl.vertexAttribIPointer(i, n, t, 32, off) : gl.vertexAttribPointer(i, n, t, norm, 32, off); };
    A(0, 3, gl.FLOAT, false, 0); A(1, 4, gl.BYTE, true, 12); A(2, 2, gl.FLOAT, false, 16); A(3, 4, gl.UNSIGNED_BYTE, false, 24, true); A(4, 4, gl.UNSIGNED_BYTE, true, 28);
    let ib = null; if (inst) { ib = this.buf(inst * 32, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); b.push(ib); for (const [i, o] of [[5, 0], [6, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(i, 1); } }
    b.push(this.buf(m.idx, gl.ELEMENT_ARRAY_BUFFER)); gl.bindVertexArray(null); return { vao, ib, b, count: m.count, type: m.idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, muzzle: m.muzzle };
  }
  own() {
    const gl = this.gl; const sv = (m) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); this.buf(m.data); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, 24, 12); gl.enableVertexAttribArray(2); gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, 24, 16); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 24, 20); this.buf(m.idx, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); return { vao, body: m.body, strands: m.strands }; };
    this.sniper = sv(sniperMesh(false)); this.arms = sv(sniperMesh(true)); this.rifles = Object.fromEntries(RIFLES.map((r) => [r.id, this.propVAO(rifleMesh(r))])); this.knife = this.propVAO(knifeMesh()); this.scopes = Object.fromEntries(SCOPES.map((r) => [r.id, this.propVAO(scopeMesh(r))]));
    const g = []; for (let b = 0; b < 4; b++) { const q = [[-1, 0], [1, 0], [-1, .5], [1, .5], [0, 1]]; for (const i of [0, 1, 3, 0, 3, 2, 2, 3, 4]) g.push(q[i][0], q[i][1], b); } this.grassVAO = gl.createVertexArray(); gl.bindVertexArray(this.grassVAO); this.buf(new Float32Array(g)); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.fxN = 0; this.fxA = new ArrayBuffer(28 * 6 * 1500); this.fxF = new Float32Array(this.fxA); this.fxU = new Uint8Array(this.fxA); this.fxVAO = gl.createVertexArray(); gl.bindVertexArray(this.fxVAO); this.fxB = this.buf(this.fxA.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 28, 24); gl.bindVertexArray(null);
  }
  // one effect quad: centre c (player space), half axes a and b, kind, colour
  fx(c, a, b, kind, col, al = 1) { if (this.fxN >= 1500) return; let o = this.fxN++ * 42; for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const F = this.fxF; F[o] = c[0] + a[0] * u + b[0] * w; F[o + 1] = c[1] + a[1] * u + b[1] * w; F[o + 2] = c[2] + a[2] * u + b[2] * w; F[o + 3] = u; F[o + 4] = w; F[o + 5] = kind; const q = (o + 6) * 4; this.fxU[q] = Math.min(255, col[0] * 255); this.fxU[q + 1] = Math.min(255, col[1] * 255); this.fxU[q + 2] = Math.min(255, col[2] * 255); this.fxU[q + 3] = al * 255; o += 7; } }
  setWorld(w) {
    const gl = this.gl; if (this.W) { const W = this.W; for (const m of W.all) { gl.deleteVertexArray(m.vao); m.b.forEach((b) => gl.deleteBuffer(b)); } gl.deleteTexture(W.ht); gl.deleteTexture(W.st); }
    const W = this.W = { w, all: [], kinds: [] };
    const V = new Float32Array(GN * GN * 7), I = new Uint32Array((GN - 1) * (GN - 1) * 6); let q = 0; for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const x = i * 2 - 320, z = j * 2 - 320, n = w.normal(x, z), k = (j * GN + i) * 7; V.set([x, w.h[j * GN + i], z, 1, n[0], n[1], n[2]], k); }
    const CH = 32; W.chunks = []; for (let cj = 0; cj < GN - 1; cj += CH) for (let ci = 0; ci < GN - 1; ci += CH) { const s = q; let lo = 1e9, hi = -1e9; for (let j = cj; j < Math.min(GN - 1, cj + CH); j++) for (let i = ci; i < Math.min(GN - 1, ci + CH); i++) { const a = j * GN + i; I[q++] = a; I[q++] = a + GN; I[q++] = a + 1; I[q++] = a + 1; I[q++] = a + GN; I[q++] = a + GN + 1; lo = Math.min(lo, w.h[a]); hi = Math.max(hi, w.h[a]); } W.chunks.push([ci * 2 - 320, lo - 2, cj * 2 - 320, Math.min(GN - 1, ci + CH) * 2 - 320, hi + 2, Math.min(GN - 1, cj + CH) * 2 - 320, s * 4, q - s]); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const b = [this.buf(V)]; gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16); b.push(this.buf(I, gl.ELEMENT_ARRAY_BUFFER)); gl.bindVertexArray(null); W.terr = { vao, b }; W.all.push(W.terr);
    const t2 = (unit, ifmt, fmt, type, data, f) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, GN, GN, 0, fmt, type, data); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    W.ht = t2(U.height, gl.R32F, gl.RED, gl.FLOAT, w.h, gl.NEAREST); W.st = t2(U.splat, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, w.splat, gl.LINEAR);
    W.stat = this.propVAO(w.mesh); W.all.push(W.stat); const P = plantMeshes(w.def), RAD = { pine: 16, pineB: 12, oak: 11, birch: 12, bush: 2, dead: 2, tuft: 1.2, fern: 1.1, flower: .7, rockA: 1.1, rockB: 1.1, rockC: 1.1 }, FARD = { fern: 60, flower: 55 };
    for (const [k, list] of Object.entries(w.trees)) { if (!list.length) continue; const lods = P[k + '0'] ? [P[k + '0'], P[k + '1']] : [P[k]], n = list.length, K = { k, n, src: new Float32Array(list.flat()), rad: RAD[k], far: FARD[k] || 1e9, tree: !!P[k + '0'], lods: lods.map((m) => ({ g: this.propVAO(m, n), s: this.propVAO(m, n), a: new Float32Array(n * 8), sa: new Float32Array(n * 8), n: 0, sn: 0 })) }; for (const l of K.lods) W.all.push(l.g, l.s); W.kinds.push(K); }
    if (w.lake) { const wide = w.def.wet_, v = [], c = wide ? 8 : 4, n = 40; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (wide ? 0 : w.lake[0]) + (i - n / 2) * c, z = (wide ? 0 : w.lake[1]) + (j - n / 2) * c; v.push(x, z, x + c, z, x + c, z + c, x, z, x + c, z + c, x, z + c); } const wv = gl.createVertexArray(); gl.bindVertexArray(wv); W.lake = { vao: wv, b: [this.buf(new Float32Array(v))], n: v.length / 2 }; gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); W.all.push(W.lake); }
  }
  sort(F, S, planes) { // pick what is in view, what casts a shadow, and which trees can be the light version
    const c = F.camPos, sc = F.shadowAt, R2 = (S.shadowRadius * .95) ** 2, z = F.zoom, ld = F.lightDir;
    for (const K of this.W.kinds) {
      for (const l of K.lods) l.n = l.sn = 0; const a = K.src;
      for (let i = 0; i < K.n; i++) {
        const o = i * 8, s = a[o + 3], x = a[o] - c[0], y = a[o + 1] - c[1], w = a[o + 2] - c[2], r = K.rad * s, cy = y + (K.tree ? r * .5 : r * .4), d = Math.hypot(x, y, w); let vis = d / z < K.far;
        if (vis) for (const p of planes) if (p[0] * x + p[1] * cy + p[2] * w + p[3] < -r) { vis = false; break; }
        const near = d / z < S.lod, L = K.lods.length > 1 && !near ? 1 : 0; if (vis) { const l = K.lods[L]; l.a.set(a.subarray(o, o + 8), l.n++ * 8); }
        const qx = x - sc[0], qz = w - sc[2], q = qx * qx + qz * qz; if (q < R2 && (K.rad > 1.15 && K.k !== 'tuft' || q < 1400)) { const l = K.lods[K.lods.length > 1 && q > 900 ? 1 : 0]; l.sa.set(a.subarray(o, o + 8), l.sn++ * 8); }
      }
      const gl = this.gl; for (const l of K.lods) { if (l.n) { gl.bindBuffer(gl.ARRAY_BUFFER, l.g.ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.a, 0, l.n * 8); } if (l.sn) { gl.bindBuffer(gl.ARRAY_BUFFER, l.s.ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, l.sa, 0, l.sn * 8); } }
    }
  }
  mapU(p) { const M = this.W.w.def; this.u3f(p, 'uGrassA', M.grassA); this.u3f(p, 'uGrassB', M.grassB); const l = this.L(p, 'uLT[0]'); if (l) this.gl.uniform3fv(l, new Float32Array(M.tint.flat())); this.u4fv(p, 'uLayers', new Float32Array(M.layers)); this.u1f(p, 'uSnow', M.snow ? 1 : 0); this.u4fv(p, 'uBio', new Float32Array([M.gmix ?? (M.snow ? 0 : .62), M.sparse ?? (M.snow ? 1 : 0), M.moss ?? 1, M.glow || 0])); return p; }
  prog(n, F, sh) { const p = this.mapU(this.use(n, F)); this.u1i(p, 'uShadowPass', sh); return p; }
  suitU(p, s) { const u = s.suit, gl = this.gl; this.u4fv(p, 'uS1', new Float32Array([u.len, u.wid, u.out, u.curl])); this.u4fv(p, 'uS2', new Float32Array([u.g, u.curl, u.sh, u.glow])); const l = this.L(p, 'uPal[0]'); if (l) gl.uniform3fv(l, new Float32Array(u.pal.flat())); }
  drawSnipers(p, F, S, list) { const gl = this.gl; gl.bindVertexArray(this.sniper.vao); for (const s of list) { this.suitU(p, s); gl.uniformMatrix4fv(this.L(p, 'uB[0]'), false, s.bones); this.u3f(p, 'uOff', [-F.camPos[0], -F.camPos[1], -F.camPos[2]]); this.u3f(p, 'uVel', s.vel || [0, 0, 0]); this.u1f(p, 'uAlpha', s.alpha ?? 1); gl.drawElements(gl.TRIANGLES, this.sniper.body + Math.floor(this.sniper.strands / 15 * s.suit.dens * S.strands) * 15, gl.UNSIGNED_SHORT, 0); } }
  drawRifle(p, id, m, sc) { this.m4(p, 'uModel', m); for (const r of id === 'knife' ? [this.knife] : [this.rifles[id] || this.rifles.marten, this.scopes[sc] || this.scopes.trail]) { this.gl.bindVertexArray(r.vao); this.gl.drawElements(this.gl.TRIANGLES, r.count, r.type, 0); } }
  // scene: {snipers:[{bones,suit,vel,alpha,rifle,gun}], hand:{bones,suit,rifle,gun}|null}
  draw(F, S, scene) {
    const gl = this.gl, W = this.W, w = Math.max(1, Math.round(this.canvas.width * S.resScale * (S.dyn || 1))), h = Math.max(1, Math.round(this.canvas.height * S.resScale * (S.dyn || 1))), cam = F.camPos;
    if (w !== this.w || h !== this.h) this.createTargets(w, h); if (this.shadowRes !== S.shadowRes) this.createShadowTargets(S.shadowRes); this.bindAllTextures();
    const bt = (u, t, k) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(k, t); }; bt(U.height, W.ht, gl.TEXTURE_2D); bt(U.splat, W.st, gl.TEXTURE_2D); bt(U.leaves, this.leafTex, gl.TEXTURE_2D_ARRAY); bt(U.norm, this.normTex, gl.TEXTURE_2D_ARRAY);
    // through the scope the shadow map follows the place you look at
    const so = F.shadowAt, ab = [cam[0] + so[0], cam[1] + so[1], cam[2] + so[2]]; F.shadowMat = this.shadowMatrix(S, ab, F.lightDir); { const T = M4.create(); T[12] = -so[0]; T[13] = -so[1]; T[14] = -so[2]; F.shadowMat = M4.mul(F.shadowMat, T); } F.shadowRadius = S.shadowRadius;
    const planes = this.frustumPlanes(M4.mul(F.proj, F.view)); this.sort(F, S, planes);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    // shadows
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowF); gl.viewport(0, 0, S.shadowRes, S.shadowRes); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    let p = this.prog('terrS', F, 1); gl.bindVertexArray(W.terr.vao); const sr = S.shadowRadius; for (const c of W.chunks) if (c[0] < ab[0] + sr && c[3] > ab[0] - sr && c[2] < ab[2] + sr && c[5] > ab[2] - sr) gl.drawElements(gl.TRIANGLES, c[7], gl.UNSIGNED_INT, c[6]);
    p = this.prog('propS', F, 1); this.u1i(p, 'uMode', 1); gl.bindVertexArray(W.stat.vao); gl.drawElements(gl.TRIANGLES, W.stat.count, W.stat.type, 0); this.u1i(p, 'uMode', 0); for (const K of W.kinds) for (const l of K.lods) if (l.sn) { gl.bindVertexArray(l.s.vao); gl.drawElementsInstanced(gl.TRIANGLES, l.s.count, l.s.type, 0, l.sn); }
    this.u1i(p, 'uMode', 2); const rel = (m) => { const o = new Float32Array(m); o[12] -= cam[0]; o[13] -= cam[1]; o[14] -= cam[2]; return o; }; for (const s of scene.snipers) if (s.gun && (s.alpha ?? 1) > .5) this.drawRifle(p, s.rifle, rel(s.gun), s.scope); p = this.prog('suitS', F, 1); this.drawSnipers(p, F, S, scene.casters ? scene.snipers.concat(scene.casters) : scene.snipers);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowWF); gl.clear(gl.DEPTH_BUFFER_BIT); if (W.lake) { this.prog('waterS', F, 1); gl.bindVertexArray(W.lake.vao); gl.drawArrays(gl.TRIANGLES, 0, W.lake.n); }
    // G-buffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.g); gl.viewport(0, 0, w, h); for (const i of [0, 1, 2]) gl.clearBufferfv(gl.COLOR, i, [0, 0, 0, 0]); gl.clearBufferfv(gl.DEPTH, 0, [1]);
    if (scene.hand) { // the rifle and your ghillie sleeves, always in front
      gl.depthRange(0, .01); const H = scene.hand; p = this.prog('prop', F, 0); this.u1i(p, 'uMode', 2); this.u1i(p, 'uMat', 9); this.drawRifle(p, H.rifle, H.gun, H.scope); p = this.prog('suit', F, 0); this.u1i(p, 'uMat', 9); this.u1f(p, 'uHeat', 0); this.suitU(p, { suit: { ...H.suit, len: Math.min(.13, H.suit.len * .55), wid: H.suit.wid * .42 } }); gl.uniformMatrix4fv(this.L(p, 'uB[0]'), false, H.bones); this.u3f(p, 'uOff', [0, 0, 0]); this.u3f(p, 'uVel', H.vel || [0, 0, 0]); this.u1f(p, 'uAlpha', H.alpha ?? 1); gl.bindVertexArray(this.arms.vao); gl.drawElements(gl.TRIANGLES, this.arms.body + Math.floor(this.arms.strands / 15 * H.suit.dens) * 15, gl.UNSIGNED_SHORT, 0); gl.depthRange(0, 1);
    }
    p = this.prog('suit', F, 0); this.u1i(p, 'uMat', 6); this.u1f(p, 'uHeat', F.heat || 0); this.drawSnipers(p, F, S, scene.snipers);
    p = this.prog('prop', F, 0); this.u1i(p, 'uMode', 2); this.u1i(p, 'uMat', 1); for (const s of scene.snipers) if (s.gun && (s.alpha ?? 1) > .5) this.drawRifle(p, s.rifle, rel(s.gun), s.scope);
    this.u1i(p, 'uMat', 0); this.u1i(p, 'uMode', 1); gl.bindVertexArray(W.stat.vao); gl.drawElements(gl.TRIANGLES, W.stat.count, W.stat.type, 0);
    this.u1i(p, 'uMode', 0); for (const K of W.kinds) for (const l of K.lods) if (l.n) { gl.bindVertexArray(l.g.vao); gl.drawElementsInstanced(gl.TRIANGLES, l.g.count, l.g.type, 0, l.n); }
    p = this.prog('grass', F, 0); this.u2f(p, 'uGC', F.grassAt[0], F.grassAt[1]); this.u1f(p, 'uGR', S.grassR); this.u1i(p, 'uGN', S.grass); this.u1f(p, 'uGZoom', 1 / F.zoom); this.u1f(p, 'uFlow', W.w.def.flower > 2 ? .6 : 0); gl.bindVertexArray(this.grassVAO); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, S.grass * S.grass);
    p = this.prog('terr', F, 0); gl.bindVertexArray(W.terr.vao); for (const c of W.chunks) if (this.boxVisible(planes, c[0] - cam[0], c[1] - cam[1], c[2] - cam[2], c[3] - cam[0], c[4] - cam[1], c[5] - cam[2])) gl.drawElements(gl.TRIANGLES, c[7], gl.UNSIGNED_INT, c[6]);
    if (this.fxN) { this.use('fx', F); gl.bindVertexArray(this.fxVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.fxB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.fxU, 0, this.fxN * 168); gl.drawArrays(gl.TRIANGLES, 0, this.fxN * 6); this.fxN = 0; }
    gl.disable(gl.DEPTH_TEST);
    // from here on it is Lumenfall's own frame
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.hdr); p = this.use('deferred', F); this.u3f(p, 'uSel', [0, 0, 0]); this.u1f(p, 'uSelOn', 0); this.u1f(p, 'uBreak', 0); this.u1f(p, 'uFlicker', 1); this.u1f(p, 'uHeldLight', 0); this.u2f(p, 'uHandLight', F.handSky ?? 1, 0); gl.bindVertexArray(this.fsVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.F.g); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.F.water); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.water); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    if (W.lake) { gl.enable(gl.DEPTH_TEST); p = this.prog('water', F, 0); const rip = F.ripples || []; this.u1i(p, 'uRippleCount', rip.length >> 2); if (rip.length) this.u4fv(p, 'uRipples', new Float32Array(rip)); gl.bindVertexArray(W.lake.vao); gl.drawArrays(gl.TRIANGLES, 0, W.lake.n); gl.disable(gl.DEPTH_TEST); } gl.bindVertexArray(this.fsVAO);
    if (S.vl) { gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.vl); gl.viewport(0, 0, Math.max(1, w >> 1), Math.max(1, h >> 1)); this.use('vl', F); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.viewport(0, 0, w, h); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.comp); this.use('composite', F); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0 + UNIT.comp); gl.generateMipmap(gl.TEXTURE_2D);
    const prev = this.expoIndex, next = 1 - prev; gl.activeTexture(gl.TEXTURE0 + UNIT.expo); gl.bindTexture(gl.TEXTURE_2D, this.expo[prev]); gl.bindFramebuffer(gl.FRAMEBUFFER, this.expoF[next]); gl.viewport(0, 0, 1, 1); p = this.use('exposure', F); this.u1f(p, 'uDt', F.dt); this.u1f(p, 'uMaxLod', this.compLevels - 1); gl.drawArrays(gl.TRIANGLES, 0, 3); this.expoIndex = next; gl.bindTexture(gl.TEXTURE_2D, this.expo[next]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.F.ldr); gl.viewport(0, 0, w, h); p = this.use('tonemap', F); this.u1f(p, 'uHurt', 0); this.u1f(p, 'uHealthLow', 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); p = this.use('final', F); this.u2f(p, 'uRes', w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }
}
export { SEA_Y };
