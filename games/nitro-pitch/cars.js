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
  glbCars[6] = prep(dom.scene, 0);
  ballModel = ball.scene;
  texture = await new THREE.TextureLoader().loadAsync('assets/tex.png');
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
}

// team paint goes on the body and rims; trim, chrome, tyres and lights keep the model's own colours
function buildOctane(tint, g) {
  // the team tints are pale (they glow on the low-poly cars); the Octane's glossy paint needs a deeper, saturated shade
  const paint = new THREE.Color(tint), hsl = {}; paint.getHSL(hsl); paint.setHSL(hsl.h, 1, 0.38);
  for (const p of octane.parts) {
    let color = p.color, extra = {};
    if (p.role === 'paint' || p.role === 'rim') { color = paint; extra = { clearcoat: 1, clearcoatRoughness: 0.08, emissive: paint, emissiveIntensity: 0.18 }; }
    else if (p.role === 'paintDark') color = paint.clone().multiplyScalar(0.35);
    else if (p.role === 'white') color = new THREE.Color(1, 1, 1).lerp(paint, 0.8);
    else if (p.role === 'chrome') { color = p.color.clone().lerp(paint, 0.45); extra = { roughness: 0.32 }; } // team-coloured trim keeps the car readable from the chase camera
    else if (p.emissive) extra = { emissive: color, emissiveIntensity: 2.2 };
    const mat = p.role === 'glass'
      ? new THREE.MeshPhysicalMaterial({ color, metalness: 0.1, roughness: 0.05, clearcoat: 1 })
      : new THREE.MeshPhysicalMaterial(Object.assign({ color, metalness: p.metal, roughness: p.rough, side: THREE.DoubleSide }, extra));
    const mesh = new THREE.Mesh(p.geo, mat); mesh.castShadow = true; g.add(mesh);
  }
  return octane;
}

// GLB cars: their own materials, with the body paint swapped for the team colour
const PAINT = { 5: /^chassi/i, 6: /^paint$/i };
function buildGlb(tint, g, style) {
  const src = glbCars[style], root = src.root.clone(true);
  const paint = new THREE.Color(tint), hsl = {}; paint.getHSL(hsl); paint.setHSL(hsl.h, 1, 0.42);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.material = o.material.clone();
    if (PAINT[style].test(o.material.name || '')) { o.material.color.copy(paint); o.material.emissive = paint.clone(); o.material.emissiveIntensity = 0.12; o.material.metalness = Math.min(o.material.metalness, 0.5); o.material.roughness = Math.min(o.material.roughness, 0.45); }
  });
  g.add(root);
  return src;
}
export function buildBall(radius) {
  const g = ballModel.clone(true), b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
  const k = (2 * radius) / Math.max(sz.x, sz.y, sz.z);
  const wrap = new THREE.Group(); g.position.copy(c).multiplyScalar(-1); wrap.add(g); wrap.scale.setScalar(k);
  wrap.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); } });
  return wrap;
}

export function buildCar(tint, flameColor, style = 0) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  style = style % CAR_STYLES.length;
  const model = style === 0 ? buildOctane(tint, g) : glbCars[style] ? buildGlb(tint, g, style) : models[(style - 1) % models.length];
  if (style !== 0 && !glbCars[style]) {
  const body = new THREE.Mesh(model.geo, new THREE.MeshPhysicalMaterial({
    map: texture, color: tint, roughness: 0.38, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, // glossy clear-coated paint
    // The pack's texture is dark grey, so glow it in the team colour to keep the cars readable.
    emissive: tint, emissiveMap: texture, emissiveIntensity: 0.9,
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
  return g;
}
