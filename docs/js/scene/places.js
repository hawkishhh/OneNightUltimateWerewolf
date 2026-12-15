// The four places to play: tavern, great hall, forest clearing and crypt.
// Each one builds its own table and surroundings, and can slide between night and day.

import * as THREE from '../../vendor/three.min.js';
import { Builder, things, textures, makeSky, makeSpecks, makeFlame, paintTexture } from './props.js';

const C = (c) => new THREE.Color(c);
/** A window or gap whose color changes when the sun comes up. */
function pane(w, h, x, y, z, ry, night, day, arch = false) {
  const s = new THREE.Shape(); if (arch) { s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h * 0.15); s.quadraticCurveTo(w / 2, h * 0.4, 0, h / 2); s.quadraticCurveTo(-w / 2, h * 0.4, -w / 2, h * 0.15); } else { s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); }
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 8), new THREE.MeshBasicMaterial({ color: night, toneMapped: false })); m.position.set(x, y, z); m.rotation.y = ry; m.userData = { night: C(night), day: C(day) }; return m;
}
function stainedPane(w, h, x, y, z, ry) { // a tall lancet with colored glass
  const cols = ['#b5263f', '#f2a93b', '#2f6db8', '#1f8f6a', '#6a50b8', '#8db9e8'];
  const t = paintTexture(256, (g, S) => { g.fillStyle = '#11131c'; g.fillRect(0, 0, S, S); const nx = 4, ny = 9; for (let r = 0; r < ny; r++) for (let q = 0; q < nx; q++) { g.fillStyle = cols[(r * 7 + q * 3 + ((r * q) % 5)) % 6]; g.beginPath(); const a = (q * S) / nx + 4, b = (r * S) / ny + 4, ww = S / nx - 8, hh = S / ny - 8; if ((r + q) % 3) g.rect(a, b, ww, hh); else g.ellipse(a + ww / 2, b + hh / 2, ww / 2, hh / 2, 0, 0, 7); g.fill(); } });
  const m = pane(w, h, x, y, z, ry, '#4a5a9a', '#ffffff', true), uv = m.geometry.attributes.uv, p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5); m.material.map = t; return m;
}
const oval = (rx, rz, h, y, mat, seg = 56) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, h, seg), mat); m.scale.set(rx, 1, rz); m.position.y = y - h / 2; m.receiveShadow = true; m.castShadow = true; return m; };
const topTex = (draw) => paintTexture(1024, draw);
const floorDisc = (map, r = 26) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshLambertMaterial({ map })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m; };
const wall = (b, c, w, h, x, z, ry, beam) => { b.push(x, 0, z, ry).box(w, h, 0.4, c, 0, h / 2, 0, null, { vary: 0.02 }); if (beam) { for (let i = 0; i <= 6; i++) b.box(0.22, h, 0.14, beam, -w / 2 + (i * w) / 6, h / 2, 0.25); b.box(w, 0.24, 0.16, beam, 0, h * 0.42, 0.26); b.box(w, 0.24, 0.16, beam, 0, 0.12, 0.26); } b.pop(); };

