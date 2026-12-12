export function roomBus(ctx,master){
 const send=ctx.createGain(),walls=ctx.createBiquadFilter(),ir=ctx.createConvolver(),wet=ctx.createGain(),cache=[];
 send.connect(walls).connect(ir).connect(wet).connect(master);
 function set(n){
  if(!cache[n]){
   const size=Math.floor(ctx.sampleRate*[.66,1.95,1.18,3.55,.42][n]),b=ctx.createBuffer(2,size,ctx.sampleRate);
   for(let c=0;c<2;c++){
    const p=b.getChannelData(c);
    for(let i=650;i<size;i++)p[i]=(Math.random()*2-1)*Math.exp(-6*i/size)*.14;
    for(let delay of [.018,.026,.037,.061])p[(ctx.sampleRate*delay*(1+n*.17+c*.06))|0]=.92;
   }cache[n]=b;
  }
  ir.buffer=cache[n];walls.frequency.value=[2740,5110,4150,6800,9000][n];wet.gain.value=[.18,.29,.245,.39,.06][n];
 }
 set(0);return {send,set};
}
