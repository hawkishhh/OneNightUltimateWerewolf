import test from 'node:test';
import assert from 'node:assert/strict';
import { deal, openStep, openSecondHalf, closeStep, play, timeUp, castVote, resolve, roleNow, pSlot } from '../../docs/shared/round.js';
import { suggestedDeck, checkDeck, canAdd, deckSize, ROLES } from '../../docs/shared/roles.js';
import { buildNight } from '../../docs/shared/narration.js';
import { cleanName, goofyName, NAME_MAX } from '../../docs/shared/names.js';
import { seeded } from './harness.mjs';

/** Builds a round with exact cards: table({ a: 'seer', ... }, ['villager', ...center]). */
function table(hands, center) {
  const seats = Object.keys(hands), roles = [...Object.values(hands), ...center];
  const r = deal('t', seats, roles, seeded(1));
  seats.forEach((p, i) => { r.cards['k' + i].role = hands[p]; r.slots['p:' + p] = 'k' + i; r.dealt[p] = hands[p]; r.know[p] = [{ k: 'dealt', role: hands[p] }]; });
  center.forEach((c, i) => { const k = 'k' + (seats.length + i); r.cards[k].role = c; r.slots['c:' + i] = k; });
  r.start = Object.fromEntries(Object.entries(r.slots).map(([s, k]) => [s, r.cards[k].role]));
  return r;
}
const act = (r, p, ...slots) => play(r, p, { kind: 'pick', slots });
const vote = (r, votes) => { for (const [p, t] of Object.entries(votes)) assert.equal(castVote(r, p, t), null); return resolve(r); };
const C = ['villager', 'villager', 'villager'];

test('decks: suggested decks are legal for every player count', () => {
  for (let n = 3; n <= 10; n++) { const d = suggestedDeck(n), c = checkDeck(d, n); assert.equal(d.length, deckSize(n)); assert.ok(c.ok, `${n}: ${c.stops}`); }
});
test('decks: unplayable decks are stopped', () => {
  const stops = (d, n) => checkDeck(d, n).stops.join(' ');
  assert.match(stops(['werewolf', 'seer'], 3), /Add 4 cards/);
  assert.match(stops([...suggestedDeck(3), 'drunk'], 3), /Remove 1 card\./);
  assert.match(stops(['villager', 'villager', 'villager', 'seer', 'robber', 'drunk'], 3), /Werewolf/);
  assert.match(stops(['werewolf', 'mason', 'villager', 'seer', 'robber', 'drunk'], 3), /pair/);
  assert.match(stops(['werewolf', 'insomniac', 'villager', 'seer', 'villager', 'drunk'], 3), /Insomniac/);
  assert.match(stops(suggestedDeck(3), 2), /at least 3 players/);
  assert.match(stops(['werewolf', 'werewolf', 'werewolf', 'seer', 'robber', 'drunk'], 3), /only 2 Werewolf/);
  assert.equal(canAdd(suggestedDeck(3), 'drunk', 3).ok, false);
  assert.equal(canAdd(suggestedDeck(3).slice(1), 'mason', 3).ok, false);
  assert.equal(canAdd(suggestedDeck(3).slice(2), 'mason', 3).takes, 2);
});

test('seer: one player or two center cards, never both', () => {
  let r = table({ a: 'seer', b: 'werewolf', c: 'villager' }, C); openStep(r, 'seer');
  assert.equal(act(r, 'a', 'p:b'), null); assert.equal(r.turns.a.reveals['p:b'], 'werewolf'); assert.ok(act(r, 'a', 'c:0'));
  r = table({ a: 'seer', b: 'werewolf', c: 'villager' }, ['tanner', 'drunk', 'hunter']); openStep(r, 'seer');
  assert.equal(act(r, 'a', 'c:0'), null); assert.ok(act(r, 'a', 'p:b')); assert.ok(act(r, 'a', 'c:0'));
  assert.equal(act(r, 'a', 'c:2'), null); assert.ok(act(r, 'a', 'c:1'));
  assert.deepEqual(r.turns.a.reveals, { 'c:0': 'tanner', 'c:2': 'hunter' });
  r = table({ a: 'seer', b: 'werewolf', c: 'villager' }, C); openStep(r, 'seer');
  assert.ok(act(r, 'a', 'p:a'), 'cannot pick their own card'); assert.ok(act(r, 'a', 'p:zz')); assert.ok(act(r, 'b', 'p:a'), 'others cannot act');
});

