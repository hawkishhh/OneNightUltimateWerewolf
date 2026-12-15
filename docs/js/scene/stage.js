// The one canvas everything is drawn on, plus the fog that covers the night and every change of scene.

import * as THREE from '../../vendor/three.min.js';

const FOG_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FOG_FRAG = `
precision highp float; varying vec2 vUv; uniform float uTime, uLevel, uAspect, uDay, uHaze, uVeil; uniform vec2 uMoon; uniform vec3 uTint;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for(int i = 0; i < 5; i++){ s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
void main(){
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.4; float t = uTime * 0.045;
  vec2 w = vec2(fbm(p + vec2(t, 0.3)), fbm(p + vec2(5.2 - t * 0.8, 1.3)));
  float n = fbm(p * 1.15 + w * 1.7 + vec2(t * 1.3, -t * 0.4));
  float edge = length((vUv - 0.5) * vec2(min(uAspect, 1.4), 1.0)) * 0.75;               // rolls in from the edges
  float cover = smoothstep(0.0, 0.38, n * 0.75 + edge * 0.55 - 0.95 + uLevel * 1.75);
  float glow = exp(-3.2 * length((vUv - uMoon) * vec2(uAspect, 1.0)));
  vec3 deep = vec3(0.060, 0.086, 0.180), mid = vec3(0.150, 0.205, 0.345), pale = vec3(0.420, 0.520, 0.680);
  vec3 night = mix(deep, mid, smoothstep(0.25, 0.7, n)); night = mix(night, pale, glow * (0.25 + 0.6 * n)); night *= 1.0 - 0.35 * smoothstep(0.35, 0.95, edge);
  vec3 haze = uTint * (0.78 + 0.46 * smoothstep(0.2, 0.8, n)) * (1.16 - 0.42 * smoothstep(0.15, 0.9, edge)); night = mix(night, haze, uHaze);
  vec3 dawn = mix(vec3(0.62, 0.47, 0.50), vec3(0.98, 0.86, 0.70), smoothstep(0.25, 0.75, n + glow * 0.3));
  gl_FragColor = vec4(mix(night, dawn, uDay), clamp(cover, 0.0, 1.0) * mix(1.0, uVeil, uHaze * (1.0 - uDay)));
}`;
const COPY_FRAG = `precision highp float; varying vec2 vUv; uniform sampler2D uMap; float r(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){ vec4 c = texture2D(uMap, vUv); gl_FragColor = vec4(c.rgb + (r(gl_FragCoord.xy) - 0.5) / 180.0, c.a); }`;
const ease = (t) => t * t * (3 - 2 * t);
const light = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), screen = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); // between screen values and amounts of light
const WARM = [0.026, 0.010, 0.001]; // what the amber name tags and buttons of a turn add
const brightness = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
let probe = null;
/** How much red, green and blue light a picture gives off, averaged over all of it. */
export function averageLight(picture, over) {
  probe ||= Object.assign(document.createElement('canvas'), { width: 64, height: 64 }); const x = probe.getContext('2d', { willReadFrequently: true }); x.clearRect(0, 0, 64, 64); x.drawImage(picture, 0, 0, 64, 64); over?.(x, 64);
  const d = x.getImageData(0, 0, 64, 64).data, sum = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += light(d[i + k] / 255); return sum.map((v) => v / (d.length / 4));
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const r = this.renderer; r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.autoClear = false;
    this.touch = matchMedia('(pointer: coarse)').matches; this.maxRatio = this.touch ? 1.6 : 2; this.ratio = Math.min(devicePixelRatio || 1, this.maxRatio);
    this.view = null; this.ticks = new Set(); this.time = 0; this.slow = 0; this.paused = false;

    this.fogLevel = 0; this.fogMove = null; this.day = 0; this.hazeLevel = 0; this.hazeMove = null;
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const flat = { depthTest: false, depthWrite: false, toneMapped: false };
    this.fogMat = new THREE.ShaderMaterial({ ...flat, vertexShader: FOG_VERT, fragmentShader: FOG_FRAG, blending: THREE.NoBlending, uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uAspect: { value: 1 }, uDay: { value: 0 }, uHaze: { value: 0 }, uVeil: { value: 0.62 }, uTint: { value: new THREE.Vector3(0.2, 0.25, 0.4) }, uMoon: { value: new THREE.Vector2(0.5, 0.78) } } });
    this.fogTarget = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, type: THREE.HalfFloatType });
    this.copyMat = new THREE.ShaderMaterial({ ...flat, vertexShader: FOG_VERT, fragmentShader: COPY_FRAG, transparent: true, uniforms: { uMap: { value: this.fogTarget.texture } } });
    this.flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = (m) => { const q = new THREE.Mesh(tri, m); q.frustumCulled = false; const s = new THREE.Scene(); s.add(q); return s; };
    this.fogScene = quad(this.fogMat); this.copyScene = quad(this.copyMat);

    this.resize = this.resize.bind(this); this.frame = this.frame.bind(this);
    addEventListener('resize', this.resize); window.visualViewport?.addEventListener('resize', this.resize);
    this.resize(); this.last = performance.now(); this.renderer.setAnimationLoop(this.frame);
  }

  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight); this.w = w; this.h = h;
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(w, h, false);
    this.fogTarget.setSize(Math.max(8, Math.round(w * 0.3)), Math.max(8, Math.round(h * 0.3))); this.fogMat.uniforms.uAspect.value = w / h;
    this.view?.resize?.(w, h);
  }
  show(view) { this.view = view; view?.resize?.(this.w, this.h); }

  /** Moves the fog to a level from 0 (clear) to 1 (nothing visible). Resolves when it gets there. */
  fog(level, seconds = 1) {
    return new Promise((done) => {
      this.fogMove?.done();
      if (seconds <= 0 || Math.abs(level - this.fogLevel) < 0.001) { this.fogLevel = level; this.fogMove = null; done(); return; }
      this.fogMove = { from: this.fogLevel, to: level, t: 0, for: seconds, done };
    });
  }

  /** Thins the fog into a see-through haze (1), or closes it again (0). Nothing that must stay hidden may move while it's thin. */
  haze(level, seconds = 1) { if (seconds <= 0) { this.hazeLevel = level; this.hazeMove = null; } else this.hazeMove = { from: this.hazeLevel, to: level, t: 0, for: seconds }; }
  /**
   * Gives the haze the color and brightness of the scene behind it, so that a screen throws the same light on a face asleep and awake.
   * `cards` are the places, from 0 to 1, where cards lie on top, and `card` is the light one card gives off. It looks at the result and corrects itself.
   */
  tint({ cards = [], card = [0, 0, 0] } = {}) {
    const r = this.renderer, was = [this.hazeLevel, this.fogLevel]; if (!this.view) return; r.setRenderTarget(null); r.clear(); r.render(this.view.scene, this.view.camera);
    const want = averageLight(this.canvas).map((v, k) => v + WARM[k]), cover = Math.min(0.8, cards.reduce((n, [, , w, h]) => n + w * h, 0)), on = `rgb(${card.map((v) => Math.round(screen(v) * 255)).join()})`;
    const base = want.map((v, k) => (v + Math.max(v * 0.3, (v - cover * card[k]) / (1 - cover))) / 2); let gain = 1; this.hazeLevel = this.fogLevel = 1;
    for (let i = 0; i < 3; i++) { this.fogMat.uniforms.uTint.value.set(...base.map((v) => screen(Math.min(0.85, v * gain)))); this.draw(); const got = averageLight(this.canvas, (x, n) => { x.fillStyle = on; for (const [cx, cy, w, h] of cards) x.fillRect(cx * n, cy * n, w * n, h * n); }); gain *= Math.max(0.5, Math.min(2, brightness(want) / brightness(got))); }
    [this.hazeLevel, this.fogLevel] = was; this.draw();
  }

  frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now;
    if (!this.paused) this.step(dt);
    this.adapt(dt);
  }
  step(dt) {
    this.time += dt;
    if (this.fogMove) { const m = this.fogMove; m.t += dt; const k = Math.min(1, m.t / m.for); this.fogLevel = m.from + (m.to - m.from) * ease(k); if (k >= 1) { this.fogMove = null; m.done(); } }
    if (this.hazeMove) { const m = this.hazeMove; m.t += dt; const k = Math.min(1, m.t / m.for); this.hazeLevel = m.from + (m.to - m.from) * ease(k); if (k >= 1) this.hazeMove = null; }
    for (const f of this.ticks) f(dt, this.time);
    this.view?.update?.(dt, this.time);
    this.draw();
  }
  draw() {
    const r = this.renderer, hidden = this.fogLevel > 0.995 && this.hazeLevel < 0.005;
    r.setRenderTarget(null); r.clear();
    if (this.view && !hidden) r.render(this.view.scene, this.view.camera);
    if (this.fogLevel > 0.004) {
      const u = this.fogMat.uniforms; u.uTime.value = this.time; u.uLevel.value = this.fogLevel; u.uDay.value = this.day; u.uHaze.value = this.hazeLevel;
      r.setRenderTarget(this.fogTarget); r.clear(); r.render(this.fogScene, this.flatCam); r.setRenderTarget(null); r.render(this.copyScene, this.flatCam);
    }
  }
  /** Lowers the resolution a step if the device can't keep up. */
  adapt(dt) {
    if (document.hidden || !dt || dt > 0.09) return;
    this.slow = this.slow * 0.97 + (dt > 1 / 34 ? 0.03 : 0);
    if (this.slow > 0.6 && this.ratio > 0.8) { this.ratio = Math.max(0.75, this.ratio * 0.82); this.slow = 0; this.resize(); }
  }
}
