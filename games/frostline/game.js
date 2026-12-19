'use strict';
let touchMode=matchMedia('(pointer:coarse)').matches;
const prefsKey='pocket-frostline-v1';
let settings={view:0,vault:true,vaultBest:[0,0,0],vol:65,level:1,quality:2,sens:100,shake:true,best:[0,0,0]},lastVolume=65;
try{Object.assign(settings,JSON.parse(localStorage.getItem(prefsKey))||{})}catch{}
if(settings.quality===2&&!settings.visual104)settings.quality=3;
settings.visual104=true;
let boundVisuals=false;
function save(){
 try{localStorage.setItem(prefsKey,JSON.stringify(settings))}catch{}
 $('best').textContent=(settings.vault?settings.vaultBest:settings.best)[settings.level].toLocaleString();
 $('audio').querySelector('use').setAttribute('href',settings.vol?'#volume':'#mute');
 $('audio').setAttribute('aria-label',settings.vol?'Mute sound':'Enable sound');
}
const alpineBrief=$('brief').textContent;
function mission(active){
 settings.vault=active;
 document.body.classList.toggle('vault',active);
 $('vault').setAttribute('aria-pressed',String(active));$('classic').setAttribute('aria-pressed',String(!active));
 $('chapter').textContent=active?'Sector F07':'Outpost 07';
 $('mode').textContent=active?(settings.view?'First person':'Third person'):'Survival FPS';
 $('brief').textContent=active?'Hold the airlock through five waves. Follow the blue crosses to repair your suit before the Matriarch arrives.':alpineBrief;
 $('tips').textContent=active?'Your spine lights show suit health. Walk over a glowing cross to repair. Watch for a red flash before a creature strikes.':'Watch for red flashes before drones fire. White supply cases restore health. You also recover between waves.';
 document.querySelector('.location').innerHTML='<span></span>'+(active?'Cooling system &nbsp; / &nbsp; Level −07':'Alpine relay &nbsp; / &nbsp; 3,840 m');
 if(ready){resize();previewVault()}save()
}
$('vault').onclick=()=>mission(true);$('classic').onclick=()=>mission(false);mission(!!settings.vault);
for(let k of ['level','quality','sens','vol','shake','view']){
 let el=$(k);
 if(k==='shake')el.checked=settings[k];else el.value=settings[k];
 const update=()=>{
  settings[k]=k==='shake'?el.checked:+el.value;
  if(k==='sens'||k==='vol')el.nextElementSibling.textContent=el.value+'%';
  if(k==='vol')sound.volume();
  if(k==='quality'&&boundVisuals)ArcQuality.preset(settings.quality);
  if(k==='view'&&$('title')&&!$('title').hidden)$('mode').textContent=settings.vault?(settings.view?'First person':'Third person'):'Survival FPS';
  save();
 };
 el.oninput=update;update();
}
$('renderInfo').textContent=Screen.gpu?'WebGL 2 active. Ultra enables detailed surfaces, moving shadows and wet reflections.':'Software 3D active. Use Low for smoother play or Ultra for a sharper image.';
$('audio').onclick=()=>{
 if(settings.vol)lastVolume=settings.vol;
 $('vol').value=settings.vol?0:lastVolume;$('vol').oninput();sound.start();sound.fx('click')
};
if(!document.fullscreenEnabled)$('full').hidden=true;
$('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{$('status').textContent='Fullscreen is unavailable in this window.'}};
$('home').onclick=e=>{
 if(window.parent!==window){e.preventDefault();try{parent.document.getElementById('playerBack').click()}catch{}}
 else if(document.referrer.startsWith(location.origin+'/')&&history.length>1){e.preventDefault();history.back()}
};
function panel(type){
 let open=!!type;
 $('modal').hidden=!open;$('mainPanel').hidden=open;$('menu').classList.toggle('modal',open);
 $('keys').hidden=type!=='controls';$('prefs').hidden=type!=='settings';
 $('heading').textContent=type==='controls'?'Controls':'Settings';
 $('level').disabled=state==='pause';
 $('keys').querySelector('.mobile').hidden=!touchMode;
 $('keys').querySelector('.desktop').hidden=touchMode;
 if(open)$('close').focus({preventScroll:true})
}
$('options').onclick=()=>panel('settings');$('controls').onclick=()=>panel('controls');
$('close').onclick=$('done').onclick=()=>panel(null);
let pointers=new Map(),dragging=false;
function resetInputs(){
 input.keys={};input.jump=input.fire=input.aim=false;input.stickX=input.stickY=input.swipeX=input.swipeY=0;
 $('stick').firstElementChild.style.transform='';pointers.clear();dragging=false;
 document.querySelectorAll('#touch .active').forEach(el=>el.classList.remove('active'))
}
function menu(next){
 state=next;resetInputs();sound.ambience(false);if(document.pointerLockElement)document.exitPointerLock();
 const title=next==='title',paused=next==='pause',win=next==='win';
 $('menu').hidden=false;$('arena').hidden=title;$('menu').classList.toggle('dim',!title);$('title').hidden=!title;
 $('result').hidden=title;$('result').textContent=paused?'Paused':win?(settings.vault?'Vault secured':'Outpost secured'):'Signal lost';
 $('missions').hidden=$('brief').hidden=!title;$('quit').hidden=title;$('summary').hidden=title;
 $('mode').textContent=title?(settings.vault?(settings.view?'First person':'Third person'):'Survival FPS'):['Recruit','Standard','Veteran'][settings.level];
 $('deploy').querySelector('span').textContent=title?'Deploy':paused?'Resume':'Play again';
 $('status').textContent='';
 if(!title)$('summary').innerHTML='<div>Wave<b>0'+wave+' / 05</b></div><div>Score<b>'+score+'</b></div><div>'+(settings.vault?'Creatures':'Drones')+'<b>'+kills+'</b></div><div>Accuracy<b>'+Math.round(100*hits/max(1,shots))+'%</b></div>';
 panel(null);if(title)previewVault();save()
}
function finish(win){
 (settings.vault?settings.vaultBest:settings.best)[settings.level]=max(score,(settings.vault?settings.vaultBest:settings.best)[settings.level]);menu(win?'win':'lost');sound.fx('end',win)
}
function pause(){if(state==='play')menu('pause')}
$('pause').onclick=pause;
$('quit').onclick=()=>menu('title');
function lockMouse(){
 if(touchMode||document.pointerLockElement||!$('arena').requestPointerLock)return;
 try{const req=$('arena').requestPointerLock();req?.catch(()=>{})}catch{}
}
function play(){
 if(!ready||state==='play')return;
 sound.start();resetInputs();if(state!=='pause'){if(state==='title')sound.fx('wave');startMission()}
 state='play';$('menu').hidden=true;$('arena').hidden=false;$('touch').hidden=!touchMode;
 document.activeElement?.blur();lockMouse();sound.ambience(true);frameClock=performance.now();display()
}
$('deploy').onclick=play;
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement)pause();else if(state!=='play')document.exitPointerLock()});
addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!$('modal').hidden){panel(null);return}
 if(state!=='play'){
  if(!e.repeat&&$('modal').hidden&&(e.code==='Enter'||(e.code==='KeyP'&&state==='pause'))&&!e.target.closest('button,select,input,a')){e.preventDefault();play()}
  return;
 }
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(['Space','ArrowLeft','ArrowUp','ArrowDown','ArrowRight','Tab'].includes(e.code))e.preventDefault();
 input.keys[e.code]=true;if(e.repeat)return;
 if(e.code==='KeyP'||e.code==='Escape')pause();
 if(e.code==='KeyR')recharge();
 if(e.code==='KeyV'&&settings.vault){settings.view=settings.view?0:1;$('view').value=settings.view;save();announce(settings.view?'FIRST PERSON':'THIRD PERSON',.9)}
 if(e.code==='KeyQ')switchWeapon();
 if(e.code==='Digit1'||e.code==='Digit2')switchWeapon(e.code==='Digit1'?0:1);
 if(e.code==='Space')input.jump=true;
 if(e.code==='KeyF')fire()
});
addEventListener('keyup',e=>{input.keys[e.code]=false});
addEventListener('blur',pause);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
addEventListener('contextmenu',e=>{if(state==='play')e.preventDefault()});
addEventListener('wheel',e=>{if(state==='play'&&player.switching===0&&abs(e.deltaY)>0)switchWeapon()},{passive:true});
function stick(e){
 const b=$('stick').getBoundingClientRect(),dx=e.clientX-(b.left+b.width/2),dy=e.clientY-(b.top+b.height/2),r=max(hypot(dx,dy),b.width*.38);
 input.stickX=dx/r;input.stickY=-dy/r;
 $('stick').firstElementChild.style.transform='translate('+(input.stickX*34)+'px,'+(-input.stickY*34)+'px)'
}
$('arena').addEventListener('pointerdown',e=>{
 if(state!=='play'||e.target.closest('#pause'))return;
 if(e.pointerType==='mouse'){
  dragging=true;if(e.button===2)input.aim=true;
  if(e.button===0){input.fire=true;fire()}
  if(!document.pointerLockElement){try{$('arena').setPointerCapture(e.pointerId)}catch{}}
  return
 }
 e.preventDefault();touchMode=true;$('touch').hidden=false;
 const el=e.target.closest('button'),act=el?.dataset.action||(e.clientX<W*.42?'stick':'look');
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,act,el});
 try{$('arena').setPointerCapture(e.pointerId)}catch{}
 if(act==='fire'){input.fire=true;fire()}
 if(act==='aim'){input.aim=!input.aim;el.classList.toggle('active',input.aim)}
 if(act==='swap')switchWeapon();if(act==='reload')recharge();if(act==='jump')input.jump=true;
 if(act==='stick')stick(e)
});
addEventListener('mousemove',e=>{if(document.pointerLockElement||dragging)look(e.movementX,e.movementY)});
addEventListener('pointermove',e=>{
 const d=pointers.get(e.pointerId);if(!d)return;
 if(d.act==='stick')stick(e);
 if(d.act==='look'||d.act==='fire')look((e.clientX-d.x)*2,(e.clientY-d.y)*2);
 d.x=e.clientX;d.y=e.clientY
});
function release(e){
 if(e.pointerType==='mouse'){
  dragging=e.buttons!==0;
  if(!(e.buttons&1))input.fire=false;
  if(!(e.buttons&2))input.aim=false;
 }
 const d=pointers.get(e.pointerId);if(!d)return;
 if(d.act==='fire')input.fire=false;
 if(d.act==='stick'){input.stickX=input.stickY=0;$('stick').firstElementChild.style.transform=''}
 pointers.delete(e.pointerId)
}
addEventListener('pointerup',release);addEventListener('pointercancel',release);
// Pause the actual simulation as soon as WebGL is lost. Let the browser
// restore its device, then upload mesh buffers on demand. Keep scores, input
// preferences and the current mission state in memory across a GPU reset.
let restoring=false;
$('world').addEventListener('webglcontextlost',ev=>{
 ev.preventDefault();restoring=true;ready=false;pause();
 $('deploy').disabled=true;
 $('status').textContent='Graphics interrupted. Waiting for the device to recover…';
});
$('world').addEventListener('webglcontextrestored',()=>{
 if(!restoring)return;
 try{
  Screen.restore();resize();restoring=false;ready=true;
  if(state==='title')previewVault();else if(state==='pause')display();
  $('deploy').disabled=false;
  $('status').textContent='Graphics restored. Choose Low in Settings if this happens again.'
 }catch(e){
  ready=false;$('deploy').disabled=true;
  $('status').textContent='Could not restore graphics. Reload Whiteout to restart this mission.'
 }
});
addEventListener('resize',()=>{resize();previewVault()});resize();save();
ArcQuality.bind(settings.quality,auto=>{
 settings.quality=ArcQuality.q;$('quality').value=settings.quality;resize();previewVault();if(!auto)save()
});
boundVisuals=true;
function frame(now){
 $('arc-visual').hidden=state==='play';
 if(state==='play')ArcQuality.tick(now);
 if(state==='play'){
  let dt=clamp((now-frameClock)/1000,0,.105);frameClock=now;
  while(dt>0){let delta=min(.012,dt);tick(delta);dt-=delta}
  if(state==='play')display();
 }else if(state==='title'&&now-menuClock>35){
  menuClock=now;flurry.clearRect(0,0,W,H);if(!settings.vault)snowDust(flurry,now/1300,125,true)
 }
 requestAnimationFrame(frame)
}
function previewVault(){
 if(state!=='title'||!ready)return;
 $('arena').hidden=!settings.vault;
 if(!settings.vault)return;
 startMission();elapsed=1.2;display()
}
async function boot(){
 $('deploy').disabled=true;$('deploy').querySelector('span').textContent='Loading';
 try{
  if(location.protocol==='file:'){
   await new Promise((ok,fail)=>{let tag=document.createElement('script');tag.src='assets/sky-local.js';tag.onload=ok;tag.onerror=fail;document.head.appendChild(tag)})
  }
  const skies={alps:ridgeImg,base:skyImg,atlas:atlasImg,finishes:finishImg,patina};
  for(const [key,image] of Object.entries(skies))image.src=window.offlineMaps?.[key]||'assets/'+key+'.webp';
  await Promise.all([document.fonts.load('700 20px Barlow'),...Object.values(skies).map(img=>img.decode())]);
  prepareSky();models();prepareClouds().catch(()=>{cloudRenderer=null});ready=true;previewVault();$('deploy').disabled=false;$('deploy').querySelector('span').textContent='Deploy'
 }catch(e){$('status').textContent='Unable to load the outpost. '+e.message;console.error(e)}
}
requestAnimationFrame(frame);boot();
