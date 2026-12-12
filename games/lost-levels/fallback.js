// Compatibility renderer for browsers with GPU acceleration disabled.
// The same camera, animated meshes, levels and pickups drive both renderers.
import * as T from './vendor/three.module.js';
const {min,max,abs,floor,ceil,sqrt}=Math;
export function createCanvasRenderer(canvas) {
  const ctx=canvas.getContext('2d',{alpha:false}),maps=new WeakMap(), near=.046;
  const matrix=new T.Matrix4(),frustum=new T.Frustum(),center=new T.Sphere();
  const p=new Float64Array(24),cut=new Float64Array(32);
  const white=Array.from({length:10},(_,i)=>new Uint32Array((512>>i)**2).fill(0xffffffff));
  const poses=new WeakMap(),batches=new WeakMap();
  const joint=new T.Matrix4(),source=new T.Matrix4();
  const glow=document.createElement('canvas'),blur=glow.getContext('2d');
  // Skin once per distinct vertex using the combined joint transforms.
  function pose(mesh,geom,pos) {
    let cache=poses.get(mesh);
    const skel=mesh.skeleton;
    if(!cache){
      cache={xyz:new Float32Array(pos.count*3),bones:new Float32Array(skel.bones.length*16),t:-1};
      poses.set(mesh,cache);
    }
    const {xyz,bones}=cache;
    if(clock-cache.t<(low ? .066 : .028))return xyz;
    cache.t=clock;
    for(let j=0;j<skel.bones.length;j++){
      source.multiplyMatrices(skel.bones[j].matrixWorld,skel.boneInverses[j]).multiply(mesh.bindMatrix);
      joint.multiplyMatrices(mesh.bindMatrixInverse,source).toArray(bones,j*16);
    }
    const {skinWeight:wt,skinIndex:ix}=geom.attributes;
    for(let i=0,k=0;i<pos.count;i++,k+=3){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      let X=0,Y=0,Z=0;
      for(let j=0;j<4;j++){
        const w=wt.getComponent(i,j);if(!w)continue;
        const b=ix.getComponent(i,j)*16;
        X+=w*(bones[b]*x+bones[b+4]*y+bones[b+8]*z+bones[b+12]);
        Y+=w*(bones[b+1]*x+bones[b+5]*y+bones[b+9]*z+bones[b+13]);
        Z+=w*(bones[b+2]*x+bones[b+6]*y+bones[b+10]*z+bones[b+14]);
      }
      xyz[k]=X;xyz[k+1]=Y;xyz[k+2]=Z;
    }
    return xyz;
  }
  // Generated walls and ceilings are already in world space. Skip invisible batches in one test.
  const STEP=144;
  function groups(geom,pos){
    if(batches.has(geom))return batches.get(geom);
    const list=[];
    for(let first=0;first<pos.count;first+=STEP){
      let l=Infinity,b=l,n=l,r=-l,u=-l,t=-l;
      for(let i=first,end=min(pos.count,first+STEP);i<end;i++){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
        l=min(l,x);r=max(r,x);b=min(b,y);u=max(u,y);n=min(n,z);t=max(t,z);
      }
      list.push(new T.Sphere(new T.Vector3((l+r)/2,(b+u)/2,(n+t)/2),Math.hypot(r-l,u-b,t-n)/2));
    }
    batches.set(geom,list);return list;
  }
  let width,height,f,ox,oy,frame,pixels,depth,far,mode,tint,quality;
  let colorMap,water,clock,bezel,low,stain,wetMask,roughMap,level,concrete,filter,ownSuit,roomAmbient=1;
  // Retain detail in a bright flashlight spot and the white paper around a lamp.
  const shoulder=new Uint8Array(2048);
  for(let i=0;i<shoulder.length;i++)shoulder[i]=i<=195?i:Math.round(195+60*(1-Math.exp((195-i)/60)));
  function filtered(tex,x,y,mask,size){
    x-=.5;y-=.5;
    const u=floor(x),v=floor(y),a=u&mask,b=(u+1)&mask,c=(v&mask)*size,d=((v+1)&mask)*size;
    const fx=x-u,fy=y-v;
    const A=tex[a+c],B=tex[b+c],C=tex[a+d],D=tex[b+d];
    const ac=(1-fx)*(1-fy),bc=fx*(1-fy),ad=(1-fx)*fy,bd=fx*fy;
    const r=ac*(A&255)+bc*(B&255)+ad*(C&255)+bd*(D&255);
    const g=ac*(A>>8&255)+bc*(B>>8&255)+ad*(C>>8&255)+bd*(D>>8&255);
    const bl=ac*(A>>16&255)+bc*(B>>16&255)+ad*(C>>16&255)+bd*(D>>16&255);
    return 0xff000000|r|(g<<8)|(bl<<16);
  }
  const direction=new T.Vector3();
  function mipmap(image){
    if(!image?.width||!image.height||image.data)return white;
    if(maps.has(image))return maps.get(image);
    const levels=[];let src=image;
    try{
      for(let n=512;n>=1;n>>=1){
        const cv=document.createElement('canvas');cv.width=cv.height=n;
        const g=cv.getContext('2d',{willReadFrequently:true});g.drawImage(src,0,0,n,n);
        levels.push(new Uint32Array(g.getImageData(0,0,n,n).data.buffer));src=cv;
      }
    }catch{maps.set(image,white);return white;}
    maps.set(image,levels);return levels;
  }
  function resize(w,h){
    const scale=min(1,[430,724,990,1280,1600][ArcQuality.q]/w,1024/h)*ArcQuality.getScale();
    width=canvas.width=max(1,Math.round(w*scale));height=canvas.height=max(1,Math.round(h*scale));
    glow.width=width>>2;glow.height=height>>2;ox=width*.5;oy=height*.5;frame=ctx.createImageData(width,height);
    pixels=new Uint32Array(frame.data.buffer);depth=new Float32Array(width*height);wetMask=new Uint8Array(width*height);
  }
  // Perspective-correct texture and irradiance interpolation.
  function triangle(v,a,b,c){
    const za=1/v[a+2],zb=1/v[b+2],zc=1/v[c+2];
    const ax=ox+f*v[a]*za,ay=oy-f*v[a+1]*za,bx=ox+f*v[b]*zb,by=oy-f*v[b+1]*zb,cx=ox+f*v[c]*zc,cy=oy-f*v[c+1]*zc;
    const x1=bx-ax,x2=cx-ax,y1=by-ay,y2=cy-ay,area=x1*y2-y1*x2;
    if(abs(area)<.04)return;
    const y0=max(0,ceil(min(ay,by,cy)-.5)),y3=min(height-1,floor(max(ay,by,cy)-.5));
    if(y0>y3)return;
    const ua=v[a+3],ub=v[b+3],uc=v[c+3],va=v[a+4],vb=v[b+4],vc=v[c+4];
    const mip=max(0,min(9,floor((filter ? 9.29:8.92)+.5*Math.log2(abs(((ub-ua)*(vc-va)-(uc-ua)*(vb-va))/area)+1e-10))));
    const size=512>>mip,mask=size-1,tex=colorMap[mip],r=1/area;
    const ab=x1/y1,ac=x2/y2,bc=(cx-bx)/(cy-by);
    const zx=((zb-za)*y2-(zc-za)*y1)*r,zy=((zc-za)*x1-(zb-za)*x2)*r;
    const u=ua*za*size,vv=va*za*size,du1=ub*zb*size-u,du2=uc*zc*size-u,dv1=vb*zb*size-vv,dv2=vc*zc*size-vv;
    const ux=(du1*y2-du2*y1)*r,uy=(du2*x1-du1*x2)*r,vx=(dv1*y2-dv2*y1)*r,vy=(dv2*x1-dv1*x2)*r;
    const a1=v[a+5]*za,b1=v[b+5]*zb-a1,c1=v[c+5]*zc-a1,lx=(b1*y2-c1*y1)*r,ly=(c1*x1-b1*x2)*r;
    const green=(v[a+6]+v[b+6]+v[c+6])/(v[a+5]+v[b+5]+v[c+5]+.000001);
    const blue=(v[a+7]+v[b+7]+v[c+7])/(v[a+5]+v[b+5]+v[c+5]+.000001);
    for(let y=y0;y<=y3;y++){
      const sy=y+.5,dy=sy-ay;
      let left,right;
      if((sy<ay)!==(sy<by)){left=ax+ab*dy;right=(sy<ay)!==(sy<cy)?ax+ac*dy:bx+bc*(sy-by);}
      else{left=ax+ac*dy;right=bx+bc*(sy-by);}
      const x0=max(0,ceil(min(left,right)-.5)),x3=min(width-1,floor(max(left,right)-.5)),dx=x0+.5-ax;
      let w=za+dx*zx+dy*zy,s=u+dx*ux+dy*uy,t=vv+dx*vx+dy*vy,L=a1+dx*lx+dy*ly;
      for(let q=y*width+x0,end=y*width+x3;q<=end;q++,w+=zx,s+=ux,t+=vx,L+=lx){
        if(w<=depth[q])continue;
        const z=1/w,tx=s*z,ty=t*z,addr=(floor(tx)&mask)+(floor(ty)&mask)*size,px=filter?filtered(tex,tx,ty,mask,size):tex[addr];
        const alpha=px>>>24;
        if(alpha<(stain?4:110))continue;
        depth[q]=w;
        const l=L*z;
        let rr=(px&255)*l,gg=((px>>>8)&255)*green*l,bb=((px>>>16)&255)*blue*l;
        if(stain || water){
          const prev=pixels[q],a=water ? .46:alpha/255;
          rr=(prev&255)*(1-a)+rr*a;
          gg=((prev>>>8)&255)*(1-a)+gg*a;
          bb=((prev>>>16)&255)*(1-a)+bb*a;
        }
        if(level===1||level===3)wetMask[q]=water?255:concrete?min(180,max(0,214-(roughMap[mip][addr]&255))):0;
        if(ownSuit)wetMask[q]=254;
        pixels[q]=0xff000000|min(255,rr)|(min(255,gg)<<8)|(min(255,bb)<<16);
      }
    }
  }
  function renderMesh(mesh){
    const geom=mesh.geometry,m=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    if(!m||!m.visible||m.opacity<.18||m.isShaderMaterial||!geom?.attributes.position)return;
    if(!mesh.isSkinnedMesh && mesh.frustumCulled) {
      if(!geom.boundingSphere)geom.computeBoundingSphere();
      center.copy(geom.boundingSphere).applyMatrix4(mesh.matrixWorld);
      if(!frustum.intersectsSphere(center))return;
    }
    const e=matrix.multiplyMatrices(mode.matrixWorldInverse,mesh.matrixWorld).elements;
    const {position:pos,uv,color,normal}=geom.attributes,idx=geom.index?.array;
    const kx=ox/f,ky=oy/f;
    const map=m.map,lit=m===bezel,hasColor=m.vertexColors&&color;
    concrete=m===tint.floorConcrete;stain=m===tint.leak;
    filter=ArcQuality.textures && (m===tint.ceiling||m===tint.tile||m===tint.grate||lit||quality>1&&hasColor&&!m.transparent&&!!map);
    if(concrete)roughMap=mipmap(m.roughnessMap.image);
    const cr=sqrt(m.color?.r??1),cg=sqrt(m.color?.g??1),cb=sqrt(m.color?.b??1);
    colorMap=mipmap(map?.image);water=(m===tint.water||m===tint.deep);
    const xyz=mesh.isSkinnedMesh?pose(mesh,geom,pos):pos.array;
    const batch=mesh.userData.staticRoom?groups(geom,pos):null;
    const end=min(geom.drawRange.start+geom.drawRange.count,idx?.length||pos.count);
    for(let i=geom.drawRange.start;i+2<end;i+=3){
      if(batch){
        if(i%STEP===0){
          const part=batch[i/STEP];
          if(!frustum.intersectsSphere(part)||part.center.distanceToSquared(mode.position)>(far+part.radius)**2){i+=STEP-3;continue;}
        }
        const off=i*3;
        if(!water&&(mode.position.x-xyz[off])*normal.array[off]+(mode.position.y-xyz[off+1])*normal.array[off+1]+(mode.position.z-xyz[off+2])*normal.array[off+2]<-.001)continue;
      }
      let mask=63,clip=false;
      for(let k=0,j=0;k<3;k++,j+=8){
        const n=idx?idx[i+k]:i+k,t=n*3,X=xyz[t],Y=xyz[t+1],Z=xyz[t+2];
        const x=p[j]=e[0]*X+e[4]*Y+e[8]*Z+e[12], y=p[j+1]=e[1]*X+e[5]*Y+e[9]*Z+e[13], z=p[j+2]=-(e[2]*X+e[6]*Y+e[10]*Z+e[14]);
        mask&=(z<near?1:0)|(x<-kx*z?2:0)|(x>kx*z?4:0)|(y<-ky*z?8:0)|(y>ky*z?16:0)|(z>far?32:0);
        if(z<near)clip=true;
      }
      if(mask)continue;
      for(let k=0,j=0;k<3;k++,j+=8){
        const n=idx?idx[i+k]:i+k;
        p[j+3]=uv?uv.getX(n)+(map?.offset.x||0):0;
        p[j+4]=uv?(map?.flipY?1-uv.getY(n):uv.getY(n))+(map?.offset.y||0):0;
        let l=1;
        if(!hasColor && !m.isMeshBasicMaterial && normal) {
          const nn=normal.getY(n)*.36+normal.getX(n)*.18+normal.getZ(n)*.25;
          l=max(.12,(ownSuit?.52:.67)+nn)*(water?1.15:1)*(ownSuit?(.54+roomAmbient*.38):1);
        }
        if(hasColor){
          const boost=lit ? .93:level===0?1.033:1.075;
          p[j+5]=cr*sqrt(max(.002,color.getX(n)))*boost;
          p[j+6]=cg*sqrt(max(.002,color.getY(n)))*boost;
          p[j+7]=cb*sqrt(max(.002,color.getZ(n)))*boost;
        }else {p[j+5]=cr*l;p[j+6]=cg*l;p[j+7]=cb*l;}
      }
      if(!clip){triangle(p,0,8,16);continue;}
      let n=0;
      for(let j=0,prev=16;j<24;prev=j,j+=8){
        const a=p[prev+2],b=p[j+2];
        if((a<near)!==(b<near)){
          const t=(near-a)/(b-a);
          for(let l=0;l<8;l++)cut[n++]=p[prev+l]+(p[j+l]-p[prev+l])*t;
        }
        if(b>=near)for(let l=0;l<8;l++)cut[n++]=p[j+l];
      }
      if(n>=24)triangle(cut,0,8,16);
      if(n===32)triangle(cut,0,16,24);
    }
  }
  function draw(scene,camera,player,save,lv,fade,stat,time,mat,torch,suit,lightLevel=1){
    roomAmbient=lightLevel;
    level=lv;
    if(quality!==save.quality){quality=save.quality;resize(innerWidth,innerHeight);}
    clock=time;low=quality===0;f=oy/Math.tan(camera.fov*Math.PI/360);mode=camera;tint=mat;bezel=mat.light;
    far=lv===3?98:low?23:32;
    scene.updateMatrixWorld(true);
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    pixels.fill(0xff0b1115);depth.fill(0);wetMask.fill(0);
    const opaque=[],props=[],liquids=[];
    scene.traverseVisible(o=>{
      if(!o.isMesh || !o.layers.test(camera.layers))return;
      if(o.material===mat.water||o.material===mat.deep)liquids.push(o);
      else if(o.userData.staticRoom)opaque.push(o);else props.push(o);
    });
    ownSuit=false;
    for(const o of opaque)renderMesh(o);
    for(const o of props){
      ownSuit=false;
      for(let p=o;p;p=p.parent)if(p===suit||p===camera){ownSuit=true;break;}
      renderMesh(o);
    }
    ownSuit=false;
    for(const o of liquids)renderMesh(o);
    const vhs=save.camcorder,flash=player.light && player.battery>0;
    if(ArcQuality.reflections&&(lv===1||lv===3)){
      // Reflect the visible upper spans across the horizon. The water mask
      // preserves the image of the pool floor and the hardware underneath.
      const horizon=oy+Math.tan(player.pitch)*f;
      for(let y=max(0,floor(horizon));y<height;y++){
        const mirrorY=2*horizon-y,depthShift=(y-horizon)/f;
        for(let x=0;x<width;x++){
          const q=y*width+x;
          if(!wetMask[q]||wetMask[q]===254)continue;
          const water=wetMask[q]===255;
          const wave=water?Math.sin(y*.225+time*2+Math.sin(x*.066))*3:0;
          const sy=min(height-1,max(0,Math.round(mirrorY+wave)));
          const k=sy*width+x;
          if(wetMask[k]===254)continue;
          const refl=pixels[k],src=pixels[q],a=(wetMask[q]/255)*max(.12,.49-depthShift*.45);
          let r=(src&255)*(1-a)+(refl&255)*a,g=(src>>8&255)*(1-a)+(refl>>8&255)*a,b=(src>>16&255)*(1-a)+(refl>>16&255)*a;
          if(water){
            const rip=Math.sin(y*.195+wave*.31+Math.sin(x*.042+time))+Math.sin(x*.083+time*.75+Math.sin(y*.17));
            const bright=1/(1+74*rip*rip);
            r+=bright*14;g+=11+wave*2+bright*18;b+=15+wave*2+bright*19;
          }
          pixels[q]=0xff000000|min(255,r)|(min(255,g)<<8)|(min(255,b)<<16);
        }
      }
    }
    direction.subVectors(torch.target.position,torch.position).normalize();
    const aimX=direction.x,aimY=-direction.y;
    const fog=(scene.fog?.density||.026)*(ArcQuality.volumetrics?1:.5),contact=ArcQuality.shadows;
    const indoor=lv===1||lv===2;
    const contrast=(indoor?1.18:lv===0?1.045:1)*(flash ? .937:1),black=indoor?3:13;
    let rand=(time*100003)|0;
    for(let y=0,q=0;y<height;y++){
      const dy=(y-oy)/f,scan=vhs?(y%2 ? .91:1):1;
      for(let x=0;x<width;x++,q++){
        const px=pixels[q],dx=(x-ox)/f,w=depth[q],d=dx*dx+dy*dy;
        const z=1/max(.003,w),h=min(1,fog*fog*z*z*.71),v=(1-.55*min(1,d*.61))*scan;
        let light=0;
        if(flash && wetMask[q]!==254 && z>.32){
          const u=dx-aimX-torch.position.x*w,v=dy-aimY+torch.position.y*w,rr=u*u+v*v;
          const hotspot=.87/(1+rr*65)+.27/(1+rr*5)+.128/(1+9000*(rr-.035)**2);
          light=hotspot*(indoor?2.15:1.19)/(1+.044*z*z);
        }
        const contactShade=contact&&q>width*3&&w>0&&depth[q-width*3]>w*1.12?.77:1;
        const exposure=contrast*(1-h)*v*(1+light)*contactShade;
        rand=(Math.imul(rand,1664525)+1013904223)|0;
        const noise=((rand>>>24)-128)*(save.calm ? .012 : vhs ? .085 : .038);
        const red=((px&255)*1.13-black)*exposure+noise+h*22+light*26;
        const green=(((px>>>8)&255)*1.09-black)*exposure+noise+h*21+light*31;
        const blue=(((px>>>16)&255)*1.07-black)*exposure+noise+h*18+light*27;
        pixels[q]=0xff000000|shoulder[min(2047,max(0,red))|0]|(shoulder[min(2047,max(0,green))|0]<<8)|(shoulder[min(2047,max(0,blue))|0]<<16);
      }
    }
    ctx.putImageData(frame,0,0);
    if(ArcQuality.particles&&lv!==3){
      ctx.save();ctx.fillStyle='#fffcdc';for(let i=0;i<50+quality*30;i++){
        const px=((i*.618+time*.002+1+player.yaw/Math.PI)%1+1)%1*width,py=((i*.379+time*.018+player.pitch*.44)%1+1)%1*height;
        ctx.globalAlpha=(.13+.11*Math.sin(i+time))*Math.min(1,2*Math.abs(px/width-.5)+.3);ctx.fillRect(px,py,1+i%2,1+i%2);
      }ctx.restore();
    }
    if(ArcQuality.lighting){
      blur.filter='brightness(58%) contrast(480%) blur(4px)';
      blur.drawImage(canvas,0,0,glow.width,glow.height);
      ctx.save();ctx.globalCompositeOperation='screen';ctx.globalAlpha=.395;
      ctx.drawImage(glow,0,0,width,height);ctx.restore();
    }
    if(stat>.01){ctx.fillStyle='rgba(210,205,182,'+stat*.5+')';for(let j=0;j<80;j++)ctx.fillRect(0,Math.random()*height,width,1);}
    if(fade>0){ctx.fillStyle='rgba(0,0,0,'+fade+')';ctx.fillRect(0,0,width,height);}
  }
  return {shadowMap:{},getPixelRatio:()=>1,setPixelRatio(){},setSize:resize,
    getSize:v=>v.set(innerWidth,innerHeight),draw};
}
