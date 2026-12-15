// The goofy medieval name generator.

const TITLES = ['Sir', 'Dame', 'Lord', 'Lady', 'Brother', 'Sister', 'Baron', 'Squire', 'Friar', 'Duke', 'Old', 'Young', 'Count', 'Abbot'];
const FIRST = ['Odo', 'Agnes', 'Cuthbert', 'Maud', 'Wilfred', 'Hilda', 'Baldrick', 'Edith', 'Osbert', 'Gertrude', 'Egbert', 'Winifred', 'Godfrey', 'Beatrix', 'Ulric', 'Mildred', 'Percival', 'Ethel', 'Leofric', 'Griselda', 'Barnaby', 'Petronella', 'Dunstan', 'Ermintrude', 'Humphrey', 'Rosamund', 'Aldous', 'Millicent'];
const FOOD = ['Turnip', 'Pottage', 'Gruel', 'Mutton', 'Parsnip', 'Cabbage', 'Onion', 'Pudding', 'Trencher', 'Radish', 'Eel Pie', 'Crumpet'];
const EPITHETS = ['the Damp', 'the Unready', 'the Adequate', 'the Loud', 'the Gassy', 'the Unwashed', 'the Lost', 'the Sleepy', 'the Mostly Brave', 'the Late', 'the Sticky', 'the Confused', 'the Third Best', 'the Soggy', 'the Suspicious', 'the Hungry', 'the Short', 'the Wobbly', 'the Innocent'];
const SURNAME_A = ['Goose', 'Mud', 'Half', 'Bucket', 'Thistle', 'Wart', 'Badger', 'Pickle', 'Cow', 'Bog', 'Crumb', 'Tankard', 'Hog', 'Nettle', 'Turnip', 'Moss'];
const SURNAME_B = ['whistle', 'bottom', 'helm', 'wick', 'worth', 'sniffer', 'boot', 'breeches', 'wallop', 'shank', 'tickler', 'barrow', 'bonnet', 'wrangler'];
const PLACES = ['Mudford', 'Lower Bog', 'Grimsby', 'Puddlewick', 'Stenchford', 'Damp Hollow', 'Upper Swill', 'Hogsbottom', 'Little Doom'];

export const NAME_MAX = 22;

const pick = (list, rand) => list[Math.floor(rand() * list.length)];

export function goofyName(rand = Math.random) {
  for (let i = 0; i < 40; i++) {
    const kind = rand();
    let name;
    if (kind < 0.34) name = `${pick(TITLES, rand)} ${pick(FIRST, rand)} ${pick(EPITHETS, rand)}`;
    else if (kind < 0.6) name = `${pick(FIRST, rand)} ${pick(SURNAME_A, rand)}${pick(SURNAME_B, rand)}`;
    else if (kind < 0.8) name = `${pick(TITLES, rand)} ${pick(FOOD, rand)} ${pick(EPITHETS, rand)}`;
    else if (kind < 0.92) name = `${pick(FIRST, rand)} of ${pick(PLACES, rand)}`;
    else name = `${pick(TITLES, rand)} ${pick(SURNAME_A, rand)}${pick(SURNAME_B, rand)}`;
    if (name.length <= NAME_MAX) return name;
  }
  return 'Odo the Damp';
}

/** Tidies a typed name: single spaces, no control characters, limited length. */
export function cleanName(raw) {
  return String(raw ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()
    .split(/(?:)/u).slice(0, NAME_MAX).join('').trim();
}
