// Sentences the game builds from what happened.

import { ROLES } from '../../shared/roles.js';
import { list } from './dom.js';

export const roleName = (r) => ROLES[r]?.name || '?';
export const the = (r) => `the ${roleName(r)}`;
export const CENTER = ['I', 'II', 'III'];
export const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const nameIn = (v, id) => (id === v.me.id ? 'you' : v.round?.names?.[id] || v.players.find((p) => p.id === id)?.name || 'someone');
export const slotName = (v, s) => (s.startsWith('c:') ? `center card ${CENTER[+s.slice(2)]}` : nameIn(v, s.slice(2)));
const owned = (n) => (n === 'you' ? 'your' : `${n}’s`);
const ran = (e) => (e.auto ? ' Your time ran out, so the game picked.' : '');

/** Your private reminder of the night, one line per entry. */
export function knowText(e, v) {
  const names = (ids) => list(ids.map((id) => nameIn(v, id)));
  switch (e.k) {
    case 'dealt': return `You were dealt ${the(e.role)}.`;
    case 'alone': return 'You were the only Werewolf awake.';
    case 'pack': return `Your pack: ${names(e.pids)}.`;
    case 'wolves': return e.pids.length ? `The Werewolves: ${names(e.pids)}.` : 'None of the other players was a Werewolf.';
    case 'masons': return e.pids.length ? `The other Mason${e.pids.length > 1 ? 's' : ''}: ${names(e.pids)}.` : 'The other Mason card is in the center.';
    case 'looked': return e.slot.startsWith('c:') ? `${cap(slotName(v, e.slot))} was ${the(e.role)}.` : `${cap(owned(slotName(v, e.slot)))} card was ${the(e.role)}.`;
    case 'robbed': return `You robbed ${slotName(v, e.slot)} and became ${the(e.role)}.`;
    case 'swapped': return `You swapped ${slotName(v, e.slots[0])} and ${slotName(v, e.slots[1])}.`;
    case 'drank': return `You swapped with ${slotName(v, e.slot)}.${ran(e)}`;
    case 'copied': return `You copied ${slotName(v, e.slot)}, so you’re ${the(e.role)}.${ran(e)}`;
    case 'woke': return e.changed ? `At the end, your card was ${the(e.role)}.` : `At the end, your card was still ${the(e.role)}.`;
    case 'skipped': return { seer: e.part ? 'You left it at one card.' : 'You didn’t look at any card.', robber: 'You didn’t rob anyone.', troublemaker: 'You didn’t swap anyone.', werewolf: 'You didn’t look at a center card.' }[e.role] || 'You did nothing.';
    default: return '';
  }
}

/** Captions for the replay of the night. */
export function logText(e, v, res) {
  const n = (id) => nameIn(v, id), who = (id, r) => `${cap(n(id))} (${roleName(r)})`, act = (id, one, many) => (n(id) === 'you' ? many : one), names = (ids) => list(ids.map(n));
  switch (e.k) {
    case 'start': return 'This is what everyone was dealt.';
    case 'end': return 'And this is where the cards ended up.';
    case 'copy': return `${who(e.by, 'doppelganger')} ${act(e.by, 'copies', 'copied')} ${slotName(v, e.slot)}: ${roleName(e.role)}.`;
    case 'wake': if (e.how === 'minion') return e.sees.length ? `${who(e.pids[0], 'minion')} ${act(e.pids[0], 'sees', 'saw')} the Werewolves: ${names(e.sees)}.` : `${who(e.pids[0], 'minion')} ${act(e.pids[0], 'finds', 'found')} no Werewolves.`; return e.pids.length > 1 ? `${e.how === 'mason' ? 'The Masons' : 'The Werewolves'} see each other: ${names(e.pids)}.` : `${cap(n(e.pids[0]))} ${act(e.pids[0], 'is', 'were')} the only ${e.how === 'mason' ? 'Mason' : 'Werewolf'} awake.`;
    case 'look': { const role = e.how === 'robber' ? null : e.how, own = e.slots[0] === 'p:' + e.by; if (e.how === 'robber') return `${cap(n(e.by))} ${act(e.by, 'looks', 'looked')} at the stolen card.`; if (own) return `${who(e.by, 'insomniac')} ${act(e.by, 'checks', 'checked')} ${act(e.by, 'their', 'your')} card.`; return `${who(e.by, role)} ${act(e.by, 'looks', 'looked')} at ${list(e.slots.map((s) => (s.startsWith('c:') ? slotName(v, s) : owned(slotName(v, s)) + ' card')))}.`; }
    case 'swap': if (e.how === 'robber') return `${who(e.by, 'robber')} ${act(e.by, 'takes', 'took')} ${owned(slotName(v, e.b))} card and ${act(e.by, 'leaves', 'left')} ${act(e.by, 'their', 'your')} own.`; if (e.how === 'troublemaker') return `${who(e.by, 'troublemaker')} ${act(e.by, 'swaps', 'swapped')} ${slotName(v, e.a)} and ${slotName(v, e.b)}.`; return `${who(e.by, 'drunk')} ${act(e.by, 'swaps', 'swapped')} with ${slotName(v, e.b)}.`;
    default: void res; return '';
  }
}

