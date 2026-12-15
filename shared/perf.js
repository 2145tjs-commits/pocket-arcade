// Adaptive resolution for the arcade's three.js games that render at a fixed pixel ratio.
// Load as a module in <head>, before the game's own module.
// Every second it checks the frame rate: below ~50 fps it draws at a lower resolution (down to 55%,
// 50% on phones); with headroom above ~58 fps it climbs back. The game still asks for the pixel ratio it
// wants; this only scales what is drawn. ?perf=off in the address turns it off.
// three.js creates render() and setPixelRatio() per renderer, so the hook is Scene.onBeforeRender, which every
// render call makes with the renderer in hand.
import { Scene } from './three/three.module.js';

if (!/[?&]perf=off/.test(location.search)) {
  const MIN = matchMedia('(pointer: coarse)').matches ? 0.5 : 0.55;
  const adopt = (r) => {
    const setPR = r.setPixelRatio.bind(r);
    const P = r.__perf = { setPR, want: Math.min(r.getPixelRatio(), 2), dyn: 1, t0: 0, last: 0, n: 0, good: 0 };
    r.setPixelRatio = (v) => { P.want = Math.min(v, 2); setPR(P.want * P.dyn); }; // nobody needs more than 2x
    if (r.getPixelRatio() > 2) setPR(2);
    return P;
  };
  const govern = (r) => {
    const c = r.domElement;
    if (c.width * c.height < 200000) return; // minimaps and previews don't steer it
    const P = r.__perf || adopt(r);
    // the frame's timestamp is shared by every render call in one frame (composers render several passes)
    const now = (document.timeline && document.timeline.currentTime) || performance.now();
    if (!P.t0 || now - P.last > 1500) { P.t0 = now; P.n = 0; P.last = now; return; } // paused, menu or hidden tab
    if (now !== P.last) P.n++;
    P.last = now;
    if (now - P.t0 < 1000) return;
    const fps = (P.n * 1000) / (now - P.t0);
    let next = P.dyn;
    if (fps < 42) next -= 0.12; else if (fps < 50) next -= 0.06;
    else if (fps > 58) { if (++P.good >= 3) { next += 0.05; P.good = 0; } } else P.good = 0;
    next = Math.min(1, Math.max(MIN, next));
    if (Math.abs(next - P.dyn) > 1e-3) { P.dyn = next; P.setPR(P.want * next); }
    P.t0 = now; P.n = 0;
  };
  const before = Scene.prototype.onBeforeRender;
  Scene.prototype.onBeforeRender = function (renderer, scene, camera, target) {
    if (renderer && renderer.domElement) govern(renderer); // composers render the scene into targets; frames are still counted once
    return before.apply(this, arguments);
  };
}
