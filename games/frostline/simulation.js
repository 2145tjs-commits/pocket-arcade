'use strict';
const guns=[
 {name:'K-24   /   VOLT',cap:32,time:1.35,rate:.092,damage:24,zoom:1.55},
 {name:'P-6   /   ARC',cap:8,time:1.74,rate:.53,damage:94,zoom:2.3}
];
let state='title',player,enemies,bolts,particles,packs,wave,score,elapsed,stageTime,between,queued,spawnClock,combo,chain,hitTime,bonus,bonusTime,notice,noticeTime,shots,hits,kills,shake,damage,hitKill,view,threatDir;
const input={keys:{},fire:false,aim:false,jump:false,stickX:0,stickY:0,swipeX:0,swipeY:0};
const random=(a,b)=>a+Math.random()*(b-a);
function look(dx,dy){
 if(state!=='play')return;
 const s=.00225*settings.sens/100/(1+(guns[player.gun].zoom-1)*player.ads);
 player.yaw+=dx*s;player.pitch=clamp(player.pitch-dy*s,-1.34,1.43);
 input.swipeX=clamp(input.swipeX+dx*.00011,-.026,.026);
 input.swipeY=clamp(input.swipeY+dy*.00011,-.024,.024);
}
function startMission(){
 player={x:0,y:1.65,z:-14.5,vx:0,vz:0,height:0,vy:0,crouch:0,run:0,yaw:0,pitch:.04,health:100,mag:[32,8],gun:0,reload:0,delay:0,switching:0,ads:0,recoil:0,flash:0,bob:0,stride:0,step:0,hurt:0};
 enemies=[];bolts=[];particles=[];packs=[];wave=score=elapsed=between=combo=chain=hitTime=bonusTime=noticeTime=shots=hits=kills=shake=damage=threatDir=0;
 Vault.set(settings.vault);if(settings.vault)Containment.reset();
 beginWave()
}
function beginWave(){
 wave++;stageTime=between=0;
 queued=[
  [0,0,0,0],[0,0,1,0,1,0],[0,1,0,1,0,1,0,1],[1,1,0,1,0,1,1,0,1,1],[2,0,0,1,1,0,1]
 ][wave-1].slice();
 packs=settings.vault?[[-4,-13],[4,1],[0,15],[-3,8],[3,-6]].map(([x,z])=>V(x,0,z)):[[-7,-1],[8,6],[.5,15.6],[-14,-9],[15.7,-6]].map(([x,z])=>V(x,0,z));
 spawnClock=1.45;
 spawn();spawn();if(wave>1)spawn();
 if(state!=='title'||ready&&$('menu').hidden)sound.fx('wave');announce(wave===5?'CARRIER INBOUND':'WAVE  0'+wave,1.55)
}
function announce(str,time){notice=str;noticeTime=time}
function spawn(){
 let t=queued.shift(),p=player,id=enemies.length;
 if(settings.vault)return Containment.spawn(t);
 const first=wave===1&&stageTime<.1;
 let ang=p.yaw+random(-1.35,1.35),x=clamp(p.x+sin(ang)*19,-18,18),z=clamp(p.z+cos(ang)*19,-16,16);
 if(first){x=id===0?0:-5;z=id===0?1:6}
 if(t===2){x=0;z=p.z<0?8:-8}
 if(hypot(x-p.x,z-p.z)<8||enemies.some(e=>hypot(e.x-x,e.z-z)<3.2)){x=p.x>0?random(-14,-2):random(2,14);z=p.z>0?random(-13,-3):random(3,13)}
 let size=[1,1.2,2.15][t],hp=[69,125,1020][t]*[.85,1,1.15][settings.level];
 let y=first&&id===0?2.33:t===2?7:random(3.9,6.1);
 enemies.push({x,y,z,t,size,maxHp:hp,hp,dir:Math.random()<.5?1:-1,seed:random(0,TAU),life:0,wait:random(2.4,4.4)+id*.35,flash:0,roll:0,yaw:Math.PI,tilt:0,first:first&&id===0});
}
// Axis-aligned solid cover is shared by visibility, movement and projectiles.
function obstruction(o,v,limit){
 let near=limit;
 for(const c of colliders){
  const ax=(c.x-c.w-o.x)/(v.x||1e-10),bx=(c.x+c.w-o.x)/(v.x||1e-10),
        az=(c.z-c.l-o.z)/(v.z||1e-10),bz=(c.z+c.l-o.z)/(v.z||1e-10),
        ay=-o.y/(v.y||1e-10),by=(c.h-o.y)/(v.y||1e-10),
        t=max(0,min(ax,bx),min(az,bz),min(ay,by));
  if(t<=min(max(ax,bx),max(az,bz),max(ay,by)))near=min(near,t);
 }
 if(v.y<0)near=min(near,-o.y/v.y);
 return near;
}
function visible(x,y,z){
 const p=player;
 return obstruction(p,V(x-p.x,y-p.y,z-p.z),1)>=.998
}
function switchWeapon(index=1-player.gun){
 if(index===player.gun||player.switching>.2)return;
 player.gun=index;player.reload=0;player.switching=.33;player.ads=0;player.delay=.29;
 sound.fx('click')
}
function recharge(){
 let p=player,g=guns[p.gun];
 if(p.reload>0||p.switching>0||p.mag[p.gun]===g.cap)return;
 p.reload=g.time;sound.fx('reload');
}
function burst(x,y,z,n,power,ice=false){
 for(let i=0;i<n;i++){
  const v=random(.22,1)*power,t=random(.13,.65),a=random(0,TAU);
  particles.push({x,y,z,vx:cos(a)*v,vy:random(-.6,1.1)*v+.8,vz:sin(a)*v,age:t,life:t,ice,smoke:i%6===0,size:random(.015,.047)});
 }
}
function fire(){
 const p=player,g=guns[p.gun];
 if(p.reload>0||p.switching>.02||p.delay>0)return;
 if(!p.mag[p.gun]){recharge();return}
 p.mag[p.gun]--;p.delay=g.rate;shots++;
 let drift=(1-p.ads)*(.001+p.stride*.009+p.recoil*.003);
 let a=p.yaw+random(-drift,drift),b=p.pitch+random(-drift,drift);
 let dir=V(sin(a)*cos(b),sin(b),cos(a)*cos(b));
 if(settings.vault)dir=Containment.shot(p,dir);
 let dist=obstruction(p,dir,56),target=null,weak=false;
 for(let e of enemies){
  if(e.hp<=0)continue;
  const x=e.x-p.x,y=e.y-p.y,z=e.z-p.z,d=x*dir.x+y*dir.y+z*dir.z;
  if(d<=0||d>dist)continue;
  const dy=(y-d*dir.y)/e.size,dx=hypot(x-d*dir.x,z-d*dir.z)/e.size;
  const help=touchMode?.19:0;
  if(dx<1.28+help&&abs(dy)<(settings.vault?(dx<.53?1.09:.66):(dx<.6?.47:.29))+help){
   target=e;dist=d;weak=dx<.27&&abs(dy-.09)<.22;
  }
 }
 let pos=V(p.x+dir.x*dist,p.y+dir.y*dist,p.z+dir.z*dist);
 p.recoil=min(1.3,p.recoil+(p.gun?.98:.55));p.flash=.066;
 shake=max(shake,p.gun?.44:.2);sound.fx('shot',p.gun);
 if(target){
  const e=target;hits++;e.hp-=g.damage*(weak?1.65:1);e.flash=.09;hitTime=.15;hitKill=e.hp<=0;
  burst(pos.x,pos.y,pos.z,9,3);sound.fx('hit');
  if(hitKill){
   if(settings.vault)Containment.drop(e);
   kills++;combo=chain>0?combo+1:1;chain=3.5;
   const pts=[100,200,1200][e.t]+(weak?50:0)+min(5,combo-1)*25;
   score+=pts;bonus='+'+pts+(weak?'   CORE':'')+(combo>1?'   ×'+combo:'');bonusTime=1;
   burst(e.x,e.y,e.z,62,7);sound.fx('boom',clamp((e.x-p.x)/15,-1,1));
   shake=max(shake,.38);
  }
 }else if(dist<56)burst(pos.x,pos.y,pos.z,7,2.8,true);
 if(!p.mag[p.gun])p.delay=max(g.rate,.2)
}
function move(dt){
 const p=player,K=input.keys,held=(code)=>+!!K[code];
 look((held('ArrowRight')-held('ArrowLeft'))*dt*860,(held('ArrowDown')-held('ArrowUp'))*dt*680);
 let x=held('KeyD')-held('KeyA')+input.stickX,z=held('KeyW')-held('KeyS')+input.stickY,l=hypot(x,z);
 let focus=(input.aim||K.KeyE)&&p.reload<=0&&p.switching<=0;
 let run=(K.ShiftLeft||K.ShiftRight||input.stickY>.89)&&z>.1&&!focus&&!input.fire&&!K.KeyF&&!K.KeyC;
 p.crouch=mix(p.crouch,held('KeyC'),min(1,dt*13));p.ads=mix(p.ads,+!!focus,min(1,dt*15));p.run=mix(p.run,+!!run,min(1,dt*9));
 let speed=(run?8.35:focus?2.85:K.KeyC?2.35:5.24)/max(1,l);
 let rate=min(1,dt*15);
 p.vx=mix(p.vx,(cos(p.yaw)*x+sin(p.yaw)*z)*speed,rate);
 p.vz=mix(p.vz,(cos(p.yaw)*z-sin(p.yaw)*x)*speed,rate);
 for(let axis of ['x','z']){
  let old=p[axis];p[axis]+=p['v'+axis]*dt;
  for(let c of colliders)if(abs(p.x-c.x)<c.w+.34&&abs(p.z-c.z)<c.l+.34&&p.height<c.h-.035){p[axis]=old;break}
 }
 p.x=clamp(p.x,-21.38,21.38);p.z=clamp(p.z,-18.85,18.85);
 let ground=0;
 for(let c of colliders)if(abs(p.x-c.x)<c.w+.34&&abs(p.z-c.z)<c.l+.34)ground=max(ground,c.h);
 if(input.jump&&p.height<=ground+.005){p.vy=6.65;sound.fx('step')}
 input.jump=false;p.vy-=17*dt;p.height+=p.vy*dt;
 if(p.height<=ground){if(p.vy<-4){shake=.28;sound.fx('step')}p.height=ground;p.vy=0}
 p.stride=clamp(hypot(p.vx,p.vz)/5.3,0,1.35)*(p.vy===0?1:0);
 p.bob+=dt*p.stride*9;
 p.step+=dt*p.stride;if(p.step>.355){sound.fx('step');p.step=0}
 p.y=p.height+1.65-p.crouch*.62+sin(p.bob*2)*p.stride*.022;
 p.delay=max(0,p.delay-dt);p.switching=max(0,p.switching-dt);p.flash=max(0,p.flash-dt);
 p.recoil*=Math.exp(-dt*14);input.swipeX*=Math.exp(-dt*12);input.swipeY*=Math.exp(-dt*12);
 if(p.reload>0){p.reload=max(0,p.reload-dt);if(!p.reload)p.mag[p.gun]=guns[p.gun].cap}
 else if(!p.mag[p.gun]&&!p.delay)recharge();
 if(input.fire||K.KeyF)fire();
 for(let pack of packs)if(!pack.gone&&p.health<100&&hypot(p.x-pack.x,p.z-pack.z)<1.45){
  pack.gone=true;p.health=min(100,p.health+35);announce('HEALTH RESTORED',1.05);sound.fx('wave')
 }
}
function launchBolt(e,angle){
 const p=player,x=p.x-e.x,y=p.y-e.y-.26,z=p.z-e.z,len=hypot(x,y,z);
 let speed=([9.5,12.5,13][e.t]+wave*.55)*[.8,1,1.2][settings.level];
 let spread=random(-.34,.34)+angle;
 const a=atan2(x,z)+spread/len,b=atan2(y,hypot(x,z))+random(-.15,.15)/len;
 bolts.push({x:e.x,y:e.y,z:e.z,vx:sin(a)*cos(b)*speed,vy:sin(b)*speed,vz:cos(a)*cos(b)*speed,t:e.t,life:4});
}
function updateDrones(dt){
 let p=player;
 for(let e of enemies){
  let dx=p.x-e.x,dz=p.z-e.z,len=max(.01,hypot(dx,dz));
  e.life+=dt;e.wait-=dt;e.flash=max(0,e.flash-dt);
  let a=atan2(dx,dz),orbit=e.dir*(.55+sin(e.life*1.07+e.seed)*.87),target=e.t===2?13:8+sin(e.seed)*2.7;
  if(e.first&&e.life<1.8)orbit=0;
  let speed=(e.t===2?1.8:2.55+wave*.19)*[.8,1,1.18][settings.level],approach=clamp((len-target)*.5,-1,1);
  if(e.wait<.62)speed*=.26;
  e.x=clamp(e.x+(sin(a)*approach+cos(a)*orbit)*speed*dt,-19,19);
  e.z=clamp(e.z+(cos(a)*approach-sin(a)*orbit)*speed*dt,-17,17);
  let altitude=(e.t===2?5:2.58)+.56*sin(e.seed+e.life*1.56)+clamp((len-12)*.13,0,2);
  if(e.first&&e.life<1.8)altitude=2.21;
  for(let c of colliders)if(abs(c.x-e.x)<c.w+1.8&&abs(c.z-e.z)<c.l+1.8)altitude=max(altitude,c.h+e.size*.74);
  if(!visible(e.x,e.y,e.z))altitude=max(altitude,5.7);
  e.y=mix(e.y,altitude,min(1,dt*2.5));
  e.yaw=a;e.roll=-orbit*.14;e.tilt=atan2(p.y-e.y,len)*.55-.05;
  if(e.wait<=0){
   if(visible(e.x,e.y,e.z)){
    launchBolt(e,0);
    if(e.t===2){launchBolt(e,-1.4);launchBolt(e,1.4)}
    sound.fx('zap',sin(a-p.yaw)*-.8);
    e.wait=random(2.15,3.8)*[1.3,1,.85][settings.level]*(e.t===2?.48:e.t===1?.81:1);
   }else e.wait=.82;
  }
 }
}
function tick(dt){
 if(state!=='play')return;
 elapsed+=dt;stageTime+=dt;hitTime-=dt;bonusTime-=dt;noticeTime-=dt;chain-=dt;damage=max(0,damage-dt*1.55);shake*=Math.exp(-dt*8);
 move(dt);let p=player;
 enemies=enemies.filter(e=>e.hp>0);
 if(between>0){
  between-=dt;
  if(between<=0){if(wave===5){finish(true);return}beginWave()}
 }else if(!enemies.length&&!queued.length){
  between=wave===5?1.7:4.25;bolts=[];p.health=min(100,p.health+35);score+=250;
  p.mag=[32,8];p.reload=0;sound.fx('wave');
 }else{
  if(queued.length&&(spawnClock-=dt)<=0&&enemies.length<min(6,3+wave)){
   spawn();spawnClock=random(1.1,2.2)
  }
  if(!settings.vault)updateDrones(dt)
 }
 if(settings.vault)Containment.update(dt);
 for(let b of bolts){
  const step=V(b.vx*dt,b.vy*dt,b.vz*dt);
  if(obstruction(b,step,1)<1){b.life=0;burst(b.x,b.y,b.z,5,2,true);continue}
  b.x+=step.x;b.y+=step.y;b.z+=step.z;b.life-=dt;
  if(hypot(b.x-p.x,b.z-p.z)<.43&&b.y>p.height-.05&&b.y<p.y+.29){
   b.life=0;
   if(p.hurt<=0){
    p.health=max(0,p.health-Math.round([11,16,20][b.t]*[.55,1,1.42][settings.level]));p.hurt=.34;
    threatDir=atan2(-b.vx,-b.vz);shake=.86;damage=.85;sound.fx('hurt');
    if(p.health===0){finish(false);return}
   }
  }
 }
 p.hurt-=dt;
 bolts=bolts.filter(b=>b.life>0);
 for(let t of particles){
  t.x+=t.vx*dt;t.y+=t.vy*dt;t.z+=t.vz*dt;t.vy-=dt*(t.smoke?-3:10);
  if(t.y<.04){t.y=.04;t.vy=abs(t.vy)*.35}
  t.life-=dt;
 }
 particles=particles.filter(t=>t.life>0)
}
