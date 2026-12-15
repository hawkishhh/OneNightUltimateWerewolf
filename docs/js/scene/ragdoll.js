// A small ragdoll: points joined by sticks, falling under gravity onto a flat floor.
// It runs in fixed steps from a shared random seed, so everyone sees practically the same tumble.

import * as THREE from '../../vendor/three.min.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const POINTS = [ // name, bone it follows, offset from that bone, radius, weight
  ['pelvis', 'hips', [0, 0.08, 0], 0.25, 2.2], ['chest', 'chest', [0, 0.05, 0], 0.27, 2], ['head', 'head', [0, 0.36, 0.02], 0.42, 1.5],
  ['sL', 'upperarml', [0, 0, 0], 0.12, 0.8], ['sR', 'upperarmr', [0, 0, 0], 0.12, 0.8], ['eL', 'lowerarml', [0, 0, 0], 0.08, 0.5], ['eR', 'lowerarmr', [0, 0, 0], 0.08, 0.5],
  ['wL', 'handl', [0, 0.03, 0], 0.09, 0.5], ['wR', 'handr', [0, 0.03, 0], 0.09, 0.5], ['hL', 'upperlegl', [0, 0, 0], 0.15, 1], ['hR', 'upperlegr', [0, 0, 0], 0.15, 1],
  ['kL', 'lowerlegl', [0, 0, 0], 0.1, 0.6], ['kR', 'lowerlegr', [0, 0, 0], 0.1, 0.6], ['fL', 'footl', [0, 0, 0], 0.1, 0.7], ['fR', 'footr', [0, 0, 0], 0.1, 0.7],
];
const STICKS = [['pelvis', 'chest'], ['chest', 'head'], ['chest', 'sL'], ['chest', 'sR'], ['sL', 'sR'], ['sL', 'pelvis'], ['sR', 'pelvis'], ['pelvis', 'hL'], ['pelvis', 'hR'], ['hL', 'hR'], ['hL', 'chest'], ['hR', 'chest'],
  ['hL', 'sL'], ['hR', 'sR'], ['hL', 'sR'], ['hR', 'sL'], ['sL', 'eL'], ['sR', 'eR'], ['eL', 'wL'], ['eR', 'wR'], ['hL', 'kL'], ['hR', 'kR'], ['kL', 'fL'], ['kR', 'fR']];
const APART = [['head', 'pelvis', 0.86], ['head', 'sL', 0.42], ['head', 'sR', 0.42], ['wL', 'pelvis', 0.3], ['wR', 'pelvis', 0.3], ['wL', 'chest', 0.28], ['wR', 'chest', 0.28], ['wL', 'head', 0.42], ['wR', 'head', 0.42], ['kL', 'kR', 0.2], ['fL', 'fR', 0.2], ['fL', 'pelvis', 0.36], ['fR', 'pelvis', 0.36], ['eL', 'pelvis', 0.28], ['eR', 'pelvis', 0.28]];
const STEP = 1 / 100, GRAVITY = -13;

export class Ragdoll {
  /** `place(boneName, offset)` gives a point of the current pose, in the character's own space. */
  constructor(place, rand, push = {}) {
    this.pts = {}; this.time = 0; this.left = 0; this.calm = 0;
    for (const [n, bone, off, r, w] of POINTS) { const p = place(bone, off); this.pts[n] = { p, o: p.clone(), r, im: 1 / w }; }
    const L = this.pts; this.sticks = STICKS.map(([a, b]) => [L[a], L[b], L[a].p.distanceTo(L[b].p)]); this.apart = APART.map(([a, b, d]) => [L[a], L[b], d]);
    const s = (k) => (rand() * 2 - 1) * k, v = V(push.x ?? s(0.9), push.y ?? 3.9 + rand() * 0.7, push.z ?? s(0.7)), spin = push.spin ?? V(s(5) + (rand() < 0.5 ? -5 : 5), s(3), s(5)), mid = L.chest.p.clone();
    for (const q of Object.values(L)) { const vel = spin.clone().cross(q.p.clone().sub(mid)).add(v); q.o.copy(q.p).addScaledVector(vel, -STEP); }
  }
  update(dt) {
    this.left += Math.min(dt, 0.1);
    while (this.left >= STEP) { this.left -= STEP; this.step(); }
  }
  step() {
    this.time += STEP; const all = Object.values(this.pts), t = V(); let move = 0;
    for (const q of all) { t.copy(q.p); q.p.addScaledVector(V().subVectors(q.p, q.o), 0.997); q.p.y += GRAVITY * STEP * STEP; q.o.copy(t); }
    const d = V();
    for (let k = 0; k < 10; k++) {
      for (const [a, b, len] of this.sticks) { d.subVectors(b.p, a.p); const L = d.length() || 1e-6, f = (L - len) / L / (a.im + b.im); a.p.addScaledVector(d, f * a.im); b.p.addScaledVector(d, -f * b.im); }
      for (const [a, b, len] of this.apart) { d.subVectors(b.p, a.p); const L = d.length() || 1e-6; if (L >= len) continue; const f = ((L - len) / L / (a.im + b.im)) * 0.5; a.p.addScaledVector(d, f * a.im); b.p.addScaledVector(d, -f * b.im); }
      for (const q of all) if (q.p.y < q.r) {
        const vy = q.p.y - q.o.y; q.p.y = q.r;
        if (k === 0) { q.o.y = q.p.y + Math.min(0, vy) * 0.38; q.o.x += (q.p.x - q.o.x) * 0.22; q.o.z += (q.p.z - q.o.z) * 0.22; } // a little bounce, a lot of friction
      }
    }
    for (const q of all) move += q.p.distanceTo(q.o);
    this.calm = move / all.length < 0.0016 ? this.calm + STEP : 0;
  }
  get done() { return this.time > 3.4 || (this.time > 1.3 && this.calm > 0.25); }

  /** The pose as the poser understands it. */
  pose() {
    const P = Object.fromEntries(Object.entries(this.pts).map(([k, q]) => [k, q.p]));
    const basis = (up, left) => { const y = up.clone().normalize(), z = left.clone().cross(y).normalize(), x = y.clone().cross(z); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
    const sub = (a, b) => V().subVectors(a, b), torso = sub(P.chest, P.pelvis);
    const hips = basis(torso, sub(P.hL, P.hR)), chest = basis(torso.clone().add(sub(P.head, P.chest).multiplyScalar(0.3)), sub(P.sL, P.sR)), head = basis(sub(P.head, P.chest), sub(P.sL, P.sR));
    const ih = hips.clone().invert(), spine = new THREE.Quaternion().slerp(ih.clone().multiply(chest), 0.5), cLocal = spine.clone().invert().multiply(ih.clone().multiply(chest)), ic = chest.clone().invert();
    const arm = (s, e, w) => ({ up: sub(e, s).applyQuaternion(ic).normalize().toArray(), lo: sub(w, e).applyQuaternion(ic).normalize().toArray() });
    const leg = (h, k, f) => ({ up: sub(k, h).applyQuaternion(ih).normalize(), lo: sub(f, k).applyQuaternion(ih).normalize() });
    return { hipsQ: hips, spineQ: spine, chestQ: cLocal, headQ: ic.clone().multiply(head), hipsAt: P.pelvis.clone().sub(V(0, 0.08, 0).applyQuaternion(hips)), L: arm(P.sL, P.eL, P.wL), R: arm(P.sR, P.eR, P.wR), legs: { L: leg(P.hL, P.kL, P.fL), R: leg(P.hR, P.kR, P.fR) } };
  }
}
