// Nitro Pitch — car models.
// Meshes come from "low-poly Cars" by MaX3Dd (CC BY 4.0), see CREDITS.txt.
// They are pre-baked into assets/cars.json: nose toward +z, wheels on y = 0.
import * as THREE from './vendor/three.module.js';

export const CAR_STYLES = ['Coupe', 'Pickup', 'Sedan', 'Fastback'];

let models = null, texture = null;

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
  texture = await new THREE.TextureLoader().loadAsync('assets/tex.png');
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
}

export function buildCar(tint, flameColor, style = 0) {
  const model = models[style % models.length];
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const body = new THREE.Mesh(model.geo, new THREE.MeshPhysicalMaterial({
    map: texture, color: tint, roughness: 0.38, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, // glossy clear-coated paint
    // The pack's texture is dark grey, so glow it in the team colour to keep the cars readable.
    emissive: tint, emissiveMap: texture, emissiveIntensity: 0.9,
  }));
  body.castShadow = true; g.add(body);
  g.userData.wheels = [];
  g.userData.wheelR = 0.5;

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.4, 2.4, 10),
    new THREE.MeshBasicMaterial({ color: flameColor, transparent: true, opacity: 0.85 }),
  );
  flame.rotation.x = -Math.PI / 2;
  flame.position.set(0, model.height * 0.3, -model.length / 2 - 1.1);
  flame.visible = false;
  g.add(flame); g.userData.flame = flame;
  return g;
}