test('robber then troublemaker then drunk: cards move in order', () => {
  const r = table({ a: 'robber', b: 'werewolf', c: 'troublemaker', d: 'drunk', e: 'insomniac' }, ['tanner', 'hunter', 'villager']);
  openStep(r, 'robber'); assert.equal(act(r, 'a', 'p:b'), null); assert.equal(r.turns.a.reveals['p:a'], 'werewolf'); closeStep(r);
  assert.equal(roleNow(r, 'a'), 'werewolf'); assert.equal(roleNow(r, 'b'), 'robber');
  openStep(r, 'troublemaker'); assert.ok(act(r, 'c', 'p:a')); assert.ok(act(r, 'c', 'p:a', 'p:c')); assert.ok(act(r, 'c', 'p:a', 'c:1')); assert.equal(act(r, 'c', 'p:a', 'p:e'), null); closeStep(r);
  assert.equal(roleNow(r, 'a'), 'insomniac'); assert.equal(roleNow(r, 'e'), 'werewolf');
  openStep(r, 'drunk'); assert.ok(play(r, 'd', { kind: 'skip' }), 'the Drunk must act'); assert.ok(act(r, 'd', 'p:a')); assert.equal(act(r, 'd', 'c:0'), null); assert.deepEqual(r.turns.d.reveals, {}); closeStep(r);
  assert.equal(roleNow(r, 'd'), 'tanner'); assert.equal(r.cards[r.slots['c:0']].role, 'drunk');
  openStep(r, 'insomniac'); assert.equal(r.turns.e.reveals['p:e'], 'werewolf'); assert.equal(r.turns.e.changed, true);
});

test('lone werewolf may look at one center card, a pair may not', () => {
  let r = table({ a: 'werewolf', b: 'villager', c: 'villager' }, ['werewolf', 'seer', 'robber']); openStep(r, 'werewolf');
  assert.equal(r.turns.a.alone, true); assert.ok(act(r, 'a', 'p:b')); assert.equal(act(r, 'a', 'c:1'), null); assert.equal(r.turns.a.reveals['c:1'], 'seer'); assert.ok(act(r, 'a', 'c:2'));
  r = table({ a: 'werewolf', b: 'werewolf', c: 'villager' }, C); openStep(r, 'werewolf');
  assert.deepEqual(r.turns.a.marks, { b: 'werewolf' }); assert.ok(act(r, 'a', 'c:0'));
});

