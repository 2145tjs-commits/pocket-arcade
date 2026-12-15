'use strict';
const mat={},rand=rng(7238),colliders=[],lamps=[],skyImg=new Image(),atlasImg=new Image(),finishImg=new Image();
let slush;
const palette={white:0xf1f1e9,silver:0xb5c0c8,charcoal:0x30373d,ink:0x151c23,steel:0x677582,flame:0xff5721,ice:0xf7fbff,teal:0x345a68};
function noiseField(n,base,octaves,fall=.55){
 const a=new Float32Array(n*n);
 for(let grid=base,amp=1;grid<=n&&octaves--;grid*=2,amp*=fall){
  const samples=Float32Array.from({length:grid*grid},()=>rand()-.5);
  for(let y=0;y<n;y++){
   const v=y*grid/n,iy=floor(v),b=iy*grid,c=(iy+1)%grid*grid,ty=(v-iy)**2*(3-2*(v-iy));
   for(let x=0;x<n;x++){
    const u=x*grid/n,ix=floor(u),j=(ix+1)%grid,tx=(u-ix)**2*(3-2*(u-ix));
    a[y*n+x]+=amp*mix(mix(samples[b+ix],samples[b+j],tx),mix(samples[c+ix],samples[c+j],tx),ty);
   }
  }
 }
 return a;
}
function rect(g,col,x,y,w,h){g.fillStyle=col;g.fillRect(x,y,w,h)}
function path(g,col,w,...coords){
 g.strokeStyle=col;g.lineWidth=w;g.beginPath();for(let j=0;j<coords.length;j+=2)g.lineTo(coords[j],coords[j+1]);g.stroke()
}
function stencil(g,str,x,y,height,width,col='#f7f6ec'){
 g.save();g.translate(x,y);g.textAlign='center';g.fillStyle=col;g.font='700 '+height+'px Barlow, sans-serif';g.fillText(str,0,0,width);g.restore();
}
function buildMaps(){
 const f=noiseField(512,4,8,.78);
 function photo(img,i,name,filter='none'){
  const c=fresh(512),g=c.getContext('2d'),h=img.naturalHeight/2;
  g.filter=filter;g.drawImage(img,(i%2)*h+2,(i>>1)*h+2,h-4,h-4,0,0,512,512);
  g.filter='none';
  if(['freight','freightBlue','depot','hull','supply'].includes(name)){
   const weather=rng(104+name.length);
   for(let j=0;j<680;j++){
    const x=weather()*512,y=weather()*512;
    if(j<90)path(g,'#4d1e0d33',weather()*3,x,y,x-.7,y+weather()*46);
    else path(g,j%2?'#ecf4ff53':'#2d1b133f',.55+weather(),x,y,x+weather()*8,y-weather()*3);
   }
   for(let j=0;j<512;j++){
    const extent=5+f[j]*7+weather()*3;
    rect(g,'#ebf6ff96',j,0,1,extent);
    rect(g,'#a8c5db60',j,extent,1,weather()*7);
   }
  }
  mat[name]=Screen.textureId(c);return c;
 }
 photo(atlasImg,0,'freight');
 photo(atlasImg,0,'freightBlue','hue-rotate(184deg) saturate(.49) brightness(.78)');
 photo(atlasImg,1,'supply','brightness(1.2)');
 slush=photo(atlasImg,2,'slush');
 photo(atlasImg,3,'depot');
 photo(finishImg,0,'carbon','contrast(1.2) brightness(1.22)');
 photo(finishImg,1,'device','brightness(1.38)');
 photo(finishImg,2,'nylon','brightness(1.25)');
 photo(finishImg,3,'hull');
 photo(finishImg,3,'shell','grayscale(1) contrast(1.15)');
 function surface(name,bg,paint,grit=1){
  const c=fresh(512),g=c.getContext('2d');
  rect(g,bg,0,0,512,512);paint?.(g);
  if(grit){
   const img=g.getImageData(0,0,512,512),a=img.data;
   for(let i=0;i<f.length;i++){
    const x=i%512,y=i>>9,n=f[i],edge=min(x,y,511-x,511-y);
    let b=(n*25+(rand()-.5)*24-abs(f[x])*12)*grit;
    if(edge<3&&n+rand()>.6)b+=52;
    if(edge<14)b-=(14-edge)*1.7;
    if(rand()<.005)b-=95;
    for(let j=0;j<3;j++)a[4*i+j]+=b;
   }
   g.putImageData(img,0,0);
   for(let i=0;i<140*grit;i++){
    const x=rand()*512,y=rand()*512;
    path(g,rand()<.5?'#080b103d':'#ffffff58',rand()*1.7,x,y,x+rand()*18,y-rand()*12);
   }
  }
  mat[name]=Screen.textureId(c);
 }
 surface('plain','#fff',null,0);
 surface('metal','#e7eaeb',null,.72);
 surface('grit','#d0d2d2',null,1.8);
 surface('cloth','#c1c2ba',g=>{
  for(let i=-512;i<512;i+=7){path(g,'#2427276b',2,i,0,i+512,512);path(g,'#11181833',1,512-i,0,-i,512)}
  for(let i=0;i<512;i+=56){rect(g,'#11131539',0,i,512,2);rect(g,'#11131539',i,0,2,512)}
 });
 surface('panel','#dfe4e4',g=>{
  for(let x=0;x<512;x+=64){
   rect(g,'#abb1b4',x,0,13,512);rect(g,'#74838a',x+1,0,3,512);
   rect(g,'#fff',x+13,0,4,512);rect(g,'#b7bdbe',x+57,0,7,512);
   for(let y of [18,256,489])rect(g,'#606367',x+6,y,4,4);
  }
  for(let i=0;i<32;i++)rect(g,'#48352713',rand()*512,0,rand()*11,rand()*256);
 });
 surface('vent','#37424b',g=>{
  for(let i=0;i<512;i+=32){rect(g,'#151d22',0,i,512,14);rect(g,'#95a3ac',0,i+14,512,5);rect(g,'#67737d',0,i+19,512,6)}
 });
 surface('glass','#48647a',g=>{
  const grad=g.createLinearGradient(0,0,0,512);grad.addColorStop(0,'#121c21');grad.addColorStop(.48,'#395669');grad.addColorStop(.5,'#263840');grad.addColorStop(1,'#10171f');rect(g,grad,0,0,512,512);
  for(let x=0;x<512;x+=128){rect(g,'#0e191d',x,0,9,512);rect(g,'#83929b',x+9,0,3,512);if(rand()<.9)rect(g,'#fcd09e',x+23,100,70,12)}
 },.18);
 surface('hazard','#fda630',g=>{for(let i=-512;i<=512;i+=128)path(g,'#202931',47,i,0,i+512,512)});
 surface('hangar','#c04f25',g=>{
  for(let y=0;y<512;y+=64){rect(g,'#2f3941',0,y,512,3);rect(g,'#ffae70',0,y+3,512,2)}
  for(let i=0;i<2;i++){
   let x=i*256;path(g,'#5a2c21aa',8,x,0,x+256,512);path(g,'#5a2c21aa',8,x,512,x+256,0);
   rect(g,'#181f25',x,0,6,512);rect(g,'#da773c',x+6,0,6,512);
   for(let j=0;j<3;j++){rect(g,'#20292e',x+24+j*75,265,60,39);rect(g,'#526a70',x+28+j*75,269,52,10)}
  }
  rect(g,'#383d3d',0,482,512,30);
 });
 for(let [name,mark,sub] of [['relay','07','NORTH   /   RELAY'],['cargo','N▲','FROST   LOGISTICS'],['lab','B4','POWER   /   UNIT'],['arm','K-24','V O L T    /   0 7'],['arc','P-6','A R C    /    0 7']]){
  surface(name,'#253440',g=>{
   rect(g,'#fa5a24',0,0,28,512);stencil(g,mark,266,336,345,403);stencil(g,sub,266,415,52,390);
   rect(g,'#ccccbb',75,454,360,3);
   for(let i=0;i<4;i++)rect(g,'#f2e4d2',64+(i%2)*394,i>1?484:18,8,8);
  },1.25);
 }
 surface('case','#e3e8e5',g=>{
  rect(g,'#ce472b',180,53,152,406);rect(g,'#ce472b',54,179,404,154);
 });
 surface('serial','#e2e5de',g=>{
  for(let i=0;i<94;i++)rect(g,'#232729',25+5*i,56,rand()*5,245);
  stencil(g,'0574   612-A',256,442,132,454,'#1b2227');
 });
 surface('snow','#f6f9ff',g=>{
  let img=g.getImageData(0,0,512,512);
  for(let i=0;i<f.length;i++){
   let shade=clamp(224+f[i]*21+(f[i]-f[(i+2)%f.length])*81+rand()*15,110,250);
   img.data[4*i]=shade;img.data[4*i+1]=shade+4;img.data[4*i+2]=shade+8;
  }g.putImageData(img,0,0);
 },0);
}
// Meshes are compiled once into one interleaved buffer per moving part.
class Shape{
 constructor(style='world'){this.a=[];this.m=unit;this.style=style}
 at(m,draw){const old=this.m;this.m=multiply(old,m);draw();this.m=old}
 quad(A,B,C,D,col,tex='metal',rx=1,ry=1,normal=null,emissive=false,ox=0,oy=0){
  let m=this.m;
  let a=point(m,...A),b=point(m,...B),c=point(m,...C),d=point(m,...D);
  let r=(col>>16)/255,g=(col>>8&255)/255,k=(col&255)/255;
  if(!emissive){
   let x,y,z;
   if(normal){[x,y,z]=normal;const t=m[0]*x+m[3]*y+m[6]*z,u=m[1]*x+m[4]*y+m[7]*z;z=m[2]*x+m[5]*y+m[8]*z;x=t;y=u}
   else{
    const bx=b.x-a.x,by=b.y-a.y,bz=b.z-a.z,dx=d.x-a.x,dy=d.y-a.y,dz=d.z-a.z;
    x=by*dz-bz*dy;y=bz*dx-bx*dz;z=bx*dy-by*dx;
   }
   let l=hypot(x,y,z)||1;x/=l;y/=l;z/=l;
   if(this.style==='suit'||this.style==='vault'){
    if(!Screen.gpu){
    // Bake broad area lights and narrow strip-light highlights into the
    // facet response. Both backends share this pass, including software.
    const suit=this.style==='suit',rim=Math.pow(max(0,-.66*x+.732*y-.167*z),24),
          edge=Math.pow(max(0,.83*x+.46*y-.32*z),24),
          top=Math.pow(max(0,.183*x+.707*y-.682*z),32),
          fill=.39+.32*y+.18*max(0,-z)+.09*abs(x),
          warm=suit?.54:clamp(-a.z*.16,0,1),side=suit?1:clamp((abs(a.x)-2)*.29,0,1),
          light=(warm*.76+.24)*max(0,.25-y*.46+x*.37)*side,
          shine=(rim*.44+top*.51+edge*.28)*(tex==='cloth'?.24:1);
    r=r*(fill*.87+light*.8)+shine*.94+edge*warm*.29;
    g=g*(fill+light*.15)+shine*1.08;
    k=k*(fill*1.04+light*.09)+shine*1.12;
    if(!suit){r*=.62;g*=.62;k*=.62;}
    }
   }else{
   const model=this.style!=='world';
   let sun=max(0,.49*x+.39*y+.78*z),amb=.6+.24*y;
   if(model){sun=max(0,.45*x+.8*y+.22*z);amb=.72+.22*y}
   const spec=model?Math.pow(max(0,-.43*x+.64*y-.63*z),14)*.38+Math.pow(max(0,.88*x+.4*y+.24*z),18)*.25:0;
   const ao=model?1:clamp(.77+(a.y+c.y)*.12,.69,1);
   r=(r*(amb+sun*.9)+spec)*ao;g=(g*(amb*1.06+sun*.62)+spec)*ao;k=(k*(amb*1.24+sun*.36)+spec*1.06)*ao;
   }
  }
  if(this.style==='gear'&&tex==='metal'&&col!==palette.flame){
   tex='carbon';let w=clamp(((col>>8)&255)/56,.34,2.45);
   r*=4.38;g*=4.54;k*=4.88;
   r=min(r,2.55);g=min(g,2.65);k=min(k,2.77)
  }
  if(this.style==='gear'&&tex==='cloth'){tex='nylon';r*=3.25;g*=3.45;k*=4.55}
  let id=typeof tex==='number'?tex:mat[tex];
  const put=(p,u,v)=>this.a.push(p.x,p.y,p.z,ox+u*rx,oy+v*ry,r,g,k,id);
  put(a,0,0);put(b,1,0);put(c,1,1);put(a,0,0);put(c,1,1);put(d,0,1);
 }
 box(x,y,z,w,h,l,col,tex='metal',rx=1,ry=1,em=false){
  const a=x-w/2,b=x+w/2,c=y-h/2,d=y+h/2,e=z-l/2,f=z+l/2;
  const face=(A,B,C,D,n)=>this.quad(A,B,C,D,col,tex,rx,ry,n,em);
  face([a,d,e],[b,d,e],[b,c,e],[a,c,e],[0,0,-1]);face([b,d,f],[a,d,f],[a,c,f],[b,c,f],[0,0,1]);
  face([a,d,f],[a,d,e],[a,c,e],[a,c,f],[-1,0,0]);face([b,d,e],[b,d,f],[b,c,f],[b,c,e],[1,0,0]);
  face([a,d,f],[b,d,f],[b,d,e],[a,d,e],[0,1,0]);face([a,c,e],[b,c,e],[b,c,f],[a,c,f],[0,-1,0]);
 }
 plane(x,y,z,w,h,col,tex='metal',rx=1,ry=1,em=false){
  this.quad([x-w/2,y+h/2,z],[x+w/2,y+h/2,z],[x+w/2,y-h/2,z],[x-w/2,y-h/2,z],col,tex,rx,ry,[0,0,-1],em);
 }
 // Chamfered profile along the forward axis, optionally with an open center.
 bevel(x,y,z,w,h,l,b,col,tex='metal',hole=0){
  const profile=(t,f)=>{
   let W=w/2-t,H=h/2-t,r=min(b,W,H);
   return [[-W+r,H],[W-r,H],[W,H-r],[W,-H+r],[W-r,-H],[-W+r,-H],[-W,-H+r],[-W,H-r]].map(([u,v])=>[x+u,y+v,z+f*l/2]);
  };
  this.loft(profile(0,-1),profile(0,1),hole?profile(hole,-1):null,hole?profile(hole,1):null,col,tex);
 }
 tube(x,y,z,r,l,col,n=12,inner=0,tex='metal',scale=1){
  let ring=(R,q)=>Array.from({length:n},(_,i)=>[x+R*sin(TAU*i/n),y+R*scale*cos(TAU*i/n),z+l*q/2]);
  this.loft(ring(r,-1),ring(r,1),inner?ring(inner,-1):null,inner?ring(inner,1):null,col,tex);
 }
 loft(A,B,C,D,col,tex){
  let n=A.length;
  if(!C){
   const center=pts=>[0,1,2].map(j=>pts.reduce((s,v)=>s+v[j],0)/n);
   C=Array(n).fill(center(A));D=Array(n).fill(center(B));
  }
  for(let i=0;i<n;i++){
   const j=(i+1)%n;
   this.quad(A[i],B[i],B[j],A[j],col,tex);
   this.quad(A[i],A[j],C[j],C[i],col,tex,1,1,[0,0,-1]);
   this.quad(B[j],B[i],D[i],D[j],col,tex,1,1,[0,0,1]);
   if(C[i]!==C[j])this.quad(C[j],D[j],D[i],C[i],col,tex);
  }
 }
 vertical(x,y,z,r,h,c,n=10,inner=0,tex='metal'){this.at(transform(x,y,z,0,Math.PI/2),()=>this.tube(0,0,0,r,h,c,n,inner,tex))}
 beam(a,b,w,col,tex='metal'){
  let dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
  this.at(transform((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,atan2(dx,dz),atan2(dy,hypot(dx,dz))),()=>this.box(0,0,0,w,w,hypot(dx,dy,dz),col,tex));
 }
 finish(){return Screen.prepare(this.a)}
}
function solid(x,z,w,l,h){colliders.push({x,z,w:w/2,l:l/2,h})}
function light(s,x,y,z,w=.55,c=0xffbb77){
 let p=point(s.m,x,y,z);lamps.push({...p,w,c});
 s.box(x,y,z,w,.105,.11,0xffecd2,'plain',1,1,true)
}
function buildFloor(){
 const c=fresh(2048),g=c.getContext('2d'),f=noiseField(2048,8,9,.69),img=g.createImageData(2048,2048),a=img.data;
 for(let y=0;y<2048;y++)for(let x=0;x<2048;x++){
  let i=y*2048+x,n=f[i],b=(n-f[(i+2049)%f.length])*315,t=rand();
  const v=clamp(220+n*41+b+32*(t-.5)-(n<-.28?(-n-.28)*125:0),80,249);
  a[4*i]=v-3;a[4*i+1]=v+3;a[4*i+2]=v+9;a[4*i+3]=255;
 }
 const wet=fresh(2048),wctx=wet.getContext('2d');
 for(let j=0;j<5;j++)for(let i=0;i<5;i++){
  wctx.save();wctx.translate((i+(i&1))*410,(j+(j&1))*410);wctx.scale(i%2?-1:1,j%2?-1:1);
  wctx.drawImage(slush,0,0,410,410);wctx.restore();
 }
 const soil=wctx.getImageData(0,0,2048,2048).data;
 for(let i=0;i<f.length;i++){
  const x=(i%2048-1024)/32,z=(1024-(i>>11))/32;
  let n=f[i],route=max(0,1-abs(x-2*sin(.21*z))*.12),mask=clamp(.45+route*.54-n*1.6,0,1),glint=clamp(1-Math.abs(x+z*.17-2)*.11,0,1);
  let grey=(soil[4*i+1]-128)*1.25+122;
  a[4*i]=mix(a[4*i]*.83,grey*.83,mask)+glint*14;
  a[4*i+1]=mix(a[4*i+1]*.86,grey*.93,mask)+glint*10;
  a[4*i+2]=mix(a[4*i+2]*.94,grey*1.05,mask);
 }
 g.putImageData(img,0,0);g.save();g.translate(1024,1024);g.scale(32,-32);
 // Worn landing zone markings and truck tracks embedded in the snow.
 g.beginPath();g.arc(0,0,5.15,0,TAU);g.strokeStyle='#625b4566';g.lineWidth=.32;g.stroke();
 path(g,'#404b524d',.6,-1.45,-2,-1.45,2);path(g,'#404b524d',.6,1.45,-2,1.45,2);path(g,'#404b524d',.6,-1.45,0,1.45,0);
 for(let r of [-.27,1.3]){
  g.save();g.rotate(r);g.translate(r<0?2:-5,0);
  for(let x of [-1,1]){
   rect(g,'#42526919',x-.24,-30,.48,60);
   for(let y=-30;y<30;y+=.16){
    path(g,'rgba(43,56,68,'+rand()*.21+')',.074,x-.18,y,x,y+.09,x+.18,y);
    rect(g,'#fff7',x+.24,y,.08,.2);
   }
  }
  g.restore();
 }
 for(let i=0;i<4500;i++){
  g.beginPath();g.ellipse(rand()*54-27,rand()*54-27,.012+rand()**4*.44,.01+rand()**6*.13,rand(),0,TAU);g.fillStyle=rand()<.4?'#f9fdff4f':'#1c2d4214';g.fill();
 }
 for(const b of colliders){
  const {x,z,w,l,h}=b;
  g.save();g.translate(x,z);g.beginPath();
  const ox=-h*1.48,oz=-h*2.1;
  for(let [u,v] of [[-w+ox,-l+oz],[w+ox,-l+oz],[w,-l],[w,l],[-w,l],[-w+ox,l+oz]])g.lineTo(u,v);
  g.closePath();g.fillStyle='#0d234e75';g.shadowColor='#122e4a48';g.shadowBlur=13;g.fill();
  g.shadowColor='#04182fc9';g.shadowBlur=25;rect(g,'#17213390',-w,-l,2*w,2*l);
  g.shadowBlur=6;rect(g,'#14214799',-w,-l,2*w,2*l);g.restore();
 }
 // Long lattice and deck shadows stretch across the wet yard.
 for(let x of [-18,-9,17.65,22]){
  const xx=x-4.9,zz=19-7*2.1;
  g.shadowColor='#0c24474d';g.shadowBlur=4;
  path(g,'#1420395c',.14,x,19,xx,zz);path(g,'#1420394a',1,xx-.7,zz,xx+.7,zz)
 }
 for(let i=-20;i<=20;i+=2.44)path(g,'#1c335740',.085,i,19.5,i-2.3,16.3);
 for(let z of [16.3,17.42])path(g,'#1c335748',.075,-21,z,21,z);
 g.restore();let s=new Shape();
 for(let y=0;y<4;y++)for(let x=0;x<4;x++){
  let t=fresh(512);t.getContext('2d').drawImage(c,-512*x,-512*y);
  const id=Screen.textureId(t),a=x*16-32,b=32-y*16;
  for(let u=0;u<8;u++)for(let v=0;v<8;v++){
   const count=Screen.gpu?4:2,step=2/count,corner=(x,z)=>[x,reliefHeight(x,z),z];
   for(let j=0;j<count;j++)for(let k=0;k<count;k++){
    let X=a+2*u+j*step,Z=b-2*v-k*step;
    let shade=clamp(1+2.15*(reliefHeight(X-.16,Z-.21)-reliefHeight(X+.16,Z+.21)),.78,1);
    s.quad(corner(X,Z),corner(X+step,Z),corner(X+step,Z-step),corner(X,Z-step),Math.round(255*shade)*65793,id,step/16-.00002,step/16-.00002,null,true,(X-a)/16,(b-Z)/16);
   }
  }
 }
 return s.finish();
}
