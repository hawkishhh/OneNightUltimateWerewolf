// Poses and moves written in code: ten ways to stand, plus dance, wave, dab and a few table gestures.
// They aim bones at directions and targets, so they fit every character and outfit.

import * as THREE from '../../vendor/three.min.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0), TAU = Math.PI * 2;
const euler = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const arc = (from, to) => new THREE.Quaternion().setFromUnitVectors(from, to);
const dirOf = (q) => Y.clone().applyQuaternion(q);

// The character faces +Z, and +X is its own left.
export class Poser {
  constructor(rest) {
    this.rest = new Map(rest.map((r) => [r.name, r]));
    this.names = rest.map((r) => r.name);
    const len = (n) => this.rest.get(n).p.length();
    this.arm = { a: len('lowerarml'), b: len('wristl') + 0.03 };
    this.leg = { a: len('lowerlegl'), b: len('footl') };
  }
  q(name) { return this.rest.get(name).q; }

  /** Directions of two linked bones so that the end reaches a target, bending toward the hint. */
  reach(from, target, hint, { a, b }) {
    const d = target.clone().sub(from); let L = d.length(); const max = (a + b) * 0.998, min = Math.abs(a - b) * 1.05 + 0.001;
    if (L > max || L < min) { d.setLength(THREE.MathUtils.clamp(L, min, max)); L = d.length(); }
    const n = d.clone().divideScalar(L), side = hint.clone().addScaledVector(n, -hint.dot(n)).normalize();
    const x = (a * a - b * b + L * L) / (2 * L), h = Math.sqrt(Math.max(0, a * a - x * x));
    const elbow = n.clone().multiplyScalar(x).addScaledVector(side, h);
    return [elbow.clone().normalize(), d.sub(elbow).normalize()];
  }

  /**
   * pose = { hips: [x,y,z], lean: [pitch,yaw,roll] for hips, spine, chest, head: same,
   *          L/R: { to: [x,y,z], hint: [x,y,z], roll, hand: [x,y,z] } or { up: [..], lo: [..] }, feet: { L: [x,y,z], R: [..] }, lift }
   * Arm targets are relative to the chest. Foot targets are on the ground.
   */
  solve(p) {
    const out = {}, get = (k) => euler(...(p[k] || [0, 0, 0]));
    const hips = p.hipsQ || get('lean'), spine = p.spineQ || get('spine'), chest = p.chestQ || get('chest'), head = p.headQ || get('head');
    Object.assign(out, { hips, spine, chest, head });
    const off = V(...(p.hips || [0, 0, 0]));
    out.hipsPos = p.hipsAt ? p.hipsAt.clone() : this.rest.get('hips').p.clone().add(off);

    for (const s of ['l', 'r']) {
      const A = p[s.toUpperCase()] || {}, sg = s === 'l' ? 1 : -1, up = 'upperarm' + s, lo = 'lowerarm' + s, shoulder = this.rest.get(up).p;
      let d1, d2;
      if (A.to) [d1, d2] = this.reach(shoulder, V(...A.to), V(...(A.hint || [sg, -0.6, -0.8])), this.arm);
      else { d1 = V(...(A.up || [sg * 0.35, -1, 0])).normalize(); d2 = V(...(A.lo || A.up || [sg * 0.2, -1, 0.15])).normalize(); }
      const r0 = this.q(up), w1 = arc(dirOf(r0), d1).multiply(r0);
      if (A.roll) w1.premultiply(new THREE.Quaternion().setFromAxisAngle(d1, A.roll * sg));
      out[up] = w1;
      const t = w1.clone().multiply(this.q(lo)), w2 = arc(dirOf(t), d2).multiply(t);
      if (A.twist) w2.premultiply(new THREE.Quaternion().setFromAxisAngle(d2, A.twist * sg));
      out[lo] = w1.clone().invert().multiply(w2);
      const h = A.hand || [0, 0, 0]; out['hand' + s] = this.q('hand' + s).clone().multiply(euler(h[0], h[1], h[2] * sg));

      // legs: feet stay where they are planted while the hips move
      const ul = 'upperleg' + s, ll = 'lowerleg' + s, ft = 'foot' + s, inv = hips.clone().invert();
      const D = p.legs && p.legs[s.toUpperCase()];
      if (D) {
        const a1 = this.q(ul), w = arc(dirOf(a1), D.up).multiply(a1), c1 = w.clone().multiply(this.q(ll)), w3 = arc(dirOf(c1), D.lo).multiply(c1);
        out[ul] = w; out[ll] = w.clone().invert().multiply(w3); out[ft] = this.q(ft).clone();
        continue;
      }
      const foot = (p.feet && p.feet[s.toUpperCase()]) || [sg * 0.171, 0, 0], yaw = foot[3] || 0, tip = foot[4] || 0;
      const ankle = V(foot[0], foot[1] + 0.144, foot[2] - 0.02).sub(out.hipsPos).applyQuaternion(inv), hip = this.rest.get(ul).p;
      const knee = V(sg * 0.12 + Math.sin(yaw), 0, Math.cos(yaw)).applyQuaternion(inv);
      const [k1, k2] = this.reach(hip, ankle, knee, this.leg);
      const q1 = this.q(ul), l1 = arc(dirOf(q1), k1).multiply(q1); out[ul] = l1;
      const u = l1.clone().multiply(this.q(ll)), l2 = arc(dirOf(u), k2).multiply(u); out[ll] = l1.clone().invert().multiply(l2);
      // keep the sole flat: the foot's world turn is its resting one, plus yaw and tip
      const restFoot = this.q(ul).clone().multiply(this.q(ll)).multiply(this.q(ft));
      out[ft] = l2.clone().invert().multiply(inv.clone().multiply(euler(tip, yaw, 0)).multiply(restFoot));
    }
    return out;
  }

