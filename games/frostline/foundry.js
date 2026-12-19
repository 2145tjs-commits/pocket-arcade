'use strict';
// F-07, the coolant vault. Room coordinates are in metres. The two ends of
// the service aisle have different light sources and share one continuous deck.
const patina=new Image();
const Vault=(()=>{
 const ink=0x192027, gun=0x42484b, trim=0x777c78, black=0x101619,
 cyan=0x9ffaff, red=0xff6639, white=0xefffff, brass=0xb58956;
 const sides=[-1,1],lights=[],props=[],boxes=[],randV=rng(712),reflection=transform();
 reflection[4]=-1;
 const ventilators=[];let blades,pendant,droplets,fixings;
 let shell,deck,details,rotary,med,original;
 function materials(){
  const noise=noiseField(512,3,8,.76),grain=noiseField(512,32,5,.73);
  function map(name,base,fn,strength=1){
   const c=fresh(512),g=c.getContext('2d',{willReadFrequently:true});
   rect(g,base,0,0,512,512);fn(g);
   for(let i=0;i<420;i++){
    const x=randV()*512,y=randV()*512,h=randV()*21;
    path(g,i%4?'#03070835':'#eefaff55',.2+randV()*1.1,x,y,x+h,y+randV()*5-2);
   }
   let img=g.getImageData(0,0,512,512),p=img.data;
   for(let j=0;j<noise.length;j++){
    const v=1+strength*(noise[j]*.38+grain[j]*.31+(randV()-.5)*.22);
    for(let i=0;i<3;i++)p[4*j+i]*=v;
   }
   g.putImageData(img,0,0);mat[name]=Screen.textureId(c)
  }
  function bolt(g,x,y,r=6){
   for(let [f,off,col] of [[1.35,1,'#d7dfdc'],[1.33,0,'#191b1d'],[.9,0,'#7e8682'],[.61,-1,'#181919']]){
    g.fillStyle=col;g.beginPath();g.arc(x,y+off,r*f,0,TAU);g.fill()
   }
  }
  function inset(g,x,y,w,h,b,col){
   for(let [off,c] of [[2,'#dce0d9'],[0,'#151c1e'],[-3,col]]){
    g.fillStyle=c;g.beginPath();g.moveTo(x+b,y+off);
    for(let [u,v] of [[w-b,0],[w,b],[w,h-b],[w-b,h],[b,h],[0,h-b],[0,b]])g.lineTo(x+u,y+v+off);
    g.closePath();g.fill()
   }
  }
  map('plating','#a4a7a3',g=>{
   for(let x of [11,501])for(let y of [11,501])bolt(g,x,y,4);
   for(let k=0;k<90;k++){
    const x=randV()*512,y=randV()*512;
    path(g,'#33261644',randV()*4,x,y,x+randV()*17,y+randV()*4);
   }
  },.65);
  map('drain','#0e1416',g=>{
   for(let i=0;i<=512;i+=32){
    rect(g,'#48494b',0,i,512,7);rect(g,'#dadac9',0,i,512,2);
    rect(g,'#5d615c',i,0,6,512);rect(g,'#ccc9ba',i,0,2,512)
   }
   for(let x of [0,492]){rect(g,'#898c85',x,0,20,512);for(let y=16;y<512;y+=96)bolt(g,x+10,y,5)}
  });
  map('gate','#434748',g=>{
   for(let j=0;j<8;j++)inset(g,7,j*64+6,498,55,10,'#737978');
   rect(g,'#22282a',40,130,432,251);
   stencil(g,'07',256,313,205,240,'#e0dfd6');
   stencil(g,'T R A N S I T    /    A I R L O C K',256,357,22,353);
   for(let x of [16,496])for(let j=0;j<8;j++)bolt(g,x,j*64+32)
  });
  map('unitNo','#8b9088',g=>{
    stencil(g,'F  /  07',256,305,164,455,'#10191c');stencil(g,'R E C O V E R Y',256,425,74,450,'#2a3638')
  },.85);
  // Separate UV charts for deck plate, machinery, painted alloys and tissue.
  function sample(name,q,filt,overlay){
   const c=fresh(512),ctx=c.getContext('2d'),r=patina.naturalWidth/2;
   ctx.filter=filt;ctx.drawImage(patina,(q%2)*r+3,(q>>1)*r+3,r-6,r-6,0,0,512,512);
   ctx.filter='none';overlay?.(ctx);mat[name]=Screen.textureId(c)
  }
  sample('bulk',1,'brightness(1.6) saturate(.68)');
  sample('deck',0,'brightness(1.2) contrast(1.15)',g=>{
   for(let x of [14,489])for(let y=42;y<480;y+=71)rect(g,'#2f322ded',x,y,9,24);
   stencil(g,'F 0 7',139,107,41,145,'#dad6c2a0');
   stencil(g,'MAX LOAD   /   02.5 T',142,127,13,148,'#dad6c2a0')
  });
  sample('scuffed',2,'brightness(1.45) contrast(1.32)',g=>{
   // Abrasion: bare metal at the shoulders of a gouge, oxide underneath.
   for(let j=0;j<1640;j++){
    const x=randV()*512,y=randV()*512,h=randV()**4*43+1,k=randV()*.65-.22,r=.24+randV()**4*1.9;
    path(g,'#100c0996',r+1,x,y,x+h*.31,y+k*h*.37,x+h,y+k*h);
    path(g,j%4?'#ede4c995':'#aa5739af',r,x,y-1,x+h*.31,y-1+k*h*.37,x+h,y-1+k*h)
   }
  });
  sample('chitin',3,'brightness(1.29) saturate(.36) contrast(1.07)',g=>{
   for(let j=0;j<160;j++){
    let x=randV()*512,y=randV()*512;
    for(let k=0;k<9;k++){
     const u=x+randV()*24-10,v=y+randV()*24;
     path(g,'#4d191854',3.3,x,y,u,v);path(g,'#e0b39e60',1.15,x-1,y,u-1,v);x=u;y=v
    }
   }
  });
  sample('mouth',3,'brightness(.78) contrast(1.22)');
  sample('bone',3,'brightness(1.63) saturate(.24) contrast(1.19)',g=>{
   rect(g,'#b6aba23d',0,0,512,512);
   for(let j=0;j<334;j++){
    const x=randV()*512;
    path(g,j%3===0?'#36190c2b':'#ece2b73e',.5+randV()*3,x,0,x+18,82,x+21,212,x-11,372,x,512)
   }
  });
  sample('crown',2,'saturate(.55)');
  map('ribbed','#878785',g=>{
   for(let j=0;j<512;j+=16){
    rect(g,'#3d4042',0,j,512,7);rect(g,'#cececb',0,j+7,512,3)
   }
  },.45);
  map('suede','#9c9e9f',g=>{
   for(let x=-512;x<512;x+=5){
    path(g,'#545750a9',1.7,x,0,x+512,512);path(g,'#e9eddeaa',1,x+512,0,x,512)
   }
   for(let j of [11,496])for(let y=0;y<512;y+=13)rect(g,'#d8d2b3',j,y,2,9)
  },.57);
  function patch(name,id,base,ink){
   sample(name,2,'saturate(.32)',g=>{
    rect(g,base,0,0,512,512);
    g.strokeStyle=ink;g.lineWidth=8;g.strokeRect(14,25,484,462);
    stencil(g,id,256,304,245,421,ink);
    for(let i=0;i<64;i++)rect(g,ink,80+i*5.6,349,1+3*randV(),46);
    stencil(g,'D E E P    R E C O V E R Y',256,452,31,390,ink)
    for(let k=0;k<600;k++)rect(g,'#110e0d77',randV()*512,randV()*512,3,11*randV())
   })
  }
  sample('helmID',2,'brightness(1.45) contrast(1.32)',g=>{
   stencil(g,'09',249,366,303,371,'#2c241fd6');
   for(let j=0;j<340;j++)rect(g,'#8477628a',randV()*512,randV()*512,randV()*28,randV()*7)
  });
  patch('suitID','C4','#171f21dd','#b8cbc4');
  patch('armID','R–09','#222526ec','#bcbfb4');
  patch('pumpID','O₂ / 98','#14231fdd','#7ebdaa');
  // Packed bead coverage and signed tangent slopes. Seam-wrapped spherical caps.
  map('dew','#008080',g=>{
   const a=g.getImageData(0,0,512,512),p=a.data;
   for(let j=0;j<6300;j++){
    let x=randV()*512,y=randV()*512,r=.43+Math.pow(randV(),7)*2.93,f=1+randV()*.61;
    for(let u=floor(x-r);u<=x+r;u++)for(let v=floor(y-r*f);v<=y+r*f;v++){
     const dx=(u-x)/r,dy=(v-y)/(r*f),q=1-dx*dx-dy*dy;
     if(q>0){
      const k=((u&511)+512*(v&511))*4;
      p[k]=255*sqrt(q);p[k+1]=128+dx*124;p[k+2]=128+dy*124
     }
    }
   }
   g.putImageData(a,0,0)
  },0);
  map('wetness','#808080',g=>{
   let a=g.createImageData(512,512);
   for(let j=0;j<512*512;j++){
    a.data.set([128+noise[j]*218,128+grain[j]*146,128+grain[j]*120,255],j*4)
   }
   g.putImageData(a,0,0)
  },.06);
  map('warning','#312d25',g=>{
   for(let j=-512;j<=512;j+=188)path(g,'#deae5b',58,j,0,j+512,512)
  },1.2);
  map('bay','#3b4141',g=>{
   rect(g,'#171c1d',11,21,490,473);stencil(g,'F 07',119,277,218,196,'#bbbfc0');
   stencil(g,'CAUTION',357,191,98,227,'#dfba7d');
   stencil(g,'R E A C T O R    L I N E',362,272,48,222);
   rect(g,'#a19a7e',32,311,432,8);
   stencil(g,'H I G H     P R E S S U R E    /    1 8 0    B A R',241,404,38,431)
  })

  for(let [name,text,label] of [['intake','F–07   /   COOLANT','ISOLATION  LOCK   •   02'],['outflow','P–12   /   PURGE','MANUAL  OVERRIDE']])map(name,'#1d282a',g=>{
   rect(g,'#d19d4f',4,14,12,484);
   stencil(g,text,265,275,267,454,'#dfdfda');
   stencil(g,label,268,439,96,432,'#e7b96b');
   for(let x of [32,493])for(let y of [26,481])bolt(g,x,y,6)
  },.81);
  map('dial','#c6c6b8',g=>{
   g.translate(256,256);
   for(let j=-12;j<=12;j++){
    g.save();g.rotate(j*.192);rect(g,j>6?'#982912':'#0f1416',-6,-213,12,j%4?32:68);g.restore()
   }
   g.rotate(.81);rect(g,'#832620',-8,-167,16,194);bolt(g,0,0,17);g.resetTransform()
  });
  mat.lumen=Screen.textureId(freshLamp());
  function freshLamp(){const c=fresh(512);rect(c.getContext('2d'),'white',0,0,512,512);return c}
 }
 function strip(s,x,y,z,w,h,d,c,r=.7){
  s.box(x,y,z,w,h,d,c,'lumen',1,1,true);
  if(r)lights.push({...point(s.m,x,y,z),c,r})
 }
 function wire(s,points,w,col=black){
  for(let j=1;j<points.length;j++)s.beam(points[j-1],points[j],w,col)
 }
 function make(){
  materials();original=colliders.slice();
  const s=new Shape('vault'),f=new Shape('vault'),d=new Shape('vault');
  function tile(x,z,w,l,c,tex,repeat=1){
   f.quad([x-w/2,0,z+l/2],[x+w/2,0,z+l/2],[x+w/2,0,z-l/2],[x-w/2,0,z-l/2],c,tex,repeat,1,[0,1,0],true)
  }
  for(let j=-6;j<6;j++){
   const z=3*j+1.5;
   tile(0,z,4.5,3,0x8b9393,'deck',2);
   for(let i of sides){
    tile(i*2.51,z,.52,3,0x666b6b,'drain');
    tile(i*3.77,z,2,3,0x858983,'deck');
    tile(i*5.37,z,1.2,3,0x655f58,'drain');
    tile(i*6.65,z,1.36,3,0x6a6862,'deck');
    s.box(i*4.48,.018,z,.23,.04,1.31,ink);
    strip(s,i*4.48,.043,z,.072,.017,.97,white,.36);
    s.box(i*2.15,.008,z,.027,.012,2.78,brass);
   }
  }
  s.box(0,10.15,0,15,.32,36,0x303436,'bulk',5,10);
  for(let side of sides){
   boxes.push({x:side*6.5,w:.55,h:12,z:0,l:18.9},{x:0,w:8,h:12,z:side*18,l:.38});
   s.at(transform(0,0,side*18,side===1?0:Math.PI),()=>{
    s.box(0,5,.11,15,10,.32,0xbeb9b4,'bulk',6,3);
    s.bevel(0,2.65,-.17,6.4,5.6,.46,.8,trim,'plating');
    s.bevel(0,2.53,-.45,5.92,5.26,.29,.74,ink);
    s.plane(0,2.28,-.61,4.53,4.56,0x939694,'gate');
    s.box(0,2.1,-.62,.05,4.2,.04,black);
    s.bevel(0,4.87,-.797,3.92,.45,.26,.085,0x777f7f,'bulk');
    s.plane(0,4.868,-.943,1.84,.344,0xbab9ac,'bay');
    for(let i of sides){
     s.bevel(i*2.76,2.55,-.682,.404,3.25,.124,.162,gun,'scuffed');
     for(let j=0;j<4;j++)s.box(i*2.75,1.54+j*.62,-.802,.244,.032,.08,trim);
     for(let j=0;j<3;j++)strip(s,i*(1.1+.221*j),4.88,-.948,.147,.045,.036,0xffbf75,.29);
     s.bevel(i*.385,1.52,-.634,.741,.781,.067,.17,gun,'plating');
     s.bevel(i*.385,1.52,-.675,.632,.683,.039,.15,black,'scuffed')
    }
    for(let i of sides){
     s.beam([i*3,3.95,-.79],[i*1.98,5.11,-.79],.24,trim);
     strip(s,i*2.74,2.52,-.75,.105,2.41,.086,white,1.42);
     for(let y of [1.34,1.51,1.68])strip(s,i*.39,y,-.703,.38,.052,.05,red,y<1.5?.73:0);
     s.box(i*4.6,2.6,-.44,1.23,5.2,.66,trim,'bulk',1,2);
     for(let j=0;j<4;j++)strip(s,i*(.48+j*.49),5.16,-.64,.32,.068,.05,cyan,.35)
    }
    for(let j=-5;j<=5;j++){
     s.box(j*1.15,7.34,-.48,.65,3.55,.68,gun,'bulk');
     for(let k=0;k<4;k++)strip(s,j*1.15,6.31+k*.82,-.84,.094,.54,.05,cyan,k===0?.82:0)
    }
   });
   for(let j=0;j<6;j++){
    let z=-15+j*6,hot=z<0,lamp=hot?red:cyan;
    const at=transform(side*7,0,z,side*Math.PI/2);
    s.at(at,()=>{
     s.box(0,5,.14,6,10,.3,0xb2b5ad,'bulk',3,3);
     for(let y of [1.3,4.6,7.87]){
      s.box(0,y,-.2,6,.33,.48,ink);
      s.box(0,y+.18,-.22,6,.064,.51,trim);
      if(!hot&&y<6)for(let x of [-2,-.65,.65,2])strip(s,x,y,-.46,1.15,.047,.04,cyan,.33)
     }
     for(let x of [-2.7,2.7]){
      s.box(x,4.64,-.39,.47,9.35,.7,0x705853,'scuffed',1,4);
      s.beam([x,5.62,-.61],[x,7.63,-2.28],.44,gun);
      for(let y of [1.04,3.05,6.25])s.box(x,y,-.41,.63,.28,.82,trim)
     }
     for(let x of [-1.8,1.8]){
      s.box(x,2.95,-.33,.62,2.82,.25,ink);
      for(let k=0;k<3;k++)strip(s,x,3.29+k*.349,-.49,.093,.294,.06,hot?0xffbf75:cyan,k===1?.94:0)
     }
     s.box(0,.4,-.79,5.98,.73,.36,gun,'drain',4,1);
     for(let x of [-2.84,0,2.84])s.box(x,.61,-1,.12,1.22,.12,gun);
     for(let y of [.83,1.18])s.at(transform(0,y,-1,Math.PI*.5),()=>s.tube(0,0,0,.039,6,0x8d908a,10,0,'scuffed'));
     for(let x of [-2.2,2.2])strip(s,x,.385,-1.017,.191,.51,.03,lamp,1.31)
    });
    d.at(at,()=>{
     for(let k=-1;k<=1;k++){
      d.vertical(k*.43,3.37,-.37,.189,6.74,hot?0x694236:0x515553,8);
      for(let y of [.87,2.59,4.94])d.vertical(k*.43,y,-.37,.21,.115,trim,8);
      wire(d,Array.from({length:10},(_,q)=>[q*.6-2.6,6.88+.2*k-1.34*sin(q*Math.PI/9),-1.29+.13*k]),.082,k===0?0x6c3e2c:ink)
     }
     for(let y of [.87,1.13])d.box(.5,y,-.66,4.2,.14,.18,gun);
     d.box(0,1.57,-.74,1.63,.43,.05,black);
     d.plane(0,1.57,-.779,1.49,.32,0xcac6ba,'unitNo');
    });
   }
   for(let k=0;k<4;k++)s.box(side*(3.82+k*.33),8.65+k*.17,0,.26,.3,36,gun,'plating',1,9);
   
  }
  for(let z=-15;z<=15;z+=6){
   s.box(0,7.67,z,13.8,.48,.58,gun,'bulk',7,1);
   for(let i of sides){
    s.beam([i*5.85,4.96,z],[i*3.38,7.69,z],.42,gun);
    s.box(i*2.95,7.22,z,1.25,.54,2.6,black);
    for(let k=-2;k<=2;k++){
      if(z!==-9||i===1)strip(s,i*2.95,6.94,z+k*.47,.68,.044,.17,white,k===0?1.31:0);
      d.box(i*2.95,6.887,z+k*.47,.91,.088,.052,ink);
      for(let m of sides)d.box(i*2.95+m*.383,6.914,z+k*.47,.054,.075,.367,trim)
    }
    strip(s,i*4.8,6.91,z,.91,.062,.089,z<0?red:cyan,.56);
   }
  }
  // Cast pipe elbows, union clamps, draped cables, deck conduits and handrails.
  function conduit(s,nodes,r,c,tex='scuffed',count=10){
   let old,ax;
   for(let j=0;j<nodes.length;j++){
    let [x,y,z]=nodes[j],a=nodes[max(0,j-1)],b=nodes[min(j+1,nodes.length-1)],u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2],len=hypot(u,v,w)||1;
    u/=len;v/=len;w/=len;
    if(!ax)ax=abs(w)<.88?[0,0,1]:[1,0,0];
    let dot=ax[0]*u+ax[1]*v+ax[2]*w;
    ax=[ax[0]-dot*u,ax[1]-dot*v,ax[2]-dot*w];let h=hypot(...ax)||1;ax=ax.map(q=>q/h);
    const ay=[v*ax[2]-w*ax[1],w*ax[0]-u*ax[2],u*ax[1]-v*ax[0]];
    const ring=Array.from({length:count},(_,k)=>nodes[j].map((p,m)=>p+r*(ax[m]*cos(k*TAU/count)+ay[m]*sin(k*TAU/count))));
    if(old)for(let k=0;k<count;k++){let l=(k+1)%count;s.quad(old[k],old[l],ring[l],ring[k],c,tex,1/count,.26,null,false,k/count,.26*j)}
    old=ring
   }
  }
  for(let i of sides){
   for(let j=0;j<6;j++){
    const z=-15+6*j;
    d.at(transform(6.85*i,0,z,i*Math.PI/2),()=>{
     // Feed an inset set of hot radiator fins behind the handrail.
     for(let a of sides){
      for(let u=0;u<(j%2===0&&a>0?3:1);u++){
       const x=a*(.57+u*.181);
       d.box(x,1.21,-.612,.143,1.24,.17,0x442e28,'scuffed');
       strip(d,x,1.24,-.702,.047,1.08,.029,j<3?0xff6639:cyan,u===1?1.38:0);
       for(let y of [.83,1.57])d.box(x,y,-.73,.145,.089,.071,ink)
      }
      // Long service pipes with flanged couplings.
      conduit(d,[[a*2.62,.103,-.429],[a*2.62,1.53,-.779],[a*2.537,2.15,-.821],[a*2.29,2.56,-.8],[a*2.18,2.818,-.73],[a*2.18,5.41,-.73]],.079,0x874d38,'scuffed',12);
      for(let y of [2.94,3.28,4.13])d.vertical(a*2.18,y,-.729,.104,.06,0x918573,12,0,'scuffed')
     }
     // Deep return hoses feed smaller instrument pipes.
     for(let a of [-1,1]){
      const x=a*1.19,r=j%3===0?.224:.164;
      const curve=Array.from({length:8},(_,k)=>[x,.88+.43*(1-cos(k*.224)),-.75+.43*sin(k*.224)]);
      conduit(d,[[x,.88,-.88],...curve,[x,2.3,-.32],[x,3.79,-.32],[x,5.54,-.32]],r,a===1?0x7b5942:0x62605b,'scuffed',14);
      for(let h of [1.54,3.16,3.26,4.32]){
       d.vertical(x,h,-.32,r+.032,.069,0x736c5c,14,0,'scuffed');
       d.vertical(x,h-.045,-.32,r+.013,.031,0x262625,14)
      }
     }
     for(let k=0;k<5;k++)conduit(d,Array.from({length:19},(_,p)=>{
      let t=p/18;return [-3+t*6,5.88+k*.127-(2.18+.28*sin(k+2.35*j))*sin(t*Math.PI),-.79-.227*sin(t*Math.PI)-.032*k]
     }),.024+k*.006,k===2?0x80513f:0x303535,'ribbed',7);
     d.bevel(-1.85,1.25,-.926,.776,1.08,.37,.082,0xa7a596,'bulk');
     d.box(-1.85,1.41,-1.13,.52,.45,.071,0x373d41,'plating');
     d.plane(-1.85,1.41,-1.17,.458,.372,0xdfded2,'bay');
     for(let k=0;k<3;k++)strip(d,-2.016+k*.16,1.06,-1.13,.073,.024,.034,k===0?0xffb069:0xc7e5d9,0);
     for(let k=0;k<2;k++)conduit(d,[[-1.93+k*.12,.75,-1.053],[-1.92+k*.12,.34,-1.17],[-1.84+k*.12,.203,-1.327],[-1.66+k*.12,.077,-1.49],[-.74,.041,-1.61-k*.11],[1,.04,-1.71-k*.09],[2.5,.076,-1.44],[2.62,.58,-.91]],.028,0x402725,'ribbed',7);
     for(let a of [-1,1]){
      conduit(d,[[a*.007,.75,-.9],[a*.18,.96,-.9],[a*.51,1.08,-.9],[a*.86,1.08,-.9],[a*1.3,.779,-.9]],.044,0x777269);
      if(j%2===0||a===1)d.plane(a*1.78,2.874,-.524,1.35,.48,0xc9cabc,'bay')
     }
    });
    if(j===0||j===1&&i===1||j===3||j===5){
     for(let n=0;n<4;n++){
      const u=n*.071;
      conduit(d,[[5.78*i,.64,z+1.93+u],[5.53*i,.224,z+1.74+u],[5.33*i,.081,z+1.54+u],[4.91*i,.047,z+1.33+u],[(4.07-u)*i,.039,z+.97+u*.4],[(3.67-u)*i,.04,z+.46],[(3.63-u)*i,.041,z-.043-u],[(3.81-u)*i,.05,z-.544-u],[4.43*i,.049,z-.848-u],[5.37*i,.091,z-.772-u],[5.92*i,.478,z-.904-u]],.028,n===1?0x3c3632:0x974331,'ribbed',9)
     }
    }
    d.box(4.74*i,.011,z,.154,.013,2.97,0xe0bb72,'warning',1,4);
    d.box(2.234*i,.012,z,.058,.021,2.98,0x8c8a80,'scuffed');
    for(let k=0;k<3;k++)d.box(4.437*i,.026,z+.74+.073*k,.307,.029,.027,0x96876c);
    for(let k of [-1,1])d.box(3.02*i,.012,z+k*1.274,.36,.02,.18,0x87867d,'vent')
   }
  }

  // Split isolation doors, buffer springs, jamb locks and the upper service bridge.
  for(const side of sides)s.at(transform(0,0,side*18,side===1?0:Math.PI),()=>{
   for(const i of sides){
    for(let k=0;k<5;k++){
     const y=.49+.835*k;
     s.bevel(i*1.178,y,-.68,2.227,.817,.142,.101,k%2?0x748283:0x89918a,'scuffed');
     s.bevel(i*1.06,y,-.759,1.85,.632,.061,.104,k===3?0x797e76:0x687578,'scuffed');
     for(let u of [.28,1.82])s.tube(i*u,y,-.799,.051,.048,0xb1aa9b,6,0,'scuffed');
     if(k!==1){
      s.box(i*.975,y-.221,-.807,1.066,.031,.023,ink);
      for(let u=0;u<4;u++)s.box(i*(1.38+.056*u),y+.056,-.805,.025,.154,.024,gun)
     }
     s.box(i*2.137,y,-.771,.148,.72,.051,brass,'warning',1,3);
    }
    s.bevel(i*.376,1.57,-.854,.75,.98,.194,.142,0x8e8f85,'scuffed');
    s.bevel(i*.376,1.57,-.946,.659,.85,.08,.142,ink,'plating');
    for(let j=-1;j<=1;j++)for(let k of sides){
     s.at(transform(i*(.363+.112*k),1.54+.167*j,-1,0,0,i*k*.441),()=>strip(s,0,0,0,.258,.056,.036,0xff3419,.21))
    }
    s.box(i*2.81,2.54,-.893,.55,3.31,.397,ink,'plating');
    for(let k=0;k<6;k++){
     s.bevel(i*2.81,1.21+k*.522,-1.125,.425,.487,.161,.052,trim,'scuffed');
     strip(s,i*2.81,1.21+k*.522,-1.224,.205,.38,.036,white,k%2?.67:0);
    }
    s.vertical(3.46*i,2.86,-.84,.257,5.73,0x857f72,20,0,'scuffed');
    for(let k=0;k<7;k++)s.vertical(3.46*i,.49+.718*k,-.84,.314,.14,k===3?brass:gun,20,0,'ribbed');
    for(let y of [.55,2.64,4.51])s.beam([i*3.49,y,-.8],[i*4.46,y+.34,-.93],.154,gun);
    s.beam([i*3.91,3.8,-1.49],[i*2.12,5.52,-1.49],.25,0x99704a,'scuffed');
    for(let x of [2.29,2.95,3.63,4.34])strip(s,i*x,5.32,-1.95,.55,.065,.055,0xffc37d,.26);
    s.bevel(i*4.67,3.3,-.944,1.65,1.46,.35,.19,ink,'plating');
    s.tube(i*4.67,3.3,-1.26,.715,.302,trim,32,.604,'scuffed');
    s.tube(i*4.67,3.3,-1.18,.627,.072,black,24);
    ventilators.push(transform(i*4.67,3.3,side*16.71,side===1?0:Math.PI));
    for(let j=-4;j<=4;j++)s.box(i*4.67,3.3+.139*j,-1.46,1.263*sqrt(1-j*j*.049),.037,.056,gun);
   }
   s.box(0,5.54,-1.24,12.6,.22,1.66,gun,'drain',10,2);
   s.box(0,5.36,-1.91,12.6,.32,.15,trim,'scuffed',8);
   s.bevel(0,5.025,-2.06,3.85,.85,.25,.089,gun,'bulk');
   s.plane(0,5.02,-2.197,3.62,.749,0xf6f6ef,side===1?'intake':'outflow');
   for(let j=-6;j<=6;j++)s.box(j,6.12,-1.96,.057,1.05,.075,brass);
   for(let y of [5.81,6.19,6.64])s.box(0,y,-1.96,12.19,.067,.073,brass,'scuffed',8);
   for(let j=-7;j<=7;j++)s.beam([.78*j,5.5,-1.8],[.78*j+.4,5.07,-.43],.119,gun);
   for(let j=0;j<4;j++)conduit(s,Array.from({length:21},(_,k)=>[k*.458-4.58,8.7+j*.172-(2.09+.3*sin(j))*sin(k*Math.PI/20),-1.344-j*.121]),.042,black,'ribbed',7)
  });
  const turbine=new Shape('vault');
  for(let j=0;j<13;j++)turbine.at(transform(0,0,0,0,0,j*TAU/13),()=>{
   turbine.at(transform(.335,0,0,0,.531,.28),()=>turbine.bevel(0,0,0,.51,.137,.048,.037,0x9a9183,'scuffed'))
  });
  turbine.tube(0,0,-.076,.166,.18,gun,18);turbine.tube(0,0,-.169,.096,.024,brass,8);
  blades=turbine.finish();
  function compressor(x,z,w,l,h){
   const turn=l>w;
   s.at(transform(x,0,z,turn?Math.PI*.5:0,0,0,h/1.38),()=>{
    let W=max(w,l)*1.38/h,L=min(w,l)*1.38/h;
    s.bevel(0,.132,0,W,.264,L,.082,gun,'bulk');
    s.bevel(0,.627,0,W-.11,.91,L-.156,.116,0x737a78,'vent');
    s.bevel(0,1.265,0,W-.075,.194,L,.078,0xa89c7e,'scuffed');
    for(let i of sides){
     s.at(transform(0,0,i*L*.5,i<0?0:Math.PI),()=>{
      const u=.53-W*.5+.097;
      s.tube(u,.713,.058,.526,.153,black,28,0,'drain');
      for(let [r,c,b] of [[.566,0x9b8666,.507],[.446,gun,.357],[.331,trim,.295],[.135,gun,0]])s.tube(u,.713,-.058,r,.163,c,24,b,'scuffed');
      for(let j=0;j<12;j++){
       let a=j*TAU/12;
       s.tube(u+sin(a)*.534,.713+cos(a)*.534,-.148,.025,.052,0xaaa89b,6);
       s.at(transform(u,.713,-.087,0,0,a),()=>s.box(.246,0,0,.449,.034,.048,trim))
      }
      for(let j=0;j<4;j++){
       let a=u+.626+j*.12;
       s.vertical(a,.679,0,.056,.8,j===2?0xb46744:0x8f9690,10,0,'scuffed');
       for(let y of [.387,.923])s.vertical(a,y,0,.063,.089,gun)
      }
      for(let k=0;k<3;k++)conduit(s,[[u+.735+k*.04,.957,-.082],[u+.763+k*.055,1.127,-.088],[u+.916+k*.055,1.182,-.11],[W*.5-.35,1.177,-.068]],.029,k===0?brass:gun,'ribbed',7);
      let a=W*.5-.356;
      s.bevel(a,.749,0,.585,.917,.236,.062,0xc2bfb2,'scuffed');
      s.tube(a,.898,-.135,.194,.107,ink,22);
      s.plane(a,.898,-.198,.311,.311,0xe2e3d4,'dial');
      for(let j of [-1,0,1])strip(s,a+j*.137,.509,-.132,.082,.055,.044,j===0?red:0x84f0d7,j===0?.21:0);
      s.box(0,.176,-.025,W*.84,.088,.059,0xbea777,'warning',5,1)
     });
     for(let k of sides)s.bevel(i*(W*.5-.057),.725,k*(L*.5-.08),.147,1.294,.156,.042,trim,'scuffed')
    }
    if(z>5&&x>0)for(let j of [-1,1]){
     s.bevel(j*.52,.753,0,.258,.74,L+.095,.043,0x84725b,'scuffed');
     for(let k=0;k<6;k++)s.box(j*.52,.459+.105*k,-L*.5-.062,.217,.049,.062,gun);
     s.box(j*.52,1.195,-L*.5-.06,.221,.094,.036,0xc8bda4,'warning')
    }
    s.box(0,1.369,0,W*.86,.032,L*.817,gun,'drain',2);
    for(let i=-2;i<=2;i++)s.box(i*W*.156,1.389,0,.048,.047,L*.76,trim);
   })
  }
  // The feeder harness is pinned to a rail at the top. Its free end swings
  // away from the suit as the operator passes under it.
  const lead=new Shape('vault');
  for(let k of sides){
   conduit(lead,[[0,0,0],[k*.047,-.42,.032],[k*.062,-.93,.086],[k*.021,-1.52,.053],[k*.066,-2.16,.063],[.046,-2.361,0]],.029,k===1?0x874324:black,'ribbed',8)
  }
  lead.vertical(.046,-2.39,0,.074,.192,trim);lead.vertical(.046,-2.48,0,.055,.097,black);
  pendant=lead.finish();

  const rotor=new Shape('vault');
  for(let j=0;j<36;j++){
   const a=j*TAU/36;
   const m=transform(4.18*sin(a),0,4.18*cos(a),a);
   rotor.at(m,()=>{
    rotor.box(0,0,0,.75,.52,.54,trim,'bulk');
    rotor.box(0,-.286,0,.52,.066,.19,cyan,'lumen',1,1,true)
   });
   s.at(transform(4.84*sin(a),6.14,5+4.84*cos(a),a),()=>{
    s.box(0,0,0,.87,.49,.59,gun);
    strip(s,0,-.248,0,.86,.06,.094,cyan,j%3===0?1.52:0);
    if(j%3===0){s.vertical(0,7.95-6.14,0,.139,3.6,gun,8);strip(s,0,.061,-.31,.38,.15,.07,white,0)}
   })
  }
  for(let [x,z,w,l,h] of [[-4,-8,2.74,1.52,1.22],[4.7,-10,1.98,2.9,1.4],[-4.56,3,2.36,3.24,1.46],[3.71,6.51,2.84,1.5,1.1],[-2.24,12,2.4,1.71,1.38]]){
   boxes.push({x,z,w:w/2,l:l/2,h});props.push({x,z,w,l});
   if(z>0||x>0){compressor(x,z,w,l,h);continue}
   s.bevel(x,h/2,z,w,h,l,.16,0x979885,'bulk');
   for(let i of sides){
    s.box(x+i*w*.415,h/2,z,.13,h+.04,l+.08,gun);
    for(let k of sides){
     s.box(x,h*.76,z+i*(l*.5+.044),w*.89,.065,.04,ink);
     if(k===1)strip(s,x+k*w*.31,h*.76,z+i*(l*.5+.066),.143,.029,.013,z<0?red:cyan,.24)
    }
   }
   s.box(x,h+.01,z,w*.66,.045,l*.78,gun,'drain');
   for(let i of sides){
    d.box(x,h-.12,z+i*(l*.5+.013),w*.73,.091,.053,0xd0b998,'warning',4,1);
    d.box(x+i*w*.49,h*.51,z,.094,h*.92,l*.98,0x6e7269,'scuffed');
    for(let q of sides){
     d.bevel(x+i*w*.395,h*.5,z+q*l*.456,.201,h+.077,.191,.039,0x847f73,'scuffed')
    }
   }
  }
  if(Screen.gpu){
   const b=new Shape('vault'),drops=new Shape('vault'),mounts=[],leaks=[];
   b.vertical(0,0,0,.03,.016,0x797367,6,0,'scuffed');b.vertical(0,.008,0,.013,.004,ink,6);
   for(let side of sides){
    for(let x of [2.201,2.808,4.693])for(let j=0;j<48;j++)mounts.push([side*x,.014,j*.75-17.625]);
    for(let j=0;j<15;j++)leaks.push([side*4.95,-1-j*.038,side>0?7.5:-4.5]);
    const z=side>0?7.5:-4.5;
    conduit(s,[[side*6.79,5.83,z],[side*5.43,5.83,z],[side*5.14,5.74,z],[side*4.98,5.56,z],[side*4.95,5.27,z],[side*4.95,4.18,z]],.128,trim);
    s.vertical(side*4.95,4.22,z,.17,.15,gun,14,.092,'scuffed')
   }
   drops.vertical(0,0,0,.006,.089,0x8dbac7,5,0,'lumen');
   droplets=Screen.instances(drops.finish(),leaks);fixings=Screen.instances(b.finish(),mounts)
  }
  rotary=rotor.finish();shell=Screen.gpu?Screen.partition(s.a,5):s.finish();deck=f.finish();details=Screen.gpu?Screen.partition(d.a,5):d.finish();
  let m=new Shape('vault');
  m.bevel(0,.145,0,.664,.29,.456,.057,gun,'bulk');
  m.bevel(0,.27,0,.665,.064,.457,.029,trim,'scuffed');
  m.bevel(0,.32,0,.614,.067,.439,.024,gun,'plating');
  for(let i of sides){
   for(let j of sides){
    m.bevel(i*.262,.172,j*.201,.081,.336,.089,.023,ink,'scuffed');
    m.box(i*.262,.202,j*.244,.066,.079,.01,brass)
   }
   m.box(i*.167,.318,0,.043,.087,.454,black);
   m.box(i*.15,.213,-.238,.055,.102,.025,trim)
  }
  for(let k=0;k<4;k++)m.at(transform(0,0,0,k*Math.PI/2),()=>{
   for(let j of [0,1])m.box(0,.155,k%2?.336:.232,j?.039:.144,j?.144:.039,.012,cyan,'lumen',1,1,true)
  });med=m.finish()
 }
 function set(active){colliders.splice(0,colliders.length,...(active?boxes:original))}
 function room(m=unit){
  Screen.draw(shell,m);
  if(Screen.gpu&&m===unit&&settings.quality>1){
   Screen.draw(fixings);
   if(ArcQuality.particles)Screen.draw(droplets)
  }
  if(m===unit&&settings.quality>0)Screen.draw(details);
  if(settings.quality>0){
   for(const t of ventilators)Screen.draw(blades,multiply(m,multiply(t,transform(0,0,0,0,0,elapsed*(t[9]<0?-1.2:2.01)))));
   for(let [x,z] of [[3.01,9],[-2.73,-3],[3.74,-9],[-3.89,15]]){
    const near=1/(1+((player.x-x)**2+(player.z-z)**2)*.62);
    Screen.draw(pendant,multiply(m,transform(x,6.86,z,0,.106*sin(elapsed*1.15+x)+near*.31,.061*cos(elapsed*1.43+z)+.26*near*sin(elapsed*5))))
   }
  }
  Screen.draw(rotary,multiply(m,transform(0,6.13,5,elapsed*.12)));
  for(let b of packs)if(!b.gone)Screen.draw(med,multiply(m,transform(b.x,.01,b.z,.31)))
 }
 return {make,set,lights,props,room,reflection,floor(){Screen.layer(1);Screen.draw(deck);Screen.layer(0)}}
})();
