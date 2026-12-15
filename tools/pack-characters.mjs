// Combines the KayKit Adventurers characters (CC0, Kay Lousberg) into one small file:
// one shared skeleton, every body part and prop as its own mesh, and only the animations the game uses.
// Usage: node tools/pack-characters.mjs <folder with the original .glb files> docs/assets/characters.glb
import fs from 'node:fs';
import path from 'node:path';

const [,, SRC, OUT] = process.argv;
const CHARS = ['Knight', 'Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded'];
const KEEP_CLIPS = ['Idle', 'Unarmed_Idle', '2H_Melee_Idle', 'Blocking', 'Cheer', 'Interact', 'PickUp', 'Use_Item', 'Throw',
  'Jump_Start', 'Jump_Idle', 'Jump_Full_Short', 'Lie_Idle', 'Lie_StandUp', 'Lie_Down', 'Sit_Chair_Idle', 'Sit_Chair_Down', 'Sit_Chair_StandUp',
  'Sit_Floor_Idle', 'Sit_Floor_StandUp', 'Walking_A', 'Running_A', 'Spellcast_Raise', 'Hit_A', 'Death_A', 'Death_B', 'T-Pose'];
const DROP_BONE = /IK|control-/;

const COMP = { 5120: [1, 'readInt8'], 5121: [1, 'readUInt8'], 5122: [2, 'readInt16LE'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] };
const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function load(name) {
  const b = fs.readFileSync(path.join(SRC, name + '.glb'));
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jl).toString());
  const bin = b.subarray(20 + jl + 8);
  const read = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const [sz, fn] = COMP[a.componentType], n = NUM[a.type];
    const stride = v.byteStride || sz * n, base = (v.byteOffset || 0) + (a.byteOffset || 0);
    const out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = bin[fn](base + k * stride + c * sz);
    return { data: out, n, count: a.count, a };
  };
  return { json, bin, read, name };
}

const chars = CHARS.map(load);
const base = chars[0];

// ---------- output builder ----------
const out = { asset: { version: '2.0', generator: 'wolf-at-the-table packer' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], skins: [], animations: [],
  accessors: [], bufferViews: [], buffers: [], materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987 }], extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'] };
const chunks = []; let offset = 0;
function pushBuffer(buf, target) {
  while (offset % 4) { chunks.push(Buffer.alloc(1)); offset++; }
  out.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) });
  chunks.push(buf); offset += buf.length;
  return out.bufferViews.length - 1;
}
const seen = new Map();
function accessor(values, n, type, opts = {}) {
  const { normalized = false, target, minmax = false, stride } = opts;
  const T = { f32: [4, 5126, 'writeFloatLE'], i8: [1, 5120, 'writeInt8'], u8: [1, 5121, 'writeUInt8'], i16: [2, 5122, 'writeInt16LE'], u16: [2, 5123, 'writeUInt16LE'], u32: [4, 5125, 'writeUInt32LE'] }[type];
  const count = values.length / n, st = stride || T[0] * n;
  const buf = Buffer.alloc(count * st);
  for (let k = 0; k < count; k++) for (let c = 0; c < n; c++) buf[T[2]](values[k * n + c], k * st + c * T[0]);
  const key = type + n + normalized + (stride || 0) + buf.toString('base64');
  if (seen.has(key)) return seen.get(key);
  const bv = pushBuffer(buf, target);
  if (stride) out.bufferViews[bv].byteStride = stride;
  const acc = { bufferView: bv, componentType: T[1], count, type: { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4' }[n] };
  if (normalized) acc.normalized = true;
  if (minmax) {
    acc.min = Array(n).fill(Infinity); acc.max = Array(n).fill(-Infinity);
    for (let k = 0; k < count; k++) for (let c = 0; c < n; c++) { const v = type === 'f32' ? Math.fround(values[k * n + c]) : values[k * n + c]; if (v < acc.min[c]) acc.min[c] = v; if (v > acc.max[c]) acc.max[c] = v; }
  }
  out.accessors.push(acc); seen.set(key, out.accessors.length - 1);
  return out.accessors.length - 1;
}

// ---------- skeleton (from the Knight) ----------
const nodeMap = new Map(); // base node index -> out index
const rigBase = base.json.nodes.findIndex((n) => n.name === 'Rig');
const rootBase = base.json.nodes.findIndex((n) => n.name === 'root');
out.nodes.push({ name: 'Rig', children: [] }); out.scenes[0].nodes.push(0);
function copyBone(i, parentOut) {
  const n = base.json.nodes[i];
  if (n.mesh != null || DROP_BONE.test(n.name)) return;
  const o = { name: n.name, children: [] };
  for (const k of ['translation', 'rotation', 'scale']) if (n[k]) o[k] = n[k];
  out.nodes.push(o); const id = out.nodes.length - 1;
  nodeMap.set(i, id); out.nodes[parentOut].children.push(id);
  (n.children || []).forEach((c) => copyBone(c, id));
}
copyBone(rootBase, 0);
const boneByName = new Map([...nodeMap.values()].map((i) => [out.nodes[i].name, i]));
const skinB = base.json.skins[0];
const jointNames = skinB.joints.map((i) => base.json.nodes[i].name);
const keptJoints = jointNames.map((n, i) => [n, i]).filter(([n]) => boneByName.has(n));
const jointIndex = new Map(keptJoints.map(([n], k) => [n, k]));
const ibm = base.read(skinB.inverseBindMatrices).data;
const ibmOut = new Float64Array(keptJoints.length * 16);
keptJoints.forEach(([, i], k) => ibmOut.set(ibm.subarray(i * 16, i * 16 + 16), k * 16));
out.skins.push({ joints: keptJoints.map(([n]) => boneByName.get(n)), inverseBindMatrices: accessor(ibmOut, 16, 'f32'), skeleton: boneByName.get('root') });

// sanity: every character must share the Knight's bind pose
for (const c of chars) {
  const s = c.json.skins[0], m = c.read(s.inverseBindMatrices).data;
  let worst = 0;
  s.joints.forEach((j, i) => { const n = c.json.nodes[j].name, bi = jointNames.indexOf(n); for (let e = 0; e < 16; e++) worst = Math.max(worst, Math.abs(m[i * 16 + e] - ibm[bi * 16 + e])); });
  console.log(c.name, 'largest bind pose difference from the Knight:', worst.toFixed(5));
}

// ---------- materials ----------
const matIndex = new Map();
function material(c) {
  const m = c.json.materials[0];
  if (matIndex.has(m.name)) return matIndex.get(m.name);
  const img = c.json.images[0], v = c.json.bufferViews[img.bufferView];
  const bv = pushBuffer(Buffer.from(c.bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)));
  out.images.push({ bufferView: bv, mimeType: 'image/png', name: m.name });
  out.textures.push({ source: out.images.length - 1, sampler: 0 });
  out.materials.push({ name: m.name, doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: out.textures.length - 1 }, metallicFactor: 0, roughnessFactor: 0.6 } });
  matIndex.set(m.name, out.materials.length - 1);
  return out.materials.length - 1;
}

