'use strict';
const sound=(()=>{
 let ctx,out,buf,wind,hum,send,space;
 function volume(){if(out)out.gain.setTargetAtTime(settings.vol/125,ctx.currentTime,.02)}
 function start(){
  if(ctx){ctx.resume();return}
  try{
   ctx=new (window.AudioContext||window.webkitAudioContext)();
   out=ctx.createGain();const comp=ctx.createDynamicsCompressor();out.connect(comp);comp.connect(ctx.destination);volume();
   buf=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate);
   let d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
   space=ctx.createConvolver();send=ctx.createGain();send.gain.value=0;
   let ir=ctx.createBuffer(2,Math.floor(ctx.sampleRate*1.08),ctx.sampleRate);
   for(let i=0;i<2;i++){
    const tail=ir.getChannelData(i);
    for(let k=Math.floor(ctx.sampleRate*.024);k<tail.length;k++)tail[k]=(2*Math.random()-1)*Math.exp(-6*k/tail.length)
   }
   space.buffer=ir;send.connect(space);space.connect(out);
   let n=ctx.createBufferSource(),low=ctx.createBiquadFilter();wind=ctx.createGain();wind.gain.value=0;n.buffer=buf;n.loop=true;low.type='lowpass';low.frequency.value=530;
   n.connect(low);low.connect(wind);wind.connect(out);n.start();
   const drone=ctx.createOscillator();drone.type='triangle';drone.frequency.value=87;hum=ctx.createGain();hum.gain.value=0;drone.connect(hum);hum.connect(out);drone.start();
  }catch(e){ctx=null}
 }
 function ambience(active){if(wind){send.gain.setTargetAtTime(active&&settings.vault?.34:.035,ctx.currentTime,.1);wind.gain.setTargetAtTime(active?(settings.vault?.075:.165):0,ctx.currentTime,.2);hum.gain.setTargetAtTime(active?(settings.vault?.065:.028):0,ctx.currentTime,.16)}}
 function play(freq,end,amp,len,delay=0,type='sine',pan=0){
  if(!ctx||!settings.vol)return;
  if(type!=='noise'&&window.SFXEngine){window.SFXEngine.tone(ctx,out,freq,len,type,amp,end!==freq?end:0,delay,pan);return}
  let n=type==='noise'?ctx.createBufferSource():ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+delay;
  if(type==='noise'){
   n.buffer=buf;let b=ctx.createBiquadFilter();b.type='lowpass';b.frequency.setValueAtTime(freq,t);b.frequency.exponentialRampToValueAtTime(end,t+len);n.connect(b);b.connect(g);
  }else{
   n.type=type;n.frequency.setValueAtTime(freq,t);n.frequency.exponentialRampToValueAtTime(end,t+len);n.connect(g)
  }
  if(pan&&ctx.createStereoPanner){let p=ctx.createStereoPanner();p.pan.value=clamp(pan,-1,1);g.connect(p);p.connect(out);p.connect(send)}else {g.connect(out);g.connect(send)}
  g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(amp,t+.004);g.gain.exponentialRampToValueAtTime(.0001,t+len);
  n.start(t);n.stop(t+len+.01)
 }
 // Designed with the shared engine: every sound has a transient, a body and a tail. `a` is the pan
 // (or the alternate gun for 'shot', or win/lose for 'end').
 const N=(d,f,v,t='lowpass',q=.8,at=0,p=0)=>window.SFXEngine.noise(ctx,out,d,f,v,t,q,at,p);
 const T=(f,d,type,v,to=0,at=0,p=0)=>window.SFXEngine.tone(ctx,out,f,d,type,v,to,at,p);
 const fx=(id,a=0,level=1)=>{
  if(!ctx||!settings.vol)return;
  if(!window.SFXEngine)return;
  const r=.94+Math.random()*.12,vault=settings.vault;
  switch(id){
   case 'shot':{
    const alt=!!a;
    N(.02,7000,.5,'highpass',.7);                                   // crack
    N(alt?.2:.13,alt?1200:1700,.62,'lowpass',.8);                    // body
    T((alt?110:150)*r,alt?.22:.14,'sine',.55,alt?40:55);             // punch
    N(.012,alt?3000:4400,.16,'bandpass',4,.006);                     // bolt
    N(.012,5200,.08,'bandpass',4,.075);                              // casing
    T(5200*r,.05,'sine',.025,0,.12); T(6900*r,.04,'sine',.018,0,.16); // brass tinkle
    if(vault){N(.9,700,.12,'lowpass',.6,.03,.35);N(1.1,400,.1,'lowpass',.6,.07,-.4)} // metal corridor slap
    else N(alt?1.2:.85,480,.14,'lowpass',.6,.04);                   // echo off the peaks
    break}
   case 'zap':T(900*r,.3,'sawtooth',.08,140,0,a);T(1800*r,.18,'square',.03,300,0,a);N(.25,3400,.18,'bandpass',1.2,0,a);N(.04,6000,.12,'highpass',.7,0,a);break;
   case 'hit':T(1300,.05,'triangle',.12);N(.02,4300,.18,'bandpass',2.4);T(780,.12,'sine',.06,600,.02);break;
   case 'boom':window.SFXEngine.fx(ctx,out,'explosion',{v:1.4,pan:a});for(let i=0;i<6;i++)N(.05,1500+Math.random()*3000,.07,'bandpass',2,.2+i*.08+Math.random()*.05,a);break;
   case 'hurt':window.SFXEngine.fx(ctx,out,'punch',{v:1.3});T(200,.25,'sawtooth',.06,120,.02);N(.3,300,.12,'lowpass',.7,.03);break;
   case 'claw':{const v=clamp(level,0,1.2);
    N(.02,3200*r,.34*v,'bandpass',3,0,a);N(.05,1800*r,.2*v,'bandpass',2.4,.045,a);           // two talons strike the deck
    T(160*r,.22,'triangle',.22*v,48,0,a);N(.28,2600,.07*v,'bandpass',1.6,.07,a);              // weight, then the scrape
    if(vault)N(.6,700,.05*v,'lowpass',.6,.05,a);break}                                       // corridor tail
   case 'step':
    if(vault){const x=Math.abs(player.x),grate=Math.abs(x-2.51)<.26||x>4.8||player.height>.04;
     if(grate){T(105*r,.09,'sine',.3,55);N(.04,2400*r,.14,'bandpass',2.2);T(430*r,.2,'sine',.03,330,.02);N(.25,600,.05,'lowpass',.6,.03)} // metal grating ring
     else{N(.05,3800*r,.12,'bandpass',1.8);T(110*r,.08,'sine',.22,50);N(.18,520,.05,'lowpass',.7,.02)}}                               // boot on the concrete deck
    else{N(.08,2400*r,.14,'highpass',.7);N(.1,500*r,.22,'lowpass',.8,.01);N(.05,5200*r,.05,'bandpass',1.4,.04)}                        // snow crunch
    break;
   case 'click':N(.015,3600,.2,'bandpass',3);T(720,.05,'triangle',.06,520);break;
   case 'reload':N(.03,2400,.22,'bandpass',2.5);T(380,.05,'triangle',.07,260);N(.06,900,.08,'lowpass',.7,.02);break; // latch released
   case 'cellOut':N(.05,1600,.3,'bandpass',2);T(240*r,.06,'sine',.14,160);T(900,.32,'sine',.035,180,.02);N(.3,5200,.07,'highpass',.7,.03);if(vault)N(.5,600,.04,'lowpass',.6,.05);break; // cell pops, power winds down, vent hiss
   case 'cellIn':N(.14,2200*r,.1,'bandpass',1.6);T(180*r,.09,'triangle',.07,240);break;                                            // slide into the port
   case 'seat':N(.022,4200,.28,'bandpass',3);T(120*r,.1,'sine',.3,60);N(.03,3000,.2,'bandpass',3,.012);T(520,.04,'triangle',.06,400,.02);break; // slap, contacts lock
   case 'charge':T(260,.38,'sine',.06,1500);T(520,.32,'triangle',.025,2900,.03);N(.03,3000,.24,'bandpass',3,.13);T(700,.05,'triangle',.06,450,.13);T(1760,.07,'sine',.045,0,.33);T(2350,.07,'sine',.035,0,.41);break; // spin-up, latch, ready chirps
   case 'clink':{const v=clamp(level,.1,1);T(2900*r,.09,'sine',.05*v,2700,0,a);T(4400*r,.06,'sine',.03*v,0,0,a);N(.02,6000,.08*v,'bandpass',3,0,a);break}
   case 'wave':window.SFXEngine.fx(ctx,out,'chime',{notes:vault?[294,370,440]:[440,554,659],gap:.12,v:1.3});T(vault?73:110,1.1,'sawtooth',.05,0,.05);N(1.2,vault?300:900,.06,'lowpass',.6,.05);break;
   case 'end':if(a)window.SFXEngine.fx(ctx,out,'win',{v:1.4});else{window.SFXEngine.fx(ctx,out,'lose',{v:1.3});T(55,1.6,'sawtooth',.06,40,.5)}break;
   case 'hiss':N(.75,3000,.35,'bandpass',1.4,0,a);N(.5,7000,.12,'highpass',.7,0,a);T(300*r,.5,'sawtooth',.12,60,0,a);T(170*r,.6,'triangle',.14,55,.08,a);N(.6,500,.16,'lowpass',.8,.05,a);break;
  }
 };
 return {start,volume,ambience,fx};
})();
