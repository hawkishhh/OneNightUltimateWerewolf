// Framing: works out where the camera must stand so that everything important fits the free part of the screen.

import * as THREE from '../../vendor/three.min.js';

const _p = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _z = new THREE.Vector3();

/** points: spots that must be visible. safe: { l, t, r, b } in pixels. dir: the way the camera looks. */
export function fit(cam, points, safe, w, h, dir, { near = 2, far = 60 } = {}) {
  const d = dir.clone().normalize(), mid = points.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(points.length);
  cam.aspect = w / h; cam.updateProjectionMatrix();
  const look = new THREE.Matrix4().lookAt(new THREE.Vector3(), d, new THREE.Vector3(0, 1, 0)); cam.quaternion.setFromRotationMatrix(look);
  look.extractBasis(_r, _u, _z); const px = (D) => (2 * D * Math.tan((cam.fov * Math.PI) / 360)) / h;
  const cx = (safe.l + safe.r) / 2, cy = (safe.t + safe.b) / 2, sw = safe.r - safe.l, sh = safe.b - safe.t;
  const bounds = () => { cam.updateMatrixWorld(true); let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const p of points) { _p.copy(p).project(cam); if (_p.z > 1) return null; const x = (_p.x * 0.5 + 0.5) * w, y = (0.5 - _p.y * 0.5) * h; a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); e = Math.max(e, y); } return [a, b, c, e]; };
  const place = (D) => { cam.position.copy(mid).addScaledVector(d, -D); let q; for (let i = 0; i < 6; i++) { q = bounds(); if (!q) return null; cam.position.addScaledVector(_r, ((q[0] + q[1]) / 2 - cx) * px(D)).addScaledVector(_u, -((q[2] + q[3]) / 2 - cy) * px(D)); } return bounds(); };
  let lo = near, hi = far;
  for (let i = 0; i < 18; i++) { const D = (lo + hi) / 2, q = place(D); if (q && q[1] - q[0] <= sw && q[3] - q[2] <= sh) hi = D; else lo = D; }
  place(hi); return { position: cam.position.clone(), quaternion: cam.quaternion.clone() };
}

/** A camera that glides toward wherever it should be. */
export class Glide {
  constructor(cam) { this.cam = cam; this.goal = null; this.rate = 3; this.sway = 0; this.t = 0; this.at = { p: new THREE.Vector3(), q: new THREE.Quaternion() }; }
  to(goal, { snap = false, rate = 3 } = {}) { this.goal = goal; this.rate = rate; if (snap || !this.started) { this.at.p.copy(goal.position); this.at.q.copy(goal.quaternion); this.started = true; } }
  update(dt) {
    if (!this.goal) return; const k = 1 - Math.exp(-this.rate * dt); this.at.p.lerp(this.goal.position, k); this.at.q.slerp(this.goal.quaternion, k); this.t += dt;
    this.cam.position.copy(this.at.p); this.cam.quaternion.copy(this.at.q);
    if (this.sway) { this.cam.translateX(Math.sin(this.t * 0.31) * this.sway); this.cam.translateY(Math.sin(this.t * 0.23 + 1) * this.sway * 0.6); }
    this.cam.updateMatrixWorld();
  }
}
/** Where a point lands on the screen, in pixels. */
export function toScreen(cam, p, w, h, out = {}) { _p.copy(p).project(cam); out.x = (_p.x * 0.5 + 0.5) * w; out.y = (0.5 - _p.y * 0.5) * h; out.front = _p.z < 1; return out; }
