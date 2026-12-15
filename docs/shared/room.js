// A room: the lobby, the phases of a round, and everyone in it.
// The same code runs on the Cloudflare server and, for solo practice, inside the browser.
//
// The room never sends a player anything they shouldn't know. During the night each player
// only receives what their own card lets them see, so there is nothing to find by inspecting the page.

import { MIN_PLAYERS, MAX_PLAYERS, ROLES, ROLE_IDS, suggestedDeck, checkDeck, sortDeck } from './roles.js';
import { buildNight, revealTimes, VOICES } from './narration.js';
import { deal, openStep, openSecondHalf, closeStep, play, timeUp, castVote, resolve, pSlot, isCenter } from './round.js';
import { BOT_SPEEDS, between, botAct, botClaim, botVote } from './bots.js';
import { cleanName, goofyName, NAME_MAX } from './names.js';
import { cleanLook, randomLook, EMOTES } from './looks.js';

export const TABLES = {
  tavern: { name: 'Tavern', about: 'Oak table by the fire' },
  hall: { name: 'Great hall', about: 'Marble table under the banners' },
  forest: { name: 'Forest clearing', about: 'Old stump among the pines' },
  crypt: { name: 'Crypt', about: 'Stone slab and candles' },
};

const COUNTDOWN = 4000;
const CARD_TIME = 25000;       // longest time to look at your card
const NIGHT_LEAD = 1500;
const VOTE_GRACE = 1800;       // after the last vote, before the reveal
const LATE = 350;              // forgives a slow connection at the end of a turn
const HOST_GRACE = 20000;      // how long a missing host keeps the job
const LOBBY_GRACE = 45000;     // how long a missing player keeps their place in the lobby
const EMPTY_GRACE = 15 * 60000; // an empty room is deleted after this
const MAX_PEOPLE = 20;
const MAX_AVATAR = 60000;

export const defaultSettings = () => ({
  table: 'tavern',
  deckMode: 'suggested',
  deck: suggestedDeck(MIN_PLAYERS),
  roleSeconds: 12,
  pairs: true, // matching cards for everyone who is asleep
  dayMinutes: 5,
  voteSeconds: 30,
  voice: 'zeus', speed: 1, pitch: 1,
  botSpeed: 'human',
  playAs: 'random', // solo practice only
});

const clamp = (v, lo, hi, step = 1) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n / step) * step)) : lo; };
const shortId = (rand, n = 7) => Array.from({ length: n }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(rand() * 31)]).join('');
const okAvatar = (a) => typeof a === 'string' && a.length <= MAX_AVATAR && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(a);

export function freshState(code, { practice = false } = {}) {
  return {
    v: 1, code, practice, host: null, locked: false, banned: [], order: [], players: {},
    settings: defaultSettings(), phase: 'lobby', phaseId: 1, phaseAt: 0, phaseEnd: null,
    startAt: null, forced: false, round: null, roundNo: 0, night: null, step: null, awake: [],
    claims: {}, said: {}, queue: [], chat: [], chatId: 0,
  };
}

/** A new online room deletes itself if nobody ever walks in. */
export function watchForEmpty(room) { room.run(() => room.later(EMPTY_GRACE, { ev: 'empty' })); }

export class Room {
  /**
   * io.now()            current time in ms
   * io.rand()           random number, 0 up to 1
   * io.send(pid, msg)   delivers a message to one player
   * io.drop(pid, why)   closes a player's connection
   * io.changed(room)    called after every change, to save and to set the next alarm
   * io.avatar(pid, v)   stores (string), removes (null) or reads (undefined) a picture
   * io.ended()          the room is empty and can be deleted
   */
  constructor(io, state) { this.io = io; this.s = state; this.dirty = new Set(); this.all = false; this.depth = 0; }

