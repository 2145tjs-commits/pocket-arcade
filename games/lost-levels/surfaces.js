// Real scanned PBR maps (CC0, ambientCG and Poly Haven; see pbr/CREDITS.txt): relief, roughness, height and occlusion
// under the photographed Backrooms surfaces, and full scanned concrete for Level 1. c = color, n = normal (OpenGL),
// r = roughness, h = height, ao = ambient occlusion.
const PBR_SETS={wallpaper:['n','r','h'],carpet:['n','r','h','ao'],ceiling:['n','r','h','ao'],concrete:['c','n','r','h','ao'],floorConcrete:['c','n','r','h','ao'],metal:['c','n','r','h','ao'],tile:['c','n','r','h','ao'],
 rust:['c','n','r','h','ao'],rustCeil:['c','n','r','h','ao'],rustPlate:['c','n','r','h','ao'],officeWall:['c','n','r','h','ao']}; // Poly Haven scans: Pipe Dreams, the Poolrooms tile, office plaster
const loadImg=async url=>{const a=new Image();a.src=url;try{await a.decode();return a}catch{return null}};
export const plates=Promise.all([...['materials.png','hardware.png'].map(loadImg),(async()=>{
 const out={};await Promise.all(Object.entries(PBR_SETS).flatMap(([k,ms])=>ms.map(async m=>{const im=await loadImg('pbr/'+k+'_'+m+'.webp');if(im)(out[k]=out[k]||{})[m]=im})));return out;
})()]);
export function surfaceMaps(TX,[atlas,hardware,pbr={}],{cnv,tex,normalMap,ihash,software,size=1024}){ // size: 512 on phones and tablets, a quarter of the memory
 const draw=(img,n)=>{const c=cnv(n,n);c.getContext('2d').drawImage(img,0,0,n,n);return c};
 const gray=(img,n)=>{if(!img)return null;const d=draw(img,n).getContext('2d').getImageData(0,0,n,n).data,o=new Uint8Array(n*n);for(let i=0;i<o.length;i++)o[i]=d[i*4];return o};
 function part(image,i,n=608){
  const c=cnv(n,n),k=image.width/2;c.getContext('2d').drawImage(image,i%2*k+6,(i>>1)*k+6,k-12,k-12,0,0,n,n);return c;
 }
 function finish(name,c){
  const Q=pbr[name];
  if(Q?.c)c=draw(Q.c,size); // a fully scanned surface
  const s=c.width,g=c.getContext('2d'),id=g.getImageData(0,0,s,s),p=id.data,h=g.createImageData(s,s),m=new Uint8Array(p.length);
  const H=gray(Q?.h,s),RO=gray(Q?.r,s),AO=gray(Q?.ao,s);
  // the photo's brightness, with its large shapes (stains, print) taken out: only fine detail may become relief
  const lb=cnv(s,s),lg=lb.getContext('2d');lg.filter='blur('+Math.max(2,s/110)+'px)';lg.drawImage(c,0,0);const blur=lg.getImageData(0,0,s,s).data;
  const metal=['louver','cabinet','metal','grate','rust','rustCeil','rustPlate'].includes(name);
  for(let y=0,i=0;y<s;y++)for(let x=0;x<s;x++,i+=4){
   const grit=ihash(x,y,724)-.5;
   let a=1,r=.87,emboss=0;
   if(name==='ceiling'){
    let d=Math.min(x%256,255-x%256,y%256,255-y%256);a=d<1?.37:d<3?.78:d<5?.28:d<6?.65:1;emboss=d<4?32:0;
   }else if(name==='wallpaper'){
    let lift=Math.max(0,Math.sin(y*.037)+Math.cos(y*.015)-1.24)*8,dx=x%152;
    a=dx<1?.45:dx<2?1.2:dx<2+lift?.7+grit*.3:dx<4+lift?1.09:1;emboss=dx<2+lift?-30:dx<4+lift?32:0;
   }else if(name==='carpet'){
    const thread=ihash(x+(y%3===2?1:0),y/3,816)-.5;a=1+thread*.18+grit*.14;emboss=thread*54+grit*31;
    r=.98-.43*Math.max(0,Math.sin(x*.032+Math.cos(y*.065))+Math.cos(y*.021)-1.2);
   }else if(name==='concrete'){
    const d=Math.hypot(Math.abs(x%304-152)-126,Math.abs(y%304-152)-128);
    a=d<4?.25:d<6?1.13:Math.min(x%304,y%304)<2?.54:1;
    p[i]*=.82;p[i+1]*=.89;p[i+2]*=.98;
   }
   if(Q?.c){a=1;emboss=0} // scanned color is used as it is
   for(let k=0;k<3;k++)p[i+k]=p[i+k]*a+grit*(Q?.c?1:5);
   const l=.24*p[i]+.64*p[i+1]+.12*p[i+2],lo=.24*blur[i]+.64*blur[i+1]+.12*blur[i+2],detail=l-lo;
   const j=i>>2;
   let z=H?Math.min(255,Math.max(1,H[j]*.92+10+emboss*.4)):Math.min(255,Math.max(1,128+detail*.85+emboss+grit*6));
   h.data[i]=h.data[i+1]=h.data[i+2]=z;h.data[i+3]=255;
   m[i]=AO?AO[j]:Math.min(255,190+detail*.4+Math.min(0,emboss));
   m[i+1]=RO?RO[j]:Math.min(255,255*r+(128-l)*.23);m[i+2]=metal?Math.min(255,100+l):0;m[i+3]=z;
  }
  g.putImageData(id,0,0);TX[name]=tex(c);
  if(software)return;
  if(Q?.n)TX[name+'N']=tex(draw(Q.n,s),false); // the scanned normals
  else{let b=cnv(s,s);b.getContext('2d').putImageData(h,0,0);TX[name+'N']=tex(normalMap(b,name==='carpet'?1.9:1.18),false)}
  // Store height in alpha without canvas premultiplication.
  const raw=new Uint8Array(m.length);for(let y=0;y<s;y++)raw.set(m.subarray(y*s*4,(y+1)*s*4),(s-y-1)*s*4);
  TX[name].relief={raw,s};
 }
 if(atlas){
  finish('wallpaper',part(atlas,0));finish('carpet',part(atlas,1));
  let c=cnv(1024,1024),g=c.getContext('2d'),tile=part(atlas,2);
  for(let y=0;y<4;y++)for(let x=0;x<4;x++){
   g.save();g.translate(x*256+128,y*256+128);g.rotate(Math.floor(ihash(x,y,4)*4)*Math.PI/2);g.drawImage(tile,-128,-128,256,256);g.restore();
  }
  finish('ceiling',c);finish('concrete',part(atlas,3));
  for(let key of ['metal','floorConcrete']){
   const c=TX[key].image,g=c.getContext('2d');g.globalCompositeOperation='overlay';g.globalAlpha=.58;g.drawImage(part(atlas,3),0,0,c.width,c.height);g.globalAlpha=1;g.globalCompositeOperation='source-over';
   if(key==='metal')finish(key,c);
  }
 }
 if(pbr.tile?.c&&TX.tile)finish('tile',draw(pbr.tile.c,size)); // the Poolrooms: scanned white tile with real grout depth
 for(const k of ['rust','rustCeil','rustPlate','officeWall'])if(pbr[k]?.c)finish(k,null); // fully scanned Poly Haven surfaces replace the painted ones
 if(pbr.floorConcrete?.c&&!software){
  const Q=pbr.floorConcrete,n=size,col=draw(Q.c,n);TX.floorConcrete=tex(col);if(Q.n)TX.floorConcreteN=tex(draw(Q.n,n),false);
  if(Q.r&&TX.floorConcreteR?.image){const r=draw(Q.r,n),g=r.getContext('2d');g.globalCompositeOperation='multiply';g.drawImage(TX.floorConcreteR.image,0,0,n,n);TX.floorConcreteR=tex(r,false)}
  if(Q.ao)TX.floorConcreteAO=tex(draw(Q.ao,n),false);
 }
 if(hardware)['panel','louver','outlet','cabinet'].forEach((k,i)=>finish(k,part(hardware,i)));
 else TX.panel=TX.ceiling;
 const trim=cnv(512,512),ctx=trim.getContext('2d');
 for(let y=0;y<512;y++){ctx.fillStyle='hsl(35 25% '+(56+ihash(y,2,5)*18)+'%)';ctx.fillRect(0,y,512,1)}
 TX.trim=tex(trim);
}
