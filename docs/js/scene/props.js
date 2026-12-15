// Scenery made from simple shapes. Everything that stands still is merged into one mesh, so a whole village costs one draw call.

import * as THREE from '../../vendor/three.min.js';

const rnd = (() => { let a = 77; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
const _c = new THREE.Color();

export class Builder {
  constructor() { this.parts = []; this.glow = []; this.stack = [new THREE.Matrix4()]; }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1) { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s)); this.stack.push(this.stack.at(-1).clone().multiply(m)); return this; }
  pop() { this.stack.pop(); return this; }
  /** Adds a shape. `rot` is [x, y, z] in radians. `glow` makes it shine by itself. */
  add(geo, color, x = 0, y = 0, z = 0, rot = null, { glow = false, vary = 0.05 } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); if (geo.index) geo.dispose();
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))).setPosition(x, y, z); g.applyMatrix4(this.stack.at(-1).clone().multiply(m));
    g.computeVertexNormals(); const n = g.attributes.position.count, col = new Float32Array(n * 3); _c.set(color);
    for (let i = 0; i < n; i += 3) { const k = 1 + (rnd() - 0.5) * 2 * vary; for (let j = 0; j < 3; j++) { col[(i + j) * 3] = _c.r * k; col[(i + j) * 3 + 1] = _c.g * k; col[(i + j) * 3 + 2] = _c.b * k; } }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(a)) g.deleteAttribute(a);
    (glow ? this.glow : this.parts).push(g); return this;
  }
  box(w, h, d, c, x, y, z, rot, o) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rot, o); }
  cyl(rt, rb, h, c, x, y, z, rot, o = {}) { return this.add(new THREE.CylinderGeometry(rt, rb, h, o.seg || 8, o.rows || 1, !!o.open), c, x, y, z, rot, o); }
  cone(r, h, c, x, y, z, rot, o = {}) { return this.add(new THREE.ConeGeometry(r, h, o.seg || 7), c, x, y, z, rot, o); }
  ball(r, c, x, y, z, o = {}) { return this.add(new THREE.IcosahedronGeometry(r, o.detail ?? 1), c, x, y, z, o.rot || null, o); }
  ring(R, r, c, x, y, z, rot, o = {}) { return this.add(new THREE.TorusGeometry(R, r, o.tube || 5, o.seg || 14), c, x, y, z, rot, o); }
  roof(w, h, d, c, x, y, z, o) { // a ridge running along x
    const a = w / 2, b = d / 2, v = [[-a, 0, b], [a, 0, b], [a, h, 0], [-a, h, 0], [-a, 0, -b], [a, 0, -b]], f = [[0, 1, 2], [0, 2, 3], [5, 4, 3], [5, 3, 2], [1, 5, 2], [4, 0, 3], [4, 5, 1], [4, 1, 0]];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap((i) => v[i]), 3)); return this.add(g, c, x, y, z, null, o);
  }
  build({ shadow = true } = {}) {
    const g = new THREE.Group();
    if (this.parts.length) { const m = new THREE.Mesh(THREE.mergeGeometries(this.parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })); m.receiveShadow = true; m.castShadow = shadow; g.add(m); }
    if (this.glow.length) g.add(new THREE.Mesh(THREE.mergeGeometries(this.glow), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })));
    for (const p of [...this.parts, ...this.glow]) p.dispose(); this.parts = []; this.glow = [];
    return g;
  }
}

const WOOD = '#6b4630', DARK = '#3f2a20', PLASTER = '#cbb695', STONE = '#7d8290', IRON = '#3b3f4b', WARM = '#ffc56b';

