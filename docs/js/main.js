// Ties everything together: the room's messages come in, and the right scene, sounds and screens come out.

import { Stage, averageLight } from './scene/stage.js';
import { LobbyView } from './scene/lobby.js';
import { TableView, SEAT_COLORS } from './scene/table.js';
import { prepareAvatars } from './scene/avatar.js';
import { makeCardTextures, cardTextures } from './scene/cards.js';
import { portrait, shrinkPicture } from './scene/portrait.js';
import { Sound } from './audio.js';
import { Narrator } from './narrator.js';
import { Voice } from './voice.js';
import { OnlineLink, LocalLink, api } from './net.js';
import { html, raw, morph, icon, mmss, restBox } from './ui/dom.js';
import { Rose } from './ui/rose.js';
import { Pairs } from './ui/pairs.js';
import * as S from './ui/screens.js';
import { logText, CENTER, the } from './ui/words.js';
import { emblem } from './art.js';
import { VOICES, LINES, revealTimes, winLine } from '../shared/narration.js';
import { ROLES } from '../shared/roles.js';
import { LOOK, PRESETS, EMOTES, cleanLook, randomLook } from '../shared/looks.js';
import { goofyName, cleanName } from '../shared/names.js';

const $ = (s, el = document) => el.querySelector(s), later = (ms) => new Promise((r) => setTimeout(r, ms));
const keep = { // remembers things in this browser, and shrugs if it isn't allowed to
  get(k, d = null) { try { const v = localStorage.getItem('wolf.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { if (v == null) localStorage.removeItem('wolf.' + k); else localStorage.setItem('wolf.' + k, JSON.stringify(v)); } catch { /* private window */ } },
  tab(k, make) { try { let v = sessionStorage.getItem('wolf.' + k); if (!v && make) sessionStorage.setItem('wolf.' + k, (v = make())); return v; } catch { return (this[k] ||= make?.()); } },
  note(k, v) { try { if (v == null) sessionStorage.removeItem('wolf.' + k); else sessionStorage.setItem('wolf.' + k, v); } catch { /* fine without it */ } },
};
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !['range', 'checkbox'].includes(document.activeElement.type);

/** Tells one turn from the next. The Doppelgänger's second half counts as a turn of its own. */
const turnKey = (t) => (t ? t.step + (t.second ? ' again' : '') : null);

class App {
  constructor() {
    const g = window.GAME || {}; this.server = String(g.SERVER_URL || '').trim().replace(/\/+$/, ''); this.title = g.TITLE || 'Wolf at the Table'; document.title = this.title;
    this.profile = keep.get('profile'); if (this.profile) this.profile.look = cleanLook(this.profile.look); this.prefs = { levels: {}, hold: false, narrator: true, ...keep.get('prefs', {}) };
    this.screen = 'loading'; this.progress = 0; this.panel = null; this.tab = 'cards'; this.v = null; this.chat = []; this.pics = {}; this.local = {}; this.codeText = ''; this.sel = []; this.bubbles = new Map(); this.cues = []; this.sceneNo = 0; this.spoken = new Set(); this.tags = new Map(); this.safeKey = '';
    this.sound = new Sound(this.prefs.levels); this.prefs.levels = this.sound.levels; this.narrator = new Narrator(this.sound, this.server); this.narrator.on = this.sound.aloud = this.prefs.narrator;
    this.voice = new Voice({ sound: this.sound, send: (to, data) => this.send({ t: 'rtc', to, data }), changed: () => { this.render(); this.tellVoice(); } }); this.voice.hold = !!this.prefs.hold; this.voice.onLoud = (who) => { for (const [k, t] of this.tags) $('.nameplate', t.el)?.classList.toggle('loud', who.has(k.slice(2)) || who.has(k)); if (this.v?.phase === 'day') for (const id of who) this.table.speak(id); };
    this.clock = () => this.link?.clock() ?? Date.now();
  }

  // ---------- starting up ----------
  async boot() {
    this.render(); this.listen();
    try {
      this.stage = new Stage($('#stage'));
      const files = [prepareAvatars('assets/characters.glb', (e) => { this.progress = Math.max(this.progress, 0.1 + 0.6 * (e.total ? e.loaded / e.total : Math.min(1, e.loaded / 1.2e6))); this.render(); }), makeCardTextures().then(() => { this.progress += 0.15; this.render(); })]; await Promise.all(files);
    } catch (e) { console.error(e); this.loadError = this.stage ? 'Some files didn’t load. Check your connection and try again.' : 'This browser couldn’t start 3D graphics. Update it, or turn on hardware acceleration.'; this.render(); return; }
    this.progress = 1; this.render(); this.lobby = new LobbyView(); this.table = new TableView(); this.table.clock = this.clock; this.table.sounds = (n, o) => this.sound.play(n, o); this.lobby.onLabels = this.table.onLabels = () => this.placeTags(); this.table.onMarks = () => this.drawTags();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) this.lobby.glide.sway = this.table.glide.sway = 0;
    this.stage.fogLevel = 1; this.stage.show(this.lobby); this.stage.ticks.add((dt) => this.tick(dt)); setInterval(() => this.clocks(), 200);
    this.pending = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || null;
    if (!this.profile) this.dress(); else if (this.pending && this.server) this.join(this.pending); else this.goHome();
    if (!this.v) this.sound.ambience('village'); await later(120); if (!this.v) this.stage.fog(0, 1.6); // once in a room, the round decides about the fog
  }
  portrait(look) { return portrait(this.stage.renderer, look); }
  faceOf(p) { return (p.pic && this.pics[p.id]) || this.portrait(p.look); }
  presetOf(look) { const k = JSON.stringify(cleanLook(look)); return PRESETS.find((p) => JSON.stringify(cleanLook(p.look)) === k)?.id; }
  /** Small pictures of the cards, for the matching game. */
  smallPic(k) { this.smallPics ||= {}; if (!this.smallPics[k]) { const t = cardTextures(), c = Object.assign(document.createElement('canvas'), { width: 240, height: 344 }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage((k === 'back' ? t.back : t.face[k]).image, 0, 0, 240, 344); this.smallPics[k] = c.toDataURL('image/webp', 0.9); } return this.smallPics[k]; }
  cardPic(r) { this.cardPics ||= {}; return (this.cardPics[r] ||= cardTextures().face[r].image.toDataURL('image/webp', 0.85)); }
  colorOf(id) { return this.table?.seatColor?.get(id) || SEAT_COLORS[Math.max(0, this.v?.players.findIndex((p) => p.id === id) ?? 0) % 10]; }
  inviteLink(code = this.v?.code) { return `${location.origin}${location.pathname}?room=${code}`; }
  save() { keep.set('profile', this.profile); }
  notify(text, ms = 4200) { const n = document.createElement('div'); n.className = 'notice'; n.textContent = text; const box = $('#notices'); box.append(n); while (box.children.length > 3) box.firstChild.remove(); setTimeout(() => n.remove(), ms); }

  goHome(error = '') { this.screen = 'home'; this.panel = null; this.homeError = error; this.busy = null; this.lobby.showSolo(this.profile.look, this.formSafe()); this.render(); }
  dress() { this.draft = this.profile ? { name: this.profile.name, look: { ...this.profile.look }, pic: this.profile.pic } : { name: goofyName(), look: { ...PRESETS[Math.floor(Math.random() * 4)].look }, pic: null }; this.formError = ''; this.panel = null; this.dressing = true; if (!this.v) this.screen = 'dress'; this.showDraft(); this.render(); }
  showDraft() { if (this.v) this.lobby.showAll(this.seated().map((p) => (p.id === this.v.me.id ? { ...p, look: this.draft.look } : p)), this.v.me.id, this.formSafe(), true); else this.lobby.showSolo(this.draft.look, this.formSafe()); }
  seated() { return this.v.players.filter((p) => p.seated); }

  // ---------- joining and leaving ----------
  identity() { const base = keep.get('me') || (() => { const s = secret(); keep.set('me', s); return s; })(); return this.second ? (base.slice(0, 30) + keep.tab('second', secret)).slice(0, 72) : base; }
  hello() { const p = this.profile; return { secret: this.identity(), tab: keep.tab('tab', secret), profile: { name: p.name, look: p.look, pic: p.pic || null } }; }
  async startServer() { this.busy = 'start'; this.homeError = ''; this.render(); try { const { code } = await api(this.server, '/rooms', { method: 'POST' }); this.busy = null; this.justMade = true; this.join(code); } catch (e) { this.busy = null; this.goHome(e.message); } }
  async tryCode(code) { this.busy = 'join'; this.homeError = ''; this.render(); try { const r = await api(this.server, '/rooms/' + code); this.busy = null; if (r.locked) return this.goHome('The host has locked that server.'); this.join(code); } catch (e) { this.goHome(e.status === 404 ? 'There’s no server with that code. Check it with your host.' : e.message); } }
  join(code) { this.second = keep.tab('secondFor') === code; this.waitFor(`Joining ${code}`, 'Walking over to the square.', [['cancelwait', 'Cancel', 'quiet']]); this.attach(new OnlineLink({ server: this.server, code, hello: () => this.hello() })); }
  practice() { this.sound.unlock(); this.attach(new LocalLink({ hello: () => this.hello(), bots: 4 })); }
  waitFor(title, text, buttons) { this.screen = 'wait'; this.wait = { title, text, buttons }; this.render(); }
  attach(link) { this.link?.close(false); this.link = link; this.v = null; link.on('message', (m) => this.hear(m)).on('refused', (m) => this.refused(m)).on('down', () => { const b = $('#link'); b.textContent = 'Connection lost. Getting you back to your seat.'; b.hidden = false; }).on('up', () => { $('#link').hidden = true; }); }
  refused(m) {
    $('#link').hidden = true; const why = m.why || 'The connection closed.';
    if (m.error === 'duplicate') return this.waitFor('You’re already here', why, [['takeover', 'Play in this tab', 'amber'], ['asecond', 'Join as a second player', ''], ['cancelwait', 'Cancel', 'quiet']]);
    const code = this.link?.code; this.drop(false); if (m.error === 'replaced' || m.error === 'lost') { this.pending = code; return this.waitFor(m.error === 'lost' ? 'Connection lost' : 'Playing elsewhere', why, [['rejoin', m.error === 'lost' ? 'Try again' : 'Play here instead', 'amber'], ['cancelwait', 'Go to the start', 'quiet']]); }
    this.goHome(why);
  }
  drop(leave = true) { this.voice.leave(); this.narrator.stop(); this.sound.hushed = false; this.link?.close(leave); this.link = null; this.v = null; this.sceneNo++; this.cues = []; this.sel = []; this.panel = null; this.dressing = false; this.bubbles.clear(); this.lock?.release?.().catch(() => {}); this.lock = null; $('#link').hidden = true; history.replaceState(null, '', location.pathname); this.table.stopReplay(); this.sound.ambience('village'); this.endCards(); if (this.stage.view !== this.lobby) { this.clearHaze().then(() => this.stage.fog(1, 0.6)).then(() => { if (this.v) return; this.stage.show(this.lobby); this.stage.day = 0; this.stage.fog(0, 1); }); } }
  send(m) { this.link?.send(m); }
  async stayAwake() { try { this.lock ||= await navigator.wakeLock?.request('screen'); this.lock?.addEventListener('release', () => { this.lock = null; }); } catch { /* the phone may dim, that's all */ } }

  // ---------- what the room tells us ----------
  hear(m) {
    switch (m.t) {
      case 'welcome': { const again = !!this.v; this.pics = m.pics || {}; this.chat = m.chat || []; this.unread = false; this.dressing = false; this.screen = 'game'; this.voice.me = m.you; if (!this.link.local) history.replaceState(null, '', `?room=${m.v.code}`); this.stayAwake(); this.onView(m.v, true, again); if (this.justMade) { this.justMade = false; this.panel = 'invite'; this.render(); } if (this.voice.on) { this.tellVoice(); for (const id of [...this.voice.peers.keys()]) this.voice.drop(id); this.syncVoice(); } else if (!again && keep.tab('voice') === m.v.code) this.actions.voicejoin.call(this); // back after a reload
        if (!again && m.v.phase !== 'lobby' && this.sound.ctx?.state !== 'running') this.notify('Tap anywhere to turn the sound on.', 7000); break; }
      case 'view': this.onView(m.v, false); break;
      case 'chat': this.chat.push(m.m); if (this.chat.length > 80) this.chat.shift(); if (m.m.pid) { this.bubbles.set(m.m.pid, { text: m.m.text, until: performance.now() + 2600 + m.m.text.length * 52 }); this.table.speak(m.m.pid); if (m.m.pid !== this.v?.me.id) { this.sound.play('chat'); if (!this.chatOpen) this.unread = true; } } else this.sound.play(/arrived|back/.test(m.m.text) ? 'join' : 'leave', { v: 0.7 }); this.render(); this.scrollChat(); break;
      case 'pic': if (m.pic) this.pics[m.pid] = m.pic; else delete this.pics[m.pid]; this.render(); break;
      case 'emote': this.lobby.emote(m.pid, m.id, m.seed); this.sound.play(m.id === 'flop' ? 'whoosh' : 'click', { v: 0.7 }); if (m.id === 'flop') setTimeout(() => this.sound.play('thud', { v: 0.6 }), 1250); break;
      case 'notice': this.notify(m.text); break;
      case 'rtc': this.voice.receive(m.from, m.data); break;
      case 'ice': this.voice.setIce(m.servers); break;
      case 'bye': this.refused({ error: 'removed', ...m }); break;
      default:
    }
  }
  onView(v, fresh) {
    const old = this.v, moved = fresh || !old || old.phaseId !== v.phaseId; this.v = v;
    if (old && !fresh) { const was = old.players.find((p) => p.id === v.me.id), now = v.players.find((p) => p.id === v.me.id); if (v.phase === 'lobby' && was && now && was.ready !== now.ready) this.sound.play(now.ready ? 'ready' : 'unready'); if (v.startAt && !old.startAt) this.countSaid = null; }
    if (old && v.settings.table !== old.settings.table) this.sound.play('puff');
    if (moved) { this.enter(v, fresh); this.scrollChat(); } else this.follow(v); this.syncVoice(); this.render();
  }
  syncVoice() { if (!this.v || this.v.practice) return; const me = this.v.me.id; this.voice.setOpen(this.v.phase !== 'night'); this.voice.sync(me, this.v.players.filter((p) => !p.bot && p.on && p.voice.on && p.id !== me).map((p) => p.id)); }
  tellVoice() { const k = `${this.voice.on}|${this.voice.muted && !this.voice.hold}`; if (this.v && k !== this.voiceTold) { this.voiceTold = k; this.send({ t: 'voice', on: this.voice.on, muted: this.voice.muted && !this.voice.hold }); } }

  /** Something changed, but the phase is the same. */
  follow(v) {
    if (v.phase === 'lobby') { if (!this.dressing) this.lobby.showAll(this.seated(), v.me.id, this.safe || this.roomSafe()); else this.showDraft(); }
    else if (this.table.roundId === v.round?.id) { for (const p of v.players) this.table.away(p.id, !p.on); if (v.phase === 'night') this.wake(v); if (v.phase === 'day' || v.phase === 'vote') { this.table.claims(v.round.claims); if (v.phase === 'vote') this.aim(); } }
  }
  async ready(v, my) { // makes sure the table for this round is standing
    if (this.table.roundId !== v.round.id) { await this.stage.fog(1, 0.7); if (my !== this.sceneNo) return false; await this.table.setup(v); if (my !== this.sceneNo) return false; }
    if (this.stage.view !== this.table) { this.stage.show(this.table); this.table.frame(true); } return my === this.sceneNo;
  }

  // ---------- matching cards ----------
  startCards() { this.endCards(); const p = (this.pairs = new Pairs({ face: (r) => this.smallPic(r), back: this.smallPic('back') })); p.onTap = () => this.render(); }
  endCards() { this.pairs?.close(); this.pairs = null; }
  mountCards() { const box = $('[data-pairs]'); if (box && this.pairs && box.firstChild !== this.pairs.el) box.replaceChildren(this.pairs.el); }
  /** The fog has to be closed before anything behind it changes. */
  async clearHaze(seconds = 0.5) { if (this.stage.hazeLevel < 0.01) return; this.stage.haze(0, seconds); await later(seconds * 1000 + 30); }

  /** A new phase begins. */
  async enter(v, fresh) {
    const my = ++this.sceneNo, st = this.stage, T = this.table, place = v.settings.table; this.sel = []; this.cues = []; T.pick([]); T.aimables([]); this.cardOpen = false; this.sound.hushed = false;
    if (v.phase !== 'results') this.stopReplay(); if (v.phase !== 'lobby') { this.dressing = false; if (!['guide', 'sound', 'leave'].includes(this.panel)) this.panel = null; } if (v.phase !== 'night') { this.awake = false; this.rose = null; this.pairs?.show(false); if (st.hazeLevel > 0) { this.render(); await this.clearHaze(fresh ? 0 : 0.5); if (my !== this.sceneNo) return; } this.endCards(); }
    const say = (line, ms = 0) => this.narrator.say(line, v.settings, { ms });
    switch (v.phase) {
      case 'lobby': {
        this.peeking = false; this.stageName = ''; if (st.view !== this.lobby) { await st.fog(1, 0.9); if (my !== this.sceneNo) return; st.day = 0; st.show(this.lobby); }
        this.lobby.instant = fresh; this.lobby.showAll(this.seated(), v.me.id, this.roomSafe()); this.lobby.instant = false; this.sound.ambience('village'); st.fog(0, 1.3); break;
      }
      case 'deal': {
        this.peeking = false; this.stageName = ''; this.knowOpen = innerWidth > 760 && innerHeight > 520; this.tableOpen = false; this.narrator.prepare([...this.lines(v), 'dawn', 'vote', 'reveal', 'minute'], v.settings); await st.fog(1, fresh ? 0 : 1); if (my !== this.sceneNo) return; st.day = 0;
        await T.setup(v); if (my !== this.sceneNo) return; st.show(T); T.setDay(0.42, true); T.doze(false); this.sound.ambience(place); st.fog(0, 1.2); if (!fresh) { await T.deal(); if (my !== this.sceneNo) return; } say('deal');
        if (v.me.playing && !this.me()?.ok) { await T.peek(v.me.role); if (my !== this.sceneNo) return; this.peeking = true; this.render(); } break;
      }
      case 'night': {
        this.awake = false; this.slept = null; this.step = null; this.nightOver = false; this.spoken = new Set(); this.rose = new Rose(v.round.night); this.sound.ambience('night'); if (!fresh) this.sound.play('night'); this.sound.hushed = true; // from here on, nothing only one player would hear
        if (!(await this.ready(v, my))) return; if (this.peeking) { this.peeking = false; T.tuck(); } T.setDay(0); st.day = 0; if (v.settings.pairs) this.startCards(); this.render(); await st.fog(1, fresh ? 0 : 1.7); if (my !== this.sceneNo) return; T.setDay(0, true); T.doze(true);
        if (this.pairs) { this.draw(); this.mountCards(); this.pairs.measure(); if (!this.v.me.turn) this.pairs.show(true); st.tint({ cards: this.pairs.places(), card: (this.cardLight ||= averageLight(cardTextures().back.image)) }); st.haze(1, fresh ? 0 : 1.3); }
        this.wake(this.v, fresh); break;
      }
      case 'day': {
        if (!(await this.ready(v, my))) return; this.sound.play('morning'); if (st.fogLevel < 0.9) await st.fog(1, 0.7); if (my !== this.sceneNo) return; await this.sunrise(fresh ? 0 : 1.1); if (my !== this.sceneNo) return;
        T.showMarks({}); T.turnKey = null; T.then(() => T.settle({})); T.doze(false); T.setDay(0.5, true); T.setDay(1); T.claims(v.round.claims, true); this.sound.ambience(place); if (!fresh) say('dawn'); st.fog(0, 2.2); if (v.phaseEnd - this.clock() > 70000) this.cue(v.phaseEnd - 60000, () => say('minute')); break;
      }
      case 'vote': { if (!(await this.ready(v, my))) return; T.doze(false); T.setDay(1, fresh); T.claims(v.round.claims, true); if (!fresh) { this.sound.play('drum'); say('vote'); } st.fog(0, 0.8); this.aim(); break; }
      case 'reveal': {
        this.stageName = ''; if (!(await this.ready(v, my))) return; const res = v.round.result, t = revealTimes(res.shots.length > 0); T.setDay(1, fresh); T.claims(v.round.claims, true); this.render(); st.fog(0, 0.5); T.onStage = (s) => { this.stageName = s; if (s === 'win') this.ending(res); this.render(); }; T.reveal(res, v.phaseAt);
        this.cue(v.phaseAt + t.line, () => say('reveal', 1700)); this.cue(v.phaseAt + t.win + 500, () => say(winLine(res.outcome))); break;
      }
      case 'results': { if (!(await this.ready(v, my))) return; T.setDay(1, fresh); if (T.stageOf !== 'win' || fresh) T.finished(v.round.result); this.stageName = 'win'; st.fog(0, 0.8); break; }
      default:
    }
    this.render();
  }
  me() { return this.v?.players.find((p) => p.id === this.v.me.id); }
  lines(v) { const out = ['dusk']; for (const r of v.round?.deck || v.settings.deck) out.push(`${r}_open`, `${r}_close`); if (out.includes('doppelganger_open')) out.push('doppelganger_act', 'doppelinsomniac_open', 'doppelinsomniac_close'); return out.filter((l) => LINES[l]); }
  cue(at, fn) { if (at > this.clock() - 1500) this.cues.push({ at, fn }); }
  sunrise(s) { return new Promise((done) => { const from = this.stage.day; if (!s) { this.stage.day = 1; done(); return; } this.dawn = { t: 0, for: s, from, done }; }); }
  ending(res) { if (!this.v.me.playing) { this.sound.play('win'); return; } this.sound.play(res.winners.includes(this.v.me.id) ? 'win' : 'lose'); if (res.outcome.pack) setTimeout(() => this.sound.play('howl'), 1900); }

  // ---------- your turn at night ----------
  wake(v, fresh = false) {
    const t = v.me.turn, key = turnKey(t); if (this.rose == null) return;
    if (t && !this.awake && key !== this.slept) { const st = v.round.night.steps.find((s) => s.id === t.step); if (this.clock() > st.close + 1300) return; this.awake = true; this.wokeAt = performance.now(); this.cardOpen = false; this.sel = []; this.pairs?.show(false); this.stage.fog(0, 1.3); this.render(); }
    this.table.turn(v, fresh); if (!t) { this.slept = null; if (this.awake) this.sleep(); } this.sel = this.sel.filter((s) => this.options().includes(s)); this.aim();
  }
  sleep() { this.awake = false; this.slept = turnKey(this.v?.me.turn); this.pairs?.show(true); this.sel = []; this.table.pick([]); this.table.aimables([]); this.stage.fog(1, 1.1); this.render(); }
  /** Which cards or players can be picked right now. */
  options() {
    const v = this.v; if (!v?.round || !v.me.playing) return []; const others = v.round.seats.filter((id) => id !== v.me.id).map((id) => 'p:' + id), center = ['c:0', 'c:1', 'c:2'];
    if (v.phase === 'vote') return v.me.vote ? [] : others; const t = v.me.turn; if (v.phase !== 'night' || !this.awake || !t || t.done) return [];
    if (t.kind === 'seer') return t.picks.length ? center.filter((c) => !t.picks.includes(c)) : [...others, ...center]; return { player: others, pair: others, center }[t.targets] || [];
  }
  /** A thumb still busy with the matching cards must not press a button that has only just appeared. */
  justWoke() { return !!this.pairs && performance.now() - this.wokeAt < 500; }
  setNarrator(on) { this.prefs.narrator = this.narrator.on = this.sound.aloud = on; if (!on) this.narrator.stop(); this.sound.session(); keep.set('prefs', this.prefs); this.render(); }
  aim() { this.table.aimables(this.options()); this.table.pick(this.sel); }
  choose(slot) {
    if (!this.options().includes(slot)) return false; const t = this.v.me.turn, has = this.sel.includes(slot), max = this.v.phase === 'night' && (t.kind === 'troublemaker' ? 2 : t.kind === 'seer' && slot.startsWith('c:') ? 2 - t.picks.length : 1) || 1;
    if (has) this.sel = this.sel.filter((s) => s !== slot); else { if (t?.kind === 'seer') this.sel = this.sel.filter((s) => s[0] === slot[0]); this.sel = [...this.sel, slot].slice(-max); }
    this.sound.play('click'); this.aim(); this.render(); return true;
  }

  // ---------- replay ----------
  async startReplay() { const v = this.v, res = v.round.result; this.replaying = true; this.replayText = ''; this.render(); await this.table.replay(res, { speed: () => (this.replayFast ? 2 : 1), say: (e) => { this.replayText = logText(e, v, res); this.render(); } }); if (this.replaying) { this.replaying = false; if (this.v?.phase === 'results') this.table.finished(res); this.render(); } }
  stopReplay() { if (!this.replaying) return; this.replaying = false; this.table.stopReplay(); if (this.v?.phase === 'results') { this.table.showMarks({}); this.table.setDay(1); this.table.finished(this.v.round.result); } this.render(); }

  // ---------- every frame, and every moment ----------
  tick(dt) {
    const now = this.clock(); if (this.dawn) { const d = this.dawn; d.t += dt; const k = Math.min(1, d.t / d.for); this.stage.day = d.from + (1 - d.from) * k; if (k >= 1) { this.dawn = null; d.done(); } }
    while (this.cues.length && this.cues.some((c) => c.at <= now)) { const i = this.cues.findIndex((c) => c.at <= now), [c] = this.cues.splice(i, 1); if (now - c.at < 2500) c.fn(); }
    if (this.v?.phase === 'night' && this.rose) this.nightTick(now);
  }
  nightTick(now) {
    const v = this.v, n = v.round.night; if (n !== this.rose.night) this.rose.night = n, this.rose.petals.forEach((p, i) => { p.s = n.steps[i]; });
    const box = $('[data-rose]'); if (box && box.firstChild !== this.rose.el) box.replaceChildren(this.rose.el); this.mountCards(); const cur = this.rose.tick(now), over = now > n.steps.at(-1).to; if (cur?.id !== this.step?.id || over !== this.nightOver) { this.step = cur; this.nightOver = over; this.render(); }
    const t = v.me.turn; if (this.awake && t) { const st = n.steps.find((s) => s.id === t.step); if (st && now > st.close + 1500) this.sleep(); }
    const ol = $('[data-script]'); for (const l of n.lines) if (now >= l.at && !this.spoken.has(l.id)) { this.spoken.add(l.id); if (now - l.at < 2000) this.narrator.say(l.id, v.settings, { ms: l.ms }); this.line = l; if (ol) { const li = document.createElement('li'); li.innerHTML = LINES[l.id].split(' ').map((w) => `<i>${w}</i>`).join(' '); ol.append(li); while (ol.children.length > 3) ol.firstChild.remove(); [...ol.children].forEach((x, i, a) => { x.className = i === a.length - 1 ? 'now' : i === a.length - 2 ? 'old1' : 'old2'; }); } }
    if (this.line && ol?.lastChild) { const words = ol.lastChild.children, full = LINES[this.line.id].length, k = ((now - this.line.at) / this.line.ms) * full * 1.04; let c = 0; for (const w of words) { w.classList.toggle('said', c <= k); c += w.textContent.length + 1; } }
  }
  clocks() {
    const now = this.clock(); for (const el of document.querySelectorAll('[data-until]')) { const left = +el.dataset.until - now, t = mmss(left); if (el.textContent !== t) { el.textContent = t; const low = left < 10500; el.classList.toggle('low', low); if (left < 5600 && left > 0 && this.v?.phase === 'vote' && !this.v.me.vote) this.sound.play('tick'); } }
    for (const el of document.querySelectorAll('[data-ring]')) { const [a, b] = el.dataset.ring.split(':').map(Number); el.style.setProperty('--k', Math.max(0, Math.min(1, (b - now) / (b - a))).toFixed(3)); }
    const c = $('[data-count]'); if (c) { const n = Math.max(1, Math.ceil((+c.dataset.count - now) / 1000)); if (c.textContent !== String(n)) { c.textContent = n; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); this.sound.play('beat'); } }
    let gone = false; for (const [id, b] of this.bubbles) if (performance.now() > b.until) { this.bubbles.delete(id); gone = true; } if (gone) this.drawTags();
  }

  // ---------- drawing ----------
  render() { if (this.asked) return; this.asked = true; queueMicrotask(() => { this.asked = false; this.draw(); }); }
  draw() {
    let out; const v = this.v;
    if (this.screen === 'loading') out = S.loading(this); else if (this.screen === 'wait') out = S.waiting(this); else if (this.screen === 'dress' || (this.dressing && v?.phase === 'lobby')) out = S.dressing(this); else if (this.screen === 'home') out = S.home(this);
    else if (v) out = v.phase === 'lobby' ? S.lobby(this) : v.phase === 'deal' ? S.dealt(this) : v.phase === 'night' ? html`${S.night(this)}${S.turn(this)}` : v.phase === 'day' ? S.day(this) : v.phase === 'vote' ? S.vote(this) : v.phase === 'reveal' ? S.reveal(this) : S.results(this);
    const p = this.panel; if (p && this.screen !== 'loading') { const [k, id] = p.split(':'); const x = { settings: v?.phase === 'lobby' && v.host === v.me.id && S.settings, invite: v && S.invite, sound: S.sound, guide: S.guide, device: S.device, leave: v && S.leave, player: v && ((a) => S.player(a, id)), wheel: v?.phase === 'lobby' && S.wheel }[k]; if (x) out = html`${out}${x(this)}`; else this.panel = null; }
    morph($('#ui'), out); this.drawTags(); this.clocks(); this.measure();
    const open = this.panel; if (open !== this.lastPanel) { this.lastPanel = open; if (open && open !== 'wheel') $('.sheet .btn, .sheet button')?.focus({ preventScroll: true }); if (!open && this.opener?.isConnected) this.opener.focus({ preventScroll: true }); }
  }
  scrollChat() { setTimeout(() => { const l = $('[data-log]'); if (l) l.scrollTop = l.scrollHeight; }); }

  /** The part of the screen that panels and bars leave free. The camera frames everything inside it. */
  measure() {
    if (!this.stage || this.screen === 'loading') return; const s = this.screen === 'game' && !(this.dressing && this.v?.phase === 'lobby') ? this.roomSafe() : this.formSafe(), k = [s.l, s.t, s.r, s.b].map((x) => Math.round(x / 6)).join(); if (k === this.safeKey && this.safe) return; this.safeKey = k; this.safe = s;
    if (this.stage.view === this.lobby) { this.lobby.safe = s; if (this.lobby.people.size) this.lobby.frame(); } if (this.table.others) this.table.setSafe(s, this.stage.fogLevel > 0.97); else this.table.safe = s;
  }
  formSafe() { const w = innerWidth, h = innerHeight, f = restBox($('#ui .formbox')); if (!f || this.screen === 'wait') return { l: 20, t: 40, r: w - 20, b: h - 40 }; return f.right < w * 0.72 ? { l: f.right + 10, t: 40, r: w - 20, b: h - 40 } : { l: 20, t: 14, r: w - 20, b: Math.max(150, f.top - 12) }; }
  roomSafe() {
    const w = innerWidth, h = innerHeight, box = (q) => restBox($('#ui ' + q)), cards = this.v?.phase === 'night' && this.v.settings.pairs && box('.nightbar'), top = cards || box('.turnbar') || box('.top'), bot = [box('.bottom .mid'), box('.caption')].filter(Boolean).sort((a, b) => a.top - b.top)[0], small = w < 761 || h < 521, ph = this.v?.phase, crowd = this.crowd(), flat = small && w > h, fold = ph === 'results' && !flat && !this.replaying && $('#ui .results .handle')?.offsetHeight, side = (!small || (flat && ph === 'results')) && !fold && ['lobby', 'results', 'day', 'vote'].includes(ph) && box('.sheet:not(.short)'); this.barBottom = top?.bottom || 0; const t = ph === 'night' && !this.awake && !cards ? (small ? 142 : 152) : (top?.bottom || 60) + (ph === 'lobby' ? (crowd ? 58 : 50) : h < 521 ? (ph === 'night' ? 50 : 38) : ph === 'deal' ? 12 : ['day', 'vote', 'reveal', 'results'].includes(ph) && !this.replaying ? (crowd ? 80 : 72) : crowd || small ? 52 : 44); // room for the names above everyone's heads
    const b = cards ? h - (h < 521 ? 76 : w < 761 ? 146 : 108) : ph === 'night' && !this.awake ? h - 104 : ph === 'deal' ? h - 40 : fold ? box('.results').bottom - $('#ui .verdict').offsetHeight - fold - 34 : ph === 'results' && !small && !this.replaying && box('.chat') ? Math.min(bot.top - 26, box('.chat').top - 8) : (bot?.top || h) - (ph === 'lobby' ? 10 : h < 521 ? 14 : 26); const aside = !small && w > h && this.v && !this.v.me.playing && ['day', 'vote'].includes(ph) && box('.chat'); return { l: aside ? aside.right + 12 : small ? 6 : 24, t, r: side ? side.left - 14 : w - (small ? 6 : 24), b: Math.max(t + 120, b) };
  }

  // ---------- name tags ----------
  crowd() { const v = this.v; if (!v) return false; const n = v.phase === 'lobby' ? v.players.filter((p) => p.seated).length : v.round?.seats.length || 0; return n > (innerWidth / innerHeight < 0.95 ? 5 : 6); }
  tagList() {
    const v = this.v; if (!v || this.screen !== 'game' || (this.dressing && v.phase === 'lobby')) return []; if (v.phase === 'lobby') return this.stage.view === this.lobby ? this.seated().map((p) => p.id) : []; if (this.stage.view !== this.table || this.table.roundId !== v.round?.id || (v.phase === 'night' && !this.awake) || this.peeking) return [];
    return [...v.round.seats.map((id) => 'p:' + id), ...(v.phase === 'deal' ? [] : ['c:0', 'c:1', 'c:2'])];
  }
  drawTags() {
    const v = this.v, list = this.tagList(), want = new Set(list), can = new Set(this.options()), tall = innerWidth / innerHeight < 0.95, many = list.filter((k) => !k.startsWith('c:')).length, room = this.safe ? this.safe.r - this.safe.l : innerWidth, crowd = this.crowd(); const across = v?.phase === 'lobby' ? (tall ? (many <= 5 ? 2.2 : 2.7) : Math.min(many, 5)) : tall ? Math.min(2.9, many * 0.7) : Math.max(2.4, Math.min(4.6, many * 0.62)), width = Math.round(Math.min(crowd ? 196 : 270, Math.max(innerWidth < 761 ? 86 : 98, room / (across || 1) - 12))); document.documentElement.style.setProperty('--w', `${width}px`); const wrap = crowd || width < 240; $('#tags').classList.toggle('crowd', wrap); $('#tags').classList.toggle('slim', width < 150); for (const [k, t] of this.tags) if (!want.has(k)) { t.el.remove(); this.tags.delete(k); }
    for (const k of want) {
      let t = this.tags.get(k); if (!t) { const el = document.createElement('div'); el.className = 'tagbox gone'; $('#tags').append(el); t = { el, at: {} }; this.tags.set(k, t); } t.el.classList.toggle('seat', v.phase !== 'lobby');
      const id = k.startsWith('c:') ? null : k.replace(/^p:/, ''), slot = k.startsWith('c:') ? k : 'p:' + id, pick = this.sel.includes(slot) ? 'picked' : can.has(slot) ? 'can' : ''; let out;
      if (!id) out = html`<button type="button" class="nameplate card ${pick}" data-do="tag" data-arg="${slot}" ${can.has(slot) ? '' : 'tabindex=-1'} aria-label="Center card ${CENTER[+k[2]]}">${CENTER[+k[2]]}</button>`;
      else {
        const p = v.players.find((x) => x.id === id), me = id === v.me.id, bub = this.bubbles.get(id), name = me ? 'You' : p?.name || v.round?.names[id] || '', lobby = v.phase === 'lobby', mark = ['night', 'results'].includes(v.phase) && this.table.marks.get(id), over = ['roles', 'win'].includes(this.stageName) && !this.replaying && ['reveal', 'results'].includes(v.phase) && v.round.result.roles[id], says = !over && v.round?.claims?.[id]?.[id], cnt = v.phase === 'reveal' && ['counts', 'deaths'].includes(this.stageName) ? v.round.result.counts[id] : 0, done = v.phase === 'lobby' ? p?.ready : ['day', 'vote'].includes(v.phase) && p?.ok;
        out = html`${mark ? html`<span class="mark ${ROLES[mark].team}" data-key="mk" role="img" aria-label="${ROLES[mark].name}">${raw(emblem(mark, { line: 3 }))}</span>` : ''}${cnt ? html`<span class="votes" aria-label="${cnt} votes">${cnt}</span>` : ''}<button type="button" class="nameplate ${pick} ${p?.on === false ? 'off' : ''} ${this.voice.loud.has(id) ? 'loud' : ''}" data-do="tag" data-arg="${slot}" style="--c:${lobby ? 'var(--lead)' : this.colorOf(id)}">${p && !(me && !lobby) ? html`<img class="face" src="${this.faceOf(p)}" alt="">` : ''}${p?.host ? icon.crown : ''}<span class="n">${name}${lobby && me ? `, ${p.name}` : ''}</span>${lobby && p?.score ? html`<b>${p.score}</b>` : ''}${done ? html`<span class="yes">${icon.check}</span>` : ''}${p?.on === false ? html`<span class="no">away</span>` : ''}${p?.voice.on && p.voice.muted ? icon.micOff : ''}</button>${says && v.phase !== 'night' && !this.replaying ? html`<span class="says">says ${the(says)}</span>` : ''}${over ? html`<span class="says was ${ROLES[over].team}">${ROLES[over].name}</span>` : ''}${bub && v.phase !== 'night' ? html`<div class="bubble" data-key="b">${bub.text}</div>` : ''}`;
      }
      morph(t.el, out); t.w = t.h = 0; if (id) this.snug(t, wrap || innerWidth < 761 || innerHeight < 521, width);
    }
    this.placeTags();
  }
  /** Names that wrap onto two lines leave their box too wide. This pulls it in. */
  snug(t, wraps, width) {
    const n = $('.n', t.el), k = wraps ? `${n.textContent}|${width}|${n.parentElement.childElementCount}|${innerWidth < 761}` : ''; if (t.snug === k) return; t.snug = k; t.el.style.removeProperty('--n'); if (!wraps) return;
    const r = document.createRange(); r.selectNodeContents(n); const w = Math.max(0, ...[...r.getClientRects()].map((x) => x.width)); if (w) t.el.style.setProperty('--n', `${Math.ceil(w) + 1}px`);
  }
  placeTags() {
    const view = this.stage?.view; if (!view?.label) return; const w = innerWidth, s = this.safe, hide = this.stage.fogLevel > 0.5, L = s ? Math.min(6, s.l) : 4, R = s && s.r < w - 60 ? s.r + 8 : w - 4;
    const set = []; // labels that would sit on top of each other are stacked instead
    for (const [k, t] of this.tags) {
      const at = view.label(k, t.at); if (!at || hide) { t.el.classList.add('gone'); continue; } t.el.classList.remove('gone'); t.w ||= t.el.offsetWidth; t.h ||= t.el.offsetHeight; const half = t.w / 2, x = Math.max(L + half, Math.min(R - half, at.x)), y = k.startsWith('c:') ? at.y - 14 : k === 'p:' + this.v?.me.id ? at.y + 16 - t.h : at.y - t.h; set.push({ k, t, x, y, fixed: k.startsWith('c:') || k === 'p:' + this.v?.me.id });
    }
    set.sort((a, b) => b.fixed - a.fixed || b.y - a.y); const put = [];
    for (const q of set) {
      const { t, x } = q; let { y } = q; if (!q.fixed) for (let i = 0; i < 4; i++) { const hit = put.find((o) => !o.fixed && Math.abs(o.x - x) < (o.t.w + t.w) / 2 + 3 && y < o.y + o.t.h + 3 && y + t.h + 3 > o.y); if (!hit) break; y = hit.y - t.h - 4; } y = Math.max(['lobby', 'night'].includes(this.v?.phase) || q.fixed ? (this.barBottom || 0) + 4 : 4, y); q.y = y; put.push(q);
      t.el.style.transform = `translate(${Math.round(x - t.w / 2)}px, ${Math.round(y)}px)`; const b = t.el.lastElementChild; if (b?.className === 'bubble') { const bw = b.offsetWidth / 2 + 6, n = Math.max(bw - x, 0) - Math.max(x + bw - w, 0); b.style.setProperty('--nudge', Math.round(n) + 'px'); const up = y - b.offsetHeight < 62; b.style.bottom = up ? 'auto' : ''; b.style.top = up ? 'calc(100% + 6px)' : ''; }
    }
  }

  // ---------- what players do ----------
  listen() {
    const tapped = () => { this.sound.unlock(); this.narrator.unlock(); }; for (const e of ['click', 'keydown']) addEventListener(e, tapped, { capture: true }); // a phone only counts a finished tap, never the moment a finger lands
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.sound.ctx) this.sound.unlock(); });
    document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-do]'); if (!b || b.disabled) return; if (b.classList.contains('wheelwrap') && e.target.closest('.seg')) return; const f = this.actions[b.dataset.do]; if (!f) return; if (!b.closest('.sheet, .wheelwrap')) this.opener = b; if (b.matches('.btn, .preset, .dot, .tablepick, .voicepick, .token, .cardbtn')) this.sound.play('click'); f.call(this, b.dataset.arg, b, e); });
    document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target.dataset.form; if (f === 'chat') { const i = $('#say'); const text = i.value.trim(); if (text) this.send({ t: 'chat', text }); i.value = ''; } if (f === 'join') this.tryCode(this.codeText); if (f === 'recover') this.recover($('#rec').value); });
    document.addEventListener('input', (e) => { const k = e.target.dataset?.in; if (k) this.typed(k, e.target); }); document.addEventListener('change', (e) => { const k = e.target.dataset?.in; if (k) this.changed(k, e.target); });
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.panel) { this.panel = null; this.render(); return; } if (e.key === 'Escape' && this.chatOpen) { this.chatOpen = false; this.render(); return; }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.seg, label.btn')) { e.preventDefault(); if (e.target.matches('label')) $('input', e.target).click(); else this.actions.emote.call(this, e.target.dataset.arg); return; } if (typing()) return;
      if (e.code === 'Space' && this.voice.on && this.voice.hold && !e.target.matches?.('button, summary')) { e.preventDefault(); this.voice.press(true); return; } if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'b' && this.v?.phase === 'lobby') { this.panel = this.panel === 'wheel' ? null : 'wheel'; this.render(); } if (this.panel === 'wheel' && /^[1-4]$/.test(e.key)) this.actions.emote.call(this, EMOTES[e.key - 1].id); if (e.key === 'Enter' && !e.target.matches?.('button, summary, a, input')) { const i = $('#say:not([disabled])'); if (i && i.offsetParent) { e.preventDefault(); i.focus(); } }
    });
    addEventListener('keyup', (e) => { if (e.code === 'Space') this.voice.press(false); }); addEventListener('blur', () => this.voice.press(false)); document.addEventListener('visibilitychange', () => { if (!document.hidden && this.v) this.stayAwake(); });
    document.addEventListener('pointerdown', (e) => { if (e.target.closest?.('.holdtalk')) this.voice.press(true); }); for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => this.voice.press(false));
    const c = $('#stage'); let down = null; c.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, at: performance.now(), moved: 0 }; c.setPointerCapture?.(e.pointerId); if (document.activeElement?.blur && typing()) document.activeElement.blur(); if (this.chatOpen) { this.chatOpen = false; this.render(); } });
    c.addEventListener('pointermove', (e) => { if (down) { const dx = e.clientX - down.x; down.moved += Math.abs(dx); if (this.stage.view === this.lobby && this.lobby.solo) { this.lobby.spin(dx * 0.011); } down.x = e.clientX; } else if (e.pointerType === 'mouse' && this.stage?.view === this.table && this.table.targets.size) { const s = this.table.hit(e.clientX, e.clientY), ok = s && this.table.targets.has(s); this.table.hover(ok ? s : null); c.style.cursor = ok ? 'pointer' : ''; } else c.style.cursor = ''; });
    c.addEventListener('pointerup', (e) => { const d = down; down = null; if (!d || d.moved > 10 || performance.now() - d.at > 600 || this.stage?.view !== this.table || !this.v) return; const s = this.table.hit(e.clientX, e.clientY); if (s) this.actions.tag.call(this, s); });
    addEventListener('resize', () => { for (const t of this.tags.values()) t.w = t.h = 0; this.safeKey = ''; this.measure(); }); document.addEventListener('fullscreenchange', () => this.render());
  }
  typed(k, el) {
    if (k === 'name') { this.draft.name = el.value; this.formError = ''; return; } if (k === 'code') { this.codeText = el.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (el.value !== this.codeText) el.value = this.codeText; this.render(); return; }
    if (k.startsWith('level:')) { this.sound.set(k.slice(6), el.value / 100); keep.set('prefs', this.prefs); this.render(); return; } if (k.startsWith('vol:')) { this.voice.setVolume(k.slice(4), el.value / 100); this.render(); return; }
    if (['roleSeconds', 'dayMinutes', 'voteSeconds'].includes(k)) { this.local[k] = +el.value; this.render(); } if (k === 'speed' || k === 'pitch') { this.local[k] = el.value / 100; this.render(); }
  }
  async changed(k, el) {
    if (k in this.local) { const v = this.local[k]; this.send({ t: 'settings', set: { [k]: v } }); setTimeout(() => { delete this.local[k]; this.render(); }, 500); } if (k === 'playAs') this.send({ t: 'settings', set: { playAs: el.value } }); if (k === 'narrator') this.setNarrator(el.checked); if (k === 'pairs') this.send({ t: 'settings', set: { pairs: el.checked } }); if (k === 'hold') { this.prefs.hold = el.checked; keep.set('prefs', this.prefs); this.voice.setHold(el.checked); this.tellVoice(); this.render(); }
    if (k === 'picture' && el.files[0]) { try { this.draft.pic = await shrinkPicture(el.files[0]); this.formError = ''; } catch (e) { this.formError = e.message; } el.value = ''; this.render(); }
  }
  async copy(text, what) { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); } this.copied = what; this.render(); setTimeout(() => { this.copied = null; this.render(); }, 2200); }
  async recover(code) { this.panelError = ''; const c = code.trim().toUpperCase().replace(/\s+/g, '-'); try { const p = await api(this.server, '/profiles/' + encodeURIComponent(c)); this.profile = { name: cleanName(p.name) || goofyName(), look: cleanLook(p.look), pic: p.pic || null, code: c }; this.save(); this.notify(`Welcome back, ${this.profile.name}.`); this.goHome(); } catch (e) { this.panelError = e.status === 404 ? 'No profile has that code. Check the spelling.' : e.message; this.render(); } }
  backup() { const p = this.profile; if (p.code && this.server) api(this.server, '/profiles/' + p.code, { method: 'PUT', body: JSON.stringify({ name: p.name, look: p.look, pic: p.pic }) }).catch(() => {}); }

  actions = {
    reload() { location.reload(); }, close() { this.panel = null; this.panelError = ''; this.render(); }, tab(t) { this.tab = t; this.render(); },
    panel(p) { this.panel = this.panel === p ? null : p; this.panelError = ''; if (this.panel) this.chatOpen = false; this.render(); },
    // dressing room
    dress() { this.dress(); }, rollname() { this.draft.name = goofyName(); const i = $('#name'); if (i) i.value = this.draft.name; this.render(); }, nopic() { this.draft.pic = null; this.render(); }, preset(id) { this.draft.look = { ...PRESETS.find((p) => p.id === id).look }; this.showDraft(); this.render(); }, surprise() { this.draft.look = randomLook(); this.showDraft(); this.render(); },
    part(a) { const [k, d] = a.split(':'), o = Object.keys(LOOK[k]), i = o.indexOf(this.draft.look[k]); this.draft.look = { ...this.draft.look, [k]: o[(i + +d + o.length) % o.length] }; this.lobby.turnTo = k === 'cape' ? 2.6 : 0.25; this.showDraft(); this.render(); }, look(a) { const [k, id] = a.split(':'); this.draft.look = { ...this.draft.look, [k]: id }; this.showDraft(); this.render(); },
    canceldress() { this.dressing = false; if (this.v) { this.safeKey = ''; this.follow(this.v); this.render(); } else this.goHome(); },
    savelook() { const name = cleanName(this.draft.name); if (!name) { this.formError = 'Type a name, or roll one.'; this.render(); $('#name')?.focus(); return; } this.profile = { ...this.profile, name, look: cleanLook(this.draft.look), pic: this.draft.pic || null }; this.save(); this.backup(); this.dressing = false; this.lobby.turnTo = 0.25; if (this.v) { this.send({ t: 'profile', profile: { name, look: this.profile.look, pic: this.profile.pic } }); this.safeKey = ''; this.render(); } else if (this.pending && this.server) this.join(this.pending); else this.goHome(); },
    // start
    startserver() { this.startServer(); }, practice() { this.practice(); }, cancelwait() { this.pending = null; this.drop(); this.goHome(); }, rejoin() { this.join(this.pending); }, takeover() { this.waitFor('Joining', 'Moving your seat to this tab.', []); this.link.again({ takeover: true }); }, asecond() { keep.note('secondFor', this.link.code); const c = this.link.code; this.link.close(false); this.join(c); this.second = true; },
    async makerec() { this.busy = 'rec'; this.render(); try { const p = this.profile, r = await api(this.server, '/profiles', { method: 'POST', body: JSON.stringify({ name: p.name, look: p.look, pic: p.pic }) }); this.profile.code = r.code; this.save(); } catch (e) { this.panelError = e.message; } this.busy = null; this.render(); }, copyrec() { this.copy(this.profile.code, 'rec'); },
    // lobby
    ready() { this.send({ t: 'ready', on: !this.me().ready }); }, forcestart() { this.send({ t: 'start' }); }, addbot() { this.send({ t: 'addbot' }); }, removebot() { this.send({ t: 'removebot' }); }, wheel() { this.panel = 'wheel'; this.render(); }, emote(id) { this.send({ t: 'emote', id }); this.panel = null; this.render(); }, chat() { this.chatOpen = !this.chatOpen; this.unread = false; this.panel = null; this.render(); if (this.chatOpen) { this.scrollChat(); later(60).then(() => $('#say')?.focus()); } },
    copylink() { this.copy(this.inviteLink(), 'link'); }, copycode() { this.copy(this.v.code, 'code'); }, share() { navigator.share({ title: this.title, text: `Join my table. The code is ${this.v.code}.`, url: this.inviteLink() }).catch(() => {}); }, lock() { this.send({ t: 'lock', on: !this.v.locked }); }, kick(id) { this.send({ t: 'kick', pid: id }); this.panel = null; this.render(); }, makehost(id) { this.send({ t: 'makehost', pid: id }); this.panel = null; this.render(); },
    set(a) { const i = a.indexOf(':'); this.send({ t: 'settings', set: { [a.slice(0, i)]: a.slice(i + 1) } }); if (a.startsWith('voice:')) setTimeout(() => this.actions.hear.call(this), 150); }, hear() { const st = { voice: VOICES[0].id, speed: 1, pitch: 1, ...this.v?.settings, ...this.local }, l = ['dusk', 'seer_open', 'robber_open', 'werewolf_open'][(this.heardN = ((this.heardN ?? -1) + 1)) % 4]; this.narrator.say(l, st, { force: true }); }, suggest() { this.send({ t: 'settings', set: { deckMode: 'suggested' } }); },
    addcard(r) { const d = [...this.v.settings.deck]; d.push(r); if (r === 'mason' && !this.v.settings.deck.includes('mason')) d.push(r); const b = $(`[data-key="pick-${r}"] .cardbtn`); if (b?.getAttribute('aria-disabled')) { this.notify($(`[data-key="pick-${r}"] .btn:last-child`)?.title || 'That card doesn’t fit.'); return; } this.send({ t: 'settings', set: { deck: d } }); }, cutcard(r) { let d = [...this.v.settings.deck]; if (r === 'mason') d = d.filter((x) => x !== r); else d.splice(d.indexOf(r), 1); this.send({ t: 'settings', set: { deck: d } }); },
    async voicejoin() { await this.voice.join(); if (this.v) keep.note('voice', this.v.code); this.syncVoice(); if (this.voice.error) this.notify(this.voice.error === 'blocked' ? 'Your browser is blocking the microphone. You can listen, but not talk.' : 'No microphone found. You can listen, but not talk.'); this.render(); }, voiceleave() { this.voice.leave(); keep.note('voice', null); this.tellVoice(); }, mute() { if (!this.voice.hold) this.voice.setMuted(!this.voice.muted); }, full() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); },
    leave() { keep.note('voice', null); this.drop(); this.goHome(); }, callvote() { this.panel = null; this.send({ t: 'callvote' }); }, tolobby() { this.panel = null; this.send({ t: 'tolobby' }); },
    // a round
    seen() { this.peeking = false; this.send({ t: 'ok' }); this.table.tuck(); this.render(); }, mycard() { this.cardOpen = !this.cardOpen; clearTimeout(this.cardTimer); if (this.cardOpen && this.pairs) this.cardTimer = setTimeout(() => { this.cardOpen = false; this.render(); }, 5000); this.render(); }, doze() { this.sleep(); }, narrate() { this.setNarrator(!this.prefs.narrator); }, skipnight() { this.send({ t: 'skip' }); }, know() { this.knowOpen = !this.knowOpen; this.render(); }, okvote() { const on = !this.me().ok; this.sound.play(on ? 'ready' : 'unready'); this.send({ t: 'ok', on }); }, again() { const on = !this.me().ok; this.sound.play(on ? 'ready' : 'unready'); this.send({ t: 'ok', on }); },
    tag(slot) { const v = this.v; if (!v) return; const id = slot.startsWith('c:') ? null : slot.replace(/^p:/, ''); if (this.choose(slot)) return; if (id && ['lobby', 'day', 'vote', 'results'].includes(v.phase) && !this.replaying) { if (v.phase === 'lobby' && id === v.me.id) { this.dress(); return; } this.panel = `player:${id}`; this.render(); } },
    player(id) { this.panel = this.panel === `player:${id}` ? null : `player:${id}`; this.render(); }, claim(a) { const i = a.indexOf(':'); this.send({ t: 'claim', pid: a.slice(0, i), role: a.slice(i + 1) || null }); this.panel = null; this.render(); },
    confirm() { const s = this.sel; if (!s.length || this.justWoke()) return; this.sel = []; this.table.pick([]); this.send({ t: 'act', act: { kind: 'pick', slots: s } }); this.render(); }, pass() { if (this.justWoke()) return; this.sel = []; this.table.pick([]); this.send({ t: 'act', act: { kind: 'skip' } }); this.render(); }, confirmvote() { const s = this.sel[0]; if (s) { this.sound.play('thud', { v: 0.5 }); this.send({ t: 'vote', pid: s.slice(2) }); this.sel = []; this.table.pick([]); this.render(); } },
    results() { this.tableOpen = !this.tableOpen; this.render(); }, replay() { this.panel = null; this.startReplay(); }, stopreplay() { this.stopReplay(); }, replayspeed() { this.replayFast = !this.replayFast; this.render(); },
  };
}
const app = new App(); window.app = app; app.boot();
