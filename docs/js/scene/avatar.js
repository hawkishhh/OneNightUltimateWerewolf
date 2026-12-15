// One character on screen: its look, its idle pose, its emotes and its tumbles.

import * as THREE from '../../vendor/three.min.js';
import { getKit, loadKit, buildGeometry, atlasFor, buildSkeleton } from './kit.js';
import { bakeClips, IDLES } from './clips.js';
import { Ragdoll } from './ragdoll.js';

let shared = null;
export async function prepareAvatars(url, onProgress) { const kit = await loadKit(url, onProgress); shared ||= bakeClips(kit); return shared; }

const ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const seeded = (seed) => { let a = (seed || 1) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

export class Avatar {
  constructor(look) {
    this.group = new THREE.Group();               // where the character belongs
    this.inner = new THREE.Group();               // how far a tumble has carried it from there
    this.group.add(this.inner);
    const s = buildSkeleton();
    this.bones = new Map(s.bones.map((b) => [b.name, b])); this.skeleton = s.skeleton;
    this.material = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
    this.mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), this.material);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.inner.add(s.root, this.mesh); this.mesh.bind(this.skeleton, new THREE.Matrix4());
    this.mixer = new THREE.AnimationMixer(this.inner);
    this.propsOn = true; this.action = null; this.mode = 'idle'; this.idleName = 'idle:relaxed'; this.idleProps = true; this.after = null; this.aimAt = null; this.aimW = 0; this.home = null;
    this.setLook(look); this.idle('relaxed', 0);
  }

  setLook(look) {
    const key = JSON.stringify(look); if (key === this.lookKey) return; this.lookKey = key;
    this.mesh.geometry.dispose(); this.mesh.geometry = buildGeometry(look); this.mesh.geometry.computeBoundingBox();
    this.material.map = atlasFor(look); this.material.needsUpdate = true; this.look = look; this.props(this.propsOn);
  }
  props(on) { this.propsOn = on; const g = this.mesh.geometry; g.setDrawRange(0, on ? g.userData.all : g.userData.bare); }

  // ---------- playing clips ----------
  freeze(seconds = 0.28) { // remembers the current pose, so the next one can ease in from it
    this.snap = { t: 0, for: seconds, hips: this.bones.get('hips').position.clone(), q: [...this.bones].map(([, b]) => b.quaternion.clone()) };
  }
  clip(name, { loop = true, speed = 1, at = 0, blend = 0.28 } = {}) {
    const c = shared.clips.get(name); if (!c) return 0;
    this.freeze(blend); this.mixer.stopAllAction();
    for (const r of getKit().rest) { const b = this.bones.get(r.name); b.position.copy(r.p); b.quaternion.copy(r.q); }
    const a = this.mixer.clipAction(c); a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = true; a.timeScale = speed; a.time = at * c.duration; a.play(); this.keep();
    this.action = a; return c.duration / speed;
  }
  // The mixer only writes bones whose animated value changed, so it must always find them as it left them.
  // Blending and pointing are laid on top afterwards, and taken off again before the next update.
  keep() { let i = 0; this.pure ||= [...this.bones].map(() => new THREE.Quaternion()); for (const [, b] of this.bones) this.pure[i++].copy(b.quaternion); (this.pureHips ||= new THREE.Vector3()).copy(this.bones.get('hips').position); }
  restore() { let i = 0; for (const [, b] of this.bones) b.quaternion.copy(this.pure[i++]); this.bones.get('hips').position.copy(this.pureHips); }

  /** Sets the pose this character returns to after everything else. */
  idle(name, phase = Math.random(), blend = 0.35) {
    const own = IDLES[name]; this.idleName = own ? 'idle:' + name : name; this.idleProps = own ? own.props : false; this.idlePhase = phase;
    if (this.mode === 'idle') this.rest(blend);
  }
  rest(blend = 0.35) { this.mode = 'idle'; this.after = null; this.props(this.idleProps); this.clip(this.idleName, { at: this.idlePhase || 0, blend }); }
  /** Plays something once and goes back to the idle pose. */
  once(name, { speed = 1, props = false, blend = 0.16, hold = false } = {}) {
    const t = this.clip(name, { loop: false, speed, blend }); this.mode = 'once'; this.props(props); this.after = hold ? null : { in: t, do: () => this.rest(0.3) }; return t;
  }

  emote(id, seed = 1) {
    if (this.mode === 'flop' || this.mode === 'rise' || this.mode === 'down') return;
    if (id === 'flop') { const t = this.once('move:leap', { blend: 0.12 }); this.after = { in: t * 0.86, do: () => this.fall(seeded(seed), {}, true) }; return; }
    this.once('move:' + id);
  }

  // ---------- tumbling ----------
  /** Hands the body over to physics. With `up`, the character gets back on its feet afterwards. */
  fall(rand, push, up) {
    this.inner.updateWorldMatrix(true, true); _m.copy(this.inner.matrixWorld).invert();
    const place = (bone, off) => new THREE.Vector3(...off).applyMatrix4(this.bones.get(bone).matrixWorld).applyMatrix4(_m);
    this.doll = new Ragdoll(place, rand, push); this.mode = 'flop'; this.getUp = up; this.after = null; this.mixer.stopAllAction(); this.action = null; this.snap = null; this.props(false);
  }
  stand() { // lines the stand-up animation up with wherever the body came to rest
    const P = this.doll.pts, dir = _v.subVectors(P.head.p, P.pelvis.p), start = this.lying();
    const yaw = Math.atan2(dir.x, dir.z) - start.yaw, hips = this.bones.get('hips'), pos = hips.position.clone(), q = hips.quaternion.clone();
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), at = P.pelvis.p.clone().sub(start.pelvis.clone().applyQuaternion(turn)); at.y = 0;
    this.inner.position.copy(at); this.inner.quaternion.copy(turn);
    const back = turn.clone().invert(); hips.position.copy(pos.sub(at).applyQuaternion(back)); hips.quaternion.copy(back.multiply(q));
    const t = this.clip('Lie_StandUp', { loop: false, speed: 1.25, blend: 0.45 }); this.mode = 'rise'; this.doll = null;
    this.home = { t: 0, for: t, from: at.clone(), yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)) }; this.after = { in: t, do: () => { this.home = null; this.inner.position.set(0, 0, 0); this.inner.quaternion.identity(); this.rest(0.3); } };
  }
  lying() { // where the stand-up animation starts: hips position and the direction the head points
    if (shared.lying) return shared.lying;
    const rig = buildSkeleton(), g = new THREE.Group(); g.add(rig.root); const m = new THREE.AnimationMixer(g); m.clipAction(shared.clips.get('Lie_StandUp')).play(); m.setTime(0.001); g.updateMatrixWorld(true);
    const h = new THREE.Vector3().setFromMatrixPosition(rig.bones.find((b) => b.name === 'hips').matrixWorld), k = new THREE.Vector3().setFromMatrixPosition(rig.bones.find((b) => b.name === 'head').matrixWorld).sub(h);
    return (shared.lying = { pelvis: h, yaw: Math.atan2(k.x, k.z) });
  }

  /** Points the right arm at a spot in the world, or lets it drop again with null. */
  aim(point) { this.aimAt = point ? point.clone() : null; if (point) this.aimLast = this.aimAt; }

  update(dt) {
    if (this.mode === 'flop') {
      this.doll.update(dt); const s = shared.poser.solve(this.doll.pose());
      for (const [k, v] of Object.entries(s)) if (k === 'hipsPos') this.bones.get('hips').position.copy(v); else this.bones.get(k).quaternion.copy(v);
      if (this.doll.done) { if (this.getUp) this.stand(); else if (this.doll.time > 3.4) this.mode = 'down'; }
      return;
    }
    if (this.mode === 'down') return;
    this.restore(); this.mixer.update(dt); this.keep();
    if (this.snap) {
      const s = this.snap; s.t += dt; const k = ease(s.t / s.for);
      if (k >= 1) this.snap = null;
      else { let i = 0; for (const [, b] of this.bones) { _q.copy(b.quaternion); b.quaternion.copy(s.q[i++]).slerp(_q, k); } const h = this.bones.get('hips'); _v.copy(h.position); h.position.copy(s.hips).lerp(_v, k); }
    }
    if (this.home) { const h = this.home; h.t += dt; const k = 1 - ease((h.t / h.for - 0.45) / 0.55); this.inner.position.copy(h.from).multiplyScalar(k); this.inner.quaternion.setFromAxisAngle(_v.set(0, 1, 0), h.yaw * k); }
    this.aimW += ((this.aimAt ? 1 : 0) - this.aimW) * Math.min(1, dt * 9);
    if (this.aimW > 0.01 && this.aimLast) this.pointArm();
    if (this.after && (this.after.in -= dt) <= 0) { const f = this.after.do; this.after = null; f(); }
  }

  pointArm() {
    const chest = this.bones.get('chest'), up = this.bones.get('upperarmr'), lo = this.bones.get('lowerarmr'); chest.updateWorldMatrix(true, false);
    const d = this.aimLast.clone().applyMatrix4(_m.copy(chest.matrixWorld).invert()).sub(up.position).normalize(), s = shared.poser.solve({ R: { up: d.toArray(), lo: d.toArray() } });
    up.quaternion.slerp(s.upperarmr, this.aimW); lo.quaternion.slerp(s.lowerarmr, this.aimW);
  }

  /** Away players fade to gray. */
  away(on) { this.material.color.set(on ? '#6f7892' : '#ffffff'); }
  /** World position of a bone, for labels and effects. */
  spot(bone, off = [0, 0, 0], out = new THREE.Vector3()) { const b = this.bones.get(bone); b.updateWorldMatrix(true, false); return out.set(...off).applyMatrix4(b.matrixWorld); }
  dispose() { this.mixer.stopAllAction(); this.mesh.geometry.dispose(); this.material.dispose(); this.skeleton.dispose(); this.group.removeFromParent(); }
}
export { getKit };