  // ---------- small helpers ----------
  get now() { return this.io.now(); }
  p(pid) { return this.s.players[pid]; }
  name(pid) { return this.p(pid)?.name || 'Someone'; }
  seated() { return this.s.order.filter((id) => this.p(id).seated); }
  people() { return this.s.order.filter((id) => !this.p(id).bot); }
  online() { return this.people().filter((id) => this.p(id).on); }
  bots() { return this.s.order.filter((id) => this.p(id).bot); }
  isHost(pid) { return this.s.host === pid; }
  touch(pid) { if (pid) this.dirty.add(pid); else this.all = true; }
  later(ms, ev) { this.at(this.now + ms, ev); }
  at(at, ev) { this.s.queue.push({ at, ...ev }); }
  inPhase(ev) { return { ...ev, phase: this.s.phaseId }; }
  toAll(msg, except) { for (const id of this.online()) if (id !== except) this.io.send(id, msg); }
  tell(pid, text) { if (!this.p(pid)?.bot) this.io.send(pid, { t: 'notice', text }); }

  /** Runs a change, then sends fresh views to whoever needs one. */
  run(fn) {
    this.depth++;
    try { return fn(); } finally {
      if (--this.depth === 0) {
        const to = this.all ? this.online() : [...this.dirty].filter((id) => this.p(id)?.on && !this.p(id).bot);
        if (this.all || this.dirty.size) {
          this.all = false; this.dirty.clear();
          for (const id of to) this.io.send(id, { t: 'view', v: this.view(id) });
        }
        this.s.queue.sort((a, b) => a.at - b.at);
        this.io.changed(this);
      }
    }
  }
  nextWake() { return this.s.queue.length ? this.s.queue[0].at : null; }

  setPhase(phase, endsIn = null, next = null) {
    const s = this.s;
    s.phase = phase; s.phaseId++; s.phaseAt = this.now; s.phaseEnd = endsIn == null ? null : this.now + endsIn;
    s.queue = s.queue.filter((q) => q.phase == null);
    for (const id of s.order) this.p(id).ok = false;
    if (endsIn != null) this.at(s.phaseEnd, this.inPhase({ ev: next }));
    this.touch();
  }

  note(text) { this.say(null, text, 'note'); }
  say(pid, text, kind = 'chat') {
    const m = { id: ++this.s.chatId, pid, name: pid ? this.name(pid) : null, text, at: this.now, kind };
    this.s.chat.push(m); if (this.s.chat.length > 60) this.s.chat.shift();
    this.toAll({ t: 'chat', m });
  }

  // ---------- people ----------
  /** Someone connects. Returns { pid } or { error, message }. */
  join(hello) {
    return this.run(() => {
      const s = this.s, secret = String(hello?.secret || '');
      if (secret.length < 16 || secret.length > 80) return { error: 'bad', message: 'This page is out of date. Reload it.' };
      if (s.banned.includes(secret)) return { error: 'removed', message: 'The host removed you from this server.' };
      const tab = String(hello.tab || '').slice(0, 40);
      let pid = s.order.find((id) => !this.p(id).bot && this.p(id).secret === secret);
      if (pid && this.p(pid).on && this.p(pid).tab !== tab && !hello.takeover) return { error: 'duplicate', message: 'You’re already on this server in another tab.' };
      if (!pid) {
        if (s.locked) return { error: 'locked', message: 'The host has locked this server.' };
        if (this.people().length >= MAX_PEOPLE) return { error: 'full', message: 'This server is full.' };
        pid = shortId(this.io.rand);
        while (s.players[pid]) pid = shortId(this.io.rand);
        const playing = s.phase !== 'lobby';
        s.players[pid] = { id: pid, secret, bot: false, name: 'Stranger', look: cleanLook(), pic: null, score: 0, seated: !playing && this.makeSeat(), ready: false, ok: false, on: true, conn: 0, voice: { on: false, muted: false } };
        s.order.push(pid);
        this.setProfile(pid, hello.profile, true);
        if (!s.host) s.host = pid;
        this.note(playing ? `${this.name(pid)} is watching until the next round.` : `${this.name(pid)} arrived.`);
        this.refreshDeck();
      } else if (!this.p(pid).on) this.note(`${this.name(pid)} is back.`);
      const p = this.p(pid);
      p.on = true; p.tab = tab; p.conn++; p.left = false; p.voice = { on: false, muted: false };
      if (s.phase === 'lobby' && !p.seated) { p.seated = this.makeSeat(); this.refreshDeck(); }
      const h = this.p(s.host);
      if (!h) s.host = pid;
      else if (!h.on && h.id !== pid && !s.queue.some((q) => q.ev === 'host')) this.later(HOST_GRACE, { ev: 'host', pid: h.id, conn: h.conn });
      s.queue = s.queue.filter((q) => q.ev !== 'empty');
      this.touch();
      return { pid };
    });
  }