  /** Samples a pose function over time into an animation clip. */
  bake(name, seconds, fn, fps = 14) {
    const n = Math.max(2, Math.round(seconds * fps)), times = [], q = {}, pos = [];
    let last = null;
    for (let i = 0; i <= n; i++) {
      const f = i / n; times.push(f * seconds);
      const s = this.solve(fn(f, f * seconds));
      for (const [k, v] of Object.entries(s)) {
        if (k === 'hipsPos') { pos.push(v.x, v.y, v.z); continue; }
        if (last && last[k].dot(v) < 0) v.set(-v.x, -v.y, -v.z, -v.w); // keep neighbors on the same side
        (q[k] ||= []).push(v.x, v.y, v.z, v.w);
      }
      last = s;
    }
    const tracks = Object.entries(q).map(([k, v]) => new THREE.QuaternionKeyframeTrack(`${k}.quaternion`, times, v));
    tracks.push(new THREE.VectorKeyframeTrack('hips.position', times, pos));
    const still = this.names.filter((x) => !(x in q) && x !== 'root');
    for (const x of still) tracks.push(new THREE.QuaternionKeyframeTrack(`${x}.quaternion`, [0], this.q(x).toArray()));
    tracks.push(new THREE.VectorKeyframeTrack('root.position', [0], [0, 0, 0]), new THREE.QuaternionKeyframeTrack('root.quaternion', [0], [0, 0, 0, 1]));
    return new THREE.AnimationClip(name, seconds, tracks);
  }
}

const wave = (f, k = 1, ph = 0) => Math.sin((f * k + ph) * TAU);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hold = (f, a, b, c, d) => smooth(a, b, f) * (1 - smooth(c, d, f));   // rises, holds, falls
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const breathe = (f, k = 2) => 0.012 * wave(f, k);

