// The village square: where your character is dressed, and where everyone lines up before a round.

import * as THREE from '../../vendor/three.min.js';
import { Avatar } from './avatar.js';
import { IDLE_ORDER } from './clips.js';
import { Builder, things, textures, makeSky, makeSpecks, makeFlame, paintTexture } from './props.js';
import { fit, Glide, toScreen } from './camera.js';

// Ten places to stand. The first is always you, front and center. Each place has its own idle pose.
const WIDE = [[0, 0, 2.3], [-1.85, 0, 1.3], [1.85, 0, 1.3], [-3.6, 0, 0.4], [3.6, 0, 0.4], [-1, 0.6, -0.9], [1, 0.6, -0.9], [-2.8, 0.6, -1.2], [2.8, 0.6, -1.2], [4.7, 0.6, -1.4]];
const TALL = [[0, 0, 2.6], [-1.2, 0, 1.2], [1.2, 0, 1.2], [-0.74, 0.6, -0.9], [0.74, 0.6, -0.9]];
// From six people on, a tall screen stacks them like a group photo: narrow rows on high steps, so nobody's name covers a face.
const STEPS = [[1.05, -0.35], [2.1, -1.95], [3.1, -3.5]], TALL_10 = [TALL[0], TALL[1], TALL[2], [0, STEPS[0][0], -0.35], [-1.72, STEPS[0][0], -0.45], [1.72, STEPS[0][0], -0.45], [-0.88, STEPS[1][0], -1.95], [0.88, STEPS[1][0], -1.95], [-1.72, STEPS[2][0], -3.5], [1.72, STEPS[2][0], -3.5]];
const DIR_WIDE = new THREE.Vector3(0, -0.13, -1), DIR_TALL = new THREE.Vector3(0, -0.36, -1), DIR_STACK = new THREE.Vector3(0, -0.4, -1);

