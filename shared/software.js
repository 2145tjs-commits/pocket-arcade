// Compatibility renderer for browsers with GPU acceleration disabled.
// The same camera, animated meshes, levels and pickups drive both renderers.
import * as T from './three/three.module.js';
const {min,max,abs,floor,ceil,sqrt}=Math;
export function device(options,game){
 const {canvas}=options,context=canvas.getContext('webgl2',options);
 if(context)return new T.WebGLRenderer({...options,context});
 const city=game==='bay',pitch=game==='pitch';
 const target=canvas.getContext('2d',{alpha:false}),buffer=document.createElement('canvas');
 let pr=1,w=1,h=1,viewport,aspect,materialAlpha=1,instanceTint,renderSurface;

  const hypot3=Math.hypot;
  const ctx=buffer.getContext('2d',{alpha:false}),maps=new WeakMap(), near=.046;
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
  // Scratch buffers are reused between viewports.
  let width,height,f,ox,oy,frame,pixels,depth,far,mode,tint,quality;
  let colorMap,water,clock,bezel,low,stain,wetMask,roughMap,level,concrete,filter,ownSuit;
  function filtered(tex,x,y,mask,size){
    x-=.5;y-=.5;
    const u=floor(x),v=floor(y),a=u&mask,b=(u+1)&mask,c=(v&mask)*size,d=((v+1)&mask)*size;
    const fx=x-u,fy=y-v;
    const A=tex[a+c],B=tex[b+c],C=tex[a+d],D=tex[b+d];
    const ac=(1-fx)*(1-fy),bc=fx*(1-fy),ad=(1-fx)*fy,bd=fx*fy;
    const r=ac*(A&255)+bc*(B&255)+ad*(C&255)+bd*(D&255);
    const g=ac*(A>>8&255)+bc*(B>>8&255)+ad*(C>>8&255)+bd*(D>>8&255);
    const bl=ac*(A>>16&255)+bc*(B>>16&255)+ad*(C>>16&255)+bd*(D>>16&255);
    return (A&0xff000000)|r|(g<<8)|(bl<<16);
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
    const scale=min(1,[390,525,710,920,1200][ArcQuality.q]/w,1024/h)*ArcQuality.getScale();
    width=buffer.width=max(1,Math.round(w*scale));height=buffer.height=max(1,Math.round(h*scale));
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
        if(materialAlpha<1){
          const prev=pixels[q],a=materialAlpha*alpha/255;
          rr=(prev&255)*(1-a)+rr*a;
          gg=((prev>>>8)&255)*(1-a)+gg*a;
          bb=((prev>>>16)&255)*(1-a)+bb*a;
        }
        pixels[q]=0xff000000|min(255,rr)|(min(255,gg)<<8)|(min(255,bb)<<16);
      }
    }
  }
  function renderMesh(mesh,world=mesh.matrixWorld){
    const geom=mesh.geometry,m=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    if(!m||!m.visible||m.opacity<.18||m.isShaderMaterial||!geom?.attributes.position)return;
    if(!mesh.isSkinnedMesh){
      if(!geom.boundingSphere)geom.computeBoundingSphere();
      center.copy(geom.boundingSphere).applyMatrix4(world);
      const d=center.center.distanceTo(mode.position);
      if(d>far+center.radius||center.radius*f<d*(low?2.4:1.1))return;
      if(!frustum.intersectsSphere(center))return;
    }
    const e=matrix.multiplyMatrices(mode.matrixWorldInverse,world).elements;
    const {position:pos,uv,color,normal}=geom.attributes,idx=geom.index?.array;
    const kx=ox/f,ky=oy/f;
    const map=m.map,lit=m===bezel,hasColor=m.vertexColors&&color;
    concrete=stain=false;
    materialAlpha=m.transparent?m.opacity:1;
    if(m.transparent&&!m.map&&m.opacity<.48)return;
    filter=ArcQuality.textures&&!!map&&!m.transparent&&quality>1&&m.alphaTest<.01;

    const shine=ArcQuality.reflections?(m.metalness||0)*.23:0;
    const ch=k=>Math.max(.003,sqrt((m.color?.[k]??1)*(instanceTint?.[k]??1))+.22*(m.emissive?.[k]||0)+shine);
    const cr=ch('r'),cg=ch('g'),cb=ch('b');
    colorMap=mipmap(map?.image);water=false;
    const xyz=mesh.isSkinnedMesh?pose(mesh,geom,pos):pos.array;

    const end=min(geom.drawRange.start+geom.drawRange.count,idx?.length||pos.count);
    for(let i=geom.drawRange.start;i+2<end;i+=3){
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
        p[j+3]=uv?uv.getX(n)*(map?.repeat?.x||1)+(map?.offset.x||0):0;
        p[j+4]=uv?(map?.flipY?1-uv.getY(n):uv.getY(n))*(map?.repeat?.y||1)+(map?.offset.y||0):0;
        let l=1;
        if(!hasColor && !m.isMeshBasicMaterial && normal) {
          const X=normal.getX(n),Y=normal.getY(n),Z=normal.getZ(n),mat=world.elements;
          const nn=ArcQuality.lighting?(.33*(X*mat[1]+Y*mat[5]+Z*mat[9])+.23*(X*mat[0]+Y*mat[4]+Z*mat[8])+.12*(X*mat[2]+Y*mat[6]+Z*mat[10]))/(hypot3(mat[0],mat[1],mat[2])||1):.2;
          l=min(1.3,max(.38,.77+nn));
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

 const partMatrix=new T.Matrix4(),composite=new T.Matrix4(),rgb=new T.Color();
 function render(scene,camera){
  const [x,y,vw,vh]=viewport||[0,0,w,h];
  if(vw<1||vh<1)return;
  const q=ArcQuality.q;
  if(quality!==q||aspect!==vw+'x'+vh+'@'+ArcQuality.getScale()){
   aspect=vw+'x'+vh+'@'+ArcQuality.getScale();quality=q;resize(vw,vh)
  }
  clock=performance.now()*.001;mode=camera;tint={};low=q===0;level=-1;
  f=oy*camera.projectionMatrix.elements[5];far=city?245:pitch?292:590;
  scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const sky=(scene.background?.isColor?scene.background:new T.Color(0x38376a)).clone().convertLinearToSRGB();
  const R=sky.r*255,G=sky.g*255,B=sky.b*255;
  for(let j=0;j<height;j++){
    const fade=.63+.37*min(1,j/height*1.79);
    pixels.fill(0xff000000|(R*fade)|((G*fade)<<8)|((B*fade)<<16),j*width,(j+1)*width);
  }
  depth.fill(0);
  const solid=[],glass=[];
  scene.traverseVisible(o=>{
   if(!o.isMesh||!o.layers.test(camera.layers)||o.material?.isShaderMaterial)return;
   (o.material?.transparent?glass:solid).push(o);
  });
  for(let list of [solid,glass])for(const o of list){
   if(!o.isInstancedMesh){instanceTint=null;renderMesh(o);continue}
   if(o.count>2000&&o.geometry.attributes.position.count<16)continue;
   for(let i=0;i<o.count;i++){
    o.getMatrixAt(i,partMatrix);composite.multiplyMatrices(o.matrixWorld,partMatrix);
    if(o.instanceColor){o.getColorAt(i,rgb);instanceTint=rgb}else instanceTint=null;
    renderMesh(o,composite);
   }
  }
  const haze=ArcQuality.volumetrics,shade=ArcQuality.shadows;
  const dist=scene.fog?.far||far;
  for(let j=0;j<depth.length;j++){
    if(!depth[j])continue;
    const t=haze?min(.93,1/(depth[j]*dist)**2):0,contact=shade&&j>width*3&&depth[j-width*3]>depth[j]*1.067?.71:1;
    const v=(1-t)*contact,col=pixels[j];
    pixels[j]=0xff000000|((col&255)*v+R*t)|(((col>>8&255)*v+G*t)<<8)|(((col>>16&255)*v+B*t)<<16)
  }
  ctx.putImageData(frame,0,0);
  if(ArcQuality.particles){
   ctx.fillStyle=pitch?'#ffd99696':'#ffffff67';
   for(let i=0;i<(q+1)*35;i++)ctx.fillRect(((i*.723+clock*.02)%1)*width,((i*.619+clock*(city?.27:.012))%1)*height,1,city?4:1);
  }
  target.drawImage(buffer,x*pr,(h-y-vh)*pr,vw*pr,vh*pr)
 }
 return {software:true,domElement:canvas,shadowMap:{},capabilities:{maxTextureSize:4096,getMaxAnisotropy:()=>1},
  getSize:v=>v.set(w,h),getPixelRatio:()=>pr,setPixelRatio:k=>{pr=k},
  setSize(a,b){w=a;h=b;canvas.width=Math.max(1,Math.round(w*pr));canvas.height=Math.max(1,Math.round(h*pr));aspect=null},
  setViewport:(...v)=>viewport=v,setScissor(){},setScissorTest(){},render}
}