const PLACES = {
  tavern(g, { rx, rz, top }) {
    g.floor = floorDisc(textures.planks('#5b4032', 7)); const b = new Builder();
    wall(b, '#a88e70', 26, 8, 0, -9.5, 0, '#3a261c'); wall(b, '#a88e70', 26, 8, -11.5, 0, Math.PI / 2, '#3a261c'); wall(b, '#a88e70', 26, 8, 11.5, 0, -Math.PI / 2, '#3a261c');
    b.push(0, 0, -8.9).box(4.6, 4.4, 1, '#6c6f7d', 0, 2.2, 0).box(5.1, 0.35, 1.3, '#3a261c', 0, 3.1, 0.1).box(2.9, 2.2, 0.7, '#14100f', 0, 1.15, 0.35).pop(); things.fire(b, 0, -8.2, 0.05);
    for (const [x, c] of [[-1.5, '#c9a24a'], [-0.7, '#8d95a8'], [0.1, '#a3653a'], [0.9, '#c9a24a'], [1.6, '#8d95a8']]) b.cyl(0.14, 0.12, 0.32, c, x, 3.44, -8.6, null, { seg: 8 });
    for (const s of [-1, 1]) { b.box(3, 0.12, 0.6, '#4a3226', s * 5.6, 2.5, -9).box(3, 0.12, 0.6, '#4a3226', s * 5.6, 3.5, -9); for (let i = 0; i < 5; i++) { b.cyl(0.13, 0.13, 0.34, ['#7a3b34', '#3f5472', '#4d6b52'][i % 3], s * 5.6 - 1.1 + i * 0.55, 2.73, -9, null, { seg: 8 }); b.cyl(0.07, 0.11, 0.42, ['#4d6b52', '#7a3b34', '#b98a3e'][(i + 1) % 3], s * 5.6 - 1.1 + i * 0.55, 3.76, -9, null, { seg: 7 }); } things.barrel(b, s * 7.6, -8, 0, 1.5); things.barrel(b, s * 8.9, -7.4, 0, 1.4); things.barrel(b, s * 8.2, -8, 1.06, 1.2); things.crate(b, s * 9.6, -5.4, 0, 1.4); things.torch(b, s * 3.3, 3, -9.2); }
    things.banner(b, -8.6, 6, -9.15, '#861730', '#f2a93b'); things.banner(b, 8.6, 6, -9.15, '#1f4f93', '#f2a93b'); g.add(b.build({ shadow: false }));
    for (const s of [-1, 1]) g.panes.push(pane(2, 2.2, s * 5.6, 5.4, -9.25, 0, '#2b3a6e', '#fff0c4'), pane(2.2, 2.4, s * 11.2, 4.2, -3, -s * Math.PI / 2, '#2b3a6e', '#fff0c4'));
    g.flames.push(makeFlame('#ff8a3c', 60, 17, 0, 1.6, -7.4), makeFlame('#ffb868', 30, 12, 0, 4.6, 0.6)); g.specks = makeSpecks({ n: 30, box: [9, 3, 6], at: [0, 2.6, -1], color: '#ffcf8a', size: 0.05, rise: 0.05 });
    const t = topTex((x, S) => { const n = 9; for (let i = 0; i < n; i++) { const k = 0.86 + 0.22 * Math.abs(Math.sin(i * 2.9 + 1)); x.fillStyle = `rgb(${138 * k},${88 * k},${54 * k})`; x.fillRect((i * S) / n, 0, S / n, S); x.strokeStyle = 'rgba(60,30,14,.2)'; x.lineWidth = 2; for (let j = 0; j < 8; j++) { const X = ((i + (j + 0.5) / 8) * S) / n; x.beginPath(); x.moveTo(X, 0); for (let q = 0; q <= 12; q++) x.lineTo(X + Math.sin(q * 0.9 + i * 2 + j) * 4, (q * S) / 12); x.stroke(); } x.fillStyle = 'rgba(30,14,8,.6)'; x.fillRect((i * S) / n - 2, 0, 4, S); } x.strokeStyle = 'rgba(48,26,16,.9)'; x.lineWidth = 58; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 22, 0, 7); x.stroke(); x.strokeStyle = 'rgba(206,156,96,.55)'; x.lineWidth = 5; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 54, 0, 7); x.stroke(); for (const [a, c, r] of [[300, 360, 46], [720, 640, 40], [640, 250, 34]]) { x.strokeStyle = 'rgba(40,20,10,.22)'; x.lineWidth = 7; x.beginPath(); x.arc(a, c, r, 0, 7); x.stroke(); } });
    g.add(oval(rx, rz, 0.16, top, [new THREE.MeshLambertMaterial({ color: '#4a2e1e' }), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 }), new THREE.MeshLambertMaterial({ color: '#3a2418' })]));
    const f = new Builder(); f.cyl(0.35, 0.55, top - 0.16, '#4a2e1e', 0, (top - 0.16) / 2, 0, null, { seg: 10 }).cyl(0.95, 1.1, 0.14, '#3a2418', 0, 0.07, 0, null, { seg: 10 }); g.add(f.build());
    return { hemi: ['#7f8fd0', '#4a3022', 0.8], sun: ['#ffe3b4', [-6, 10, 3]], stool: '#5d3f2c', bg: '#15131c' };
  },
  hall(g, { rx, rz, top }) {
    g.floor = floorDisc(textures.flags('#7a7f95', 6)); const b = new Builder();
    wall(b, '#6b7086', 30, 12, 0, -11.5, 0); wall(b, '#666b81', 30, 12, -13, 0, Math.PI / 2); wall(b, '#666b81', 30, 12, 13, 0, -Math.PI / 2);
    b.box(4.2, 0.03, 22, '#861730', 0, 0.02, 0, null, { vary: 0.01 }).box(0.16, 0.035, 22, '#f2a93b', -1.95, 0.022, 0).box(0.16, 0.035, 22, '#f2a93b', 1.95, 0.022, 0);
    for (const x of [-9.4, 9.4]) for (const z of [-8.6, -3.4, 2]) b.cyl(0.62, 0.7, 10, '#868ca3', x, 5, z, null, { seg: 10 }).box(1.9, 0.5, 1.9, '#757b92', x, 0.25, z).box(1.8, 0.4, 1.8, '#757b92', x, 6.4, z);
    for (const [x, c] of [[-6.8, '#1f4f93'], [6.8, '#1f4f93'], [-2.5, '#861730'], [2.5, '#861730']]) things.banner(b, x, 7.4, -11.2, c, '#f2a93b', 0, 3.2);
    b.push(0, 0, -9.8).box(5.4, 0.4, 2.2, '#757b92', 0, 0.2, 0).box(1.5, 2.6, 0.3, '#5a3a26', 0, 1.7, -0.4).box(1.5, 0.3, 1.1, '#5a3a26', 0, 0.95, 0).box(1.2, 1.5, 0.1, '#b5263f', 0, 1.9, -0.22).cone(0.22, 0.6, '#f2a93b', -0.7, 3.2, -0.4, null, { seg: 5 }).cone(0.22, 0.6, '#f2a93b', 0.7, 3.2, -0.4, null, { seg: 5 }).pop();
    for (const x of [-9.4, 9.4]) for (const z of [-8.6, -3.4]) things.torch(b, x - Math.sign(x) * 0.6, 3, z, -Math.sign(x) * Math.PI / 2); g.add(b.build({ shadow: false }));
    g.panes.push(stainedPane(2, 5, -4.65, 6.4, -11.25, 0), stainedPane(2, 5, 4.65, 6.4, -11.25, 0), stainedPane(2.2, 5, -12.7, 5.8, -6, Math.PI / 2), stainedPane(2.2, 5, 12.7, 5.8, -6, -Math.PI / 2), stainedPane(2.2, 5, -12.7, 5.8, -0.7, Math.PI / 2), stainedPane(2.2, 5, 12.7, 5.8, -0.7, -Math.PI / 2));
    g.flames.push(makeFlame('#ffa14d', 46, 15, -7.6, 3.6, -5.6), makeFlame('#ffa14d', 46, 15, 7.6, 3.6, -5.6), makeFlame('#ffd1a0', 24, 12, 0, 5, 0.6)); g.specks = makeSpecks({ n: 24, box: [12, 5, 7], at: [0, 3.6, -2], color: '#cfd9ff', size: 0.05, rise: -0.04 });
    const t = topTex((x, S) => { const h = S / 2, q = x.createRadialGradient(h, h, 60, h, h, h); q.addColorStop(0, '#dfe2ea'); q.addColorStop(1, '#aeb4c6'); x.fillStyle = q; x.fillRect(0, 0, S, S); x.strokeStyle = 'rgba(110,118,146,.35)'; for (let i = 0; i < 16; i++) { x.lineWidth = 1 + (i % 4); x.beginPath(); let a = (i * 197) % S, c = 0; x.moveTo(a, c); while (c < S) { a += Math.sin(i + c * 0.01) * 26; c += 46; x.lineTo(a, c); } x.stroke(); } for (const [r, w, c] of [[h - 18, 36, '#4f5675'], [h - 46, 8, '#e0a13a'], [h - 92, 4, '#4f5675'], [210, 5, '#4f5675'], [196, 3, '#e0a13a']]) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.arc(h, h, r, 0, 7); x.stroke(); } x.strokeStyle = 'rgba(79,86,117,.75)'; x.lineWidth = 4; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; x.beginPath(); x.moveTo(h + Math.cos(a) * 210, h + Math.sin(a) * 210); x.lineTo(h + Math.cos(a) * (h - 92), h + Math.sin(a) * (h - 92)); x.stroke(); } });
    g.add(oval(rx, rz, 0.2, top, [new THREE.MeshLambertMaterial({ color: '#8b91a8' }), new THREE.MeshStandardMaterial({ map: t, roughness: 0.3 }), new THREE.MeshLambertMaterial({ color: '#5a607a' })]));
    const f = new Builder(); f.cyl(0.6, 0.5, top - 0.2, '#868ca3', 0, (top - 0.2) / 2, 0, null, { seg: 12 }).cyl(0.95, 1.15, 0.18, '#757b92', 0, 0.09, 0, null, { seg: 12 }); g.add(f.build());
    return { hemi: ['#93a2e6', '#463c48', 0.95], sun: ['#fff0d2', [6, 11, 4]], stool: '#6b3040', bg: '#171826' };
  },
  forest(g, { rx, rz, top }) {
    g.floor = floorDisc(textures.grass(), 40); g.sky = makeSky({ top: '#0f1a3a', mid: '#2a3f78', low: '#566aa0', moon: [0.28, 0.42, -1], moonSize: 3 }); g.add(g.sky); g.skyDay = makeSky({ top: '#5d9bd8', mid: '#a9cfea', low: '#fbe3b8', moon: null, stars: 0 }); g.skyDay.visible = false; g.add(g.skyDay);
    const b = new Builder(); let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) { const a = -Math.PI * 0.5 + (i / 46 - 0.5) * Math.PI * 1.72, d = 9.5 + (i % 3) * 3.6 + r() * 2; things.pine(b, Math.cos(a) * d, Math.sin(a) * d, 1.3 + r() * 1); }
    for (let i = 0; i < 16; i++) { const a = -Math.PI / 2 + (r() - 0.5) * 5, d = 6.4 + r() * 3; (i % 2 ? things.rock : things.mushroom)(b, Math.cos(a) * d, Math.sin(a) * d, 0.8 + r()); }
    things.fire(b, -5.9, -5); things.fire(b, 6.1, -4.6); b.cyl(0.35, 0.4, 2.6, '#4a3226', 4.4, 0.35, -6.8, [0, 0.5, Math.PI / 2], { seg: 8 }).cyl(0.35, 0.4, 2.4, '#4a3226', -4, 0.35, -7.2, [0, -0.4, Math.PI / 2], { seg: 8 }); g.add(b.build());
    g.flames.push(makeFlame('#ff9447', 46, 13, -5.6, 1.3, -4.6), makeFlame('#ff9447', 46, 13, 5.8, 1.3, -4.2), makeFlame('#ffc98a', 16, 10, 0, 4.4, 0.8)); g.specks = makeSpecks({ n: 60, box: [15, 3.6, 10], at: [0, 1.9, -2], color: '#d8ff8a', size: 0.09, rise: 0.04 });
    const t = topTex((x, S) => { const h = S / 2; x.fillStyle = '#b98a58'; x.fillRect(0, 0, S, S); for (let i = 0; i < 30; i++) { const R = (i / 30) * (h - 26) + 8; x.strokeStyle = i % 3 ? 'rgba(110,70,38,.5)' : 'rgba(84,50,26,.75)'; x.lineWidth = i % 3 ? 4 : 7; x.beginPath(); for (let q = 0; q <= 60; q++) { const a = (q / 60) * 6.2832, w = R + Math.sin(a * 5 + i * 0.4) * 4 + Math.sin(a * 2 + 1) * 6; x[q ? 'lineTo' : 'moveTo'](h + Math.cos(a) * w, h + Math.sin(a) * w); } x.stroke(); } x.strokeStyle = '#4b3020'; x.lineWidth = 46; x.beginPath(); x.arc(h, h, h - 18, 0, 7); x.stroke(); x.strokeStyle = 'rgba(60,34,18,.7)'; x.lineWidth = 6; for (const a of [0.4, 2.2, 4.5]) { x.beginPath(); x.moveTo(h + Math.cos(a) * 60, h + Math.sin(a) * 60); x.lineTo(h + Math.cos(a + 0.05) * (h - 40), h + Math.sin(a + 0.05) * (h - 40)); x.stroke(); } });
    const bark = new THREE.MeshLambertMaterial({ color: '#4e3526', flatShading: true }); const body = oval(rx * 0.98, rz * 0.98, top, top, [bark, new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), bark], 26); g.add(body);
    const f = new Builder(); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + 0.3; f.cone(0.45, 1.7, '#4e3526', Math.cos(a) * (rx + 0.1), 0.16, Math.sin(a) * (rz + 0.1), [Math.PI / 2 - 0.2, Math.PI / 2 - a, 0], { seg: 5 }); } g.add(f.build());
    return { hemi: ['#7f9be0', '#2f4236', 1.15], sun: ['#fff0c0', [5, 11, 3]], stool: '#6b4a34', bg: '#16213f', fog: ['#2c3d6c', '#cfe0e6'] };
  },
  crypt(g, { rx, rz, top }) {
    g.floor = floorDisc(textures.flags('#565d70', 6)); const b = new Builder(); wall(b, '#4c5265', 28, 8, 0, -10.5, 0); wall(b, '#474d60', 28, 8, -11.5, 0, Math.PI / 2); wall(b, '#474d60', 28, 8, 11.5, 0, -Math.PI / 2);
    for (const x of [-7.4, -2.5, 2.5, 7.4]) b.box(0.9, 8, 0.9, '#5d6479', x, 4, -10.1).box(1.3, 0.5, 1.3, '#6a7188', x, 0.25, -10.1); for (const x of [-4.95, 0, 4.95]) { b.ring(1.95, 0.22, '#6a7188', x, 4.3, -10.1, null, { seg: 18 }); b.box(3.4, 4.2, 0.2, '#23283a', x, 2.1, -10.25); }
    for (const [x, z, r] of [[-7.6, -6.4, 0.2], [7.6, -6.6, -0.2], [-8.8, -1.6, 0.05]]) b.push(x, 0, z, r).box(1.8, 0.9, 3.6, '#6a7188', 0, 0.45, 0).box(2.05, 0.25, 3.9, '#7d859c', 0, 1, 0).box(0.35, 0.1, 2, '#565d70', 0, 1.15, 0.2).box(1.1, 0.1, 0.35, '#565d70', 0, 1.15, -0.4).pop();
    for (const [x, z] of [[-5.4, -7.6], [5.4, -7.8], [0, -8.9], [8.6, -2.6], [-6, -3.4], [6.3, -3.7]]) for (let i = 0; i < 4; i++) things.candle(b, x + Math.cos(i * 2.1) * 0.28, 0, z + Math.sin(i * 2.1) * 0.28, 0.22 + ((i * 37) % 10) * 0.045);
    for (const [x, z] of [[-4.1, -8.4], [4.3, -8.6], [9.4, -4.6]]) for (let i = 0; i < 5; i++) b.ball(0.2, '#c9c4b2', x + ((i % 3) - 1) * 0.36, i < 3 ? 0.17 : 0.46, z + (i % 2) * 0.22, { detail: 1 }); for (const s of [-1, 1]) b.cyl(0.5, 0.32, 0.4, '#3b3f4b', s * 5, 1.3, -9, null, { seg: 8 }).cyl(0.09, 0.2, 1.2, '#3b3f4b', s * 5, 0.6, -9, null, { seg: 6 }).cone(0.36, 0.95, '#39d6a8', s * 5, 1.85, -9, null, { glow: true, seg: 6 }).cone(0.2, 0.6, '#b8ffe6', s * 5, 1.72, -8.9, null, { glow: true, seg: 5 }); g.add(b.build({ shadow: false }));
    for (const x of [-4.95, 4.95]) g.panes.push(pane(0.9, 1.5, x, 6.6, -10.2, 0, '#2c3c70', '#e6f2ff', true)); g.panes.push(pane(1, 1.7, 0, 6.7, -10.2, 0, '#2c3c70', '#e6f2ff', true));
    g.flames.push(makeFlame('#3be0ae', 52, 14, -5, 2.4, -8.2), makeFlame('#3be0ae', 52, 14, 5, 2.4, -8.2), makeFlame('#ffc07a', 30, 12, 0, 4.2, 0.8)); g.specks = makeSpecks({ n: 34, box: [12, 4, 8], at: [0, 2, -2], color: '#8affd8', size: 0.06, rise: 0.08 });
    const t = topTex((x, S) => { const h = S / 2; x.fillStyle = '#7b8299'; x.fillRect(0, 0, S, S); let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 1500; i++) { x.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(20,24,40,.08)'; x.beginPath(); x.arc(r() * S, r() * S, 2 + r() * 9, 0, 7); x.fill(); } x.strokeStyle = '#454b60'; for (const [R, w] of [[h - 24, 40], [h - 74, 6], [h - 128, 6], [190, 6]]) { x.lineWidth = w; x.beginPath(); x.arc(h, h, R, 0, 7); x.stroke(); } x.lineWidth = 6; for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832, q = h - 101; x.save(); x.translate(h + Math.cos(a) * q, h + Math.sin(a) * q); x.rotate(a + 1.57); x.beginPath(); const k = i % 4; x.moveTo(0, -16); x.lineTo(0, 16); if (k === 0) { x.moveTo(0, -16); x.lineTo(11, -4); } else if (k === 1) { x.moveTo(-9, 0); x.lineTo(9, 0); } else if (k === 2) { x.moveTo(0, 16); x.lineTo(-11, 4); } else { x.moveTo(0, -4); x.lineTo(10, 10); } x.stroke(); x.restore(); } x.beginPath(); for (let i = 0; i <= 6; i++) { const a = ((i * 2) / 6) * 6.2832 - 1.57; x[i % 3 ? 'lineTo' : 'moveTo'](h + Math.cos(a) * 190, h + Math.sin(a) * 190); } x.stroke(); });
    g.add(oval(rx, rz, 0.26, top, [new THREE.MeshLambertMaterial({ color: '#5d6479' }), new THREE.MeshStandardMaterial({ map: t, roughness: 0.75 }), new THREE.MeshLambertMaterial({ color: '#3e4457' })], 10 * 4));
    const f = new Builder(); f.cyl(0.8, 1, top - 0.26, '#4c5265', 0, (top - 0.26) / 2, 0, null, { seg: 8 }); g.add(f.build());
    return { hemi: ['#7d98d8', '#2c3444', 1.0], sun: ['#dcebff', [-4, 11, 4]], stool: '#5a5f72', bg: '#10141f' };
  },
};

/** Builds a place around a table of the given size. `setDay(k)` slides from night (0) to day (1). */
export function buildPlace(id, table) {
  const g = new THREE.Group(); g.panes = []; g.flames = []; const look = PLACES[id in PLACES ? id : 'tavern'](g, table);
  g.add(g.floor, ...g.panes, ...g.flames); if (g.specks) g.add(g.specks);
  const hemi = new THREE.HemisphereLight(look.hemi[0], look.hemi[1], look.hemi[2]), sun = new THREE.DirectionalLight('#aebcf5', 1); sun.position.set(...look.sun[1]); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 28 }); g.add(hemi, sun);
  const nightSun = C('#a9b8f2'), daySun = C(look.sun[0]), nightHemi = C(look.hemi[0]), dayHemi = C('#fff4e0'); g.look = look; g.bg = C(look.bg); g.day = 0;
  g.setDay = (k) => {
    g.day = k; sun.color.lerpColors(nightSun, daySun, k); sun.intensity = 1.05 + 2.35 * k; hemi.color.lerpColors(nightHemi, dayHemi, k); hemi.intensity = look.hemi[2] + 0.95 * k;
    for (const p of g.panes) p.material.color.lerpColors(p.userData.night, p.userData.day, k); g.flameK = 1 - 0.55 * k; if (g.specks) g.specks.visible = k < 0.6; if (g.sky) { g.sky.visible = k < 0.5; g.skyDay.visible = k >= 0.5; }
  };
  g.tick = (dt, t) => { for (const f of g.flames) { f.userData.tick(dt, t); f.intensity *= g.flameK; } g.specks?.userData.tick(dt, t); };
  g.setDay(0); return g;
}
