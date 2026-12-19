'use strict';
// Whiteout, F07 recovery suit and hive. The indexed meshes use a common
// packed format with a baked visibility sample at each surface vertex.
const Rigs=(()=>{
 const pieces={},bounds={},meshes={},sides=[-1,1];
 let device,spine,flash,cell,spentCell,cellMatrix=null;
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
  // The tool and shoulder pads use separate local pivot points.
  device=pieces.inductor;
  // The inductor's power cell: it lives inside the receiver and only shows while it's being swapped.
  const cellMesh=glow=>{const c=new Shape('gear');c.bevel(0,0,0,.07,.055,.16,.009,0x9aa6ad,'device');
   c.box(0,.029,.01,.032,.004,.1,glow,'device',1,1,glow!==0x2b3438);c.box(0,0,-.081,.05,.034,.004,glow,'device',1,1,glow!==0x2b3438);
   for(const k of [-1,1])c.box(.036*k,0,0,.004,.04,.13,0x3c4448,'device');return c.finish()};
  cell=cellMesh(0x8cefff);spentCell=cellMesh(0x2b3438);

 }
 function suit(){
  const p=player,b=sin(p.bob)*p.stride,swap=sin(p.switching/.33*Math.PI),breath=sin(elapsed*1.96);
  // Reload: tilt the inductor to the port, pop the spent cell out the back, seat a fresh one, charge, back to ready.
  const R=reloadT(),K=(...k)=>R<0?0:keys(R,k);
  const ry=K([0,0],[.14,.5],[.6,.5],[.74,.2],[1,0]),
   rp=K([0,0],[.14,.22],[.46,.22],[.58,.16],[.61,.29],[.65,.22],[.72,.1],[.76,.14],[1,0]),
   rr=K([0,0],[.14,.4],[.58,.4],[.62,.3],[.66,.36],[.74,.1],[1,0]),
   rz=K([0,0],[.72,0],[.76,-.04],[.82,0]),look=K([0,0],[.14,1],[.68,1],[.85,0]);
  const base=transform(p.x,p.y-.024+.007*breath+.014*b*b,p.z,p.yaw+.231+.052*b-.092*p.ads,-.048-.09*p.run+.023*p.recoil+.009*breath,-.039-b*.05-.027*p.ads);
  const local=(x,y,z,a=0,e=0,r=0,k=1)=>multiply(base,transform(x,y,z,a,e,r,k));
  Screen.layer(4);
  Screen.draw(pieces.torso,base);
  if(pieces.tether)Screen.draw(pieces.tether,local(.004*sin(p.bob),0,-.006,.032*b,.021*breath+.04*p.run,.052*b+.012*sin(elapsed*2.4)));
  Screen.draw(pieces.helmet,local(.005+.028*p.ads,.099-.027*p.ads,.084+.051*p.ads,-.023+input.swipeX*3+.039*sin(elapsed*1.72)+.3*look,p.pitch*.58*(1-.6*look)-.085*p.run+.017*breath-.18*look,b*.031-.058*p.ads+.016*sin(elapsed*1.19)+.06*look));
  const lift=local(0,.005+.02*p.ads,.018+rz,-.169+ry,p.pitch*.74*(1-.5*look)+.079*p.ads+.134-.249*p.run+.082*p.recoil+rp-.51*swap,rr+.056*b);
  Screen.draw(pieces.sleeves,lift);
  const held=multiply(lift,transform(.015+.042*p.ads,.021+.03*p.ads,.005-.089*p.recoil,.012+.025*input.swipeX,.002+.012*breath+player.recoil*.082));
  Screen.draw(device,held);
  if(R<.12)cellMatrix=null;
  if(R>=.12&&R<.23){const y=keys(R,[[.12,-.15],[.2,-.05],[.23,-.02]]);cellMatrix=multiply(held,transform(.29,y,.74,0,.5*(R-.12)/.11,.25*(R-.12)/.11));Screen.draw(spentCell,cellMatrix)}
  else if(R>=.44&&R<.6){Screen.draw(cell,multiply(held,transform(.29+keys(R,[[.44,-.05],[.5,0]]),keys(R,[[.44,.03],[.5,-.03],[.58,-.15]]),.74)))}
  flash=point(held,.29,-.195,1.078);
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
 // Solve two jointed leg segments toward a planted world-space point.
 // The limb mesh axes follow the original knee and claw locations.
 const sub=(a,b)=>a.map((v,j)=>v-b[j]),mul=(a,f)=>a.map(v=>v*f),
  dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
  cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],
  normalize=a=>mul(a,1/max(.000001,hypot(...a)));
 function orient(rest,dir,origin){
  const a=normalize(rest),b=normalize(dir),v=cross(a,b),k=1/max(.0001,1+dot(a,b)),m=[];
  for(const axis of [[1,0,0],[0,1,0],[0,0,1]]){
   const t=cross(v,axis),u=cross(v,t);
   for(let j=0;j<3;j++)m.push(axis[j]+t[j]+u[j]*k)
  }
  return [...m,...origin]
 }
 function planted(e,i,m,target,draw,mirror){
  const t=m.slice();
  for(let j=0;j<3;j++)t[j]*=i;
  const co=point(inverse(t),target.x,mirror?-target.y:target.y,target.z);
  const hip=[.126,-.335,-.05],toe=[co.x/e.size**2,co.y/e.size**2,co.z/e.size**2];
  const upper=[.151,-.32,.154],lower=[.046,-.477,.08],a=hypot(...upper),b=hypot(...lower);
  const d=sub(toe,hip),len=clamp(hypot(...d),.27,a+b-.0004),axis=normalize(d);
  const h=(len*len+a*a-b*b)/(2*len),pole=[.29,0,1];
  const bend=normalize(sub(pole,mul(axis,dot(axis,pole))));
  const k=sub(mul(axis,h),mul(bend,-sqrt(max(0,a*a-h*h))));
  const knee=sub(hip,mul(k,-1));
  draw('haunch',multiply(t,orient(upper,k,hip)));
  draw('hock',multiply(t,orient(lower,sub(toe,knee),knee)))
 }
 function beast(e,mirror=false,depthPass=false,collect=null){
  const d=hypot(e.x-player.x,e.z-player.z)/e.size;
  const far=mirror||depthPass||d>[0,7,11,15,20][settings.quality]*(1+.54*player.ads)||(!Screen.gpu&&d>6);
  const part=key=>pieces[far?key+'_far':key],draw=(key,M)=>collect?collect.push([key,M]):Screen.draw(part(key),M);
  let phase=e.gait??e.seed,a=sin(phase)*(.24+.76*(e.walk??1)),lunge=e.wait<.72?sin(Math.PI*(1-e.wait/.72)):0;
  const flinch=min(1,e.flash*11),breath=sin(3.9*e.life+e.seed);
  if(e.age!==undefined){lunge=0;a=0}
  let m=transform(e.x,e.y+.012*abs(a)-.041*lunge,e.z,e.yaw+.132*a,e.tilt-.174*lunge-.081,e.roll*.65+.058*a+.184*flinch*(e.hitDir??e.dir),e.size);
  if(mirror)m=multiply(Vault.reflection,m);
  const chest=m.slice();
  for(let j=0;j<3;j++){chest[j]*=1+.029*breath+.062*lunge;chest[6+j]*=1+.049*breath}
  draw('thorax',chest);
  const incline=.184*sin(e.seed*3.47)+.087*sin(e.life*1.39+e.seed);
  let head=multiply(m,transform(.037*incline,.287+.042*a,.261+.13*lunge,-.184*a+.064*breath,.068+.072*cos(phase)+.221*lunge+.09*flinch,-.122*a+.113*breath+incline,1.093));
  draw('skull',head);
  draw('jaw',multiply(head,transform(0,-.038,.089,0,-.205-.68*lunge+.155*sin(e.life*4.13+e.seed))));
  for(let i of sides){
   const swing=a*i,knee=max(0,-cos(phase)*i),fold=e.age===undefined?0:min(1,4*e.age);
   function pair(key,x,y,z,yaw,pitch,roll){
    const t=transform(i*x,y,z,i*yaw,pitch,i*roll);
    for(let j=0;j<3;j++)t[j]*=i;
    const model=multiply(m,t);
    draw(key,model);
    return model
   }
   const arm=pair('humerus',.443,.267,-.057,-.096,-swing*.43+.58*lunge,.116+.219*knee+.51*lunge-.39*fold+i*.114*sin(e.seed*3.87+e.life*2.2));
   draw('forearm',multiply(arm,transform(.235,-.406,0,-.227-.43*lunge,.022+.31*knee+.59*lunge+.39*fold,-.074-.191*knee)));
   if(e.feet&&e.age===undefined)planted(e,i,m,e.feet[i>0?1:0],draw,mirror);
   else{
   const leg=pair('haunch',.126,-.335,-.05,.07,.51*swing+.21*knee,-.094+.63*fold);
   draw('hock',multiply(leg,transform(.151,-.32,.154,0,-.79*knee-.25*swing-.65*fold)));
   }
   if(!e.t&&!e.first&&e.seed>1.7)pair('mantle',0,.05,-.12,.13*breath,.12-.19*lunge,.06*sin(phase*.32)+.17*lunge);
   if(e.t)pair('diadem',0,.04,-.07,.12*sin(phase*.6),-.09+.24*lunge,.046*cos(phase*.73)+.18*lunge)
  }
 }
 // every body part as [name, matrix, bounds], posed exactly as it is drawn this frame
 function parts(e){const c=[];beast(e,false,false,c);return c.map(([k,M])=>[k,M,bounds[k],meshes[k]]).filter(q=>q[2])}
 return {build,beast,parts,suit,get spine(){return spine},get flash(){return flash},get cellMatrix(){return cellMatrix},get spentCell(){return spentCell}}
})();