// ---------- reusable things ----------
export const things = {
  barrel(b, x, z, y = 0, s = 1) { b.push(x, y, z, rnd() * 6, s).cyl(0.3, 0.3, 0.3, WOOD, 0, 0.15, 0, null, { seg: 10 }).cyl(0.36, 0.3, 0.2, WOOD, 0, 0.36, 0, null, { seg: 10 }).cyl(0.3, 0.36, 0.24, WOOD, 0, 0.58, 0, null, { seg: 10 }).cyl(0.31, 0.31, 0.05, IRON, 0, 0.2, 0, null, { seg: 10 }).cyl(0.35, 0.36, 0.05, IRON, 0, 0.5, 0, null, { seg: 10 }).cyl(0.26, 0.26, 0.02, DARK, 0, 0.71, 0, null, { seg: 10 }).pop(); },
  crate(b, x, z, y = 0, s = 1, r = rnd()) { b.push(x, y, z, r, s).box(0.6, 0.6, 0.6, '#7c5638', 0, 0.3, 0); for (const k of [-1, 1]) b.box(0.66, 0.08, 0.66, WOOD, 0, 0.3 + k * 0.28, 0); b.pop(); },
  pine(b, x, z, s = 1, y = 0) { const t = ['#2c4a43', '#335549', '#28433f'][Math.floor(rnd() * 3)]; b.push(x, y, z, rnd() * 6, s).cyl(0.14, 0.2, 0.8, DARK, 0, 0.4, 0, null, { seg: 6 }).cone(1.15, 1.7, t, 0, 1.4, 0).cone(0.9, 1.5, t, 0, 2.3, 0).cone(0.6, 1.3, t, 0, 3.15, 0).pop(); },
  lantern(b, x, y, z, s = 1) { b.push(x, y, z, 0, s).cyl(0.1, 0.1, 0.22, WARM, 0, 0, 0, null, { seg: 6, glow: true, vary: 0.02 }).cone(0.16, 0.12, IRON, 0, 0.17, 0, null, { seg: 6 }).cyl(0.13, 0.13, 0.04, IRON, 0, -0.13, 0, null, { seg: 6 }).pop(); },
  post(b, x, z, side = 1) { b.push(x, 0, z).cyl(0.07, 0.1, 3, DARK, 0, 1.5, 0, null, { seg: 6 }).box(0.7, 0.08, 0.08, DARK, side * 0.3, 2.85, 0).pop(); things.lantern(b, x + side * 0.55, 2.55, z, 1.25); },
  candle(b, x, y, z, h = 0.2) { b.cyl(0.035, 0.04, h, '#e9dcc0', x, y + h / 2, z, null, { seg: 7 }).ball(0.035, '#ffd98a', x, y + h + 0.05, z, { detail: 0, glow: true }); },
  torch(b, x, y, z, ry = 0) { b.push(x, y, z, ry).cyl(0.05, 0.03, 0.6, DARK, 0, 0, 0.16, [0.35, 0, 0], { seg: 6 }).cyl(0.09, 0.07, 0.1, IRON, 0, 0.28, 0.27, [0.35, 0, 0], { seg: 6 }).cone(0.11, 0.36, '#ff9b3d', 0, 0.5, 0.3, null, { glow: true, seg: 6 }).cone(0.06, 0.2, '#ffe09a', 0, 0.45, 0.33, null, { glow: true, seg: 5 }).pop(); },
  rock(b, x, z, s = 1, c = STONE) { b.ball(0.35 * s, c, x, 0.12 * s, z, { detail: 0, rot: [rnd() * 3, rnd() * 3, 0], vary: 0.08 }); },
  mushroom(b, x, z, s = 1) { b.push(x, 0, z, 0, s).cyl(0.05, 0.07, 0.2, '#e8dcc4', 0, 0.1, 0, null, { seg: 6 }).cone(0.17, 0.14, '#b8333f', 0, 0.26, 0, null, { seg: 8 }).pop(); },
  banner(b, x, y, z, c, trim, ry = 0, h = 2.2) { b.push(x, y, z, ry).box(1.1, 0.08, 0.08, DARK, 0, 0, 0).box(0.95, h, 0.04, c, 0, -h / 2, 0.02).box(0.5, h * 0.5, 0.05, trim, 0, -h * 0.45, 0.03).cone(0.48, 0.5, c, 0, -h - 0.2, 0.02, [Math.PI, Math.PI / 4, 0], { seg: 4 }).pop(); },
  fire(b, x, z, y = 0) { b.push(x, y, z); for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28; b.ball(0.16, STONE, Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.55, { detail: 0 }); } for (let i = 0; i < 4; i++) b.cyl(0.07, 0.07, 0.9, DARK, 0, 0.16, 0, [1.35, (i / 4) * 3.14, 0], { seg: 5 }); b.cone(0.3, 0.8, '#ff7a2f', 0, 0.5, 0, null, { glow: true, seg: 6 }).cone(0.2, 0.6, '#ffb347', 0.06, 0.46, 0.08, null, { glow: true, seg: 6 }).cone(0.11, 0.4, '#ffe7a8', 0, 0.4, 0.14, null, { glow: true, seg: 5 }).pop(); },
  house(b, x, z, ry, { w = 4, d = 3, h = 2.6, roof = '#7a3b34', wall = PLASTER, lit = [1, 1, 0], upper = true } = {}) {
    b.push(x, 0, z, ry).box(w + 0.1, 0.5, d + 0.1, STONE, 0, 0.25, 0).box(w, h, d, wall, 0, h / 2, 0, null, { vary: 0.02 });
    const beam = (bw, bh, bx, by, r = 0) => b.box(bw, bh, 0.1, DARK, bx, by, d / 2 + 0.03, [0, 0, r]);
    for (const k of [-0.5, -0.17, 0.17, 0.5]) beam(0.14, h, k * (w - 0.14), h / 2); beam(w, 0.14, 0, h - 0.07); beam(w, 0.14, 0, h * 0.52); beam(0.12, h * 0.62, -w * 0.33, h * 0.74, 0.75);
    b.box(0.7, 1.35, 0.12, '#59371f', 0, 0.72, d / 2 + 0.04); lit.forEach((on, i) => { const wx = [-0.33, 0.33, 0][i] * w, wy = i < 2 ? h * 0.36 : h + 0.55; b.box(0.62, 0.62, 0.1, DARK, wx, wy, d / 2 + 0.05); b.box(0.48, 0.48, 0.1, on ? WARM : '#2c3557', wx, wy, d / 2 + 0.07, null, { glow: !!on, vary: 0.02 }); b.box(0.05, 0.5, 0.1, DARK, wx, wy, d / 2 + 0.09); b.box(0.5, 0.05, 0.1, DARK, wx, wy, d / 2 + 0.09); });
    const rh = h * 0.95; b.roof(w + 0.3, rh, d + 0.1, wall, 0, h, 0, { vary: 0.02 }); for (const s of [1, -1]) { const L = Math.hypot(d / 2 + 0.45, rh + 0.12); for (let i = 0; i < 5; i++) b.box(w + 0.7, 0.12, L / 5 + 0.1, roof, 0, h + rh * (1 - (i + 0.5) / 5) + 0.1, s * (d / 2 + 0.35) * ((i + 0.5) / 5), [s * Math.atan2(rh + 0.12, d / 2 + 0.45), 0, 0], { vary: 0.1 }); }
    if (upper) b.box(0.5, 1.5, 0.5, STONE, w * 0.3, h + rh * 0.85, -d * 0.15); b.pop();
  },
};

