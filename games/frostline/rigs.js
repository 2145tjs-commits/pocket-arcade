'use strict';
// Frostline, F07 recovery suit and hive. The indexed meshes use a common
// packed format with a baked visibility sample at each surface vertex.
const Rigs=(()=>{
 const pieces={},sides=[-1,1];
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
  const base=transform(p.x,p.y+.004*breath,p.z,p.yaw+.12+.039*b-.082*p.ads,-.09*p.run+.023*p.recoil+.006*breath,-b*.038-.045*p.ads);
  const local=(x,y,z,a=0,e=0,r=0,k=1)=>multiply(base,transform(x,y,z,a,e,r,k));
  Screen.layer(4);
  Screen.draw(pieces.torso,base);
  Screen.draw(pieces.helmet,local(.028*p.ads,.098-.027*p.ads,.025+.042*p.ads,-.106+input.swipeX*3,p.pitch*.58-.085*p.run+.013*breath,b*.031-.058*p.ads));
  const lift=local(0,.008+.05*p.ads,0,-.109-.28*load,p.pitch*.74+.146*p.ads-.264*p.run+.14*p.recoil-.58*load-.56*swap,-.33*load+.054*b);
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
 function beast(e,mirror=false){
  let phase=e.life*5.88+e.seed,a=sin(phase),lunge=e.wait<.68?sin(Math.PI*(1-e.wait/.68)):0;
  if(e.age!==undefined){lunge=0;a=0}
  let m=transform(e.x,e.y+.038*abs(a),e.z,e.yaw+.09*a,e.tilt-.13*lunge,e.roll*.68,e.size);
  if(mirror)m=multiply(Vault.reflection,m);
  Screen.draw(pieces.thorax,m);
  let head=multiply(m,transform(0,.229+.026*a,.188+.105*lunge,-.108*a,.09*cos(phase)+.212*lunge,-.091*a));
  Screen.draw(pieces.skull,head);
  Screen.draw(pieces.jaw,multiply(head,transform(0,-.038,.089,0,-.145-.69*lunge+.085*a)));
  for(let i of sides){
   const swing=a*i,knee=max(0,-cos(phase)*i),fold=e.age===undefined?0:min(1,4*e.age);
   function pair(key,x,y,z,yaw,pitch,roll){
    const t=transform(i*x,y,z,i*yaw,pitch,i*roll);
    for(let j=0;j<3;j++)t[j]*=i;
    const model=multiply(m,t);
    Screen.draw(pieces[key],model);
    return model
   }
   const arm=pair('humerus',.443,.267,-.057,-.161,-swing*.34+.58*lunge,.059+.18*knee+.47*lunge-.39*fold);
   Screen.draw(pieces.forearm,multiply(arm,transform(.235,-.406,0,-.317-.43*lunge,.114+.293*knee+.48*lunge+.39*fold,-.176-.172*knee)));
   const leg=pair('haunch',.126,-.335,-.05,.07,.51*swing+.21*knee,-.094+.63*fold);
   Screen.draw(pieces.hock,multiply(leg,transform(.151,-.32,.154,0,-.79*knee-.25*swing-.65*fold)));
   if(e.t)pair('diadem',0,.04,-.07,.12*sin(phase*.6),-.09+.24*lunge,.046*cos(phase*.73)+.18*lunge)
  }
 }
 return {build,beast,suit,get spine(){return spine},get flash(){return flash}}
})();
