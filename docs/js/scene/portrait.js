// Little head-and-shoulders pictures of characters, used wherever a player has no picture of their own.

import * as THREE from '../../vendor/three.min.js';
import { buildGeometry, atlasFor, buildSkeleton } from './kit.js';

const SIZE = 128, done = new Map(); let set = null;

export function portrait(renderer, look) {
  const key = JSON.stringify(look); if (done.has(key)) return done.get(key);
  if (!set) {
    const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight('#e6ecff', '#6a5a4c', 2.4)); const d = new THREE.DirectionalLight('#fff0d8', 2.4); d.position.set(2, 3, 4); scene.add(d);
    const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 20); cam.position.set(0.9, 1.95, 4.1); cam.lookAt(0, 1.56, 0); set = { scene, cam, rt: new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 }), px: new Uint8Array(SIZE * SIZE * 4) };
  }
  const { root, skeleton } = buildSkeleton(), geo = buildGeometry({ ...look, hand: 'none', off: 'none' }), mat = new THREE.MeshLambertMaterial({ map: atlasFor(look), side: THREE.DoubleSide }), m = new THREE.SkinnedMesh(geo, mat), g = new THREE.Group(); g.add(root, m); m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false; if (look.hat === 'wizard') { g.position.y = -0.14; g.scale.setScalar(0.84); } set.scene.add(g);
  const old = renderer.getRenderTarget(), clear = renderer.getClearAlpha(), col = renderer.getClearColor(new THREE.Color()).clone(); renderer.setRenderTarget(set.rt); renderer.setClearColor('#000000', 0); renderer.clear(); renderer.render(set.scene, set.cam); renderer.readRenderTargetPixels(set.rt, 0, 0, SIZE, SIZE, set.px); renderer.setRenderTarget(old); renderer.setClearColor(col, clear); g.removeFromParent(); geo.dispose(); mat.dispose(); skeleton.dispose();
  const c = document.createElement('canvas'); c.width = c.height = SIZE; const x = c.getContext('2d'), im = x.createImageData(SIZE, SIZE); for (let y = 0; y < SIZE; y++) for (let q = 0; q < SIZE; q++) { const a = ((SIZE - 1 - y) * SIZE + q) * 4, b = (y * SIZE + q) * 4; for (let k = 0; k < 3; k++) im.data[b + k] = 255 * (set.px[a + k] / 255) ** (1 / 2.2); im.data[b + 3] = set.px[a + 3]; }
  const front = document.createElement('canvas'); front.width = front.height = SIZE; front.getContext('2d').putImageData(im, 0, 0); const grad = x.createLinearGradient(0, 0, 0, SIZE); grad.addColorStop(0, '#4a5f9e'); grad.addColorStop(1, '#26325c'); x.fillStyle = grad; x.fillRect(0, 0, SIZE, SIZE); x.drawImage(front, 0, 0);
  const url = c.toDataURL('image/png'); done.set(key, url); return url;
}

/** Shrinks an uploaded picture to a small square that is quick to send around. */
export async function shrinkPicture(file) {
  let img; try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('That file couldn’t be opened as a picture. Try a JPG or PNG.'); }
  const s = Math.min(img.width, img.height), c = document.createElement('canvas'); c.width = c.height = 192; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#26325c'; x.fillRect(0, 0, 192, 192); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 192, 192); img.close?.();
  for (const [type, q] of [['image/webp', 0.84], ['image/jpeg', 0.84], ['image/jpeg', 0.6], ['image/jpeg', 0.4]]) { const u = c.toDataURL(type, q); if (u.startsWith('data:' + type) && u.length < 58000) return u; }
  throw new Error('That picture couldn’t be made small enough. Try another one.');
}