  /** Sent once, right after joining. */
  welcome(pid) {
    const pics = {};
    for (const id of this.s.order) if (this.p(id).pic) { const a = this.io.avatar(id); if (a) pics[id] = a; }
    return { t: 'welcome', you: pid, now: this.now, pics, chat: this.s.chat, v: this.view(pid) };
  }

  setProfile(pid, raw, fresh = false) {
    const p = this.p(pid); if (!raw || typeof raw !== 'object') return;
    let name = cleanName(raw.name) || goofyName(this.io.rand);
    const taken = new Set(this.s.order.filter((id) => id !== pid).map((id) => this.p(id).name.toLowerCase()));
    if (taken.has(name.toLowerCase())) {
      for (const n of ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']) {
        const tryName = `${name.slice(0, NAME_MAX - n.length - 1).trim()} ${n}`;
        if (!taken.has(tryName.toLowerCase())) { name = tryName; break; }
      }
    }
    p.name = name; p.look = cleanLook(raw.look);
    if ('pic' in raw) {
      const a = raw.pic;
      if (a === null) { p.pic = null; this.io.avatar(pid, null); if (!fresh) this.toAll({ t: 'pic', pid, pic: null }); }
      else if (okAvatar(a)) { p.pic = shortId(this.io.rand, 5); this.io.avatar(pid, a); this.toAll({ t: 'pic', pid, pic: a }); }
    }
    this.touch();
  }

  /** A connection closed. `conn` guards against an old socket closing after a new one opened. */
  offline(pid, conn = null) {
    this.run(() => {
      const p = this.p(pid); if (!p || p.bot || !p.on || (conn != null && conn !== p.conn)) return;
      p.on = false; p.ready = false; p.voice = { on: false, muted: false };
      if (this.s.phase === 'lobby') this.later(LOBBY_GRACE, { ev: 'gone', pid, conn: p.conn });
      if (this.isHost(pid)) this.later(HOST_GRACE, { ev: 'host', pid, conn: p.conn });
      if (!this.online().length) this.later(EMPTY_GRACE, { ev: 'empty' });
      this.checkReady(); this.checkAllDone(); this.touch();
    });
  }

  remove(pid, why) {
    const s = this.s, p = this.p(pid); if (!p) return;
    if (why) this.note(why);
    p.on = false; p.left = true;
    if (!this.inRound(pid)) this.forget(pid); // otherwise their card stays on the table until the round ends
    if (s.host === pid) this.passHost();
    if (s.phase === 'lobby') { this.fillSeats(); this.refreshDeck(); }
    if (!this.online().length) this.later(EMPTY_GRACE, { ev: 'empty' });
    this.checkReady(); this.checkAllDone(); this.touch();
  }

  passHost() {
    const next = this.online().find((id) => id !== this.s.host) || null;
    if (next) { this.s.host = next; this.note(`${this.name(next)} is now the host.`); }
    else if (!this.p(this.s.host)) this.s.host = this.people()[0] || null;
    this.touch();
  }

  makeSeat() { return this.seated().length < MAX_PLAYERS; }
  fillSeats() {
    for (const id of this.s.order) { const p = this.p(id); if (this.seated().length >= MAX_PLAYERS) break; if (p.on) p.seated = true; }
  }

  /** Between rounds: forgets players who left, frees the seats of players who dropped, and seats people who were watching. */
  tidy() {
    for (const id of [...this.s.order]) {
      const p = this.p(id); if (p.bot || p.on) continue;
      if (p.left) this.forget(id);
      else { p.seated = false; p.ready = false; this.later(LOBBY_GRACE, { ev: 'gone', pid: id, conn: p.conn }); }
    }
    this.fillSeats();
    if (!this.p(this.s.host)) this.s.host = this.online()[0] || this.people()[0] || null;
    this.refreshDeck();
  }
  forget(pid) { delete this.s.players[pid]; this.s.order = this.s.order.filter((id) => id !== pid); this.io.avatar(pid, null); }
  inRound(pid) { return this.s.phase !== 'lobby' && !!this.s.round?.seats.includes(pid); }

