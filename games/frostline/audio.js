'use strict';
const sound=(()=>{
 let ctx,out,buf,wind,hum;
 function volume(){if(out)out.gain.setTargetAtTime(settings.vol/125,ctx.currentTime,.02)}
 function start(){
  if(ctx){ctx.resume();return}
  try{
   ctx=new (window.AudioContext||window.webkitAudioContext)();
   out=ctx.createGain();const comp=ctx.createDynamicsCompressor();out.connect(comp);comp.connect(ctx.destination);volume();
   buf=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate);
   let d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
   let n=ctx.createBufferSource(),low=ctx.createBiquadFilter();wind=ctx.createGain();wind.gain.value=0;n.buffer=buf;n.loop=true;low.type='lowpass';low.frequency.value=530;
   n.connect(low);low.connect(wind);wind.connect(out);n.start();
   const drone=ctx.createOscillator();drone.type='triangle';drone.frequency.value=87;hum=ctx.createGain();hum.gain.value=0;drone.connect(hum);hum.connect(out);drone.start();
  }catch(e){ctx=null}
 }
 function ambience(active){if(wind){wind.gain.setTargetAtTime(active?(settings.vault?.075:.165):0,ctx.currentTime,.2);hum.gain.setTargetAtTime(active?(settings.vault?.065:.028):0,ctx.currentTime,.16)}}
 function play(freq,end,amp,len,delay=0,type='sine',pan=0){
  if(!ctx||!settings.vol)return;
  let n=type==='noise'?ctx.createBufferSource():ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+delay;
  if(type==='noise'){
   n.buffer=buf;let b=ctx.createBiquadFilter();b.type='lowpass';b.frequency.setValueAtTime(freq,t);b.frequency.exponentialRampToValueAtTime(end,t+len);n.connect(b);b.connect(g);
  }else{
   n.type=type;n.frequency.setValueAtTime(freq,t);n.frequency.exponentialRampToValueAtTime(end,t+len);n.connect(g)
  }
  if(pan&&ctx.createStereoPanner){let p=ctx.createStereoPanner();p.pan.value=clamp(pan,-1,1);g.connect(p);p.connect(out)}else g.connect(out);
  g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(amp,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+len);
  n.start(t);n.stop(t+len+.01)
 }
 const fx=(id,a=0)=>{
  if(!ctx)return;
  if(settings.vault){
   if(id==='hiss'){play(2200,190,.43,.72,0,'noise',a);play(318,50,.19,.53,0,'sawtooth',a);play(171,59,.195,.6,.08,'triangle',a);return}
   if(id==='step'){play(110,41,.39,.23);play(431,336,.043,.26,.02);play(2700,217,.21,.21,.01,'noise');return}
   if(id==='shot'||id==='boom'){play(1150,106,.17,.68,.107,'noise',.38);play(815,96,.11,.91,.19,'noise',-.5)}
  }
  switch(id){
   case 'shot':play(9000,200,.75,.26,0,'noise');play(196,38,.66,.205);play(a?1200:710,95,.19,a?.36:.15,0,'triangle');play(1200,210,.26,.65,.052,'noise');play(7900,1000,.11,.075,.059,'noise');break;
   case 'zap':play(845,110,.24,.39,0,'triangle',a);play(3350,240,.22,.3,0,'noise',a);break;
   case 'hit':play(2400,1200,.11,.09);play(790,600,.14,.145);break;
   case 'boom':play(165,31,.63,.48);play(3900,120,.74,.86,0,'noise',a);play(8100,160,.37,.34,.094,'noise');play(1100,760,.12,.4,.12);break;
   case 'hurt':play(100,38,.64,.46);play(560,100,.57,.5,0,'noise');break;
   case 'step':play(1020,100,.3,.18,0,'noise');play(7900,200,.1,.19,.02,'noise');break;
   case 'click':play(3410,900,.2,.09,0,'noise');play(700,500,.1,.07);break;
   case 'reload':for(let i of [0,.15,.68,.9]){play(7200,280,.23,.16,i,'noise');play(420,110,.12,.11,i,'triangle')}break;
   case 'wave':for(let i=0;i<3;i++)play(440+i*110,440+i*110,.11,.45,i*.11);break;
   case 'end':for(let i=0;i<4;i++)play((a?1:2)*[330,440,550,660][a?i:3-i],a?600:140,.12,.8,i*.17,'triangle');break;
  }
 };
 return {start,volume,ambience,fx};
})();
