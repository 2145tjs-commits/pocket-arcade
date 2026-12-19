'use strict';
const sky=$('sky').getContext('2d'),fx=$('effects').getContext('2d'),hud=$('hud').getContext('2d'),flurry=$('flurry').getContext('2d');
let W,H,RW,RH,F,zoom,scaleUI,ready=false,frameClock=0,menuClock=0,handTransform;
const flakes=Array.from({length:1080},()=>[Math.random(),Math.random(),Math.random(),Math.random()]);
function resize(){
 W=innerWidth;H=innerHeight;
 if(W<2||H<2)return;
 const res=Screen.gpu?(settings.vault?[.6,.77,.92,1.06,1.28]:[.65,.9,1.15,1.5,1.85]):[.52,.75,.92,1,1.14];
 const r=min(res[settings.quality]*ArcQuality.getScale(),sqrt((Screen.gpu?6800000:[315000,625000,1120000,1820000,2550000][settings.quality])/(W*H)));
 const nw=max(1,Math.round(W*r)),nh=max(1,Math.round(H*r));
 if(nw!==RW||nh!==RH){RW=nw;RH=nh;Screen.resize(RW,RH)}
 for(let ctx of [sky,fx,hud,flurry]){
  let k=ctx===hud?min(2,devicePixelRatio):ctx===flurry?.75:1;
  if(ctx.canvas.width!==floor(W*k))ctx.canvas.width=W*k;
  if(ctx.canvas.height!==floor(H*k))ctx.canvas.height=H*k;
  ctx.setTransform(k,0,0,k,0,0)
 }
 scaleUI=clamp(min(W/1050,H/730),.74,1.5);
}
function snowDust(g,t,num,menu=false){
 for(let i=0;i<num;i++){
  const [a,b,c,d]=flakes[i],z=.17+c*c,x=((a+(t*.061-.125*cos(.57*t))*z+sin(t*.54+d*21)*.015)%1+1)%1*W,y=((b+t*.085*z)%1)*H;
  g.fillStyle='rgba(255,255,255,'+(.16+.46*d)*(menu?.68:1)+')';
  g.beginPath();g.ellipse(x,y,z*(menu?1.35:1.16),z*(2.7+1.6*sin(.57*t)),-.74-.28*sin(.57*t),0,TAU);g.fill();
 }
}
const ridgeImg=new Image();
let panorama;
// A continuous 360-degree sky. The far side of the range is in cool shadow.
function prepareSky(){
 const w=skyImg.naturalWidth,h=skyImg.naturalHeight;
 panorama=fresh(w*3,h);let g=panorama.getContext('2d');
 g.fillStyle='#253344';g.fillRect(0,0,3*w,h);g.save();g.globalAlpha=.72;
 g.filter='saturate(42%) brightness(74%)';
 g.drawImage(ridgeImg,0,0,w,h*1.16);
 g.translate(w*3,0);g.scale(-1,1);g.drawImage(ridgeImg,0,0,w,h*1.16);g.restore();
 const blend=.113*w;
 g.save();g.translate(w,0);g.scale(-1,1);g.drawImage(skyImg,0,0,blend,h,0,0,blend,h);g.restore();
 g.save();g.translate(w*2+blend,0);g.scale(-1,1);g.drawImage(skyImg,w-blend,0,blend,h,0,0,blend,h);g.restore();
 // Feather the joins on the two outside edges of the center exposure.
 for(let i of [-1,1]){
  const c=fresh(w,h),q=c.getContext('2d');
  q.filter='saturate(48%) brightness(68%)';
  if(i===1){q.translate(w,0);q.scale(-1,1)}
  q.drawImage(ridgeImg,0,0,w,h*1.16);
  q.resetTransform();q.filter='none';q.globalCompositeOperation='destination-in';
  const gr=q.createLinearGradient(0,0,w,0);
  gr.addColorStop(0,i===1?'transparent':'#fff');gr.addColorStop(.11,'#fff');gr.addColorStop(.89,'#fff');gr.addColorStop(1,i===1?'#fff':'transparent');
  rect(q,gr,0,0,w,h);g.drawImage(c,i===1?w*2:0,0);
 }
 g.drawImage(skyImg,w,0,w,h);
}
function mountain(p){
 const y=H*.5+F*Math.tan(p.pitch),h=F*1.08;
 sky.fillStyle='#26364c';sky.fillRect(0,0,W,H);
 const pw=panorama.width,sw=pw/TAU;
 const step=settings.quality===0?24:9;
 // Sample the panorama by azimuth so distant features stay locked to the horizon.
 for(let i=0;i<W;i+=step){
  const u=(i-W*.5)/F,a=Math.atan(u),b=Math.atan(u+step/F);
  const x=((pw*.5+(p.yaw+a)*sw)%pw+pw)%pw,z=h*sqrt(1+u*u);
  const slice=min(pw-x,(b-a)*sw+1);
  sky.drawImage(panorama,x,0,slice,panorama.height,i,y-z*.748,step+1,z);
 }
 const haze=sky.createLinearGradient(0,y-h*.75,0,y-h*.56);
 haze.addColorStop(0,'#26364c');haze.addColorStop(1,'#26364c00');
 rect(sky,haze,0,0,W,H);weather(sky,p,y,h);
}
function project(x,y,z){
 let a=point(view,x,y,z);if(a.z<.09)return null;
 return {x:W/2+a.x*F/a.z,y:H/2-a.y*F/a.z,r:F/a.z,z:a.z};
}
const haloCache={};
function glow(g,x,y,r,color,intensity=1){
 if(r<.3||intensity<=0)return;
 const key=String(color);
 if(!haloCache[key]){
  const c=fresh(128),h=c.getContext('2d'),grad=h.createRadialGradient(64,64,0,64,64,64);
  for(let [j,a] of [[0,1],[.11,.89],[.23,.52],[.43,.22],[.7,.067],[1,0]])grad.addColorStop(j,'rgba('+color+','+a+')');
  rect(h,grad,0,0,128,128);haloCache[key]=c;
 }
 g.globalAlpha=min(1,intensity);g.drawImage(haloCache[key],x-r,y-r,2*r,2*r);g.globalAlpha=1;
}
function overlay(){
 const p=player;
 fx.clearRect(0,0,W,H);if(!settings.vault)trail(p);
 for(const e of enemies){
  const sh=project(e.x-.68*e.y,.02,e.z-1.12*e.y);
  if(!settings.vault&&ArcQuality.shadows&&sh&&visible(e.x-.68*e.y,.035,e.z-1.12*e.y)){
   const w=min(300,sh.r*e.size*1.6);fx.save();fx.translate(sh.x,sh.y);fx.scale(1,clamp((p.y/sh.z)*1.5,.07,.75));glow(fx,0,0,w,'25,46,73',.48);fx.restore()
  }
 }
 fx.globalCompositeOperation='lighter';
 if(!settings.vault&&ArcQuality.lighting)for(let b of lamps){
  let u=project(b.x,b.y,b.z);
  if(!u||u.x<0||u.x>W||!visible(b.x,b.y,b.z))continue;
  glow(fx,u.x,u.y,min(120,u.r*b.w*2.4),b.c===0xff2400?'255,32,6':'255,159,74',.62)
 }
 for(let e of enemies){
  let l=settings.vault?point(transform(e.x,e.y,e.z,e.yaw,e.tilt,e.roll,e.size),0,.056,.528):point(transform(e.x,e.y,e.z,e.yaw,e.tilt,e.roll,e.size),0,-.104,.645),u=project(l.x,l.y,l.z);
  if(!u||!visible(l.x,l.y,l.z))continue;
  if(settings.vault&&e.wait>.62&&e.flash<=0)continue;
  const r=u.r*e.size,charging=e.wait<.61;
  glow(fx,u.x,u.y,r*(settings.vault?(charging?.64:.23):charging?.98:.47),'255,26,4',charging?1:.94);glow(fx,u.x,u.y,r*(settings.vault?.066:.135),'255,210,114');
  if(charging){path(fx,'#ff3a1277',2,u.x-r*.82,u.y,u.x+r*.82,u.y);glow(fx,u.x,u.y,r*.32,'255,107,55')}
  if(e.flash>0)glow(fx,u.x,u.y,r,'255,174,102',e.flash*7);
 }
 for(let b of bolts){
  let a=project(b.x,b.y,b.z),c=project(b.x-b.vx*.045,b.y-b.vy*.045,b.z-b.vz*.045);
  if(!a||!c||!visible(b.x,b.y,b.z))continue;
  glow(fx,a.x,a.y,min(165,a.r*.47),'255,47,0');path(fx,'#ff4c0e',clamp(.11*a.r,3,17),c.x,c.y,a.x,a.y);path(fx,'#fff4a6',clamp(a.r*.048,1.5,5),c.x,c.y,a.x,a.y)
 }
 if(ArcQuality.particles)for(let b of particles){
  const a=project(b.x,b.y,b.z),u=b.life/b.age;
  if(!a)continue;
  const r=clamp(a.r*b.size,1,45);
  if(b.smoke){
   if(!b.ice&&stormSheet){
    fx.save();fx.globalCompositeOperation='source-over';fx.globalAlpha=.61*u;fx.translate(a.x,a.y);fx.rotate(2.6*u);fx.drawImage(stormSheet,-r*9,-r*6,r*18,r*12);fx.restore()
   }
   glow(fx,a.x,a.y,r*(8+16*(1-u)),b.ice?'205,232,255':'255,106,35',u*.87);continue}
  fx.globalAlpha=u;path(fx,b.ice?'#dcefff':'#ffac3c',r,a.x,a.y,a.x-b.vx*r*.74,a.y+b.vy*r*.74);
 }
 fx.globalAlpha=1;
 if(p.flash>0){
  let third=settings.vault&&!Containment.fps;
  let a=third?point(view,Rigs.flash.x,Rigs.flash.y,Rigs.flash.z):point(handTransform,0,-.108,.745),k=third?F:H*.91,x=W/2+k*a.x/a.z,y=H/2-k*a.y/a.z;
  if(settings.vault&&p.discharge){
   const to=project(p.discharge.x,p.discharge.y,p.discharge.z);
   glow(fx,x,y,H*.082,'84,169,255',p.flash*13);
   if(to){
    const stream=rng(floor(elapsed*84)+shots*173);
    for(let j=0;j<(ArcQuality.particles?3:1);j++){
     const line=[x,y],scale=min(H*.039,hypot(to.x-x,to.y-y)*.26);
     for(let i=1;i<22;i++){
      const t=i/22,s=sin(t*Math.PI)*scale;
      line.push(mix(x,to.x,t)+(stream()-.5)*s*.83,mix(y,to.y,t)+(sin(t*15+j*7)*.36+stream()-.5)*s)
     }
     line.push(to.x,to.y);
     path(fx,'#288fff36',j?4:8,...line);path(fx,j?'#70c5ff9e':'#dcfaff',j?.93:1.93,...line)
    }
    glow(fx,to.x,to.y,H*.064,'101,179,245',.73)
   }
  }else{
  let r=H*(p.gun?.14:.095);glow(fx,x,y,r*1.55,'255,107,33',p.flash*18);
  glow(fx,x,y,r*.69,'255,235,174',p.flash*21);
  for(let i=0;i<7;i++){let an=i*.89+elapsed,l=r*random(.25,1.09);path(fx,'#ffd57082',random(2,6),x,y,x+cos(an)*l,y+sin(an)*l)}
  }
 }
 fx.globalCompositeOperation='source-over';if(!settings.vault&&ArcQuality.particles)snowDust(fx,elapsed,floor((Screen.gpu?.21:1)*[65,175,350,620,1040][settings.quality]*(.69+.29*sin(elapsed*.57))));
 if(damage>0||p.health<30){
  const h=fx.createRadialGradient(W/2,H/2,H*.25,W/2,H/2,hypot(W,H)*.54);
  h.addColorStop(0,'#a30c0000');h.addColorStop(1,'rgba(215,25,3,'+max(damage,p.health<30?.28:0)+')');rect(fx,h,0,0,W,H)
 }
}
function display(){
 if(settings.vault)return Containment.render();
 const p=player,g=guns[p.gun];
 zoom=mix(1,g.zoom,p.ads);
 const j=settings.shake?shake:0;
 F=max(.807*H,.49*W)*zoom*(1-.085*p.run);
 view=inverse(transform(p.x,p.y,p.z,p.yaw+j*random(-.006,.006),p.pitch+p.recoil*.012+j*random(-.006,.006),j*random(-.012,.012)));
 mountain(p);
 Screen.begin(view,F*RH/H);
 if(Screen.gpu&&ArcQuality.shadows){
  Screen.layer(6);Screen.draw(buildings);
  for(const e of enemies)Screen.draw(skimmers[e.t],transform(e.x,e.y,e.z,e.yaw,e.tilt,e.roll,e.size));
  Screen.layer(0)
 }
 if(settings.quality>0)Screen.draw(massif);
 if(ArcQuality.reflections){
  Screen.layer(2);const mirror=transform();mirror[4]=-1;
  Screen.draw(buildings,mirror);
  for(const e of enemies)Screen.draw(skimmers[e.t],multiply(mirror,transform(e.x,e.y,e.z,e.yaw,e.tilt,e.roll,e.size)));
 }
 Screen.layer(1);Screen.draw(terrain);Screen.layer(0);Screen.draw(buildings);
 for(let b of packs)if(!b.gone)Screen.draw(aidMesh,transform(b.x,.015,b.z,elapsed*.24));
 for(let e of enemies){
  let a=point(view,e.x,e.y,e.z);
  if(a.z>-3&&abs(a.x)<a.z*W/(2*F)+4){
   const m=transform(e.x,e.y,e.z,e.yaw,e.tilt,e.roll,e.size);
   if(a.z>18&&!visible(e.x,e.y+1.25,e.z)&&!visible(e.x-1.45,e.y,e.z)&&!visible(e.x+1.45,e.y,e.z))continue;
   Screen.draw(skimmers[e.t],m);
   if(a.z<12+9*settings.quality)for(const i of [-1,1])for(const j of [-1,1])Screen.draw(rotor,multiply(m,transform(.91*i,.207,.52*j,i*j*elapsed*31.7)));
  }
 }
 Screen.hands(.91*RH);
 let side=1-p.ads,sw=sin(p.switching/.33*Math.PI),load=0,bob=sin(p.bob)*p.stride,depth=.477-.077*p.ads;
 const hx=(min(.169,.102*W/H)+bob*.009-input.swipeX)*side+.033*load;
 const hy=(-.109+cos(p.bob*2)*p.stride*.006+sin(elapsed*1.7)*.002+input.swipeY)*side-.087*load-.22*sw-.063*p.run-.008*p.recoil;
 handTransform=transform(hx,hy,depth-.046*p.recoil,-.195*side-.44*p.run-.28*load,.057*side+.084*p.recoil+.29*load-.26*p.run,-.034*side+.037*bob*side-.87*load-.25*p.run);
 drawGear(handTransform);Screen.finish();overlay();lighting();drawHud()
}
function drawHud(){
 const g=hud,p=player,w=W/scaleUI,h=H/scaleUI,cx=w/2,cy=h/2,orange='#ff6734',white='#f7fcff',light='#d4e5ef',bg='#081926c9';
 g.clearRect(0,0,W,H);g.save();g.scale(scaleUI,scaleUI);
 const type=(str,x,y,size=17,color=white,align='left')=>{
  g.fillStyle=color;g.font='700 '+size+'px Barlow, sans-serif';g.textAlign=align;g.fillText(str,x,y)
 };
 const fill=(c,x,y,a,b)=>rect(g,c,x,y,a,b);
 const dot=(x,y,r,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,TAU);g.fill()};
 const ring=(x,y,r,c,weight=1)=>{g.strokeStyle=c;g.lineWidth=weight;g.beginPath();g.arc(x,y,r,0,TAU);g.stroke()};
 const edge=w<660?14:26;
 fill(bg,edge,20,147,63);fill(orange,edge,20,4,63);
 type('WAVE   0'+wave+' / 05',edge+15,46,23);
 type((queued.length+enemies.length)+'  HOSTILES',edge+15,69,16,light);
 if(w>585){
  const right=w-edge-58;fill(bg,right-122,20,122,54);
  type('SCORE',right-108,41,14,light);type(String(score).padStart(6,'0'),right-108,65,25);
  let bearing=(Math.round(p.yaw*180/Math.PI)%360+360)%360;
  const span=min(175,(w-430)/2);
  g.shadowColor='#06111bcc';g.shadowBlur=4;g.shadowOffsetY=1;
  for(let i=-42;i<=42;i++){
   let u=(i+bearing+360)%360,x=cx+i*4.2;
   if(abs(x-cx)>span)continue;
   if(u%5===0)fill('#fff',x,29,1.4,u%15===0?9:5);
   if(u%15===0)type(u%45===0?['N','NE','E','SE','S','SW','W','NW'][u/45]:u,x,55,14,white,'center');
  }
  fill(orange,cx-1.5,20,3,12);g.shadowBlur=0;g.shadowOffsetY=0;
 }
 // Relative positions on the radar stay aligned to the camera.
 if(h>540&&!touchMode){
  const x=edge+52,y=151;
  dot(x,y,52,bg);ring(x,y,51,'#d0e6fc77');ring(x,y,27,'#9cbed45c');
  path(g,'#b4e8ff55',1,x-35,y-36,x,y,x+35,y-36);
  dot(x,y,3,white);
  for(let e of [...enemies,...packs.filter(t=>!t.gone)]){
   let dx=e.x-p.x,dz=e.z-p.z,dist=hypot(dx,dz),k=min(1.82,46/max(1,dist));
   dot(x+(dx*cos(p.yaw)-dz*sin(p.yaw))*k,y-(dz*cos(p.yaw)+dx*sin(p.yaw))*k,e.t===2?5:3.2,e.t===undefined?'#69f9cb':orange);
  }
 }
 for(let e of enemies){
  const u=project(e.x,e.y,e.z);
  if(!u||u.x<0||u.x>W||u.y<0||u.y>H){
   const a=atan2(e.x-p.x,e.z-p.z)-p.yaw;
   g.save();g.translate(cx,cy);g.rotate(a);g.beginPath();g.moveTo(-6,-106);g.lineTo(0,-115);g.lineTo(6,-106);g.fillStyle='#ff5525dd';g.fill();g.restore()
  }else if(visible(e.x,e.y,e.z)){
   let x=u.x/scaleUI,y=u.y/scaleUI-u.r*e.size*.66/scaleUI-9;
   if(e.hp<e.maxHp||e.t===2){
    const bar=e.t===2?112:48;fill('#10171dca',x-bar/2-1,y-1,bar+2,6);fill(orange,x-bar/2,y,bar*e.hp/e.maxHp,4);
    if(e.t===2){g.shadowColor='#0c131a';g.shadowBlur=3;type('CARRIER',x,y-6,15,white,'center');g.shadowBlur=0}
   }else{
    path(g,'#2816099c',4,x-5,y-4,x,y,x+5,y-4);path(g,orange,2,x-5,y-4,x,y,x+5,y-4)
   }
  }
 }
 if(damage>.12){
  g.save();g.translate(cx,cy);g.rotate(threatDir-p.yaw);g.lineWidth=5;g.strokeStyle='#ff3807';g.beginPath();g.arc(0,0,93,-1.93,-1.21);g.stroke();g.restore()
 }
 // Crosshair, core hit confirmation and reload meter.
 g.shadowColor='#001017';g.shadowBlur=3;
 if(p.ads<.86){
  let r=(8+p.recoil*9+p.stride*4)*(1-p.ads);
  for(let i=0;i<4;i++){
   const a=i*TAU/4;path(g,white,1.7,cx+cos(a)*r,cy+sin(a)*r,cx+cos(a)*(r+6),cy+sin(a)*(r+6));
  }
  dot(cx,cy,1.55,white)
 }else{dot(cx,cy,2.2,'#ff3b16');ring(cx,cy,8,'#ff43197a',1.25)}
 if(hitTime>0)for(let i=0;i<4;i++){
  const a=(i+.5)*TAU/4;path(g,hitKill?'#ff511d':white,2.2,cx+cos(a)*7,cy+sin(a)*7,cx+cos(a)*16,cy+sin(a)*16);
 }
 if(bonusTime>0)type(bonus,cx+36,cy-14,19,'#fff1d1');
 if(p.reload>0){
  type('RELOADING',cx,cy+54,16,white,'center');fill(bg,cx-46,cy+61,92,4);fill(white,cx-46,cy+61,92*(1-p.reload/guns[p.gun].time),4)
 }
 if(between>0||noticeTime>0){
  const msg=between>0?(wave===5?'OUTPOST SECURED':'WAVE CLEAR    /    NEXT IN '+Math.ceil(between)):notice;
  let yy=h<550?95:112;
  fill(bg,cx-125,yy-27,250,40);fill(orange,cx-125,yy-27,3,40);type(msg,cx,yy,21,white,'center');
 }
 g.shadowBlur=0;
 const base=h-(touchMode?10:25),bw=w<530?125:185;
 fill(bg,edge,base-62,bw,62);fill(white,edge+14,base-39,17,5);fill(white,edge+20,base-45,5,17);
 type(p.health,edge+40,base-26,30,p.health<35?orange:white);
 if(bw>150)type('HEALTH',edge+bw-15,base-28,15,light,'right');
 fill('#667888',edge+13,base-16,bw-26,5);fill(p.health<35?orange:'#8aebd4',edge+13,base-16,(bw-26)*p.health/100,5);
 let tx=w-edge-bw;
 fill(bg,tx,base-62,bw,62);fill(orange,tx+bw-4,base-62,4,62);
 type(String(p.mag[p.gun]).padStart(2,'0'),tx+12,base-19,41,p.mag[p.gun]<5?orange:white);
 type('/ '+guns[p.gun].cap,tx+61,base-20,18,light);
 if(bw>150){type(p.gun?'P-6':'K-24',w-edge-15,base-32,19,white,'right');type(p.gun?'ARC':'VOLT',w-edge-15,base-14,14,light,'right')}
 if(!touchMode&&w>780&&elapsed<9){
  fill(bg,cx-180,base-35,360,35);
  type(document.pointerLockElement?'WASD  MOVE      RMB  AIM      Q  SWITCH      P  PAUSE':'DRAG  LOOK      F  FIRE      E  AIM      P  PAUSE',cx,base-12,15,white,'center')
 }
 g.restore()
}
// Thin-film glass, directional glare and a moving veil of spindrift over the yard.
let mistMap=null;
function atmosphereMap(){
 const c=fresh(512),g=c.getContext('2d'),img=g.createImageData(512,512),n=noiseField(512,4,8,.64);
 for(let y=0;y<512;y++)for(let x=0;x<512;x++){
  const k=x+y*512,v=max(0,1-((x-256)**2+(y-256)**2)/65536);
  img.data[k*4]=207;img.data[k*4+1]=223;img.data[k*4+2]=236;img.data[k*4+3]=v*v*max(0,.52+n[k])*177;
 }
 g.putImageData(img,0,0);return c;
}
function lighting(){
 const p=player;
 const sun=project(p.x+535,p.y+355,p.z+844);
 const sunVis=sun&&visible(p.x+535,p.y+355,p.z+844)?clamp((sun.x+H*.56)/H,0,1)*clamp((W+H*.56-sun.x)/H,0,1)*clamp((sun.y+H*.36)/H,0,1)*clamp((H+H*.36-sun.y)/H,0,1):0;
 const g=fx;
 if(ArcQuality.volumetrics){
  if(!mistMap)mistMap=atmosphereMap();
  g.save();
  for(let i=0;i<24;i++){
   const x=((i*13.23+elapsed*(1.47+.06*i))%52)-26,z=sin(i*46)*15.7;
   let a=project(x,.16+.14*sin(i+elapsed),z);
   if(!a||a.z<3||a.x<-W*.4||a.x>W*1.4||a.y<0||a.y>H||!visible(x,.33,z))continue;
   g.globalAlpha=.27+.095*cos(elapsed+i);
   g.drawImage(mistMap,a.x-6*a.r,a.y-.69*a.r,a.r*12,a.r*1.29);
  }
  g.restore();
 }
 // Project the glass rim through the same model transform as the optic.
 const alt=p.gun,r=alt?.044:.046,h=alt?.044:.04,d=alt?-.112:-.059;
 const corners=alt?Array.from({length:32},(_,i)=>[r*sin(i*TAU/32),r*cos(i*TAU/32)]):
 [[-r+.016,h],[r-.016,h],[r,h-.016],[r,-h+.016],[r-.016,-h],[-r+.016,-h],[-r,-h+.016],[-r,h-.016]];
 function glass(u,v){
  const pt=point(handTransform,u,v,d);return [W/2+pt.x*H*.91/pt.z,H/2-pt.y*H*.91/pt.z]
 }
 let [cx,cy]=glass(0,0),radius=H*.91*r/(handTransform[11]+d);
 g.save();g.beginPath();for(let q of corners)g.lineTo(...glass(...q));g.closePath();
 g.strokeStyle='#789bad94';g.lineWidth=2;g.stroke();g.clip();
 const lens=g.createRadialGradient(cx,cy,0,cx,cy,radius*1.25);
 lens.addColorStop(0,'#1769800c');lens.addColorStop(.43,'#0d617526');lens.addColorStop(.85,'#07202ea1');lens.addColorStop(1,'#79c5edc9');
 rect(g,lens,0,0,W,H);
 g.globalCompositeOperation='screen';
 if(p.ads<.9){
  g.globalAlpha=.21*(1-p.ads);
  g.drawImage(skyImg,cx-radius*(1.7+sin(p.yaw)),cy-radius*(1.3+p.pitch),radius*4.5,radius*2.25);
  g.globalAlpha=1;
 }
 const offset=sin(p.yaw+.53)*radius;
 glow(g,cx+offset,cy-radius*.84,radius*.86,'80,202,231',.25);
 glow(g,cx+radius*.58,cy+radius*.78,radius*.56,'255,119,32',.22);
 if(p.ads<.86){
  glow(g,cx,cy,radius*.14,'255,16,4',.84);
  g.strokeStyle='rgba(255,52,10,.6)';g.lineWidth=1.5;g.beginPath();g.arc(cx,cy,6,0,TAU);g.stroke()
 }
 g.restore();
 if(sunVis&&ArcQuality.lighting){
  g.save();g.globalCompositeOperation='screen';
  const {x,y}=sun;
  if(ArcQuality.volumetrics){
   for(let i=0;i<29;i++){
    const a=.58+i*.083+.011*sin(elapsed*.21+i),r=H*(.38+.53*(.5+.5*sin(i*17.1)));
    g.save();g.translate(x,y);g.rotate(a);const s=g.createLinearGradient(0,0,r,0);
    s.addColorStop(0,'rgba(255,212,148,'+.052*sunVis+')');s.addColorStop(1,'#ffdc9800');
    g.fillStyle=s;g.beginPath();g.moveTo(0,0);g.lineTo(r,-r*.048);g.lineTo(r,r*.048);g.fill();g.restore();
   }
  }
  glow(g,x,y,H*.84,'255,158,71',.39*sunVis);
  glow(g,x,y,H*.244,'255,200,105',.48*sunVis);
  // A small number of lens ghosts follow the optical axis.
  for(const [t,r,c,a] of [[.4,.04,'255,125,61',.14],[1.26,.12,'191,78,25',.11],[1.63,.044,'19,122,156',.13],[1.94,.16,'225,84,11',.1]])
   glow(g,x+(W/2-x)*t,y+(H/2-y)*t,H*r,c,a*sunVis);
  g.restore()
 }
 // Filmic shadow color and a fine, low-contrast grain.
 if(settings.quality>=3){
  if(!lighting.grain){
   const n=fresh(192),a=n.getContext('2d'),data=a.createImageData(192,192);
   for(let i=0;i<data.data.length;i+=4){
    const v=rand()<.5?255:0;data.data[i]=data.data[i+1]=data.data[i+2]=v;data.data[i+3]=rand()*9
   }
   a.putImageData(data,0,0);lighting.grain=g.createPattern(n,'repeat')
  }
  g.save();g.translate(-floor(elapsed*12)%48,0);rect(g,lighting.grain,0,0,W+48,H);g.restore();
 }
}