  refreshDeck() {
    const st = this.s.settings;
    if (st.deckMode === 'suggested') st.deck = suggestedDeck(this.seated().length);
    this.touch();
  }

  addBot() {
    if (!this.makeSeat()) return 'All ten seats are taken.';
    const s = this.s, pid = 'b' + shortId(this.io.rand, 5);
    const names = new Set(s.order.map((id) => this.name(id)));
    let name = goofyName(this.io.rand); while (names.has(name)) name = goofyName(this.io.rand);
    s.players[pid] = { id: pid, bot: true, name, look: randomLook(this.io.rand), pic: null, score: 0, seated: true, ready: false, ok: false, on: true, conn: 0, voice: { on: false, muted: false } };
    s.order.push(pid);
    this.refreshDeck(); this.cancelStart();
    this.later(between(this.pace().ready, this.io.rand), { ev: 'botready', pid });
    this.touch();
    return null;
  }
  pace() { return BOT_SPEEDS[this.s.settings.botSpeed] || BOT_SPEEDS.human; }

  // ---------- starting a round ----------
  /** Everything that stops the host from starting right now. */
  blockers() { return checkDeck(this.s.settings.deck, this.seated().length).stops; }

  checkReady() {
    const s = this.s; if (s.phase !== 'lobby') return;
    const seats = this.seated();
    const allReady = seats.length >= MIN_PLAYERS && seats.every((id) => this.p(id).ready && this.p(id).on);
    const ok = !this.blockers().length;
    if (s.startAt && (!ok || (!allReady && !s.forced))) this.cancelStart();
    else if (!s.startAt && allReady && ok) this.beginCountdown(false);
  }
  beginCountdown(forced) {
    const s = this.s, ms = s.practice ? 2500 : COUNTDOWN;
    s.startAt = this.now + ms; s.forced = forced;
    this.at(s.startAt, this.inPhase({ ev: 'start' })); this.touch();
  }
  cancelStart() {
    const s = this.s; if (!s.startAt) return;
    s.startAt = null; s.forced = false; s.queue = s.queue.filter((q) => q.ev !== 'start'); this.touch();
  }

  startRound() {
    const s = this.s, st = s.settings;
    s.startAt = null; s.forced = false;
    this.tidy();
    if (this.blockers().length) { this.toLobby('The deck no longer fits the number of players.'); return; }
    const seats = this.seated();
    const want = s.practice && st.playAs !== 'random' && st.deck.includes(st.playAs) ? { pid: this.people()[0], role: st.playAs } : null;
    s.round = deal(shortId(this.io.rand), seats, st.deck, this.io.rand, want);
    s.roundNo++; s.claims = {}; s.said = {}; s.night = null; s.step = null; s.awake = [];
    for (const id of s.order) this.p(id).ready = false;
    this.setPhase('deal', CARD_TIME, 'night');
    for (const id of this.bots()) if (seats.includes(id)) this.later(4500 + between(this.pace().card, this.io.rand), this.inPhase({ ev: 'botok', pid: id }));
  }

  // ---------- the night ----------
  startNight() {
    const s = this.s, st = s.settings, n = buildNight(s.round.deck, st.roleSeconds, this.now + NIGHT_LEAD, st.speed);
    this.setPhase('night'); s.night = n; s.phaseEnd = n.end;
    for (const step of n.steps) {
      this.at(step.open, this.inPhase({ ev: 'open', step: step.id }));
      if (step.mid) { this.at(step.mid + LATE, this.inPhase({ ev: 'mid', step: step.id })); this.at(step.act, this.inPhase({ ev: 'act', step: step.id })); }
      this.at(step.close + LATE, this.inPhase({ ev: 'close', step: step.id }));
      this.at(step.to, this.inPhase({ ev: 'shut', step: step.id }));
    }
    this.at(n.end, this.inPhase({ ev: 'dawn' }));
  }

