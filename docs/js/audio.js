// Sound effects and background sounds, all made in code, so there is nothing to download.

const rand = (a, b) => a + Math.random() * (b - a);
// Short, soft sounds need a push to be heard next to the drums and bells.
const BOOST = { click: 3, flick: 4, slide: 3.4, flip: 1.9, shuffle: 2, swap: 3, whoosh: 2.2, coin: 1.3, beat: 1.9, thud: 2, fallen: 1.6, puff: 3.4, hush: 2.6, tick: 4, chat: 3, howl: 2.6, lose: 1.6, morning: 1.2, drum: 0.75, win: 0.85 };

export class Sound {
  constructor(levels) { this.levels = { master: 0.9, effects: 0.8, ambience: 0.45, narrator: 1, voices: 1, ...levels }; this.ctx = null; this.bed = null; this.bedName = null; this.aloud = true; this.mic = false; this.hushed = false; }

  /**
   * Browsers only allow sound from inside a finished tap or a key press, so this runs on every one.
   * Locking the phone or taking a call can switch sound off again. An iPhone sometimes never gets it back, so after a failed try it starts afresh.
   */
  unlock() {
    this.session(); const old = this.ctx;
    if (old?.state === 'running') { this.tried = 0; return; }
    if (old) { const now = performance.now(); if (!this.tried) this.tried = now; if (now - this.tried < 700 || this.mic) { old.resume()?.catch?.(() => {}); return; } this.tried = 0; old.close?.().catch?.(() => {}); }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; this.ctx = new A({ latencyHint: 'interactive' }); this.graph(this.ctx); this.ctx.resume?.()?.catch?.(() => {}); clearInterval(this.bed?.timer); this.bed = null;
    if (this.bedName) { const n = this.bedName; this.bedName = null; this.ambience(n); }
  }
  /** Tells an iPhone what kind of sound this is. By default its silent switch mutes the whole page, narrator included. */
  session() { const kind = this.mic ? 'play-and-record' : this.aloud ? 'playback' : 'auto'; try { if (navigator.audioSession && navigator.audioSession.type !== kind) navigator.audioSession.type = kind; } catch { /* only some browsers have this */ } }
  graph(c) {
    const g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -8; limit.ratio.value = 6; limit.connect(c.destination);
    this.master = g(this.levels.master, limit); this.bus = {}; for (const k of ['effects', 'ambience', 'narrator', 'voices']) this.bus[k] = g(this.levels[k], this.master);
    const len = Math.floor(c.sampleRate * 2), n = c.createBuffer(1, len, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
    const R = Math.floor(c.sampleRate * 1.9), ir = c.createBuffer(2, R, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); let low = 0; for (let i = 0; i < R; i++) { const t = i / R, w = (Math.random() * 2 - 1) * (1 - t) ** 3.2; low += (w - low) * (0.75 - 0.5 * t); x[i] = low * 0.6; } }
    this.room = c.createConvolver(); this.room.buffer = ir; this.roomOut = g(0.5, this.bus.effects); this.room.connect(this.roomOut);
    this.hallSend = c.createConvolver(); this.hallSend.buffer = ir; const hv = g(0.28, this.bus.narrator); this.hallSend.connect(hv);
  }
  set(name, v) { this.levels[name] = v; if (!this.ctx) return; const n = name === 'master' ? this.master : this.bus[name]; n?.gain.setTargetAtTime(v, this.ctx.currentTime, 0.04); }