test('doppelgänger: every copy works', () => {
  for (const role of Object.keys(ROLES).filter((x) => x !== 'doppelganger')) {
    const r = table({ a: 'doppelganger', b: role, c: 'werewolf', d: 'robber' }, ['villager', 'mason', 'seer']);
    openStep(r, 'doppelganger'); assert.ok(play(r, 'a', { kind: 'skip' }), 'she must copy someone');
    assert.equal(act(r, 'a', 'p:b'), null); openSecondHalf(r);
    assert.equal(roleNow(r, 'a'), role);
    const t = r.turns.a;
    if (role === 'seer') assert.equal(act(r, 'a', 'p:c'), null);
    else if (role === 'robber') { assert.equal(act(r, 'a', 'p:c'), null); assert.equal(roleNow(r, 'a'), 'werewolf'); assert.equal(roleNow(r, 'c'), 'robber', 'the stolen-from player holds her card, which counts as a Robber'); }
    else if (role === 'troublemaker') assert.equal(act(r, 'a', 'p:c', 'p:d'), null);
    else if (role === 'drunk') { assert.equal(act(r, 'a', 'c:2'), null); assert.equal(roleNow(r, 'a'), 'seer'); }
    else if (role === 'minion') assert.deepEqual(t.marks, { c: 'werewolf' });
    else assert.equal(t.kind, 'look');
    closeStep(r); openStep(r, 'werewolf');
    if (role === 'werewolf') { assert.ok(r.turns.a); assert.equal(Object.keys(r.turns.a.marks).length, 2); } else assert.equal(r.turns.a, undefined);
    closeStep(r); openStep(r, 'mason'); assert.equal(!!r.turns.a, role === 'mason'); closeStep(r);
    openStep(r, 'doppelinsomniac'); assert.equal(!!r.turns.a, role === 'insomniac');
  }
});
test('doppelgänger: a moved card keeps the copied role, and a center one is a plain Villager', () => {
  let r = table({ a: 'doppelganger', b: 'werewolf', c: 'robber' }, C);
  openStep(r, 'doppelganger'); act(r, 'a', 'p:b'); openSecondHalf(r); closeStep(r);
  openStep(r, 'robber'); act(r, 'c', 'p:a'); assert.equal(r.turns.c.reveals['p:c'], 'doppelganger', 'the Robber only sees the card face'); closeStep(r);
  assert.equal(roleNow(r, 'c'), 'werewolf'); assert.equal(roleNow(r, 'a'), 'robber');
  r = table({ a: 'drunk', b: 'werewolf', c: 'robber' }, ['doppelganger', 'villager', 'villager']); openStep(r, 'drunk'); act(r, 'a', 'c:0'); assert.equal(roleNow(r, 'a'), 'villager');
});

test('running out of time: must-act roles act at random, the rest do nothing', () => {
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const r = table({ a: 'drunk', b: 'werewolf', c: 'robber', d: 'doppelganger' }, ['tanner', 'hunter', 'seer']);
    openStep(r, 'doppelganger'); timeUp(r, ['d'], seeded(i)); assert.ok(r.copied.d); assert.equal(r.turns.d.auto, true); openSecondHalf(r); timeUp(r, ['d'], seeded(i)); closeStep(r);
    const before = { ...r.slots }; openStep(r, 'robber'); timeUp(r, ['c'], seeded(i)); assert.deepEqual(r.slots, before); closeStep(r);
    openStep(r, 'drunk'); timeUp(r, ['a'], seeded(i)); assert.notEqual(r.slots['p:a'], before['p:a']); seen.add(roleNow(r, 'a'));
  }
  assert.ok(seen.size >= 3, 'the random pick reaches every center card');
});