// ---------- textures drawn in code ----------
export function paintTexture(size, draw, { repeat = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat !== 1) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); } return t;
}
const shade = (hex, k) => { _c.set(hex); return `rgb(${Math.round(_c.clone().convertLinearToSRGB().r * 255 * k)},${Math.round(_c.clone().convertLinearToSRGB().g * 255 * k)},${Math.round(_c.clone().convertLinearToSRGB().b * 255 * k)})`; };
export const textures = {
  cobbles: () => paintTexture(512, (x, S) => { x.fillStyle = '#34343f'; x.fillRect(0, 0, S, S); const n = 9, w = S / n; for (let r = -1; r <= n; r++) for (let q = -1; q <= n; q++) { const ox = (r & 1 ? w / 2 : 0), jx = Math.sin(r * 7.1 + ((q + n) % n) * 3.3) * 4, jy = Math.cos(((r + n) % n) * 5.3 + ((q + n) % n) * 2.1) * 4; x.fillStyle = shade('#6f7180', 0.78 + 0.4 * Math.abs(Math.sin(((r + n) % n) * 12.9 + ((q + n) % n) * 4.7))); x.beginPath(); x.roundRect(q * w + ox + 4 + jx / 2, r * w + 4 + jy / 2, w - 8, w - 8, w * 0.32); x.fill(); } }, { repeat: 12 }),
  planks: (a = '#6a4a35', rep = 4) => paintTexture(512, (x, S) => { const n = 6; for (let i = 0; i < n; i++) { const k = 0.82 + 0.3 * Math.abs(Math.sin(i * 3.7)); x.fillStyle = shade(a, k); x.fillRect(0, (i * S) / n, S, S / n); x.strokeStyle = 'rgba(0,0,0,.14)'; x.lineWidth = 1.5; for (let j = 0; j < 7; j++) { const y = ((i + (j + 0.5) / 7) * S) / n; x.beginPath(); x.moveTo(0, y); for (let q = 0; q <= 8; q++) x.lineTo((q * S) / 8, y + Math.sin(q * 0.785 * (1 + (j % 3)) + i) * 2.5); x.stroke(); } x.fillStyle = 'rgba(10,6,4,.65)'; x.fillRect(0, (i * S) / n, S, 4); x.fillRect(((i * 197) % S), (i * S) / n, 4, S / n); } }, { repeat: rep }),
  flags: (a = '#6d7182', rep = 4) => paintTexture(512, (x, S) => { x.fillStyle = '#2b2d38'; x.fillRect(0, 0, S, S); const n = 4, w = S / n; for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) { x.fillStyle = shade(a, 0.8 + 0.32 * Math.abs(Math.sin(r * 5.1 + q * 8.3))); x.beginPath(); x.roundRect(q * w + 3, r * w + 3, w - 6, w - 6, 8); x.fill(); } }, { repeat: rep }),
  grass: () => paintTexture(512, (x, S) => { x.fillStyle = '#3b5544'; x.fillRect(0, 0, S, S); for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${50 + rnd() * 50},${80 + rnd() * 60},${60 + rnd() * 30},.35)`; x.beginPath(); x.ellipse(rnd() * S, rnd() * S, 3 + rnd() * 10, 2 + rnd() * 5, rnd() * 3, 0, 7); x.fill(); } }, { repeat: 8 }),
};

// ---------- sky ----------
export function makeSky({ top = '#141c3e', mid = '#34437c', low = '#c9756a', moon = [0.42, 0.34, -1], stars = 260, moonSize = 3.4 } = {}) {
  const g = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(70, 24, 14), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(mid) }, c: { value: new THREE.Color(low) } }, vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying float h; uniform vec3 a, b, c; void main(){ vec3 k = mix(c, b, smoothstep(-0.02, 0.2, h)); k = mix(k, a, smoothstep(0.16, 0.62, h)); gl_FragColor = vec4(k, 1.0); \n#include <colorspace_fragment>\n }' }));
  dome.renderOrder = -10; g.add(dome);
  if (stars) { const p = new Float32Array(stars * 3); for (let i = 0; i < stars; i++) { const a = rnd() * 6.28, y = 0.22 + rnd() * 0.75, r = Math.sqrt(1 - y * y); p.set([Math.cos(a) * r * 66, y * 66, Math.sin(a) * r * 66], i * 3); } const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.add(new THREE.Points(s, new THREE.PointsMaterial({ color: '#dfe7ff', size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }))); }
  if (moon) {
    const t = paintTexture(256, (x, S) => { const h = S / 2, q = x.createRadialGradient(h, h, S * 0.16, h, h, h); q.addColorStop(0, 'rgba(225,232,255,.5)'); q.addColorStop(0.25, 'rgba(170,190,255,.18)'); q.addColorStop(1, 'rgba(120,150,255,0)'); x.fillStyle = q; x.fillRect(0, 0, S, S); x.fillStyle = '#f4f1e2'; x.beginPath(); x.arc(h, h, S * 0.18, 0, 7); x.fill(); x.fillStyle = 'rgba(190,186,178,.55)'; for (const [a, b, r] of [[-14, -10, 9], [12, 6, 12], [-6, 18, 7], [18, -18, 6]]) { x.beginPath(); x.arc(h + a, h + b, r, 0, 7); x.fill(); } });
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false })); m.position.set(...moon).normalize().multiplyScalar(60); m.scale.setScalar(moonSize * 7); g.add(m);
  }
  return g;
}

/** Drifting specks: fireflies, embers or dust. */
export function makeSpecks({ n = 40, box = [12, 3, 8], at = [0, 1.6, 0], color = '#ffd27a', size = 0.07, rise = 0.12 }) {
  const p = new Float32Array(n * 3), s = []; for (let i = 0; i < n; i++) { p.set([(rnd() - 0.5) * box[0], (rnd() - 0.5) * box[1], (rnd() - 0.5) * box[2]], i * 3); s.push([rnd() * 6, rnd() * 6, 0.5 + rnd()]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const t = paintTexture(32, (x, S) => { const q = x.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, '#fff'); q.addColorStop(0.3, 'rgba(255,255,255,.7)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(0, 0, S, S); });
  const m = new THREE.Points(g, new THREE.PointsMaterial({ map: t, color, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); m.position.set(...at); m.frustumCulled = false;
  m.userData.tick = (dt, time) => { for (let i = 0; i < n; i++) { p[i * 3] += Math.sin(time * 0.6 + s[i][0]) * dt * 0.18; p[i * 3 + 2] += Math.cos(time * 0.5 + s[i][1]) * dt * 0.18; p[i * 3 + 1] += rise * s[i][2] * dt; if (p[i * 3 + 1] > box[1] / 2) p[i * 3 + 1] = -box[1] / 2; } g.attributes.position.needsUpdate = true; m.material.opacity = 0.65 + 0.3 * Math.sin(time * 2.1); };
  return m;
}
/** A lamp that flickers like a flame. */
export function makeFlame(color, power, distance, x, y, z) { const l = new THREE.PointLight(color, power, distance, 1.7); l.position.set(x, y, z); const o = rnd() * 9; l.userData.tick = (dt, t) => { l.intensity = power * (0.88 + 0.08 * Math.sin(t * 9 + o) + 0.06 * Math.sin(t * 17.3 + o * 2)); }; return l; }