  nightEvent(q) {
    const s = this.s, r = s.round, step = s.night.steps.find((x) => x.id === q.step);
    if (q.ev === 'open') { s.step = q.step; s.awake = openStep(r, q.step); this.botTurns(step.open, step.mid || step.close); }
    if (q.ev === 'mid') timeUp(r, s.awake, this.io.rand);
    if (q.ev === 'act') { openSecondHalf(r); this.botTurns(step.act, step.close); }
    if (q.ev === 'close') timeUp(r, s.awake, this.io.rand);
    // Only the players who are awake hear about it. For everyone else, nothing happens on the wire.
    for (const id of s.awake) this.touch(id);
    if (q.ev === 'shut') { closeStep(r); s.step = null; s.awake = []; }
  }

  botTurns(from, to) {
    for (const id of this.s.awake) {
      const t = this.s.round.turns[id];
      if (!this.p(id)?.bot || !t || t.done) continue;
      const at = from + (to - from) * between(this.pace().night, this.io.rand);
      this.at(at, this.inPhase({ ev: 'botact', pid: id, step: this.s.step, half: !!t.second }));
    }
  }

  /** Solo practice only: jumps over the parts of the night the player sleeps through. */
  skipAhead(pid) {
    const s = this.s; if (!s.practice || s.phase !== 'night') return;
    const r = s.round, now = this.now;
    const mine = (st) => {
      const d = r.dealt[pid], c = r.copied?.[pid]?.role;
      if (st.id === 'doppelinsomniac') return d === 'doppelganger' && (!c || c === 'insomniac');
      return d === st.role || (d === 'doppelganger' && c === st.role && ['werewolf', 'mason'].includes(st.id));
    };
    const current = s.night.steps.find((x) => now >= x.from && now < x.to);
    let target;
    if (current && mine(current) && now >= current.open && now < current.close) { const t = r.turns[pid]; if (t && !t.done) return; target = current.mid && now < current.act ? current.act : current.close; }
    else { const next = s.night.steps.find((x) => x.open > now && mine(x)); target = next ? Math.max(now, next.from) : s.night.end; if (next && next.from <= now) target = next.open; }
    const by = target - now; if (by <= 0) return;
    const n = s.night;
    n.start -= by; n.end -= by; s.phaseEnd -= by;
    for (const x of n.steps) for (const k of ['from', 'open', 'mid', 'act', 'close', 'to']) if (x[k] != null) x[k] -= by;
    for (const l of n.lines) l.at -= by;
    for (const q of s.queue) if (q.phase === s.phaseId) q.at -= by;
    s.queue.sort((a, b) => a.at - b.at);
    this.touch(); this.tick();
  }

  // ---------- the day ----------
  startDay() {
    const s = this.s;
    this.setPhase('day', s.settings.dayMinutes * 60000, 'vote');
    const pace = this.pace(); let t = this.now + pace.first;
    const bots = this.bots().filter((id) => s.round.seats.includes(id));
    for (const id of bots.sort(() => this.io.rand() - 0.5)) { this.at(t, this.inPhase({ ev: 'botsay', pid: id })); t += between(pace.gap, this.io.rand); }
    for (const id of bots) this.at(t + between(pace.ready, this.io.rand), this.inPhase({ ev: 'botok', pid: id }));
  }

  startVote() {
    const s = this.s;
    this.setPhase('vote', s.settings.voteSeconds * 1000, 'reveal');
    for (const id of this.bots()) if (s.round.seats.includes(id)) this.later(between(this.pace().vote, this.io.rand), this.inPhase({ ev: 'botvote', pid: id }));
  }

  startReveal() {
    const s = this.s, res = resolve(s.round);
    for (const id of res.winners) if (this.p(id)) this.p(id).score++;
    this.setPhase('reveal', revealTimes(res.shots.length > 0).end, 'results');
  }

  startResults() {
    this.setPhase('results');
    for (const id of this.bots()) this.later(between(this.pace().ready, this.io.rand), this.inPhase({ ev: 'botok', pid: id }));
  }

