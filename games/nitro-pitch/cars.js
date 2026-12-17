// Nitro Pitch — car models.
// The Octane is a fan-made Blender model (OctaneMARCEL.blend) supplied for this game, pre-baked into assets/octane.json.
// The other four come from "low-poly Cars" by MaX3Dd (CC BY 4.0), pre-baked into assets/cars.json. See CREDITS.txt.
// The Fennec, Dominus and ball are GLB models supplied by the arcade's owner (see CREDITS.txt), loaded with three's GLTFLoader.
// Every model: nose toward +z, wheels on y = 0.
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';

export const CAR_STYLES = ['Octane', 'Coupe', 'Pickup', 'Sedan', 'Fastback', 'Fennec', 'Dominus'];

let models = null, texture = null, octane = null, glbCars = {}, ballModel = null;

function decode(b64, Type) {
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Type(bytes.buffer);
}

export async function loadCars() {
  const data = await (await fetch('assets/cars.json')).json();
  models = data.cars.map((c) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(decode(c.position, Float32Array), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(decode(c.normal, Float32Array), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(decode(c.uv, Float32Array), 2));
    geo.setIndex(new THREE.BufferAttribute(decode(c.index, Uint16Array), 1));
    return { geo, length: c.length, height: c.height };
  });
  const od = await (await fetch('assets/octane.json')).json();
  octane = { length: od.length, height: od.height, parts: od.groups.map((q) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(decode(q.position, Float32Array), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(decode(q.normal, Float32Array), 3));
    geo.setIndex(new THREE.BufferAttribute(decode(q.index, q.u32 ? Uint32Array : Uint16Array), 1));
    return { geo, role: q.role, color: new THREE.Color().setRGB(q.color[0], q.color[1], q.color[2]), metal: q.metal, rough: q.rough, emissive: q.emissive };
  }) };
  // GLB cars: turned nose-to-+z and sat on y = 0, with their raw size kept for the flame and the hitbox
  const gl = new GLTFLoader();
  const [fen, dom, ball] = await Promise.all(['fennec', 'dominus', 'ball'].map((n) => gl.loadAsync(`assets/${n}.glb`)));
  const prep = (scene, yaw) => {
    const g = new THREE.Group(); scene.rotation.y = yaw; g.add(scene); g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3());
    scene.position.set(-c.x, -b.min.y, -c.z); g.updateMatrixWorld(true);
    const sz = b.getSize(new THREE.Vector3());
    return { root: g, length: sz.z, height: sz.y };
  };
  glbCars[5] = prep(fen.scene, Math.PI / 2); // modelled nose toward -x
  glbCars[6] = prep(dom.scene, Math.PI); // modelled nose toward -z: turn it round so it drives (and boosts) the right way
  ballModel = ball.scene;
  texture = await new THREE.TextureLoader().loadAsync('assets/tex.png');
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
}

// ---------- garage looks ----------
// look = { paint: '#rrggbb' | null (team colour), finish, wheels: '#rrggbb' | 'neon' | 'gilded' | null (stock), topper }
const FINISH = {
  gloss: { roughness: 0.3, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 },
  matte: { roughness: 0.85, metalness: 0.05, clearcoat: 0, clearcoatRoughness: 1 },
  metal: { roughness: 0.28, metalness: 0.85, clearcoat: 0.4, clearcoatRoughness: 0.2 },
  pearl: { roughness: 0.22, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 1, iridescenceIOR: 1.6 },
  mirror: { roughness: 0.05, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.02 },
};
const finishOf = (look) => FINISH[look && look.finish] || FINISH.gloss;
function wheelMat(look, paint) {
  const w = look && look.wheels;
  if (!w) return null;
  if (w === 'neon') return new THREE.MeshStandardMaterial({ color: 0x2bff88, emissive: 0x2bff88, emissiveIntensity: 1.4, roughness: 0.3 });
  if (w === 'gilded') return new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.22 });
  if (w === 'paint') return new THREE.MeshStandardMaterial({ color: paint, metalness: 0.5, roughness: 0.3 });
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(w), metalness: 0.6, roughness: 0.3 });
}
// the team tints are pale (they glow on the low-poly cars); glossy paint needs a deeper, saturated shade
function paintOf(tint, look, light = 0.38) {
  if (look && look.paint) return new THREE.Color(look.paint);
  const paint = new THREE.Color(tint), hsl = {}; paint.getHSL(hsl); paint.setHSL(hsl.h, 1, light); return paint;
}
const paintMat = (paint, look, Mat = THREE.MeshPhysicalMaterial) => {
  const f = finishOf(look), m = new Mat({ color: paint, side: THREE.DoubleSide, roughness: f.roughness, metalness: f.metalness });
  if (m.isMeshPhysicalMaterial) { m.clearcoat = f.clearcoat; m.clearcoatRoughness = f.clearcoatRoughness; if (f.iridescence) { m.iridescence = f.iridescence; m.iridescenceIOR = f.iridescenceIOR; } }
  m.emissive = paint.clone(); m.emissiveIntensity = look && look.paint ? 0.06 : 0.18; return m;
};

