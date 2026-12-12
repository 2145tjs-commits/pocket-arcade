// Additional alpine scenery. Coordinates are in the simulation's metre space.
let massif,rotor,tracks=[],trackPlayer,stormSheet,cloudRenderer;
function reliefHeight(x,z){
 const hummock=.52*sin(1.43*x+.37*z)*cos(z*.83)+.29*sin(x*.54-z*2.47)+.19*sin(4.8*x+z);
 return .009+hummock*(.027+.042*clamp((abs(x)-4)*.09,0,1));
}
function alpineModels(){
 const hill=new Shape(),rnd=rng(1954);
 const ring=(i,j)=>{
  const t=i*TAU/172,d=35+j*6+sin(t*14+j)*3.6;
  const edge=sin(t*7)+.61*cos(t*19)+.29*sin(t*47+j)+.14*cos(t*81+j);
  const lift=clamp(.7-.58*cos(t),.17,1);
  return [sin(t)*d,j===0?-5:lift*(3+j*2.5+edge*(1.55+.54*j))-.76,cos(t)*d];
 };
 for(let i=0;i<172;i++)for(let j=0;j<7;j++){
  const a=ring(i,j),b=ring(i+1,j),c=ring(i+1,j+1),d=ring(i,j+1);
  for(const [p,q,r] of [[a,b,c],[c,d,a]]){
   const x=q[0]-p[0],y=q[1]-p[1],z=q[2]-p[2],u=r[0]-p[0],v=r[1]-p[1],w=r[2]-p[2];
   const n=[y*w-z*v,z*u-x*w,x*v-y*u];if(n[1]<0)n.forEach((val,k)=>n[k]=-val);
   const snow=n[1]/(hypot(...n)||1)>.78-rnd()*.13;
   hill.quad(p,q,r,r,snow?0xf2f4fa:0x77818e,snow?'snow':'grit',1,1,n);
  }
 }
 for(let i=0;i<124;i++){
  const angle=rnd()*TAU,r=31+rnd()*5,h=.45+rnd()*2.7;
  hill.at(transform(sin(angle)*r,0,cos(angle)*r,angle,rnd()*.46,rnd()*.55),()=>{
   hill.bevel(0,0,0,3,h,2,.28,0x64717d,'grit');
   hill.bevel(0,h*.5,0,2.83,.38,1.94,.14,0xe9efff,'snow');
  });
 }
 massif=hill.finish();
 const s=new Shape('drone');
 for(let j=0;j<3;j++)s.at(transform(0,0,0,j*TAU/3,0,.07),()=>{
   s.box(.18,0,0,.315,.013,.05,0x222832,'carbon');
   s.box(.325,0,0,.031,.015,.052,0xff9b41);
 });
 rotor=s.finish();
 const c=stormSheet=fresh(512),ctx=c.getContext('2d'),a=ctx.createImageData(512,512),f=noiseField(512,4,7,.57);
 for(let j=0;j<f.length;j++){
  const i=j*4; a.data[i]=218+f[j]*47;a.data[i+1]=231+f[j]*41;a.data[i+2]=245+f[j]*30;
  a.data[i+3]=clamp((f[j]+.21)*157,0,165)*sin(Math.PI*(j>>9)/512)**2;
 }
 ctx.putImageData(a,0,0);
}
function weather(g,p,y,h){
 if(!ArcQuality.volumetrics||!stormSheet)return;
 const gust=.5+.5*sin(elapsed*.34+.3*sin(elapsed*.41));
 g.save();
 if(cloudRenderer&&settings.quality>=3)cloudRenderer(g,p,elapsed,gust);
 else{
  const w=h*1.54,off=((-p.yaw*F+elapsed*8)%w+w)%w;
  g.globalAlpha=.53+.38*gust;
  for(let x=off-w;x<W;x+=w)g.drawImage(stormSheet,x,y-h*.93,w,h*.89);
 }
 g.restore();
}
function trail(p){
 if(trackPlayer!==p){trackPlayer=p;tracks=[]}
 const last=tracks.at(-1);
 if((!last||hypot(p.x-last.x,p.z-last.z)>.71)&&p.height<.04){
  tracks.push({x:p.x,z:p.z,a:p.yaw,side:last?-last.side:1,t:elapsed});
  if(tracks.length>48)tracks.shift()
 }
 if(!ArcQuality.textures)return;
 for(const b of tracks){
  const t=elapsed-b.t;if(t>24||!visible(b.x,.08,b.z))continue;
  const sn=sin(b.a),cs=cos(b.a),sx=b.x+b.side*.115*cs,sz=b.z-b.side*.115*sn;
  const foot=(x,z)=>project(sx+x*cs+z*sn,reliefHeight(sx,sz)+.014,sz+z*cs-x*sn);
  let l=foot(0,0);if(!l||l.z>13||l.z<.55||l.x>W||l.x<0||l.y>H)continue;
  fx.save();fx.globalAlpha=(1-t/24)*.52;
  for(let i=0;i<7;i++){
   if(i===2)continue;
   const z=i*.05-.16,w=i<2?.056:.073;
   const a=foot(-w,z),c=foot(0,z+.02),d=foot(w,z);
   if(a&&c&&d){
    path(fx,'#304966',max(1,l.r*.023),a.x,a.y,c.x,c.y,d.x,d.y);
    path(fx,'#d2e4fc',max(.45,l.r*.006),a.x,a.y+1,c.x,c.y+1,d.x,d.y+1)
   }
  }
  fx.restore()
 }
}
// Optional WebGPU cloud pass. Integrate a turbulent volume along the view ray.
async function prepareClouds(){
 if(!navigator.gpu)return;
 const adapter=await navigator.gpu.requestAdapter();if(!adapter)return;
 const device=await adapter.requestDevice(),canvas=fresh(448,256),ctx=canvas.getContext('webgpu'),format=navigator.gpu.getPreferredCanvasFormat();
 if(!ctx)return;
 ctx.configure({device,format,alphaMode:'premultiplied'});
 const code=`
 struct Params{time:f32, yaw:f32, pitch:f32, aspect:f32, scale:f32, gust:f32}
 @group(0) @binding(0) var<uniform> p:Params;
 @vertex fn vs(@builtin(vertex_index) index:u32)->@builtin(position) vec4f{
   var v=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
   return vec4f(v[index],0,1);
 }
 fn hash(a:vec3f)->f32{
   var q=fract(a*.1031);q+=vec3f(dot(q,q.yzx+vec3f(33.33)));return fract((q.x+q.y)*q.z);
 }
 fn noise(a:vec3f)->f32{
  let cell=floor(a);let b=fract(a);let w=b*b*(vec3f(3.)-2.*b);
  let x=vec3f(1,0,0);let y=x.zxy;let z=x.yzx;
  let f=mix(mix(hash(cell),hash(cell+x),w.x),mix(hash(cell+y),hash(cell+x+y),w.x),w.y);
  let g=mix(mix(hash(cell+z),hash(cell+z+x),w.x),mix(hash(cell+z+y),hash(cell+z+x+y),w.x),w.y);
  return mix(f,g,w.z);
 }
 @fragment fn fs(@builtin(position) pos:vec4f)->@location(0) vec4f{
   let uv=(pos.xy/vec2f(448,256)-vec2f(.5))*vec2f(p.aspect,-1.)*p.scale;
   let elev=sin(p.pitch)+uv.y*cos(p.pitch);
   if(elev<.045){return vec4f(0.);}
   let z=cos(p.pitch)-uv.y*sin(p.pitch);
   let ray=normalize(vec3f(uv.x*cos(p.yaw)+z*sin(p.yaw),elev,z*cos(p.yaw)-uv.x*sin(p.yaw)));
   var trans=1.;var sum=vec3f(0.);
   for(var i=0;i<12;i++){
    let q=ray*((1.8+f32(i)*.088)/ray.y)+vec3f(p.time*.046,0.,.04*p.time);
    let f=noise(q)+.43*noise(q*2.7)+.18*noise(q*6.9);
    let d=smoothstep(.72,.99,f+.1*p.gust)*.142;
    let light=mix(vec3f(.38,.48,.6),vec3f(1.,.91,.79),clamp(.57+f-noise(q+vec3f(.13,.21,.26))*1.45,0.,1.));
    sum+=trans*d*light;trans*=1.-d;
   }
   return vec4f(sum,1.-trans)*smoothstep(.045,.19,elev)*.76;
 }`;
 const module=device.createShaderModule({code}),pipeline=await device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]}});
 const buffer=device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer}}]});
 device.lost.then(()=>cloudRenderer=null);
 cloudRenderer=(g,p,t,gust)=>{
  device.queue.writeBuffer(buffer,0,new Float32Array([t,p.yaw,p.pitch,W/H,H/F,gust]));
  const enc=device.createCommandEncoder(),pass=enc.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});
  pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.draw(3);pass.end();device.queue.submit([enc.finish()]);g.drawImage(canvas,0,0,W,H);
 }
}
