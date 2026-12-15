// The rules of a single round: dealing, night actions, votes and who wins.
// Pure game logic. It knows nothing about screens, networks or clocks.

import { ROLES, CENTER_CARDS, sortDeck } from './roles.js';

export const pSlot = (pid) => 'p:' + pid;
export const cSlot = (i) => 'c:' + i;
export const isCenter = (slot) => slot.startsWith('c:');
export const slotPid = (slot) => (slot.startsWith('p:') ? slot.slice(2) : null);
export const CENTER_SLOTS = Array.from({ length: CENTER_CARDS }, (_, i) => cSlot(i));

export function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Deals a new round. `want` can force a role for one player; only solo practice uses it. */
export function deal(id, seats, deck, rand, want = null) {
  const roles = shuffle(deck, rand);
  if (want && roles.includes(want.role)) {
    const at = seats.indexOf(want.pid), have = roles.indexOf(want.role);
    if (at >= 0) [roles[at], roles[have]] = [roles[have], roles[at]];
  }
  const r = { id, seats: [...seats], deck: sortDeck(deck), cards: {}, slots: {}, dealt: {}, know: {}, turns: {}, log: [], votes: {}, result: null };
  roles.forEach((role, i) => {
    const key = 'k' + i, slot = i < seats.length ? pSlot(seats[i]) : cSlot(i - seats.length);
    r.cards[key] = { role, as: null };
    r.slots[slot] = key;
    if (i < seats.length) r.dealt[seats[i]] = role;
  });
  for (const pid of seats) r.know[pid] = [{ k: 'dealt', role: r.dealt[pid] }];
  r.start = Object.fromEntries(Object.entries(r.slots).map(([s, k]) => [s, r.cards[k].role]));
  return r;
}

const faceAt = (r, slot) => r.cards[r.slots[slot]].role;

/** The role a card counts as. A copied Doppelgänger keeps her copied role, whoever holds the card. */
export const countsAs = (card) => (card.role === 'doppelganger' ? card.as || 'villager' : card.role);
export const roleNow = (r, pid) => countsAs(r.cards[r.slots[pSlot(pid)]]);

const copyOf = (r, pid) => (r.dealt[pid] === 'doppelganger' ? r.copied?.[pid]?.role || null : null);

/** Who is awake for a night step. This follows the card each player was dealt, not what it became. */
export function actorsFor(r, stepId) {
  const has = (role) => r.seats.filter((p) => r.dealt[p] === role);
  const copied = (role) => r.seats.filter((p) => copyOf(r, p) === role);
  switch (stepId) {
    case 'werewolf': return [...has('werewolf'), ...copied('werewolf')];
    case 'mason': return [...has('mason'), ...copied('mason')];
    case 'doppelinsomniac': return copied('insomniac');
    default: return has(stepId);
  }
}

const packOf = (r) => [...r.seats.filter((p) => r.dealt[p] === 'werewolf'), ...r.seats.filter((p) => copyOf(r, p) === 'werewolf')];
const remember = (r, pid, entry) => r.know[pid].push(entry);

function swap(r, a, b, by, how, auto = false) {
  [r.slots[a], r.slots[b]] = [r.slots[b], r.slots[a]];
  r.log.push({ k: 'swap', by, how, a, b, ...(auto ? { auto: true } : {}) });
}

// What each kind of turn allows. `must` turns are finished at random if the player runs out of time.
const KINDS = {
  copy: { must: true, targets: 'player' },
  wolf: { must: false, targets: 'center' },
  seer: { must: false, targets: 'any' },
  robber: { must: false, targets: 'player' },
  troublemaker: { must: false, targets: 'pair' },
  drunk: { must: true, targets: 'center' },
  look: { must: false, targets: 'none' },
};

function openTurn(r, pid, step, kind, role, extra = {}) {
  r.turns[pid] = { step, kind, role, must: KINDS[kind].must, targets: KINDS[kind].targets, done: kind === 'look', picks: [], reveals: {}, marks: {}, ...extra };
  return r.turns[pid];
}

const ABILITY = { seer: 'seer', robber: 'robber', troublemaker: 'troublemaker', drunk: 'drunk' };