test('votes: ties all die, one vote each means nobody dies', () => {
  let r = table({ a: 'villager', b: 'werewolf', c: 'seer' }, C); let x = vote(r, { a: 'b', b: 'c', c: 'a' }); assert.deepEqual(x.dead, []); assert.deepEqual(x.winners, ['b']);
  r = table({ a: 'villager', b: 'werewolf', c: 'seer', d: 'villager' }, C); x = vote(r, { a: 'b', b: 'a', c: 'b', d: 'a' }); assert.deepEqual(x.dead, ['a', 'b']); assert.deepEqual(x.winners, ['a', 'c', 'd']);
  r = table({ a: 'villager', b: 'werewolf', c: 'seer' }, C); assert.ok(castVote(r, 'a', 'a')); assert.equal(castVote(r, 'a', 'b'), null); assert.ok(castVote(r, 'a', 'c'));
});
test('winning: no werewolves among the players', () => {
  let x = vote(table({ a: 'villager', b: 'seer', c: 'robber' }, ['werewolf', 'werewolf', 'drunk']), { a: 'b', b: 'c', c: 'a' }); assert.equal(x.outcome.village, true); assert.equal(x.winners.length, 3);
  x = vote(table({ a: 'villager', b: 'seer', c: 'robber' }, ['werewolf', 'werewolf', 'drunk']), { a: 'b', b: 'a', c: 'b' }); assert.deepEqual(x.winners, []);
});
test('winning: the minion', () => {
  let x = vote(table({ a: 'minion', b: 'werewolf', c: 'robber' }, C), { a: 'b', b: 'a', c: 'a' }); assert.deepEqual(x.dead, ['a']); assert.deepEqual(x.winners, ['a', 'b']);
  x = vote(table({ a: 'minion', b: 'seer', c: 'robber' }, C), { a: 'b', b: 'a', c: 'b' }); assert.deepEqual(x.winners, ['a'], 'alone, wins when someone else dies');
  x = vote(table({ a: 'minion', b: 'seer', c: 'robber' }, C), { a: 'b', b: 'a', c: 'a' }); assert.deepEqual(x.winners, [], 'alone and dead: nobody wins');
  x = vote(table({ a: 'minion', b: 'seer', c: 'robber' }, C), { a: 'b', b: 'c', c: 'a' }); assert.deepEqual(x.winners, ['b', 'c'], 'nobody dies: the village wins, the minion does not');
});
test('winning: the tanner', () => {
  let x = vote(table({ a: 'tanner', b: 'werewolf', c: 'minion' }, C), { a: 'b', b: 'a', c: 'a' }); assert.deepEqual(x.winners, ['a'], 'a dead tanner blocks the wolves and the minion');
  x = vote(table({ a: 'tanner', b: 'werewolf', c: 'seer', d: 'villager' }, C), { a: 'b', b: 'a', c: 'a', d: 'b' }); assert.deepEqual(x.winners, ['a', 'c', 'd']);
  x = vote(table({ a: 'tanner', b: 'minion', c: 'seer' }, C), { a: 'b', b: 'a', c: 'a' }); assert.deepEqual(x.winners, ['a', 'b'], 'with no wolves, the tanner dying is enough for the minion');
  x = vote(table({ a: 'tanner', b: 'werewolf', c: 'seer' }, C), { a: 'b', b: 'c', c: 'a' }); assert.deepEqual(x.winners, ['b'], 'an undead tanner just loses');
});
test('winning: the hunter takes their target along, and it can chain', () => {
  let x = vote(table({ a: 'hunter', b: 'werewolf', c: 'seer' }, C), { a: 'b', b: 'a', c: 'a' }); assert.deepEqual(x.dead, ['a', 'b']); assert.deepEqual(x.shots, [{ by: 'a', at: 'b' }]); assert.deepEqual(x.winners, ['a', 'c']);
  const r = table({ a: 'hunter', b: 'doppelganger', c: 'werewolf', d: 'seer', e: 'villager' }, C); openStep(r, 'doppelganger'); act(r, 'b', 'p:a');
  x = vote(r, { a: 'b', b: 'c', c: 'a', d: 'a', e: 'a' }); assert.deepEqual(x.dead, ['a', 'b', 'c']);
});
test('no votes at all: nobody dies', () => { const x = resolve(table({ a: 'villager', b: 'werewolf', c: 'seer' }, C)); assert.deepEqual(x.dead, []); assert.deepEqual(x.winners, ['b']); });

test('night: roles are called because of the deck, and steps never overlap', () => {
  const n = buildNight([...suggestedDeck(10), 'doppelganger'], 12, 0);
  assert.deepEqual(n.steps.map((s) => s.id), ['doppelganger', 'werewolf', 'minion', 'mason', 'seer', 'robber', 'troublemaker', 'drunk', 'insomniac', 'doppelinsomniac']);
  for (let i = 1; i < n.steps.length; i++) assert.equal(n.steps[i].from, n.steps[i - 1].to);
  for (let i = 1; i < n.lines.length; i++) assert.ok(n.lines[i].at >= n.lines[i - 1].at + n.lines[i - 1].ms - 1, `line ${n.lines[i].id} starts before ${n.lines[i - 1].id} ends`);
});
test('names: cleaned, limited, and the generator always fits', () => {
  assert.equal(cleanName('  Bob \n  the   Damp '), 'Bob the Damp'); assert.equal([...cleanName('🐺'.repeat(40))].length, NAME_MAX);
  for (let i = 0; i < 2000; i++) { const g = goofyName(); assert.ok(g.length <= NAME_MAX && g === cleanName(g), g); }
});
