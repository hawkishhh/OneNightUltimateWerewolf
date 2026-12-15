// Loads the character file once and builds any mix of parts from it.
// Each finished character is a single mesh on a shared kind of skeleton, so ten of them stay light on a phone.

import * as THREE from '../../vendor/three.min.js';

const TEX = ['knight', 'barbarian', 'mage', 'rogue'];           // each character's color sheet
const CELL = 8, ROWS = 4;                                       // sheets are grids of color swatches
const TILE = 256, ATLAS = TILE * 2;

const BODY = { knight: 'Knight', barbarian: 'Barbarian', mage: 'Mage', rogue: 'Rogue' };
const HATS = { helmet: 'Knight_Helmet', bear: 'Barbarian_Hat', wizard: 'Mage_Hat' };
const HANDS = { sword: '1H_Sword', greatsword: '2H_Sword', axe: '1H_Axe', greataxe: '2H_Axe', mug: 'Mug', staff: '2H_Staff', wand: '1H_Wand', book: 'Spellbook', knife: 'Knife', crossbow: '1H_Crossbow' };
const OFFS = { badge: 'Badge_Shield', square: 'Rectangle_Shield', round: 'Round_Shield', spiked: 'Spike_Shield', viking: 'Barbarian_Round_Shield' };

// Which swatches are cloth, skin and hair on each sheet: [row, column].
const CLOTH = { knight: [[1, 0], [1, 2], [2, 2]], barbarian: [[1, 0], [1, 1], [2, 2]], mage: [[1, 0], [1, 1], [1, 2], [2, 1], [1, 7]], rogue: [[1, 0], [1, 1]] };
const SKIN = { knight: [[0, 0]], barbarian: [[0, 0]], mage: [[0, 0], [2, 7]], rogue: [[0, 0]] };
const HAIR = [[0, 1]];
// hue (0 to 360), saturation and lightness multipliers
const DYES = { crimson: [352, 0.72, 0.95], amber: [36, 0.8, 1.2], moss: [96, 0.42, 0.85], teal: [176, 0.6, 0.95], azure: [212, 0.7, 1.1], violet: [272, 0.5, 1.05], rose: [336, 0.55, 1.35], ash: [220, 0.06, 1.0] };
const SKINS = { tan: [[232, 178, 132], [196, 128, 88]], olive: [[214, 170, 120], [170, 118, 76]], brown: [[158, 104, 70], [112, 66, 44]], deep: [[104, 68, 50], [66, 40, 32]], goblin: [[150, 190, 104], [92, 132, 66]] };
const HAIRS = { black: [[58, 54, 60], [22, 20, 26]], brown: [[128, 84, 56], [74, 44, 30]], red: [[214, 106, 52], [140, 52, 28]], blond: [[240, 208, 130], [198, 148, 78]], white: [[238, 238, 240], [170, 174, 184]] };

let kit = null, loading = null;

// Reads the pictures inside the file as ordinary images, which works in every browser and under strict page rules.
const asImages = (parser) => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager); return { name: 'as-images' }; };
export function loadKit(url = 'assets/characters.glb', onProgress) {
  loading ||= new THREE.GLTFLoader().register(asImages).loadAsync(url, onProgress).then((g) => (kit = prepare(g))).catch((e) => { loading = null; throw e; });
  return loading;
}
export const getKit = () => kit;

function prepare(gltf) {
  const rig = gltf.scene.getObjectByName('Rig'); rig.updateWorldMatrix(true, true);
  const any = rig.getObjectByProperty('isSkinnedMesh', true), bones = any.skeleton.bones, inverses = any.skeleton.boneInverses;
  const index = new Map(bones.map((b, i) => [b.name, i])), parts = new Map(), sheets = {};
  rig.traverse((m) => {
    if (!m.isMesh) return;
    const sheet = m.material.name.replace('_texture', ''); sheets[sheet] ||= m.material.map.image;
    parts.set(m.name, flatten(m, index, TEX.indexOf(sheet)));
  });
  const rest = bones.map((b) => ({ name: b.name, parent: index.has(b.parent?.name) ? index.get(b.parent.name) : -1, p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() }));
  const clips = new Map(gltf.animations.map((c) => [c.name, c]));
  return { rest, inverses, parts, sheets, clips, atlases: new Map() };
}

