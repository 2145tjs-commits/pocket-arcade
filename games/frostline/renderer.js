'use strict';
// Frostline • small dual-backend rasterizer. Both paths use the same triangles,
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
 const can=$('world'),gl=can.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false,preserveDrawingBuffer:true});
 const ctx=gl?null:can.getContext('2d'),maps=[],mips=[],near=.045;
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
  uniform mat4 matrix;
  uniform vec2 lens;
  out vec3 color;
  out vec3 coords;
  out vec3 eye;
  void main(){
    vec3 p=(matrix*vec4(xyz,1.)).xyz;
    eye=p;gl_Position=vec4(p.xy*lens,p.z*1.00036-.090016,p.z);
    coords=vec3(uv,layer);color=tint;
  }`));
  gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,`
  precision highp float;
  precision highp sampler2DArray;
  uniform sampler2DArray surfaces,material;
  uniform sampler2D skyLight;
  uniform mat3 cameraToWorld;
  uniform float storm;
  uniform int lightOn,mirrorOn,detail;
  uniform float haze;
  in vec3 color;
  in vec3 coords;
  in vec3 eye;
  uniform vec3 sunRay;
  uniform int stage;
  uniform int ultra;
  out vec4 result;
  void main(){
    vec3 rgb=texture(surfaces,coords,detail==1?-.22:1.2).rgb*color;
    vec4 finish=texture(material,coords);
    vec2 slope=(finish.rg-.5);
    float metallic=finish.b,roughness=max(.09,finish.a);
    float d=haze/gl_FragCoord.w;
    vec3 ray=normalize(eye);
    vec3 normal=normalize(cross(dFdx(eye),dFdy(eye)));
    if(dot(normal,ray)>0.)normal=-normal;
    if(detail==1){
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
  model=gl.getUniformLocation(prog,'matrix');proj=gl.getUniformLocation(prog,'lens');fog=gl.getUniformLocation(prog,'haze');
  pass=gl.getUniformLocation(prog,'stage');sunDir=gl.getUniformLocation(prog,'sunRay');
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY,10,gl.RGBA8,512,512,maps.length);
  maps.forEach((c,i)=>gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,i,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,c));
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  const ext=gl.getExtension('EXT_texture_filter_anisotropic');
  if(ext)gl.texParameterf(gl.TEXTURE_2D_ARRAY,ext.TEXTURE_MAX_ANISOTROPY_EXT,min(16,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  const arr=gl.TEXTURE_2D_ARRAY;
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(arr,gl.createTexture());gl.texStorage3D(arr,10,gl.RGBA8,512,512,maps.length);
  maps.forEach((c,i)=>{
    let p=c.getContext('2d').getImageData(0,0,512,512).data,r=new Uint8ClampedArray(p.length);
    const alloy=[mat.device,mat.hull,mat.metal,mat.carbon,mat.panel,mat.shell,mat.freight,mat.freightBlue].includes(i);
    for(let j=0;j<p.length;j+=4){
      const x=j%2048,y=j-x;
      r[j]=127+(p[y+((x+2044)%2048)+1]-p[y+(x+4)%2048+1])*1.45;
      r[j+1]=127+(p[(j+1+p.length-2048)%p.length]-p[(j+2049)%p.length])*1.45;
      r[j+2]=alloy?138+abs(p[j+1]-127)*.53:4;
      r[j+3]=alloy?88+p[j+1]*.31:46+p[j+1]*.82;
    }
    gl.texSubImage3D(arr,0,0,0,i,512,512,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(r.buffer));
  });
  gl.generateMipmap(arr);gl.uniform1i(gl.getUniformLocation(prog,'material'),1);
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  const env=fresh(1536,512);env.getContext('2d').drawImage(panorama,0,0,1536,512);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,env);gl.generateMipmap(gl.TEXTURE_2D);
  gl.uniform1i(gl.getUniformLocation(prog,'skyLight'),2);gl.activeTexture(gl.TEXTURE0);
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
 function prepare(data){
  const mesh={data:new Float32Array(data)};
  if(gl){
   mesh.vao=gl.createVertexArray();gl.bindVertexArray(mesh.vao);
   gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.data,gl.STATIC_DRAW);
   let off=0;
   [3,2,3,1].forEach((size,i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,36,off);off+=size*4});
  }
  return mesh;
 }
 function layer(k){
  mode=k;
  if(gl){
   gl.uniform1i(pass,k);
   if(k===1)gl.enable(gl.BLEND);else gl.disable(gl.BLEND);
  }
 }
 function begin(m,f){
  view=m;focal=f;viewPass=false;
  const l=point(m,player.x+.535,player.y+.355,player.z+.844);
  screenSunX=halfX+f*l.x/max(.01,l.z);screenSunY=halfY+f*(2*Math.tan(player.pitch)+l.y/max(.01,l.z));
  if(gl){gl.uniform3f(sunDir,l.x/1.06,l.y/1.06,l.z/1.06);gl.uniform1i(gl.getUniformLocation(prog,'ultra'),settings.quality>=2?1:0);
   for(const [n,v] of [['detail',ArcQuality.textures],['lightOn',ArcQuality.lighting],['mirrorOn',ArcQuality.reflections]])gl.uniform1i(gl.getUniformLocation(prog,n),v?1:0);
   gl.uniform1f(gl.getUniformLocation(prog,'storm'),ArcQuality.volumetrics?.52+.27*sin(elapsed*.57):0);
   gl.uniformMatrix3fv(gl.getUniformLocation(prog,'cameraToWorld'),false,[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]]);
  }layer(0);
  if(gl){gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.uniform2f(proj,focal/halfX,focal/halfY);gl.uniform1f(fog,1)}
  else{pixels.fill(0);depth.fill(0)}
 }
 // Depth-tested powder. Each point has a deterministic world trajectory.
 let powder=null;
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
  const loc=k=>gl.getUniformLocation(powder,k);
  gl.uniformMatrix3fv(loc('basis'),false,view.slice(0,9));
  gl.uniform3f(loc('origin'),player.x,player.y,player.z);
  gl.uniform2f(loc('lens'),focal/halfX,focal/halfY);
  gl.uniform1f(loc('t'),t);gl.uniform1f(loc('f'),focal);
  gl.enable(gl.BLEND);gl.depthMask(false);
  gl.drawArrays(gl.POINTS,0,Math.round([380,1200,2950,4600,7400][settings.quality]*(.74+.26*sin(t*.57))));
  gl.depthMask(true);gl.disable(gl.BLEND);gl.useProgram(prog)
 }
 function hands(f){
  powderPass(elapsed);
  view=unit;viewPass=true;focal=f;layer(3);
  if(gl){gl.clear(gl.DEPTH_BUFFER_BIT);gl.uniform2f(proj,f/halfX,f/halfY);gl.uniform1f(fog,0)}
  else depth.fill(0);
 }
 function draw(mesh,local=unit){
  const m=local===unit?view:view===unit?local:multiply(view,local);
  if(gl){
   gl.uniformMatrix4fv(model,false,[m[0],m[1],m[2],0,m[3],m[4],m[5],0,m[6],m[7],m[8],0,m[9],m[10],m[11],1]);
   gl.bindVertexArray(mesh.vao);gl.drawArrays(gl.TRIANGLES,0,mesh.data.length/9);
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
  dist=(p[a+2]+p[b+2]+p[c+2])/3,h=viewPass?0:clamp(dist*(.0058+.000085*dist),0,.85),
  red=d[i+5]*(1-h),green=d[i+6]*(1-h),blue=d[i+7]*(1-h),hr=h*157,hg=h*162,hb=h*175;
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
    let cr=(px&255)*red+hr,cg=((px>>>8)&255)*green+hg,cb=((px>>>16)&255)*blue+hb;
    if(mode===1){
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
 return {gpu:!!gl,setup,textureId,prepare,resize,begin,layer,draw,hands,finish(){if(!gl)ctx.putImageData(frame,0,0)}};
})();