// ---------- meshes ----------
const done = new Set();
for (const c of chars) {
  const parentOf = new Map(); c.json.nodes.forEach((n, i) => (n.children || []).forEach((k) => parentOf.set(k, i)));
  const cJoints = c.json.skins[0].joints.map((i) => c.json.nodes[i].name);
  c.json.nodes.forEach((n, i) => {
    if (n.mesh == null || done.has(n.name)) return;
    done.add(n.name);
    const prims = c.json.meshes[n.mesh].primitives.map((p) => {
      const A = p.attributes, attrs = {};
      const pos = c.read(A.POSITION), nor = c.read(A.NORMAL), uv = c.read(A.TEXCOORD_0);
      attrs.POSITION = accessor(pos.data, 3, 'f32', { target: 34962, minmax: true });
      attrs.NORMAL = accessor(nor.data.map((v) => Math.max(-127, Math.min(127, Math.round(v * 127)))), 3, 'i8', { target: 34962, normalized: true, stride: 4 });
      attrs.TEXCOORD_0 = accessor(uv.data.map((v) => Math.max(0, Math.min(65535, Math.round(v * 65535)))), 2, 'u16', { target: 34962, normalized: true });
      if (n.skin != null) {
        const J = c.read(A.JOINTS_0), W = c.read(A.WEIGHTS_0), jo = new Float64Array(J.data.length), wo = new Float64Array(J.data.length);
        for (let k = 0; k < J.count; k++) {
          let sum = 0; const w = [];
          for (let e = 0; e < 4; e++) {
            const raw = W.a.normalized ? W.data[k * 4 + e] / (W.a.componentType === 5121 ? 255 : 65535) : W.data[k * 4 + e];
            const name = cJoints[J.data[k * 4 + e]];
            if (raw > 0 && !jointIndex.has(name)) throw new Error('weighted to a dropped bone: ' + name);
            jo[k * 4 + e] = raw > 0 ? jointIndex.get(name) : 0; w[e] = raw; sum += raw;
          }
          let left = 255, big = 0;
          for (let e = 0; e < 4; e++) { const q = Math.round((w[e] / sum) * 255); wo[k * 4 + e] = q; left -= q; if (w[e] > w[big]) big = e; }
          wo[k * 4 + big] += left;
        }
        attrs.JOINTS_0 = accessor(jo, 4, 'u8', { target: 34962 });
        attrs.WEIGHTS_0 = accessor(wo, 4, 'u8', { target: 34962, normalized: true });
      }
      const ix = c.read(p.indices).data;
      return { attributes: attrs, indices: accessor(ix, 1, pos.count > 65535 ? 'u32' : 'u16', { target: 34963 }), material: material(c) };
    });
    out.meshes.push({ name: n.name, primitives: prims });
    const o = { name: n.name, mesh: out.meshes.length - 1 };
    for (const k of ['translation', 'rotation', 'scale']) if (n[k]) o[k] = n[k];
    if (n.skin != null) { o.skin = 0; out.nodes.push(o); out.nodes[0].children.push(out.nodes.length - 1); }
    else { out.nodes.push(o); out.nodes[boneByName.get(c.json.nodes[parentOf.get(i)].name)].children.push(out.nodes.length - 1); }
  });
}

