import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, party, start, toNight, seeded } from './harness.mjs';
import { ROLE_IDS, ROLES, checkDeck, suggestedDeck, sortDeck } from '../../docs/shared/roles.js';
import { pSlot } from '../../docs/shared/round.js';

const PIC = 'data:image/webp;base64,' + 'A'.repeat(400);
/** Gives players exact cards right after the deal. */
function rig(sim, hands) {
  const r = sim.s.round, keys = Object.keys(r.cards);
  const deck = [...Object.values(hands)], rest = [...r.deck]; for (const x of deck) rest.splice(rest.indexOf(x), 1);
  r.seats.forEach((p, i) => { const k = keys[i], role = hands[p]; r.cards[k] = { role, as: null }; r.slots['p:' + p] = k; r.dealt[p] = role; r.know[p] = [{ k: 'dealt', role }]; });
  rest.forEach((role, i) => { const k = keys[r.seats.length + i]; r.cards[k] = { role, as: null }; r.slots['c:' + i] = k; });
}
const deckOf = (...d) => ({ deck: d });

test('lobby: everyone readies up, the countdown runs, cards are dealt', () => {
  const { sim, ids } = party(3, 1);
  assert.equal(sim.s.host, ids[0]);
  sim.do(ids[0], { t: 'ready', on: true }); sim.do(ids[1], { t: 'ready', on: true }); assert.equal(sim.s.startAt, null);
  sim.do(ids[2], { t: 'ready', on: true }); assert.ok(sim.s.startAt);
  sim.do(ids[1], { t: 'ready', on: false }); assert.equal(sim.s.startAt, null, 'taking ready back stops the countdown');
  sim.do(ids[1], { t: 'ready', on: true }); sim.phase('deal');
  for (const id of ids) { const v = sim.last[id]; assert.ok(ROLES[v.me.role]); assert.equal(v.round.result, null); }
});
test('lobby: two players can’t start, and a bad deck stops the start', () => {
  const { sim, ids } = party(2, 2); for (const id of ids) sim.do(id, { t: 'ready', on: true }); assert.equal(sim.s.startAt, null);
  sim.do(ids[0], { t: 'start' }); assert.equal(sim.s.startAt, null); assert.match(sim.sent.at(-1).m.text, /at least 3/);
  const p = party(3, 2); p.sim.do(p.ids[0], { t: 'settings', set: deckOf('villager', 'villager', 'villager', 'seer', 'robber', 'drunk') });
  for (const id of p.ids) p.sim.do(id, { t: 'ready', on: true }); assert.equal(p.sim.s.startAt, null);
});
test('lobby: the suggested deck follows the player count, a custom one stays put', () => {
  const { sim, ids } = party(3, 3); assert.equal(sim.s.settings.deck.length, 6); sim.join('D'); assert.equal(sim.s.settings.deck.length, 7);
  sim.do(ids[0], { t: 'settings', set: { deck: ['werewolf', 'werewolf', 'werewolf', 'seer', 'bogus', 'villager'] } }); assert.deepEqual(sim.s.settings.deck, ['werewolf', 'werewolf', 'seer', 'villager']);
  sim.join('E'); assert.equal(sim.s.settings.deck.length, 4);
});
test('lobby: only the host can change settings, add dummies or remove people', () => {
  const { sim, ids } = party(3, 4); const before = JSON.stringify(sim.s.settings);
  for (const m of [{ t: 'settings', set: { roleSeconds: 30 } }, { t: 'addbot' }, { t: 'kick', pid: ids[0] }, { t: 'lock', on: true }, { t: 'start' }, { t: 'makehost', pid: ids[1] }]) sim.do(ids[1], m);
  assert.equal(JSON.stringify(sim.s.settings), before); assert.equal(sim.s.order.length, 3); assert.equal(sim.s.locked, false); assert.equal(sim.s.startAt, null); assert.equal(sim.s.host, ids[0]);
  sim.do(ids[0], { t: 'settings', set: { roleSeconds: 999, dayMinutes: 0, speed: 'x', table: 'moon', voice: 'nobody', pitch: 1.2 } });
  assert.equal(sim.s.settings.roleSeconds, 30); assert.equal(sim.s.settings.dayMinutes, 1); assert.equal(sim.s.settings.table, 'tavern'); assert.equal(sim.s.settings.voice, 'zeus'); assert.equal(sim.s.settings.pitch, 1.2);
});
test('people: names stay unique, pictures are checked, locked and removed players stay out', () => {
  const sim = new Sim(5); const a = sim.join('Odo', { pic: PIC }).pid, b = sim.join('Odo', { secret: 'another-secret-123456', pic: 'javascript:alert(1)' }).pid;
  assert.equal(sim.room.p(b).name, 'Odo II'); assert.equal(sim.pics[a], PIC); assert.equal(sim.pics[b], undefined);
  sim.do(a, { t: 'lock', on: true }); assert.equal(sim.join('C').error, 'locked'); sim.do(a, { t: 'lock', on: false });
  sim.do(a, { t: 'kick', pid: b }); assert.equal(sim.join('Odo', { secret: 'another-secret-123456' }).error, 'removed'); assert.ok(sim.dropped.some((d) => d.pid === b));
});
test('people: a second tab has to take over, and the same tab just reconnects', () => {
  const sim = new Sim(6), a = sim.join('A').pid; assert.equal(sim.join('A', { tab: 'tab2' }).error, 'duplicate');
  assert.equal(sim.join('A', { tab: 'tab2', takeover: true }).pid, a); assert.equal(sim.join('A', { tab: 'tab2' }).pid, a); assert.equal(sim.s.order.length, 1);
});
test('people: the host job moves on only after the grace period', () => {
  const { sim, ids } = party(3, 7); sim.room.offline(ids[0]); sim.wait(15000); assert.equal(sim.s.host, ids[0]);
  assert.equal(sim.join('Player A').pid, ids[0]); sim.wait(60000); assert.equal(sim.s.host, ids[0], 'back in time keeps the job');
  sim.room.offline(ids[0]); sim.wait(21000); assert.equal(sim.s.host, ids[1]); sim.wait(60000); assert.equal(sim.s.order.length, 2, 'and the seat frees up later');
});
test('people: leaving as host passes the job at once, and an empty server closes', () => {
  const { sim, ids } = party(3, 8); sim.do(ids[0], { t: 'leave' }); assert.equal(sim.s.host, ids[1]); sim.room.offline(ids[1]); sim.room.offline(ids[2]); sim.wait(20 * 60000); assert.equal(sim.over, true);
});
test('late arrivals watch, see nothing secret, and get a seat next round', () => {
  const { sim, ids } = party(3, 9); toNight(sim, ids); const x = sim.join('Late').pid, v = sim.last[x];
  assert.equal(v.me.playing, false); assert.equal(v.me.role, undefined); assert.equal(sim.s.players[x].seated, false); assert.ok(!sim.s.round.seats.includes(x));
  sim.phase('day'); sim.do(ids[0], { t: 'callvote' }); sim.phase('results'); sim.do(ids[0], { t: 'tolobby' }); assert.equal(sim.s.players[x].seated, true); assert.equal(sim.s.settings.deck.length, 7);
});
test('dropping out: the seat, the card and what you saw are still there when you return', () => {
  const { sim, ids } = party(4, 10); toNight(sim, ids); const before = JSON.stringify(sim.last[ids[2]].me.know);
  sim.room.offline(ids[2]); sim.wait(5000); assert.equal(sim.join('Player C').pid, ids[2]); const v = sim.last[ids[2]]; assert.ok(v.me.role); assert.ok(JSON.stringify(v.me.know).startsWith(before.slice(0, -1)));
  sim.phase('day'); sim.room.offline(ids[2]); sim.do(ids[0], { t: 'callvote' }); for (const id of [0, 1, 3]) sim.do(ids[id], { t: 'vote', pid: ids[id === 0 ? 1 : 0] });
  sim.wait(2500); assert.equal(sim.s.phase, 'reveal', 'the vote doesn’t wait for someone who is gone');
});
test('chat: closed at night, limited in speed, and trimmed', () => {
  const { sim, ids } = party(3, 11); sim.do(ids[0], { t: 'chat', text: '  hi   there  ' }); assert.equal(sim.s.chat.at(-1).text, 'hi there');
  for (let i = 0; i < 10; i++) sim.do(ids[0], { t: 'chat', text: 'spam ' + i }); assert.ok(sim.s.chat.filter((m) => m.pid === ids[0]).length <= 6);
  toNight(sim, ids); const n = sim.s.chat.length; sim.do(ids[1], { t: 'chat', text: 'I am the seer' }); assert.equal(sim.s.chat.length, n);
});

