'use strict';
// Whiteout • small dual-backend rasterizer. Both paths use the same triangles,
// transforms and diffuse maps. Right is +X, up is +Y, forward is +Z.
const $=id=>document.getElementById(id), TAU=2*Math.PI, {sin,cos,abs,sqrt,max,min,floor,hypot,atan2}=Math;
const clamp=(v,a,b)=>v<a?a:v>b?b:v, mix=(a,b,t)=>a+(b-a)*t;
function rng(seed){return ()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)}
const fresh=(w,h=w)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const V=(x=0,y=0,z=0)=>({x,y,z});
function transform(x=0,y=0,z=0,yaw=0,pitch=0,roll=0,size=1){
 const a=cos(yaw),b=sin(yaw),c=cos(pitch),d=sin(pitch),e=cos(roll)*size,f=sin(roll)*size;
 return [a*e-b*d*f,c*f,-b*e-a*d*f, -a*f-b*d*e,c*e,b*f-a*d*e, b*c*size,d*size,a*c*size,x,y,z];
}
function inverse(m){
 const [a,b,c,d,e,f,g,h,i,x,y,z]=m;
 return [a,d,g,b,e,h,c,f,i,-a*x-b*y-c*z,-d*x-e*y-f*z,-g*x-h*y-i*z];
}
function multiply(m,n){
 let r=[];
 for(let i=0;i<12;i+=3)for(let j=0;j<3;j++)
  r[i+j]=m[j]*n[i]+m[3+j]*n[i+1]+m[6+j]*n[i+2]+(i===9?m[9+j]:0);
 return r;
}
function point(m,x,y,z){return V(m[0]*x+m[3]*y+m[6]*z+m[9],m[1]*x+m[4]*y+m[7]*z+m[10],m[2]*x+m[5]*y+m[8]*z+m[11])}
const unit=transform();
const Screen=(()=>{
 const can=$('world'),gl=location.search.includes("software=1")?null:can.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:true});
 const ctx=gl?null:can.getContext('2d'),maps=[],mips=[],near=.045;
 let film,hdr=false;
 let width,height,focal,halfX,halfY,frame,pixels,depth,view=unit,prog,model,proj,fog,texture,viewPass=false,mode=0,pass,sunDir,daylight,screenSunX=0,screenSunY=0;
 function shader(type,code){
  const s=gl.createShader(type);gl.shaderSource(s,'#version 300 es\n'+code);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  return s;
 }
 function setup(){
  if(!gl)return;
  prog=gl.createProgram();
  gl.attachShader(prog,shader(gl.VERTEX_SHADER,`
  precision highp float;
  layout(location=0) in vec3 xyz;
  layout(location=1) in vec2 uv;
  layout(location=2) in vec3 tint;
  layout(location=3) in float layer;
  layout(location=4) in vec4 normalAO;
  layout(location=5) in vec3 instance;
  uniform highp float clock;
  out vec4 surf;
  uniform highp int stage;
  uniform mat3 cameraToWorld;
  uniform highp int vault;
  uniform vec3 cameraPos;
  uniform mat4 matrix;
  uniform vec2 lens;
  out vec3 color;
  out vec3 coords;
  out vec3 eye;
  void main(){
    vec3 q=xyz+instance;
    if(instance.y<0.){
      float dt=fract(clock/.92+.39*step(0.,instance.x)/.92+instance.y);
      float drop=4.15*(1.-dt*dt);
      q.y=xyz.y+.032+drop;
      q.x+=.07*sin(dt*3.14159)+.012*cos(instance.y*98.);
    }
    vec3 p=(matrix*vec4(q,1.)).xyz;
    surf=vec4(mat3(matrix)*normalAO.xyz,normalAO.w);eye=p;gl_Position=vec4(p.xy*lens,p.z*1.00036-.090016,p.z);
    coords=vec3(uv,layer);color=tint;
    if(stage==6){
      vec3 w=cameraPos+cameraToWorld*p;
      if(vault==0)gl_Position=vec4((w.x-1.507*w.y)/29.,(w.z-2.377*w.y)/31.,.984-w.y/10.,1.);
      else gl_Position=vec4((w.x-.24*w.y)/8.5,(w.z+.21*w.y)/19.5,(5.5-w.y)/2.8-1.,1.);
    }
  }`));
  gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,`
  precision highp float;
  precision highp sampler2DArray;
  uniform sampler2DArray surfaces,material;
  uniform sampler2D skyLight;
  uniform mat3 cameraToWorld;
  uniform float storm;
  uniform highp int vault;
  in vec4 surf;
  uniform float emitId,core,clock,flash,shadeStep;
  uniform vec3 spinal,lampEye,lampAxis;
  uniform vec4 mids,more;
  uniform vec4 drops[8],stains[6],arc;
  uniform vec4 wetIds;
  uniform int hdr;
  float pulse(float t){
    return .86+.11*sin(3.3*t)+.045*sin(15.*t)-.34*smoothstep(.92,.99,sin(7.4*t)*cos(1.32*t));
  }
  uniform vec2 extent;
  uniform int contact;
  uniform highp sampler2DShadow occlusion;
  uniform sampler2D mirrorTex;
  vec3 shadowUV(vec3 p){return vec3((p.x-.24*p.y)/17.+.5,(p.z+.21*p.y)/39.+.5,(5.5-p.y)/5.6);}
  vec3 surfaceLight(vec3 N,vec3 V,vec3 base,vec3 light,vec3 D,float rough,float spec){
    vec3 L=normalize(D); float diff=max(dot(L,N),0.);
    float nh=max(0.,dot(N,normalize(L+V)));
    // Trowbridge-Reitz lobe, with a finite area source at small roughness.
    float alpha2=max(.0027,rough*rough*rough*rough);
    float curve=(1.-nh*nh)+nh*nh*alpha2;
    float shine=alpha2/(curve*curve*34.+.00019);
    float rim=pow(1.-max(0.,dot(V,N)),3.);
    return light*(base*diff+spec*shine*(1.83+3.55*rim)*smoothstep(.0,.17,diff));
  }
  uniform vec3 cameraPos;

  uniform int lightOn,mirrorOn,detail;
  uniform float haze;
  in vec3 color;
  in vec3 coords;
  in vec3 eye;
  uniform vec3 sunRay;
  uniform highp int stage;
  uniform int ultra;
  out vec4 result;
  void main(){
    if(stage==6||stage==7){result=vec4(1.);return;}
    vec3 tc=coords;
    if(vault==1&&stage==1&&ultra==1&&detail==1&&floor(coords.z+.5)!=more.y){
      // Relief search along a grazing view through the oxide height field.
      vec3 w=normalize(cameraToWorld*eye);
      vec2 stepUV=vec2(w.x,-w.z)*.00061/max(.24,abs(w.y));
      float layerDepth=0.;
      for(int i=0;i<6;i++){
        if(layerDepth>1.-textureLod(surfaces,tc,1.25).g)break;
        tc.xy+=stepUV;layerDepth+=.16667;
      }
    }
    vec3 rawTexel=texture(surfaces,tc,detail==1?-.22:1.2).rgb;vec3 rgb=rawTexel*color;
    vec4 finish=texture(material,tc);
    vec2 slope=(finish.rg-.5);
    float metallic=finish.b,roughness=max(.09,finish.a);
    float d=haze/gl_FragCoord.w;
    vec3 ray=normalize(eye);
    vec3 normal=normalize(cross(dFdx(eye),dFdy(eye)));
    if(dot(normal,ray)>0.)normal=-normal;
    if(detail==1&&vault==0){
      float h=dot(texture(surfaces,coords).rgb,vec3(.2126,.7152,.0722));
      vec3 dx=dFdx(eye),dy=dFdy(eye);
      vec3 perturb=cross(dy,normal)*dFdx(h)+cross(normal,dx)*dFdy(h);
      vec2 du=dFdx(coords.xy),dv=dFdy(coords.xy);
      vec3 T=cross(dy,normal)*du.x+cross(normal,dx)*dv.x;
      vec3 B=cross(dy,normal)*du.y+cross(normal,dx)*dv.y;
      float k=inversesqrt(max(.000000001,max(dot(T,T),dot(B,B))));
      normal=normalize(normal-perturb*(.006/max(length(cross(dx,dy)),.000001))+(T*slope.x+B*slope.y)*k*.63);
      rgb*=.89+.17*finish.a;
    }
    vec3 ref=reflect(ray,normal);
   if(vault==1){
     vec3 p=cameraPos+cameraToWorld*eye;
     bool mirrored=stage==2;
     bool actor=surf.w>.01;
     vec3 wp=vec3(p.x,mirrored?-p.y:p.y,p.z);
     vec3 v=normalize(cameraPos-p);
     vec3 n=actor?normalize(cameraToWorld*surf.xyz):normalize(cameraToWorld*normal);
     if(dot(n,v)<0.)n=-n;
     if(mirrored){n.y=-n.y;v.y=-v.y;}
     float id=floor(coords.z+.5);
     bool emit=id==emitId;
     bool organic=(id==mids.x||id==mids.y||id==mids.z);
     bool cloth=(id==mids.w||id==more.x);
     bool grate=(id==more.y);
     vec3 t=rawTexel;
     vec3 base=t*color;
     float ao=actor?surf.w:1.;
     float Y=dot(t,vec3(.28,.61,.11));
     float f=length(eye);
     float mist=(storm>0.)?1.-exp(-.017*f):0.;
     vec3 air=mix(vec3(.054,.071,.068),vec3(.041,.076,.092),core);
     if(emit){
       vec3 em=color;
       if(!actor&&color.g>color.r*1.18&&color.b>.81&&wp.y>1.)em*=mix(.43,1.,core);
       if(!actor&&color.r>color.b*1.45&&wp.y>1.)em*=mix(pulse(clock),.17,core);
       if(!actor&&wp.y>6.8&&wp.z<-5.&&wp.x<0.)em*=.28;
       em=mix(em,air,mist*.36);
       if(hdr==1&&!mirrored)result=vec4(em*em*3.4,0.);
       else result=vec4(em,1.);return;
     }
     if(mirrored){
       result=vec4(mix(base*(.29+.23*max(0.,n.y))*ao,air,mist),1.);return;
     }
     // Local tangent frames, with smooth vertex normals preserved on skin and shell.
     vec3 gX=dFdx(p),gY=dFdy(p);
     vec3 q1=cross(gY,n),q2=cross(n,gX);
     vec2 uvx=dFdx(coords.xy),uvy=dFdy(coords.xy);
     vec3 tg=q1*uvx.x+q2*uvy.x,bt=q1*uvx.y+q2*uvy.y;
     float scale=inversesqrt(max(1e-15,max(dot(tg,tg),dot(bt,bt))));
     float micro=organic?.353:actor?.21:.235;
     if(stage==1)micro=grate?.4:.073;
     if(detail==1)n=normalize(n+(tg*slope.x+bt*slope.y)*scale*micro);
     float nv=clamp(dot(n,v),0.,1.);
     vec2 waveMotion=vec2(0.);
     if(stage==1&&detail==1&&!grate){
       for(int k=0;k<8;k++){
        vec4 hit=drops[k];
        vec2 a=wp.xz-hit.xy;
        float d=length(a),phase=d-hit.z*.92;
        waveMotion+=a/max(.003,d)*cos(phase*56.)*(1.-smoothstep(.0,.148,abs(phase)))*hit.w;
       }
       n=normalize(n+vec3(waveMotion.x,0.,waveMotion.y)*.058);
     }
     vec3 R=reflect(-v,n);
     float grazing=pow(1.-nv,3.);
     vec3 c=mix(vec3(.93,.89,.84),vec3(.76,.92,1.),core);
     vec3 key=vec3(.722,.956,1.04);
     vec3 red=mix(vec3(1.,.257,.114),vec3(.12,.66,.87),max(core,.78*smoothstep(4.,11.,wp.z)));
     vec3 green=vec3(.09,.88,.89);
     float r=organic?.255:cloth?.62:actor?.345:.445;
     r=clamp(r+(roughness-.55)*.12-(Y-.5)*.24,.15,.85);
     float spec=cloth?.078:organic?.46:actor?.54:.29;
     vec3 wet=stage==1?texture(surfaces,vec3(wp.xz*.167,more.z)).rgb:vec3(0.);
     if(stage==1&&!grate){
       r=.39-.197*smoothstep(.36,.68,wet.r);
       spec=.21+.27*smoothstep(.28,.65,wet.r);
     }
     if(organic)base=mix(base,base.ggg,.11);
     if(detail==1){
       vec2 detailUv=coords.xy*(actor?2.7:1.37);
       vec3 condensation=texture(surfaces,vec3(detailUv,wetIds.x)).rgb;
       float beads=condensation.r;
       float grime=texture(surfaces,vec3(wp.xz*.183+wp.y*.11,more.z)).r;
       if(!cloth&&stage!=1){
        r=clamp(r+.158*(grime-.54)-beads*.16,.106,.88);
        spec*=.83+metallic*.35+beads*.84;
        n=normalize(n+(tg*(condensation.g-.5)+bt*(condensation.b-.5))*scale*.53);
        R=reflect(-v,n);
       }
       if(!actor)base*=mix(.72,1.19,grime);
       if(stage==1){
        for(int j=0;j<6;j++){
         vec4 spot=stains[j];
         vec2 u=(wp.xz-spot.xy)*vec2(1.,1.36);
         float a=length(u);
         if(a<.83&&spot.w>0.){
          float ink=1.-smoothstep(.17,.29,a+(.56-wet.r)*.45+wet.g*.067);
          ink=max(ink,step(.78,wet.g)*step(a,.61));
          base=mix(base,vec3(.19,.021,.013),ink*spot.w);
          r=mix(r,.147,ink*spot.w);
         }
        }
       }
     }
     if(id==more.w&&detail==1){
       // Stripped paint, oxide, and burnished edges on the exposed alloy.
       float abrasion=smoothstep(.57,.85,Y);
       base=mix(base,vec3(.62,.607,.577)*t,abrasion*.62);
       r=mix(r,.217,.68*abrasion);
       spec+=.25*abrasion;
     }
     if(actor&&id==mids.y)base*=.92;
     if(actor&&!organic)base*=.83;
     float a=mix(.122,.254,clamp(n.y*.5+.5,0.,1.));
     vec3 lit=base*(a*c+.018)*ao;
     vec2 cell=vec2(sign(wp.x)*2.95,3.+6.*floor(wp.z/6.));
     vec3 overhead=vec3(cell.x,6.87,cell.y)-wp;
     vec3 edgeLight=vec3(sign(wp.x)*5.84,.55,cell.y+2.3*sign(wp.z-cell.y))-wp;
     float cone=exp(-dot(overhead.xz,overhead.xz)*.301);
     float beam=(wp.x<0.&&cell.y<-5.)?.27:1.;red*=mix(pulse(clock),1.,core);
     float rimLight=1./(1.+dot(edgeLight,edgeLight)*.42);
     float glimpse=1.;
     if(contact==1&&stage!=3){
       vec3 coord=shadowUV(wp);
       if(all(greaterThan(coord,vec3(0.)))&&all(lessThan(coord,vec3(1.)))){
         float bias=.0012+.0019*(1.-abs(n.y));
         float avg=0.;
         for(int j=0;j<4;j++){
           vec2 off=vec2(j%2,j/2)-.5;
           avg+=texture(occlusion,vec3(coord.xy+off*shadeStep,coord.z-bias));
         }
         glimpse=.34+.165*avg;
       }
     }
     vec3 floorLight=vec3(4.48*sign(wp.x),.074,1.5+floor(wp.z/3.)*3.)-wp;
     if(lightOn==1){
       lit+=surfaceLight(n,v,base,key,overhead,r,spec)*(.15+.74*cone)*beam*glimpse;
       lit+=surfaceLight(n,v,base,red,edgeLight,r,spec)*rimLight*1.44;
       lit+=surfaceLight(n,v,base,vec3(.81,.94,.94),floorLight,r,spec)*(.21/(.25+dot(floorLight,floorLight)));
       // Finite strip sources in the lock jambs and attenuated wall spill.
       vec3 jamb=vec3(sign(wp.x)*2.81,clamp(wp.y,1.21,3.82),sign(wp.z)*16.62)-wp;
       vec3 lock=vec3(0.,1.58,sign(wp.z)*16.61)-wp;
       vec3 amber=vec3(0.,5.12,sign(wp.z)*15.16)-wp;
       lit+=surfaceLight(n,v,base,key,jamb,r,spec)*3.21/(.78+dot(jamb,jamb));
       lit+=surfaceLight(n,v,base,vec3(1.,.123,.041),lock,r,spec)*pulse(clock)*1.83/(.56+dot(lock,lock));
       lit+=surfaceLight(n,v,base,vec3(1.,.64,.33),amber,r,spec)*4.2/(1.+dot(amber,amber));
       vec3 coolant=vec3(.24,.762,.93);
       vec3 pipe=vec3(5.51*sign(wp.x),2.04,max(3.,cell.y))-wp;
       lit+=surfaceLight(n,v,base,coolant,pipe,r,spec)*2.94/(.83+dot(pipe,pipe));
       vec3 rimDir=vec3(-2.95,5.6,3.78)-wp;
       lit+=surfaceLight(n,v,base,key,rimDir,r,spec)*18.4/(5.+dot(rimDir,rimDir))*glimpse;
       float sky=.58+.42*clamp(n.y,0.,1.);
       lit+=base*sky*(key*.057+red*.117*(1.-smoothstep(0.,5.8,wp.y))*abs(wp.x)*.18);
       if(organic){
         float back=max(0.,dot(v,-normalize(rimDir)));
         lit+=vec3(.37,.081,.036)*pow(back,3.)*(1.-nv)*(.2+.8*Y);
         lit+=base*vec3(.29,.21,.16)*max(0.,.27+.63*dot(n,v));
       }
       if(arc.w>0.){
         vec3 line=arc.xyz-lampEye;
         vec3 nearest=lampEye+line*clamp(dot(wp-lampEye,line)/max(.01,dot(line,line)),.09,1.)-wp;
         lit+=surfaceLight(n,v,base,vec3(.33,.72,1.),nearest,r,spec)*arc.w*2.5/(.64+dot(nearest,nearest));
       }
       vec3 rel=wp-lampEye,dirLamp=normalize(rel);
       float dl=max(.03,length(rel));
       float mask=smoothstep(.915,.995,dot(dirLamp,lampAxis));
       if(stage!=4&&stage!=3){
         float strength=(.38*mask+1.38*smoothstep(.952,.999,dot(dirLamp,lampAxis))+.18*exp(-abs(.977-dot(dirLamp,lampAxis))*351.))/(1.+.039*dl*dl);
         lit+=surfaceLight(n,v,base,vec3(.92,1.,.948),-rel,r,max(.09,spec*.29))*strength;
       }
       if(flash>0.){
         vec3 fire=lampEye+lampAxis*.95-wp;
         lit+=surfaceLight(n,v,base,vec3(.36,.74,1.),fire,r,spec)*flash*3./(.63+dot(fire,fire));
       }
       // Warm pipe chase, emergency strips, and reflected grids of ceiling lights.
       float chase=exp(-.58*max(0.,5.92-abs(wp.x))-.43*abs(wp.y-1.48));
       float bars=.46+.54*pow(max(0.,cos(wp.z*2.0944)),2.);
       vec3 rails=vec3(sign(wp.x)*5.6,1.42,cell.y-.8)-wp;
       lit+=red*chase*(.019+.44*base)*bars;
       if(wp.z>0.)lit+=coolant*base*.158*chase;
       lit+=surfaceLight(n,v,base,red,rails,r,spec)*chase*.97;
       if(stage==1)lit+=red*chase*bars*(.074+.111*wet.r);
       if(actor||stage==0){
         
         float sideR=abs(R.x);
         vec3 hit=wp+R*(6.36*sign(R.x)-wp.x)/max(sideR,.04)*sign(R.x);
         float panel=abs(fract((hit.z+1.3)/3.)-.5);
         float collar=exp(-abs(hit.y-1.35)*1.04)*smoothstep(.05,.66,sideR);
         float strip=(1.-smoothstep(.015,.033+r*.12,panel))*smoothstep(.1,.93,hit.y)*(1.-smoothstep(3.,4.5,hit.y));
         float metallicEdge=(.077+.81*grazing)*spec;
         float ceiling=max(0.,R.y);
         vec2 refCeil=wp.xz+R.xz*(6.97-wp.y)/max(.13,ceiling);
         vec2 delta=abs(vec2(abs(refCeil.x)-2.95,mod(refCeil.y,6.)-3.));
         float fixture=(1.-smoothstep(.17,.23+r*1.45,delta.x))*(1.-smoothstep(.78,1.16+r,delta.y));
         float ceilingGrid=fixture*(.46+.54*smoothstep(-.3,.24,cos(refCeil.y*13.38)))*ceiling;
         lit+=metallicEdge*(key*(.19+.34*ceiling)+red*(.16+.45*collar));
         if(mirrorOn==1)lit+=spec*(.27+.79*grazing)*(key*2.21*ceilingGrid+red*(.75*strip+.71*collar))*(1.-smoothstep(.19,.57,r));
       }
       if(actor){
         // Opposing soft rim lights reveal contours around the dark metal and the wet carapace.
         float bright=pow(max(0.,dot(R,normalize(vec3(.71,.53,-.47)))),31.);
         float kick=pow(max(0.,dot(R,normalize(vec3(-.38,.47,.84)))),17.);
         float rim=pow(max(0.,dot(R,normalize(vec3(.97,.17,.171)))),16.);
         float sill=smoothstep(.05,.41,n.y);
         lit+=spec*(bright*key*.49+(.34+1.37*grazing)*kick*key+rim*red*.56);
         lit+=spec*key*pow(max(0.,dot(R,normalize(vec3(-.74,.49,-.466)))),104.)*.8;
         if(stage==4){
           vec3 back=wp-spinal;
           float local=dot(back.xz,back.xz)+pow(max(abs(back.y)-.172,0.),2.);
           lit+=green*.0059/(.049+local*20.)*(.49+.68*Y);
           lit+=base*(.087+.205*sill)*vec3(.72,.803,.86);
           lit+=red*spec*max(0.,n.x)*.053;
         }else if(organic){
           lit+=vec3(.107,.026,.019)*(1.-nv)*max(.1,.66-n.y);
           lit+=key*spec*sill*.043;
         }
       }
     }else lit+=base*.215;
     lit*=mix(.41,1.,ao);
     if(!actor&&stage!=1)lit*=.57+.39*smoothstep(.03,.64,wp.y);
     if(!actor&&stage!=1&&abs(wp.x)>4.)lit*=.84;
     if(!actor&&stage!=1&&wp.y>3.1)lit*=1.-.29*smoothstep(3.1,5.72,wp.y);
     if(stage==1&&mirrorOn==1){
       vec2 uv=gl_FragCoord.xy/extent;
       float film=smoothstep(.29,.61,wet.r);
       vec2 delta=((wet.gb-.5)*vec2(.013,.043)+slope*.016+(wet.r-.5)*.003)*(1.-film*.54);
       vec2 st=uv+delta+.012*waveMotion;
       float level=1.48-.89*film;
       vec3 backdrop=textureLod(mirrorTex,st,level).rgb;
       vec2 streak=vec2(.0008,.004+.007*(1.-film));
       vec3 defocus=textureLod(mirrorTex,st+streak,level+.39).rgb+textureLod(mirrorTex,st-streak,level+.39).rgb;
       float refl=(.214+.614*grazing)*(.43+.78*film);
       lit=mix(lit,backdrop*.64+defocus*.18,refl*(grate?.14:.94)*glimpse);
       lit+=max(vec3(0.),backdrop+.31*defocus-.21)*.82*film*(grate?.15:1.);
       float lobe=pow(max(0.,dot(R,normalize(overhead))),43.);
       lit+=key*.29*lobe*film*beam*glimpse;
     }
     if(stage==1)lit*=.49+.51*glimpse;
     // Integrate the illuminated mist up to the first visible surface. Beam width
     // varies with height. Scroll a density field through the low pressure vents.
     if(storm>0.&&stage!=4){
       vec2 flow=vec2(.061,.031)*clock;
       vec3 hazeLight=vec3(0.);
       float reach=min(f,24.);
       vec3 pos=cameraPos;
       int steps=ultra==1?7:4;
       vec3 stepRay=-v*(reach/float(steps));
       float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
       pos+=stepRay*dither;
       for(int i=0;i<9;i++){
         if(i>=steps)break;
         vec2 from=vec2(abs(pos.x)-2.95,mod(pos.z,6.)-3.);
         float falloff=exp(-dot(from,from)/max(.24,2.3-.291*pos.y));
         float pressure=exp(-abs(pos.y-.37)*3.3);
         float density=textureLod(surfaces,vec3(pos.xz*.129+pos.y*.092+flow,more.z),3.5).r;
         float plume=smoothstep(.28,.76,density);
         float lamp=(pos.x<0.&&pos.z<-5.)?.07:1.;
         hazeLight+=key*lamp*falloff*(.008+.012*plume)*(1.-smoothstep(6.6,7.1,pos.y));
         hazeLight+=(vec3(.73,.82,.81)+red*.64*smoothstep(3.6,6.,abs(pos.x)))*pressure*.125*plume;
         float jet=length(vec2(abs(pos.x)-4.95,mod(pos.z+1.5,6.)-3.)+vec2(.21*sin(pos.y+clock),0.));
         hazeLight+=key*.113*plume*exp(-jet*2.6)*exp(-abs(pos.y-1.74)*.85);
         pos+=stepRay;
       }
       lit+=hazeLight*(reach/float(steps))*(.81+.26*storm);
     }
     if(hdr==1){
       vec3 signal=mix(lit+vec3(.006,.009,.012),air,clamp(mist,0.,.89));
       result=vec4(min(signal*signal,vec3(112.)),stage==1&&!grate?smoothstep(.3,.67,wet.r):0.);
       return;
     }
     lit=lit/(1.+max(lit-.59,vec3(0.))*.96);
     result=vec4(mix(lit+vec3(.005,.007,.008),air,clamp(mist,0.,.89)),1.);return;
   }

    vec3 sunlight=vec3(1.0,.66,.31);
    float angle=max(0.,dot(ref,sunRay));
    float facing=max(0.,dot(ray,sunRay));
    float intensity=clamp(d*(.0058+.000085*d),0.,.85);
    float alpha=1.;
    float nv=clamp(-dot(ray,normal),.001,1.);
    vec3 F0=mix(vec3(.035),min(rgb,vec3(.91)),metallic);
    vec3 fres=F0+(1.-F0)*pow(1.-nv,5.);
    if(lightOn==1){
     vec3 H=normalize(sunRay-ray);
     float nl=max(.0,dot(normal,sunRay));
     float nh=max(.0,dot(normal,H));
     float a2=pow(roughness,4.);
     float D=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.)+.0001);
     float k=pow(1.+roughness,2.)*.125;
     float G=(nv/(nv*(1.-k)+k))*(nl/(nl*(1.-k)+k));
     rgb+=sunlight*min(vec3(1.6),fres*D*G/(4.*nv+.001));
    }
    if(mirrorOn==1&&stage!=2){
     vec3 w=cameraToWorld*ref;
     vec2 st=vec2(.5+atan(w.x,w.z)/6.283185,.748-asin(clamp(w.y,-1.,1.))*.95);
     vec3 env=textureLod(skyLight,vec2(st.x,clamp(st.y,.02,.98)),roughness*6.).rgb;
     rgb=mix(rgb,env,clamp(fres*(1.-roughness)*.76,0.,.65));
    }
    if(stage==1){
      float wet=1.-smoothstep(.18,.64,rgb.g);
      float fresnel=pow(1.-nv,2.);
      float ripple=texture(surfaces,vec3(coords.xy*10.,3.)).r;
      rgb*=.84+.31*ripple;
      float flash=pow(angle,54.)*.32+pow(angle,360.)*.77;
      rgb+=sunlight*(.11*pow(angle,15.)+flash*(.3+.7*ripple))*(.27+.73*wet);
      alpha=mirrorOn==1?1.-wet*(.16+.46*fresnel):1.;
    }else if(stage==2){
      rgb=rgb*.73+vec3(.045,.055,.076);
    }else{
      float rough=stage==3?.46:.69;
      float rim=pow(1.-nv,3.);
      rgb+=sunlight*(.043*pow(angle,5.)+pow(angle,42.)*.42+pow(angle,185.)*.6);
      rgb+=vec3(.11,.147,.18)*rim*(1.-rough);
      if(stage==3)rgb+=vec3(1.,.65,.32)*pow(max(0.,dot(normal,sunRay)),2.)*.17;
    }
    if(contact==1&&stage==1){
      vec3 w=cameraPos+cameraToWorld*eye;
      vec3 uv=vec3((w.x-1.507*w.y)/58.+.5,(w.z-2.377*w.y)/62.+.5,.992-w.y/20.);
      float vis=0.;
      for(int j=0;j<4;j++)vis+=texture(occlusion,vec3(uv.xy+(vec2(j%2,j/2)-.5)*shadeStep,uv.z-.0016));
      rgb*=mix(vec3(.49,.608,.76),vec3(1.),vis*.25);
      float scatter=texture(surfaces,vec3(w.xz*.103,more.z)).r;
      rgb+=vec3(.083,.112,.137)*smoothstep(.4,.65,scatter)*smoothstep(.32,.63,rgb.g);
    }
    vec3 air=mix(vec3(.52,.595,.68),vec3(1.,.72,.42),pow(facing,5.)*.84);
    if(ultra==1){
      float distanceToEye=length(eye);
      float lowFog=1.-exp(-distanceToEye*.008*exp(-abs(ray.y)*4.));
      intensity=1.-(1.-intensity)*(1.-lowFog*storm);
      rgb=rgb/(1.+max(rgb-vec3(.72),vec3(0.))*.48);
    }
    result=vec4(mix(rgb,air,intensity),alpha);
  }`));
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
  model=loc('matrix');proj=loc('lens');fog=loc('haze');
  pass=loc('stage');sunDir=loc('sunRay');
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY,10,gl.RGBA8,512,512,maps.length);
  maps.forEach((c,i)=>gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,i,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,c));
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const ext=gl.getExtension('EXT_texture_filter_anisotropic');
  const softwareGPU=gl.getExtension("WEBGL_debug_renderer_info");
  const lanes=softwareGPU&&/SwiftShader|llvmpipe/i.test(gl.getParameter(softwareGPU.UNMASKED_RENDERER_WEBGL))?2:6;
  if(ext)gl.texParameterf(gl.TEXTURE_2D_ARRAY,ext.TEXTURE_MAX_ANISOTROPY_EXT,min(lanes,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  const arr=gl.TEXTURE_2D_ARRAY;
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(arr,gl.createTexture());gl.texStorage3D(arr,10,gl.RGBA8,512,512,maps.length);
  maps.forEach((c,i)=>{
    let p=c.getContext('2d').getImageData(0,0,512,512).data,r=new Uint8ClampedArray(p.length);
    const alloy=[mat.device,mat.hull,mat.metal,mat.carbon,mat.panel,mat.shell,mat.freight,mat.freightBlue,mat.deck,mat.drain,mat.scuffed,mat.bulk,mat.plating,mat.gate].includes(i);
    for(let j=0;j<p.length;j+=4){
      const x=j%2048,y=j-x;
      r[j]=127+(p[y+((x+2044)%2048)+1]-p[y+(x+4)%2048+1])*1.45;
      r[j+1]=127+(p[(j+1+p.length-2048)%p.length]-p[(j+2049)%p.length])*1.45;
      r[j+2]=alloy?138+abs(p[j+1]-127)*.53:4;
      r[j+3]=alloy?88+p[j+1]*.31:46+p[j+1]*.82;
    }
    gl.texSubImage3D(arr,0,0,0,i,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(r.buffer));
  });
  gl.generateMipmap(arr);gl.uniform1i(loc('material'),1);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  const env=fresh(1536,512);env.getContext('2d').drawImage(panorama,0,0,1536,512);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,env);gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1i(loc('skyLight'),2);gl.activeTexture(gl.TEXTURE0);
 }
 function textureId(c){
  let id=maps.push(c)-1;
  if(!gl){
   let levels=[];
   for(let s=512;s>=1;s>>=1){
    let cv=fresh(s),g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(c,0,0,s,s);
    levels.push(new Uint32Array(g.getImageData(0,0,s,s).data.buffer));c=cv;
   }
   mips.push(levels);
  }
  return id;
 }
 function resize(w,h){
  width=can.width=w;height=can.height=h;halfX=w/2;halfY=h/2;
  if(gl)gl.viewport(0,0,w,h);
  else{frame=ctx.createImageData(w,h);pixels=new Uint32Array(frame.data.buffer);depth=new Float32Array(w*h)}
 }
 // Pack static triangles into contiguous cell ranges. Bounding radii include
 // entire triangles, including long beams that cross partition boundaries.
 function partition(data,span){
  const cells=new Map();
  for(let i=0;i<data.length;i+=27){
   const x=floor((data[i]+data[i+9]+data[i+18])/(span*3)),z=floor((data[i+2]+data[i+11]+data[i+20])/(span*3));
   const key=x+z*2048;
   if(!cells.has(key))cells.set(key,{x:(x+.5)*span,z:(z+.5)*span,y:2.7,r:0,ids:[]});
   const c=cells.get(key);
   c.ids.push(i);
   for(let j=i;j<i+27;j+=9)c.r=max(c.r,(data[j]-c.x)**2+(data[j+1]-c.y)**2+(data[j+2]-c.z)**2);
  }
  let dest=new Float32Array(data.length),k=0;
  const chunks=[...cells.values()].sort((a,b)=>a.z-b.z||a.x-b.x);
  for(const c of chunks){
   c.first=k/9;c.count=c.ids.length*3;c.r=sqrt(c.r);
   for(let i of c.ids)for(let j=0;j<27;j++)dest[k++]=data[i+j];
   delete c.ids
  }
  let mesh=prepare(dest);mesh.chunks=chunks;return mesh
 }
 // Keep the original indexed meshes so a GPU reset can resume a paused wave.
 let epoch=0;
 function restore(){
  if(!gl||gl.isContextLost())throw Error('Graphics device is still unavailable.');
  epoch++;mode=0;powder=null;film=undefined;hdr=false;
  shadowMap=reflection=null;
  for(const cache of [locations,snowLoc])for(const key in cache)delete cache[key];
  gl.activeTexture(gl.TEXTURE0);setup();
 }
 function instances(mesh,positions){
  if(!gl)return mesh;
  mesh.placements=positions;
  gl.bindVertexArray(mesh.vao);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(positions.flat()),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(5);gl.vertexAttribPointer(5,3,gl.FLOAT,false,12,0);gl.vertexAttribDivisor(5,1);
  mesh.instances=positions.length;return mesh
 }
 function prepare(data,normals,ids){
  const mesh={data:data instanceof Float32Array?data:new Float32Array(data),normals,ids,epoch};
  if(gl){
   mesh.vao=gl.createVertexArray();gl.bindVertexArray(mesh.vao);
   gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.data,gl.STATIC_DRAW);
   let off=0;
   [3,2,3,1].forEach((size,i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,36,off);off+=size*4});
   if(normals){
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,normals,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(4);gl.vertexAttribPointer(4,4,gl.FLOAT,false,16,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ids,gl.STATIC_DRAW);mesh.count=ids.length
   }else gl.vertexAttrib4f(4,0,0,0,0);
  }
  return mesh;
 }
 let shadowMap,reflection;
 const locations=Object.create(null),loc=name=>locations[name]??=gl.getUniformLocation(prog,name);
 function target(old,w,h,shade){
  if(old&&old.w===w&&old.h===h)return old;
  if(old){gl.deleteFramebuffer(old.fb);gl.deleteTexture(old.tex);if(old.rb)gl.deleteRenderbuffer(old.rb)}
  const fb=gl.createFramebuffer(),tex=gl.createTexture(),rb=shade?null:gl.createRenderbuffer(),t=gl.TEXTURE_2D;
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.bindTexture(t,tex);
  gl.texStorage2D(t,shade?1:3,shade?gl.DEPTH_COMPONENT24:gl.RGBA8,w,h);
  gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,shade?gl.LINEAR:gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(t,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  for(let d of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(t,d,gl.CLAMP_TO_EDGE);
  if(shade){
   gl.texParameteri(t,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
   gl.texParameteri(t,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,t,tex,0);gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  }else{
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,t,tex,0);
   gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);
   gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,rb)
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);return {w,h,fb,tex,rb}
 }
 function uniforms(){
  const size=[512,768,1024,1536,2048][settings.quality];
  gl.activeTexture(gl.TEXTURE3);shadowMap=target(shadowMap,size,size,true);
  gl.bindTexture(gl.TEXTURE_2D,shadowMap.tex);gl.uniform1i(loc('occlusion'),3);
  gl.activeTexture(gl.TEXTURE4);let factor=[.25,.31,.42,.5,.6][settings.quality];
  reflection=target(reflection,max(8,floor(width*factor)),max(8,floor(height*factor)),false);
  gl.bindTexture(gl.TEXTURE_2D,reflection.tex);gl.uniform1i(loc('mirrorTex'),4);gl.activeTexture(gl.TEXTURE0);
  gl.uniform4f(loc('wetIds'),mat.dew,0,0,0);
  const aShot=player.discharge;
  gl.uniform4f(loc('arc'),aShot?.x||0,aShot?.y||0,aShot?.z||0,aShot?max(0,1-(elapsed-aShot.t)*9.6):0);
  const rings=new Float32Array(32),spots=new Float32Array(24);
  player.traces.forEach((v,j)=>{const t=elapsed-v.t;rings.set([v.x,v.z,t,max(0,1-t/.8)],j*4)});
  for(let j of [0,1]){
   const t=(elapsed+j*.39)%.92;
   rings.set([j?4.95:-4.95,j?7.5:-4.5,t,.54*max(0,1-t/.8)],24+j*4)
  }
  player.stains.forEach((v,j)=>spots.set([v.x,v.z,0,max(0,1-(elapsed-v.t)/25)],j*4));
  gl.uniform4fv(loc('drops[0]'),rings);gl.uniform4fv(loc('stains[0]'),spots);
  gl.uniform1f(loc('core'),wave>=4?1:0);gl.uniform1f(loc('clock'),elapsed);
  gl.uniform1f(loc('flash'),player.flash*15);gl.uniform1f(loc('shadeStep'),1.64/size);
  gl.uniform1i(loc('contact'),ArcQuality.shadows?1:0);
  gl.uniform4f(loc('mids'),mat.chitin,mat.bone,mat.mouth,mat.suede);gl.uniform4f(loc('more'),mat.ribbed,mat.drain,mat.wetness,mat.scuffed);
  gl.uniform2f(loc('extent'),width,height);
  const m=transform(player.x,player.y,player.z,player.yaw,player.pitch),a=point(m,.36,.02,.29),b=point(m,0,-.39,-.29);
  gl.uniform3f(loc('spinal'),b.x,b.y,b.z);gl.uniform3f(loc('lampEye'),a.x,a.y,a.z);gl.uniform3f(loc('lampAxis'),m[6],m[7],m[8])
 }
 function layer(k){
  if(gl){
   if((k===2&&settings.vault)||k===6){
    const t=k===2?reflection:shadowMap;
    gl.activeTexture(k===2?gl.TEXTURE4:gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,null);
    gl.activeTexture(gl.TEXTURE0);gl.bindFramebuffer(gl.FRAMEBUFFER,t.fb);gl.viewport(0,0,t.w,t.h);
    gl.clear(gl.DEPTH_BUFFER_BIT|(k===2?gl.COLOR_BUFFER_BIT:0));
   }else if((mode===2&&settings.vault)||mode===6){
    gl.bindFramebuffer(gl.FRAMEBUFFER,hdr?film.target:null);gl.viewport(0,0,width,height);
    gl.activeTexture(mode===2?gl.TEXTURE4:gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,(mode===2?reflection:shadowMap).tex);
    if(mode===2)gl.generateMipmap(gl.TEXTURE_2D);gl.activeTexture(gl.TEXTURE0)
   }
  }
  mode=k;
  if(gl){
   if(settings.vault)gl.colorMask(k!==7,k!==7,k!==7,k!==7);
   gl.uniform1i(pass,k);
   if(k===1&&!settings.vault)gl.enable(gl.BLEND);else gl.disable(gl.BLEND);
  }
 }
 function begin(m,f){
  view=m;focal=f;viewPass=false;
  const l=point(m,player.x+.535,player.y+.355,player.z+.844);
  screenSunX=halfX+f*l.x/max(.01,l.z);screenSunY=halfY+f*(2*Math.tan(player.pitch)+l.y/max(.01,l.z));
  if(gl){
   uniforms();
   hdr=false;
   if(settings.vault&&settings.quality>=2){
    if(film===undefined)film=createVaultFilm(gl,shader,prog);
    if(film)hdr=film.begin(width,height,view,focal);
   }else if(film)film.clear();
   gl.uniform1i(loc('hdr'),hdr?1:0);
   gl.uniform1i(loc('vault'),settings.vault?1:0);
   gl.uniform1f(loc('emitId'),mat.lumen);
   gl.uniform3fv(loc('cameraPos'),inverse(m).slice(9));
   gl.uniform3f(sunDir,l.x/1.06,l.y/1.06,l.z/1.06);gl.uniform1i(loc('ultra'),settings.quality>=2?1:0);
   for(const [n,v] of [['detail',ArcQuality.textures],['lightOn',ArcQuality.lighting],['mirrorOn',ArcQuality.reflections]])gl.uniform1i(loc(n),v?1:0);
   gl.uniform1f(loc('storm'),ArcQuality.volumetrics?.52+.27*sin(elapsed*.57):0);
   gl.uniformMatrix3fv(loc('cameraToWorld'),false,[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]]);
  }layer(0);
  if(gl){gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform2f(proj,focal/halfX,focal/halfY);gl.uniform1f(fog,1)}
  else{pixels.fill(0);depth.fill(0)}
 }
 // Depth-tested powder. Each point has a deterministic world trajectory.
 let powder=null;const snowLoc=Object.create(null);
 function powderPass(t){
  if(!gl||!ArcQuality.particles)return;
  if(!powder){
   powder=gl.createProgram();
   gl.attachShader(powder,shader(gl.VERTEX_SHADER,`
    precision highp float;
    uniform mat3 basis;
    uniform vec3 origin;
    uniform vec2 lens;
    uniform float t,f;
    out float opacity;
    float rnd(float n){return fract(sin(n*127.1+311.7)*43758.5453);}
    void main(){
     float id=float(gl_VertexID)+1.;
     vec3 a=vec3(rnd(id),rnd(id+35.44),rnd(id+.765));
     float speed=1.4+2.7*a.z;
     vec3 flow=vec3(1.8*t-2.4*cos(.57*t)+sin(t*.75+a.z*44.)*.33,-t*speed,.62*t+sin(t+a.y*6.28)*.32);
     vec3 box=vec3(29.,15.,29.);
     vec3 local=mod(a*box+flow-origin+box*.5,box)-box*.5;
     vec3 eye=basis*local;
     gl_Position=vec4(eye.xy*lens,eye.z*1.00036-.090016,eye.z);
     gl_PointSize=clamp(f*(.008+.023*a.x)/max(.4,eye.z),1.3,9.);
     opacity=.67*(1.-smoothstep(7.,14.1,length(local)))*smoothstep(.42,2.,eye.z);
    }`));
   gl.attachShader(powder,shader(gl.FRAGMENT_SHADER,`
    precision highp float;
    in float opacity;
    out vec4 result;
    void main(){
     vec2 s=gl_PointCoord-.5;
     s.x=(s.x-s.y*.62)*1.86;
     float a=1.-smoothstep(.04,.5,length(s));
     result=vec4(.91,.956,1.,opacity*a);
    }`));
   gl.linkProgram(powder);
   if(!gl.getProgramParameter(powder,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(powder));
  }
  gl.bindVertexArray(null);gl.useProgram(powder);
  const loc=k=>snowLoc[k]??=gl.getUniformLocation(powder,k);
  gl.uniformMatrix3fv(loc('basis'),false,view.slice(0,9));
  gl.uniform3f(loc('origin'),player.x,player.y,player.z);
  gl.uniform2f(loc('lens'),focal/halfX,focal/halfY);
  gl.uniform1f(loc('t'),t);gl.uniform1f(loc('f'),focal);
  gl.enable(gl.BLEND);gl.depthMask(false);
  gl.drawArrays(gl.POINTS,0,Math.round([380,1200,2950,4600,7400][settings.quality]*(.74+.26*sin(t*.57))));
  gl.depthMask(true);gl.disable(gl.BLEND);gl.useProgram(prog)
 }
 function hands(f){
  if(!settings.vault)powderPass(elapsed);
  view=unit;viewPass=true;focal=f;layer(3);
  if(gl){gl.clear(gl.DEPTH_BUFFER_BIT);gl.uniform2f(proj,f/halfX,f/halfY);gl.uniform1f(fog,0)}
  else depth.fill(0);
 }
 function draw(mesh,local=unit){
  const m=local===unit?view:view===unit?local:multiply(view,local);
  if(gl){
   if(mesh.epoch!==epoch){
    Object.assign(mesh,prepare(mesh.data,mesh.normals,mesh.ids));
    if(mesh.placements)instances(mesh,mesh.placements)
   }
   gl.uniformMatrix4fv(model,false,[m[0],m[1],m[2],0,m[3],m[4],m[5],0,m[6],m[7],m[8],0,m[9],m[10],m[11],1]);
   gl.bindVertexArray(mesh.vao);
   if(mesh.count)gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
   else if(mesh.instances)gl.drawArraysInstanced(gl.TRIANGLES,0,mesh.data.length/9,mesh.instances);
   else if(mesh.chunks&&mode!==6){
    const ax=halfX/focal,ay=halfY/focal,sx=sqrt(1+ax*ax),sy=sqrt(1+ay*ay);
    let start=0,count=0;
    for(const c of mesh.chunks){
     const u=point(m,c.x,c.y,c.z);
     if(u.z+c.r<near||abs(u.x)>ax*u.z+c.r*sx||abs(u.y)>ay*u.z+c.r*sy){
      if(count)gl.drawArrays(gl.TRIANGLES,start,count);
      count=0;continue
     }
     if(!count)start=c.first;
     count+=c.count
    }
    if(count)gl.drawArrays(gl.TRIANGLES,start,count)
   }else gl.drawArrays(gl.TRIANGLES,0,mesh.data.length/9);
  }else raster(mesh.data,m);
 }
 // Near-plane clipping and perspective correct, depth-tested triangle spans.
 const projected=new Float64Array(15),cut=new Float64Array(20);
 function raster(data,m){
  const kx=halfX/focal,ky=halfY/focal,p=projected;
  for(let i=0;i<data.length;i+=27){
   let mask=31,clip=false;
   for(let j=0,t=i;j<15;j+=5,t+=9){
    const X=data[t],Y=data[t+1],Z=data[t+2];
    const x=p[j]=m[0]*X+m[3]*Y+m[6]*Z+m[9], y=p[j+1]=m[1]*X+m[4]*Y+m[7]*Z+m[10], z=p[j+2]=m[2]*X+m[5]*Y+m[8]*Z+m[11];
    p[j+3]=data[t+3];p[j+4]=data[t+4];
    mask&=(z<near?1:0)|(x<-kx*z?2:0)|(x>kx*z?4:0)|(y<-ky*z?8:0)|(y>ky*z?16:0);
    if(z<near)clip=true;
   }
   if(mask)continue;
   if(!clip){tri(p,0,5,10,data,i);continue}
   let n=0;
   for(let j=0,prev=10;j<15;prev=j,j+=5){
    let a=p[prev+2],b=p[j+2];
    if((a<near)!==(b<near)){
     const t=(near-a)/(b-a);for(let l=0;l<5;l++)cut[n++]=mix(p[prev+l],p[j+l],t);
    }
    if(b>=near)for(let l=0;l<5;l++)cut[n++]=p[j+l];
   }
   if(n>=15)tri(cut,0,5,10,data,i);
   if(n===20)tri(cut,0,10,15,data,i);
  }
 }
 function tri(p,a,b,c,d,i){
  const za=1/p[a+2],zb=1/p[b+2],zc=1/p[c+2],
  ax=halfX+focal*p[a]*za,ay=halfY-focal*p[a+1]*za,
  bx=halfX+focal*p[b]*zb,by=halfY-focal*p[b+1]*zb,
  cx=halfX+focal*p[c]*zc,cy=halfY-focal*p[c+1]*zc;
  const x1=bx-ax,x2=cx-ax,y1=by-ay,y2=cy-ay,area=x1*y2-y1*x2;
  if(abs(area)<.08)return;
  const miny=max(0,Math.ceil(min(ay,by,cy)-.5)),maxy=min(height-1,floor(max(ay,by,cy)-.5));
  if(miny>maxy)return;
  const ua=p[a+3],ub=p[b+3],uc=p[c+3],va=p[a+4],vb=p[b+4],vc=p[c+4],
  mip=clamp(floor((ArcQuality.textures?8.86:10.26)+.5*Math.log2(abs(((ub-ua)*(vc-va)-(uc-ua)*(vb-va))/area)+1e-10)-.28),0,9),
  tex=mips[d[i+8]][mip],size=512>>mip,mask=size-1,
  u=ua*za*size,v=va*za*size,du1=ub*zb*size-u,du2=uc*zc*size-u,dv1=vb*zb*size-v,dv2=vc*zc*size-v,
  r=1/area,ux=(du1*y2-du2*y1)*r,uy=(du2*x1-du1*x2)*r,vx=(dv1*y2-dv2*y1)*r,vy=(dv2*x1-dv1*x2)*r,
  zx=((zb-za)*y2-(zc-za)*y1)*r,zy=((zc-za)*x1-(zb-za)*x2)*r,
  room=settings.vault,lit=room&&d[i+8]===mat.lumen,
  dist=(p[a+2]+p[b+2]+p[c+2])/3,h=viewPass?0:room?(ArcQuality.volumetrics?min(.64,dist*.016)*(lit?.47:1):0):clamp(dist*(.0058+.000085*dist),0,.85),
  red=d[i+5]*(1-h),green=d[i+6]*(1-h),blue=d[i+7]*(1-h),hr=h*(room?19:157),hg=h*(room?26:162),hb=h*(room?28:175);
  // View-dependent strip reflections on the close suit, also on software.
  let sr=0,sg=0,sb=0;
  if(mode===4&&!lit&&ArcQuality.lighting){
   const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],l=p[c]-p[a],m=p[c+1]-p[a+1],n=p[c+2]-p[a+2];
   const nx=y*n-z*m,ny=z*l-x*n,nz=x*m-y*l,den=nx*nx+ny*ny+nz*nz;
   if(den>1e-16){
    const f=2*(nx*p[a]+ny*p[a+1]+nz*p[a+2])/den;
    const inv=1/sqrt(p[a]**2+p[a+1]**2+p[a+2]**2);
    const rx=(p[a]-nx*f)*inv,ry=(p[a+1]-ny*f)*inv,rz=(p[a+2]-nz*f)*inv;
    const band=1/(1+140*(ry-.08)**2),high=max(0,ry)**9;
    const fall=d[i+8]===mat.cloth?.12:1;
    const warm=band*max(0,rx)*fall,cold=(band*max(0,-rx)*.56+high*(.48+.39*rz))*fall;
    sr=warm*61+cold*45;sg=warm*18+cold*63;sb=warm*10+cold*67
   }
  }
  const ab=x1/y1,ac=x2/y2,bc=(cx-bx)/(cy-by),detail=mips[3][min(6,mip+1)],detailSize=512>>min(6,mip+1),detailScale=detailSize*10/size;
  for(let y=miny;y<=maxy;y++){
   const sy=y+.5,dy=sy-ay;
   let left,right;
   if((sy<ay)!==(sy<by)){left=ax+ab*dy;right=(sy<ay)!==(sy<cy)?ax+ac*dy:bx+bc*(sy-by)}
   else{left=ax+ac*dy;right=bx+bc*(sy-by)}
   const x0=max(0,Math.ceil(min(left,right)-.5)),x3=min(width-1,floor(max(left,right)-.5)),dx=x0+.5-ax;
   let w=za+dx*zx+dy*zy,s=u+dx*ux+dy*uy,t=v+dx*vx+dy*vy;
   for(let q=y*width+x0,last=y*width+x3;q<=last;q++,w+=zx,s+=ux,t+=vx){
    if(w<depth[q])continue;
    depth[q]=w;
    const iz=1/w,px=tex[(floor(s*iz)&mask)+(floor(t*iz)&mask)*size];
    let cr=(px&255)*red+hr+sr,cg=((px>>>8)&255)*green+hg+sg,cb=((px>>>16)&255)*blue+hb+sb;
    if(room&&mode===1){
     const noise=detail[(floor(s*iz*detailScale)&(detailSize-1))+(floor(t*iz*detailScale)&(detailSize-1))*detailSize]&255;
     if(ArcQuality.reflections){
      const k=clamp(iz*.023+.14,.1,.5)*(.49+.003*noise)*min(1,cg*.039),src=pixels[q];
      if(src){cr=mix(cr,src&255,k);cg=mix(cg,(src>>>8)&255,k);cb=mix(cb,(src>>>16)&255,k)}
     }
     if(ArcQuality.lighting){
      let v=noise*.0018+.74;
      cr*=v;cg*=v;cb*=v
     }
    }else if(mode===1){
     // A second mirrored depth pass supplies live reflections in melted patches.
     const rough=detail[(floor(s*iz*detailScale)&(detailSize-1))+(floor(t*iz*detailScale)&(detailSize-1))*detailSize]&255;
     const f=ArcQuality.textures?.715+.00222*rough:1;cr*=f;cg*=f;cb*=f;
     const wet=clamp((156-cg)*.0105,0,1),q0=pixels[q],
           v=(y-screenSunY)/focal,u=(q%width-screenSunX)/focal,
           brightness=1/(1+u*u*48+v*v*9),
           shine=brightness*brightness*(.32+.68*wet)*(.56+(px&255)*.006);
     if(ArcQuality.reflections&&wet>0&&q0){
      const k=wet*clamp(iz*.044,.16,.52);
      cr=mix(cr,(q0&255)*.73,k);cg=mix(cg,((q0>>>8)&255)*.77,k);cb=mix(cb,((q0>>>16)&255)*.83,k)
     }
     if(ArcQuality.lighting){
      cr+=shine*175;cg+=shine*102;cb+=shine*45;
      if(rough>208&&cg>130){cr+=23;cg+=26;cb+=31}
     }
    }
    pixels[q]=0xff000000|min(255,cr)|(min(255,cg)<<8)|(min(255,cb)<<16);
   }
  }
 }
 function open(x,y,z){
  if(x<0||x>=1||y<0||y>=1)return true;
  return depth[floor(y*height)*width+floor(x*width)]*(z-.17)<1.015
 }
 return {gpu:!!gl,restore,partition,instances,open,setup,textureId,prepare,resize,begin,layer,draw,hands,finish(){if(hdr)film.present();if(!gl)ctx.putImageData(frame,0,0)}};
})();
