// Textures are generated once per detail level and repeat in world coordinates.
window.StudioArt=(()=>{
 const tiles=new Map(),q=()=>ArcQuality.q;
 function surface(g,id,x,y,w,h){
  const key=id+q();let c=tiles.get(key);
  if(!c){
   c=document.createElement('canvas');c.width=c.height=256;
   const b=c.getContext('2d');let seed=104;
   const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
   for(let i=0;i<1300+q()*2550;i++){
    let a=rand()*256,d=rand()*256;
    b.strokeStyle=rand()>.54?'rgba(255,253,224,.13)':'rgba(2,11,26,.19)';
    b.lineWidth=.5+rand()*.8;b.beginPath();b.moveTo(a,d);
    if(id==='sand'&&i%27===0){b.ellipse(a,d,1+rand()*2,rand()*1.6,0,0,7)}
    else if(id==='ice'&&i%55===0)b.bezierCurveTo(a+18,d-12,a+23,d-31,a+21,d-46);
    else if(id==='oak')b.lineTo(a+rand(),d+rand()*25);
    else if(id==='grass')b.lineTo(a+rand()*2-1,d-rand()*4);
    else b.lineTo(a+rand()*1.75,d+rand());
    b.stroke();
   }
   tiles.set(key,c)
  }
  g.save();g.fillStyle=g.createPattern(c,'repeat');g.fillRect(x,y,w,h);g.restore()
 }
 function pool(g,x,y,w,h,color){
  g.save();g.translate(x,y);g.scale(w,h);const a=g.createRadialGradient(0,0,0,0,0,1);
  a.addColorStop(0,color);a.addColorStop(1,'transparent');g.fillStyle=a;g.fillRect(-1,-1,2,2);g.restore()
 }
 function beam(g,x,y,r,clr){
   g.save();g.translate(x,y);const a=g.createLinearGradient(0,0,r,0);a.addColorStop(0,clr);a.addColorStop(1,'transparent');
   g.fillStyle=a;g.beginPath();g.moveTo(0,-2);g.lineTo(r,-r*.31);g.lineTo(r,r*.31);g.lineTo(0,2);g.fill();g.restore()
 }
 function polished(g,x,y,w,h){
   g.save();let a=g.createLinearGradient(x,y,x+w*.38,y+h);
   for(const [n,c] of [[0,'#fffffa52'],[.34,'#fff8dc0d'],[.5,'#fffffe2a'],[.57,'#ffffff09'],[1,'#070b275e']])a.addColorStop(n,c);
   g.fillStyle=a;g.fillRect(x,y,w,h);g.restore()
 }
 return {surface,pool,beam,polished,q}
})();