  toLobby(why) {
    this.s.round = null; this.s.night = null; this.s.step = null; this.s.awake = []; this.s.claims = {}; this.s.said = {};
    this.setPhase('lobby'); this.tidy();
    for (const id of this.s.order) { this.p(id).ready = false; if (this.p(id).bot) this.later(between(this.pace().ready, this.io.rand), { ev: 'botready', pid: id }); }
    if (why) this.note(why);
  }

  nextRound() {
    this.tidy();
    if (this.blockers().length) this.toLobby('The number of players changed, so the deck needs another look.');
    else this.startRound();
  }

  /** Moves on early once everyone who is still here is done with the current phase. */
  checkAllDone() {
    const s = this.s; if (!s.round) return;
    const here = (s.phase === 'results' ? this.seated() : s.round.seats).filter((id) => this.p(id)?.on);
    if (!here.length || !here.some((id) => !this.p(id).bot)) return;
    if (!here.every((id) => this.p(id).ok)) return;
    if (s.phase === 'deal') this.startNight();
    else if (s.phase === 'day') this.startVote();
    else if (s.phase === 'results') this.nextRound();
    else if (s.phase === 'vote' && !s.queue.some((q) => q.ev === 'reveal' && q.soon)) {
      s.queue = s.queue.filter((q) => q.ev !== 'reveal');
      s.phaseEnd = Math.min(s.phaseEnd, this.now + VOTE_GRACE);
      this.at(s.phaseEnd, this.inPhase({ ev: 'reveal', soon: true })); this.touch();
    }
  }

  // ---------- the clock ----------
  tick() {
    this.run(() => {
      for (let guard = 0; guard < 500; guard++) {
        this.s.queue.sort((a, b) => a.at - b.at);
        const q = this.s.queue[0];
        if (!q || q.at > this.now) break;
        this.s.queue.shift();
        if (q.phase != null && q.phase !== this.s.phaseId) continue;
        this.event(q);
      }
    });
  }

  event(q) {
    const s = this.s, p = q.pid ? this.p(q.pid) : null;
    switch (q.ev) {
      case 'start': return this.startRound();
      case 'night': return this.startNight();
      case 'open': case 'mid': case 'act': case 'close': case 'shut': return this.nightEvent(q);
      case 'dawn': return this.startDay();
      case 'vote': return this.startVote();
      case 'reveal': return this.startReveal();
      case 'results': return this.startResults();
      case 'gone': if (p && !p.on && p.conn === q.conn && !this.inRound(q.pid)) this.remove(q.pid, `${p.name} left.`); return;
      case 'host': if (p && !p.on && p.conn === q.conn && this.isHost(q.pid)) this.passHost(); return;
      case 'empty': if (!this.online().length) this.io.ended(); return;
      case 'botready': if (p && s.phase === 'lobby') { p.ready = true; this.checkReady(); this.touch(); } return;
      case 'botok': if (p) { p.ok = true; this.touch(); this.checkAllDone(); } return;
      case 'botact': {
        const t = s.round?.turns[q.pid];
        if (s.step !== q.step || !t || !!t.second !== q.half) return;
        const a = botAct(s.round, q.pid, this.io.rand);
        if (a) play(s.round, q.pid, a);
        if (t.kind === 'seer' && !t.done && t.picks.length === 1) { const b = botAct(s.round, q.pid, this.io.rand); if (b) play(s.round, q.pid, b); }
        return;
      }
      case 'botsay': {
        if (!s.round?.seats.includes(q.pid) || !p) return;
        const c = botClaim(s.round, q.pid, (id) => this.name(id), this.io.rand);
        s.said[q.pid] = { role: c.role, fact: c.fact || null };
        if (s.round.deck.includes(c.role)) (s.claims[q.pid] ||= {})[q.pid] = c.role;
        this.say(q.pid, c.text); this.touch();
        return;
      }
      case 'botvote': if (s.round && p && !castVote(s.round, q.pid, botVote(s.round, q.pid, s.said, this.io.rand))) { p.ok = true; this.touch(); this.checkAllDone(); } return;
      default:
    }
  }

