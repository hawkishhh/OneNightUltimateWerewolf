// The cards as objects on the table.

import * as THREE from '../../vendor/three.min.js';
import { cardArt, backArt, emblem, LEAD } from '../art.js';
import { ROLES, ROLE_IDS } from '../../shared/roles.js';

export const CARD_W = 0.8, CARD_H = 1.146;
const TW = 400, TH = 573;
let tex = null, making = null;

const picture = (svg) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('A card picture could not be drawn.')); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
const finish = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const sized = (svg, w, h) => svg.replace('<svg ', `<svg width="${w}" height="${h}" `);

/** Draws every card face once. Names are painted on top, because pictures can't reach the page's fonts. */
export function makeCardTextures() {
  making ||= (async () => {
    await Promise.race([document.fonts.load('600 60px "Grenze Gotisch"'), new Promise((r) => setTimeout(r, 3000))]).catch(() => {});
    const out = { face: {}, badge: {} };
    const draw = async (svg, then) => { const c = document.createElement('canvas'); c.width = TW; c.height = TH; const x = c.getContext('2d'); x.drawImage(await picture(sized(svg, TW, TH)), 0, 0, TW, TH); then?.(x); return finish(c); };
    out.back = await draw(backArt());
    await Promise.all(ROLE_IDS.map(async (r) => {
      out.face[r] = await draw(cardArt(r, { name: false, uid: 't' + r }), (x) => { const n = ROLES[r].name; x.fillStyle = LEAD; x.textAlign = 'center'; x.font = `600 ${n.length > 10 ? 53 : 61}px "Grenze Gotisch", serif`; x.fillText(n, TW / 2, TH * 0.94); });
      const c = document.createElement('canvas'); c.width = c.height = 160; const x = c.getContext('2d'); x.beginPath(); x.arc(80, 80, 76, 0, 7); x.fillStyle = LEAD; x.fill(); x.beginPath(); x.arc(80, 80, 69, 0, 7); x.fillStyle = { village: '#2f6db8', werewolf: '#a41d35', tanner: '#ad7530', copy: '#5a42a3' }[ROLES[r].team]; x.fill();
      x.drawImage(await picture(emblem(r, { size: 108 }).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')), 26, 26, 108, 108); out.badge[r] = finish(c);
    }));
    const g = document.createElement('canvas'); g.width = 128; g.height = 160; const x = g.getContext('2d'); x.filter = 'blur(9px)'; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(22, 22, 84, 116, 12); x.fill(); x.filter = 'none'; out.glow = finish(g);
    return (tex = out);
  })();
  return making;
}
export const cardTextures = () => tex;

const rounded = (w, h, r) => { const s = new THREE.Shape(), a = w / 2, b = h / 2; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); return s; };
let geo = null;
function shapes() {
  if (geo) return geo;
  const flat = new THREE.ShapeGeometry(rounded(CARD_W, CARD_H, 0.055), 4), p = flat.attributes.position, uv = flat.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / CARD_W + 0.5, p.getY(i) / CARD_H + 0.5);
  const edge = new THREE.ExtrudeGeometry(rounded(CARD_W, CARD_H, 0.055), { depth: 0.022, bevelEnabled: false, curveSegments: 4 }); edge.translate(0, 0, -0.011); edge.rotateX(-Math.PI / 2);
  const top = flat.clone().rotateX(-Math.PI / 2).translate(0, 0.0125, 0), under = flat.clone().rotateX(-Math.PI / 2).rotateZ(Math.PI).translate(0, -0.0125, 0);
  const glow = new THREE.PlaneGeometry(CARD_W * 1.55, CARD_H * 1.42).rotateX(-Math.PI / 2);
  return (geo = { edge, top, under, glow });
}
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), out = (t) => 1 - (1 - t) ** 3;
const edgeMat = new THREE.MeshLambertMaterial({ color: LEAD });

/** Lying face down, the back points up. Turned half around its long side, the face does. */
export class Card {
  constructor(scale = 1) {
    const g = shapes(); this.group = new THREE.Group(); this.size = scale; this.group.scale.setScalar(scale);
    const glass = (glowing) => new THREE.MeshStandardMaterial({ map: tex.back, emissiveMap: tex.back, emissive: '#ffffff', emissiveIntensity: glowing, roughness: 0.5 }); this.faceMat = glass(0.42); this.backMat = glass(0.1); // a little light of its own, like glass with a candle behind it
    const body = new THREE.Mesh(g.edge, edgeMat), back = new THREE.Mesh(g.top, this.backMat), face = new THREE.Mesh(g.under, this.faceMat); body.castShadow = true; for (const m of [body, back, face]) { m.receiveShadow = true; this.group.add(m); }
    this.glowMat = new THREE.MeshBasicMaterial({ map: tex.glow, color: '#ffc14d', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); this.glow = new THREE.Mesh(g.glow, this.glowMat); this.glow.renderOrder = 1; this.halo = 0; this.haloTo = 0;
    this.role = null; this.move = null; this.hover = 0; this.hoverTo = 0; this.base = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.s = 1;
  }
  setRole(role) { if (role && role !== this.role) { this.faceMat.map = this.faceMat.emissiveMap = tex.face[role]; this.faceMat.needsUpdate = true; } this.role = role; }
  /** Puts the card somewhere at once. pose = { p, q, s } */
  put(pose) { this.move?.done(); this.move = null; this.base.copy(pose.p); this.q.copy(pose.q); this.s = pose.s ?? 1; this.apply(); }
  /** Flies to a pose along an arc. */
  fly(pose, { time = 0.6, arc = 0, wait = 0, soft = false } = {}) {
    this.move?.done();
    return new Promise((done) => { this.move = { p0: this.base.clone(), q0: this.q.clone(), s0: this.s, p1: pose.p.clone(), q1: pose.q.clone(), s1: pose.s ?? 1, t: -wait, time, arc, soft, done }; });
  }
  light(on, color = '#ffc14d') { this.haloTo = on ? 1 : 0; if (on) this.glowMat.color.set(color); }
  apply(lift = 0) { this.group.position.copy(this.base); this.group.position.y += lift; this.group.quaternion.copy(this.q); this.group.scale.setScalar(this.size * this.s); }
  update(dt, time) {
    let lift = 0; const m = this.move;
    if (m) { m.t += dt; const k = Math.min(1, Math.max(0, m.t / m.time)), e = m.soft ? out(k) : ease(k); this.base.lerpVectors(m.p0, m.p1, e); this.q.slerpQuaternions(m.q0, m.q1, e); this.s = m.s0 + (m.s1 - m.s0) * e; lift = Math.sin(e * Math.PI) * m.arc; if (k >= 1) { this.move = null; m.done(); } }
    this.hover += (this.hoverTo - this.hover) * Math.min(1, dt * 12); this.halo += (this.haloTo - this.halo) * Math.min(1, dt * 8);
    this.apply(lift + this.hover * 0.14); this.glowMat.opacity = this.halo * (0.62 + 0.28 * Math.sin(time * 4.2)); this.glow.visible = this.halo > 0.01; this.glow.position.set(this.base.x, this.ground ?? this.base.y, this.base.z); this.glow.scale.setScalar(this.size * (1 + 0.03 * Math.sin(time * 4.2)));
  }
  dispose() { this.faceMat.dispose(); this.backMat.dispose(); this.glowMat.dispose(); this.group.removeFromParent(); this.glow.removeFromParent(); }
}