// ---------- the promise that the night gives nothing away ----------
const FULL = ['doppelganger', 'werewolf', 'werewolf', 'minion', 'mason', 'mason', 'seer', 'robber', 'troublemaker', 'drunk', 'insomniac', 'villager', 'hunter'];
const HANDS = (ids) => Object.fromEntries(ids.map((id, i) => [id, ['villager', 'doppelganger', 'werewolf', 'seer', 'robber', 'troublemaker', 'drunk', 'insomniac', 'minion', 'mason'][i]]));
function night(seed, play, hands = HANDS) {
  const { sim, ids } = party(10, seed); sim.do(ids[0], { t: 'settings', set: { deck: FULL } }); start(sim, ids); rig(sim, hands(ids));
  for (const id of ids) sim.do(id, { t: 'ok' });
  const from = sim.sent.length, t0 = sim.clock;
  sim.until(() => { play(sim, ids); return sim.s.phase === 'day'; });
  return { sim, ids, length: sim.clock - t0, heard: (id) => sim.sent.slice(from).filter((x) => x.pid === id) };
}
const strip = (list) => JSON.stringify(list);

test('secrecy: whatever the others do at night, a sleeping player receives exactly the same thing', () => {
  const idle = night(21, () => {});
  const busy = night(21, (sim, ids) => { // everyone acts the moment they can
    for (const id of sim.s.awake) { const t = sim.s.round.turns[id]; if (!t || t.done) continue;
      const others = ids.filter((x) => x !== id).map(pSlot);
      sim.do(id, { t: 'act', act: { kind: 'pick', slots: t.targets === 'center' ? ['c:1'] : t.targets === 'pair' ? others.slice(1, 3) : [others.at(-1)] } }); }
  });
  assert.equal(idle.length, busy.length, 'the night takes the same time');
  assert.notEqual(JSON.stringify(idle.sim.s.round.slots), JSON.stringify(busy.sim.s.round.slots), 'the two nights really were different');
  assert.equal(strip(idle.heard(idle.ids[0])), strip(busy.heard(busy.ids[0])));
  const during = busy.heard(busy.ids[0]).filter((x) => x.m.v?.phase === 'night'); assert.equal(during.length, 0, 'and hears nothing at all until dawn');
});
test('secrecy: a role lying in the center takes just as long as one in a hand', () => {
  const a = night(22, () => {}); const b = night(22, () => {}, (ids) => Object.fromEntries(ids.map((id, i) => [id, ['villager', 'hunter', 'werewolf', 'werewolf', 'mason', 'mason', 'drunk', 'insomniac', 'minion', 'doppelganger'][i]])));
  assert.equal(a.length, b.length); assert.equal(strip(a.heard(a.ids[0])), strip(b.heard(b.ids[0])), 'Seer, Robber and Troublemaker in the center look identical from a sleeping seat');
});
test('secrecy: no view before the reveal mentions a card the player has not seen', () => {
  const { sim, ids } = night(23, (sim, ids) => { for (const id of sim.s.awake) { const t = sim.s.round.turns[id]; if (t && !t.done) sim.do(id, { t: 'act', act: { kind: 'pick', slots: t.targets === 'center' ? ['c:0'] : t.targets === 'pair' ? ids.filter((x) => x !== id).slice(0, 2).map(pSlot) : [pSlot(ids.find((x) => x !== id))] } }); } });
  for (const x of sim.sent) { const v = x.m.v; if (!v || !v.round || ['reveal', 'results'].includes(v.phase)) continue;
    assert.equal(v.round.result, null); assert.ok(!('cards' in v.round) && !('slots' in v.round) && !('dealt' in v.round) && !('log' in v.round));
    if (v.me.turn) assert.ok(v.phase === 'night'); for (const p of v.players) assert.ok(!('role' in p) && !('secret' in p) && !('know' in p)); }
  assert.ok(ids.length);
});