/** Wakes everyone whose step it is. Returns the players who are awake. */
export function openStep(r, stepId) {
  const awake = actorsFor(r, stepId);
  for (const pid of awake) {
    if (stepId === 'doppelganger') openTurn(r, pid, stepId, 'copy', 'doppelganger');
    else if (stepId === 'werewolf') {
      const pack = packOf(r).filter((p) => p !== pid), alone = pack.length === 0;
      openTurn(r, pid, stepId, alone ? 'wolf' : 'look', 'werewolf', { marks: Object.fromEntries(pack.map((p) => [p, 'werewolf'])), alone });
      remember(r, pid, alone ? { k: 'alone' } : { k: 'pack', pids: pack });
    } else if (stepId === 'minion') sawPack(r, pid, stepId);
    else if (stepId === 'mason') {
      const others = awake.filter((p) => p !== pid);
      openTurn(r, pid, stepId, 'look', 'mason', { marks: Object.fromEntries(others.map((p) => [p, 'mason'])), alone: !others.length });
      remember(r, pid, { k: 'masons', pids: others });
    } else if (stepId === 'insomniac' || stepId === 'doppelinsomniac') {
      const face = faceAt(r, pSlot(pid));
      openTurn(r, pid, stepId, 'look', 'insomniac', { reveals: { [pSlot(pid)]: face }, changed: face !== r.dealt[pid] });
      remember(r, pid, { k: 'woke', role: face, changed: face !== r.dealt[pid] });
      r.log.push({ k: 'look', by: pid, how: 'insomniac', slots: [pSlot(pid)] });
    } else openTurn(r, pid, stepId, ABILITY[stepId], stepId);
  }
  if (stepId === 'werewolf') { const w = packOf(r); if (w.length) r.log.push({ k: 'wake', how: 'werewolf', pids: w }); }
  if (stepId === 'mason' && awake.length) r.log.push({ k: 'wake', how: 'mason', pids: awake });
  return awake;
}

function sawPack(r, pid, step) {
  const pack = packOf(r).filter((p) => p !== pid);
  openTurn(r, pid, step, 'look', 'minion', { marks: Object.fromEntries(pack.map((p) => [p, 'werewolf'])), alone: !pack.length });
  remember(r, pid, { k: 'wolves', pids: pack });
  r.log.push({ k: 'wake', how: 'minion', pids: [pid], sees: pack });
}

/** The Doppelgänger's second half: she uses the ability she copied, if it is one she uses right away. */
export function openSecondHalf(r) {
  const awake = actorsFor(r, 'doppelganger');
  for (const pid of awake) {
    const c = r.copied?.[pid];
    if (!c) continue;
    const reveals = r.turns[pid]?.reveals || {};
    if (ABILITY[c.role]) openTurn(r, pid, 'doppelganger', ABILITY[c.role], c.role, { reveals, copied: c.role, second: true });
    else if (c.role === 'minion') { sawPack(r, pid, 'doppelganger'); Object.assign(r.turns[pid], { reveals, copied: 'minion', second: true }); }
    else openTurn(r, pid, 'doppelganger', 'look', c.role, { reveals, copied: c.role, second: true });
  }
  return awake;
}

/**
 * Plays one night action. Returns null when it worked, or a short reason when it isn't allowed.
 * act: { kind: 'pick', slots: [...] } or { kind: 'skip' }
 */
export function play(r, pid, act, auto = false) {
  const t = r.turns[pid];
  if (!t) return 'It isn’t your turn.';
  if (t.done) return 'You’ve already acted.';
  if (act?.kind === 'skip') {
    if (t.must) return 'This card has to act.';
    t.done = true; t.skipped = true;
    remember(r, pid, { k: 'skipped', role: t.role, part: t.picks.length > 0 });
    return null;
  }
  const slots = Array.isArray(act?.slots) ? [...new Set(act.slots.map(String))] : [];
  const me = pSlot(pid);
  if (!slots.length || slots.some((s) => !(s in r.slots))) return 'Pick a card on the table.';
  if (slots.includes(me)) return 'Pick a card that isn’t yours.';
  const tag = auto ? { auto: true } : {};
  const [one] = slots;

  switch (t.kind) {
    case 'copy': {
      if (slots.length !== 1 || isCenter(one)) return 'Pick another player.';
      const role = faceAt(r, one), card = r.cards[r.slots[me]];
      card.as = role;
      r.copied = { ...(r.copied || {}), [pid]: { role, from: slotPid(one) } };
      t.reveals[one] = role; t.picks.push(one); t.done = true; t.copied = role; t.auto = auto;
      remember(r, pid, { k: 'copied', slot: one, role, ...tag });
      r.log.push({ k: 'copy', by: pid, slot: one, role, ...tag });
      return null;
    }
    case 'wolf': {
      if (slots.length !== 1 || !isCenter(one)) return 'Pick one card from the center.';
      reveal(r, t, pid, slots, 'werewolf'); t.done = true;
      return null;
    }
    case 'seer': {
      const players = slots.filter((s) => !isCenter(s)).length;
      if (players) {
        if (slots.length !== 1 || t.picks.length) return 'One player’s card, or two from the center. Not both.';
        reveal(r, t, pid, slots, 'seer'); t.done = true;
        return null;
      }
      const fresh = slots.filter((s) => !t.picks.includes(s));
      if (!fresh.length || t.picks.length + fresh.length > 2) return 'You can look at two center cards.';
      reveal(r, t, pid, fresh, 'seer'); t.done = t.picks.length === 2;
      return null;
    }
    case 'robber': {
      if (slots.length !== 1 || isCenter(one)) return 'Pick another player.';
      swap(r, me, one, pid, 'robber');
      const face = faceAt(r, me);
      t.reveals = { ...t.reveals, [me]: face }; delete t.reveals[one]; t.picks.push(one); t.done = true;
      remember(r, pid, { k: 'robbed', slot: one, role: face });
      r.log.push({ k: 'look', by: pid, how: 'robber', slots: [me] });
      return null;
    }
    case 'troublemaker': {
      if (slots.length !== 2 || slots.some(isCenter)) return 'Pick two other players.';
      swap(r, slots[0], slots[1], pid, 'troublemaker');
      t.picks.push(...slots); t.done = true; for (const s of slots) delete t.reveals[s];
      remember(r, pid, { k: 'swapped', slots });
      return null;
    }
    case 'drunk': {
      if (slots.length !== 1 || !isCenter(one)) return 'Pick one card from the center.';
      swap(r, me, one, pid, 'drunk', auto);
      t.picks.push(one); t.done = true; t.auto = auto;
      remember(r, pid, { k: 'drank', slot: one, ...tag });
      return null;
    }
    default: return 'There’s nothing to do right now.';
  }
}