  // ---------- messages from players ----------
  receive(pid, m) {
    if (!this.p(pid) || !m || typeof m !== 'object') return;
    // These two pass straight through: they change nothing, so there is nothing to save.
    if (m.t === 'sync') { this.io.send(pid, { t: 'sync', c: m.c, s: this.now }); return; }
    if (m.t === 'rtc') { if (this.p(m.to)?.on && JSON.stringify(m.data || null).length < 24000) this.io.send(m.to, { t: 'rtc', from: pid, data: m.data }); return; }
    this.run(() => {
      const why = this.handle(pid, m);
      if (typeof why === 'string') this.tell(pid, why);
    });
  }

  handle(pid, m) {
    const s = this.s, p = this.p(pid), host = this.isHost(pid), r = s.round;
    switch (m.t) {
      case 'profile': if (s.phase !== 'lobby' && s.phase !== 'results') return 'You can change that back in the lobby.'; this.setProfile(pid, m.profile); return null;
      case 'leave': this.remove(pid, `${p.name} left.`); this.io.drop(pid, 'left'); return null;

      case 'chat': {
        const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
        if (!text) return null;
        if (s.phase === 'night') return 'No talking until morning.';
        const now = this.now; p.talk = (p.talk || []).filter((t) => now - t < 6000);
        if (p.talk.length >= 6) return 'Slow down a little.';
        p.talk.push(now); this.say(pid, text); return null;
      }
      case 'emote': {
        if (!EMOTES.some((e) => e.id === m.id)) return null;
        if (s.phase !== 'lobby' && s.phase !== 'results') return null;
        if (this.now - (p.emoted || 0) < 900) return null;
        p.emoted = this.now; this.toAll({ t: 'emote', pid, id: m.id, seed: Math.floor(this.io.rand() * 1e6) }); return null;
      }
      case 'voice': p.voice = { on: !!m.on, muted: !!m.muted }; this.touch(); return null;

      case 'ready':
        if (s.phase !== 'lobby' || !p.seated) return null;
        p.ready = !!m.on; this.touch(); this.checkReady();
        if (p.ready && !s.startAt && this.seated().every((id) => this.p(id).ready)) { const b = this.blockers(); if (b.length) return b[0]; }
        return null;

      case 'ok': // "I've seen my card", "ready to vote", "ready for another round"
        if (!['deal', 'day', 'results'].includes(s.phase)) return null;
        if (s.phase !== 'results' && !r.seats.includes(pid)) return null;
        p.ok = m.on !== false; this.touch(); this.checkAllDone(); return null;

      case 'act': {
        if (s.phase !== 'night' || !s.step || !s.awake.includes(pid)) return 'It isn’t your turn.';
        const why = play(r, pid, m.act); this.touch(pid); return why;
      }
      case 'claim': {
        if (s.phase !== 'day' && s.phase !== 'vote') return null;
        if (!r.seats.includes(pid) || !r.seats.includes(m.pid)) return null;
        const c = (s.claims[m.pid] ||= {});
        if (m.role && r.deck.includes(m.role)) c[pid] = m.role; else delete c[pid];
        this.touch(); return null;
      }
      case 'vote': {
        if (s.phase !== 'vote') return null;
        const why = castVote(r, pid, m.pid); if (why) return why;
        p.ok = true; this.touch(); this.checkAllDone(); return null;
      }
      case 'skip': this.skipAhead(pid); return null;
      default:
    }
    if (!host) return null;

    // ---------- host only ----------
    switch (m.t) {
      case 'settings': return this.changeSettings(m.set || {});
      case 'start': {
        if (s.phase !== 'lobby') return null;
        const b = this.blockers(); if (b.length) return b[0];
        if (!s.startAt) this.beginCountdown(true); else s.forced = true;
        return null;
      }
      case 'cancel': for (const id of this.people()) this.p(id).ready = false; this.cancelStart(); this.touch(); return null;
      case 'callvote': if (s.phase === 'day') this.startVote(); return null;
      case 'tolobby': if (s.phase !== 'lobby') this.toLobby(s.phase === 'results' ? null : 'The host stopped the round.'); return null;
      case 'lock': s.locked = !!m.on; this.touch(); return null;
      case 'makehost': if (this.p(m.pid)?.on && !this.p(m.pid).bot && m.pid !== pid) { s.host = m.pid; this.note(`${this.name(m.pid)} is now the host.`); this.touch(); } return null;
      case 'kick': {
        const q = this.p(m.pid); if (!q || m.pid === pid) return null;
        if (q.bot) { if (s.phase !== 'lobby') return 'You can do that back in the lobby.'; this.remove(m.pid); return null; }
        s.banned.push(q.secret); this.io.send(m.pid, { t: 'bye', why: 'The host removed you from this server.' });
        this.remove(m.pid, `${q.name} was removed.`); this.io.drop(m.pid, 'removed'); return null;
      }
      case 'addbot': return s.phase === 'lobby' ? this.addBot() : null;
      case 'removebot': { const b = this.bots().at(-1); if (s.phase === 'lobby' && b) this.remove(b); return null; }
      default: return null;
    }
  }