test('whole games: random players, random decks, dropouts and nonsense messages never break a round', () => {
  for (let g = 0; g < 400; g++) {
    const rnd = seeded(5000 + g), n = 3 + Math.floor(rnd() * 8), { sim, ids } = party(n, 9000 + g);
    const pool = ROLE_IDS.flatMap((x) => Array(ROLES[x].max).fill(x)); let deck, tries = 0;
    do { const p = [...pool].sort(() => rnd() - 0.5); deck = sortDeck(p.slice(0, n + 3)); } while (!checkDeck(deck, n).ok && ++tries < 300);
    if (!checkDeck(deck, n).ok) deck = suggestedDeck(n);
    sim.do(ids[0], { t: 'settings', set: { deck, roleSeconds: 6, dayMinutes: 1 } }); start(sim, ids);
    let offline = new Set(), steps = 0; const t0 = sim.clock;
    while (sim.s.phase !== 'results' && steps++ < 3000) {
      const id = ids[Math.floor(rnd() * n)], k = rnd();
      if (k < 0.04 && !offline.has(id)) { sim.room.offline(id); offline.add(id); }
      else if (k < 0.1 && offline.has(id)) { const r = sim.join(sim.room.p(id) ? 'x' : 'x', { secret: sim.room.p(id)?.secret, tab: 'tab1' }); assert.equal(r.pid, id); offline.delete(id); }
      else if (!offline.has(id)) {
        const some = () => rnd() < 0.5 ? 'c:' + Math.floor(rnd() * 4) : pSlot(ids[Math.floor(rnd() * n)]);
        const m = [{ t: 'act', act: { kind: 'pick', slots: [some()] } }, { t: 'act', act: { kind: 'pick', slots: [some(), some()] } }, { t: 'act', act: { kind: 'skip' } }, { t: 'ok' }, { t: 'vote', pid: ids[Math.floor(rnd() * n)] }, { t: 'claim', pid: ids[Math.floor(rnd() * n)], role: deck[0] }, { t: 'act', act: null }, { t: 'act' }, { t: 'vote' }, { t: 'zzz' }, null, 7, { t: 'chat', text: 'hm' }, { t: 'rtc', to: ids[0], data: { a: 1 } }][Math.floor(rnd() * 14)];
        sim.do(id, m);
      }
      if (rnd() < 0.5) { const w = sim.room.nextWake(); if (w != null) { sim.clock = Math.max(sim.clock, Math.min(w, sim.clock + 4000)); sim.room.tick(); } }
    }
    assert.equal(sim.s.phase, 'results', `game ${g} stuck in ${sim.s.phase}`);
    const r = sim.s.round; assert.deepEqual(sortDeck(Object.values(r.slots).map((k) => r.cards[k].role)), r.deck, 'no card is lost or duplicated');
    assert.equal(new Set(Object.values(r.slots)).size, r.deck.length);
    // replaying the log from the deal must land on the final table
    const t = { ...r.start }; for (const e of r.log) if (e.k === 'swap') [t[e.a], t[e.b]] = [t[e.b], t[e.a]]; assert.deepEqual(t, r.result.end);
    assert.ok(sim.clock - t0 < 20 * 60000);
  }
});

