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
 player={traces:[],stains:[],x:0,y:1.65,z:-14.5,vx:0,vz:0,height:0,vy:0,crouch:0,run:0,yaw:0,pitch:.04,health:100,mag:[32,8],gun:0,reload:0,delay:0,switching:0,ads:0,recoil:0,flash:0,bob:0,stride:0,step:0,hurt:0};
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
// ---------- the reload, start to finish ----------
// t runs 0..1 over the reload: tilt the weapon, pull the spent cell, fetch a fresh one, seat it with a slap,
// charge it, back to ready. Both cameras and the sounds read this one timeline, so they always line up.
function keys(t,k){ // smooth keyframes [[t,v],...]
 if(t<=k[0][0])return k[0][1];
 for(let i=1;i<k.length;i++)if(t<=k[i][0]){const [a,u]=k[i-1],[b,v]=k[i],q=(t-a)/(b-a||1);return u+(v-u)*q*q*(3-2*q)}
 return k[k.length-1][1]
}
function reloadT(){const p=player;return p&&p.reload>0?clamp(1-p.reload/guns[p.gun].time,0,1):-1}
const RELOAD_EVENTS=[[.17,'cellOut'],[.22,'drop'],[.5,'cellIn'],[.6,'seat'],[.7,'charge'],[.76,'spark']];
function reloadEvent(id){
 if(id==='drop'){if(settings.vault&&!Containment.fps)Containment.eject();return}
 if(id==='spark'){if(settings.vault&&!Containment.fps){const f=Rigs.flash;if(f)burst(f.x,f.y,f.z,6,.32,true)}return}
 sound.fx(id)
}
// First-person pose: gun offsets [x,y,z,yaw,pitch,roll], support-hand offsets and where the cell is.
const PALM=[-.06,-.17,.3],GRIP=[.06,-.13,-.14];
function fpReload(){
 const t=reloadT();if(t<0)return null;
 const K=(...k)=>keys(t,k);
 const gun=[K([0,0],[.12,-.075],[.58,-.075],[.62,-.065],[.72,-.02],[1,0]),
  K([0,0],[.12,.07],[.56,.065],[.6,.085],[.64,.07],[.72,.02],[.78,.01],[1,0]),
  K([0,0],[.12,-.04],[.6,-.04],[.7,0],[.74,-.045],[.8,-.01],[1,0]),
  K([0,0],[.12,-.2],[.6,-.2],[.74,-.08],[1,0]),
  K([0,0],[.12,.42],[.58,.44],[.61,.36],[.64,.41],[.72,.12],[.76,.16],[1,0]),
  K([0,0],[.12,-.5],[.58,-.5],[.61,-.4],[.66,-.46],[.74,-.14],[1,0])];
 const hand=[K([0,0],[.06,0],[.2,.06],[.26,.06],[.36,-.12],[.44,-.06],[.54,.06],[.6,.06],[.66,.06],[.7,-.03],[.8,-.03],[.92,0]),
  K([0,0],[.06,.01],[.2,-.13],[.26,-.23],[.36,-.68],[.44,-.52],[.54,-.24],[.6,-.13],[.62,-.118],[.66,-.12],[.7,.04],[.8,.04],[.92,0]),
  K([0,0],[.2,-.14],[.36,-.19],[.44,-.14],[.66,-.14],[.7,-.28],[.76,-.35],[.8,-.35],[.92,0]),
  0,
  K([0,0],[.2,-.35],[.36,-.5],[.54,-.35],[.62,-.38],[.7,-.1],[.92,0]),
  K([0,0],[.2,.25],[.36,.6],[.54,.25],[.66,.2],[.7,.5],[.8,.5],[.92,0])];
 // cell: seated, springing out, in the hand (spent then fresh), seated again
 let cell=null,spent=false;
 if(t>=.17&&t<.2){cell=[0,-.03*(t-.17)/.03,0];spent=true}
 else if(t>=.2&&t<.6){cell=[hand[0]-GRIP[0],hand[1]-GRIP[1]-.03,hand[2]-GRIP[2]];spent=t<.4}
 return {gun,hand,cell,spent}
}
// Draw the first-person weapon, support hand and cell at the hand transform, posed for the reload.
function drawGear(M){
 const G=gear[player.gun],R=fpReload();
 if(!R){Screen.draw(G,M);Screen.draw(G.hand,M);Screen.draw(G.cell,M);return}
 const [x,y,z,a,e,r]=R.gun,g=multiply(M,transform(x,y,z,a,e,r));
 Screen.draw(G,g);
 const [hx,hy,hz,ha,he,hr]=R.hand,about=(P,o,yaw,pitch,roll)=>multiply(transform(P[0]+o[0],P[1]+o[1],P[2]+o[2],yaw,pitch,roll),transform(-P[0],-P[1],-P[2]));
 Screen.draw(G.hand,multiply(g,about(PALM,[hx,hy,hz],ha,he,hr)));
 if(!R.cell)Screen.draw(G.cell,g);
 else Screen.draw(R.spent?G.spent:G.cell,multiply(g,about([0,-.236,.16],R.cell,ha*.5,he*.5,hr*.5)))
}
function burst(x,y,z,n,power,ice=false){
 for(let i=0;i<n;i++){
  const v=random(.22,1)*power,t=random(.13,.65),a=random(0,TAU);
  particles.push({x,y,z,vx:cos(a)*v,vy:random(-.6,1.1)*v+.8,vz:sin(a)*v,age:t,life:t,ice,smoke:i%6===0,size:random(.015,.047)});
 }
}
// ---------- hitboxes that match the models ----------
// A shot is carried into each model's own space with the same matrix the model is drawn with, then tested
// against the model's real parts, so it hits exactly what you see (and nothing in the empty space around it).
function localRay(m,o,d){
 const ox=o.x-m[9],oy=o.y-m[10],oz=o.z-m[11],r=[0,0,0,0,0,0];
 for(let i=0;i<3;i++){const cx=m[i*3],cy=m[i*3+1],cz=m[i*3+2],l=cx*cx+cy*cy+cz*cz||1;r[i]=(cx*ox+cy*oy+cz*oz)/l;r[3+i]=(cx*d.x+cy*d.y+cz*d.z)/l}
 return r
}
function slab(r,x0,y0,z0,x1,y1,z1,tmax){ // ray (in model space) against a box; the distance stays in world units
 let lo=0,hi=tmax;const mn=[x0,y0,z0],mx=[x1,y1,z1];
 for(let i=0;i<3;i++){
  const o=r[i],d=r[3+i];
  if(abs(d)<1e-9){if(o<mn[i]||o>mx[i])return -1;continue}
  let a=(mn[i]-o)/d,b=(mx[i]-o)/d;if(a>b){const t=a;a=b;b=t}
  if(a>lo)lo=a;if(b<hi)hi=b;if(lo>hi)return -1
 }
 return lo
}
function rayMesh(r,m,tmax){ // exact: the ray against every triangle of a part (Moller-Trumbore), in the part's own space
 const P=m.pos,I=m.ids,ox=r[0],oy=r[1],oz=r[2],dx=r[3],dy=r[4],dz=r[5];let best=-1,lim=tmax;
 for(let k=0;k<I.length;k+=3){
  const a=I[k]*3,b=I[k+1]*3,c=I[k+2]*3;
  const e1x=P[b]-P[a],e1y=P[b+1]-P[a+1],e1z=P[b+2]-P[a+2],e2x=P[c]-P[a],e2y=P[c+1]-P[a+1],e2z=P[c+2]-P[a+2];
  const px=dy*e2z-dz*e2y,py=dz*e2x-dx*e2z,pz=dx*e2y-dy*e2x,det=e1x*px+e1y*py+e1z*pz;
  if(abs(det)<1e-12)continue;const inv=1/det,tx=ox-P[a],ty=oy-P[a+1],tz=oz-P[a+2];
  const u=(tx*px+ty*py+tz*pz)*inv;if(u<0||u>1)continue;
  const qx=ty*e1z-tz*e1y,qy=tz*e1x-tx*e1z,qz=tx*e1y-ty*e1x,v=(dx*qx+dy*qy+dz*qz)*inv;if(v<0||u+v>1)continue;
  const t=(e2x*qx+e2y*qy+e2z*qz)*inv;if(t>0&&t<lim){lim=t;best=t}
 }
 return best
}
function rayDisc(r,q,tmax){ // a rotor guard: a flat round disc, radius q[3], thickness 2*q[4]
 const ox=r[0]-q[0],oz=r[2]-q[2],dx=r[3],dz=r[5],R=q[3];let best=-1;
 const a=dx*dx+dz*dz,b=ox*dx+oz*dz,c=ox*ox+oz*oz-R*R;
 const check=t=>{if(t<0||t>=tmax||(best>=0&&t>=best))return;const y=r[1]+r[4]*t;if(y<q[1]-q[4]||y>q[1]+q[4])return;const hx=ox+dx*t,hz=oz+dz*t;if(hx*hx+hz*hz>R*R*1.0001)return;best=t};
 if(a>1e-12){const h=b*b-a*c;if(h>=0){check((-b-Math.sqrt(h))/a);check((-b+Math.sqrt(h))/a)}}
 if(abs(r[4])>1e-12){check((q[1]-q[4]-r[1])/r[4]);check((q[1]+q[4]-r[1])/r[4])}
 return best
}
// drone parts in model units: [centre x,y,z, half sizes x,y,z, kind]  kind 0 = body, 1 = the red lens (weak spot), 2 = rotor guard (round)
const DRONE_PARTS=[
 [0,0,0,.47,.245,.41,0],[0,.155,.01,.52,.16,.355,0],[0,.286,0,.29,.075,.235,0],[0,.158,.374,.287,.14,.02,0],[0,-.349,.17,.18,.043,.195,0],[0,-.118,.346,.295,.225,.185,0],
 [0,-.104,.575,.215,.215,.045,1],
 [-.51,.05,.02,.05,.087,.2,0],[.51,.05,.02,.05,.087,.2,0],
 [-.575,.055,-.36,.34,.09,.16,0],[.575,.055,-.36,.34,.09,.16,0],[-.575,.055,.36,.34,.09,.16,0],[.575,.055,.36,.34,.09,.16,0],
 [-.91,.15,-.52,.46,.08,.46,2],[.91,.15,-.52,.46,.08,.46,2],[-.91,.15,.52,.46,.08,.46,2],[.91,.15,.52,.46,.08,.46,2],
];
const DRONE_EXTRA=[[],[[-.59,-.172,.01,.118,.123,.36,0],[.59,-.172,.01,.118,.123,.36,0]],[[-.59,-.172,.01,.118,.123,.36,0],[.59,-.172,.01,.118,.123,.36,0],[0,.36,0,.42,.085,.255,0]]];
function hitEnemy(e,o,d,tmax){ // -> {t, weak} or null
 let best=tmax,weak=false,hit=false;
 if(settings.vault){
  for(const [key,M,b,mesh] of Rigs.parts(e)){
   const r=localRay(M,o,d);if(slab(r,b[0],b[1],b[2],b[3],b[4],b[5],best)<0)continue; // cheap box first
   const t=mesh?rayMesh(r,mesh,best):slab(r,b[0],b[1],b[2],b[3],b[4],b[5],best);
   if(t>=0&&t<best){best=t;hit=true;weak=key==='skull'||key==='jaw'}
  }
 }else{
  const r=localRay(transform(e.x,e.y,e.z,e.yaw,e.tilt,e.roll,e.size),o,d);
  for(const q of DRONE_PARTS.concat(DRONE_EXTRA[e.t]||[])){
   const t=q[6]===2?rayDisc(r,q,best):slab(r,q[0]-q[3],q[1]-q[4],q[2]-q[5],q[0]+q[3],q[1]+q[4],q[2]+q[5],best);
   if(t<0||t>=best)continue;
   best=t;hit=true;weak=q[6]===1
  }
 }
 return hit?{t:best,weak}:null
}
function footprint(x,z,stain=false){
 const a=stain?player.stains:player.traces;
 a.push({x,z,t:elapsed});
 if(a.length>6)a.shift()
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
  if(d<=0||d>dist+3*e.size||hypot(x-d*dir.x,y-d*dir.y,z-d*dir.z)>2.4*e.size)continue; // nowhere near this one
  let h=hitEnemy(e,p,dir,dist);
  if(!h&&touchMode){ // on touch screens, a near miss still counts (small screens, thumbs)
   const dy=(y-d*dir.y)/e.size,dx=hypot(x-d*dir.x,z-d*dir.z)/e.size;
   if(dx<.75&&abs(dy)<.6)h={t:d,weak:false}
  }
  if(h&&h.t<dist){target=e;dist=h.t;weak=h.weak}
 }
 let pos=V(p.x+dir.x*dist,p.y+dir.y*dist,p.z+dir.z*dist);
 if(settings.vault)p.discharge={...pos,t:elapsed};
 p.recoil=min(1.3,p.recoil+(p.gun?.98:.55));p.flash=.066;
 shake=max(shake,p.gun?.44:.2);sound.fx('shot',p.gun);
 if(target){
  const e=target;hits++;
  if(settings.vault){
   e.hitDir=(pos.x-e.x)*cos(e.yaw)-(pos.z-e.z)*sin(e.yaw)>=0?1:-1;
   footprint(pos.x,pos.z,true);
  }
  e.hp-=g.damage*(weak?1.65:1);e.flash=.09;hitTime=.15;hitKill=e.hp<=0;
  burst(pos.x,pos.y,pos.z,9,3);sound.fx('hit');
  if(hitKill){
   if(settings.vault)Containment.drop(e);
   kills++;combo=chain>0?combo+1:1;chain=3.5;
   const pts=[100,200,1200][e.t]+(weak?50:0)+min(5,combo-1)*25;
   score+=pts;bonus='+'+pts+(weak?(settings.vault?'   HEAD':'   CORE'):'')+(combo>1?'   ×'+combo:'');bonusTime=1;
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
 p.step+=dt*p.stride;if(p.step>.355){sound.fx('step');if(p.height<.04)footprint(p.x,p.z);p.step=0}
 p.y=p.height+1.65-p.crouch*.62+sin(p.bob*2)*p.stride*.022;
 p.delay=max(0,p.delay-dt);p.switching=max(0,p.switching-dt);p.flash=max(0,p.flash-dt);
 p.recoil*=Math.exp(-dt*14);input.swipeX*=Math.exp(-dt*12);input.swipeY*=Math.exp(-dt*12);
 if(p.reload>0){
  const t0=reloadT();p.reload=max(0,p.reload-dt);const t1=p.reload?reloadT():1;
  for(const [t,id] of RELOAD_EVENTS)if(t0<t&&t1>=t)reloadEvent(id);
  if(!p.reload)p.mag[p.gun]=guns[p.gun].cap
 }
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
