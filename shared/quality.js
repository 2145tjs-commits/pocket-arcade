// Independent rendering preferences, separate from every game save.
(()=>{
 const key='arcade.visual.104.'+location.pathname.split('/').slice(-2)[0],names=['Low','Medium','High','Ultra','Cinematic'];
 const fields=['Shadows','Reflections','Lighting','Textures','Particles','Volumetrics'];
 const defaults=q=>({q,scale:100,dynamic:q<3,shadows:q>0,reflections:q>1,lighting:q>0,textures:q>0,particles:q>0,volumetrics:q>1});
 let previous;try{previous=JSON.parse(localStorage.getItem(key))}catch{}
 let cb,auto=1,frames=0,last=0;
 const cfg=window.ArcQuality=Object.assign(defaults(matchMedia('(pointer:coarse)').matches?1:2),previous,{
  getScale(){return cfg.scale*.01*auto},
  tick(now){
   if(!cfg.dynamic)return;
   if(!last||now-last>3500){last=now;frames=0;return}
   frames++;
   if(now-last<1500)return;
   const fps=frames*1000/(now-last),newScale=Math.min(1,Math.max(.78,auto+(fps<45?-.11:fps>57?.045:0)));
   last=now;frames=0;
   if(newScale!==auto){auto=newScale;cb?.(true)}
  },
  preset(q){Object.assign(cfg,defaults(+q));apply()},
  bind(q,fn,mini=false){
   if(!previous&&q!=null)Object.assign(cfg,defaults(q));
   cb=fn;button.hidden=false;
   for(const field of fields)form.elements[field.toLowerCase()].parentNode.hidden=mini;
   for(const field of ['dynamic','scale'])form.elements[field].parentNode.hidden=mini;
   cb(false)
  }
 });
 const button=document.createElement('button'),dialog=document.createElement('dialog');
 button.id='arc-visual';button.hidden=true;button.type='button';button.title='Graphics settings (F8)';button.textContent='Graphics';
 dialog.id='arc-options';dialog.innerHTML='<form method="dialog"><header>Graphics <small>10.4</small></header><label>Preset<select name="q">'+names.map((x,i)=>'<option value="'+i+'">'+x+'</option>').join('')+'</select></label>'+fields.map(s=>'<label>'+s+'<input name="'+s.toLowerCase()+'" type="checkbox"></label>').join('')+'<label>Resolution <output></output><input type="range" name="scale" min="50" max="150" step="5"></label><label>Dynamic resolution<input type="checkbox" name="dynamic"></label><button>Done</button></form>';
 document.body.append(button,dialog);const form=dialog.firstChild;
 function sync(){for(const e of form.elements)if(e.name){if(e.type==='checkbox')e.checked=cfg[e.name];else e.value=cfg[e.name]}form.querySelector('output').value=cfg.scale+'%'}
 function apply(){auto=1;last=0;try{localStorage.setItem(key,JSON.stringify(cfg))}catch{}sync();cb?.(false)}
 form.oninput=e=>{const a=e.target;if(!a.name)return;if(a.name==='q')return cfg.preset(+a.value);cfg[a.name]=a.type==='checkbox'?a.checked:+a.value;apply()};
 button.onclick=()=>{if(document.pointerLockElement)document.exitPointerLock();sync();dialog.showModal()};
 addEventListener('keydown',e=>{if(e.key==='F8'){e.preventDefault();dialog.open?dialog.close():button.click()}if(dialog.open)e.stopImmediatePropagation()},true);
 document.addEventListener('pointerlockchange',()=>button.style.visibility=document.pointerLockElement?'hidden':'visible');
 for(const e of ['pointerdown','mousedown','click','touchstart'])for(const el of [dialog,button])el.addEventListener(e,ev=>ev.stopPropagation());
})();
