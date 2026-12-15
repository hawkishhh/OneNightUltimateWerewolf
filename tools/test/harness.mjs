// A pretend server with a pretend clock, so whole games run in milliseconds.
import { Room, freshState } from '../../docs/shared/room.js';

export function seeded(seed) { // small, repeatable random generator
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Sim {
  constructor(seed = 1, opts = {}) {
    this.clock = 1_000_000; this.sent = []; this.pics = {}; this.last = {}; this.dropped = []; this.over = false;
    const rand = seeded(seed);
    this.rand = rand;
    this.room = new Room({
      now: () => this.clock, rand,
      send: (pid, m) => { const c = JSON.parse(JSON.stringify(m)); this.sent.push({ at: this.clock, pid, m: c }); if (c.t === 'view') this.last[pid] = c.v; },
      drop: (pid, why) => this.dropped.push({ pid, why }),
      changed: () => {}, ended: () => { this.over = true; },
      avatar: (pid, v) => { if (v === undefined) return this.pics[pid]; if (v === null) delete this.pics[pid]; else this.pics[pid] = v; },
    }, freshState('TEST5', opts));
  }
  get s() { return this.room.s; }
  join(name, extra = {}) {
    const secret = extra.secret || `secret-${name}-`.padEnd(24, 'x');
    const res = this.room.join({ secret, tab: extra.tab || 'tab1', takeover: extra.takeover, profile: { name, look: {}, ...(extra.pic ? { pic: extra.pic } : {}) } });
    if (res.pid) this.last[res.pid] = this.room.welcome(res.pid).v;
    return res;
  }
  do(pid, m) { this.room.receive(pid, m); }
  wait(ms) { const end = this.clock + ms; this.until(() => false, end); this.clock = Math.max(this.clock, end); this.room.tick(); }
  /** Runs the clock forward until fn() is true or the time runs out. */
  until(fn, end = this.clock + 60 * 60000) {
    for (let i = 0; i < 20000; i++) {
      if (fn()) return true;
      const w = this.room.nextWake();
      if (w == null || w > end) return fn();
      this.clock = Math.max(this.clock, w); this.room.tick();
    }
    throw new Error('the room never settled');
  }
  phase(name) { if (!this.until(() => this.s.phase === name)) throw new Error(`never reached ${name}, stuck in ${this.s.phase}`); }
}

export function party(n, seed, opts) {
  const sim = new Sim(seed, opts); const ids = [];
  for (let i = 0; i < n; i++) ids.push(sim.join('Player ' + 'ABCDEFGHIJ'[i]).pid);
  return { sim, ids };
}
export function start(sim, ids) { for (const id of ids) sim.do(id, { t: 'ready', on: true }); sim.phase('deal'); }
export function toNight(sim, ids) { start(sim, ids); for (const id of ids) sim.do(id, { t: 'ok' }); if (sim.s.phase !== 'night') throw new Error('night did not start'); }
