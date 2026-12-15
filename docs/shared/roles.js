// Every role in the game, plus the rules about which decks are allowed.
// Used by the website and by the server, so both always agree.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const CENTER_CARDS = 3;

// team: whose side the card plays for. "copy" means it depends on who was copied.
// info: true when the role learns something or moves a card at night.
export const ROLES = {
  doppelganger: {
    name: 'Doppelgänger', team: 'copy', max: 1, info: true,
    short: 'Becomes a copy of another player.',
    detail: 'Must look at one other player’s card, and becomes that role, team included. If the copied role acts at night, she does it right away. Anyone who ends up with her card plays the copied role.',
  },
  werewolf: {
    name: 'Werewolf', team: 'werewolf', max: 2, info: true,
    short: 'Must survive the vote.',
    detail: 'Sees the other Werewolves. A Werewolf who wakes alone may look at one center card. Wins if no Werewolf dies.',
  },
  minion: {
    name: 'Minion', team: 'werewolf', max: 1, info: true,
    short: 'Protects the Werewolves.',
    detail: 'Sees who the Werewolves are, but they don’t know the Minion. Wins with the Werewolves, even by dying for them. If no player is a Werewolf, the Minion wins when anyone else dies.',
  },
  mason: {
    name: 'Mason', team: 'village', max: 2, info: true,
    short: 'Knows the other Mason.',
    detail: 'The Masons see each other. A Mason who wakes alone knows the other Mason card is in the center.',
  },
  seer: {
    name: 'Seer', team: 'village', max: 1, info: true,
    short: 'Looks at cards.',
    detail: 'May look at one other player’s card, or at two of the center cards.',
  },
  robber: {
    name: 'Robber', team: 'village', max: 1, info: true,
    short: 'Steals a card and looks at it.',
    detail: 'May swap cards with another player, then looks at the new card. Plays for the new card’s team from then on, but doesn’t use its ability.',
  },
  troublemaker: {
    name: 'Troublemaker', team: 'village', max: 1, info: true,
    short: 'Swaps two other players’ cards.',
    detail: 'May swap the cards of two other players, without looking at either.',
  },
  drunk: {
    name: 'Drunk', team: 'village', max: 1, info: true,
    short: 'Swaps with the center, blind.',
    detail: 'Must swap cards with one in the center, and doesn’t get to see the new one.',
  },
  insomniac: {
    name: 'Insomniac', team: 'village', max: 1, info: true,
    short: 'Checks their own card at the end.',
    detail: 'Looks at their own card once everyone else has finished, to see if it changed.',
  },
  hunter: {
    name: 'Hunter', team: 'village', max: 1, info: false,
    short: 'Takes someone along.',
    detail: 'If the Hunter dies, the player the Hunter voted for dies too.',
  },
  tanner: {
    name: 'Tanner', team: 'tanner', max: 1, info: false,
    short: 'Only wins by being voted out.',
    detail: 'On nobody’s side. Wins only by being voted out. While any player is a Werewolf, the Werewolves can’t win if the Tanner goes.',
  },
  villager: {
    name: 'Villager', team: 'village', max: 3, info: false,
    short: 'No ability. Just good ears.',
    detail: 'Sleeps all night. Has to listen, ask questions and work out who is lying.',
  },
};

export const ROLE_IDS = Object.keys(ROLES);

export const TEAMS = {
  village: { name: 'Village', goal: 'Vote out a Werewolf. If no player is a Werewolf, nobody should die.' },
  werewolf: { name: 'Werewolves', goal: 'Make sure no Werewolf dies.' },
  tanner: { name: 'Tanner', goal: 'Get voted out.' },
  copy: { name: 'Whoever you copy', goal: 'Win with the team of the card you copied.' },
};

// Cards are always listed in the same order, so the list never hints at who holds what.
export const sortDeck = (deck) => [...deck].sort((a, b) => ROLE_IDS.indexOf(a) - ROLE_IDS.indexOf(b));

export const countRoles = (deck) => deck.reduce((m, r) => ((m[r] = (m[r] || 0) + 1), m), {});

const V = 'villager', W = 'werewolf', M = 'mason';
const CORE = [W, W, 'seer', 'robber', 'troublemaker'];
const SUGGESTED = {
  3: [...CORE, V],
  4: [...CORE, V, V],
  5: [...CORE, V, V, V],
  6: [...CORE, 'drunk', 'insomniac', V, V],
  7: [...CORE, 'minion', 'drunk', 'insomniac', V, V],
  8: [...CORE, 'minion', M, M, 'drunk', 'insomniac', V],
  9: [...CORE, 'minion', M, M, 'drunk', 'insomniac', 'hunter', V],
  10: [...CORE, 'minion', M, M, 'drunk', 'insomniac', 'hunter', 'tanner', V],
};
export const suggestedDeck = (players) =>
  sortDeck(SUGGESTED[Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, players))]);

export const deckSize = (players) => players + CENTER_CARDS;

/**
 * Checks a deck against the number of players.
 * stops: problems that block the game. warns: things worth knowing that don't.
 */
export function checkDeck(deck, players) {
  const n = countRoles(deck), stops = [], warns = [];
  const need = deckSize(Math.max(players, MIN_PLAYERS)) - deck.length;
  const cards = (k) => (k === 1 ? '1 card' : `${k} cards`);
  if (players < MIN_PLAYERS) stops.push(`You need at least ${MIN_PLAYERS} players.`);
  if (need > 0) stops.push(`Add ${cards(need)}. The deck is always the number of players plus three.`);
  if (need < 0) stops.push(`Remove ${cards(-need)}. The deck is always the number of players plus three.`);
  if (!n.werewolf) stops.push('Add at least one Werewolf.');
  if (n.mason === 1) stops.push('Masons come as a pair. Add the second one or remove the first.');
  if (n.insomniac && !n.robber && !n.troublemaker) stops.push('The Insomniac needs a Robber or a Troublemaker, or their card can never change hands.');
  for (const [r, k] of Object.entries(n)) {
    if (!ROLES[r]) stops.push('The deck has an unknown card.');
    else if (k > ROLES[r].max) stops.push(`There are only ${ROLES[r].max} ${ROLES[r].name} cards.`);
  }
  if (!stops.length && !['seer', 'robber', 'troublemaker', 'doppelganger', 'mason'].some((r) => n[r])) {
    warns.push('Nobody on the village side learns anything at night with this deck, so there won’t be much to argue about.');
  }
  return { ok: stops.length === 0, need, stops, warns };
}

/** Says whether one more of a card may go in, and if not, why. */
export function canAdd(deck, role, players) {
  const n = countRoles(deck);
  if ((n[role] || 0) >= ROLES[role].max) return { ok: false, why: ROLES[role].max === 1 ? 'Already in the deck.' : `All ${ROLES[role].max} are in the deck.` };
  const room = deckSize(Math.max(players, MIN_PLAYERS)) - deck.length;
  const takes = role === 'mason' && !n.mason ? 2 : 1;
  if (room < takes) return { ok: false, why: takes === 2 && room === 1 ? 'Masons take two places.' : 'The deck is full. Remove a card first.' };
  return { ok: true, takes };
}