  changeSettings(set) {
    const s = this.s, st = s.settings;
    if (s.phase !== 'lobby') return 'You can change the settings back in the lobby.';
    if (Object.hasOwn(TABLES, set.table ?? '')) st.table = set.table;
    if ('pairs' in set) st.pairs = set.pairs === true || set.pairs === 'true';
    if ('roleSeconds' in set) st.roleSeconds = clamp(set.roleSeconds, 6, 30);
    if ('dayMinutes' in set) st.dayMinutes = clamp(set.dayMinutes, 1, 15, 0.5);
    if ('voteSeconds' in set) st.voteSeconds = clamp(set.voteSeconds, 10, 60, 5);
    if (VOICES.some((v) => v.id === set.voice)) st.voice = set.voice;
    if ('speed' in set) st.speed = clamp(set.speed * 100, 70, 140, 5) / 100;
    if ('pitch' in set) st.pitch = clamp(set.pitch * 100, 60, 150, 5) / 100;
    if (Object.hasOwn(BOT_SPEEDS, set.botSpeed ?? '')) st.botSpeed = set.botSpeed;
    if (s.practice && (set.playAs === 'random' || Object.hasOwn(ROLES, set.playAs ?? ''))) st.playAs = set.playAs;
    if (set.deckMode === 'suggested') { st.deckMode = 'suggested'; this.refreshDeck(); }
    if (Array.isArray(set.deck)) {
      const clean = set.deck.filter((x) => ROLE_IDS.includes(x)).slice(0, MAX_PLAYERS + 3), seen = {};
      st.deck = sortDeck(clean.filter((x) => (seen[x] = (seen[x] || 0) + 1) <= ROLES[x].max)); st.deckMode = 'custom';
    }
    this.touch(); this.checkReady();
    return null;
  }

  // ---------- what one player may see ----------
  view(pid) {
    const s = this.s, r = s.round, me = this.p(pid), open = s.phase === 'reveal' || s.phase === 'results';
    const v = {
      now: this.now, code: s.code, practice: s.practice, phase: s.phase, phaseId: s.phaseId, phaseAt: s.phaseAt, phaseEnd: s.phaseEnd,
      host: s.host, locked: s.locked, startAt: s.startAt, roundNo: s.roundNo, settings: { ...s.settings, deck: [...s.settings.deck] },
      players: s.order.map((id) => { const p = this.p(id); return { id, name: p.name, look: p.look, pic: p.pic, bot: p.bot, on: p.on, ready: p.ready, ok: p.ok, seated: p.seated, score: p.score, voice: p.voice, host: id === s.host }; }),
      me: { id: pid, seated: !!me?.seated },
      round: null,
    };
    if (r && s.phase !== 'lobby') {
      const playing = r.seats.includes(pid);
      v.round = { id: r.id, seats: r.seats, deck: r.deck, names: Object.fromEntries(r.seats.map((id) => [id, this.name(id)])), night: s.phase === 'night' ? s.night : null, claims: s.phase === 'deal' || s.phase === 'night' ? {} : s.claims, result: open ? r.result : null };
      v.me.playing = playing;
      if (playing) {
        v.me.role = r.dealt[pid]; v.me.know = r.know[pid]; v.me.vote = r.votes[pid] || null;
        if (s.phase === 'night' && s.awake.includes(pid)) v.me.turn = r.turns[pid] || null;
      }
    }
    return v;
  }
}
