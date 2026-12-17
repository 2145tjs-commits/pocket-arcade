'use strict';
// Whiteout, F07 recovery suit and hive. The indexed meshes use a common
// packed format with a baked visibility sample at each surface vertex.
const Rigs=(()=>{
 const pieces={},bounds={},meshes={},sides=[-1,1];
 let device,spine,flash;
 function load(name,encoded){
  const raw=atob(encoded),mem=new Uint8Array(raw.length);
  for(let i=0;i<mem.length;i++)mem[i]=raw.charCodeAt(i);
  const dv=new DataView(mem.buffer),nv=dv.getUint32(0,true),nt=dv.getUint32(4,true);
  const geometry=new Float32Array(nv*9),normals=new Float32Array(nv*4),ids=new Uint16Array(mem.buffer,8+18*nv,nt*3);
  const mats=characterLibrary.textures.map(t=>mat[t]);
  for(let j=0;j<nv;j++){
   const p=8+18*j,k=j*9,n=j*4;
   for(let a=0;a<3;a++){
    geometry[k+a]=dv.getInt16(p+a*2,true)/16000;
    normals[n+a]=dv.getInt8(p+a+10)/127;
    geometry[k+5+a]=mem[p+13+a]/255;
   }
   normals[n+3]=mem[p+17]/255;
   geometry[k+3]=dv.getInt16(p+6,true)/4096;geometry[k+4]=dv.getInt16(p+8,true)/4096;
   geometry[k+8]=mats[mem[p+16]];
  }
  { // the piece's own bounding box, for hitboxes that match the model
   const b=[1e9,1e9,1e9,-1e9,-1e9,-1e9];
   for(let j=0;j<nv;j++)for(let a=0;a<3;a++){const v=geometry[j*9+a];if(v<b[a])b[a]=v;if(v>b[3+a])b[3+a]=v}
   bounds[name]=b;
   const pos=new Float32Array(nv*3);for(let j=0;j<nv;j++){pos[j*3]=geometry[j*9];pos[j*3+1]=geometry[j*9+1];pos[j*3+2]=geometry[j*9+2]}
   meshes[name]={pos,ids:new Uint16Array(ids)}; // the real triangles, for exact hits
  }
  if(Screen.gpu)return Screen.prepare(geometry,normals,ids);
  // The software scanline renderer uses the same UVs and occlusion.
  const flat=new Float32Array(ids.length*9);
  for(let i=0;i<ids.length;i++){
   const ix=ids[i],n=ix*4,d=ix*9;
   let x=normals[n],y=normals[n+1],z=normals[n+2],ao=normals[n+3];
   for(let j=0;j<9;j++)flat[i*9+j]=geometry[d+j];
   if(geometry[d+8]===mat.lumen)continue;
   const s=.37+.42*max(0,y)+.14*abs(x);
   let rim=Math.pow(max(0,.46*x+.81*y-.34*z),29)*.68+Math.pow(max(0,-.67*x+.67*y+.32*z),17)*.38;
   flat[9*i+5]=ao*(geometry[d+5]*(s+.15*max(x,0))+rim);
   flat[9*i+6]=ao*(geometry[d+6]*s+rim*1.02);
   flat[9*i+7]=ao*(geometry[d+7]*s+rim*.96)
  }
  return Screen.prepare(flat)
 }
 function build(){
  for(const [key,file] of Object.entries(characterLibrary.meshes))pieces[key]=load(key,file);
  const s=new Shape('suit');
  s.bevel(.279,-.213,.524,.131,.155,.621,.027,0x303737,'plating');
  s.bevel(.279,-.209,.75,.112,.125,.5,.017,0x151818);
  s.bevel(.279,-.107,.451,.106,.092,.174,.021,0x343938,'plating');
  for(let j=0;j<3;j++)s.box(.258+j*.021,-.107,.36,.011,.012,.006,0x97eff0,'lumen',1,1,true);
  for(let j=0;j<6;j++)s.box(.28,-.14,.59+j*.039,.133,.023,.018,0x767a78);
  s.tube(.28,-.203,.968,.047,.21,0x262c2e,12);
  device=s.finish();
 }
 function suit(){
  const p=player,b=sin(p.bob)*p.stride,load=sin(p.reload/guns[p.gun].time*Math.PI),swap=sin(p.switching/.33*Math.PI),breath=sin(elapsed*1.96);
  const base=transform(p.x,p.y-.024+.007*breath+.014*b*b,p.z,p.yaw+.183+.046*b-.117*p.ads,-.048-.09*p.run+.023*p.recoil+.009*breath,-.039-b*.05-.027*p.ads);
  const local=(x,y,z,a=0,e=0,r=0,k=1)=>multiply(base,transform(x,y,z,a,e,r,k));
  Screen.layer(4);
  Screen.draw(pieces.torso,base);
  Screen.draw(pieces.helmet,local(.005+.028*p.ads,.099-.027*p.ads,.059+.042*p.ads,-.084+input.swipeX*3+.032*sin(elapsed*1.72),p.pitch*.58-.085*p.run+.017*breath,b*.031-.058*p.ads+.016*sin(elapsed*1.19)));
  const lift=local(0,.008+.05*p.ads,0,-.127-.28*load,p.pitch*.74+.088*p.ads+.207-.264*p.run+.14*p.recoil-.58*load-.56*swap,-.33*load+.054*b);
  Screen.draw(pieces.sleeves,lift);Screen.draw(device,lift);
  flash=point(lift,.28,-.203,1.08);
  spine=[];
  for(let j=0;j<8;j++)if(p.health>j*12.5){
   let a=local(0,-.216-j*.048,-.334,0,0,0,1-.032*j);
   Screen.draw(pieces.gauge,a);spine.push(point(a,0,0,-.007))
  }
  for(let i of sides){
   let t=local(i*.136,-.73,0,0,b*.54*i+p.crouch*1.12);
   Screen.draw(pieces.upperleg,t);Screen.draw(pieces.boot,multiply(t,transform(0,-.392,0,0,-max(0,i*.74*cos(p.bob)*p.stride)-p.crouch*1.97)))
  }
  Screen.layer(0)
 }
 function beast(e,mirror=false,depthPass=false,collect=null){
  const d=hypot(e.x-player.x,e.z-player.z)/e.size;
  const far=mirror||depthPass||d>[0,7,11,15,20][settings.quality]*(1+.54*player.ads)||(!Screen.gpu&&d>6);
  const part=key=>pieces[far?key+'_far':key],draw=(key,M)=>collect?collect.push([key,M]):Screen.draw(part(key),M);
  let phase=e.life*5.88+e.seed,a=sin(phase),lunge=e.wait<.68?sin(Math.PI*(1-e.wait/.68)):0;
  if(e.age!==undefined){lunge=0;a=0}
  let m=transform(e.x,e.y+.038*abs(a),e.z,e.yaw+.122*a,e.tilt-.13*lunge-.06,e.roll*.72+.036*a,e.size);
  if(mirror)m=multiply(Vault.reflection,m);
  draw('thorax',m);
  let head=multiply(m,transform(0,.255+.032*a,.218+.13*lunge,-.166*a,.086+.092*cos(phase)+.212*lunge,-.133*a));
  draw('skull',head);
  draw('jaw',multiply(head,transform(0,-.038,.089,0,-.243-.59*lunge+.129*sin(phase*.67))));
  for(let i of sides){
   const swing=a*i,knee=max(0,-cos(phase)*i),fold=e.age===undefined?0:min(1,4*e.age);
   function pair(key,x,y,z,yaw,pitch,roll){
    const t=transform(i*x,y,z,i*yaw,pitch,i*roll);
    for(let j=0;j<3;j++)t[j]*=i;
    const model=multiply(m,t);
    draw(key,model);
    return model
   }
   const arm=pair('humerus',.443,.267,-.057,-.096,-swing*.43+.58*lunge,.089+.175*knee+.47*lunge-.39*fold);
   draw('forearm',multiply(arm,transform(.235,-.406,0,-.227-.43*lunge,.022+.31*knee+.59*lunge+.39*fold,-.074-.191*knee)));
   const leg=pair('haunch',.126,-.335,-.05,.07,.51*swing+.21*knee,-.094+.63*fold);
   draw('hock',multiply(leg,transform(.151,-.32,.154,0,-.79*knee-.25*swing-.65*fold)));
   if(e.t)pair('diadem',0,.04,-.07,.12*sin(phase*.6),-.09+.24*lunge,.046*cos(phase*.73)+.18*lunge)
  }
 }
 // every body part as [name, matrix, bounds], posed exactly as it is drawn this frame
 function parts(e){const c=[];beast(e,false,false,c);return c.map(([k,M])=>[k,M,bounds[k],meshes[k]]).filter(q=>q[2])}
 return {build,beast,parts,suit,get spine(){return spine},get flash(){return flash}}
})();