// team paint goes on the body and rims; trim, chrome, tyres and lights keep the model's own colours
function buildOctane(tint, g, look) {
  const paint = paintOf(tint, look), wm = wheelMat(look, paint);
  for (const p of octane.parts) {
    let color = p.color, extra = {};
    if (p.role === 'paint' || (p.role === 'rim' && !wm)) { const mesh = new THREE.Mesh(p.geo, paintMat(paint, look)); mesh.castShadow = true; g.add(mesh); continue; }
    if (p.role === 'rim') { const mesh = new THREE.Mesh(p.geo, wm); mesh.castShadow = true; g.add(mesh); continue; }
    else if (p.role === 'paintDark') color = paint.clone().multiplyScalar(0.35);
    else if (p.role === 'white') color = new THREE.Color(1, 1, 1).lerp(paint, 0.8);
    else if (p.role === 'chrome') { color = p.color.clone().lerp(paint, 0.45); extra = { roughness: 0.32 }; } // paint-coloured trim keeps the car readable from the chase camera
    else if (p.emissive) extra = { emissive: color, emissiveIntensity: 0.9 };
    const mat = p.role === 'glass'
      ? new THREE.MeshPhysicalMaterial({ color, metalness: 0.1, roughness: 0.05, clearcoat: 1 })
      : new THREE.MeshPhysicalMaterial(Object.assign({ color, metalness: p.metal, roughness: p.rough, side: THREE.DoubleSide }, extra));
    const mesh = new THREE.Mesh(p.geo, mat); mesh.castShadow = true; g.add(mesh);
  }
  return octane;
}

// GLB cars: their own materials, with the body paint swapped for the team (or garage) colour
const PAINT = { 5: /^chassi/i, 6: /^paint$/i }, RIMS = { 5: /^rodas/i, 6: /^rims/i };
function buildGlb(tint, g, style, look) {
  const src = glbCars[style], root = src.root.clone(true);
  const paint = paintOf(tint, look, 0.42), f = finishOf(look), wm = wheelMat(look, paint);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    const name = o.material.name || '';
    if (PAINT[style].test(name)) {
      o.material = o.material.clone(); o.material.color.copy(paint); o.material.emissive = paint.clone(); o.material.emissiveIntensity = look && look.paint ? 0.05 : 0.12;
      o.material.metalness = f.metalness; o.material.roughness = f.roughness;
    } else if (wm && RIMS[style].test(name)) o.material = wm;
    else o.material = o.material.clone();
  });
  g.add(root);
  return src;
}

