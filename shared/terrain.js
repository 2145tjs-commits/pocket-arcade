import * as T from './three/three.module.js';
const time={value:0},detail={value:1},spec={value:1};
// World-space detail stays fixed when the view moves or a chunk is replaced.
export function landscape(m,type){
 const sea=type==='sea',road=type==='bay',grass=type==='pitch';
 const old=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.customProgramCacheKey=()=>key+'104'+type;
 m.onBeforeCompile=(sh,r)=>{
  old.call(m,sh,r);
  Object.assign(sh.uniforms,{arcTime:time,arcDetail:detail,arcSpec:spec});
  sh.vertexShader='varying vec3 arcWorld;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\narcWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
  sh.fragmentShader=`
  varying vec3 arcWorld;
  uniform float arcDetail, arcTime, arcSpec;
  float arcHash(vec2 s){
    vec3 p=fract(vec3(s.xyx)*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
  }
  // Lumenfall water: exp-sine waves with domain drag (same as the Lumenfall shader pack)
  float lfWave(vec2 p){
    float w=0.,ws=0.,weight=1.,freq=.55,speed=1.4,it=0.;
    for(int i=0;i<9;i++){vec2 d=vec2(sin(it),cos(it));float x=dot(d,p)*freq+arcTime*speed;
      float wave=exp(sin(x)-1.);float dx=wave*cos(x);w+=wave*weight;ws+=weight;p-=d*dx*weight*.42/freq;
      weight*=.8;freq*=1.21;speed*=1.07;it+=1232.399963;}
    return w/ws;
  }
  float arcNoise(vec2 s){
    vec2 i=floor(s),f=fract(s); f=f*f*(3.-2.*f);
    return mix(mix(arcHash(i),arcHash(i+vec2(1,0)),f.x),mix(arcHash(i+vec2(0,1)),arcHash(i+1.),f.x),f.y);
  }
  `+sh.fragmentShader.replace('#include <color_fragment>',`
  #include <color_fragment>
  vec2 q104=arcWorld.xz;
  float range104=length(vViewPosition);
  float local104=(1.-smoothstep(8.,58.,range104))*arcDetail;
  float noise104=arcNoise(q104*.37)+.35*arcNoise(q104*2.3);
  float micro104=arcNoise(q104*vec2(39.,25.));
  float pool104=smoothstep(.73,.97,noise104)*arcSpec;
  ${sea?`
   vec2 wind=vec2(arcTime*.39,arcTime*.11);
   float cap104=arcNoise(q104*.67+wind)+.46*arcNoise(q104*vec2(.82,3.2)-wind);
   float foam104=smoothstep(1.02,1.22,cap104)*arcDetail;
   diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.42,.69,.83),vec3(.57,.86,.88),foam104*.67);
  `:road?`
   pool104*=1.-smoothstep(.21,.46,diffuseColor.g);
   diffuseColor.rgb*=1.+(.41*(micro104-.5)+.21*(noise104-.65))*local104-.29*pool104;
  `:grass?`
   float lane104=smoothstep(.42,.58,fract(q104.y*.108));
   float chalk104=abs(length(q104)-9.15);
   diffuseColor.rgb*=1.+local104*((micro104-.5)*.43+(noise104-.57)*.16)+.045*lane104;
   diffuseColor.rgb+=vec3(.024,.035,.02)*local104*(1.-smoothstep(.02,.18,chalk104));
  `:`
   float cloud104=smoothstep(.25,.85,arcNoise(q104*.015-vec2(arcTime*.038,0.)));
   diffuseColor.rgb*=1.+local104*(micro104-.5)*.39-arcDetail*cloud104*.236;
   diffuseColor.rgb*=mix(vec3(1.),vec3(1.07,.96,.79),smoothstep(.64,1.17,noise104)*arcDetail);
  `}
  `).replace('#include <normal_fragment_maps>',`
  #include <normal_fragment_maps>
  ${sea?`
  vec2 wq104=q104*.42;float wh104=lfWave(wq104);
  vec3 wave104=vec3(wh104-lfWave(wq104+vec2(.06,0.)),0.,wh104-lfWave(wq104+vec2(0.,.06)))*(4.2*mix(.55,1.,arcDetail)*(1.-smoothstep(60.,420.,range104)))+vec3(cap104-.7,0.,cap104-.7)*.06;`
  :`vec3 wave104=vec3(micro104-.5,0.,noise104-.65);`}
  normal=normalize(normal+mat3(viewMatrix)*wave104*${sea?'1.':'.17*local104'});
  ${sea?'roughnessFactor=mix(.3,.06,arcSpec);':road?'roughnessFactor=mix(.84,.16,pool104);':''}
  `);
 };
 return m
}
export function scenic({renderer,scene,sun,resize,composer,aoPass,game,camera,update,envMap}){
 const stadium=game==='pitch',city=game==='bay',cfg=ArcQuality;
 if(renderer.software){
  cfg.bind(null,()=>{renderer.setPixelRatio(Math.min(1,cfg.getScale()));resize();if(game==='island')update?.(cfg)});
  return (now,playing)=>{document.getElementById('arc-visual').hidden=playing;cfg.tick(now)}
 }
 // Convolve a local sky and light rig for rough reflections on curved surfaces.
 const studio=new T.Scene();studio.background=new T.Color(stadium?0x222f53:city?0x7186aa:0x8bc8ee);
 const ground=new T.Mesh(new T.BoxGeometry(80,1,80),new T.MeshBasicMaterial({color:stadium?0x184329:city?0x302d43:0x596042}));ground.position.y=-3;studio.add(ground);
 for(let i=0;i<16;i++){
  const a=i*Math.PI/8,bar=new T.Mesh(new T.BoxGeometry(4,stadium?.65:1+i%4,1),new T.MeshBasicMaterial({color:new T.Color(i%2?0xffdbc3:0xbbeaff).multiplyScalar(stadium?5:1.6)}));
  bar.position.set(10*Math.sin(a),stadium?5:1+i%3,10*Math.cos(a));bar.rotation.y=a;studio.add(bar);
 }
 const pm=new T.PMREMGenerator(renderer),env=pm.fromScene(studio,.08);pm.dispose();
 studio.children.forEach(o=>{o.geometry.dispose();o.material.dispose()});
 const fill=new T.HemisphereLight(stadium?0x9fc9ff:0xffe9da,0x617699,.33);scene.add(fill);
 const data=new Float32Array(1100*3);
 for(let j=0;j<data.length;j++)data[j]=Math.random();
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(data,3));
 const points=new T.Points(geo,new T.ShaderMaterial({
  uniforms:{arcTime:time,tint:{value:new T.Color(stadium?0xffdca5:city?0xc3deff:0xffefba)}},
  vertexShader:`uniform float arcTime; varying float opacity;
  void main(){
    vec3 a=position*vec3(45.,17.,45.)+vec3(arcTime*.51,${city?'-arcTime*7.':'arcTime*.28'},sin(arcTime+position.y*100.));
    vec3 p=mod(a-cameraPosition,vec3(45.,17.,45.))-vec3(22.5,8.5,22.5);
    vec4 v=viewMatrix*vec4(p+cameraPosition,1.);
    gl_Position=projectionMatrix*v;gl_PointSize=clamp(23./max(1.,-v.z),1.,5.);
    opacity=(1.-smoothstep(8.,21.,length(p)))*smoothstep(.5,2.,length(p))*.39;
  }`,fragmentShader:`uniform vec3 tint;varying float opacity;void main(){vec2 p=gl_PointCoord-.5;gl_FragColor=vec4(tint,opacity*(1.-smoothstep(.13,.49,length(p*vec2(${city?'3.5':'1.'},1.)))));}`,
  transparent:true,depthWrite:false,blending:T.AdditiveBlending
 }));points.frustumCulled=false;scene.add(points);
 // Soft height-dependent light shafts, aligned to the arena or to the sun.
 const shafts=new T.Group();scene.add(shafts);
 const lightGeo=new T.CylinderGeometry(.5,1,1,18,1,true);
 const shaftMat=new T.ShaderMaterial({uniforms:{t:time,tint:{value:new T.Color(stadium?0xa4cbff:city?0xe8d1ee:0xffebb7)}},
  vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 st;uniform float t;uniform vec3 tint;void main(){float a=sin(st.y*3.14159);float f=.5+.5*cos(6.283*st.x*3.+st.y*2.+t*.17);gl_FragColor=vec4(tint,a*a*(.012+.036*f));}',
  transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 for(let i=0;i<10;i++){
   const beam=new T.Mesh(lightGeo,shaftMat);
   beam.position.set(stadium?(i%2?32:-32):Math.sin(i*16)*62,stadium?22:29,stadium?(i>>1)*23-46:Math.cos(i*29)*50);
   beam.scale.set(5+i%4,stadium?49:86,6+i%6);beam.rotation.z=stadium?(i%2?-.47:.47):.54;
   shafts.add(beam)
 }
 function apply(auto){
  renderer.setPixelRatio(Math.min(2.25,[.68,.92,1.12,1.38,1.72][cfg.q]*cfg.getScale()));composer?.setPixelRatio(renderer.getPixelRatio());resize();
  if(auto)return;
  update?.(cfg);detail.value=+cfg.textures;spec.value=+cfg.reflections;
  points.visible=cfg.particles;geo.setDrawRange(0,[85,175,320,680,1100][cfg.q]);shafts.visible=cfg.volumetrics;
  fill.visible=cfg.lighting;scene.environment=cfg.reflections?((typeof envMap==='function'?envMap():envMap)||env.texture):null;scene.environmentIntensity=stadium?.21:city?.39:.33;
  if(aoPass)aoPass.enabled=cfg.lighting&&cfg.q>=2;
  sun.castShadow=renderer.shadowMap.enabled=cfg.shadows;
  const n=Math.min(renderer.capabilities.maxTextureSize,[512,1024,2048,3072,4096][cfg.q]);
  if(sun.shadow.mapSize.x!==n){sun.shadow.mapSize.set(n,n);sun.shadow.map?.dispose();sun.shadow.map=null}
  sun.shadow.radius=cfg.q>=3?2.3:1.4;
  scene.traverse(o=>{if(o.material)for(const m of [].concat(o.material)){
   if(m.envMap){m.userData.originalReflection??=m.envMapIntensity;m.envMapIntensity=cfg.reflections?m.userData.originalReflection:0}
   if(m.bumpMap){m.userData.originalBump??=m.bumpScale;m.bumpScale=cfg.textures?m.userData.originalBump:0}
   m.needsUpdate=true
  }})
 }
 cfg.bind(null,apply);
 return (now,playing)=>{
  document.getElementById('arc-visual').hidden=playing;
  time.value=now*.001;cfg.tick(now);
  if(camera&&!stadium){shafts.position.x=camera.position.x;shafts.position.z=camera.position.z}
 }
}
