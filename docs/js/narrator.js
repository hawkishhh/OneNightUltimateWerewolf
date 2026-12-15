// The narrator. Recordings come from the game server and are the same for everyone.
// Without a server, or if a recording can't be fetched, the device's own voice takes over.

import { LINES } from '../shared/narration.js';

/** Changes speed without changing pitch, by overlapping short slices where they match best. */
export function stretch(x, factor, rate) { // factor 2 makes it twice as long
  if (Math.abs(factor - 1) < 0.01) return x;
  const N = Math.round(rate * 0.046), H = N >> 1, look = Math.round(rate * 0.011), n = Math.max(N, Math.round(x.length * factor)), out = new Float32Array(n + N), win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  let prev = 0;
  for (let o = 0; o < n; o += H) {
    let at = Math.round(o / factor);
    if (o) { const want = prev + H; let best = -1e9, pick = at; for (let d = -look; d <= look; d += 3) { const p = at + d; if (p < 0 || p + H >= x.length || want + H >= x.length) continue; let s = 0; for (let i = 0; i < H; i += 5) s += x[p + i] * x[want + i]; if (s > best) { best = s; pick = p; } } at = pick; }
    if (at + N > x.length) { if (at >= x.length) break; }
    for (let i = 0; i < N && at + i < x.length; i++) out[o + i] += x[at + i] * win[i]; prev = at;
  }
  return out.subarray(0, n);
}

const synth = 'speechSynthesis' in window ? window.speechSynthesis : null, pause = (ms) => new Promise((r) => setTimeout(r, ms));

export class Narrator {
  constructor(sound, server) { this.on = true; this.hushedAt = -1e9; this.sound = sound; this.server = server; this.raw = new Map(); this.made = new Map(); this.now = null; this.failed = new Set(); }
  /**
   * Lets the device voice speak later on. An iPhone ignores every request until one comes from inside a finished tap.
   * The line has to be empty: a blank one can jam the voice for good.
   */
  unlock() { if (this.ready || !synth) return; this.ready = true; try { synth.speak(new SpeechSynthesisUtterance('')); synth.getVoices(); } catch { /* no device voice */ } }

  async load(voice, line) {
    const key = voice + '/' + line; if (this.raw.has(key)) return this.raw.get(key);
    const job = (async () => { const r = await fetch(`${this.server}/voice/${voice}/${line}`); if (!r.ok) throw new Error('no recording'); return this.sound.ctx.decodeAudioData(await r.arrayBuffer()); })(); this.raw.set(key, job); job.catch(() => { this.raw.delete(key); this.failed.add(voice); setTimeout(() => this.failed.delete(voice), 60000); }); return job;
  }
  /** Fetches the lines a round will need, a few at a time, so they're ready when it starts. */
  async prepare(lines, set) { if (!this.server || set.voice === 'device' || !this.sound.ctx) return; const todo = [...new Set(lines)]; const worker = async () => { while (todo.length && !this.failed.has(set.voice)) { const l = todo.shift(); try { await this.load(set.voice, l); } catch { return; } } }; await Promise.all([worker(), worker(), worker()]); }

  stop() { this.token = null; try { this.now?.stop(); } catch { /* finished already */ } this.now = null; if (synth && (synth.speaking || synth.pending)) { synth.cancel(); this.hushedAt = performance.now(); } }
  /** Says a line. It is squeezed, if needed, to fit the time the round gives it. */
  async say(line, set, { ms = 0, force = false } = {}) {
    if (!LINES[line]) return; this.stop(); const s = this.sound; if (!(this.on || force) || s.levels.narrator * s.levels.master < 0.02) return; const token = (this.token = {}), t0 = performance.now();
    if (s.ctx?.state === 'running' && this.server && set.voice !== 'device' && !this.failed.has(set.voice)) {
      try {
        const buf = await Promise.race([this.load(set.voice, line), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 1400))]); if (token !== this.token) return;
        const left = ms ? Math.max(700, ms - (performance.now() - t0)) / 1000 : 0, speed = Math.max(set.speed, left ? Math.min(1.7, buf.duration / left) : 0), key = `${set.voice}/${line}/${speed.toFixed(2)}/${set.pitch}`; let out = this.made.get(key);
        if (!out) { const data = stretch(buf.getChannelData(0), set.pitch / speed, buf.sampleRate); out = s.ctx.createBuffer(1, data.length, buf.sampleRate); out.copyToChannel(data, 0); this.made.set(key, out); if (this.made.size > 60) this.made.delete(this.made.keys().next().value); }
        const n = s.ctx.createBufferSource(); n.buffer = out; n.playbackRate.value = set.pitch; n.connect(s.bus.narrator); n.connect(s.hallSend); n.start(); this.now = n; return;
      } catch { if (token !== this.token) return; }
    }
    if (!synth) return; const gap = 280 - (performance.now() - this.hushedAt); if (gap > 0) await pause(gap); // Safari loses a line that follows too closely on a stop
    const v = await this.deviceVoice(); if (token !== this.token) return;
    const u = (this.saying = new SpeechSynthesisUtterance(LINES[line].replaceAll('Doppelgänger', 'Doppelganger'))); if (v) u.voice = v; u.lang = v?.lang || 'en-US'; u.rate = Math.min(1.8, set.speed); u.pitch = set.pitch; u.volume = Math.min(1, s.levels.narrator * s.levels.master); synth.speak(u);
  }
  /** The best English voice on this device. Some Safari versions stay silent unless a voice is named, so any voice beats none. */
  async deviceVoice() {
    let all = synth.getVoices(); for (let i = 0; i < 8 && !all.length; i++) { await pause(60); all = synth.getVoices(); } if (this.best && all.includes(this.best)) return this.best; const score = (v) => (/natural|neural|premium|enhanced/i.test(v.name) ? 4 : 0) + (/daniel|arthur|george|ryan|oliver|uk english male/i.test(v.name) ? 3 : 0) + (/en-GB/i.test(v.lang) ? 1 : 0) + (v.localService ? 0.5 : 0);
    return (this.best = all.filter((v) => /^en/i.test(v.lang)).sort((a, b) => score(b) - score(a))[0] || all[0] || null);
  }
}
