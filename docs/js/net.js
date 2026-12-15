// The two ways to reach a room: over the internet, or inside this page for solo practice.
// Both look the same to the rest of the game.

import { Room, freshState } from '../shared/room.js';

class Base {
  constructor() { this.fns = {}; this.offset = 0; this.best = Infinity; }
  on(t, f) { (this.fns[t] ||= []).push(f); return this; }
  emit(t, ...a) { for (const f of this.fns[t] || []) f(...a); }
  /** The room's own time, which every timer follows. */
  clock() { return Date.now() + this.offset; }
}

export class OnlineLink extends Base {
  constructor({ server, code, hello }) { super(); this.url = `${server.replace(/^http/, 'ws')}/rooms/${code}/ws`; this.hello = hello; this.code = code; this.tries = 0; this.done = false; this.up = false; this.back = () => { if (!document.hidden && !this.done) { if (!this.up) this.connect(); else this.ping(); } }; addEventListener('online', this.back); document.addEventListener('visibilitychange', this.back); this.connect(); }
  connect() {
    if (this.done || (this.ws && this.ws.readyState < 2)) return; clearTimeout(this.retry); let ws; try { ws = this.ws = new WebSocket(this.url); } catch { this.emit('refused', { error: 'bad', why: 'The server address in config.js doesn’t look right.' }); return; }
    const late = setTimeout(() => ws.close(), 9000);
    ws.onopen = () => { clearTimeout(late); ws.send(JSON.stringify({ t: 'hello', ...this.hello() })); };
    ws.onmessage = (e) => { if (ws !== this.ws) return; this.heard = Date.now(); if (e.data === 'pong') return; const m = JSON.parse(e.data); if (m.t === 'welcome') { this.up = true; this.tries = 0; this.offset = m.now - Date.now(); this.best = Infinity; this.emit('up'); this.sync(); this.beat(); } if (m.t === 'sync') { const rtt = Date.now() - m.c; if (rtt <= this.best + 8) { this.best = Math.min(rtt, this.best); this.offset = m.s + rtt / 2 - Date.now(); } return; } if (m.t === 'bye') { if (m.error !== 'duplicate') this.done = true; this.emit('refused', m); return; } this.emit('message', m); };
    ws.onclose = (e) => { clearTimeout(late); if (ws !== this.ws) return; const was = this.up; this.up = false; clearInterval(this.pulse); if (this.done) return; if (e.code === 4001) { this.done = true; this.emit('refused', { error: 'replaced', why: 'You’re playing from another tab now.' }); return; } if (e.code === 4004) { this.done = true; this.emit('refused', { error: 'missing', why: 'This server has closed.' }); return; } if (was) this.emit('down'); this.tries++; if (this.tries > 12) { this.emit('refused', { error: 'lost', why: 'Couldn’t reach the server. Check your connection and try again.' }); this.done = true; return; } this.retry = setTimeout(() => this.connect(), Math.min(8000, 400 * 1.7 ** Math.min(this.tries, 7)) * (0.8 + Math.random() * 0.4)); };
  }
  sync() { let i = 0; const go = () => { if (!this.up) return; this.send({ t: 'sync', c: Date.now() }); if (++i < 4) setTimeout(go, 350); }; go(); }
  ping() { try { this.ws.send('ping'); } catch { /* closing */ } const asked = Date.now(); clearTimeout(this.wait); this.wait = setTimeout(() => { if (this.up && (this.heard || 0) < asked) this.ws.close(4100, 'quiet'); }, 7000); }
  beat() { clearInterval(this.pulse); let n = 0; this.pulse = setInterval(() => { this.ping(); if (++n % 4 === 0) { this.best += 25; this.send({ t: 'sync', c: Date.now() }); } }, 15000); }
  again(extra) { this.extra = extra; this.ws.send(JSON.stringify({ t: 'hello', ...this.hello(), ...extra })); }
  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  close(leave = true) { if (leave) this.send({ t: 'leave' }); this.done = true; this.up = false; clearInterval(this.pulse); clearTimeout(this.retry); clearTimeout(this.wait); removeEventListener('online', this.back); document.removeEventListener('visibilitychange', this.back); const ws = this.ws; setTimeout(() => ws?.close(1000), leave ? 120 : 0); }
}

export class LocalLink extends Base {
  constructor({ hello, bots = 4 }) {
    super(); this.local = true; this.pic = new Map(); const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
    this.room = new Room({ now: () => Date.now(), rand, send: (id, m) => { if (id === this.me) { const c = structuredClone(m); queueMicrotask(() => { if (!this.done) this.emit('message', c); }); } }, drop() {}, ended() {}, changed: () => this.arm(), avatar: (id, v) => { if (v === undefined) return this.pic.get(id) || null; if (v === null) this.pic.delete(id); else this.pic.set(id, v); return null; } }, freshState('SOLO', { practice: true }));
    queueMicrotask(() => { const r = this.room.join(hello()); this.me = r.pid; for (let i = 0; i < bots; i++) this.room.receive(this.me, { t: 'addbot' }); this.up = true; this.emit('up'); this.emit('message', structuredClone(this.room.welcome(this.me))); });
  }
  arm() { clearTimeout(this.timer); const at = this.room.nextWake(); if (at != null && !this.done) this.timer = setTimeout(() => this.room.tick(), Math.max(0, at - Date.now())); }
  send(m) { if (!this.done) this.room.receive(this.me, structuredClone(m)); }
  close() { this.done = true; clearTimeout(this.timer); }
}

/** One-off requests to the server. */
export async function api(server, path, opt = {}) {
  let r; try { r = await fetch(server + path, { ...opt, signal: AbortSignal.timeout?.(12000) }); } catch { throw new Error('Couldn’t reach the game server. Check your connection, and the address in config.js.'); }
  const data = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(data.error || 'The server didn’t answer properly.'), { status: r.status }); return data;
}
