// Dummy players. They act at night, say what they claim to be, and vote.
// They are for testing and filling seats: they follow simple rules and don't really bluff.

import { ROLES } from './roles.js';
import { pSlot, slotPid, isCenter, CENTER_SLOTS, shuffle } from './round.js';

export const BOT_SPEEDS = {
  human: { name: 'Like a person', about: 'Takes time to think and talks one at a time', night: [0.25, 0.75], first: 7000, gap: [6500, 11000], vote: [4000, 13000], ready: [1800, 4200], card: [3000, 7000] },
  quick: { name: 'Quick', about: 'Short pauses, easy to follow', night: [0.15, 0.4], first: 2600, gap: [2400, 3600], vote: [1500, 4500], ready: [700, 1600], card: [1200, 2600] },
  instant: { name: 'Instant', about: 'No pauses at all', night: [0.03, 0.08], first: 500, gap: [120, 260], vote: [200, 700], ready: [100, 300], card: [150, 400] },
};
export const between = ([a, b], rand) => a + (b - a) * rand();
const pick = (list, rand) => list[Math.floor(rand() * list.length)];

/** Chooses a night action for a dummy player whose turn it is. */
export function botAct(r, pid, rand) {
  const t = r.turns[pid];
  if (!t || t.done) return null;
  const others = r.seats.filter((p) => p !== pid).map(pSlot);
  switch (t.kind) {
    case 'copy': return { kind: 'pick', slots: [pick(others, rand)] };
    case 'wolf': return rand() < 0.85 ? { kind: 'pick', slots: [pick(CENTER_SLOTS, rand)] } : { kind: 'skip' };
    case 'seer': return rand() < 0.65 ? { kind: 'pick', slots: [pick(others, rand)] } : { kind: 'pick', slots: shuffle(CENTER_SLOTS, rand).slice(0, 2) };
    case 'robber': return rand() < 0.9 ? { kind: 'pick', slots: [pick(others, rand)] } : { kind: 'skip' };
    case 'troublemaker': return rand() < 0.88 ? { kind: 'pick', slots: shuffle(others, rand).slice(0, 2) } : { kind: 'skip' };
    case 'drunk': return { kind: 'pick', slots: [pick(CENTER_SLOTS, rand)] };
    default: return null;
  }
}

const article = (role) => `${/^[aeiou]/i.test(ROLES[role].name) ? 'an' : 'a'} ${ROLES[role].name}`;

/**
 * What a dummy player says in the morning: a role to claim and a line to say.
 * `fact` is the part other dummies can act on when they vote.
 */
export function botClaim(r, pid, nameOf, rand) {
  const know = r.know[pid], find = (k) => know.find((e) => e.k === k), all = (k) => know.filter((e) => e.k === k);
  const dealt = r.dealt[pid], copied = find('copied')?.role;
  const role = dealt === 'doppelganger' && copied ? copied : dealt;
  const place = (slot) => (isCenter(slot) ? 'the center' : nameOf(slotPid(slot)));
  const robbed = find('robbed');
  const lie = () => {
    const seen = all('looked').find((e) => isCenter(e.slot) && ROLES[e.role].team === 'village');
    if (seen) return { role: seen.role, text: seen.role === 'villager' ? 'Villager. I slept all night.' : `I’m the ${ROLES[seen.role].name}. Nothing worth telling, though.` };
    return pick([
      { role: 'villager', text: 'Just a Villager. I slept like a stone.' },
      { role: 'villager', text: 'Villager here. Why is everyone looking at me?' },
    ], rand);
  };
  if (role === 'werewolf' || role === 'minion' || robbed?.role === 'werewolf') return lie();
  switch (role) {
    case 'seer': {
      const seen = all('looked');
      if (!seen.length) return { role, text: 'I’m the Seer, but I fell asleep before I looked at anything.' };
      const p = seen.find((e) => !isCenter(e.slot));
      if (p) return { role, text: `I’m the Seer. I looked at ${place(p.slot)}: ${ROLES[p.role].name}.`, fact: { pid: slotPid(p.slot), role: p.role } };
      return { role, text: `I’m the Seer. In the center I saw ${seen.map((e) => article(e.role)).join(' and ')}.` };
    }
    case 'robber': return robbed
      ? { role, text: `I’m the Robber. I robbed ${place(robbed.slot)}, so now I’m ${article(robbed.role)}.` }
      : { role, text: 'I’m the Robber. I didn’t take anything.' };
    case 'troublemaker': {
      const s = find('swapped');
      return s ? { role, text: `I’m the Troublemaker. I swapped ${place(s.slots[0])} and ${place(s.slots[1])}.`, swap: s.slots.map(slotPid) } : { role, text: 'I’m the Troublemaker. I left everyone alone, honest.' };
    }
    case 'drunk': return { role, text: 'I’m the Drunk. I took a card from the center and I have no idea what I am.' };
    case 'insomniac': {
      const w = find('woke');
      if (w?.role === 'werewolf') return lie();
      return { role, text: w?.changed ? `I’m the Insomniac, and I woke up as ${article(w.role)}. Somebody moved me.` : 'I’m the Insomniac. Nobody touched my card.' };
    }
    case 'mason': {
      const m = find('masons');
      return { role, text: m?.pids.length ? `I’m a Mason, and so is ${m.pids.map(nameOf).join(' and ')}.` : 'I’m a Mason. The other one must be in the center.', trust: m?.pids || [] };
    }
    case 'hunter': return { role, text: 'I’m the Hunter. Vote for me and I’m taking someone with me.' };
    case 'tanner': return { role: 'werewolf', text: pick(['Fine. I’m a Werewolf. Happy now?', 'I might have howled a little last night.'], rand) };
    default: return { role: 'villager', text: pick(['Villager. I heard nothing.', 'I’m a Villager. Somebody here snores.', 'Plain old Villager.'], rand) };
  }
}

/** Picks who a dummy player votes for, from what it knows and what the others said. */
export function botVote(r, pid, said, rand) {
  const others = r.seats.filter((p) => p !== pid);
  const score = Object.fromEntries(others.map((p) => [p, rand()]));
  const know = r.know[pid];
  const wolfSide = ['werewolf', 'minion'].includes(r.dealt[pid]) || know.some((e) => e.k === 'copied' && ['werewolf', 'minion'].includes(e.role));
  const friends = know.filter((e) => e.k === 'pack' || e.k === 'wolves').flatMap((e) => e.pids);
  const trusted = know.filter((e) => e.k === 'masons').flatMap((e) => e.pids);
  for (const p of friends) if (p in score) score[p] -= 6;
  for (const p of trusted) if (p in score) score[p] -= 3;
  if (!wolfSide) for (const e of know) if (e.k === 'looked' && !isCenter(e.slot) && slotPid(e.slot) in score) score[slotPid(e.slot)] += e.role === 'werewolf' ? 6 : -2;
  const claimed = {};
  for (const [p, c] of Object.entries(said)) {
    (claimed[c.role] ||= []).push(p);
    if (c.fact && c.fact.role === 'werewolf' && c.fact.pid in score) score[c.fact.pid] += 2.2;
    if (c.role === 'werewolf' && p in score) score[p] += rand() < 0.5 ? 1.2 : -0.4; // might be the Tanner
  }
  for (const [role, who] of Object.entries(claimed)) if (ROLES[role].max === 1 && who.length > 1) for (const p of who) if (p in score) score[p] += 1.1;
  return others.sort((a, b) => score[b] - score[a])[0];
}
