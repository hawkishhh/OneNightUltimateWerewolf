// The table: seats, cards, night turns, votes, the reveal and the replay.

import * as THREE from '../../vendor/three.min.js';
import { Avatar } from './avatar.js';
import { SEAT_ORDER } from './clips.js';
import { Card, makeCardTextures, cardTextures, CARD_W, CARD_H } from './cards.js';
import { buildPlace } from './places.js';
import { paintTexture } from './props.js';
import { fit, Glide, toScreen } from './camera.js';
import { revealTimes } from '../../shared/narration.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TOP = 0.78;
export const SEAT_COLORS = ['#f2a93b', '#4cc9bb', '#d8455c', '#6ea3dc', '#a693e0', '#8fce5a', '#f08a4b', '#f4f1e2', '#e58fc4', '#b98a3e'];
const C_SLOTS = ['c:0', 'c:1', 'c:2'], pSlot = (id) => 'p:' + id;
const sleep = (ms, sig) => new Promise((ok, no) => { const t = setTimeout(ok, ms); sig?.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('stopped', 'AbortError')); }, { once: true }); });

export class TableView {
  constructor() {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 160); this.glide = new Glide(this.camera); this.glide.sway = 0.035;
    this.w = this.h = 1; this.safe = { l: 10, t: 70, r: 300, b: 300 }; this.seats = new Map(); this.cards = new Map(); this.slots = new Map(); this.coins = new Map(); this.arrows = []; this.puffs = []; this.marks = new Map(); this.picked = new Set(); this.targets = new Set(); this.seq = []; this.day = 0; this.dayTo = 0; this.queue = Promise.resolve(); this.clock = () => Date.now(); this.roundId = null; this.sounds = null;
    this.puffMap = paintTexture(64, (x, S) => { const q = x.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(1, 'rgba(220,228,245,0)'); x.fillStyle = q; x.fillRect(0, 0, S, S); });
  }
  sound(name, opt) { this.sounds?.(name, opt); }

  // ---------- setting the table ----------
  /** Lays out a new round. Cards start face down in front of everyone. */
  async setup(view) {
    await makeCardTextures(); this.clear(); const r = view.round; this.roundId = r.id; this.me = r.seats.includes(view.me.id) ? view.me.id : null; this.placeId = view.settings.table;
    const at = this.me ? r.seats.indexOf(this.me) : 0, order = [...r.seats.slice(at), ...r.seats.slice(0, at)]; this.order = order; this.others = this.me ? order.slice(1) : order;
    const who = new Map(view.players.map((p) => [p.id, p])); this.seatColor = new Map(r.seats.map((id, i) => [id, SEAT_COLORS[i % 10]]));
    this.others.forEach((id, i) => { const p = who.get(id), av = new Avatar(p?.look || { face: 'knight', hat: 'none', body: 'knight', cape: 'none', hand: 'none', off: 'none', dye: 'ash', skin: 'light', hair: 'original' }), s = { id, av, pos: V(), angle: 0, dead: false, awake: true, sitAs: SEAT_ORDER[(i * 2 + (id.charCodeAt(1) || 0)) % 3] }; av.idle('seat:' + s.sitAs, (i * 0.29) % 1, 0); this.scene.add(av.group); this.seats.set(id, s); });
    for (const s of [...r.seats.map(pSlot), ...C_SLOTS]) { const c = new Card(); this.scene.add(c.group, c.glow); this.cards.set(s, c); }
    this.seen = (view.me.know || []).length; this.layout(); this.frame(true);
    for (const [s, c] of this.cards) c.put(this.pose(s));
  }
  clear() {
    this.stopReplay(); for (const s of this.seats.values()) s.av.dispose(); for (const c of this.cards.values()) c.dispose(); for (const c of this.coins.values()) c.mesh.removeFromParent(); for (const a of this.arrows) a.group.removeFromParent(); this.place?.removeFromParent(); this.stools?.removeFromParent();
    this.seats.clear(); this.cards.clear(); this.coins.clear(); this.marks.clear(); this.arrows = []; this.seq = []; this.picked.clear(); this.targets.clear(); this.place = null; this.placeKey = null; this.queue = Promise.resolve(); this.turnKey = null;
  }
  get tall() { return this.w / this.h < 0.95; }

  layout() {
    const n = this.others.length, tall = this.tall; this.wasTall = tall;
    this.rx = tall ? 1.6 + n * 0.018 : Math.max(2.55, 2.15 + n * 0.175); this.rz = tall ? Math.max(3.05, 2.72 + n * 0.1) : Math.max(2.25, 2.0 + n * 0.055);
    const key = `${this.placeId}|${tall}|${n}`;
    if (key !== this.placeKey) {
      this.placeKey = key; this.place?.removeFromParent(); this.place = buildPlace(this.placeId, { rx: this.rx, rz: this.rz, top: TOP }); this.scene.add(this.place); this.scene.background = this.place.bg.clone(); this.place.setDay(this.day);
    }
    // seats spread evenly along the rim, leaving the near side open for you
    const spread = this.me ? Math.min(tall ? 141 : 126, [0, 0, 50, 72, 90, 102, 111, 118, 122, 126][Math.min(9, n)] + (tall ? 12 : 0)) : 130, S = (spread * Math.PI) / 180, ex = this.rx + (tall ? 0.46 : 0.52), ez = this.rz + 0.5;
    const steps = 240, arc = [0]; const pt = (a) => [Math.sin(a) * ex, -Math.cos(a) * ez]; for (let i = 1; i <= steps; i++) { const a = pt(-S + (2 * S * (i - 1)) / steps), b = pt(-S + (2 * S * i) / steps); arc.push(arc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const at = (f) => { const L = f * arc[steps]; let i = 1; while (i < steps && arc[i] < L) i++; return -S + (2 * S * (i - 1 + (L - arc[i - 1]) / (arc[i] - arc[i - 1] || 1))) / steps; };
    this.slots.clear(); this.stools?.removeFromParent(); this.stools = new THREE.Group(); this.scene.add(this.stools); const stool = new THREE.CylinderGeometry(0.34, 0.28, 0.4, 10), mat = new THREE.MeshLambertMaterial({ color: this.place.look.stool, flatShading: true });
    this.others.forEach((id, i) => {
      const s = this.seats.get(id), a = n === 1 ? 0 : at(i / (n - 1)), [x, z] = pt(a); s.angle = a; s.pos.set(x, 0, z); s.yaw = Math.atan2(-x, (tall ? 1.4 : 0.9) - z); s.av.group.position.copy(s.pos); s.av.group.rotation.y = s.yaw;
      const k = new THREE.Mesh(stool, mat); k.position.set(x, 0.2, z); k.castShadow = k.receiveShadow = true; this.stools.add(k);
      const inX = (this.rx - (tall ? 0.58 : 0.62)) * Math.sin(a), inZ = -(this.rz - 0.66) * Math.cos(a); this.slots.set(pSlot(id), { p: V(inX, TOP + 0.014, inZ), yaw: -a * 0.14 });
    });
    if (this.me) this.slots.set(pSlot(this.me), { p: V(0, TOP + 0.014, this.rz - 0.68), yaw: 0 });
    C_SLOTS.forEach((c, i) => this.slots.set(c, { p: tall ? V(0, TOP + 0.014, (i - 1) * CARD_H * 0.88) : V((i - 1) * CARD_W * 1.1, TOP + 0.014, 0.02), yaw: 0 }));
    for (const c of C_SLOTS) if (this.cards.get(c)) this.cards.get(c).size = 0.8; for (const c of this.cards.values()) c.ground = TOP + 0.008;
  }
  points() {
    const pts = []; for (const s of this.seats.values()) { const side = V(Math.cos(s.yaw), 0, -Math.sin(s.yaw)).multiplyScalar(this.tall ? 0.42 : 0.72); pts.push(s.pos.clone().add(side).setY(1.2), s.pos.clone().sub(side).setY(1.2), s.pos.clone().setY(2.16)); }
    const z = this.me ? this.rz + 0.02 : this.rz * 0.8; pts.push(V(-CARD_W, TOP, z), V(CARD_W, TOP, z)); for (const k of [-1, 1]) pts.push(V(k * this.rx, TOP, 0)); return pts;
  }
  frame(snap = false) { if (!this.others) return; const dir = this.tall ? V(0, -1.45, -1) : V(0, -0.56, -1); this.home = fit(this.camera, this.points(), this.safe, this.w, this.h, dir, { near: 3, far: 40 }); this.glide.to(this.home, { snap, rate: 3 }); }
  setSafe(safe, unseen = false) { const k = JSON.stringify(safe); if (k === this.safeKey) return; this.safeKey = k; this.safe = safe; this.frame(unseen); } // behind full fog the camera can jump
  resize(w, h) { this.w = w; this.h = h; if (!this.others) return; if (this.tall !== this.wasTall) { this.layout(); for (const [s, c] of this.cards) c.put(this.pose(s, c.up)); for (const [k, c] of this.coins) c.mesh.position.copy(this.coinSpot(k)); for (const a of this.arrows) this.redrawArrow(a); } this.frame(true); }

  // ---------- poses ----------
  pose(slot, up = false) { const s = this.slots.get(slot), q = new THREE.Quaternion().setFromAxisAngle(UP, s.yaw); if (up) q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI)); return { p: s.p.clone(), q, s: 1 }; }
  facing(p, up = true) { // turned toward the camera, showing its face or its back
    const cam = this.home, n = cam.position.clone().sub(p).normalize(), u0 = V(0, 1, 0).applyQuaternion(cam.quaternion), x = new THREE.Vector3().crossVectors(n, u0).normalize(), u = new THREE.Vector3().crossVectors(x, n).normalize();
    const m = new THREE.Matrix4(); if (up) m.makeBasis(x, n.clone().negate(), u.clone().negate()); else m.makeBasis(x.clone().negate(), n, u.clone().negate()); return new THREE.Quaternion().setFromRotationMatrix(m);
  }
  near(slot, { lift = 1.0, pull = 0.22, scale = 1.35, up = true } = {}) { const p = this.slots.get(slot).p.clone(); p.lerp(this.home.position, pull); p.y = Math.max(p.y, TOP + lift); return { p, q: this.facing(p, up), s: scale / (this.cards.get(slot)?.size || 1) }; }
  /** A card held up large in front of you. `share` is how much of the screen's height it takes. */
  held(share = 0.5, dy = 0, dx = 0) { const c = this.home, f = V(0, 0, -1).applyQuaternion(c.quaternion), u = V(0, 1, 0).applyQuaternion(c.quaternion), D = 3.2, full = 2 * D * Math.tan((this.camera.fov * Math.PI) / 360), s = Math.min((full * share) / CARD_H, (full * (this.w / this.h) * 0.62) / CARD_W), p = c.position.clone().addScaledVector(f, D).addScaledVector(u, full * dy).addScaledVector(V(1, 0, 0).applyQuaternion(c.quaternion), full * (this.w / this.h) * dx); return { p, q: this.facing(p, true), s }; }

  // ---------- dealing and looking at your card ----------
  async deal() {
    const deck = V(0, TOP + 0.02, this.tall ? 0 : 0.1), list = [...(this.me ? [pSlot(this.me)] : []), ...this.others.map(pSlot), ...C_SLOTS], my = this.roundId; let i = 0;
    for (const s of [...list].reverse()) { const c = this.cards.get(s); c.up = false; c.put({ p: deck.clone().add(V(0, i * 0.026, 0)), q: new THREE.Quaternion().setFromAxisAngle(UP, Math.sin(i * 5) * 0.05), s: 1 }); i++; }
    this.sound('shuffle'); await Promise.all(list.map((s, k) => { const c = this.cards.get(s), p = c.base.clone(); return c.fly({ p: p.clone().add(V((k % 2 ? 1 : -1) * 0.62, 0.1, 0)), q: new THREE.Quaternion().setFromAxisAngle(UP, (k % 2 ? 1 : -1) * 0.35), s: 1 }, { time: 0.26, arc: 0.1 }).then(() => c.fly({ p, q: new THREE.Quaternion(), s: 1 }, { time: 0.3, arc: 0.06, wait: k * 0.008 })); }));
    if (my !== this.roundId) return; const gap = Math.min(0.15, 1.5 / list.length);
    await Promise.all(list.map((s, k) => { setTimeout(() => this.sound('flick', { at: k }), k * gap * 1000); return this.cards.get(s).fly(this.pose(s), { time: 0.55, arc: 0.55, wait: k * gap }); }));
  }
  async peek(role) { const c = this.cards.get(pSlot(this.me)); c.setRole(role); this.sound('flip'); await c.fly(this.h < 521 && !this.tall ? this.held(0.8, -0.04, -0.25) : this.held(this.tall ? 0.4 : 0.56, this.tall ? 0.17 : 0.11), { time: 0.75, arc: 0.1 }); }
  async tuck() { const s = pSlot(this.me), c = this.cards.get(s); this.sound('slide'); c.up = false; await c.fly(this.pose(s), { time: 0.6, arc: 0.1 }); }

  // ---------- the night ----------
  /** Everyone puts their head down, or wakes up. */
  doze(on, except = []) { for (const s of this.seats.values()) { if (s.dead) continue; const want = !on || except.includes(s.id); if (s.awake === want && !s.fresh) continue; s.awake = want; s.av.idle(want ? 'seat:' + s.sitAs : 'seat:sleep', undefined, 0.7); } }
  setDay(k, snap = false) { this.dayTo = k; if (snap) { this.day = k; this.place?.setDay(k); } }

  /** Follows your own turn: plays what just happened, and keeps the right cards face up. */
  turn(view, fresh = false) {
    const t = view.me.turn, know = view.me.know || [], news = fresh ? [] : know.slice(this.seen); this.seen = know.length;
    const key = t ? t.step + (t.second ? '2' : '') : null;
    if (t && key !== this.turnKey) { this.showMarks(t.marks); this.doze(true, t.step === 'werewolf' || t.step === 'mason' ? Object.keys(t.marks) : []); if (t.step === 'werewolf' || t.step === 'mason') for (const id of Object.keys(t.marks)) setTimeout(() => this.seats.get(id)?.av.once('move:talk', { blend: 0.3 }), 500); }
    this.turnKey = key;
    for (const e of news) this.then(() => this.play(e));
    this.then(() => this.settle(t ? t.reveals : {}));
    if (!t) { this.showMarks({}); this.aimables([]); }
  }
  then(fn) { const id = this.roundId; this.queue = this.queue.then(() => (id === this.roundId ? fn() : null)).catch((e) => { if (e.name !== 'AbortError') console.error(e); }); return this.queue; }
  async play(e) {
    const mine = pSlot(this.me);
    if (e.k === 'looked' || e.k === 'copied') await this.show(e.slot, e.role);
    else if (e.k === 'woke') await this.show(mine, e.role, true);
    else if (e.k === 'robbed') { await this.swap(mine, e.slot); await this.show(mine, e.role, true); }
    else if (e.k === 'swapped') await this.swap(...e.slots);
    else if (e.k === 'drank') await this.swap(mine, e.slot);
  }
  async show(slot, role, big = false) { const c = this.cards.get(slot); c.setRole(role); c.light(false); this.sound('flip'); this.holding = big; await c.fly(big ? this.held(this.tall ? 0.34 : 0.46, 0.02) : this.near(slot, { scale: this.tall ? 1.7 : 1.6 }), { time: 0.6, arc: 0.12 }); await sleep(1250); this.holding = false; c.up = true; this.sound('slide'); await c.fly(this.pose(slot, true), { time: 0.45, arc: 0.1 }); }
  async swap(a, b, time = 0.95) {
    const A = this.cards.get(a), B = this.cards.get(b); this.cards.set(a, B); this.cards.set(b, A); for (const c of [A, B]) { c.light(false); if (c.up) { c.up = false; } } const sa = A.size; A.size = B.size; B.size = sa; A.s *= B.size / A.size; B.s *= A.size / B.size; this.sound('swap');
    const side = (from, to) => { const d = to.clone().sub(from); return V(-d.z, 0, d.x).normalize().multiplyScalar(0.42); };
    const path = (c, slot) => { const to = this.pose(slot, false), mid = c.base.clone().lerp(to.p, 0.5).add(side(c.base, to.p)); mid.y += 0.55; return c.fly({ p: mid, q: to.q, s: 1 }, { time: time * 0.5, soft: false }).then(() => c.fly(to, { time: time * 0.5, soft: true })); };
    await Promise.all([path(A, b), path(B, a)]); this.sound('slide');
  }
  async settle(reveals) { await Promise.all([...this.cards].map(([s, c]) => { const want = s in reveals; if (want) c.setRole(reveals[s]); if (!!c.up === want) return null; c.up = want; return c.fly(this.pose(s, want), { time: 0.45, arc: 0.28 }); })); }

  showMarks(marks = {}) {
    this.marks = new Map(Object.entries(marks)); this.onMarks?.(); // the labels above the players show them
  }
  /** Lights up what can be picked right now. */
  aimables(slots) { this.targets = new Set(slots); for (const [s, c] of this.cards) { const on = this.targets.has(s) || this.picked.has(s); c.light(on, this.picked.has(s) ? '#7ff0c8' : '#ffc14d'); } }
  pick(slots) { this.picked = new Set(slots); this.aimables([...this.targets]); }
  hover(slot) { for (const [s, c] of this.cards) c.hoverTo = s === slot && this.targets.has(s) ? 1 : 0; }
  /** What is under the finger or the mouse: a card or a character. */
  hit(x, y) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.camera); let best = null, near = 1e9; const p = V();
    for (const [s, c] of this.cards) { const r = new THREE.Sphere(c.base, 0.5 * c.size * 1.1); if (ray.ray.intersectSphere(r, p)) { const d = p.distanceTo(ray.ray.origin) - 0.4; if (d < near) { near = d; best = s; } } }
    for (const s of this.seats.values()) { const b = new THREE.Box3(V(s.pos.x - 0.55, 0.5, s.pos.z - 0.5), V(s.pos.x + 0.55, 2.05, s.pos.z + 0.5)); if (ray.ray.intersectBox(b, p)) { const d = p.distanceTo(ray.ray.origin); if (d < near) { near = d; best = pSlot(s.id); } } }
    return best;
  }

  // ---------- claims ----------
  coinSpot(key) { const [to, by] = key.split('|'), s = this.slots.get(pSlot(to)), own = to === by, i = own ? 0 : [...this.coins.keys()].filter((k) => k.startsWith(to + '|') && k !== `${to}|${to}`).indexOf(key), sx = s.p.x > 0.4 ? -1 : 1; return own ? V(s.p.x + sx * (CARD_W * 0.5 + 0.2), TOP + 0.03, s.p.z - 0.2) : V(s.p.x + sx * (CARD_W * 0.5 + 0.13 + (i % 2) * 0.23), TOP + 0.02, s.p.z + 0.14 + Math.floor(i / 2) * 0.23); }
  claims(all, fresh = false) {
    const want = new Map(); for (const [to, by] of Object.entries(all || {})) for (const [who, role] of Object.entries(by)) want.set(`${to}|${who}`, role);
    for (const [k, c] of this.coins) if (want.get(k) !== c.role) { c.mesh.removeFromParent(); this.coins.delete(k); }
    for (const [k, role] of want) { if (this.coins.has(k)) continue; const [to, by] = k.split('|'); if (!this.slots.has(pSlot(to))) continue; const own = to === by, r = own ? 0.23 : 0.12; const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.035, 24), [new THREE.MeshLambertMaterial({ color: this.seatColor.get(by) || '#fff' }), new THREE.MeshStandardMaterial({ map: cardTextures().badge[role], roughness: 0.4 }), new THREE.MeshLambertMaterial({ color: '#11131c' })]); m.geometry.rotateY(Math.PI / 2); m.castShadow = true; const c = { mesh: m, role, t: fresh ? 1 : 0 }; this.coins.set(k, c); this.scene.add(m); if (!fresh) this.sound('coin'); }
    for (const [k, c] of this.coins) c.mesh.position.copy(this.coinSpot(k));
  }

  // ---------- votes and the reveal ----------
  arrow(from, to, color, time = 0.6) { const a = { from, to, color, t: 0, time, group: new THREE.Group() }; this.scene.add(a.group); this.redrawArrow(a); this.arrows.push(a); return a; }
  redrawArrow(a) {
    a.group.clear(); const A = this.slots.get(pSlot(a.from)).p.clone(), B = this.slots.get(pSlot(a.to)).p.clone(), d = B.clone().sub(A), L = d.length(), n = V(-d.z, 0, d.x).normalize(); A.addScaledVector(d, 0.42 / L).addScaledVector(n, 0.1); B.addScaledVector(d, -0.5 / L).addScaledVector(n, 0.1); A.y = B.y = TOP + 0.1; const mid = A.clone().lerp(B, 0.5); mid.y += 0.35 + L * 0.13;
    const curve = new THREE.QuadraticBezierCurve3(A, mid, B), mat = new THREE.MeshBasicMaterial({ color: a.color, toneMapped: false }), tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.035, 7), mat), dark = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.056, 7), new THREE.MeshBasicMaterial({ color: '#11131c', side: THREE.BackSide })), head = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.3, 12), mat); a.curve = curve; a.tube = tube; a.dark = dark; a.head = head; a.group.add(dark, tube, head); this.growArrow(a);
  }
  growArrow(a) { const k = Math.min(1, a.t / a.time), e = 1 - (1 - k) ** 3, n = a.tube.geometry.index.count; for (const m of [a.tube, a.dark]) m.geometry.setDrawRange(0, Math.floor((n * e) / 6) * 6); const p = a.curve.getPoint(e), t = a.curve.getTangent(e); a.head.position.copy(p); a.head.quaternion.setFromUnitVectors(UP, t); }

  /** Plays the end of the round against the server's clock, so it looks the same on every screen. */
  reveal(result, startedAt) {
    const T = revealTimes(result.shots.length > 0), q = [], at = (ms, fn) => q.push({ at: startedAt + ms, fn }); this.result = result; this.stageOf = 'votes'; this.pick([]); this.aimables([]); this.doze(false);
    at(T.votes, (late) => { this.sound('whoosh'); for (const [by, to] of Object.entries(result.votes)) { const a = this.arrow(by, to, this.seatColor.get(by)); if (late) a.t = 9; const s = this.seats.get(by); if (s && this.slots.has(pSlot(to))) s.av.aim(this.seats.get(to) ? this.seats.get(to).pos.clone().setY(1.25) : V(0, 1.2, this.rz + 0.6)); } });
    at(T.votes + 900, () => { this.stageOf = 'counts'; this.sound('drum'); this.onStage?.('counts'); });
    at(T.fall, (late) => { this.stageOf = 'deaths'; for (const id of result.voted) this.die(id, result, late); if (!result.dead.length) this.sound('hush'); this.onStage?.('deaths'); });
    for (const [i, s] of result.shots.entries()) at(T.shot + i * 350, (late) => { this.arrow(s.by, s.at, '#ff5470', 0.28); this.sound('shot'); setTimeout(() => this.die(s.at, result, late), late ? 0 : 330); });
    at(T.flip, (late) => { for (const a of this.arrows) a.fade = late ? 1 : 0.001; for (const s of this.seats.values()) s.av.aim(null); let i = 0; for (const [s, c] of this.cards) this.faceUp(s, result.end[s], late ? 0 : i++ * 0.09, c); this.claims({}); this.stageOf = 'roles'; this.onStage?.('roles'); });
    at(T.win, () => { this.stageOf = 'win'; for (const s of this.seats.values()) if (!s.dead) { if (result.winners.includes(s.id)) s.av.once('move:cheer'); else s.av.idle('seat:lean'); } this.onStage?.('win'); });
    this.seq = q;
  }
  faceUp(slot, role, wait = 0, c = this.cards.get(slot)) { c.setRole(role); if (c.up) return Promise.resolve(); c.up = true; setTimeout(() => this.sound('flick'), wait * 1000); return c.fly(this.pose(slot, true), { time: 0.5, arc: 0.4, wait }); }
  die(id, result, late) {
    const s = this.seats.get(id); this.faceUp(pSlot(id), result.end[pSlot(id)]); this.sound(id === this.me ? 'fallen' : 'thud'); if (!s || s.dead) return; s.dead = true; s.av.aim(null); let n = 0; for (const ch of id) n = n * 31 + ch.charCodeAt(0); const rand = () => ((n = (n * 16807 + 11) % 2147483647) / 2147483647);
    s.av.fall(rand, { x: (rand() - 0.5) * 1.6, y: 3.4, z: -2.9, spin: V(-4.5 - rand() * 2, (rand() - 0.5) * 4, (rand() - 0.5) * 4) }, false); if (late) for (let i = 0; i < 60; i++) s.av.update(0.06); else this.puff(s.pos.clone().setY(0.9), 10);
  }
  puff(at, n = 8, color = '#ffffff') { for (let i = 0; i < n; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffMap, color, transparent: true, depthWrite: false })), a = (i / n) * 6.28; m.position.copy(at).add(V(Math.cos(a) * 0.3, (i % 3) * 0.2, Math.sin(a) * 0.3)); m.userData = { v: V(Math.cos(a) * 1.6, 0.8, Math.sin(a) * 1.2), t: 0 }; this.scene.add(m); this.puffs.push(m); } }
  /** Jumps straight to how the table looks when everything has been shown. */
  finished(result) { this.result = result; this.seq = []; this.stageOf = 'win'; for (const a of this.arrows) a.group.removeFromParent(); this.arrows = []; this.claims({}); this.doze(false); for (const id of result.dead) this.die(id, result, true); for (const [s, c] of this.cards) { c.setRole(result.end[s]); c.up = true; c.put(this.pose(s, true)); } }

  // ---------- replay ----------
  /** Plays the night back step by step, with every card face up. `say(entry)` is told what is happening. */
  async replay(result, { say, speed = () => 1 }) {
    this.stopReplay(); const ctl = new AbortController(), sig = ctl.signal; this.replaying = ctl; this.claims({}); const pause = (ms) => sleep(ms / speed(), sig), my = this.roundId; for (const a of this.arrows) a.group.removeFromParent(); this.arrows = [];
    try {
      this.setDay(0.18); this.glide.to(this.home, { rate: 2 }); say({ k: 'start' });
      // gather the cards and lay them out the way they were dealt
      const spare = [...this.cards.values()]; let i = 0; const next = new Map(); for (const s of this.slots.keys()) { const role = result.start[s]; let c = spare.find((x) => x.role === role); if (!c) c = spare[0]; spare.splice(spare.indexOf(c), 1); next.set(s, c); }
      this.cards = next; await Promise.all([...this.cards].map(([s, c]) => { c.size = s.startsWith('c:') ? 0.8 : 1; c.setRole(result.start[s]); c.up = true; return c.fly(this.pose(s, true), { time: 0.7 / speed(), arc: 0.5, wait: (i++ * 0.03) / speed() }); })); await pause(900);
      for (const e of result.log) {
        if (sig.aborted || my !== this.roundId) return; say(e); const actors = e.pids || [e.by]; for (const id of actors) this.cards.get(pSlot(id))?.light(true, '#ffc14d'); this.sound('tick');
        if (e.k === 'wake') { this.showMarks(Object.fromEntries((e.sees || e.pids).map((id) => [id, e.how === 'mason' ? 'mason' : 'werewolf']))); await pause(2300); }
        else if (e.k === 'look' || e.k === 'copy') { const list = e.slots || [e.slot]; await pause(650); await Promise.all(list.map((s) => this.cards.get(s).fly(this.near(s, { scale: 1.45, lift: 0.8, pull: 0.12 }), { time: 0.45 / speed() }))); this.sound('flip'); await pause(1500); await Promise.all(list.map((s) => this.cards.get(s).fly(this.pose(s, true), { time: 0.4 / speed(), arc: 0.1 }))); }
        else if (e.k === 'swap') { await pause(800); const A = this.cards.get(e.a), B = this.cards.get(e.b), keep = (c, s) => { const to = this.pose(s, true), mid = c.base.clone().lerp(to.p, 0.5), d = to.p.clone().sub(c.base); mid.add(V(-d.z, 0, d.x).normalize().multiplyScalar(0.42)); mid.y += 0.55; return c.fly({ p: mid, q: to.q, s: 1 }, { time: 0.5 / speed() }).then(() => c.fly(to, { time: 0.5 / speed(), soft: true })); }; this.cards.set(e.a, B); this.cards.set(e.b, A); const z = A.size; A.size = B.size; B.size = z; this.sound('swap'); await Promise.all([keep(A, e.b), keep(B, e.a)]); await pause(900); }
        for (const c of this.cards.values()) c.light(false); this.showMarks({}); await pause(350);
      }
      say({ k: 'end' }); await pause(900);
    } catch (e) { if (e.name !== 'AbortError') throw e; } finally { if (this.replaying === ctl) { this.replaying = null; this.showMarks({}); if (my === this.roundId) { for (const c of this.cards.values()) c.light(false); this.setDay(1); } } }
  }
  stopReplay() { this.replaying?.abort(); this.replaying = null; }

  speak(id) { const s = this.seats.get(id); if (s && !s.dead && s.av.mode === 'idle' && s.awake) s.av.once('move:talk', { blend: 0.25 }); }
  away(id, on) { this.seats.get(id)?.av.away(on); }

  update(dt, time) {
    this.place?.tick(dt, time); if (Math.abs(this.dayTo - this.day) > 0.002) { this.day += Math.sign(this.dayTo - this.day) * Math.min(Math.abs(this.dayTo - this.day), dt * 0.55); this.place?.setDay(this.day); }
    const now = this.clock(); while (this.seq.length && this.seq[0].at <= now) { const e = this.seq.shift(); e.fn(now - e.at > 700); }
    for (const s of this.seats.values()) s.av.update(dt); for (const c of this.cards.values()) c.update(dt, time);
    for (const c of this.coins.values()) if (c.t < 1) { c.t = Math.min(1, c.t + dt * 2.4); const k = c.t, b = Math.abs(Math.cos(k * 9)) * (1 - k) ** 2; c.mesh.position.y = TOP + 0.025 + b * 0.9; c.mesh.rotation.x = (1 - k) ** 2 * 9; } else c.mesh.rotation.x = 0;
    this.arrows = this.arrows.filter((a) => { if (a.t < a.time) { a.t += dt; this.growArrow(a); } if (a.fade) { a.fade += dt * 2.2; a.group.traverse((m) => { if (m.material) { m.material.transparent = true; m.material.opacity = Math.max(0, 1 - a.fade); } }); if (a.fade >= 1) { a.group.removeFromParent(); return false; } } return true; });
    this.puffs = this.puffs.filter((m) => { const u = m.userData; u.t += dt * 1.4; m.position.addScaledVector(u.v, dt); u.v.multiplyScalar(1 - dt * 2.2); m.scale.setScalar(0.6 + u.t * 1.3); m.material.opacity = 0.85 * (1 - u.t); if (u.t < 1) return true; m.material.dispose(); m.removeFromParent(); return false; });
    this.glide.update(dt); this.onLabels?.(this);
  }
  /** Where labels go: above a player's head, or on a card. */
  label(slot, out) {
    const id = slot.startsWith('p:') ? slot.slice(2) : null, s = id && this.seats.get(id);
    if (s) { _t.copy(s.pos).setY(s.dead ? 1.0 : s.awake ? 2.16 : 1.72); return toScreen(this.camera, _t, this.w, this.h, out); }
    const c = this.slots.get(slot); if (!c || (this.holding && !id)) return null; _t.copy(c.p); if (!id && this.tall) _t.x -= CARD_W * 0.42; _t.z += CARD_H * (id ? 0.5 : this.tall ? 0.18 : 0.4) + 0.02; return toScreen(this.camera, _t, this.w, this.h, out);
  }
}
const _t = new THREE.Vector3();
