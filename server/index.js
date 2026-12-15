// The Cloudflare side of the game: one GameRoom per server that players start,
// plus a Vault that keeps narrator recordings and saved profiles.

import { Room, freshState, watchForEmpty } from '../docs/shared/room.js';
import { LINES, VOICES } from '../docs/shared/narration.js';
import { cleanName } from '../docs/shared/names.js';
import { cleanLook } from '../docs/shared/looks.js';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ23456789'; // no vowels, so codes never spell anything; no 0, 1, I or O
const CODE = /^[BCDFGHJKLMNPQRSTVWXZ2-9]{5}$/;
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const randomCode = (n) => Array.from({ length: n }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('');
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

function allowedOrigin(request, env) {
  const list = String(env.ALLOWED_ORIGINS || '*').split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean);
  if (list.includes('*')) return '*';
  const from = request.headers.get('origin') || '';
  return list.includes(from) ? from : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '') || '/';
    if (path === '/') return new Response('The game server is running.\n\nCopy this page’s address into docs/config.js as SERVER_URL, and your website can use it.\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    const origin = allowedOrigin(request, env);
    if (!origin) return json({ error: 'This server only answers its own website.' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    let res;
    try { res = await route(request, env, path); } catch (e) { console.error(e); res = json({ error: 'The server ran into a problem. Try again.' }, 500); }
    if (res.status === 101) return res;
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors(origin))) out.headers.set(k, v);
    return out;
  },
};
const cors = (origin) => ({ 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, PUT, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' });

async function route(request, env, path) {
  const [, area, a, b] = path.split('/');
  const roomFor = (code) => env.ROOMS.get(env.ROOMS.idFromName(code));

  if (area === 'rooms' && !a && request.method === 'POST') {
    for (let i = 0; i < 6; i++) {
      const code = randomCode(5), res = await roomFor(code).fetch('https://room/create?code=' + code, { method: 'POST' });
      if (res.ok) return json({ code });
    }
    return json({ error: 'Couldn’t start a server. Try again.' }, 503);
  }
  if (area === 'rooms' && a) {
    const code = a.toUpperCase();
    if (!CODE.test(code)) return json({ error: 'That isn’t a server code.' }, 404);
    if (b === 'ws') {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json({ error: 'Expected a live connection.' }, 426);
      return roomFor(code).fetch(request);
    }
    return roomFor(code).fetch('https://room/status');
  }

  if (area === 'voice' && a && b) {
    if (a === 'device' || !VOICES.some((v) => v.id === a) || !Object.hasOwn(LINES, b)) return json({ error: 'No such line.' }, 404);
    return env.VAULT.get(env.VAULT.idFromName('voice:' + a)).fetch(`https://vault/voice/${a}/${b}`);
  }

  if (area === 'profiles') {
    if (!a && request.method === 'POST') {
      const code = `${pick(WORDS)}-${pick(WORDS)}-${randomCode(5)}`;
      const res = await saveProfile(request, env, code);
      return res.ok ? json({ code }) : res;
    }
    const key = String(a || '').toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (key.length < 10 || key.length > 40) return json({ error: 'That isn’t a recovery code.' }, 404);
    if (request.method === 'PUT') return saveProfile(request, env, key, true);
    return env.VAULT.get(env.VAULT.idFromName('profile:' + key)).fetch('https://vault/profile');
  }
  return json({ error: 'Nothing here.' }, 404);
}

const WORDS = ['TURNIP', 'GOBLET', 'BADGER', 'CANDLE', 'PIGEON', 'THISTLE', 'KETTLE', 'ANVIL', 'BARREL', 'CABBAGE', 'CASTLE', 'CLOAK', 'DAGGER', 'DRAGON', 'FALCON', 'FIDDLE', 'GOOSE', 'HAMMER', 'HELMET', 'HERMIT', 'JESTER', 'LANTERN', 'MEADOW', 'MUTTON', 'ONION', 'PARSNIP', 'PICKLE', 'PUDDLE', 'RADISH', 'RAVEN', 'SADDLE', 'SHIELD', 'SPOON', 'SWORD', 'TANKARD', 'TOWER', 'TRUMPET', 'WAGON', 'WARLOCK', 'WHISTLE'];
const pick = (list) => list[Math.floor(random() * list.length)];

async function saveProfile(request, env, code, mustExist = false) {
  const text = await request.text();
  if (text.length > 90000) return json({ error: 'That picture is too large.' }, 413);
  let raw; try { raw = JSON.parse(text); } catch { return json({ error: 'That didn’t look like a profile.' }, 400); }
  const pic = typeof raw?.pic === 'string' && raw.pic.length <= 60000 && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(raw.pic) ? raw.pic : null;
  const profile = { name: cleanName(raw?.name), look: cleanLook(raw?.look), pic };
  if (!profile.name) return json({ error: 'The profile needs a name.' }, 400);
  return env.VAULT.get(env.VAULT.idFromName('profile:' + code)).fetch('https://vault/profile' + (mustExist ? '?update=1' : ''), { method: 'PUT', body: JSON.stringify(profile) });
}

// ------------------------------------------------------------------------------------------------

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.room = null; this.pics = new Map(); this.timer = null; this.alarmAt = null; this.ice = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // keeps connections alive without waking the room
    ctx.blockConcurrencyWhile(async () => {
      const state = await ctx.storage.get('room');
      if (!state) return;
      for (const [k, v] of await ctx.storage.list({ prefix: 'pic:' })) this.pics.set(k.slice(4), v);
      this.open(state);
      // After a restart, anyone whose connection didn't survive is marked as away. They reconnect by themselves.
      const live = new Set(this.ctx.getWebSockets().map((ws) => ws.deserializeAttachment()?.pid).filter(Boolean));
      for (const id of this.room.online()) if (!live.has(id)) this.room.offline(id);
      this.arm();
    });
  }

  open(state) {
    this.room = new Room({
      now: () => Date.now(), rand: random,
      send: (pid, msg) => { const data = JSON.stringify(msg); for (const ws of this.socketsOf(pid)) { try { ws.send(data); } catch { /* it is closing */ } } },
      drop: (pid, why) => { for (const ws of this.socketsOf(pid)) close(ws, 4000, why); },
      changed: (room) => { this.ctx.storage.put('room', room.s); this.arm(); },
      avatar: (pid, v) => {
        if (v === undefined) return this.pics.get(pid) || null;
        if (v === null) { this.pics.delete(pid); this.ctx.storage.delete('pic:' + pid); } else { this.pics.set(pid, v); this.ctx.storage.put('pic:' + pid, v); }
        return null;
      },
      ended: () => { this.closing = true; },
    }, state);
  }
  socketsOf(pid) { return this.ctx.getWebSockets().filter((ws) => ws.deserializeAttachment()?.pid === pid); }

  /** Wakes the room for its next event. Short waits use a precise timer, with an alarm behind it in case of a restart. */
  arm() {
    if (this.closing) { this.shut(); return; }
    const at = this.room?.nextWake() ?? null, s = this.room?.s;
    clearTimeout(this.timer); this.timer = null;
    if (at == null) { if (this.alarmAt != null) { this.alarmAt = null; this.ctx.storage.deleteAlarm(); } return; }
    const wait = Math.max(0, at - Date.now()), exact = wait < 20000 || ['deal', 'night', 'vote', 'reveal'].includes(s.phase);
    if (exact) this.timer = setTimeout(() => this.room?.tick(), wait);
    const alarm = exact ? at + 2000 : at;
    if (alarm !== this.alarmAt) { this.alarmAt = alarm; this.ctx.storage.setAlarm(alarm); }
  }
  alarm() { this.alarmAt = null; this.room?.tick(); }

  shut() {
    clearTimeout(this.timer); this.closing = false; this.room = null; this.alarmAt = null; this.pics.clear();
    this.ctx.storage.deleteAlarm(); this.ctx.storage.deleteAll();
    for (const ws of this.ctx.getWebSockets()) close(ws, 4004, 'closed');
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/create') {
      if (this.room) return json({ error: 'taken' }, 409);
      this.open(freshState(url.searchParams.get('code'))); watchForEmpty(this.room);
      return json({ ok: true });
    }
    if (url.pathname === '/status') {
      if (!this.room) return json({ error: 'There’s no server with that code. It may have closed.' }, 404);
      const s = this.room.s;
      return json({ code: s.code, players: this.room.seated().length, locked: s.locked, playing: s.phase !== 'lobby', host: s.host ? this.room.name(s.host) : null });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    if (!this.room) { server.send(JSON.stringify({ t: 'bye', error: 'missing', why: 'There’s no server with that code. It may have closed.' })); close(server, 4004, 'missing'); }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, data) {
    if (!this.room) { close(ws, 4004, 'closed'); return; }
    if (typeof data !== 'string' || data.length > 100000) return;
    // A generous speed limit. Normal play never gets near it.
    const now = Date.now(); if (!ws.rate || now - ws.rate.at > 5000) ws.rate = { at: now, n: 0 };
    if (++ws.rate.n > 500) return;
    let m; try { m = JSON.parse(data); } catch { return; }
    const who = ws.deserializeAttachment();
    if (who?.pid) { this.room.receive(who.pid, m); return; }
    if (m?.t !== 'hello') return;

    const res = this.room.join(m);
    if (res.error) { ws.send(JSON.stringify({ t: 'bye', error: res.error, why: res.message })); if (res.error !== 'duplicate') close(ws, 4003, res.error); return; }
    for (const old of this.socketsOf(res.pid)) close(old, 4001, 'replaced');
    ws.serializeAttachment({ pid: res.pid, conn: this.room.p(res.pid).conn });
    ws.send(JSON.stringify(this.room.welcome(res.pid)));
    this.iceServers().then((servers) => { try { ws.send(JSON.stringify({ t: 'ice', servers })); } catch { /* already gone */ } });
  }
  webSocketClose(ws, code) { this.gone(ws); close(ws, code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code) ? code : 1000); }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { const who = ws.deserializeAttachment(); if (who?.pid) this.room?.offline(who.pid, who.conn); }

  /**
   * Voice chat goes straight from player to player. Cloudflare's free address lookup (STUN) is always there;
   * if TURN_KEY_ID and TURN_KEY_API_TOKEN are set, players behind strict networks also get a relay.
   */
  async iceServers() {
    const basic = [{ urls: ['stun:stun.cloudflare.com:3478'] }];
    if (!this.env.TURN_KEY_ID || !this.env.TURN_KEY_API_TOKEN) return basic;
    if (this.ice && this.ice.until > Date.now()) return this.ice.servers;
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${this.env.TURN_KEY_ID}/credentials/generate-ice-servers`, { method: 'POST', headers: { authorization: `Bearer ${this.env.TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }) });
      if (!r.ok) throw new Error('relay answered ' + r.status);
      const servers = [].concat((await r.json()).iceServers).map((s) => ({ ...s, urls: [].concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) })); // browsers block port 53
      this.ice = { servers, until: Date.now() + 12 * 3600e3 };
      return servers;
    } catch (e) { console.error('Voice relay unavailable:', e); return basic; }
  }
}
function close(ws, code, why) { try { ws.close(code, why); } catch { /* already closed */ } }