/** Turns one part into plain arrays. Props that hang from a bone are attached to it as if they were skin. */
function flatten(m, index, sheet) {
  const g = m.geometry, n = g.attributes.position.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
  const v = new THREE.Vector3(), mat = m.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(mat), skinned = m.isSkinnedMesh, bone = skinned ? 0 : index.get(m.parent.name);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(mat).toArray(pos, i * 3);
    v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
    uv[i * 2] = (g.attributes.uv.getX(i) + (sheet % 2)) / 2; uv[i * 2 + 1] = (g.attributes.uv.getY(i) + Math.floor(sheet / 2)) / 2;
    if (skinned) for (let k = 0; k < 4; k++) { si[i * 4 + k] = g.attributes.skinIndex.getComponent(i, k); sw[i * 4 + k] = g.attributes.skinWeight.getComponent(i, k); }
    else { si[i * 4] = bone; sw[i * 4] = 1; }
  }
  return { pos, nor, uv, si, sw, ix: Uint16Array.from(g.index.array), n };
}

function partsFor(look) {
  const b = BODY[look.body], wear = [`${b}_Body`, `${b}_ArmLeft`, `${b}_ArmRight`, `${b}_LegLeft`, `${b}_LegRight`];
  wear.push(look.hat === 'hood' ? 'Rogue_Head_Hooded' : `${BODY[look.face]}_Head`);
  if (HATS[look.hat]) wear.push(HATS[look.hat]);
  if (BODY[look.cape]) wear.push(`${BODY[look.cape]}_Cape`);
  const props = [HANDS[look.hand], OFFS[look.off]].filter(Boolean);
  return { wear, props };
}

/** One merged geometry for a look. Props come last, so they can be hidden by drawing fewer triangles. */
export function buildGeometry(look) {
  const { wear, props } = partsFor(look), list = [...wear, ...props].map((n) => kit.parts.get(n)).filter(Boolean);
  const nv = list.reduce((a, p) => a + p.n, 0), ni = list.reduce((a, p) => a + p.ix.length, 0);
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), si = new Uint8Array(nv * 4), sw = new Float32Array(nv * 4), ix = new Uint16Array(ni);
  let v = 0, t = 0, bare = 0;
  list.forEach((p, k) => {
    pos.set(p.pos, v * 3); nor.set(p.nor, v * 3); uv.set(p.uv, v * 2); si.set(p.si, v * 4); sw.set(p.sw, v * 4);
    for (let i = 0; i < p.ix.length; i++) ix[t + i] = p.ix[i] + v;
    v += p.n; t += p.ix.length; if (k < wear.length) bare = t;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(new THREE.BufferAttribute(ix, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.4);
  g.userData = { bare, all: ni };
  return g;
}

/** A color sheet for one combination of dye, skin and hair. Shared by everyone who picked the same colors. */
export function atlasFor({ dye, skin, hair }) {
  const key = `${dye}|${skin}|${hair}`;
  if (kit.atlases.has(key)) return kit.atlases.get(key);
  const c = document.createElement('canvas'); c.width = c.height = ATLAS;
  const x = c.getContext('2d', { willReadFrequently: true });
  TEX.forEach((name, i) => {
    const ox = (i % 2) * TILE, oy = Math.floor(i / 2) * TILE;
    x.drawImage(kit.sheets[name], ox, oy, TILE, TILE);
    const paint = (cells, fn) => { for (const [r, col] of cells) { const w = TILE / CELL, h = TILE / ROWS, d = x.getImageData(ox + col * w, oy + r * h, w, h); fn(d.data, w, h); x.putImageData(d, ox + col * w, oy + r * h); } };
    if (DYES[dye]) paint(CLOTH[name], (d) => recolor(d, DYES[dye]));
    if (SKINS[skin]) paint(SKIN[name], (d, w, h) => ramp(d, w, h, SKINS[skin]));
    if (HAIRS[hair]) paint(HAIR, (d, w, h) => ramp(d, w, h, HAIRS[hair]));
  });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  kit.atlases.set(key, t);
  return t;
}
function recolor(d, [hue, sat, light]) {
  const col = new THREE.Color(), hsl = {};
  for (let i = 0; i < d.length; i += 4) {
    col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255); col.getHSL(hsl);
    col.setHSL(hue / 360, sat, Math.min(0.92, hsl.l * light + 0.04));
    d[i] = col.r * 255; d[i + 1] = col.g * 255; d[i + 2] = col.b * 255;
  }
}
function ramp(d, w, h, [top, bottom]) {
  for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const f = y / (h - 1), i = (y * w + q) * 4; for (let k = 0; k < 3; k++) d[i + k] = top[k] + (bottom[k] - top[k]) * f; }
}

/** A fresh skeleton in its rest pose. */
export function buildSkeleton() {
  const bones = kit.rest.map((r) => { const b = new THREE.Bone(); b.name = r.name; b.position.copy(r.p); b.quaternion.copy(r.q); b.scale.copy(r.s); return b; });
  kit.rest.forEach((r, i) => { if (r.parent >= 0) bones[r.parent].add(bones[i]); });
  return { root: bones[kit.rest.findIndex((r) => r.parent < 0)], bones, skeleton: new THREE.Skeleton(bones, kit.inverses.map((m) => m.clone())) };
}
