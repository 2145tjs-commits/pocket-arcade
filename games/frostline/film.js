'use strict';
// Full-scene linear light buffer. The alpha channel carries wetness on the
// planar deck. The forward pass remains available without float attachments.
function createVaultFilm(gl,shader,main){
 const t=gl.TEXTURE_2D,fb=gl.FRAMEBUFFER;
 if(!gl.getExtension('EXT_color_buffer_float'))return null;
 const resolve=gl.createProgram();
 gl.attachShader(resolve,shader(gl.VERTEX_SHADER,`
 precision highp float;
 out vec2 uv;
 void main(){
  uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));
  gl_Position=vec4(uv*2.-1.,0.,1.);
 }`));
 gl.attachShader(resolve,shader(gl.FRAGMENT_SHADER,`
 precision highp float;
 precision highp sampler2D;
 in vec2 uv;
 uniform sampler2D hdr,depthImage;
 uniform vec2 px,lens;
 uniform vec3 up;
 uniform int quality;
 uniform bool shadows,bounce,mirror;
 out vec4 outColor;
 vec3 position(vec2 p){
  float z=.045008/(1.00018-texture(depthImage,p).r);
  return vec3((2.*p-1.)/lens,1.)*z;
 }
 vec2 project(vec3 p){return .5+.5*lens*p.xy/p.z;}
 float luma(vec3 x){return dot(x,vec3(.2126,.7152,.0722));}
 // AgX base contrast, polynomial fit in exposure values.
 vec3 agx(vec3 c){
  const mat3 into=mat3(.842479,.042328,.042375,.078434,.878469,.078434,.079223,.079166,.879142);
  const mat3 from=mat3(1.196879,-.052896,-.052971,-.098021,1.151903,-.098043,-.099029,-.098962,1.151074);
  vec3 x=clamp((log2(max(into*c,vec3(1e-7)))+12.47393)/16.5,0.,1.);
  vec3 x2=x*x,x4=x2*x2;
  vec3 tone=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
  vec3 a=from*tone;
  return clamp(mix(vec3(luma(a)),a,1.18),0.,1.);
 }
 vec3 edgeAA(vec3 col){
  vec3 n=texture(hdr,uv+vec2(0.,px.y)).rgb,s=texture(hdr,uv-vec2(0.,px.y)).rgb;
  vec3 w=texture(hdr,uv-vec2(px.x,0.)).rgb,e=texture(hdr,uv+vec2(px.x,0.)).rgb;
  vec2 g=vec2(luma(e-w),luma(n-s));
  float k=length(g);
  if(k<.035+luma(col)*.28)return col;
  vec2 v=.55*vec2(-g.y,g.x)*px/k;
  vec3 m=.5*(texture(hdr,uv+v).rgb+texture(hdr,uv-v).rgb);
  return mix(col,min(m,col*2.+.046),.6);
 }
 void main(){
  vec4 src=texture(hdr,uv);
  vec3 center=position(uv);
  vec3 n=normalize(cross(dFdx(center),dFdy(center)));
  if(dot(n,center)>0.)n=-n;
  vec3 rgb=edgeAA(src.rgb);
  if(center.z<35.&&(shadows||bounce)){
   float occ=0.;
   vec3 indirect=vec3(0.);
   int count=quality>=4?12:6;
   vec2 v=vec2(.88,.47);
   float reach=clamp(.37*lens.y/center.z,px.y*5.,.085);
   for(int j=0;j<12;j++){
    if(j>=count)break;
    v=mat2(-.737,.675,-.675,-.737)*v;
    float radius=(float(j)+.5)/float(count);
    vec2 st=uv+v*vec2(px.x/px.y,1.)*reach*radius;
    vec3 d=position(st)-center;
    float r=length(d);
    float facing=max(0.,dot(d,n)/max(r,.001)-.12);
    float weight=facing*(1.-smoothstep(.03,.57,r));
    occ+=weight;
    indirect+=min(vec3(1.7),texture(hdr,st).rgb)*weight;
   }
   if(shadows)rgb*=max(.49,1.-1.92*occ/float(count));
   if(bounce)rgb+=sqrt(rgb+.004)*indirect*(.67/float(count));
  }
  // Trace the reflected ray in eye space. Off-screen hits and discontinuities
  // leave the mirrored geometry from the first pass intact.
  if(mirror&&src.a>.09&&center.z<22.){
   vec3 dir=reflect(normalize(center),up);
   float last=-1.;
   for(int j=1;j<=22;j++){
    float t=.042*float(j*j)+.02;
    vec3 p=center+t*dir;
    vec2 st=project(p);
    if(p.z<.07||any(greaterThan(abs(st-.5),vec2(.499))))break;
    float gap=p.z-position(st).z;
    if(gap>0.&&last<0.&&gap<.14+float(j)*.057){
     float fade=1.-smoothstep(.35,.495,max(abs(st.x-.5),abs(st.y-.5)));
     vec4 hit=texture(hdr,st);
     if(hit.a<.03)rgb=mix(rgb,min(hit.rgb,vec3(1.5)),.33*src.a*fade);
     break;
    }
    last=gap;
   }
  }
  outColor=vec4(agx(rgb*1.18),1.);
 }`));
 gl.linkProgram(resolve);
 if(!gl.getProgramParameter(resolve,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(resolve));
 const locations=Object.create(null),loc=name=>locations[name]??=gl.getUniformLocation(resolve,name);
 let W=0,H=0,out,color,depth,view,focal;
 function clear(){
  if(!out)return;
  gl.deleteFramebuffer(out);gl.deleteTexture(color);gl.deleteTexture(depth);out=null
 }
 function attachment(unit,kind,slot,filter){
  gl.activeTexture(gl.TEXTURE0+unit);
  const tex=gl.createTexture();gl.bindTexture(t,tex);
  gl.texStorage2D(t,1,kind,W,H);
  for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(t,p,filter);
  for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(t,p,gl.CLAMP_TO_EDGE);
  gl.framebufferTexture2D(fb,slot,t,tex,0);return tex
 }
 function begin(w,h,m,f){
  view=m;focal=f;
  if(!out||W!==w||H!==h){
   clear();W=w;H=h;out=gl.createFramebuffer();gl.bindFramebuffer(fb,out);
   color=attachment(5,gl.RGBA16F,gl.COLOR_ATTACHMENT0,gl.LINEAR);
   depth=attachment(6,gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT,gl.NEAREST);
   gl.activeTexture(gl.TEXTURE0);
   if(gl.checkFramebufferStatus(fb)!==gl.FRAMEBUFFER_COMPLETE){clear();gl.bindFramebuffer(fb,null);return false}
  }
  gl.bindFramebuffer(fb,out);return true
 }
 function present(){
  gl.bindFramebuffer(fb,null);gl.useProgram(resolve);gl.bindVertexArray(null);
  gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  gl.uniform1i(loc('hdr'),5);gl.uniform1i(loc('depthImage'),6);
  gl.uniform1i(loc('quality'),settings.quality);
  gl.uniform1i(loc('mirror'),ArcQuality.reflections&&settings.quality>=3);
  gl.uniform1i(loc('shadows'),!!ArcQuality.shadows);
  gl.uniform1i(loc('bounce'),!!ArcQuality.lighting);
  gl.uniform2f(loc('px'),1/W,1/H);gl.uniform3f(loc('up'),view[3],view[4],view[5]);
  gl.uniform2f(loc('lens'),2*focal/W,2*focal/H);
  gl.drawArrays(gl.TRIANGLES,0,3);gl.enable(gl.DEPTH_TEST);gl.useProgram(main)
 }
 return {begin,present,clear,get target(){return out}}
}