function reveal(r, t, pid, slots, how) {
  for (const s of slots) {
    const role = faceAt(r, s);
    t.reveals[s] = role; t.picks.push(s);
    remember(r, pid, { k: 'looked', slot: s, role });
  }
  r.log.push({ k: 'look', by: pid, how, slots: [...slots] });
}

/** A fair random choice for a role that must act but ran out of time. */
export function autoPick(r, pid, rand) {
  const t = r.turns[pid];
  if (!t || t.done || !t.must) return false;
  const from = t.targets === 'center' ? CENTER_SLOTS : r.seats.filter((p) => p !== pid).map(pSlot);
  return play(r, pid, { kind: 'pick', slots: [from[Math.floor(rand() * from.length)]] }, true) === null;
}

/** Time is up for whoever is awake. Required actions are played at random, optional ones are skipped. */
export function timeUp(r, pids, rand) {
  for (const pid of pids) {
    const t = r.turns[pid];
    if (!t || t.done) continue;
    if (t.must) autoPick(r, pid, rand);
    else { t.done = true; t.late = true; remember(r, pid, { k: 'skipped', role: t.role, late: true, part: t.picks.length > 0 }); }
  }
}

export function closeStep(r) { r.turns = {}; }

/** Casts a vote. You can't vote for yourself, and a vote can't be changed. */
export function castVote(r, pid, target) {
  if (!r.seats.includes(pid)) return 'You’re not in this round.';
  if (r.votes[pid]) return 'You’ve already voted.';
  if (!r.seats.includes(target)) return 'Pick a player at the table.';
  if (target === pid) return 'You can’t vote for yourself.';
  r.votes[pid] = target;
  return null;
}

/** Counts the votes, works out who dies and who wins. */
export function resolve(r) {
  const counts = Object.fromEntries(r.seats.map((p) => [p, 0]));
  for (const t of Object.values(r.votes)) counts[t]++;
  const top = Math.max(0, ...Object.values(counts));
  const voted = top > 1 ? r.seats.filter((p) => counts[p] === top) : [];
  const dead = [...voted], shots = [];
  for (let i = 0; i < dead.length; i++) {
    const p = dead[i], target = r.votes[p];
    if (roleNow(r, p) === 'hunter' && target && !dead.includes(target)) { dead.push(target); shots.push({ by: p, at: target }); }
  }
  const roles = Object.fromEntries(r.seats.map((p) => [p, roleNow(r, p)]));
  const are = (role) => r.seats.filter((p) => roles[p] === role);
  const died = (p) => dead.includes(p);
  const wolves = are('werewolf'), minions = are('minion'), tanners = are('tanner');
  const wolfDied = wolves.some(died), tannerDied = tanners.some(died), noWolves = wolves.length === 0;

  const village = wolfDied || (noWolves && dead.length === 0);
  const pack = !noWolves && !wolfDied && !tannerDied;
  // With no Werewolves among the players, the Minion wins when anyone but a Minion dies, the Tanner included.
  const minionAlone = noWolves && minions.length > 0 && dead.some((p) => !minions.includes(p));

  const winners = r.seats.filter((p) => {
    const role = roles[p], team = ROLES[role].team;
    if (team === 'village') return village;
    if (role === 'werewolf') return pack;
    if (role === 'minion') return pack || minionAlone;
    return died(p); // Tanner
  });
  r.result = {
    counts, voted, dead, shots, roles, winners,
    outcome: { village, pack, minionAlone, tanner: tannerDied, noWolves },
    end: Object.fromEntries(Object.entries(r.slots).map(([s, k]) => [s, r.cards[k].role])),
    start: r.start, copied: r.copied || {}, votes: { ...r.votes }, log: r.log, dealt: r.dealt,
  };
  return r.result;
}