// ---------- ten ways to stand around ----------
// Each lobby slot has its own. `props` says whether the pose leaves hands free to hold things.
export const IDLES = {
  proud: { seconds: 5, props: false, fn: (f) => ({ hips: [0, 0, 0], chest: [-0.12 + breathe(f), 0.1 * wave(f), 0], head: [-0.08, 0.28 * wave(f, 1, 0.1), 0], feet: { L: [0.24, 0, 0, 0.35], R: [-0.24, 0, 0, -0.35] }, L: { to: [0.33, -0.15, 0.14], hint: [1, 0.15, -0.5] }, R: { to: [-0.33, -0.15, 0.14], hint: [-1, 0.15, -0.5] } }) },
  crossed: { seconds: 6, props: false, fn: (f) => ({ hips: [0.02, -0.005, 0], lean: [0, 0, 0.03], chest: [breathe(f), -0.1, 0], head: [0.04, 0.35 * smooth(0.1, 0.25, f) * (1 - smooth(0.5, 0.62, f)) - 0.12, 0.05], feet: { L: [0.2, 0, 0.03, 0.3], R: [-0.2, 0, 0, -0.25] }, L: { to: [-0.15, 0.0 + breathe(f), 0.36], hint: [1, -0.9, 0.5] }, R: { to: [0.17, 0.07 + breathe(f), 0.33], hint: [-1, -0.9, 0.5] } }) },
  relaxed: { seconds: 4, props: true, fn: (f) => ({ hips: [0.03 * wave(f), -0.008, 0], lean: [0, 0, -0.03 * wave(f)], chest: [breathe(f), 0.06, 0.03 * wave(f)], head: [0, 0.2 * wave(f, 1, 0.2), 0.04 * wave(f)], feet: { L: [0.19, 0, 0.02, 0.2], R: [-0.19, 0, 0, -0.2] }, L: { up: [0.42, -1, 0.05], lo: [0.2, -1, 0.35] }, R: { up: [-0.42, -1, 0.05], lo: [-0.2, -0.85, 0.5] } }) },
  thinker: { seconds: 6, props: false, fn: (f) => ({ hips: [-0.03, -0.01, 0], lean: [0, 0, -0.04], chest: [0.04 + breathe(f), 0.12, 0], head: [0.1 - 0.08 * hold(f, 0.45, 0.55, 0.75, 0.85), -0.18 + 0.3 * hold(f, 0.45, 0.55, 0.75, 0.85), 0.1], feet: { L: [0.2, 0, 0.06, 0.35], R: [-0.18, 0, -0.02, -0.15] }, L: { to: [-0.05, -0.16, 0.42], hint: [1, -0.8, 0] }, R: { to: [-0.1, 0.1 + 0.012 * wave(f, 6), 0.42], hint: [-0.9, -1, 0.3] } }) },
  lookout: { seconds: 7, props: false, fn: (f) => { const t = 0.55 * wave(f); return { hips: [0, 0, 0], lean: [0.04, t * 0.25, 0], spine: [0.05, t * 0.25, 0], chest: [breathe(f), t * 0.3, 0], head: [0.02, t * 0.6, 0], feet: { L: [0.22, 0, 0.08, 0.2], R: [-0.2, 0, -0.06, -0.45] }, L: { to: [0.36, -0.28, 0.08], hint: [1, 0.1, -0.4] }, R: { to: [-0.2, 0.46, 0.5], hint: [-1, -0.3, 0.1], hand: [0, 0, 0.5] } }; } },
  ready: { seconds: 3.2, props: true, fn: (f) => ({ hips: [0.02 * wave(f), -0.05 + 0.012 * wave(f, 2), 0.02], lean: [0.08, 0.25, 0], chest: [0.06, 0.1, 0.02 * wave(f)], head: [-0.06, -0.3, 0], feet: { L: [0.25, 0, 0.14, 0.15], R: [-0.25, 0, -0.12, -0.5] }, L: { up: [0.7, -0.7, 0.55], lo: [0.05, 0.1 + 0.03 * wave(f, 2), 1] }, R: { up: [-0.6, -0.8, 0.1], lo: [-0.15, -0.1 + 0.04 * wave(f, 2, 0.2), 1] } }) },
  heels: { seconds: 3.6, props: false, fn: (f) => { const r = 0.5 + 0.5 * wave(f); return { hips: [0, 0.03 * r, 0.025 * (r - 0.5)], chest: [-0.06 + breathe(f), 0, 0], head: [-0.12 * r, 0.15 * wave(f, 1, 0.25), 0.06 * wave(f, 1, 0.1)], feet: { L: [0.16, 0.03 * r, 0, 0.2, 0.22 * r], R: [-0.16, 0.03 * r, 0, -0.2, 0.22 * r] }, L: { to: [0.06, -0.36, -0.36], hint: [1, 0, 0.1] }, R: { to: [-0.06, -0.34, -0.38], hint: [-1, 0, 0.1] } }; } },
  scratch: { seconds: 5.5, props: false, fn: (f) => ({ hips: [0.04, -0.01, 0], lean: [0, 0, 0.05], chest: [0.02 + breathe(f), -0.08, -0.04], head: [0.12, 0.2, -0.14 + 0.02 * wave(f, 10)], feet: { L: [0.22, 0, 0.02, 0.4], R: [-0.16, 0, 0.02, -0.1] }, L: { up: [0.4, -1, 0], lo: [0.15, -1, 0.3] }, R: { to: [-0.36 - 0.012 * wave(f, 10), 0.6 + 0.025 * wave(f, 10), -0.16], hint: [-1, 0.4, 0.3] } }) },
  slouch: { seconds: 6, props: false, fn: (f) => ({ hips: [0.07, -0.02, 0], lean: [0, -0.1, 0.1], spine: [0.06, 0, -0.06], chest: [0.06 + breathe(f), 0.1, -0.08], head: [0.02, 0.25 - 0.5 * hold(f, 0.3, 0.4, 0.6, 0.72), 0.12], feet: { L: [0.2, 0, 0, 0.25], R: [-0.24, 0, 0.12, -0.5] }, L: { to: [0.37, -0.3, 0.04], hint: [1, 0.2, -0.3] }, R: { up: [-0.25, -1, 0.05], lo: [-0.05, -1, 0.25] } }) },
  warming: { seconds: 4.4, props: false, fn: (f) => ({ hips: [0, -0.03, -0.01], lean: [0.08, 0, 0], chest: [0.12 + breathe(f), 0, 0.03 * wave(f, 2)], head: [0.1, 0.1 * wave(f), 0], feet: { L: [0.17, 0, 0.02, 0.1], R: [-0.17, 0, 0.02, -0.1] }, L: { to: [0.07, -0.06 + 0.025 * wave(f, 6), 0.48 + 0.02 * wave(f, 6, 0.25)], hint: [1, -0.5, 0] }, R: { to: [-0.07, -0.06 - 0.025 * wave(f, 6), 0.48 - 0.02 * wave(f, 6, 0.25)], hint: [-1, -0.5, 0] } }) },
};
// ---------- around the table ----------
const SEAT = { hips: [0, 0.1, 0], legs: { L: { up: V(0.2, -0.12, 1).normalize(), lo: V(0.02, -1, 0.1).normalize() }, R: { up: V(-0.2, -0.12, 1).normalize(), lo: V(-0.02, -1, 0.1).normalize() } } };
export const SEATED = {
  sit: { seconds: 5.2, fn: (f) => ({ ...SEAT, lean: [0.05, 0, 0.015 * wave(f)], chest: [0.03 + breathe(f), 0.05 * wave(f), 0], head: [0.03 * wave(f, 2), 0.26 * wave(f, 1, 0.1), 0.04 * wave(f)], L: { to: [0.17, -0.26 + 0.01 * wave(f, 2), 0.4], hint: [1, -0.3, -0.4] }, R: { to: [-0.17, -0.26 + 0.01 * wave(f, 2, 0.3), 0.4], hint: [-1, -0.3, -0.4] } }) },
  lean: { seconds: 6, fn: (f) => ({ ...SEAT, lean: [0.12, 0.05, 0.05], chest: [0.08 + breathe(f), -0.08, 0.04], head: [0.06, -0.22 + 0.2 * wave(f), 0.16], L: { to: [0.08, -0.2, 0.42], hint: [1, -0.3, -0.3] }, R: { to: [-0.24, 0.1, 0.4], hint: [-1, -0.9, 0.1] } }) },
  folded: { seconds: 5.6, fn: (f) => ({ ...SEAT, lean: [-0.08, 0, 0], chest: [-0.04 + breathe(f), 0.06, 0], head: [0.02, 0.3 * wave(f, 1, 0.4), -0.05], L: { to: [-0.14, -0.02, 0.35], hint: [1, -0.9, 0.5] }, R: { to: [0.16, 0.05, 0.32], hint: [-1, -0.9, 0.5] } }) },
  sleep: { seconds: 4.6, fn: (f) => ({ ...SEAT, hips: [0, 0.1, -0.06], lean: [0.3, 0, 0], spine: [0.22 + 0.02 * wave(f), 0, 0], chest: [0.2 + 0.03 * wave(f), 0, 0.02], head: [0.34 - 0.04 * wave(f), 0.34, 0.2], L: { to: [0.02, 0.06, 0.42], hint: [1, -0.1, 0] }, R: { to: [-0.05, 0.02, 0.42], hint: [-1, -0.1, 0] } }) },
};
export const SEAT_ORDER = ['sit', 'lean', 'folded'];