// ------------------------------------------------------------------------------------------------

export class Vault {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; this.busy = new Map(); }

  async fetch(request) {
    const url = new URL(request.url), [, area, voice, line] = url.pathname.split('/');
    if (area === 'voice') {
      const audio = await this.recording(voice, line);
      if (!audio) return json({ error: 'This voice isn’t available right now.' }, 503);
      return new Response(audio, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=2592000' } });
    }
    if (request.method === 'PUT') {
      if (url.searchParams.get('update') && !(await this.ctx.storage.get('profile'))) return json({ error: 'No profile with that code.' }, 404);
      await this.ctx.storage.put('profile', { ...(await request.json()), saved: Date.now() });
      return json({ ok: true });
    }
    const p = await this.ctx.storage.get('profile');
    return p ? json({ name: p.name, look: p.look, pic: p.pic }) : json({ error: 'No profile with that code.' }, 404);
  }

  /** Each line is recorded once. Changing its wording makes a new recording. */
  async recording(voice, line) {
    const text = LINES[line].replaceAll('Doppelgänger', 'Doppelganger'), key = `${line}:${text.length}:${[...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7)}`;
    const kept = await this.ctx.storage.get(key);
    if (kept) return kept;
    if (!this.env.AI) return null;
    if (!this.busy.has(key)) {
      this.busy.set(key, (async () => {
        try {
          const r = await this.env.AI.run('@cf/deepgram/aura-1', { text, speaker: voice, encoding: 'mp3' }, { returnRawResponse: true });
          if (!r.ok) throw new Error('the voice model answered ' + r.status);
          const audio = await r.arrayBuffer();
          if (audio.byteLength < 500) throw new Error('the recording was empty');
          await this.ctx.storage.put(key, audio);
          return audio;
        } catch (e) { console.error('Narrator:', e); return null; } finally { this.busy.delete(key); }
      })());
    }
    return this.busy.get(key);
  }
}
