// Level 94's monster: the spider Theo sent (one solid sculpture, no skeleton).
// Its legs are moved in the vertex shader: every vertex below the body and out to the side
// swings forward and back and lifts, in a ripple that runs down each side, like a real spider's gait.
import * as THREE from './vendor/three.module.js';

export function buildSpider(src, tex) {
  const g = new THREE.Group(); g.name = 'spider';
  const U = { sPhase: { value: 0 }, sAmp: { value: 0 }, sT: { value: 0 }, sLunge: { value: 0 } };
  const mat = new THREE.MeshStandardMaterial({ color: tex ? 0xffffff : 0x1a1512, map: tex || null, roughness: tex ? 0.75 : 0.55, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'uniform float sPhase, sAmp, sT, sLunge;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = position;
      float side = sign(position.x);
      float legW = clamp((1.17 - position.y) / 1.08, 0.0, 1.0) * smoothstep(0.25, 0.47, abs(position.x)); // 0 on the body, 1 at the feet
      // it has six legs, three a side; each is picked out by its angle from the body's centre (measured from the model)
      float th = degrees(atan(position.z, abs(position.x)));
      vec3 c = side > 0.0 ? vec3(16.9, -9.0, -35.4) : vec3(14.4, -23.1, -49.7);
      float k = abs(th - c.x) < abs(th - c.y) ? 0.0 : (abs(th - c.y) < abs(th - c.z) ? 1.0 : 2.0);
      float ph = sPhase * 3.2 + mod(k + (side > 0.0 ? 0.0 : 1.0), 2.0) * 3.1416;  // alternating tripods, like a real insect/spider gait
      float swing = sin(ph), lift = max(0.0, cos(ph));
      transformed.z += swing * 0.3 * sAmp * legW * legW;
      transformed.y += lift * 0.16 * sAmp * legW * legW;
      transformed.x += side * lift * 0.04 * sAmp * legW;
      float body = 1.0 - legW;                                   // the body bobs and sways as it scuttles, and breathes when still
      transformed.y += body * (sin(sPhase * 6.4) * 0.035 * sAmp + sin(sT * 1.7) * 0.012 * (1.0 - sAmp));
      transformed.x += body * sin(sPhase * 3.2) * 0.03 * sAmp;
      transformed.y += body * sLunge * 0.25 * smoothstep(0.0, 1.0, position.z);   // rears its head up when it lunges
      `);
  };
  mat.customProgramCacheKey = () => 'spider-2';
  const body = src.clone(true);
  body.traverse((o) => { if (o.isMesh) { o.material = mat; o.castShadow = true; o.frustumCulled = false; } });
  g.add(body);
  g.userData = { kind: 'spider', spider: true, height: 2.05, pad: 0.1, U };
  return g;
}

// o: { phase (grows 1.6 per metre walked), amp 0..1, t, lunge }
export function poseSpider(m, o) {
  const U = m.userData.U;
  U.sPhase.value = o.phase || 0; U.sAmp.value = Math.min(1, o.amp || 0); U.sT.value = o.t || 0; U.sLunge.value = o.lunge || 0;
}