// ---------- animations ----------
const restOf = (n, p) => n[p] || (p === 'rotation' ? [0, 0, 0, 1] : p === 'scale' ? [1, 1, 1] : [0, 0, 0]);
let dropped = 0, kept = 0;
for (const a of base.json.animations) {
  if (!KEEP_CLIPS.includes(a.name)) continue;
  const o = { name: a.name, channels: [], samplers: [] };
  for (const ch of a.channels) {
    const node = base.json.nodes[ch.target.node], p = ch.target.path;
    if (DROP_BONE.test(node.name) || p === 'scale') continue;
    const s = a.samplers[ch.sampler], T = base.read(s.input).data, V = base.read(s.output), n = V.n;
    const rest = restOf(node, p);
    let vary = 0, off = 0;
    for (let k = 0; k < V.count; k++) {
      if (p === 'rotation') { let d0 = 0, d1 = 0; for (let e = 0; e < 4; e++) { d0 += V.data[k * 4 + e] * V.data[e]; d1 += V.data[k * 4 + e] * rest[e]; } vary = Math.max(vary, 1 - Math.abs(d0)); off = Math.max(off, 1 - Math.abs(d1)); }
      else for (let e = 0; e < n; e++) { vary = Math.max(vary, Math.abs(V.data[k * n + e] - V.data[e])); off = Math.max(off, Math.abs(V.data[k * n + e] - rest[e])); }
    }
    if (p === 'translation' && off < 0.002) { dropped++; continue; }
    // thin out keys that plain interpolation already reproduces
    let keep = [...Array(V.count).keys()];
    if (vary < (p === 'rotation' ? 1e-6 : 5e-4)) keep = [0];
    else {
      const tol = p === 'rotation' ? 0.0022 : 0.0012; keep = [0]; let from = 0;
      for (let to = 2; to < V.count; to++) {
        let bad = false;
        for (let m = from + 1; m < to && !bad; m++) {
          const f = (T[m] - T[from]) / (T[to] - T[from]); let sign = 1;
          if (p === 'rotation') { let d = 0; for (let e = 0; e < 4; e++) d += V.data[from * 4 + e] * V.data[to * 4 + e]; if (d < 0) sign = -1; }
          for (let e = 0; e < n; e++) if (Math.abs(V.data[from * n + e] * (1 - f) + sign * V.data[to * n + e] * f - V.data[m * n + e]) > tol) { bad = true; break; }
        }
        if (bad) { keep.push(to - 1); from = to - 1; }
      }
      keep.push(V.count - 1);
    }
    const times = keep.map((k) => T[k]), vals = keep.flatMap((k) => [...V.data.subarray(k * n, k * n + n)]);
    const sampler = { input: accessor(times, 1, 'f32', { minmax: true }), interpolation: 'LINEAR',
      output: p === 'rotation' ? accessor(vals.map((v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)))), 4, 'i16', { normalized: true }) : accessor(vals, n, 'f32') };
    o.samplers.push(sampler); o.channels.push({ sampler: o.samplers.length - 1, target: { node: boneByName.get(node.name), path: p } }); kept++;
  }
  out.animations.push(o);
}

out.nodes.forEach((n) => { if (n.children && !n.children.length) delete n.children; });
while (offset % 4) { chunks.push(Buffer.alloc(1)); offset++; }
out.buffers.push({ byteLength: offset });
const bin = Buffer.concat(chunks);
let js = Buffer.from(JSON.stringify(out)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
const ch = (len, t) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(t, 4); return b; };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length, 0x004e4942), bin]));
console.log('clips', out.animations.length, 'channels kept', kept, 'dropped', dropped, 'meshes', out.meshes.map((m) => m.name).join(' '), 'bytes', fs.statSync(OUT).size);