  // ---------- building blocks ----------
  env(v, t, a, d, to) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(to || this.bus.effects); return g; }
  hiss(t, { v = 0.3, a = 0.003, d = 0.08, type = 'bandpass', f = 1800, f2 = f, q = 0.9, wet = 0 } = {}) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f2, t + a + d); const e = this.env(v, t, a, d); s.connect(b); b.connect(e); if (wet) { const w = c.createGain(); w.gain.value = wet; e.connect(w); w.connect(this.room); } s.start(t, rand(0, 1.4)); s.stop(t + a + d + 0.05); }
  tone(t, f, { v = 0.25, a = 0.004, d = 0.3, type = 'sine', f2 = f, wet = 0, cut = 0 } = {}) { const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t + a + d); const e = this.env(v, t, a, d); let from = o; if (cut) { const b = c.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = cut; o.connect(b); from = b; } from.connect(e); if (wet) { const w = c.createGain(); w.gain.value = wet; e.connect(w); w.connect(this.room); } o.start(t); o.stop(t + a + d + 0.05); }
  pluck(t, f, v = 0.22, d = 0.7) { this.tone(t, f, { v, d, type: 'triangle', wet: 0.5 }); this.tone(t, f * 2.003, { v: v * 0.35, d: d * 0.5, wet: 0.4 }); this.tone(t, f * 3.01, { v: v * 0.14, d: d * 0.25 }); this.hiss(t, { v: v * 0.25, d: 0.02, f: 3200 }); }
  horn(t, f, v, d) { for (const k of [0.998, 1.003]) this.tone(t, f * k, { v: v * 0.5, a: 0.04, d, type: 'sawtooth', cut: 1500, wet: 0.5 }); this.tone(t, f / 2, { v: v * 0.3, a: 0.05, d, type: 'triangle' }); }
  drum(t, v = 0.7, f = 120) { this.tone(t, f, { v, d: 0.28, f2: f * 0.42 }); this.hiss(t, { v: v * 0.3, d: 0.06, type: 'lowpass', f: 900, f2: 200 }); }
  bell(t, f, v = 0.22, d = 4.2) { for (const [k, g, l] of [[0.5, 0.5, 1], [1, 1, 0.9], [1.19, 0.5, 0.7], [1.5, 0.3, 0.6], [2, 0.6, 0.55], [2.66, 0.25, 0.35], [4.1, 0.14, 0.2]]) this.tone(t, f * k, { v: v * g, a: 0.006, d: d * l, wet: 0.5 }); this.hiss(t, { v: v * 0.3, d: 0.03, f: 2600 }); }

  /** While hushed, nothing plays: at night, a sound only one player hears would tell everyone in the room who is awake. */
  play(name, { at = 0, v = 1 } = {}) {
    if (this.hushed || !this.ctx || this.ctx.state !== 'running' || document.hidden) return; v *= BOOST[name] || 1; const t = this.ctx.currentTime + 0.005;
    switch (name) {
      case 'click': this.tone(t, 620, { v: 0.12 * v, d: 0.05, type: 'triangle', f2: 420 }); this.hiss(t, { v: 0.06 * v, d: 0.02, f: 3000 }); break;
      case 'flick': this.hiss(t, { v: 0.34 * v, d: 0.045, f: 2300 + (at % 5) * 160, f2: 1300, q: 0.7 }); this.tone(t, 190, { v: 0.08 * v, d: 0.04, f2: 120 }); break;
      case 'slide': this.hiss(t, { v: 0.22 * v, a: 0.03, d: 0.16, f: 1000, f2: 480, q: 0.8 }); break;
      case 'flip': this.hiss(t, { v: 0.26 * v, a: 0.02, d: 0.13, f: 1100, f2: 2700 }); this.hiss(t + 0.14, { v: 0.2 * v, d: 0.03, f: 2400 }); break;
      case 'shuffle': for (let i = 0; i < 15; i++) this.hiss(t + i * 0.034 + rand(0, 0.01), { v: rand(0.12, 0.26) * v, d: 0.03, f: rand(1700, 2700) }); break;
      case 'swap': this.hiss(t, { v: 0.2 * v, a: 0.25, d: 0.4, f: 420, f2: 1500, q: 1.4, wet: 0.3 }); this.hiss(t + 0.22, { v: 0.18 * v, a: 0.25, d: 0.45, f: 1300, f2: 380, q: 1.4, wet: 0.3 }); break;
      case 'whoosh': this.hiss(t, { v: 0.34 * v, a: 0.14, d: 0.42, f: 340, f2: 2100, q: 1.1, wet: 0.4 }); break;
      case 'coin': for (const [o, k] of [[0, 1], [0.15, 0.5], [0.24, 0.25]]) { this.tone(t + 0.28 + o, 2350, { v: 0.1 * k * v, d: 0.14 }); this.tone(t + 0.28 + o, 3560, { v: 0.07 * k * v, d: 0.1 }); this.hiss(t + 0.28 + o, { v: 0.1 * k * v, d: 0.02, f: 1500 }); } break;
      case 'drum': this.drum(t, 0.6 * v); this.drum(t + 0.16, 0.5 * v); this.drum(t + 0.32, 0.8 * v, 96); break;
      case 'beat': this.drum(t, 0.55 * v, 104); break;
      case 'thud': this.tone(t, 98, { v: 0.6 * v, d: 0.3, f2: 38 }); this.hiss(t, { v: 0.3 * v, d: 0.12, type: 'lowpass', f: 700, f2: 120 }); this.hiss(t + 0.5, { v: 0.14 * v, d: 0.1, type: 'lowpass', f: 600, f2: 160 }); break;
      case 'fallen': this.tone(t, 98, { v: 0.7 * v, d: 0.5, f2: 34 }); for (const f of [146.8, 174.6, 220]) this.tone(t + 0.15, f, { v: 0.09 * v, a: 0.05, d: 1.9, type: 'sawtooth', cut: 700, wet: 0.8, f2: f * 0.94 }); break;
      case 'shot': this.tone(t, 330, { v: 0.3 * v, d: 0.16, type: 'sawtooth', cut: 1300, f2: 150 }); this.hiss(t + 0.02, { v: 0.3 * v, a: 0.02, d: 0.24, f: 2600, f2: 700 }); this.drum(t + 0.3, 0.6 * v, 140); break;
      case 'puff': this.hiss(t, { v: 0.22 * v, a: 0.02, d: 0.28, type: 'lowpass', f: 1500, f2: 240 }); break;
      case 'hush': this.hiss(t, { v: 0.12 * v, a: 0.5, d: 1.3, type: 'lowpass', f: 900, f2: 260, wet: 0.5 }); break;
      case 'tick': this.tone(t, 1150, { v: 0.14 * v, d: 0.035, type: 'triangle', f2: 800 }); break;
      case 'ready': this.pluck(t, 392, 0.2 * v); this.pluck(t + 0.09, 587.3, 0.22 * v); break;
      case 'unready': this.pluck(t, 440, 0.16 * v, 0.4); this.pluck(t + 0.1, 329.6, 0.16 * v, 0.5); break;
      case 'join': [293.7, 370, 440, 587.3].forEach((f, i) => this.pluck(t + i * 0.07, f, 0.15 * v)); break;
      case 'leave': [440, 349.2, 293.7].forEach((f, i) => this.pluck(t + i * 0.09, f, 0.12 * v, 0.5)); break;
      case 'chat': this.pluck(t, 784, 0.09 * v, 0.25); break;
      case 'night': this.bell(t, 164.8, 0.26 * v, 5); this.bell(t + 1.5, 164.8, 0.18 * v, 5); break;
      case 'morning': this.bell(t, 329.6, 0.16 * v, 3); [392, 493.9, 587.3, 784].forEach((f, i) => this.pluck(t + 0.5 + i * 0.13, f, 0.14 * v, 1)); for (let i = 0; i < 5; i++) this.chirp(t + 1.1 + i * rand(0.22, 0.4), 0.05 * v); break;
      case 'howl': this.howl(t, 0.2 * v); break;
      case 'win': [[0, 293.7], [0.17, 370], [0.34, 440], [0.51, 587.3], [0.86, 493.9], [1.03, 587.3]].forEach(([o, f], i) => this.horn(t + o, f, 0.18 * v, i === 5 ? 1.2 : 0.22)); for (const f of [293.7, 370, 440]) this.horn(t + 1.03, f, 0.1 * v, 1.3); this.drum(t + 1.03, 0.6 * v); break;
      case 'lose': [[0, 293.7], [0.28, 277.2], [0.56, 261.6], [0.84, 220]].forEach(([o, f], i) => this.horn(t + o, f, 0.15 * v, i === 3 ? 1.5 : 0.28)); this.horn(t + 0.84, 174.6, 0.1 * v, 1.5); break;
      default:
    }
  }
  chirp(t, v, f = rand(2600, 3800)) { for (let i = 0; i < 3; i++) this.tone(t + i * 0.07, f * rand(0.95, 1.05), { v, d: 0.045, f2: f * 1.25, wet: 0.5 }); }
  howl(t, v) { const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), b = c.createBiquadFilter(), g = c.createGain(), L = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o2.type = 'triangle'; const p = [[0, 250], [0.35, 420], [0.8, 560], [1.7, 545], [2.5, 400], [3, 270]]; for (const [k, f] of p) for (const x of [o, o2]) x.frequency[k ? 'linearRampToValueAtTime' : 'setValueAtTime'](f, t + k); L.frequency.value = 5.2; lg.gain.value = 7; L.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency); b.type = 'bandpass'; b.frequency.setValueAtTime(500, t); b.frequency.linearRampToValueAtTime(950, t + 1); b.frequency.linearRampToValueAtTime(520, t + 3); b.Q.value = 1.6; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.5); g.gain.setValueAtTime(v, t + 1.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 3); const w = c.createGain(); w.gain.value = 0.9; o.connect(b); o2.connect(b); b.connect(g); g.connect(w); w.connect(this.room); const dry = c.createGain(); dry.gain.value = 0.35; g.connect(dry); dry.connect(this.bus.effects); for (const x of [o, o2, L]) { x.start(t); x.stop(t + 3.1); } }

  // ---------- background ----------
  /** 'village', 'night', 'tavern', 'hall', 'forest', 'crypt' or null for silence. */
  ambience(name) {
    if (name === this.bedName) return; this.bedName = name; if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    if (this.bed) { const b = this.bed; this.bed = null; b.out.gain.setTargetAtTime(0.0001, t, 0.6); clearInterval(b.timer); setTimeout(() => { for (const s of b.src) try { s.stop(); } catch { /* already stopped */ } b.out.disconnect(); }, 3500); }
    if (!name) return; const out = c.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.setTargetAtTime(3, t, 1.2); out.connect(this.bus.ambience); const src = [];
    const wind = (v, f, depth, rate) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 0.8; g.gain.value = v; l.frequency.value = rate; lg.gain.value = depth; l.connect(lg); lg.connect(b.frequency); s.connect(b); b.connect(g); g.connect(out); s.start(); l.start(); src.push(s, l); };
    const at = (fn) => { const keep = this.bus.effects; this.bus.effects = out; try { fn(c.currentTime + 0.02); } finally { this.bus.effects = keep; } }; // plays one-off sounds through the background's own volume
    const crackle = () => at((q) => { for (let i = 0; i < 3; i++) this.hiss(q + rand(0, 0.4), { v: rand(0.05, 0.22), d: rand(0.008, 0.03), f: rand(900, 3200), q: 2 }); }), cricket = () => at((q) => { const f = rand(4100, 4700); for (let i = 0; i < 9; i++) this.tone(q + i * 0.055, f, { v: 0.028, d: 0.025 }); }), owl = () => at((q) => { for (const [o, d] of [[0, 0.22], [0.36, 0.5]]) this.tone(q + o, 390, { v: 0.12, a: 0.06, d, f2: 340, wet: 1 }); }), drip = () => at((q) => this.tone(q, rand(900, 1500), { v: 0.12, d: 0.09, f2: 500, wet: 1.4 })), bird = () => at((q) => this.chirp(q, 0.05));
    const set = { village: [() => wind(0.1, 360, 130, 0.07), [[0.5, cricket], [0.04, owl], [0.5, crackle]]], night: [() => { wind(0.13, 300, 160, 0.09); wind(0.05, 700, 260, 0.05); }, [[0.35, cricket], [0.07, owl]]], tavern: [() => wind(0.12, 220, 60, 0.11), [[0.95, crackle]]], hall: [() => wind(0.14, 240, 90, 0.06), [[0.6, crackle]]], forest: [() => wind(0.12, 520, 200, 0.08), [[0.8, crackle], [0.35, bird]]], crypt: [() => wind(0.16, 190, 70, 0.05), [[0.3, drip], [0.2, crackle]]] }[name]; if (!set) return;
    set[0](); this.bed = { out, src, timer: setInterval(() => { if (c.state !== 'running' || document.hidden) return; for (const [p, f] of set[1]) if (Math.random() < p) f(); }, 900) };
  }
}