export const IDLE_ORDER = ['proud', 'crossed', 'lookout', 'thinker', 'ready', 'slouch', 'heels', 'scratch', 'relaxed', 'warming'];

// ---------- moves ----------
export const MOVES = {
  wave: { seconds: 2.4, fn: (f) => { const u = hold(f, 0, 0.14, 0.84, 1), w = wave(f, 5) * u; return { hips: [-0.02 * u, 0, 0], lean: [0, 0, -0.04 * u], chest: [-0.03 * u, 0.08 * u, 0.07 * u], head: [-0.05 * u, 0, 0.13 * u], feet: { L: [0.19, 0, 0, 0.2], R: [-0.19, 0, 0, -0.2] }, R: { up: mix([-0.42, -1, 0.05], [-1, 0.12, 0.42], u), lo: mix([-0.2, -1, 0.3], [-0.5 - 0.6 * w, 1, 0.4], u) }, L: { up: [0.42, -1, 0.05], lo: [0.2, -1, 0.3] } }; } },
  dab: { seconds: 2.1, fn: (f) => { const u = smooth(0.04, 0.17, f) * (1 - smooth(0.74, 0.94, f)), k = 1 + 0.08 * Math.exp(-30 * Math.max(0, f - 0.17)) * wave(f, 14) * (f > 0.17 ? 1 : 0), g = u * k, pre = hold(f, 0, 0.05, 0.07, 0.16); return { hips: [0.05 * g, -0.05 * g - 0.05 * pre, 0.02 * g], lean: [0.06 * g, -0.22 * g, -0.06 * g], spine: [0.08 * g, -0.14 * g, 0], chest: [0.1 * g, -0.2 * g, -0.2 * g], head: [0.62 * g, -0.42 * g, -0.22 * g], feet: { L: [0.26, 0, 0.04, 0.3], R: [-0.26, 0, 0, -0.3] }, R: { up: mix([-0.42, -1, 0.05], [-0.45, 0.4, 1], g), lo: mix([-0.2, -1, 0.3], [1, 0.62, 0.35], g) }, L: { up: mix([0.42, -1, 0.05], [1, 0.62, 0.05], g), lo: mix([0.2, -1, 0.3], [1, 0.72, 0.05], g) } }; } },
  dance: { seconds: 4.8, fn: (f) => { // eight beats: four of hip-swinging jig, four of arms in the air
    const b = f * 8, beat = Math.abs(Math.sin(b * Math.PI)), side = Math.sin(b * Math.PI), e = hold(f, 0, 0.05, 0.95, 1), up = smooth(0.46, 0.54, f) * (1 - smooth(0.94, 1, f)), q = Math.sin(b * Math.PI * 2);
    const kick = Math.max(0, side) * (1 - up) * e, kickR = Math.max(0, -side) * (1 - up) * e;
    return { hips: [0.11 * side * e, -0.06 * e + 0.09 * beat * e, 0], lean: [0.02, 0.34 * side * e, -0.13 * side * e], spine: [0, -0.12 * side * e, 0.06 * side * e], chest: [0.05 * q * e, -0.16 * side * e, 0.1 * side * e], head: [0.08 * q * e, -0.1 * side * e, 0.12 * side * e],
      feet: { L: [0.2 + 0.03 * kick, 0.13 * kick + 0.05 * up * Math.max(0, side), 0.2 * kick, 0.3], R: [-0.2 - 0.03 * kickR, 0.13 * kickR + 0.05 * up * Math.max(0, -side), 0.2 * kickR, -0.3] },
      L: { up: mix(mix([0.42, -1, 0.05], [1, -0.35 + 0.35 * side, 0.45], e), [1, 0.35 + 0.2 * q, 0.4], up), lo: mix(mix([0.2, -1, 0.3], [-0.35, 0.15 + 0.5 * side, 1], e), [0.45 * side + 0.4, 1, 0.35], up) },
      R: { up: mix(mix([-0.42, -1, 0.05], [-1, -0.35 - 0.35 * side, 0.45], e), [-1, 0.35 - 0.2 * q, 0.4], up), lo: mix(mix([-0.2, -1, 0.3], [0.35, 0.15 - 0.5 * side, 1], e), [0.45 * side - 0.4, 1, 0.35], up) } }; } },
  // talking with the hands, sitting down
  talk: { seconds: 2.2, fn: (f) => { const u = hold(f, 0, 0.15, 0.8, 1), w = wave(f, 4); return { ...SEAT, lean: [0.05 + 0.06 * u, 0, 0], chest: [0.03 + 0.04 * w * u, 0.1 * wave(f, 2) * u, 0], head: [0.1 * wave(f, 4, 0.1) * u, 0.16 * wave(f, 2) * u, 0.06 * u], L: { to: mix([0.17, -0.26, 0.4], [0.3, 0 + 0.09 * w, 0.44], u), hint: [1, -0.7, -0.4] }, R: { to: mix([-0.17, -0.26, 0.4], [-0.3, 0.03 - 0.09 * w, 0.44], u), hint: [-1, -0.7, -0.4] } }; } },
  cheer: { seconds: 2.6, fn: (f) => { const u = hold(f, 0, 0.1, 0.85, 1), b = Math.abs(wave(f, 4)); return { ...SEAT, hips: [0, 0.1 + 0.07 * b * u, 0], lean: [-0.04 * u, 0, 0.06 * wave(f, 4) * u], chest: [-0.12 * u, 0, 0], head: [-0.16 * u, 0, 0.1 * wave(f, 4) * u], L: { up: mix([0.3, -0.7, 0.7], [0.9, 0.75, 0.25], u), lo: mix([-0.1, -0.3, 1], [0.5 + 0.3 * wave(f, 4), 1, 0.3], u) }, R: { up: mix([-0.3, -0.7, 0.7], [-0.9, 0.75, 0.25], u), lo: mix([0.1, -0.3, 1], [-0.5 + 0.3 * wave(f, 4), 1, 0.3], u) } }; } },
  // the wind-up before a flop: crouch, then spring with the arms thrown up
  leap: { seconds: 0.62, fn: (f) => { const c = hold(f, 0, 0.35, 0.45, 0.62), j = smooth(0.5, 0.72, f); return { hips: [0, -0.12 * c + 0.02 * j, 0], lean: [0.25 * c - 0.1 * j, 0, 0], spine: [0.2 * c - 0.1 * j, 0, 0], chest: [0.1 * c - 0.15 * j, 0, 0], head: [-0.2 * c - 0.1 * j, 0, 0], feet: { L: [0.2, 0.05 * j, -0.04 * j, 0.2, 0.5 * j], R: [-0.2, 0.05 * j, -0.04 * j, -0.2, 0.5 * j] }, L: { up: mix([0.5, -1, -0.5 * c], [1, 0.7, 0.2], j), lo: mix([0.3, -1, -0.3 * c], [0.6, 1, 0.2], j) }, R: { up: mix([-0.5, -1, -0.5 * c], [-1, 0.7, 0.2], j), lo: mix([-0.3, -1, -0.3 * c], [-0.6, 1, 0.2], j) } }; } },
};

/** Bakes everything once. The results are shared by all characters. */
export function bakeClips(kit) {
  const poser = new Poser(kit.rest), out = new Map(kit.clips);
  for (const [k, v] of Object.entries(IDLES)) out.set('idle:' + k, poser.bake('idle:' + k, v.seconds, v.fn));
  for (const [k, v] of Object.entries(SEATED)) out.set('seat:' + k, poser.bake('seat:' + k, v.seconds, v.fn));
  for (const [k, v] of Object.entries(MOVES)) out.set('move:' + k, poser.bake('move:' + k, v.seconds, v.fn, 24));
  return { clips: out, poser };
}
