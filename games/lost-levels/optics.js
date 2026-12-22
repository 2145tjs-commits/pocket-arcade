import * as T from './vendor/three.module.js';
export function roomMirror(renderer,scene,camera,materials,waves){
 const eye=new T.PerspectiveCamera(),rt=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType}),pv=new T.Matrix4();
 const surfaces=[materials.floorConcrete,materials.water,materials.deep],uniforms={wetPV:{value:pv},wetTex:{value:null},wetAmount:{value:0},wetTime:{value:0}};
 const through=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType});
 uniforms.throughMap={value:null};uniforms.throughPV={value:new T.Matrix4()};uniforms.bend={value:0};
  // Glazed tiles catch a soft rectangular image of each nearby diffuser.
  // Below the waterline, light is refracted onto the floor of the pool.
  const tile=materials.tile,base=tile.onBeforeCompile;
  tile.customProgramCacheKey=()=>'glazed-tile-3';
  tile.onBeforeCompile=(sh,r)=>{
    base.call(tile,sh,r);
    sh.uniforms.wetTime=uniforms.wetTime;Object.assign(sh.uniforms,waves);
    sh.fragmentShader='uniform float wetTime; uniform sampler2D rippleTex; uniform vec2 rippleOrigin; uniform float rippleSize,rippleOn;\nvec4 waveAt(vec2 p,float lod){vec2 u=(p-rippleOrigin)/rippleSize,e=min(u,1.-u);return textureLod(rippleTex,u,lod)*smoothstep(0.,.08,min(e.x,e.y))*rippleOn;}\n'+sh.fragmentShader.replace('void main() {',`
      float fixture(vec4 lamp,vec3 ray) {
        float t=(lamp.y-vWP.y)/max(ray.y,.001);
        if(t<0.||t>12.||ray.y<.01)return 0.;
        vec2 delta=abs(vWP.xz+t*ray.xz-lamp.xz)-vec2(.58,.29);
        float soft=.12+.056*t;
        return (1.-smoothstep(-soft,soft,max(delta.x,delta.y)))*lamp.w/(1.+.05*t*t);
      }
      void main() {`).replace('#include <opaque_fragment>',`
      if(vWP.y<-.15){
        // light focused by the surface above: where it curves like a lens the floor is bright, where it curves the other way, dark.
        // the three colours bend by slightly different amounts, so the lines have coloured edges
        float depth=-.15-vWP.y;vec2 up=vWP.xz+vec2(.32,.23)*depth;vec4 w0=waveAt(up,0.),w1=waveAt(up,1.);
        vec2 st=vWP.xz*4.6+vWP.y*.6;float tm=wetTime*.5;st+=.72*sin(st.yx*1.3+tm)+.34*sin(st.yx*2.1-tm);float net=abs(sin(st.x+tm)+cos(st.y-tm*.82)+.38*sin(st.x+st.y+tm)),idle=.047/(.047+net*net);
        float bendL=mix(w1.w,w0.w,.6)*.25*depth;vec3 lens=1./(abs(1.+bendL*vec3(.94,1.,1.07))+.16);lens=min(lens*1.16,vec3(4.));
        float submerge=smoothstep(.0,.48,depth);
        outgoingLight*=mix(vec3(1.),vec3(.43,.86,.95)*(.80+.26*idle)*(.45+.55*lens),submerge);
      }else if(vWP.y<.05){
        vec3 ray=normalize((vec4(reflect(-normalize(vViewPosition),normal),0.)*viewMatrix).xyz);
        float spec=fixture(lampA,ray)+fixture(lampB,ray);
        outgoingLight+=vec3(.48,.55,.58)*spec;
      }else if(vWP.y>.3){
        // the same light thrown up off the water on to the walls and ceiling
        vec3 wg=inverseTransformDirection(nonPerturbedNormal,viewMatrix);vec2 at=vWP.xz+wg.xz*(.35+vWP.y*.45);float hgt=vWP.y+.15,wv=waveAt(at,2.).w;
        float glint=clamp(1./(abs(1.+wv*.5*hgt)+.22)-.82,-.35,2.2)*(wg.y<-.7?1.:exp(-vWP.y*.55));outgoingLight*=1.+glint*.55;
      }
      #include <opaque_fragment>`);
  };
 for(const mat of surfaces){
  const previous=mat.onBeforeCompile,tag=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>tag+'-pool-'+mat.uuid;
  mat.onBeforeCompile=(sh,r)=>{
   previous.call(mat,sh,r);Object.assign(sh.uniforms,uniforms);
   sh.vertexShader='varying vec3 wetPosition;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nwetPosition=(modelMatrix*vec4(transformed,1.)).xyz;');
   sh.fragmentShader='uniform mat4 wetPV,throughPV; uniform sampler2D wetTex,throughMap; uniform float bend; uniform float wetAmount,wetTime; varying vec3 wetPosition;\n'+sh.fragmentShader.replace('#include <opaque_fragment>',`
    if(wetAmount>0.){
     vec4 wp=wetPV*vec4(wetPosition,1.);
     vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz);
     float grazing=pow(1.-clamp(abs(dot(normalize(vViewPosition),normal)),0.,1.),3.);
     vec2 xy=wp.xy/max(wp.w,.001)*.5+.5;
     xy+=wn.xz*${mat===materials.floorConcrete?'.024':'.30'}+${mat===materials.floorConcrete?'vec2(0.)':'vec2(0.)'};
     vec3 refl=texture2D(wetTex,clamp(xy,.001,.999)).rgb;
     vec2 edge=min(xy,1.-xy);
     if(bend>0.){
       vec4 viewClip=throughPV*vec4(wetPosition,1.);
       vec2 throughUV=viewClip.xy/max(.001,viewClip.w)*.5+.5;
       vec3 glassRay=refract(-normalize(vViewPosition),normal,.7502);
       vec2 shift=(glassRay.xy+normalize(vViewPosition).xy)*.026+wn.xz*.16;
       vec3 transmission=texture2D(throughMap,clamp(throughUV+shift,.001,.999)).rgb;
       outgoingLight=mix(outgoingLight,transmission*vec3(.74,.94,.99),.74);
     }
     outgoingLight=mix(outgoingLight,refl,smoothstep(0.,.045,min(edge.x,edge.y))*${mat===materials.floorConcrete?'(.25+.55*grazing)':'(.17+.80*grazing)'}*${mat===materials.floorConcrete?'(1.-smoothstep(.15,.75,roughnessFactor))':'1.'});
     ${mat===materials.floorConcrete?'':'diffuseColor.a=clamp(diffuseColor.a+grazing*.6+.16,0.,.94); outgoingLight*=1.+clamp((wn.x*.8+wn.z*.55)*2.2,-.45,.9); outgoingLight+=vec3(.018,.08,.09);'}
    }
    #include <opaque_fragment>`);
  }
 }
 return (lv,q,time,hidden)=>{
  uniforms.throughMap.value=null;uniforms.bend.value=0;uniforms.wetTime.value=time;uniforms.wetAmount.value=0;uniforms.wetTex.value=null;
  const y=lv===3?-.15:0;
  if(!q||lv!==1&&lv!==3||camera.position.y<y+.02)return;
  const w=Math.min([0,440,760,1024,1344][q],renderer.domElement.width);
  rt.setSize(w,Math.min(1536,Math.round(w/camera.aspect)));
  camera.updateMatrixWorld();eye.copy(camera,false);
  const m=new T.Matrix4().makeScale(1,-1,1);m.elements[13]=2*y;
  m.multiply(camera.matrixWorld).multiply(new T.Matrix4().makeScale(-1,1,1)).decompose(eye.position,eye.quaternion,eye.scale);
  eye.updateMatrixWorld();
  const plane=new T.Plane(new T.Vector3(0,1,0),-y+.003).applyMatrix4(eye.matrixWorldInverse);
  const clip=new T.Vector4(...plane.normal.toArray(),plane.constant),p=eye.projectionMatrix.elements,corner=new T.Vector4((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
  clip.multiplyScalar(2/clip.dot(corner));p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1;p[14]=clip.w;
  eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();pv.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse);
  const old=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate,items=[...surfaces,...hidden].filter(Boolean),vis=items.map(a=>a.visible);
  try{items.forEach(a=>a.visible=false);renderer.shadowMap.autoUpdate=false;renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,eye);
    if(lv===3&&q>=3){
      through.setSize(rt.width,rt.height);
      uniforms.throughPV.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      renderer.setRenderTarget(through);renderer.clear();renderer.render(scene,camera);
      uniforms.throughMap.value=through.texture;uniforms.bend.value=1;
    }
  }
  finally{renderer.setRenderTarget(old);renderer.shadowMap.autoUpdate=auto;items.forEach((a,i)=>a.visible=vis[i])}
  uniforms.wetAmount.value=1;uniforms.wetTex.value=rt.texture;
 }
}
