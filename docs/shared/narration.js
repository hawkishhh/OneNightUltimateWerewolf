// Everything the narrator says, and the fixed timetable for the night.
// The night never speeds up or slows down, so its length can't give anything away.

export const LINES = {
  deal: 'Take your card. Look once, and tell no one.',
  dusk: 'Night falls on the village. Close your eyes, all of you.',
  doppelganger_open: 'Doppelgänger, wake. Pick a neighbor, and become what they are.',
  doppelganger_act: 'If your new self has work tonight, do it now.',
  doppelganger_close: 'Doppelgänger, back to sleep.',
  werewolf_open: 'Werewolves, wake and find your pack. If you hunt alone, try the center.',
  werewolf_close: 'Werewolves, back to sleep.',
  minion_open: 'Minion, wake. These are the wolves you serve.',
  minion_close: 'Minion, back to sleep.',
  mason_open: 'Masons, wake. Find the one face you can trust.',
  mason_close: 'Masons, back to sleep.',
  seer_open: 'Seer, wake. One player’s secret, or two from the center.',
  seer_close: 'Seer, back to sleep.',
  robber_open: 'Robber, wake. Take a card if you dare, and see what you are now.',
  robber_close: 'Robber, back to sleep.',
  troublemaker_open: 'Troublemaker, wake. Two of your neighbors could trade places.',
  troublemaker_close: 'Troublemaker, back to sleep.',
  drunk_open: 'Drunk, wake. Trade your card for one in the center. No peeking.',
  drunk_close: 'Drunk, back to sleep.',
  insomniac_open: 'Insomniac, you never slept. Is your card still yours?',
  insomniac_close: 'Insomniac, close your eyes at last.',
  doppelinsomniac_open: 'Doppelgänger, if you copied the Insomniac, check your card.',
  doppelinsomniac_close: 'Doppelgänger, back to sleep.',
  dawn: 'The sun is up. Some of you are not who you were. Talk.',
  minute: 'One minute left.',
  vote: 'Enough talk. Everyone, choose.',
  reveal: 'Now show your votes.',
  win_village: 'A wolf is dead. The village wins.',
  win_peace: 'There were no wolves, and nobody died. The village wins.',
  win_pack: 'Every wolf is still alive. The pack wins.',
  win_minion: 'There were no wolves here at all. The Minion wins.',
  win_tanner: 'The Tanner wanted this. The Tanner wins.',
  win_tanner_village: 'A wolf is dead, and so is the Tanner. Both sides got what they wanted.',
  win_tanner_minion: 'There were no wolves. The Tanner and the Minion both win.',
  win_nobody: 'Nobody here was a wolf. Nobody wins.',
};

/** Rough speaking time in milliseconds. Recordings are fitted to it when they play. */
export const speakMs = (id, speed = 1) => Math.round((450 + LINES[id].length * 62) / speed);

// Night order. `roles` decides whether the step happens at all: it depends only on the deck,
// so a role lying in the center is still called and still gets its full time.
export const STEPS = [
  { id: 'doppelganger', role: 'doppelganger', active: true, double: true },
  { id: 'werewolf', role: 'werewolf', active: true },
  { id: 'minion', role: 'minion' },
  { id: 'mason', role: 'mason' },
  { id: 'seer', role: 'seer', active: true },
  { id: 'robber', role: 'robber', active: true },
  { id: 'troublemaker', role: 'troublemaker', active: true },
  { id: 'drunk', role: 'drunk', active: true },
  { id: 'insomniac', role: 'insomniac' },
  { id: 'doppelinsomniac', role: 'doppelganger', also: 'insomniac' },
];

const OPEN_AFTER = 1000;   // the fog lifts once the role's name has been said
const CLOSE_TAIL = 2700;   // time for "back to sleep" before the next role is called
const SECOND_LINE = 1600;  // the Doppelgänger's second instruction

export const stepsFor = (deck) => STEPS.filter((s) => deck.includes(s.role) && (!s.also || deck.includes(s.also)));

/** Roles that only look need less time than roles that choose. This is the same every game. */
export const stepSeconds = (step, roleSeconds) => (step.active ? roleSeconds : Math.max(6, Math.round(roleSeconds * 0.6)));

/** Builds the whole night up front from the deck and the settings. Nothing players do can change it. */
export function buildNight(deck, roleSeconds, start = 0, speed = 1) {
  let t = start;
  const lines = [{ id: 'dusk', at: t, ms: speakMs('dusk', speed) }];
  t += speakMs('dusk', speed) + 900;
  const steps = stepsFor(deck).map((s) => {
    const secs = stepSeconds(s, roleSeconds) * 1000;
    const from = t, open = from + OPEN_AFTER, mid = open + secs;
    lines.push({ id: s.id + '_open', at: from, ms: speakMs(s.id + '_open', speed), step: s.id });
    let close = mid, act = null;
    if (s.double) {
      lines.push({ id: 'doppelganger_act', at: mid + 100, ms: speakMs('doppelganger_act', speed), step: s.id });
      act = mid + SECOND_LINE; close = act + secs;
    }
    lines.push({ id: s.id + '_close', at: close + 100, ms: Math.min(CLOSE_TAIL - 200, speakMs(s.id + '_close', speed)), step: s.id });
    t = close + CLOSE_TAIL;
    return { id: s.id, role: s.role, from, open, ...(s.double ? { mid, act } : {}), close, to: t };
  });
  return { start, end: t + 300, steps, lines };
}

export const nightSeconds = (deck, roleSeconds, speed = 1) => Math.round(buildNight(deck, roleSeconds, 0, speed).end / 1000);

/**
 * The reveal after the vote, in milliseconds from its start. Server and players follow the same clock.
 * The Hunter's shot only gets its own moment when there is one.
 */
export function revealTimes(hasShot) {
  const x = hasShot ? 2100 : 0;
  return { line: 300, votes: 2100, fall: 5200, shot: 7200, flip: 7400 + x, win: 9700 + x, end: 13400 + x };
}

/** Which winning line fits the result. */
export function winLine(o) {
  if (o.tanner && o.village) return 'win_tanner_village';
  if (o.tanner && o.minionAlone) return 'win_tanner_minion';
  if (o.tanner) return 'win_tanner';
  if (o.village) return o.noWolves ? 'win_peace' : 'win_village';
  if (o.pack) return 'win_pack';
  if (o.minionAlone) return 'win_minion';
  return 'win_nobody';
}

// Narrator voices. The "cf" ones are recorded once by the server and are the same for everybody.
export const VOICES = [
  { id: 'zeus', name: 'Zeus', about: 'Deep and booming' },
  { id: 'angus', name: 'Angus', about: 'Irish storyteller' },
  { id: 'athena', name: 'Athena', about: 'Calm and British' },
  { id: 'luna', name: 'Luna', about: 'Light and friendly' },
  { id: 'device', name: 'Device voice', about: 'Whatever your own device speaks with' },
];
