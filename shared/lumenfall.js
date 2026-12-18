// Lumenfall FX: the Lumenfall renderer's post stack (filmic grade, vignette, FXAA, sharpen; bloom on the 2D games)
// applied on top of any game in the arcade. Load it in <head>, before the game's own scripts.
// Toggle: the "Lumenfall" box in the Graphics panel (F8), or F9 in games without that panel.
(() => {
  'use strict';
  const GAME = location.pathname.split('/').slice(-2)[0];
  // per-game profile: canvases to composite (bottom to top), look, and whether to trace god rays
  const PROFILES = {
    'frostline':        { src: ['#sky', '#world', '#effects'], mode: '3d', rays: true },
    'lost-levels':      { src: ['#view'], mode: '3d', rays: false, bloom: 0, gentle: true },
    'neon-bay-3d':      { src: ['#view'], mode: '3d', rays: true },
    'palmetto-heat':    { src: ['#view'], mode: '3d', rays: true },
    'nitro-pitch':      { src: ['#view'], mode: '3d', rays: true },
    'redline-rally':    { src: ['#view'], mode: '3d', rays: true },
    'stormfall':        { src: ['#view'], mode: '3d', rays: true },
    'backrooms-godot':  { src: ['#canvas'], mode: '3d', rays: false, bloom: 0, gentle: true },
    'pocket-rumble':    { src: ['#view'], mode: '2d' },
    'odd-one-out':      { src: ['#view'], mode: '2d' },
    'nitro-pitch-mini': { src: ['#view'], mode: '2d' },
    'lucky-lane':       { mode: 'css' },
  };
  const P = PROFILES[GAME];
  if (!P) return;
  const KEY = 'arcade.lumenfall';
  const stored = (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
  let enabled = stored === null ? !matchMedia('(pointer: coarse)').matches : stored === '1';

  // Readable WebGL output: the post pass samples the game's canvas after it has been presented.
  const getCtx = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    if (enabled && (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl')) attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true });
    return getCtx.call(this, type, attrs);
  };

  const save = () => { try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch { /* storage off */ } };
  const startedOn = enabled; // WebGL canvases are only readable when the shader was on as the game loaded
  const setEnabled = (v) => {
    if (v && !startedOn) { enabled = true; save(); enabled = false; const b = document.querySelector('#arc-options input[name=lumenfall]'); if (b) b.checked = true; toast('Lumenfall shader turns on next time this game opens'); return; }
    enabled = v; save(); fx && fx.apply(); const b = document.querySelector('#arc-options input[name=lumenfall]'); if (b) b.checked = v; toast(v ? 'Lumenfall shader on' : 'Lumenfall shader off');
  };
  let toastEl, toastT;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:2147483601;background:#101924e6;color:#e5f3ff;font:600 13px system-ui,sans-serif;padding:7px 14px;border-radius:999px;pointer-events:none;transition:opacity .3s'; document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.style.opacity = '1'; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.style.opacity = '0'; }, 1600);
  }
  addEventListener('keydown', (e) => { if (e.key === 'F9') { e.preventDefault(); setEnabled(!enabled); } }, true);

  // ---------- CSS look for page-based games ----------
  function cssMode() {
    const st = document.createElement('style');
    st.textContent = 'html.lumenfall body{filter:saturate(1.14) contrast(1.08) brightness(1.02) sepia(.06)}html.lumenfall::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:2147483000;background:radial-gradient(ellipse at 50% 45%,transparent 50%,rgba(0,0,0,.38) 100%)}';
    document.head.appendChild(st);
    return { apply() { document.documentElement.classList.toggle('lumenfall', enabled); } };
  }

  // ---------- WebGL2 post stack ----------
  const VS = `#version 300 es
  out vec2 uv; void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
  const COPY = `#version 300 es
  precision highp float; in vec2 uv; uniform sampler2D src; out vec4 o; void main(){o=texture(src,vec2(uv.x,1.-uv.y));}`;
  const COMMON = `#version 300 es
  precision highp float; in vec2 uv; uniform sampler2D scene; uniform vec2 res; out vec4 o;
  float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
  vec3 lin(vec3 c){return pow(max(c,0.),vec3(2.2));}
  float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;
  // Light finder (1x1, ping-pong): the bright-weighted centre of the upper screen, eased over time so the
  // rays' source glides with the camera instead of jumping to whatever pixel is brightest this frame.
  const LIGHT = COMMON + `
  uniform sampler2D prevLight; uniform float maxLod, ease;
  void main(){
    vec2 sum=vec2(0.);float sw=0.,peak=0.;
    for(int y=0;y<6;y++)for(int x=0;x<10;x++){
      vec2 q=(vec2(x,y)+.5)/vec2(10.,6.);q.y=.4+q.y*.6;
      float l=lum(textureLod(scene,q,maxLod-3.).rgb);
      float w=smoothstep(.7,.97,l)*(.5+.5*q.y);
      sum+=q*w;sw+=w;peak=max(peak,l);
    }
    // a real light source is a large bright area, not one bright pixel
    float strength=smoothstep(.6,3.5,sw)*smoothstep(.82,.97,peak);
    vec2 target=sw>0.?sum/sw:vec2(.5,.8);
    vec4 prev=texture(prevLight,vec2(.5));
    vec2 pos=prev.z<.02?target:mix(prev.xy,target,ease);
    o=vec4(pos,mix(prev.z,strength,ease*.6),1.);
  }`;
  // god rays: march the bright pass toward the eased light position
  const RAYS = COMMON + `
  uniform sampler2D light;
  void main(){
    vec4 L=texture(light,vec2(.5));float on=L.z;vec2 lp=L.xy;
    if(on<.01){o=vec4(0.);return;}
    vec2 d=(lp-uv)/32.;vec2 p=uv;float dith=ign(gl_FragCoord.xy);p+=d*dith;
    vec3 acc=vec3(0.);float w=1.;
    for(int i=0;i<32;i++){vec3 c=lin(textureLod(scene,p,2.).rgb);acc+=max(c-.6,0.)*w;w*=.95;p+=d;}
    float fall=1.-smoothstep(.0,.7,length((uv-lp)*vec2(res.x/res.y,1.)));
    o=vec4(acc/32.*on*fall*fall,1.);
  }`;
  const FINAL = COMMON + `
  uniform sampler2D rays; uniform float bloomK,raysK,vign,sat,con,sharp,useFxaa,twoD,grade,maxLod;
  vec3 fxaa(vec2 p,vec2 inv){
    const vec3 lw=vec3(.299,.587,.114);
    vec3 nw=texture(scene,p+vec2(-1,-1)*inv).rgb,ne=texture(scene,p+vec2(1,-1)*inv).rgb,sw=texture(scene,p+vec2(-1,1)*inv).rgb,se=texture(scene,p+vec2(1,1)*inv).rgb,m=texture(scene,p).rgb;
    float a=dot(nw,lw),b=dot(ne,lw),c=dot(sw,lw),d=dot(se,lw),e=dot(m,lw);
    float mn=min(e,min(min(a,b),min(c,d))),mx=max(e,max(max(a,b),max(c,d)));
    vec2 dir=vec2(-((a+b)-(c+d)),(a+c)-(b+d));
    float r=max((a+b+c+d)*.03125,1./128.);float rc=1./(min(abs(dir.x),abs(dir.y))+r);
    dir=clamp(dir*rc,vec2(-8.),vec2(8.))*inv;
    vec3 A=.5*(texture(scene,p+dir*(1./3.-.5)).rgb+texture(scene,p+dir*(2./3.-.5)).rgb);
    vec3 B=A*.5+.25*(texture(scene,p-dir*.5).rgb+texture(scene,p+dir*.5).rgb);
    float l=dot(B,lw);return(l<mn||l>mx)?A:B;
  }
  void main(){
    vec2 inv=1./res;vec4 s=texture(scene,uv);
    vec3 c=useFxaa>.5?fxaa(uv,inv):s.rgb;
    vec3 n=texture(scene,uv+vec2(0.,inv.y)).rgb+texture(scene,uv-vec2(0.,inv.y)).rgb+texture(scene,uv+vec2(inv.x,0.)).rgb+texture(scene,uv-vec2(inv.x,0.)).rgb;
    c=clamp(c+(c-n*.25)*sharp,0.,1.);
    vec3 L=lin(c);
    vec3 bloom=vec3(0.);
    for(int i=2;i<=6;i++){float lod=float(i);vec2 px=exp2(lod)*inv;
      vec3 b=lin(textureLod(scene,uv+px*vec2(.5,.5),lod).rgb)+lin(textureLod(scene,uv+px*vec2(-.5,.5),lod).rgb)+lin(textureLod(scene,uv+px*vec2(.5,-.5),lod).rgb)+lin(textureLod(scene,uv+px*vec2(-.5,-.5),lod).rgb);
      vec3 bb=b*.25;float th=twoD>.5?.7:.62;bloom+=bb*smoothstep(th,th+.3,max(bb.r,max(bb.g,bb.b)))*(1.+lod*.1);}
    float avg=lum(lin(textureLod(scene,vec2(.5),maxLod).rgb));
    L+=bloom*bloomK/5.*(1.-smoothstep(.12,.45,avg));
    L+=texture(rays,uv).rgb*raysK;
    // soft filmic shoulder: keeps the game's own exposure, rolls highlights off instead of clipping
    L=L*(1.+L*.12)/(1.+L*.6)*1.48;
    vec3 g=pow(max(L,0.),vec3(1./2.2));
    float l=dot(g,vec3(.2126,.7152,.0722));
    // Lumenfall's split tone: cool shadows, warm highlights
    g*=mix(vec3(1.),mix(vec3(.93,.99,1.09),vec3(1.08,1.,.9),smoothstep(.12,.82,l)),grade);
    l=dot(g,vec3(.2126,.7152,.0722));g=mix(vec3(l),g,sat);
    g=clamp((g-.5)*con+.5,0.,1.);
    vec2 v=uv-.5;g*=1.-dot(v,v)*vign;
    g+=(ign(gl_FragCoord.xy)-.5)/255.;
    o=vec4(g,s.a);
  }`;

  function glMode() {
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;pointer-events:none;display:none;margin:0;border:0;padding:0';
    const gl = getCtx.call(cv, 'webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
    if (!gl) return null;
    const prog = (fs) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); }
      gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
      return { p, u };
    };
    let pc, pr, pf, pl;
    try { pc = prog(COPY); pr = prog(RAYS); pf = prog(FINAL); pl = prog(LIGHT); } catch (e) { console.warn('Lumenfall FX disabled:', e); return null; }
    const vao = gl.createVertexArray();
    const mkTex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); return t; };
    const srcTex = mkTex(), sceneTex = mkTex(), raysTex = mkTex();
    gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sceneFb = gl.createFramebuffer(), raysFb = gl.createFramebuffer();
    // two 1x1 float targets for the eased light (half-float keeps the slow easing from stalling)
    const floatOK = !!gl.getExtension('EXT_color_buffer_float');
    const lightTex = [mkTex(), mkTex()], lightFb = [gl.createFramebuffer(), gl.createFramebuffer()];
    lightTex.forEach((t, i) => {
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      if (floatOK) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 1, 1, 0, gl.RGBA, gl.HALF_FLOAT, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, lightFb[i]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let li = 0, lastT = performance.now();
    let W = 0, H = 0, levels = 1;
    const resize = (w, h) => {
      W = w; H = h; cv.width = w; cv.height = h; levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
      gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
      gl.bindTexture(gl.TEXTURE_2D, raysTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, Math.max(1, w >> 1), Math.max(1, h >> 1), 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, raysFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, raysTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    const look = P.mode === '2d'
      ? { bloomK: P.bloom ?? 0.35, raysK: 0, vign: 0.45, sat: 1.12, con: 1.06, sharp: 0.22, fxaa: 0, twoD: 1, grade: 0.55 }
      : P.gentle // flickering horror lighting: no bloom and a light grade, so strobing lamps aren't amplified
        ? { bloomK: 0, raysK: 0, vign: 0.45, sat: 1.04, con: 1.0, sharp: 0.15, fxaa: 1, twoD: 0, grade: 0.4 }
        // 3D games: no bloom or god rays from this layer. In a finished (already tone-mapped) frame every white wall, cloud and
        // sun glint looks like a light, so any glow here swells and pops as the camera turns. The games keep their own bloom.
        : { bloomK: 0, raysK: 0, vign: 0.6, sat: 1.12, con: 1.06, sharp: 0.3, fxaa: 1, twoD: 0, grade: 1 };
    let sources = [], anchor = null, active = false, rect = '';
    const findSources = () => {
      sources = (P.src || []).map((s) => document.querySelector(s)).filter(Boolean);
      anchor = sources[sources.length - 1] || null;
      if (anchor && cv.previousElementSibling !== anchor) anchor.after(cv);
    };
    // offsetParent is null for position:fixed canvases, so check layout boxes instead
    const visible = (el) => { if (!el.isConnected || !el.width || !el.height || !el.getClientRects().length) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden'; };
    const setSourcesHidden = (h) => { for (const s of sources) { if (h) { if (s.dataset.lfOp === undefined) s.dataset.lfOp = s.style.opacity; s.style.opacity = '0'; } else if (s.dataset.lfOp !== undefined) { s.style.opacity = s.dataset.lfOp; delete s.dataset.lfOp; } } };
    let failed = false;
    const frame = () => {
      requestAnimationFrame(frame);
      if (!enabled || failed) return;
      try { draw(); } catch (e) { failed = true; console.warn('Lumenfall FX stopped:', e); cv.style.display = 'none'; setSourcesHidden(false); }
    };
    const draw = () => {
      if (!anchor || !anchor.isConnected) findSources();
      const vis = sources.filter(visible);
      if (!anchor || !vis.length) { if (active) { cv.style.display = 'none'; setSourcesHidden(false); active = false; } return; }
      if (!active) { cv.style.display = 'block'; active = true; }
      setSourcesHidden(true);
      const r = anchor.getBoundingClientRect(), key = `${r.left}|${r.top}|${r.width}|${r.height}`;
      if (key !== rect) { rect = key; Object.assign(cv.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); const z = getComputedStyle(anchor).zIndex; cv.style.zIndex = z === 'auto' ? '' : z; }
      const w = anchor.width, h = anchor.height;
      if (w !== W || h !== H) resize(w, h);
      // composite the source canvases (premultiplied, bottom to top)
      gl.bindVertexArray(vao);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFb); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(pc.p); gl.uniform1i(pc.u.src, 0); gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      for (const s of vis) { gl.bindTexture(gl.TEXTURE_2D, srcTex); try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s); } catch { continue; } gl.drawArrays(gl.TRIANGLES, 0, 3); }
      gl.disable(gl.BLEND);
      gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.generateMipmap(gl.TEXTURE_2D);
      // god rays
      const now = performance.now(), dts = Math.min(0.1, (now - lastT) / 1000); lastT = now;
      if (P.rays && look.raysK && floatOK) {
        // ease the light source toward this frame's estimate
        gl.bindFramebuffer(gl.FRAMEBUFFER, lightFb[1 - li]); gl.viewport(0, 0, 1, 1);
        gl.useProgram(pl.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.uniform1i(pl.u.scene, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lightTex[li]); gl.uniform1i(pl.u.prevLight, 1);
        gl.uniform2f(pl.u.res, W, H); gl.uniform1f(pl.u.maxLod, levels - 1); gl.uniform1f(pl.u.ease, 1 - Math.exp(-dts * 2.2));
        gl.drawArrays(gl.TRIANGLES, 0, 3); li = 1 - li;
        gl.bindFramebuffer(gl.FRAMEBUFFER, raysFb); gl.viewport(0, 0, Math.max(1, W >> 1), Math.max(1, H >> 1));
        gl.useProgram(pr.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.uniform1i(pr.u.scene, 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lightTex[li]); gl.uniform1i(pr.u.light, 1);
        gl.uniform2f(pr.u.res, W, H);
        gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
      } else { gl.bindFramebuffer(gl.FRAMEBUFFER, raysFb); gl.clear(gl.COLOR_BUFFER_BIT); }
      // final
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(pf.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.uniform1i(pf.u.scene, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, raysTex); gl.uniform1i(pf.u.rays, 1);
      gl.uniform2f(pf.u.res, W, H); gl.uniform1f(pf.u.bloomK, look.bloomK); gl.uniform1f(pf.u.raysK, P.rays && floatOK ? look.raysK : 0);
      gl.uniform1f(pf.u.vign, look.vign); gl.uniform1f(pf.u.sat, look.sat); gl.uniform1f(pf.u.con, look.con);
      gl.uniform1f(pf.u.sharp, look.sharp); gl.uniform1f(pf.u.useFxaa, look.fxaa); gl.uniform1f(pf.u.twoD, look.twoD); gl.uniform1f(pf.u.grade, look.grade); gl.uniform1f(pf.u.maxLod, levels - 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.activeTexture(gl.TEXTURE0);
    };
    requestAnimationFrame(frame);
    return {
      apply() {
        if (!enabled) { cv.style.display = 'none'; setSourcesHidden(false); active = false; }
      },
    };
  }

  let fx = null;
  const start = () => {
    fx = P.mode === 'css' ? cssMode() : glMode();
    if (fx) fx.apply();
    // add the switch to the shared Graphics panel (F8) where a game has one
    const tryPanel = () => {
      const form = document.querySelector('#arc-options form'); if (!form) return false;
      if (form.querySelector('input[name=lumenfall]')) return true;
      const lab = document.createElement('label'); lab.innerHTML = 'Lumenfall shader<input name="lumenfall" type="checkbox">';
      const box = lab.querySelector('input'); box.checked = enabled;
      box.addEventListener('input', (e) => { e.stopPropagation(); setEnabled(box.checked); });
      form.querySelector('header').after(lab); return true;
    };
    if (!tryPanel()) { let n = 0; const t = setInterval(() => { if (tryPanel() || ++n > 40) clearInterval(t); }, 250); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