test('dummies: a solo game plays itself at every speed', () => {
  for (const botSpeed of ['human', 'quick', 'instant']) for (let g = 0; g < 25; g++) {
    const sim = new Sim(300 + g, { practice: true }), me = sim.join('James').pid; for (let i = 0; i < 2 + (g % 8); i++) sim.do(me, { t: 'addbot' });
    const playAs = sim.s.settings.deck[g % sim.s.settings.deck.length]; sim.do(me, { t: 'settings', set: { botSpeed, playAs } }); sim.do(me, { t: 'ready', on: true }); sim.phase('deal');
    assert.equal(sim.s.round.dealt[me], playAs, 'solo practice deals the role you asked for');
    sim.do(me, { t: 'ok' }); sim.phase('night'); for (let k = 0; k < 6 && sim.s.phase === 'night'; k++) { sim.do(me, { t: 'skip' }); const t = sim.s.round.turns[me]; if (t && !t.done) { if (t.must) sim.do(me, { t: 'act', act: { kind: 'pick', slots: [t.targets === 'center' ? 'c:0' : pSlot(sim.s.round.seats.find((x) => x !== me))] } }); else sim.do(me, { t: 'act', act: { kind: 'skip' } }); } }
    sim.phase('day'); const t0 = sim.clock; sim.do(me, { t: 'ok' }); sim.phase('vote'); assert.ok(sim.s.chat.filter((m) => m.kind === 'chat').length >= sim.s.round.seats.length - 1, 'every dummy says something');
    if (botSpeed === 'instant') assert.ok(sim.clock - t0 < 8000); if (botSpeed === 'human') assert.ok(sim.clock - t0 > 12000);
    sim.do(me, { t: 'vote', pid: sim.s.round.seats.find((x) => x !== me) }); sim.phase('results'); sim.do(me, { t: 'ok' }); sim.phase('deal'); assert.equal(sim.s.roundNo, 2);
  }
});
test('practice: skipping ahead works at every moment of the night', () => {
  for (const playAs of ['werewolf', 'seer', 'robber', 'villager']) for (let late = 0; late < 5000; late += 250) {
    const sim = new Sim(900, { practice: true }), me = sim.join('James').pid; for (let i = 0; i < 4; i++) sim.do(me, { t: 'addbot' });
    sim.do(me, { t: 'settings', set: { playAs, roleSeconds: 30 } }); sim.do(me, { t: 'ready', on: true }); sim.phase('deal'); sim.do(me, { t: 'ok' }); sim.phase('night');
    const open = () => { const t = sim.s.round?.turns[me]; return !!t; };
    if (playAs !== 'villager') { sim.until(open); if (!sim.s.round.turns[me].done) sim.do(me, { t: 'act', act: { kind: 'skip' } }); sim.do(me, { t: 'skip' }); }
    sim.wait(late); const left = sim.s.phaseEnd - sim.clock; assert.equal(sim.s.phase, 'night'); sim.do(me, { t: 'skip' });
    assert.ok(sim.s.phase !== 'night' || sim.s.phaseEnd - sim.clock < Math.min(left, 3000), `${playAs}, ${late} ms after the turn: ${sim.s.phaseEnd - sim.clock} ms left`);
  }
});
test('online: choosing your own role is refused', () => { const { sim, ids } = party(3, 77); sim.do(ids[0], { t: 'settings', set: { playAs: 'seer' } }); assert.equal(sim.s.settings.playAs, 'random'); sim.s.phase; toNight(sim, ids); const e = sim.s.phaseEnd; sim.do(ids[0], { t: 'skip' }); assert.equal(sim.s.phaseEnd, e, 'and nobody can skip the night'); });