// toppers: small original roof pieces, built in the model's own units (u = about 1/9 of its length)
function buildTopper(id, model, paint) {
  const u = model.length / 9, t = new THREE.Group(), std = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.45 }, o));
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x * u, y * u, z * u); m.castShadow = true; t.add(m); return m; };
  if (id === 'party') {
    const tex = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffd34d' : '#ff4fa3'; g.fillRect(0, i * 8, 64, 8); } return c; })());
    tex.colorSpace = THREE.SRGBColorSpace;
    add(new THREE.ConeGeometry(0.55 * u, 1.3 * u, 18), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), 0, 0.65, 0);
    add(new THREE.SphereGeometry(0.16 * u, 12, 8), std(0xffffff), 0, 1.35, 0);
  } else if (id === 'cap') {
    const m = std(paint.clone().lerp(new THREE.Color(0xffffff), 0.15));
    add(new THREE.SphereGeometry(0.62 * u, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 0, -0.1);
    const brim = add(new THREE.CylinderGeometry(0.62 * u, 0.62 * u, 0.06 * u, 20, 1, false, -Math.PI / 2, Math.PI), m, 0, 0.03, 0.15); brim.scale.set(1, 1, 1.5);
    add(new THREE.SphereGeometry(0.09 * u, 8, 6), std(0xffffff), 0, 0.6, -0.1);
  } else if (id === 'crown') {
    const gold = std(0xffc94a, { metalness: 1, roughness: 0.2 });
    add(new THREE.CylinderGeometry(0.55 * u, 0.5 * u, 0.45 * u, 20, 1, true), gold, 0, 0.22, 0).material.side = THREE.DoubleSide;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; add(new THREE.ConeGeometry(0.12 * u, 0.4 * u, 8), gold, Math.sin(a) * 0.52, 0.64, Math.cos(a) * 0.52); add(new THREE.SphereGeometry(0.07 * u, 8, 6), std(i % 2 ? 0xff3b5c : 0x3bb0ff, { emissive: i % 2 ? 0xff3b5c : 0x3bb0ff, emissiveIntensity: 0.6 }), Math.sin(a) * 0.53, 0.2, Math.cos(a) * 0.53); }
  } else if (id === 'antenna') {
    add(new THREE.CylinderGeometry(0.03 * u, 0.04 * u, 2.2 * u, 6), std(0x222222, { metalness: 0.6 }), 0, 1.1, -1.4);
    add(new THREE.SphereGeometry(0.16 * u, 12, 8), std(paint, { emissive: paint, emissiveIntensity: 0.5 }), 0, 2.25, -1.4);
    const flag = add(new THREE.PlaneGeometry(0.9 * u, 0.5 * u), new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.7 }), 0, 1.85, -1.85); flag.rotation.y = Math.PI / 2;
  } else if (id === 'halo') {
    add(new THREE.TorusGeometry(0.55 * u, 0.07 * u, 10, 40), new THREE.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffe27a, emissiveIntensity: 2.2 }), 0, 0.9, 0).rotation.x = Math.PI / 2;
  } else if (id === 'fin') {
    const sh = new THREE.Shape(); sh.moveTo(-0.9, 0); sh.quadraticCurveTo(0.1, 0.4, 0.5, 1.35); sh.quadraticCurveTo(0.45, 0.5, 0.9, 0); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }); geo.translate(0, 0, -0.06); geo.scale(u, u, u);
    const fin = new THREE.Mesh(geo, std(0x6f7c8a, { roughness: 0.4 })); fin.rotation.y = -Math.PI / 2; fin.castShadow = true; t.add(fin);
  } else return null;
  return t;
}
export function buildBall(radius) {
  const g = ballModel.clone(true), b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
  const k = (2 * radius) / Math.max(sz.x, sz.y, sz.z);
  const wrap = new THREE.Group(); g.position.copy(c).multiplyScalar(-1); wrap.add(g); wrap.scale.setScalar(k);
  wrap.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); } });
  return wrap;
}

export function buildCar(tint, flameColor, style = 0, look = null) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  style = style % CAR_STYLES.length;
  const model = style === 0 ? buildOctane(tint, g, look) : glbCars[style] ? buildGlb(tint, g, style, look) : models[(style - 1) % models.length];
  if (style !== 0 && !glbCars[style]) {
  const custom = look && look.paint ? new THREE.Color(look.paint) : null, f = finishOf(look);
  const body = new THREE.Mesh(model.geo, new THREE.MeshPhysicalMaterial({
    map: texture, color: custom || tint, roughness: Math.max(0.38, f.roughness), metalness: f.metalness, clearcoat: f.clearcoat, clearcoatRoughness: f.clearcoatRoughness, // clear-coated paint
    // The pack's texture is dark grey, so glow it in the paint colour to keep the cars readable.
    emissive: custom || tint, emissiveMap: texture, emissiveIntensity: custom ? 0.6 : 0.9,
  }));
  body.castShadow = true; g.add(body);
  }
  g.userData.wheels = [];
  g.userData.wheelR = 0.5;

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.4, 2.4, 10),
    new THREE.MeshBasicMaterial({ color: flameColor, transparent: true, opacity: 0.85 }),
  );
  flame.rotation.x = -Math.PI / 2;
  const fs = model.length / 4.8; // the Octane is modelled smaller: keep its flame in proportion
  flame.scale.setScalar(fs);
  flame.position.set(0, model.height * 0.3, -model.length / 2 - 1.1 * fs);
  flame.visible = false;
  g.add(flame); g.userData.flame = flame;
  if (look && look.topper && look.topper !== 'none') {
    const top = buildTopper(look.topper, model, paintOf(tint, look));
    if (top) { top.position.set(0, model.height * 0.985, -model.length * 0.04); g.add(top); }
  }
  return g;
}
