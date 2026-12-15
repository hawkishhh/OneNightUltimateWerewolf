// What a character can wear. Every part fits every body, because they all share one skeleton.

export const LOOK = {
  face: { knight: 'Blond', barbarian: 'Bearded', mage: 'Stern', rogue: 'Scarred' },
  hat: { none: 'Nothing', helmet: 'Knight’s helm', bear: 'Bear hood', wizard: 'Wizard’s hat', hood: 'Ranger’s hood' },
  body: { knight: 'Plate armor', barbarian: 'Furs', mage: 'Robe', rogue: 'Tunic' },
  cape: { none: 'Nothing', knight: 'Long cape', barbarian: 'Fur cape', mage: 'Short cape', rogue: 'Traveling cloak' },
  hand: { none: 'Nothing', sword: 'Sword', greatsword: 'Greatsword', axe: 'Axe', greataxe: 'Greataxe', mug: 'Tankard', staff: 'Staff', wand: 'Wand', book: 'Spellbook', knife: 'Dagger', crossbow: 'Crossbow' },
  off: { none: 'Nothing', badge: 'Heater shield', square: 'Square shield', round: 'Round shield', spiked: 'Studded shield', viking: 'Painted shield' },
  dye: { original: 'Original', crimson: 'Crimson', amber: 'Amber', moss: 'Moss', teal: 'Teal', azure: 'Azure', violet: 'Violet', rose: 'Rose', ash: 'Ash' },
  skin: { light: 'Light', tan: 'Tan', olive: 'Olive', brown: 'Brown', deep: 'Deep', goblin: 'Goblin' },
  hair: { original: 'Original', black: 'Black', brown: 'Brown', red: 'Red', blond: 'Blond', white: 'White' },
};

const base = { dye: 'original', skin: 'light', hair: 'original' };
export const PRESETS = [
  { id: 'knight', name: 'Knight', look: { ...base, face: 'knight', hat: 'helmet', body: 'knight', cape: 'knight', hand: 'sword', off: 'badge' } },
  { id: 'barbarian', name: 'Barbarian', look: { ...base, face: 'barbarian', hat: 'bear', body: 'barbarian', cape: 'barbarian', hand: 'axe', off: 'viking' } },
  { id: 'mage', name: 'Mage', look: { ...base, face: 'mage', hat: 'wizard', body: 'mage', cape: 'mage', hand: 'staff', off: 'none' } },
  { id: 'rogue', name: 'Rogue', look: { ...base, face: 'rogue', hat: 'none', body: 'rogue', cape: 'rogue', hand: 'knife', off: 'none' } },
  { id: 'ranger', name: 'Ranger', look: { ...base, face: 'rogue', hat: 'hood', body: 'rogue', cape: 'rogue', hand: 'crossbow', off: 'none', skin: 'tan' } },
  { id: 'innkeeper', name: 'Innkeeper', look: { ...base, face: 'barbarian', hat: 'none', body: 'rogue', cape: 'none', hand: 'mug', off: 'none', dye: 'amber', hair: 'brown' } },
  { id: 'squire', name: 'Squire', look: { ...base, face: 'knight', hat: 'none', body: 'barbarian', cape: 'none', hand: 'none', off: 'square', dye: 'teal', skin: 'brown', hair: 'black' } },
  { id: 'scholar', name: 'Scholar', look: { ...base, face: 'mage', hat: 'none', body: 'mage', cape: 'knight', hand: 'book', off: 'none', dye: 'crimson', skin: 'deep' } },
];

/** Keeps only known options, so a strange look can never reach other players. */
export function cleanLook(raw) {
  const out = { ...PRESETS[0].look };
  for (const k of Object.keys(LOOK)) if (raw && Object.hasOwn(LOOK[k], raw[k])) out[k] = raw[k];
  return out;
}

export function randomLook(rand = Math.random) {
  const pick = (o) => { const k = Object.keys(o); return k[Math.floor(rand() * k.length)]; };
  return Object.fromEntries(Object.entries(LOOK).map(([k, o]) => [k, pick(o)]));
}

export const EMOTES = [
  { id: 'dance', name: 'Dance' },
  { id: 'wave', name: 'Wave' },
  { id: 'dab', name: 'Dab' },
  { id: 'flop', name: 'Flop' },
];