export class LobbyView {
  constructor() {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 160); this.glide = new Glide(this.camera); this.glide.sway = 0.05;
    this.people = new Map(); this.leaving = []; this.puffs = []; this.ticks = []; this.solo = true; this.turn = 0.25; this.turnTo = 0.25; this.safe = { l: 20, t: 20, r: 300, b: 300 }; this.w = this.h = 1; this.me = null;
    this.build();
  }

  build() {
    const s = this.scene; s.fog = new THREE.Fog('#4b4a78', 22, 62);
    s.add(makeSky({ top: '#172148', mid: '#3c4888', low: '#d98472', moon: [-0.1, 0.235, -1], moonSize: 2.6 }));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 40), new THREE.MeshLambertMaterial({ map: textures.grass() })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; s.add(ground);
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(19, 48), new THREE.MeshLambertMaterial({ map: textures.cobbles() })); plaza.rotation.x = -Math.PI / 2; plaza.position.z = 7; plaza.receiveShadow = true; s.add(plaza);

    const b = new Builder();
    things.house(b, -8.6, -11.4, 0.5, { w: 5.6, d: 4, h: 3.2, roof: '#7d3640', lit: [1, 1, 1] });
    things.house(b, 7.8, -11.8, -0.42, { w: 4.8, d: 3.6, h: 2.8, roof: '#3f5472', lit: [1, 0, 1] });
    things.house(b, 2.4, -21, -0.1, { w: 5.4, d: 4, h: 3.1, roof: '#5d4a68', lit: [0, 1, 1] });
    things.house(b, -17, -13, 0.8, { w: 4.6, d: 3.4, h: 2.6, roof: '#3c5f5a', lit: [1, 0, 0] });
    things.house(b, 16.4, -14, -0.75, { w: 5, d: 3.6, h: 2.8, roof: '#7a4a35', lit: [0, 1, 1] });
    // steps where the back rows stand
    this.low = new Builder().box(11.9, 0.55, 3.6, '#6f7485', 0, 0.27, -2.1, null, { vary: 0.02 }).box(12.3, 0.12, 3.8, '#868b9c', 0, 0.54, -2.1).build(); s.add(this.low);
    const high = new Builder(); STEPS.forEach(([y, z], i) => { const w = 6.4 - i * 0.5; high.box(w, y, 1.6, '#6f7485', 0, y / 2 - 0.06, z - 0.05, null, { vary: 0.02 }).box(w + 0.3, 0.12, 1.75, '#868b9c', 0, y - 0.06, z); for (const k of [-1, 0, 1]) high.box(0.9, y * 0.42, 0.06, '#7c8193', k * w * 0.31 + (i % 2) * 0.3, y * 0.5, z + 0.78); }); this.high = high.build(); this.high.visible = false; s.add(this.high);
    // well
    b.push(7.2, 0, -2.4).cyl(0.95, 1.05, 0.9, '#767b8c', 0, 0.45, 0, null, { seg: 12 }).cyl(0.72, 0.72, 0.06, '#141a2e', 0, 0.91, 0, null, { seg: 12 }); for (const k of [-1, 1]) b.box(0.12, 1.9, 0.12, '#4a3226', k * 0.88, 1.6, 0); b.roof(2.3, 0.75, 1.7, '#7d3640', 0, 2.45, 0).cyl(0.07, 0.07, 1.7, '#4a3226', 0, 2, 0, [0, 0, Math.PI / 2]).cyl(0.16, 0.13, 0.28, '#6b4630', 0.1, 1.45, 0).pop();
    for (const [x, z, y, k] of [[-5.6, -2.5, 0, 1.15], [-6.4, -2.1, 0, 1], [-6, -2.9, 0.78, 0.9], [5.1, -4.2, 0, 1.1]]) things.barrel(b, x, z, y, k);
    for (const [x, z, y, k] of [[-5.1, -3.4, 0, 1.2], [5.9, -4.6, 0, 1.25], [5.8, -4.5, 0.76, 0.9]]) things.crate(b, x, z, y, k);
    things.post(b, -6.1, -0.6, 1); things.post(b, 6.5, -0.8, -1); things.post(b, -3.4, -9.5, 1); things.post(b, 3.6, -9.8, -1);
    for (const [x, z, k] of [[-10.5, -6, 1.5], [-12.5, -3, 1.2], [-9.4, -14, 1.8], [10.4, -5.4, 1.4], [12.8, -3.4, 1.7], [9.5, -15, 1.9], [-4.6, -20, 1.9], [8.6, -22, 2.1], [-18, -8, 2], [18.5, -9, 2.1], [-16, -17, 2.2], [15, -18, 2.3], [-9.5, -22, 2.3], [12, -24, 2.5]]) things.pine(b, x, z, k);
    for (const [x, z, k] of [[-7.6, 0.6, 1.2], [7.8, 1, 1], [-8.6, -0.8, 0.8], [8.8, 0, 1.4]]) things.rock(b, x, z, k);
    // strings of little flags between the houses
    const flag = ['#c4213b', '#f2a93b', '#2f6fb0', '#2f9c7a', '#e6ecf5'], string = (a, z, n) => { const A = new THREE.Vector3(...a), Z = new THREE.Vector3(...z); let last = A.clone(); for (let i = 1; i <= n; i++) { const t = i / n, p = A.clone().lerp(Z, t); p.y -= Math.sin(t * Math.PI) * 1.05; const q = last.clone().lerp(p, 0.5), L = last.distanceTo(p); b.box(L, 0.03, 0.03, '#2a2433', q.x, q.y, q.z, [0, -Math.atan2(p.z - last.z, p.x - last.x), Math.atan2(p.y - last.y, Math.hypot(p.x - last.x, p.z - last.z))]); b.cone(0.17, 0.42, flag[i % 5], q.x, q.y - 0.22, q.z, [Math.PI, 0, 0], { seg: 3 }); last = p; } };
    string([-6.6, 5.6, -9.2], [6, 5.3, -9.7], 21); string([-6.1, 2.9, -0.6], [-6.8, 5.2, -9.2], 11); string([6.5, 2.9, -0.8], [6.2, 5, -9.7], 11);
    s.add(b.build());

    s.add(new THREE.HemisphereLight('#8fa3e8', '#58463c', 1.5));
    const moon = new THREE.DirectionalLight('#c3cfff', 1.5); moon.position.set(-7, 10, -3); s.add(moon);
    const key = new THREE.DirectionalLight('#ffd9ab', 2.1); key.position.set(5, 8, 9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; Object.assign(key.shadow.camera, { left: -8, right: 8, top: 7, bottom: -5, near: 1, far: 30 }); s.add(key);
    for (const f of [makeFlame('#ffab57', 30, 12, -5.3, 2.5, 0.1), makeFlame('#ffab57', 30, 12, 5.7, 2.5, 0)]) { s.add(f); this.ticks.push(f.userData.tick); }
    const flies = makeSpecks({ n: 46, box: [18, 3.4, 9], at: [0, 2, -2], color: '#ffd98a', size: 0.085, rise: 0.05 }); s.add(flies); this.ticks.push(flies.userData.tick);
    this.puffMap = paintTexture(64, (x, S) => { const q = x.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(255,255,255,.95)'); q.addColorStop(0.5, 'rgba(230,236,250,.55)'); q.addColorStop(1, 'rgba(230,236,250,0)'); x.fillStyle = q; x.fillRect(0, 0, S, S); });
  }

  get tall() { return this.w / this.h < 0.95; }
  get stacked() { return this.tall && this.count > 5; }
  places() { return !this.tall ? WIDE : this.stacked ? TALL_10 : TALL; }

  /** Shows one character alone, for the dressing room and the start screen. */
  showSolo(look, safe) { this.solo = true; this.zoom = false; this.safe = safe; this.sync([{ id: 'me', look, on: true }], 'me'); this.frame(); }
  /** Shows the whole line-up. `players` are the seated ones, in join order. */
  showAll(players, me, safe, zoom = false) { const was = this.solo && !this.zoom; this.solo = zoom; this.zoom = zoom; this.safe = safe; if (was && this.people.has('me') && me !== 'me') { this.people.set(me, this.people.get('me')); this.people.delete('me'); } this.sync(players, me); this.frame(); }

  sync(players, me) {
    this.me = me; this.count = Math.min(10, players.length); const order = [...players.filter((p) => p.id === me), ...players.filter((p) => p.id !== me)], spots = this.places(); this.low.visible = !this.stacked; this.high.visible = this.stacked;
    for (const [id, a] of this.people) if (!order.some((p) => p.id === id)) { this.people.delete(id); this.walkOff(a); }
    order.slice(0, 10).forEach((p, i) => {
      let a = this.people.get(p.id); const [x, y, z] = spots[i], fresh = !a;
      if (fresh) { a = { av: new Avatar(p.look), slot: -1, at: new THREE.Vector3(), to: new THREE.Vector3(), face: 0 }; this.people.set(p.id, a); this.scene.add(a.av.group); }
      else if (JSON.stringify(p.look) !== a.av.lookKey) { a.av.setLook(p.look); this.puff(a.at, 9); a.pop = 1; }
      a.to.set(x, y, z); a.facing = -x * 0.07; a.av.away(p.on === false);
      if (a.slot !== i) { a.slot = i; a.av.idle(IDLE_ORDER[i], (i * 0.37) % 1); }
      if (fresh) { if (i === 0 || this.instant) a.at.copy(a.to); else { const side = x < 0 || (x === 0 && i % 2) ? -1 : 1; a.at.set(side * 9, 0, z + 0.5); a.hello = true; } }
    });
  }
  walkOff(a) { a.to.set(Math.sign(a.at.x || 1) * 11, 0, a.at.z + 0.6); a.gone = true; this.leaving.push(a); }

  frame(snap = false) {
    const pts = [], n = this.people.size, spots = this.places().slice(0, Math.max(1, n)), half = this.tall ? 0.5 : 0.8;
    if (this.solo) { const [x, y, z] = this.places()[0]; for (const [dx, dy] of [[-0.95, 0], [0.95, 0], [0, 2.75], [0, -0.15]]) pts.push(new THREE.Vector3(x + dx, y + dy, z)); }
    else { for (const [x, y, z] of spots) pts.push(new THREE.Vector3(x - half, y, z), new THREE.Vector3(x + half, y, z), new THREE.Vector3(x, y + 2.75, z)); if (n < 4) for (const k of [-1, 1]) pts.push(new THREE.Vector3(k * (this.tall ? 1.5 : 3.4), 0, 1)); pts.push(new THREE.Vector3(0, -0.25, spots[0][2])); }
    const goal = fit(this.camera, pts, this.safe, this.w, this.h, this.stacked && !this.solo ? DIR_STACK : this.tall ? DIR_TALL : DIR_WIDE, { near: 3, far: 46 });
    this.glide.to(goal, { snap: snap || !this.ready, rate: 3.4 }); this.ready = true;
  }
  resize(w, h) { const t = this.tall; this.w = w; this.h = h; this.low.visible = !this.stacked; this.high.visible = this.stacked; if (t !== this.tall && this.people.size) { const sp = this.places(); for (const a of this.people.values()) a.to.set(...sp[a.slot]); } if (this.people.size) this.frame(); }

  emote(id, emote, seed) { const a = this.people.get(id); if (a && !a.walking) a.av.emote(emote, seed); }
  puff(at, n = 7) { for (let i = 0; i < n; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffMap, transparent: true, depthWrite: false, opacity: 0.9 })); const a = (i / n) * 6.28; m.position.set(at.x + Math.cos(a) * 0.35, at.y + 0.5 + (i % 3) * 0.55, at.z + Math.sin(a) * 0.35 + 0.2); m.userData = { v: new THREE.Vector3(Math.cos(a) * 1.5, 0.7, Math.sin(a) * 0.9), t: 0 }; this.scene.add(m); this.puffs.push(m); } }
  /** Turns your own character while you drag. */
  spin(by) { this.turnTo += by; }

  update(dt, time) {
    for (const f of this.ticks) f(dt, time);
    this.turn += (this.turnTo - this.turn) * Math.min(1, dt * 10);
    for (const a of [...this.people.values(), ...this.leaving]) {
      const g = a.av.group, d = a.to.clone().sub(a.at); d.y = 0; const L = d.length();
      if (L > 0.06) {
        const run = L > 3 || a.walking === 'run', sp = run ? 4.6 : 2; if (a.walking !== (run ? 'run' : 'walk')) { a.walking = run ? 'run' : 'walk'; a.av.mode = 'walk'; a.av.props(a.av.idleProps); a.av.after = null; a.av.clip(run ? 'Running_A' : 'Walking_A', { speed: run ? 1.05 : 1.15, blend: 0.18 }); }
        d.multiplyScalar(Math.min(1, (sp * dt) / L)); a.at.add(d); a.at.y += (a.to.y - a.at.y) * Math.min(1, dt * 5); a.face = turnTo(a.face, Math.atan2(d.x, d.z), dt * 9);
      } else {
        a.at.x = a.to.x; a.at.z = a.to.z; a.at.y += (a.to.y - a.at.y) * Math.min(1, dt * 9);
        if (a.walking) { a.walking = null; a.av.rest(0.25); if (a.hello) { a.hello = false; a.av.emote('wave'); } }
        const own = this.solo && a.slot === 0; a.face = turnTo(a.face, own ? this.turn : a.facing || 0, dt * (own ? 30 : 6));
      }
      if (a.pop) { a.pop = Math.max(0, a.pop - dt * 3.2); const k = Math.sin(a.pop * Math.PI) * 0.14; g.scale.set(1 + k, 1 - k, 1 + k); }
      g.position.copy(a.at); g.rotation.y = a.face; a.av.update(dt);
    }
    this.leaving = this.leaving.filter((a) => { if (Math.abs(a.at.x) < 10.5) return true; a.av.dispose(); return false; });
    this.puffs = this.puffs.filter((m) => { const u = m.userData; u.t += dt * 1.5; m.position.addScaledVector(u.v, dt); u.v.multiplyScalar(1 - dt * 2.4); m.scale.setScalar(0.7 + u.t * 1.2); m.material.opacity = 0.9 * (1 - u.t); if (u.t < 1) return true; m.material.dispose(); m.removeFromParent(); return false; });
    this.glide.update(dt);
    this.onLabels?.(this);
  }
  /** Screen position just above a character's head. */
  label(id, out) { const a = this.people.get(id); if (!a) return null; _t.set(a.at.x, a.at.y + (HAT[a.av.look.hat] || 2.05) + 0.14, a.at.z); return toScreen(this.camera, _t, this.w, this.h, out); }
}
const _t = new THREE.Vector3(), HAT = { helmet: 2.2, bear: 2.2, wizard: 2.62, hood: 2.1 };
const turnTo = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * Math.min(1, k); };
