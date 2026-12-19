'use strict';
let terrain,buildings,skimmers,gear,aidMesh;
function createBase(){
 const s=new Shape(),{white,silver,charcoal,ink,steel,flame,ice,teal}=palette;
 const box=(...args)=>s.box(...args),beam=(...a)=>s.beam(...a);
 function roof(x,y,z,w,d){box(x,y,z,w,.16,d,charcoal);box(x,y+.12,z,w+.12,.12,d+.12,ice,'snow',2,2)}
 function hangar(x,z,angle,w,d,h,code,color){
  s.at(transform(x,0,z,angle),()=>{
   box(0,h/2,0,w,h,d,color,'panel',w/4,h/4);
   box(0,.58,0,w+.06,1.16,d+.06,steel,'grit',4,1);
   box(0,h-.46,0,w+.15,.36,d+.14,flame);
   roof(0,h,0,w+.46,d+.46);
   const f=-d/2;
   for(let j=0;j<24;j++){
    const x=w*(j/24-.48),drop=.09+.46*(.5+.5*sin(j*86))**3;
    box(x,h+.092-drop*.5,f-.268,.039,drop,.049,0xc2ddf7,'snow');
    box(x,h+.084-drop,f-.265,.018,drop*.48,.024,0xe1f1ff,'snow');
   }
   for(let j of [-1,1]){
    box(j*w*.465,h*.52,f-.23,.086,h*.94,.086,0x8c9ca7,'grit',1,4);
    for(let k=1;k<6;k++)box(j*w*.465,k*h/6,f-.23,.132,.058,.123,0x333c43);
   }
   s.plane(0,h*.49,f-.14,w,h*1.025,0xeef6ff,'depot',1,1,true);
   for(let i of [-1,1]){
    box(i*(w*.5-.096),h*.5,f-.17,.19,h,.32,steel,'grit');
    box(i*.263*w,.49,f-.39,.19,1,.2,0xe49934,'grit');
    box(i*.263*w,.81,f-.39,.21,.12,.21,charcoal);
    light(s,i*w*.322,h*.665,f-.23,.43);
    light(s,i*w*.28,h*.877,f-.23,.68);
   }
   light(s,0,h*.875,f-.23,.63);
   box(0,h+.2,f-.23,w,.18,.53,charcoal);box(0,h+.34,f-.24,w+.12,.12,.62,ice,'snow',3);
   for(let i=0;i<3;i++){
    const ox=w*.23-i*1.05;
    box(ox,h+.65,0,1,1,1.5,steel,'vent');roof(ox,h+1.15,0,1,1.5);
   }
   for(let x of [-w*.44,w*.44]){
    box(x,h+.96,0,.115,1.85,.11,ink);
    light(s,x,h+1.96,0,.18,0xff2200);
   }
   for(let i=0;i<=7;i++)box(w*(i/7-.5),h+.56,f+.38,.045,.98,.05,ink);
   for(let y of [h+.62,h+1.05])box(0,y,f+.38,w+.05,.05,.05,steel);
  });
 }
 hangar(-19,24,0,12,7,6.5,'relay',0x9ba9af);
 hangar(19,24,0,12,8,5,'lab',teal);
 hangar(-26,2,-Math.PI/2,16,8,5,'lab',teal);
 hangar(26,-5,Math.PI/2,17,8,6.4,'relay',0x9aa9b1);
 hangar(3,-24,Math.PI,18,9,5.8,'relay',0x83949f);
 function tower(x,z,h){
  for(let i=0;i<4;i++)s.at(transform(x,0,z,i*Math.PI/2),()=>{
   box(-.72,h/2,.72,.115,h,.115,steel);
   for(let k=0;k<h;k+=2){
    let c=k%6===0?flame:silver;
    box(0,k,.72,1.45,.065,.08,steel);
    beam([-.72,k,.72],[.72,k+2,.72],.07,c);beam([.72,k,.72],[-.72,k+2,.72],.07,c);
   }
  });
  box(x,h+.34,z,2,.3,2,steel);box(x,h+1,z,.14,3,.14,ink);light(s,x,h+2.6,z,.22,0xff2400);
  for(let i of [-1,1]){box(x+i*.97,h-1,z,.39,2.9,.29,white);box(x+i*.97,h-.9,z,.4,.41,.31,flame)}
 }
 tower(-25,-15,14);tower(18,-25,18);
 function dome(x,y,z,r){
  s.vertical(x,y-2,z,r*.68,2,charcoal,16);
  const v=(a,b)=>[x+r*cos(a)*cos(b),y+r*sin(b),z+r*sin(a)*cos(b)];
  for(let j=-3;j<5;j++)for(let i=0;i<18;i++){
   const a=i*TAU/18,b=j*TAU/20,da=TAU/18,db=TAU/20,A=v(a,b),B=v(a+da,b),C=v(a+da,b+db),D=v(a,b+db);
   s.quad(A,B,C,D,rand()>.4?white:0xd5dde1,'metal',1,1,[cos(a)*cos(b),sin(b),sin(a)*cos(b)]);
   beam(A,C,.048,steel);beam(A,B,.05,steel);
  }
 }
 dome(32,9,0,4);
 // Perimeter deck and cables
 for(let side=0;side<4;side++){
  let length=side%2?39:44,offset=side%2?22:19.5;
  s.at(transform(0,0,0,side*Math.PI/2),()=>{
   box(0,.26,offset,length,.52,.42,steel,'grit',8,1);box(0,.56,offset,length,.095,.5,ice,'snow',12,1);
   for(let i=0;i<=18;i++){
    const x=length*(i/18-.5);
    box(x,1,offset,.076,1.15,.076,steel);if(i%3===0)box(x,1.32,offset,.09,.32,.09,flame)
   }
   for(let y of [1,1.57])box(0,y,offset,length,.06,.07,y===1?charcoal:0xe8872a);
   for(let x of [-length*.41,length*.4]){
    box(x,3.7,offset,.158,7.4,.15,ink);box(x,6.93,offset,1.7,.88,.28,charcoal);
    for(let i=-1;i<=1;i++)for(let j=0;j<2;j++)light(s,x+i*.51,6.72+j*.4,offset-.18,.36);
   }
   for(let i=0;i<16;i++)for(let h of [7,7.28]){
    const p=t=>[length*(t*.81-.41),h-6*t*(1-t),offset];
    if(side!==0)beam(p(i/16),p((i+1)/16),.078,ink);
   }
  });
 }
 function cargo(x,z,turned,color,h=0){
  let w=6.5,d=2.6;
  solid(x,z,turned?d:w,turned?w:d,h+2.65);
  s.at(transform(x,h,z,turned?Math.PI/2:0),()=>{
   box(0,1.28,0,w,2.56,d,0xfafaff,(color===teal||color===0x526871)?'freightBlue':'freight');
   for(let i of [-1,1]){
    for(let j of [-1,1]){
     box(i*3.2,1.29,j*1.28,.14,2.58,.14,steel);
     box(0,1.3+j*1.22,i*1.3,w,.115,.13,charcoal);
     for(let y of [.18,2.36])box(i*3.18,y,j*1.28,.22,.26,.19,silver);
    }
    s.at(transform(i*3.26,0,0,-i*Math.PI/2),()=>{
     box(0,1.3,0,2.49,2.38,.07,white,(color===teal||color===0x526871)?'freightBlue':'freight');
     for(let u of [-.93,-.23,.23,.93]){
      box(u,1.29,-.075,.062,2.33,.068,silver);
      for(let y of [.48,1.13,2.06])box(u,y,-.083,.14,.11,.092,ink);
     }
     s.plane(.59,1.81,-.11,.46,.26,white,'serial');
    });
   }
   box(0,2.6,0,6.57,.11,2.7,ice,'snow',2);
  });
 }
 cargo(-10.2,-5,0,0xc35932);cargo(10,-5,1,teal);
 cargo(-12,8.6,1,teal);cargo(-12,8.6,1,0xb85427,2.65);cargo(10.1,10.5,0,0xdd5f2d);
 cargo(17,-13.6,0,0x72848d);cargo(-17,-13,0,0x526871);
 function crate(x,z,w,h){
  solid(x,z,w,1.48,h);
  if(x>0||z<0){
   s.at(transform(x,0,z),()=>{
    s.bevel(0,h*.49,0,w-.052,h*.98,1.38,.13,steel,'hull');
    for(let i of [-1,1]){
     s.at(transform(0,0,i*.7,i===1?Math.PI:0),()=>{
      s.bevel(0,h*.49,0,w*.92,h*.83,.065,.113,ink,'vent');
      for(let j of [-1,1]){
       s.tube(j*w*.255,h*.493,-.043,h*.391,.09,charcoal,24,.326*h);
       s.tube(j*w*.255,h*.493,-.087,h*.237,.049,steel,24,.173*h);
       for(let k=0;k<9;k++)s.at(transform(j*w*.255,h*.493,-.053,0,0,k*TAU/9),()=>box(0,.196*h,0,.036,.32*h,.048,silver));
       box(j*w*.474,h*.48,-.031,.094,h*.891,.093,flame)
      }
      box(0,h*.46,-.061,.34,.656,.084,teal,'device');
      light(s,0,h*.67,-.123,.088,0xff9746)
     })
    }
    box(0,h-.069,0,w,.12,1.46,silver);box(0,h,0,w+.012,.081,1.471,ice,'snow');
    for(let j=-11;j<11;j++){
     const r=.038+.017*sin(j*2.187);
     let y=h-.034;
     s.beam([j*w*.042,y,-.72],[j*w*.042,y-.056-.142*(1+cos(j*3.737)),-.74],r,ice,'snow')
    }
   });
   return
  }
  box(x,h/2,z,w,h,1.45,0xdce2ed,'supply',1,1,true);
  for(let a of [-1,1])s.at(transform(x+a*(w*.5+.002),0,z,-a*Math.PI/2),()=>{
    s.plane(0,h*.5,0,1.45,h,0xd3dfe5,'device',1,1,true);
  });
  for(let a of [-1,1]){
   box(x+w*.209*a,h+.014,z,.075*w,.046,1.45,0xa8b0ab,'nylon');
   for(let b of [-1,1]){
    box(x+w*.475*a,h*.5,z+.71*b,.035*w,h*.94,.055,silver,'carbon');
    box(x+w*.475*a,h-.068,z+.71*b,.055*w,.139,.068,silver,'device');
   }
  }
  box(x,h,z,w+.013,.035,1.454,silver,'snow');
 }
 for(let v of [[-4,-8,2.9,1.2],[5,-11,2.8,1.33],[-6,4,3,1.44],[5,3.2,2.7,1.05],[.6,12,3.2,1.5],[15,1,2.5,1.08],[-16,1,2.7,1.17],[-6,14,1.8,1.4]])crate(...v);
 // Uneven, wind-packed snow around the base of cover and along the parapet.
 function drift(x,z,r,depth,height){
  const points=[],slopes=[];
  for(let i=0;i<10;i++){
   let a=i*TAU/10,f=rand()*.37+.82;
   points.push([x+r*f*cos(a),-.016,z+depth*f*sin(a)]);
   slopes.push([x+.5*r*f*cos(a),height*(.64+.32*rand()),z+depth*.56*f*sin(a)]);
  }
  for(let j=0;j<10;j++){
   let k=(j+1)%10;
   const n=[.3*cos(j*TAU/10),1,.45*sin(j*TAU/10)];
   s.quad(points[j],points[k],slopes[k],slopes[j],0xdce7f7,'snow',1,1,n);
   s.quad(slopes[j],slopes[k],[x,height,z],[x,height,z],0xe7eaf0,'snow',1,1,n);
  }
 }
 for(const b of colliders){
  for(let j=0;j<5;j++)drift(b.x+(rand()-.5)*b.w*1.85,b.z+(j%2?-1:1)*(b.l-.09),.56+rand(),.3+rand()*.33,.072+rand()*.19)
 }
 for(let j=-21;j<=21;j+=1.5){
  drift(j,19.4,1.13+rand(),.8+rand(),.26+rand()*.53);drift(j,-19.5,1.27+rand(),.92+rand(),.25+rand()*.42);
 }
 // Cryogenic separation plant north of the playable snowfield.
 for(let i of [-1,1]){
  let x=8.72*i,h=i<0?11.3:8.4,z=i<0?23.9:24.8;
  s.at(transform(x,0,z),()=>{
   s.vertical(0,h*.5,0,3.02,h,0x939b9b,40,0,'hull');
   for(let k=0;k<6;k++){
    const r=3.12*sqrt(1-(k/6)**2);
    s.vertical(0,h+.118+.234*k,0,r,.26,k>1?ice:0xb1b8b5,32,0,k>1?'snow':'metal')
   }
   for(let j=0;j<5;j++)s.vertical(0,1.1+j*h*.198,0,3.11,j===3?.682:.124,j===3?0xc7602a:steel,40,2.98,'metal');
   for(let j=0;j<20;j++){
    s.at(transform(0,0,0,j*TAU/20),()=>{
     box(0,h-.09,3.47,.075,1.35,.075,flame);
     box(0,h-.811,3.24,1.112,.152,.68,steel,'vent');
     box(0,h-.699,3.24,1.116,.085,.63,ice,'snow');
     for(let y of [h+.51,h-.05])box(0,y,3.474,1.124,.06,.058,flame)
    })
   }
   for(let j=0;j<4;j++){
    let u=(j-1.5)*.48;
    s.vertical(u,h*.446,-3.19,.199,h*.882,j===1?0xa14a29:0x687783,12,0,'metal');
    for(let y=1;y<h*.9;y+=2)s.vertical(u,y,-3.19,.238,.17,silver,12)
   }
   for(let j=0;j<23;j++)box(i*1.41,h*j/23,-2.97,.68,.057,.071,ink);
   for(let a of [-1,1])box(i*1.41+a*.323,h*.5,-2.97,.081,h+.48,.085,flame);
   box(0,h*.55,-3.52,2.91,1.19,.14,charcoal);
   s.plane(0,h*.55,-3.601,2.78,1.09,white,i<0?'lab':'relay');
   for(let j=0;j<3;j++)light(s,j*.46-.46,h*.55+.729,-3.64,.23,0xffb041)
  });
  const height=h+4.66;
  s.vertical(x+i*3.35,height*.5,z+2,.864,height,silver,22);
  for(let j=0;j<5;j++)s.vertical(x+i*3.35,height-.63-j*.87,z+2,.89,.46,flame,22);
  light(s,x+i*3.35,height+.04,z+2,.24,0xff2400)
 }
 for(let i of [-1,1]){
  const x=i*6.47;
  box(x,3.58,20.07,.295,7.15,.27,steel);
  beam([x,4.5,20.07],[x-i*2.87,6.2,20.07],.246,charcoal)
 }
 for(let z of [19.97,21.246]){
  box(0,6.29,z,15,.247,.202,charcoal);
  for(let j=-6;j<=6;j++){box(j,6.95,z,.065,1.16,.077,flame);beam([j,6.32,z],[j+.71,7.48,z],.063,steel)}
  box(0,7.55,z,14.8,.073,.069,flame);
  box(0,7.62,z,14.83,.084,.122,ice,'snow');
 }
 for(let z of [20.36,20.89])s.at(transform(0,6.93,z,Math.PI/2),()=>{
  s.tube(0,0,0,.258,15,teal,16);
  for(let j=-6;j<=6;j+=2)s.tube(0,0,j,.302,.18,silver,16)
 });
 for(let j=0;j<3;j++)for(let k=0;k<26;k++){
  const span=t=>[-10+t*20,11.06-3.04*t-6.2*t*(1-t)-.131*j,20.04+j*.31];
  beam(span(k/26),span((k+1)/26),.049,ink)
 }
 buildings=Screen.gpu?Screen.partition(s.a,8):s.finish();terrain=buildFloor();
}
function makeDrone(type){
 const s=new Shape('drone'),{white,silver,charcoal,ink,steel,flame,ice}=palette;
 const plate=[white,0xff893b,0x82939d][type];
 s.bevel(0,0,0,.94,.49,.82,.13,charcoal);
 s.bevel(0,.155,.01,1.04,.32,.71,.1,plate,'hull');
 s.bevel(0,.286,0,.58,.15,.47,.05,steel);
 s.box(0,.334,.03,.3,.08,.25,ink);
 s.box(0,.158,.374,.574,.28,.04,white,'hull');
 for(let a of [-1,1]){
  s.beam([a*.31,-.21,.41],[a*.53,.1,.29],.094,steel,'hull');
  s.beam([a*.14,.21,.4],[a*.38,.23,.36],.05,ink);
  s.box(a*.31,-.115,.426,.079,.23,.18,silver,'device');
  s.beam([a*.29,.21,.26],[a*.43,.385,.11],.032,steel);
 }
 for(let j=0;j<16;j++)s.at(transform(0,-.104,.558,0,0,j*TAU/16),()=>{
  s.tube(0,.2,.017,.015,.027,silver,6);
  s.box(0,.248,0,.034,.055,.042,j%4?steel:flame)
 });
 for(let i of [-1,1]){
  for(let j=0;j<6;j++)s.bevel(i*.443,-.06+j*.045,.316,.149,.024,.188,.008,j%2?ink:steel);
  s.tube(i*.389,.142,.406,.068,.162,charcoal,16);
  s.tube(i*.389,.142,.489,.037,.019,0xffab47,12);
 }
 s.box(0,-.349,.17,.36,.085,.39,silver,'device');
 s.bevel(0,-.118,.346,.59,.45,.37,.12,ink);
 for(let [r,z,c] of [[.213,.54,steel],[.178,.56,ink],[.145,.58,0x9c2e1b],[.117,.6,0xff3307],[.082,.61,0xffbe61]])s.tube(0,-.104,z,r,.04,c,12);
 for(let i of [-1,1]){
  s.box(i*.32,.148,.372,.098,.255,.033,flame);
  s.box(i*.51,.05,.02,.101,.173,.4,ink,'vent');
  s.beam([i*.37,-.15,.16],[i*.5,-.39,.22],.057,charcoal);s.box(i*.51,-.39,.18,.096,.075,.37,steel);
  for(let j of [-1,1]){
   const x=i*.91,z=j*.52;
   s.beam([i*.24,0,j*.2],[x,.11,z],.177,steel);
   s.beam([i*.38,.07,j*.26],[x,.15,z],.093,plate);
   s.vertical(x,.07,z,.439,.154,ink,14,.358);
   s.vertical(x,.13,z,.45,.093,plate,18,.377,'hull');
   s.vertical(x,.171,z,.453,.019,silver,18,.41);
   for(let k of [-1,1])s.beam([i*.32,-.025,j*.27],[x+k*.236,.01,z],.034,ink);
   s.vertical(x,.15,z,.107,.183,charcoal,8);
   s.vertical(x,.106,z,.339,.018,0x57656a,11);
   for(let k=0;k<8;k++){
    const a=k*TAU/8;
    s.box(x+.416*sin(a),.185,z+.416*cos(a),.031,.024,.031,steel);
   }
   s.box(x,.136,z+j*.445,.125,.077,.031,flame);
  }
  if(type>0){
   s.bevel(i*.59,-.172,.01,.236,.245,.72,.044,plate);
   s.tube(i*.59,-.163,.396,.087,.115,ink,8);
  }
 }
 if(type===2){
  s.box(0,.36,0,.84,.17,.51,charcoal,'vent');
  for(let i of [-1,1])s.beam([i*.36,.25,0],[i*.46,.72,-.2],.027,ink);
 }
 return s.finish();
}
function makeGear(alt){
 const s=new Shape('gear'),{white,silver,charcoal,ink,steel,flame,ice}=palette;
 const dark=0x20282e,mid=0x475056,armor=alt?0x997d54:0x818b8e;
 // Coordinates are relative to the middle of the optic.
 // The support hand and the power cell are their own meshes (same coordinates) so the reload can move them.
 const hand=new Shape('gear'),cell=new Shape('gear'),spent=new Shape('gear');let cur=s;
 const body=(...a)=>cur.bevel(...a),box=(...a)=>cur.box(...a),tube=(...a)=>cur.tube(...a);
 body(0,-.134,.08,.115,.114,.455,.019,dark);
 body(0,-.123,.025,.128,.089,.291,.014,white,alt?'shell':'hull');
 body(0,-.131,-.087,.135,.089,.107,.02,charcoal);
 body(0,-.134,-.157,.105,.078,.076,.016,ink);
 body(0,-.143,-.24,.102,.104,.11,.021,mid);
 body(0,-.18,.077,.103,.096,.27,.01,ink);
 for(const [c,glow] of [[cell,0x8cefff],[spent,0x2b3438]]){ // the cell: same block as before; its top contacts (hidden when seated) glow when charged
  c.bevel(0,-.236,.16,.082,.143,.126,.012,silver,'device');
  c.box(0,-.162,.16,.05,.006,.09,glow,'device',1,1,glow!==0x2b3438);
  for(const k of [-1,1])c.box(.03*k,-.162,.16,.008,.008,.11,0x50585c,'device');
 }
 body(0,-.118,.353,.105,.111,.324,.019,alt?dark:mid);
 body(0,-.109,.505,.113,.1,.058,.015,armor);
 tube(0,-.114,.576,.035,.109,ink,12);
 tube(0,-.114,.646,.043,.1,mid,12);
 for(let i=0;i<5;i++)tube(0,-.114,.606+i*.017,.045,.008,ink,12);
 for(let side of [-1,1]){
  box(side*.063,-.128,.003,.009,.052,.16,dark);
  for(let j=0;j<9;j++)box(.054*side,-.113,.244+j*.028,.011,.037,.015,ink);
  for(let j=0;j<3;j++)box(side*.069,-.145,.011+j*.019,.004,.009,.011,j===0?flame:silver);
  s.at(transform(side*.071,-.12,-.008,-side*Math.PI/2),()=>s.plane(0,0,0,.072,.035,white,alt?'arc':'arm'));
  for(let y of [-.098,-.153])for(let z of [-.145,.077]){
   s.at(transform(side*.067,y,z,Math.PI/2),()=>tube(0,0,0,.007,.007,ink,6));
  }
 }
 box(0,-.064,.19,.065,.018,.586,ink);
 for(let i=0;i<29;i++)box(0,-.052,-.086+i*.02,.078,.011,.013,mid);
 body(0,-.052,0,.122,.032,.15,.006,ink);
 box(0,-.053,-.076,.071,.012,.004,ink);
 box(0,-.075,-.078,.104,.027,.009,silver,'device');
 box(0,-.106,-.149,.096,.042,.006,white,'device');
 for(let j of [-1,1]){
  box(j*.059,-.099,-.094,.024,.027,.116,white,'device');
  box(j*.045,-.08,-.151,.017,.014,.011,silver,'carbon');
  for(let k=0;k<6;k++)box(j*.048,-.081,-.143+k*.015,.018,.015,.004,ink);
 }
 for(let i=0;i<4;i++)box(-.023+i*.015,-.053,-.079,.011,.008,.002,0x62edff,'plain',1,1,true);
 if(alt){
  for(let [r,l,z,c] of [[.056,.225,.055,ink],[.068,.044,-.055,mid],[.063,.016,-.08,dark],[.061,.014,-.094,steel],[.057,.012,-.102,ink],[.067,.042,.175,mid]])tube(0,0,z,r,l,c,28,r-.011);
  s.vertical(0,.071,0,.022,.029,mid,12);
 }else{
  body(0,.001,0,.125,.109,.084,.024,charcoal,'metal',.011);
  body(0,.002,.027,.132,.114,.021,.025,silver,'carbon',.005);
  body(0,.002,-.021,.128,.112,.011,.024,steel,'carbon',.004);
  box(0,.056,-.007,.068,.006,.061,white,'device');
  for(let j of [-1,1]){
   s.at(transform(j*.065,.001,0,Math.PI/2),()=>{
    tube(0,0,0,.019,.016,silver,16,0,'carbon');
    tube(0,0,-.009,.016,.004,ink,18);
    tube(0,0,-.012,.011,.003,silver,12,0,'device');
   });
   box(j*.064,-.031,-.05,.018,.05,.008,white,'device');
   for(let k=0;k<5;k++)box(j*.066,-.035,-.037+.014*k,.016,.038,.004,steel,'carbon');
  }
  body(0,.001,-.046,.119,.106,.013,.022,mid,'metal',.007);
  body(0,0,-.054,.107,.094,.007,.017,ink,'metal',.005);
  box(0,.061,-.003,.026,.003,.044,white,'device');
  for(let side of [-1,1]){
   box(.064*side,-.027,0,.017,.061,.096,dark);
   tube(.064*side,-.034,-.051,.008,.005,silver,8);
   tube(.064*side,-.034,-.055,.005,.004,ink,6);
  }
 }
 for(let j=0;j<2;j++){
  tube(-.04+j*.08,-.133,-.145,.009,.009,steel,8);tube(-.04+j*.08,-.133,-.151,.005,.004,ink,6);
 }
 s.plane(0,-.126,-.197,.081,.033,white,'device');
 s.plane(0,-.138,-.297,.084,.068,white,'device');
 for(let k of [-1,1]){
  box(.052*k,-.141,-.221,.008,.067,.142,white,'device');
  box(.065*k,-.13,-.091,.006,.062,.098,silver,'hull');
 }
 s.at(transform(-.048,-.092,.285,0,.05),()=>{
  tube(0,0,0,.032,.178,white,16,0,'device');
  tube(0,0,-.094,.028,.019,mid,16);
  tube(0,0,-.104,.023,.004,ink,18);
  tube(0,0,-.107,.017,.004,silver,16,0,'device');
 });
 // Captive fasteners, knurled focus wheels and guards.
 for(let i of [-1,1]){
  for(let j=0;j<3;j++){
   let x=i*(.031-j*.015);
   tube(x,-.121,-.301,.0057,.012,ink,12);
   tube(x,-.121,-.308,.0045,.005,silver,6)
  }
  s.at(transform(i*.069,-.048,.044,Math.PI/2),()=>{
   tube(0,0,0,.027,.027,dark,28);
   for(let k=0;k<23;k++)tube(.026*sin(k*TAU/23),.026*cos(k*TAU/23),0,.002,.021,mid,5);
   tube(0,0,i*.013,.016,.006,silver,8)
  })
 }
 // Insulated sleeves, cuff straps, palm and articulated fingers.
 cur=hand;
 cur.at(transform(-.175,-.295,.15,.59,.61,-.14),()=>{
  tube(0,0,-.111,.081,.36,0x59625d,12,0,'cloth');
  for(let i=0;i<5;i++)cur.at(transform(0,0,-.2+i*.046,0,cos(i)*.08,i*.11),()=>{
   tube(0,0,0,.086-i*.0015,.042,0x49544e,14,0,'cloth');
   tube(0,0,.02,.085-i*.0015,.006,0x303930,14,0,'cloth');
  });
  cur.box(0,.079,.039,.078,.013,.079,white,'device');
  tube(0,0,.066,.077,.068,ink,12,0,'cloth');tube(0,0,.048,.081,.016,mid);
  body(0,-.005,.126,.144,.121,.119,.036,0x282b28,'cloth');
 });
 body(-.044,-.183,.31,.12,.093,.152,.034,dark,'cloth');
 for(let i=0;i<4;i++){
  const z=.259+i*.033;
  body(-.082,-.17+i*.004,z,.046,.074,.032,.014,0x292f2d,'cloth');
  body(-.084,-.152+i*.004,z,.047,.034,.027,.009,0x424844);
  body(.037,-.174,z,.056,.061,.03,.013,ink,'cloth');
 }
 cur.at(transform(-.069,-.099,.304,.18,.33,.24),()=>{
  body(0,0,0,.048,.053,.124,.016,ink,'cloth');body(0,.012,.014,.051,.043,.06,.016,0x3c403d,'cloth');
 });
 // Reinforced cuff stitching and ridged rubber on the gloves.
 for(let j=0;j<8;j++){
  cur.box(-.069,-.073+j*.004,.271+j*.009,.045,.002,.003,j%3?0x54595c:0x8e8575,'cloth');
 }
 const mesh=s.finish();mesh.hand=hand.finish();mesh.cell=cell.finish();mesh.spent=spent.finish();return mesh
}
function models(){
 buildMaps();createBase();alpineModels();
 skimmers=[0,1,2].map(makeDrone);gear=[makeGear(false),makeGear(true)];
 const s=new Shape();s.bevel(0,.35,0,.88,.59,.57,.076,0xe7eeeb);
 s.box(0,.39,0,.91,.081,.59,0x212c35);
 for(let q=0;q<4;q++)s.at(transform(0,0,0,q*Math.PI/2),()=>s.plane(0,.36,q%2?-.464:-.31,.42,.42,0xffffff,'case'));
 s.box(0,.68,0,.65,.05,.28,0x51ffc7,'plain',1,1,true);
 aidMesh=s.finish();Vault.make();Rigs.build();Screen.setup();
}
