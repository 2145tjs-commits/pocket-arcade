// The AK-74 and Glock 19: scanned-quality models with separate magazines (and the Glock's slide), wrapped so they
// work with the same hands, reloads and recoil as the arcade's built-in guns (origin at the grip, barrel along -z).
import * as THREE from "./vendor/three.module.js";
import { GLTFLoader } from "../lost-levels/vendor/loaders/GLTFLoader.js";
export const AK_STYLES = { wood: "Wood", plum: "Plum", black: "Black polymer", tac: "Tactical" };
const AK = { fore: [0, 0.035, -0.29], well: [0, 0.0, -0.175], handle: [0.045, 0.075, -0.09], muzzle: [0, 0.0593, -0.668], eject: [0.02, 0.07, -0.1], sight: [0, 0.12, -0.05] };
const PTS = { ak_wood: { ...AK, butt: [0, 0.021, 0.274] }, ak_plum: { ...AK, butt: [0, 0.021, 0.274] }, ak_black: { ...AK, butt: [0, 0.021, 0.274] }, ak_tac: { ...AK, butt: [0, 0.005, 0.274] },
  glock: { fore: [-0.025, -0.02, 0.015], well: [0, -0.06, 0.02], handle: [0, 0.045, 0.01], butt: [0, 0, 0.03], muzzle: [0, 0.04, -0.148], eject: [0.012, 0.05, -0.06], sight: [0, 0.06, 0] } };
const T = {};
export async function loadGuns() {
  const L = new GLTFLoader();
  await Promise.all(Object.keys(PTS).map(async (n) => { try {
    const g = await L.loadAsync(`models/guns/${n}.glb`), t = new THREE.Group(), inner = new THREE.Group(); t.name = "gun"; t.add(inner);
    for (const o of [...g.scene.children]) { o.traverse((m) => { if (m.isMesh) { m.castShadow = true; for (const mm of [].concat(m.material)) { mm.envMapIntensity = 1.2; if (mm.metalness > 0.8) mm.metalness = 0.8; } } }); o.userData = { home: o.position.toArray() }; inner.add(o); }
    t.userData = { id: n === "glock" ? "pistol" : "ar", model: n, pts: PTS[n], scale: 1 }; T[n] = t;
  } catch (e) { console.warn("gun", n, e); } }));
}
export function realGun(id, style = "wood") { const t = T[id === "pistol" ? "glock" : id === "ar" ? "ak_" + style : ""]; if (!t) return null; const g = t.clone(true); g.userData = JSON.parse(JSON.stringify(t.userData)); return g; }
