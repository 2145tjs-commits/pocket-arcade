// The title screen: an old government research terminal on a desk in an abandoned office, built in 3D.
// The menu is drawn into a 640x480 canvas as a phosphor terminal and shown on the CRT's curved glass by a shader
// (scanlines, an RGB phosphor mask that resolves only up close, barrel distortion, rounded corners, chroma bleed,
// interference, sync tears, flicker, glass reflections, power on and off). Keyboard, mouse and touch all work.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';

const W = 640, H = 480, ROWS = 21, LH = 22, CW = 12; // the terminal: 64 columns by 24 rows of VT323
const GREEN = '#7dffa0', DIM = '#3fbd5e', FAINT = '#24803e', AMBER = '#ffb347';

export async function createCRT({ renderer, TX, actions, sound, cheap }) {
  const KEYS = { list: [], mesh: null };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020202);
  scene.fog = new THREE.FogExp2(0x060605, 0.16);
  const cam = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.02, 40);
  const SEAT = new THREE.Vector3(0.02, 1.18, 0.6), LOOK = new THREE.Vector3(-0.01, 1.0, -0.3);
  // once the terminal is up the operator leans in to read it: close enough that the type is legible, the set and the desk still around it
  const NEAR = new THREE.Vector3(0.0, 1.16, 0.3), NLOOK = new THREE.Vector3(-0.01, 1.065, -0.3);

  /* ---------------- materials ---------------- */
  const cnv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const canvasTex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  // the keyboard and mouse are the only things built here: aged beige plastic with a little grime in it
  function plastic(tint) {
    const c = cnv(256, 256), g = c.getContext('2d'); g.fillStyle = tint; g.fillRect(0, 0, 256, 256);
    const id = g.getImageData(0, 0, 256, 256); for (let i = 0; i < id.data.length; i += 4) { const n = (rnd() - 0.5) * 9; id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n * 0.7; } g.putImageData(id, 0, 0);
    for (let k = 0; k < 14; k++) { const x = rnd() * 256, y = rnd() * 256, r = 20 + rnd() * 70, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(120,95,50,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
    return new THREE.MeshStandardMaterial({ map: canvasTex(c), roughness: 0.58, metalness: 0 });
  }
  const keyMat = plastic('#e9e0c8'), greyKey = plastic('#a49b85'), caseMat = plastic('#d2c6a4');
  const cable = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.45 });
  const wall = new THREE.MeshStandardMaterial({ map: TX.officeWall || null, normalMap: TX.officeWallN || null, color: 0xc4bdaa, roughness: 0.88 });
  const carpet = new THREE.MeshStandardMaterial({ map: TX.officeCarpet || null, normalMap: TX.officeCarpetN || null, color: 0x8f8d84, roughness: 1 });
  const ceil = new THREE.MeshStandardMaterial({ map: TX.ceiling || null, color: 0xb9b4a4, roughness: 0.95 });
  const rep = (m, x, y) => { for (const k of ['map', 'normalMap']) if (m[k]) { m[k] = m[k].clone(); m[k].wrapS = m[k].wrapT = THREE.RepeatWrapping; m[k].repeat.set(x, y); m[k].needsUpdate = true; } };
  rep(wall, 3, 1); rep(carpet, 5, 5); rep(ceil, 3.3, 3.3);

  /* ---------------- the room behind the set: rendered offline in Blender (Cycles) ----------------
     Three light layers of the same frame, linear and halved for headroom: what the room gets from the red sign and the
     doorway (amb), from the ceiling tube (tube) and from the CRT (screen). They're mixed live, so the tube still
     flickers and the desk only glows green while the set is on. The glass itself is drawn on top in 3D from a camera
     that matches Blender's exactly; the set is kept as a depth mask so its bezel still covers the glass's edge. */
  const PRE = { cam: new THREE.Vector3(0.0, 1.17, 0.36), look: new THREE.Vector3(-0.01, 1.06, -0.3), tanH: Math.tan(Math.PI / 6), aspect: 2 };
  const BG = await (async () => {
    const tl = new THREE.TextureLoader(), ld = (n) => new Promise((res) => tl.load('title/' + n + '.webp', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, () => res(null)));
    const [a, tu, sc] = await Promise.all(['amb', 'tube', 'screen'].map(ld)); return a && tu && sc ? { a, t: tu, s: sc } : null;
  })();
  /* ---------------- the office: photoscanned furniture (Poly Haven, CC0); only the set is needed over the render ---------------- */
  const loader = new GLTFLoader();
  const load = (n) => (BG && n !== 'television_02' ? Promise.resolve(null) : new Promise((res) => loader.load('models/ph/' + n + '.glb', (g) => res(g.scene), undefined, () => res(null))));
  const [tv, desk, fixture, notepads, lamp, plant, chair, box, shelves] = await Promise.all(['television_02', 'metal_office_desk', 'mounted_fluorescent_lights', 'office_notepads', 'desk_lamp_arm_01', 'potted_plant_01', 'SchoolChair_01', 'cardboard_box_01', 'steel_frame_shelves_01'].map(load));
  const place = (o, x, y, z, ry = 0, s = 1) => { if (!o) return null; o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); o.traverse((m) => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } }); scene.add(o); return o; };
  const room = new THREE.Group(); scene.add(room);
  { const fl = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), carpet); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; room.add(fl);
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), ceil); cl.rotation.x = Math.PI / 2; cl.position.y = 2.7; room.add(cl);
    for (const [x, z, ry] of [[0, -1.5, 0], [-2.3, 0, Math.PI / 2], [2.6, 0, -Math.PI / 2], [0, 3, Math.PI]]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(8, 2.7), wall); w.position.set(x, 1.35, z); w.rotation.y = ry; w.receiveShadow = true; room.add(w); } }
  const DESK_TOP = 0.788;
  place(desk, 0, 0, -0.2);
  place(tv, 0, DESK_TOP, -0.38, 0, 1.2);
  if (notepads) notepads.children.slice(3).forEach((c) => notepads.remove(c));
  place(notepads, -0.45, DESK_TOP, -0.12, 0.5, 0.75);
  place(lamp, -0.88, DESK_TOP, -0.72, 0.9, 0.85);
  place(plant, 1.55, 0, -1.05, 0.5, 0.9);
  place(chair, -1.25, 0, 0.35, 2.2);
  place(box, 1.2, 0.177, 0.2, 0.7); place(box?.clone(), 1.05, 0.177, -0.35, -0.2); place(box?.clone(), 1.1, 0.53, -0.1, 0.4, 0.9);
  place(shelves, -1.6, 0, -1.25, 0, 0.1);
  if (fixture) { const one = fixture.children.find((c) => c.isMesh || c.children.length) || fixture; fixture.children.slice().forEach((c) => { if (c !== one) fixture.remove(c); }); one.position.set(0, 0, 0); }
  place(fixture, -0.35, 2.7, -0.55, Math.PI / 2, 1.3);
  const fixDead = fixture ? place(fixture.clone(), 1.2, 2.7, 1.2, Math.PI / 2, 1.3) : null;
  // the monitor's own lamp and the glass: where they sit on the scanned television
  const mon = tv || new THREE.Group();
  const SC = { x: -0.002, y: 0.252, z: 0.104, w: 0.288, h: 0.226 };
  // cables out of the back of the set: power and video, sagging off the back of the desk
  const tube = (pts, r) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 48, r, 8), cable); m.castShadow = true; scene.add(m); return m; };
  tube([[0.06, 0.93, -0.58], [0.12, 0.82, -0.66], [0.25, DESK_TOP + 0.004, -0.62], [0.55, DESK_TOP + 0.004, -0.6], [0.9, DESK_TOP - 0.01, -0.66], [0.98, 0.4, -0.66], [1.0, 0.01, -0.6]], 0.006);
  tube([[-0.05, 0.9, -0.58], [-0.16, 0.8, -0.65], [-0.35, DESK_TOP + 0.004, -0.6], [-0.8, DESK_TOP + 0.004, -0.62], [-0.98, 0.45, -0.66], [-1.0, 0.01, -0.7]], 0.008);
  const ledMat = new THREE.MeshBasicMaterial({ color: 0x45ff6a });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 10, 8), ledMat); led.position.set(0.135, 0.062, 0.123); mon.add(led);
  const ledLight = new THREE.PointLight(0x45ff6a, 0.002, 0.1, 2); ledLight.position.set(0.135, 0.062, 0.14); mon.add(ledLight);

  /* ---------------- the glass ---------------- */
  const term = cnv(W, H), tg = term.getContext('2d');
  const termTex = new THREE.CanvasTexture(term); termTex.colorSpace = THREE.SRGBColorSpace; termTex.minFilter = THREE.LinearFilter; termTex.generateMipmaps = false;
  // a tube face bulges towards you: the middle stands proud and the edges meet the bezel
  function glassGeo() {
    const g = new THREE.PlaneGeometry(SC.w, SC.h, 40, 30), p = g.attributes.position, R = 0.5, e = Math.sqrt(R * R - (SC.w * SC.w + SC.h * SC.h) / 4);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sqrt(R * R - x * x - y * y) - e); }
    g.computeVertexNormals(); return g;
  }
  const U = { map: { value: termTex }, time: { value: 0 }, power: { value: 0 }, tear: { value: 0 }, tearY: { value: 0.5 }, flick: { value: 0 }, light: { value: new THREE.Vector3(-0.35, 2.65, -0.55) }, roomLevel: { value: 1 } };
  const screenMat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: `varying vec2 vUv; varying vec3 vN, vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform sampler2D map; uniform float time, power, tear, tearY, flick, roomLevel; uniform vec3 light; varying vec2 vUv; varying vec3 vN, vW;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      void main(){
        vec2 c = vUv - 0.5; float r2 = dot(c, c);
        vec2 uv = 0.5 + c * (1.0 + 0.10 * r2 + 0.04 * r2 * r2);                   // the tube's barrel
        float sy = smoothstep(0.35, 1.0, power), sx = smoothstep(0.0, 0.45, power); // on: a line opens into the picture; off: it shrinks away
        vec2 cc = (uv - 0.5) / vec2(max(sx, 0.004), max(sy, 0.004)); vec2 puv = 0.5 + cc;
        float band = exp(-pow((puv.y - tearY) * 18.0, 2.0)) * tear;                // a sync tear: a band of lines slips sideways
        puv.x += band * (0.04 + 0.02 * sin(puv.y * 300.0 + time * 40.0)) + (h(vec2(floor(puv.y * 240.0), floor(time * 30.0))) - 0.5) * 0.0012;
        float edge = box(c * 1.02, vec2(0.5), 0.06);
        vec3 col = vec3(0.0);
        if (abs(cc.x) <= 0.5 && abs(cc.y) <= 0.5) {
          float ca = 0.0012 + 0.0025 * r2;
          col = vec3(texture2D(map, puv + vec2(ca, 0.0)).r, texture2D(map, puv).g, texture2D(map, puv - vec2(ca, 0.0)).b);
          col += 0.09 * texture2D(map, puv + vec2(0.0, 0.004)).rgb;                // a little bleed down the lines
          col *= 0.85 + 0.75 * pow(sin(puv.y * 3.14159 * 240.0), 2.0);            // 240 scanlines, phosphor driven hard
          float f = fract(puv.x * 640.0), fw = fwidth(puv.x * 1920.0);              // RGB phosphor stripes, only where they resolve
          vec3 tri = vec3(step(f, 0.333), step(0.333, f) * step(f, 0.666), step(0.666, f));
          col *= mix(vec3(1.0), 0.4 + tri * 1.8, (1.0 - smoothstep(0.6, 1.6, fw)) * 0.85);
          col += (h(puv * 640.0 + time) - 0.5) * 0.035;                            // interference
          col += vec3(0.0, 0.03, 0.012) * (0.5 + 0.5 * sin(puv.y * 9.0 - time * 3.0)); // the hum bar rolling up
          col *= (0.95 + flick) * (1.0 - 0.45 * smoothstep(0.1, 0.34, r2));        // brightness wander, dimmer corners
          col += vec3(0.1, 0.45, 0.18) * smoothstep(0.012, 0.0, abs(cc.y) * sy) * (1.0 - step(0.999, power)) * step(0.02, power) * step(abs(cc.x), 0.5);
        }
        col = max(col, vec3(0.0));
        col *= 1.0 - smoothstep(-0.008, 0.0, edge);                                // the tube's rounded corners
        col += vec3(0.010, 0.016, 0.012) * (1.0 - smoothstep(-0.01, 0.0, edge));    // dead glass is dark grey-green, not black
        vec3 V = normalize(cameraPosition - vW), N = normalize(vN), Rf = reflect(-V, N);
        float fr = pow(1.0 - max(dot(N, V), 0.0), 4.0), spec = pow(max(dot(Rf, normalize(light - vW)), 0.0), 80.0);
        col += vec3(0.75, 0.78, 0.72) * (spec * 0.35 * roomLevel) + vec3(0.05, 0.055, 0.05) * fr;   // the ceiling tube caught in the glass
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const screen = new THREE.Mesh(glassGeo(), screenMat); screen.name = 'crtGlass'; screen.position.set(SC.x, SC.y, SC.z); mon.add(screen);
  const glow = new THREE.PointLight(0xa8ffc0, 0, 1.4, 2); glow.position.set(SC.x, SC.y - 0.06, SC.z + 0.45); mon.add(glow); // a faint spill on the keyboard and desk

  /* ---------------- keyboard and mouse ---------------- */
  const kb = new THREE.Group(); kb.position.set(-0.02, DESK_TOP, 0.12); kb.rotation.x = 0.05; scene.add(kb);
  { // the case: a low wedge with rounded corners
    const sh = new THREE.Shape(), w = 0.46, d = 0.175, r = 0.012;
    sh.moveTo(-w / 2 + r, -d / 2); sh.lineTo(w / 2 - r, -d / 2); sh.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r); sh.lineTo(w / 2, d / 2 - r); sh.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2); sh.lineTo(-w / 2 + r, d / 2); sh.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r); sh.lineTo(-w / 2, -d / 2 + r); sh.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3 }); g.rotateX(-Math.PI / 2);
    const base = new THREE.Mesh(g, caseMat); base.castShadow = base.receiveShadow = true; kb.add(base);
    // sculpted keycaps: narrower at the top, dished, in rows that step up towards the back
    const cap = new THREE.BoxGeometry(0.0168, 0.012, 0.0168, 2, 1, 2), cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) { const y = cp.getY(i); if (y > 0) { cp.setX(i, cp.getX(i) * 0.78); cp.setZ(i, cp.getZ(i) * 0.78); if (Math.abs(cp.getX(i)) < 0.002 && Math.abs(cp.getZ(i)) < 0.002) cp.setY(i, y - 0.0012); } }
    cap.computeVertexNormals(); cap.translate(0, 0.006, 0);
    const keys = [], rows = [[14, 0], [14, 0.005], [13, 0.009], [12, 0.013], [11, 0.018]];
    rows.forEach(([cnt, off], rr) => { for (let k = 0; k < cnt; k++) keys.push([-0.2 + off + k * 0.0192, -0.062 + rr * 0.0192, 0.022 + rr * 0.0016, k === 0 || k === cnt - 1]); });
    const im = new THREE.InstancedMesh(cap, keyMat, keys.length), ig = new THREE.InstancedMesh(cap, greyKey, keys.length), o = new THREE.Object3D(); let a = 0, b = 0;
    for (const [x, z, y, grey] of keys) { o.position.set(x, y, z); o.rotation.x = 0.05; o.updateMatrix(); if (grey) ig.setMatrixAt(b++, o.matrix); else im.setMatrixAt(a++, o.matrix); }
    im.count = a; ig.count = b; im.castShadow = ig.castShadow = true; im.receiveShadow = ig.receiveShadow = true; kb.add(im, ig);
    const space = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.011, 0.0168), keyMat); space.position.set(-0.03, 0.028, 0.034); kb.add(space);
    for (let k = 0; k < 4; k++) { const fk = new THREE.Mesh(cap, greyKey); fk.position.set(0.13 + (k % 2) * 0.0192, 0.03, -0.062 + Math.floor(k / 2) * 0.0192); kb.add(fk); }
  }
  { // a two-button mouse on a worn pad, its cord running off behind the set
    const pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push(new THREE.Vector2(0.03 * Math.sin(Math.PI * Math.min(1, t * 1.05)) + 0.0001, t * 0.028)); }
    const mg = new THREE.LatheGeometry(pts, 24); mg.scale(1, 1, 1.75);
    const ms = new THREE.Mesh(mg, caseMat); ms.position.set(0.36, DESK_TOP + 0.003, 0.16); ms.castShadow = true; scene.add(ms);
    const split = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.004, 0.03), cable); split.position.set(0.36, DESK_TOP + 0.03, 0.125); scene.add(split);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.003, 0.19), new THREE.MeshStandardMaterial({ color: 0x27324a, roughness: 1 })); pad.position.set(0.36, DESK_TOP + 0.0015, 0.16); pad.receiveShadow = true; scene.add(pad);
    tube([[0.36, DESK_TOP + 0.012, 0.11], [0.35, DESK_TOP + 0.006, 0.02], [0.28, DESK_TOP + 0.003, -0.1], [0.22, DESK_TOP + 0.003, -0.3], [0.12, DESK_TOP + 0.06, -0.58]], 0.0022);
    tube([[-0.02, DESK_TOP + 0.02, 0.03], [0.0, DESK_TOP + 0.004, -0.06], [-0.08, DESK_TOP + 0.003, -0.3], [-0.1, DESK_TOP + 0.05, -0.58]], 0.0025);
  }
  // a typed memo with a red stamp, left by whoever sat here last
  const memo = (() => { const c = cnv(256, 340), g = c.getContext('2d'); g.fillStyle = '#e6e0cc'; g.fillRect(0, 0, 256, 340); g.fillStyle = '#2a2a2a'; g.font = '10px Courier New';
    const ls = ['MERIDIAN RESEARCH DIVISION', 'INTERNAL - DO NOT COPY', '', 'RE: SUBJECT 0451 / TAPE 12', 'Footage recovered from', 'sub-level. Audio shows', 'a fluorescent hum at', '60Hz with no source.', '', 'Do not play the tape', 'unsupervised.', '', '██████ ████ ██████', '████ ███████ ████']; ls.forEach((l, i) => g.fillText(l, 18, 30 + i * 15));
    g.strokeStyle = 'rgba(160,20,20,0.7)'; g.lineWidth = 3; g.strokeRect(150, 250, 90, 34); g.fillStyle = 'rgba(160,20,20,0.75)'; g.font = 'bold 13px Arial'; g.fillText('CLASSIFIED', 156, 272); return canvasTex(c); })();
  { const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.2), new THREE.MeshStandardMaterial({ map: memo, roughness: 0.9 })); pm.rotation.set(-Math.PI / 2, 0, 0.22); pm.position.set(0.52, DESK_TOP + 0.001, 0.05); pm.receiveShadow = true; scene.add(pm); }

  /* ---------------- light ---------------- */
  scene.add(new THREE.HemisphereLight(0x9aa2aa, 0x15120d, 0.07));
  const tube1 = new THREE.PointLight(0xe8efff, 2.3, 6, 1.6); tube1.position.set(-0.35, 2.55, -0.55); scene.add(tube1); // one working tube, behind and to the left of the set
  const fill = new THREE.PointLight(0xffe2b0, 0.35, 5, 2); fill.position.set(1.6, 1.6, 1.8); scene.add(fill); // a little daylight from a doorway behind you
  // a fluorescent panel throws soft light: no hard shadow from it
  const fixGlow = [];
  if (fixture) fixture.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0xf2f6ff); m.material.emissiveIntensity = 0; fixGlow.push(m.material); } });
  const fix = { material: { color: { setScalar(v) { for (const m of fixGlow) m.emissiveIntensity = 0.55 * v; } } } };
  const bgU = { tA: { value: BG?.a }, tT: { value: BG?.t }, tS: { value: BG?.s }, gA: { value: 1 }, gT: { value: 1 }, gS: { value: 1 }, off: { value: new THREE.Vector2() }, scl: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, fade: { value: 1 } };
  const bgScene = new THREE.Scene(), bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  if (BG) {
    const bgMat = new THREE.ShaderMaterial({ uniforms: bgU, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        uniform sampler2D tA, tT, tS; uniform float gA, gT, gS, time, fade; uniform vec2 off, scl; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 uv = off + vUv * scl; vec3 c = vec3(0.0);
          if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) c = (texture2D(tA, uv).rgb * gA + texture2D(tT, uv).rgb * gT + texture2D(tS, uv).rgb * gS) * 2.0;
          c = clamp(c / (1.0 + c) * 1.25, 0.0, 1.0);                                                                  // a soft shoulder, the look the render was judged by
          vec2 q = vUv - 0.5; c *= 1.0 - 0.22 * smoothstep(0.3, 0.9, dot(q, q) * 2.0);
          c *= 1.0 + (h(floor(vUv * vec2(960.0, 540.0)) + fract(time * 9.0) * 17.0) - 0.5) * 0.06;                    // a little grain
          gl_FragColor = vec4(c * fade, 1.0);
          #include <colorspace_fragment>
        }` });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat); quad.frustumCulled = false; bgScene.add(quad);
  }
  /* ---------------- the terminal ---------------- */
  const fontReady = (async () => { try { const f = new FontFace('VT323', 'url(fonts/VT323.woff2)'); await f.load(); document.fonts.add(f); } catch { /* falls back to monospace */ } })();
  const photos = {}; // surveillance stills of each level, made green and grainy once
  function photo(lid) {
    if (photos[lid] !== undefined) return photos[lid];
    photos[lid] = null; const im = new Image(); im.onload = () => {
      const c = cnv(192, 144), g = c.getContext('2d'); g.drawImage(im, 0, 0, 192, 144); const d = g.getImageData(0, 0, 192, 144);
      for (let i = 0; i < d.data.length; i += 4) { const l = (0.3 * d.data[i] + 0.59 * d.data[i + 1] + 0.11 * d.data[i + 2]) / 255, n = (Math.random() - 0.5) * 0.18, v = Math.max(0, Math.min(1, l * 1.25 + n)); const q = Math.round(v * 5) / 5; d.data[i] = 30 * q; d.data[i + 1] = 255 * q; d.data[i + 2] = 110 * q; }
      g.putImageData(d, 0, 0); photos[lid] = c; };
    im.src = 'archive/L' + lid + '.jpg'; return null;
  }
  const S = { view: 'boot', sel: 0, boot: 0, bootLines: [], items: [], hover: -1, msg: '', msgT: 0, confirm: null, settings: [], archive: 0, t: 0, scroll: 0 };
  const BOOT = ['MERIDIAN RESEARCH // ARCHIVE TERMINAL v3.11', '(C) 1994  ALL ACCESS IS LOGGED', '', 'MEMORY TEST ............... 640K OK', 'MOUNT /ARCHIVE/LEVELS ......... OK', 'MOUNT /ARCHIVE/TAPES .......... OK', 'TAPE INTEGRITY ...... 3 FILES CORRUPT', 'RESTORE SESSION ............. DONE', ''];
  const GLYPH = '▓▒░#%&@$?!/\\<>';
  const corrupt = (s, amt) => s.replace(/[A-Z0-9]/g, (ch) => (Math.random() < amt ? GLYPH[(Math.random() * GLYPH.length) | 0] : ch));
  function line(text, row, col = 2, color = GREEN, inverse = false) {
    const x = col * CW, y = row * LH;
    if (inverse) { tg.fillStyle = color; tg.fillRect(x - 4, y + 2, Math.max(text.length * CW + 8, 40), LH - 1); tg.fillStyle = '#031006'; }
    else tg.fillStyle = color;
    tg.fillText(text, x, y + 17);
  }
  function menuItems() {
    const it = [];
    if (actions.hasContinue()) it.push({ id: 'continue', label: 'CONTINUE', note: actions.continueLabel() });
    it.push({ id: 'new', label: 'NEW GAME' }, { id: 'archive', label: 'LEVEL ARCHIVE' }, { id: 'settings', label: 'SETTINGS' }, { id: 'controls', label: 'CONTROLS' }, { id: 'online', label: 'PLAY ONLINE' }, { id: 'arcade', label: 'RETURN TO ARCADE' });
    return it;
  }
  function draw(dt) {
    // phosphor persistence: the last frame fades rather than vanishing
    tg.globalCompositeOperation = 'source-over'; tg.fillStyle = 'rgba(1,6,3,0.55)'; tg.fillRect(0, 0, W, H);
    tg.font = '25px VT323, "Courier New", monospace'; tg.textBaseline = 'alphabetic';
    S.items = []; const blink = Math.floor(S.t * 2.2) % 2 === 0;
    if (S.view === 'boot') {
      const n = Math.min(BOOT.length, Math.floor(S.boot * 9));
      for (let k = 0; k < n; k++) line(BOOT[k], 1 + k, 2, k === 6 ? AMBER : k < 2 ? GREEN : DIM);
      if (blink) line('█', 1 + n, 2);
      if (S.boot > BOOT.length / 9 + 0.6) { S.view = 'main'; S.sel = 0; }
      return;
    }
    line('MERIDIAN // SUBJECT RECOVERY', 1, 2, DIM);
    line('─'.repeat(48), 2, 2, FAINT);
    if (S.view === 'main') {
      const it = menuItems(); line('SELECT AN OPERATION:', 4, 2, DIM);
      it.forEach((m, k) => { const on = k === S.sel, row = 6 + k * 2; line((on ? '> ' : '  ') + m.label, row, 3, on ? GREEN : DIM, on); if (m.note) line('[' + m.note + ']', row, 24, on ? GREEN : FAINT); S.items.push({ k, row }); });
      const best = actions.best(); if (best) line('BEST RECOVERY TIME  ' + best, 19, 2, FAINT);
      line('C:\\ARCHIVE>' + (blink ? '█' : ' '), 20, 2, DIM);
      // the case file beside the menu: who is missing, where the signal was last heard, the terminal clock
      { const px = 33 * CW, py = 5 * LH, L = actions.levels(), got = L.filter((l) => l.unlocked).length, d = new Date();
        tg.strokeStyle = FAINT; tg.strokeRect(px - 6, py - 4, 19 * CW + 6, 9 * LH + 2);
        const p2 = (n) => String(n).padStart(2, '0');
        line('CASE FILE 0451', 5.2, 33, DIM);
        line('STATUS', 7, 33, FAINT); line(actions.hasContinue() ? 'MISSING' : 'NOT FILED', 7, 41, AMBER);
        line('LAST SIGNAL', 8.5, 33, FAINT); line((actions.hasContinue() ? actions.continueLabel() : '--').toUpperCase().slice(0, 18), 9.5, 33, DIM);
        line('FILES', 11, 33, FAINT); line(got + ' / ' + L.length + ' OPEN', 11, 41, DIM);
        line(p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + '-94 ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()), 12.8, 33, FAINT); }
      if (Math.random() < 0.01) line(corrupt('SUBJECT 0451 LAST SEEN: SUBLEVEL 0', 0.5), 17, 22, FAINT);
    } else if (S.view === 'archive') {
      const L = actions.levels(); line('/ARCHIVE/LEVELS', 3, 2, DIM);
      L.forEach((l, k) => { const on = k === S.sel, row = 5 + k * 1.5;
        const label = l.unlocked ? (l.num + ' ' + l.name).slice(0, 30) : corrupt(l.num + '  ' + 'ENCRYPTED FILE', 0.35);
        line((on ? '>' : ' ') + label, row, 2, l.unlocked ? (on ? GREEN : DIM) : FAINT, on && l.unlocked); S.items.push({ k, row }); });
      const l = L[S.sel];
      if (l) { const px = 34 * CW, py = 4 * LH, ph = photo(l.lid);
        tg.strokeStyle = DIM; tg.strokeRect(px - 2, py - 2, 196, 148);
        if (l.unlocked && ph) { tg.globalAlpha = 0.92; tg.drawImage(ph, px, py); tg.globalAlpha = 1; }
        else { for (let k = 0; k < 600; k++) { tg.fillStyle = Math.random() < 0.5 ? FAINT : '#0a2a12'; tg.fillRect(px + Math.random() * 192, py + Math.random() * 144, 2, 2); } tg.fillStyle = DIM; tg.fillText('NO SIGNAL', px + 62, py + 78); }
        tg.fillStyle = GREEN; tg.fillText('CAM-' + String(l.lid * 7 + 3).padStart(2, '0') + '  ' + (blink ? 'REC ●' : 'REC'), px + 4, py + 16);
        const wrap = (txt, n) => { const out = []; let cur = ''; for (const w of txt.split(/\s+/)) { if ((cur + ' ' + w).trim().length > n) { out.push(cur.trim()); cur = w; } else cur += ' ' + w; } if (cur.trim()) out.push(cur.trim()); return out; };
        const info = l.unlocked ? [l.num, ...wrap(l.name, 18), l.cls, ...wrap(l.env.join(' '), 18)].slice(0, 9) : ['ACCESS DENIED', 'REACH THIS LEVEL', 'TO DECRYPT', 'THE FILE'];
        info.forEach((s, k) => line(s.slice(0, 18), 11 + k, 34, s.startsWith('CLASS') ? AMBER : k < 2 ? GREEN : DIM));
      }
      line('[ENTER] START   [ESC] BACK', 20, 2, FAINT);
    } else if (S.view === 'settings') {
      S.settings = actions.settings(); line('/SYSTEM/SETTINGS', 3, 2, DIM);
      const top = Math.max(0, Math.min(S.sel - 7, S.settings.length - 14));
      S.settings.slice(top, top + 14).forEach((o, i) => { const k = top + i, on = k === S.sel, row = 5 + i;
        line((on ? '> ' : '  ') + o.label.toUpperCase().slice(0, 20), row, 2, on ? GREEN : DIM, on); line((on ? '< ' : '  ') + o.value().toUpperCase().slice(0, 14) + (on ? ' >' : ''), row, 30, on ? GREEN : DIM); S.items.push({ k, row }); });
      line('[←/→] CHANGE   [ESC] BACK', 20, 2, FAINT);
    } else if (S.view === 'controls') {
      line('/SYSTEM/CONTROLS', 3, 2, DIM);
      actions.controls().forEach(([a, b], k) => { line(a.toUpperCase().slice(0, 22), 5 + k, 2, DIM); line(b.toUpperCase().slice(0, 25), 5 + k, 25, GREEN); });
      line('[ESC] BACK', 20, 2, FAINT);
    } else if (S.view === 'confirm') {
      line('A SAVED SESSION EXISTS.', 8, 6, AMBER); line('STARTING A NEW GAME WILL OVERWRITE IT.', 9, 6, DIM);
      line('OVERWRITE?  [Y] YES   [N] NO' + (blink ? '█' : ''), 12, 6, GREEN);
    }
    if (S.msgT > 0) { S.msgT -= dt; line(S.msg, 19, 2, AMBER); }
  }

  /* ---------------- input ---------------- */
  function click() { sound?.key(); }
  function act(i) {
    if (S.view === 'main') {
      const it = menuItems()[i]; if (!it) return; click();
      if (it.id === 'continue') enter(() => actions.continueGame());
      else if (it.id === 'new') { if (actions.hasContinue()) { S.view = 'confirm'; } else enter(() => actions.newGame()); }
      else if (it.id === 'archive') { S.view = 'archive'; S.sel = 0; }
      else if (it.id === 'settings') { S.view = 'settings'; S.sel = 0; }
      else if (it.id === 'controls') { S.view = 'controls'; }
      else if (it.id === 'online') actions.online();
      else if (it.id === 'arcade') powerOff(() => actions.arcade());
    } else if (S.view === 'archive') {
      const l = actions.levels()[i]; click(); if (!l) return;
      if (!l.unlocked) { S.msg = 'ACCESS DENIED: FILE ENCRYPTED'; S.msgT = 2; sound?.deny(); return; }
      enter(() => actions.startLevel(l.lid));
    } else if (S.view === 'settings') { const o = S.settings[i]; if (o) { o.change(1); click(); } }
  }
  function back() { click(); if (S.view === 'main' || S.view === 'boot') return; S.view = 'main'; S.sel = 0; }
  function onKey(e) {
    if (!api.active || ANIM.enter) return false;
    const k = e.code;
    if (S.view === 'boot') { S.boot = 99; return true; }
    if (S.view === 'confirm') { if (k === 'KeyY' || k === 'Enter') { click(); enter(() => actions.newGame()); } else if (k === 'KeyN' || k === 'Escape') { click(); S.view = 'main'; } return true; }
    const n = S.view === 'main' ? menuItems().length : S.view === 'archive' ? actions.levels().length : S.view === 'settings' ? S.settings.length : 0;
    if (k === 'ArrowUp' || k === 'KeyW') { S.sel = (S.sel - 1 + n) % Math.max(n, 1); click(); }
    else if (k === 'ArrowDown' || k === 'KeyS') { S.sel = (S.sel + 1) % Math.max(n, 1); click(); }
    else if ((k === 'ArrowLeft' || k === 'KeyA') && S.view === 'settings') { S.settings[S.sel]?.change(-1); click(); }
    else if ((k === 'ArrowRight' || k === 'KeyD') && S.view === 'settings') { S.settings[S.sel]?.change(1); click(); }
    else if (k === 'Enter' || k === 'Space') act(S.sel);
    else if (k === 'Escape' || k === 'Backspace') back();
    else return false;
    return true;
  }
  // pointer: find where on the glass, undo the tube's barrel, and see which row is there
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hitRow(cx, cy) {
    ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1); ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObject(screen)[0]; if (!hit) return null;
    const c = hit.uv.clone().subScalar(0.5), r2 = c.lengthSq(); const u = c.multiplyScalar(1 + 0.13 * r2 + 0.03 * r2 * r2).addScalar(0.5);
    const y = (1 - u.y) * H, row = y / LH;
    return S.items.find((it) => row >= it.row && row < it.row + (S.view === 'archive' ? 1.5 : S.view === 'main' ? 2 : 1)) || { k: -1, screen: true, x: u.x * W, y };
  }
  function onPointer(type, cx, cy) {
    if (!api.active || ANIM.enter) return;
    PTR.x = cx / innerWidth - 0.5; PTR.y = cy / innerHeight - 0.5;
    if (S.view === 'boot') { if (type === 'down') S.boot = 99; return; }
    const r = hitRow(cx, cy);
    if (type === 'move') { if (r && r.k >= 0 && r.k !== S.sel) { S.sel = r.k; } return; }
    if (type === 'down') {
      if (S.view === 'confirm') { if (r && r.y > 11 * LH && r.y < 13 * LH) { if (r.x < 28 * CW) { click(); enter(() => actions.newGame()); } else { click(); S.view = 'main'; } } return; }
      if (r && r.k >= 0) { S.sel = r.k; act(r.k); }
      else if (r && r.y > 21 * LH) back();
    }
  }

  /* ---------------- animation ---------------- */
  const PTR = { x: 0, y: 0 }, ANIM = { enter: null, off: null }, FL = { t: 3, burst: 0 }; let lean = 0;
  const api = { active: true, scene, camera: cam, prerendered: !!BG };
  if (BG) { // only the glass is drawn live; the set masks it, everything else is in the render
    scene.traverse((o) => { if (o.isMesh || o.isLight) o.visible = false; });
    scene.background = null; scene.fog = null;
    mon.traverse((m) => { if (m.isMesh && m !== screen && m !== led) { m.visible = true; m.material = new THREE.MeshBasicMaterial({ colorWrite: false }); m.renderOrder = -1; } });
    screen.visible = true; screen.renderOrder = 1;
  }
  const q0 = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _eu = new THREE.Euler(0, 0, 0, 'YXZ'), AIM = { y: 0, p: 0, zoom: 1 };
  { const m = new THREE.Matrix4().lookAt(PRE.cam, PRE.look, new THREE.Vector3(0, 1, 0)); q0.setFromRotationMatrix(m); }
  const baseFov = (asp) => Math.max(50, (2 * Math.atan(Math.tan((19 * Math.PI) / 180) / asp) * 180) / Math.PI); // 50 in landscape; wider on a narrow screen so the whole tube fits
  function enter(fn) { // lean in until the glass fills the view; the signal tears; the level begins
    sound?.key(); ANIM.enter = { t: 0, fn, from: cam.position.clone(), done: false };
  }
  function powerOff(fn) { ANIM.off = { t: 0, fn }; sound?.off(); }
  api.show = () => { api.active = true; ANIM.enter = null; ANIM.off = null; U.power.value = 0; S.view = 'boot'; S.boot = 0.8; S.sel = 0; lean = 0; sound?.on(); };
  api.update = (dt, t) => {
    S.t = t; U.time.value = t;
    if (S.view === 'boot') S.boot += dt;
    // power: comes up on its own, a second after the page
    U.power.value = ANIM.off ? Math.max(0, 1 - ANIM.off.t * 2.2) : Math.min(1, U.power.value + dt * 0.9);
    if (ANIM.off) { ANIM.off.t += dt; if (ANIM.off.t > 0.7 && !ANIM.off.done) { ANIM.off.done = true; ANIM.off.fn(); } }
    // sync tears and brightness wander
    if (U.tear.value > 0) U.tear.value = Math.max(0, U.tear.value - dt * 3); else if (Math.random() < dt * 0.12) { U.tear.value = 1; U.tearY.value = Math.random(); }
    U.flick.value = (Math.random() - 0.5) * 0.03 + Math.sin(t * 1.3) * 0.02;
    // the ceiling tube flickers now and then
    if (BG) { // a tube on its way out: it hums, dips, and now and then stutters for a moment
      FL.t -= dt; if (FL.t <= 0) { FL.burst = Math.random() < 0.22 ? 0.2 + Math.random() * 0.5 : 0; FL.t = 4 + Math.random() * 7; }
      if (FL.burst > 0) FL.burst -= dt;
      const lv = FL.burst > 0 ? (Math.random() < 0.5 ? 0.05 : 0.7 + Math.random() * 0.3) : (Math.random() < dt * 0.3 ? 0.2 : 1);
      bgU.gT.value = lv * (0.96 + Math.sin(t * 120) * 0.04); U.roomLevel.value = lv;
      bgU.gS.value = U.power.value * (1 + U.flick.value * 2) + 0.01; bgU.time.value = t;
    }
    const fl = Math.random() < dt * 0.4 ? 0.2 : 1; tube1.intensity = 2.3 * (fl < 1 ? 0.15 : 1) * (0.96 + Math.sin(t * 120) * 0.04); fix.material.color.setScalar(fl < 1 ? 0.25 : 1); U.roomLevel.value = fl;
    glow.intensity = 0.016 * U.power.value * (1 + U.flick.value);
    ledMat.color.setHex(U.power.value > 0.05 || !ANIM.off ? 0x45ff6a : 0x0a2a10); ledLight.intensity = 0.0025 * U.power.value;
    // someone sitting at the desk: breathing, a slow sway, a glance towards where the pointer is
    const sway = new THREE.Vector3(Math.sin(t * 0.37) * 0.012 + PTR.x * 0.03, Math.sin(t * 1.1) * 0.004 + Math.sin(t * 0.23) * 0.006 - PTR.y * 0.015, Math.sin(t * 0.29) * 0.01);
    lean = S.view === 'boot' ? Math.max(0, lean - dt) : Math.min(1, lean + dt * 0.7);
    const ls = lean * lean * (3 - 2 * lean), base = SEAT.clone().lerp(NEAR, ls), look = LOOK.clone().lerp(NLOOK, ls);
    if (BG) {
      const sy = Math.sin(t * 0.37) * 0.007 + Math.sin(t * 0.13) * 0.004 + PTR.x * 0.022, sp = Math.sin(t * 0.23) * 0.004 + Math.sin(t * 1.1) * 0.0016 - PTR.y * 0.013;
      let ay = sy, ap = sp, zoom = 1;
      if (ANIM.enter) { // turn to the glass and close in on it until it's all there is
        const e = ANIM.enter; e.t += dt; const k = Math.min(1, e.t / 0.9), s = k * k * (3 - 2 * k);
        const g = screen.getWorldPosition(new THREE.Vector3()).sub(PRE.cam).applyQuaternion(q0.clone().invert());
        ay = sy + (Math.atan2(g.x, -g.z) - sy) * s; ap = sp + (Math.atan2(g.y, Math.hypot(g.x, g.z)) - sp) * s; zoom = 1 - s * 0.56;
        if (e.t > 0.75) { U.tear.value = 1; U.tearY.value = Math.random(); }
        bgU.fade.value = 1 - Math.max(0, (e.t - 0.6) / 0.4);
        if (e.t > 1.0 && !e.done) { e.done = true; api.active = false; e.fn(); }
      } else bgU.fade.value = 1;
      AIM.y = ay; AIM.p = ap; AIM.zoom = zoom;
      cam.position.copy(PRE.cam); _eu.set(ap, -ay, 0); cam.quaternion.copy(q0).multiply(_qd.setFromEuler(_eu));
    } else if (ANIM.enter) {
      const e = ANIM.enter; e.t += dt; const k = Math.min(1, e.t / 0.9), s = k * k * (3 - 2 * k);
      const sc = screen.getWorldPosition(new THREE.Vector3()), target = sc.clone().add(new THREE.Vector3(0, 0, 0.2));
      cam.position.lerpVectors(base.add(sway), target, s); cam.lookAt(sc.x, sc.y, sc.z - 0.3);
      if (e.t > 0.75) { U.tear.value = 1; U.tearY.value = Math.random(); }
      if (e.t > 1.0 && !e.done) { e.done = true; api.active = false; e.fn(); }
    } else {
      cam.position.copy(base).add(sway.multiplyScalar(1 - ls * 0.5)); cam.lookAt(look.x + PTR.x * 0.06, look.y - PTR.y * 0.04, look.z);
    }
    draw(dt); termTex.needsUpdate = true;
  };
  api.render = () => {
    const asp = innerWidth / innerHeight, ex = renderer.toneMappingExposure; renderer.toneMappingExposure = 0.95;
    if (!BG) { cam.aspect = asp; cam.fov = asp < 1.2 ? 64 : 50; cam.updateProjectionMatrix(); renderer.render(scene, cam); renderer.toneMappingExposure = ex; return; }
    // the same pinhole as Blender's, narrower: the backdrop is a window cut from the wide render, moved as the camera turns
    const f = baseFov(asp) * AIM.zoom, th = Math.tan((f * Math.PI) / 360);
    cam.aspect = asp; cam.fov = f; cam.updateProjectionMatrix();
    bgU.scl.value.set((asp * th) / (PRE.aspect * PRE.tanH), th / PRE.tanH);
    bgU.off.value.set(0.5 - bgU.scl.value.x / 2 + Math.tan(AIM.y) / (2 * PRE.aspect * PRE.tanH), 0.5 - bgU.scl.value.y / 2 + Math.tan(AIM.p) / (2 * PRE.tanH));
    const ac = renderer.autoClear; renderer.autoClear = false; renderer.setClearColor(0x000000, 1); renderer.clear();
    renderer.render(bgScene, bgCam); renderer.render(scene, cam);
    renderer.autoClear = ac; renderer.toneMappingExposure = ex;
  };
  api.setScreen = (x, y, z, w, h) => { Object.assign(SC, { x, y, z, w, h }); screen.geometry.dispose(); screen.geometry = glassGeo(); screen.position.set(x, y, z); };
  api.skip = () => { U.power.value = 1; S.boot = 99; S.view = 'main'; lean = 1; };
  api.onKey = onKey; api.onPointer = onPointer; api.fontReady = fontReady; api.scene = scene; api.cam = cam; api.term = term;
  api.view = () => S.view; api.open = (v) => { S.view = v; S.sel = 0; S.boot = 99; };
  return api;
}
