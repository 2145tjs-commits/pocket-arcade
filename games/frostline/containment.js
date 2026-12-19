'use strict';
const Containment=(()=>{
 let camera,arm=1,firstPerson=false;
 const fallen=[];
 function spawn(t){
  const id=enemies.length,p=player,initial=wave===1&&stageTime<.1;
  const size=[1,1.17,1.95][t],hp=[69,125,1020][t]*[.85,1,1.15][settings.level];
  let x,z;
  if(initial){x=id===0?p.x+6.73*Math.tan(p.yaw)+.128:2.56;z=id===0?p.z+6.73:14.6}
  else{
   for(let i=0;i<48;i++){
    x=random(-4.55,4.55);z=(p.z<0?1:-1)*random(6,15.5);
    if(i<9){x=clamp(p.x+sin(p.yaw)*13+random(-4,4),-4.45,4.45);z=clamp(p.z+cos(p.yaw)*random(11,17),-15.7,15.7)}
    if(hypot(x-p.x,z-p.z)<8||colliders.some(c=>abs(x-c.x)<c.w+1.19&&abs(z-c.z)<c.l+1.19)||enemies.some(e=>hypot(x-e.x,z-e.z)<2.1))continue;
    break
   }
   if(t===2){x=0;z=p.z<0?9:-9}
  }
  enemies.push({x,z,y:1.1*size,t,size,hp,maxHp:hp,dir:Math.random()<.5?1:-1,seed:random(0,TAU),life:0,wait:random(2.7,4.2)+id*.4,flash:0,roll:0,yaw:atan2(p.x-x,p.z-z),tilt:0,first:initial&&id===0})
 }
 // Feet stay fixed in world space during stance. Advance the walk cycle with
 // distance traveled, and place each swinging claw ahead of the moving hips.
 function stride(e,dx,dz,height,dt){
  const travel=hypot(dx,dz)/e.size;
  e.walk=mix(e.walk??0,min(1,travel/(dt*1.36)),min(1,dt*11));
  e.gait=(e.gait??e.seed)+travel*TAU/1.05;
  const ca=cos(e.yaw),sa=sin(e.yaw),speed=hypot(dx,dz)||.001;
  const ground=height+.01*e.size;
  if(!e.feet)e.feet=[-1,1].map(i=>({x:e.x+i*.318*e.size*ca,y:ground,z:e.z-i*.318*e.size*sa}));
  for(let j=0;j<2;j++){
   const foot=e.feet[j],i=j?1:-1,cycle=(e.gait/TAU+j*.5)%1;
   const x=e.x+i*.318*e.size*ca,z=e.z-i*.318*e.size*sa;
   const moving=cycle<.48&&travel>0;
   if((moving||hypot(foot.x-x,foot.z-z)>.372*e.size)&&!foot.step){
    foot.step={x:foot.x,y:foot.y,z:foot.z,u:0};
   }
   if(foot.step){
    const a=foot.step;
    a.u=min(1,a.u+max(travel/.495,dt*2.75));
    const k=a.u*a.u*(3-2*a.u),lead=.216*e.size*e.walk/speed;
    foot.x=mix(a.x,x+lead*dx,k);foot.z=mix(a.z,z+lead*dz,k);
    foot.y=mix(a.y,ground,k)+sin(Math.PI*a.u)*.151*e.size;
    if(a.u>=1){
     foot.step=null;
     const r=hypot(x-player.x,z-player.z);
     if(r<10.8&&e.walk>.4){
      sound.fx('claw',sin(atan2(x-player.x,z-player.z)-player.yaw)*.92,(visible(x,.22,z)?1:.28)/(1+.064*r*r));
      if(ground<.08)footprint(foot.x,foot.z)
     }
    }
   }else foot.y=mix(foot.y,ground,min(1,dt*16));
  }
 }
 function update(dt){
  shellPhysics(dt);
  const p=player;
  for(let e of enemies){
   e.life+=dt;e.wait-=dt;e.flash=max(0,e.flash-dt);
   const dx=p.x-e.x,dz=p.z-e.z,dist=hypot(dx,dz),clear=visible(e.x,e.y,e.z);
   let a=atan2(dx,dz),speed=(1.55+.18*wave)*[.81,1,1.16][settings.level]*(e.wait<.59?.16:1);
   let orbit=e.dir*(.47+sin(e.life*1.7+e.seed)*.57),move=clamp((dist-3.28*e.size)*.68,-1,1);
   if(e.first&&e.life<2){orbit=0;speed*=.61}
   if(!clear){orbit=0;move=1}
   for(let other of enemies)if(other!==e&&hypot(e.x-other.x,e.z-other.z)<1.54*e.size){
    orbit+=.62*Math.sign((e.x-other.x)*cos(a)-(e.z-other.z)*sin(a))
   }
   const ox=e.x,oz=e.z;
   e.x=clamp(e.x+(sin(a)*move+cos(a)*orbit)*speed*dt,-5.15,5.15);
   e.z=clamp(e.z+(cos(a)*move-sin(a)*orbit)*speed*dt,-16.7,16.7);
   // Scramble up service cases to avoid pinning a creature behind cover.
   let height=0;
   for(let c of colliders)if(c.h<4&&abs(c.x-e.x)<c.w+.38&&abs(c.z-e.z)<c.l+.38)height=max(height,c.h);
   e.yaw=a;
   stride(e,e.x-ox,e.z-oz,height,dt);
   e.y=mix(e.y,height+e.size*(1.095-.032*cos(2*e.gait)*e.walk+.009*sin(e.life*4.2)),min(1,dt*14));
   e.roll=sin(e.gait)*.058;e.tilt=.03*sin(e.life*3.4)+e.flash*1.62;
   if(e.wait<=0){
    if(clear){
     launchBolt(e,0);if(e.t===2){launchBolt(e,-1.4);launchBolt(e,1.4)}
     sound.fx('hiss',sin(a-p.yaw)*-.8);
     e.wait=random(2.15,3.8)*[1.3,1,.85][settings.level]*(e.t===2?.48:e.t===1?.81:1)
    }else e.wait=.5
   }
  }
  for(let e of fallen){
   e.age+=dt;let progress=min(1,e.age*2.7);
   e.roll=e.dir*progress*1.48;e.y=mix(e.start,.32*e.size,progress)-max(0,e.age-4)*.87;
   e.tilt=-progress*.37;e.wait=2
  }
  while(fallen.length&&(fallen[0].age>4.4||fallen.length>3))fallen.shift()
 }
 function drop(e){fallen.push({...e,start:e.y,age:0})}
 const shells=[];
 function eject(){
  const M=Rigs.cellMatrix;if(!M)return;const p=player,c=cos(p.yaw),s=sin(p.yaw);
  shells.push({x:M[9],y:M[10],z:M[11],vx:-M[0]*1.7-s*.4+p.vx*.6,vy:1.4,vz:-M[2]*1.7-c*.4+p.vz*.6,a:p.yaw,e:0,r:0,wa:random(-5,5),we:random(-11,11),wr:random(-7,7),age:0});
  if(shells.length>6)shells.shift()
 }
 function shellPhysics(dt){
  for(const q of shells){
   q.age+=dt;if(q.y<=.026&&abs(q.vy)<.3){q.vx*=Math.exp(-dt*7);q.vz*=Math.exp(-dt*7);q.wa*=Math.exp(-dt*6);q.e=mix(q.e,0,min(1,dt*9));q.r=mix(q.r,Math.round(q.r/Math.PI*2)*Math.PI/2,min(1,dt*9));q.we=q.wr=0}
   else q.vy-=9.8*dt;
   q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;q.a+=q.wa*dt;q.e+=q.we*dt;q.r+=q.wr*dt;
   if(abs(q.x)>5.3){q.x=Math.sign(q.x)*5.3;q.vx*=-.4}
   if(q.y<.026){q.y=.026;if(q.vy<-.6){q.vy*=-.34;q.vx*=.6;q.vz*=.6;q.wa*=.5;q.we*=.5;q.wr*=.5;sound.fx('clink',0,min(1,-q.vy))}else q.vy=0}
  }
  while(shells.length&&shells[0].age>9)shells.shift()
 }
 function reset(){camera=null;arm=1;fallen.length=0;shells.length=0;player.x=.54;player.z=1.31;player.yaw=-.16;player.pitch=-.081}
 function eye(){
  const p=player;
  let j=settings.shake?shake:0;
  F=max(H*1.079,W*.571)*mix(1,p.gun?1.54:1.36,p.ads)*(1-.056*p.run);
  const aspect=clamp(W/H,.5,1.78),side=mix(clamp(.475*aspect,.623,.825),clamp(.25*aspect+.347,.697,.809),p.ads);
  const offset=point(transform(0,0,0,p.yaw,p.pitch),side,.094-.093*p.ads,-2.52+1.06*p.ads);
  const target=clamp(obstruction(p,offset,1.1)-.1,0,1);
  arm=min(target,arm+.074);
  // Camera setting: third person (the suit, pulling in close when cornered) or first person.
  firstPerson=settings.view?true:arm<.54||abs(p.pitch)>1.01;
  if(firstPerson&&!settings.view)arm=abs(p.pitch)>1.01?1:arm;
  const k=firstPerson?0:arm;
  const x=p.x+k*offset.x,y=p.y+k*offset.y,z=p.z+k*offset.z;
  const dest=point(transform(p.x,p.y,p.z,p.yaw,p.pitch),0,0,9.15);
  const yaw=atan2(dest.x-x,dest.z-z),pitch=atan2(dest.y-y,hypot(dest.x-x,dest.z-z));
  camera=transform(x,y,z,yaw,pitch,0);
  view=inverse(transform(x,y,z,yaw+(state==="title"?-.263:0)+j*random(-.004,.004),pitch+p.recoil*.012+j*random(-.006,.006),j*random(-.015,.015)))
 }
 // Pick on the camera axis, then check the path from the player to the
 // impact point. Peering around a corner never permits shooting through it.
 function shot(p,dir){
  if(!camera||firstPerson)return dir;
  let origin=point(camera,0,0,0),axis=point(camera,0,0,1);
  axis=V(axis.x-origin.x,axis.y-origin.y,axis.z-origin.z);
  let len=obstruction(origin,axis,46);
  for(let e of enemies){
   const a=point(inverse(camera),e.x,e.y,e.z);
   if(a.z>0&&a.z<len&&abs(a.x)<e.size*1.3&&abs(a.y)<e.size*1.47)len=a.z
  }
  let pt=point(camera,0,0,len),d=hypot(pt.x-p.x,pt.y-p.y,pt.z-p.z)||1;
  return V((pt.x-p.x)/d+dir.x-sin(p.yaw)*cos(p.pitch),(pt.y-p.y)/d+dir.y-sin(p.pitch),(pt.z-p.z)/d+dir.z-cos(p.yaw)*cos(p.pitch))
 }
 function render(){
  const p=player;eye();
  rect(sky,'#0a1013',0,0,W,H);Screen.begin(view,F*RH/H);
  if(Screen.gpu&&ArcQuality.shadows){
   Screen.layer(6);Vault.room();
   for(const e of enemies)Rigs.beast(e,false,true);
   Screen.layer(0)
  }
  // A depth-only pass on opaque architecture avoids shading hidden pipes
  // and layers of steel wall behind the visible service panels.
  if(Screen.gpu&&settings.quality>=2){Screen.layer(7);Vault.room();Screen.layer(0)}
  Vault.room();
  if(ArcQuality.reflections){
   Screen.layer(2);Vault.room(Vault.reflection);
   if(Screen.gpu&&settings.quality>1)for(let e of [...enemies,...fallen]){
    const a=point(view,e.x,-e.y,e.z);
    if(a.z>0&&abs(a.x)<a.z*W/(2*F)+2.34*e.size&&a.y>-a.z*H/(2*F)-1.48*e.size)Rigs.beast(e,true)
   }
  }
  Vault.floor();
  for(let e of [...enemies,...fallen]){
   let a=point(view,e.x,e.y,e.z);if(a.z<-2.7||abs(a.x)>a.z*W/(2*F)+3.5)continue;
   Rigs.beast(e)
  }
  for(const q of shells)Screen.draw(Rigs.spentCell,transform(q.x,q.y,q.z,q.a,q.e,q.r));
  if(!firstPerson)Rigs.suit(camera);
  else{
   Screen.hands(.91*RH);handTransform=transform(.156*(1-p.ads),-.109*(1-p.ads),.49-.08*p.ads,-.18*(1-p.ads),.04*(1-p.ads)+p.recoil*.07);
   drawGear(handTransform)
  }
  Screen.finish();overlay();ambience();
  if(state==='title')hud.clearRect(0,0,W,H);else instruments()
 }
 // Block light sprites with the depth buffer on software, and with the
 // camera-to-actor and scenery bounds on GPU without synchronous readback.
 function clearGlow(p,u){
  if(!Screen.gpu)return Screen.open(u.x/W,u.y/H,u.z);
  const v=point(camera,0,0,0),d=V(p.x-v.x,p.y-v.y,p.z-v.z);
  const len=hypot(d.x,d.y,d.z);
  for(let c of colliders){
   if(c.h>4)continue;
   const x=(c.x-v.x)/(d.x||1e-10),z=(c.z-v.z)/(d.z||1e-10),w=abs(c.w/(d.x||1e-10)),l=abs(c.l/(d.z||1e-10));
   const o=max(0,x-w,z-l);
   if(o<min(.98,x+w,z+l)&&v.y+d.y*o<c.h)return false
  }
  for(const e of enemies){
   const t=clamp(((e.x-v.x)*d.x+(e.z-v.z)*d.z)/(d.z*d.z+d.x*d.x+.0001),0,1);
   if(t<.992&&abs(v.y+d.y*t-e.y)<e.size*.84&&hypot(v.x+d.x*t-e.x,v.z+d.z*t-e.z)<.65*e.size)return false
  }
  if(!firstPerson&&len>1.7){
   const a=project(player.x,player.y+.1,player.z),b=project(player.x,player.y-.39,player.z);
   if(a&&hypot(u.x-a.x,u.y-a.y)<a.r*.259)return false;
   if(b&&abs(u.x-b.x)<b.r*.51&&u.y>b.y-b.r*.324)return false
  }
  return true
 }
 function ambience(){
  const g=fx,p=player;
  g.save();
  if(ArcQuality.shadows&&!Screen.gpu){
   for(let e of [...enemies,...fallen,...Vault.props]){
    const a=project(e.x,.025,e.z);
    if(!a||a.z<1||!visible(e.x,e.w?1.6:.15,e.z))continue;
    g.save();g.translate(a.x,a.y);g.scale(1,clamp(2/a.z,.06,.6));glow(g,0,0,a.r*(e.w||e.size*1.68),'0,3,6',.87);g.restore()
   }
  }
  g.globalCompositeOperation='lighter';
  if(ArcQuality.lighting)for(let b of Vault.lights){
   let u=project(b.x,b.y,b.z);if(!u||u.z<.36||u.x<-220||u.x>W+220||u.y<-290||u.y>H+100||!clearGlow(b,u))continue;
   if(wave<4&&b.c===0x9ffaff&&b.y>1)continue;
   const hot=b.c===0xff6639||b.c===0xffb06a||b.c===0xffbf75;
   let col=hot?'255,56,20':b.c===0xefffff?'192,216,226':'78,209,236';
   let r=min(H*.34,b.r*u.r*.9);
   glow(g,u.x,u.y,r,col,(hot?.233:.089)*(.91+.09*sin(elapsed*6+b.z)));
   if(b.y<1.6&&b.y>.2&&abs(b.x)>5.6){
    let a=project(b.x*.91,.05,b.z);
    if(a&&a.z>1&&clearGlow({x:b.x*.91,y:.05,z:b.z},a))glow(g,a.x,a.y,min(a.r*1.6,166),col,.17)
   }
  }
  if(ArcQuality.volumetrics){
   if(!mistMap)mistMap=atmosphereMap();
   for(let j=0;j<19;j++){
    const x=4.3*sin(j*14+elapsed*.23),z=16*cos(j*31),a=project(x,.3+.25*sin(j+elapsed),z);
    if(!a||a.z<2.6||!visible(x,.6,z)||!clearGlow({x,y:.3,z},a))continue;
    g.globalAlpha=.073+.027*sin(j+elapsed*.61);g.drawImage(mistMap,a.x-4*a.r,a.y-a.r,8*a.r,2*a.r)
   }
   g.globalAlpha=1;
   // Steam is attenuated along the view ray by the vault shader.
   // The software path uses broad, feathered light pools.
   if(!Screen.gpu)for(let z of [-15,-9,-3,3,9,15])for(let x of [-2.95,2.95]){
    const b=project(x,0,z);
    if(!b||b.z<3.2||!clearGlow({x,y:0,z},b))continue;
    g.save();g.translate(b.x,b.y);g.scale(1,.29);glow(g,0,0,b.r*1.95,'163,226,237',.23);g.restore()
   }
  }
  if(ArcQuality.particles)for(let i=0;i<[24,80,170,260,420][settings.quality];i++){
   const [x,y,z,n]=flakes[i],a=project(x*11-5.5+.29*sin(elapsed+i),((y+elapsed*.027)%1)*7,z*34-17);
   if(a&&a.z>1.2&&a.x>0&&a.x<W&&visible(x*11-5.5,y*7,z*34-17)){
    g.fillStyle=n>.92?'#ffc588a4':'#e7f8ff66';g.fillRect(a.x,a.y,clamp(a.r*.01,.7,2),1.23)
   }
  }
  if(!firstPerson)for(let b of Rigs.spine){
   const u=project(b.x,b.y,b.z);if(u)glow(g,u.x,u.y,u.r*.123,'22,224,241',.19)
  }
  g.restore()
 }
 function instruments(){
  const g=hud,p=player,cx=W/2,cy=H/2,k=clamp(min(W/1100,H/740),.77,1.47),pad=30*k;
  const write=(str,x,y,sz,color='#f1f6f4',right='left',mono=true)=>{
   g.font=(mono?'500 ':'600 ')+sz*k+'px '+(mono?'monospace':'Arial,sans-serif');g.fillStyle=color;g.textAlign=right;g.fillText(str,x,y)
  };
  g.clearRect(0,0,W,H);g.save();g.shadowColor='#03090a';g.shadowBlur=5;
  const hp=p.health<30?'#ff9073':'#9ef7f3';
  write('F07   /   COOLANT VAULT',pad,pad+5*k,12,'#e2d7c6');
  write(wave===5?(enemies.some(e=>e.t===2)?'Silence the Matriarch':'Clear the vault'):'Survive the purge',pad,pad+32*k,18,'#eef8f9','left',false);
  write('0'+wave+' / 05    '+(enemies.length+queued.length)+' LEFT',pad,pad+58*k,14,'#ffc397');
  if(firstPerson||touchMode||p.health<31)write(p.health+' HP',pad,pad+82*k,15,hp);
  let y=H-27*k;
  write(String(p.mag[p.gun]).padStart(2,'0'),W-pad-61*k,y,36,'#ffffff','right',false);
  write('/ '+guns[p.gun].cap,W-pad,y,16,'#c8d5d6','right');
  if(!touchMode)write(p.gun?'P-6   ARC':'K-24   VOLT',W-pad-125*k,y,13,'#aac3c8','right');
  const boss=enemies.find(e=>e.t===2);
  if(boss){
   let w=min(297*k,W*.44),top=W<800?111*k:pad;
   write('M A T R I A R C H',cx,top,13,'#fff','center');rect(g,'#080e11',cx-w/2,top+9,w,4);rect(g,'#fa8261',cx-w/2,top+9,w*boss.hp/boss.maxHp,4)
  }
  for(let e of enemies){
   let u=project(e.x,e.y,e.z);
   if(u&&u.x>0&&u.x<W&&u.y>0&&u.y<H)continue;
   g.save();g.translate(cx,cy);g.rotate(atan2(e.x-p.x,e.z-p.z)-p.yaw);path(g,'#ff916fd4',2,-5,-103,0,-110,5,-103);g.restore()
  }
  const a=7*k+p.recoil*6;
  path(g,hitTime>0?'#ff623b':'#fff8e8ab',1.2,cx,cy-a,cx+a,cy,cx,cy+a,cx-a,cy,cx,cy-a);rect(g,'#fff',cx-1,cy-1,2,2);
  if(damage>.12){g.save();g.translate(cx,cy);g.rotate(threatDir-p.yaw);g.lineWidth=4;g.strokeStyle='#ff6139';g.beginPath();g.arc(0,0,84,-1.97,-1.17);g.stroke();g.restore()}
  if(bonusTime>0)write(bonus,cx+30,cy-15,15,'#ffdaaf');
  if(p.reload>0){rect(g,'#152529',cx-46,cy+45,92,3);rect(g,hp,cx-46,cy+45,92*(1-p.reload/guns[p.gun].time),3)}
  if(between>0||noticeTime>0&&notice.includes('HEALTH'))write(between?(wave===5?'VAULT SECURED':'NEXT WAVE IN  '+Math.ceil(between)):notice,cx,cy+85,17,'#fff','center');
  if(!touchMode&&W>720&&elapsed<7)write('E   AIM      F   FIRE      Q   SWITCH',cx,y,11,'#d4e1e2','center');
  g.restore()
 }
 return {spawn,update,reset,drop,shot,render,eject,get fps(){return firstPerson}}
})();