export function outcomeTitle(o) {
  if (o.tanner && o.village) return 'The village and the Tanner win'; if (o.tanner && o.minionAlone) return 'The Tanner and the Minion win'; if (o.tanner) return 'The Tanner wins';
  if (o.village) return 'The village wins'; if (o.pack) return 'The Werewolves win'; if (o.minionAlone) return 'The Minion wins'; return 'Nobody wins';
}
export function outcomeWhy(res, v) {
  const o = res.outcome, dead = res.dead.map((id) => `${cap(nameIn(v, id))} (${roleName(res.roles[id])})`), d = dead.length ? `${list(dead)} died.` : 'Nobody died.';
  if (o.village && o.noWolves) return 'There were no Werewolves at the table, and nobody died.'; if (o.noWolves && !o.village) return `${d} There were no Werewolves at the table.`; return d;
}
/** What to do right now, on your own turn. */
export function turnText(t, v) {
  const ids = Object.keys(t.marks || {}), names = list(ids.map((id) => nameIn(v, id)));
  if (t.kind === 'copy') return t.done ? `You’re now ${the(t.copied)}.` : 'Choose a player to copy. You have to pick someone.';
  if (t.step === 'werewolf') { if (!t.alone) return `Your pack: ${names}.`; if (t.done) return t.picks.length ? 'Remember that card.' : 'You’re hunting alone tonight.'; return 'You’re the only Werewolf awake. You may look at one center card.'; }
  if (t.role === 'minion') return ids.length ? `The Werewolves: ${names}. They don’t know about you.` : 'No other player is a Werewolf. You win if someone else dies.';
  if (t.role === 'mason' && t.step === 'mason') return ids.length ? `The other Mason${ids.length > 1 ? 's' : ''}: ${names}.` : 'Nobody else woke up. The other Mason card is in the center.';
  if (t.role === 'insomniac' && t.step !== 'doppelganger') return t.changed ? `Your card has changed. It’s ${the(Object.values(t.reveals)[0])} now.` : 'Your card is still yours.';
  if (t.kind === 'seer') { if (t.skipped || t.late) return t.picks.length ? 'You left it at one card.' : 'You looked at nothing.'; if (t.done) return 'Remember what you saw.'; return t.picks.length ? 'You may look at one more center card.' : 'Look at one player’s card, or at two from the center.'; }
  if (t.kind === 'robber') { if (t.done) return t.picks.length ? `You’re ${the(t.reveals['p:' + v.me.id])} now. You don’t use its ability.` : 'You left everyone’s cards alone.'; return 'You may take another player’s card and leave yours. Then you see your new card.'; }
  if (t.kind === 'troublemaker') { if (t.done) return t.picks.length ? `You swapped ${slotName(v, t.picks[0])} and ${slotName(v, t.picks[1])}.` : 'You left everyone’s cards alone.'; return 'You may swap the cards of two other players. You won’t see them.'; }
  if (t.kind === 'drunk') return t.done ? `You swapped with ${slotName(v, t.picks[0])}.${t.auto ? ' Your time ran out, so the game picked.' : ''} You don’t know what you are now.` : 'Choose a center card to swap with yours. You have to, and you won’t see it.';
  return t.copied ? `You copied ${the(t.copied)}. Nothing more to do now.` : 'Nothing to do now.';
}
export const turnTitle = (t) => (t.step === 'doppelganger' ? (t.second ? `You’re ${the(t.copied)}` : 'Doppelgänger, you’re awake') : t.step === 'doppelinsomniac' ? 'You copied the Insomniac' : `${roleName(t.role)}, you’re awake`);
