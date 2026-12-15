// Matching cards, the quiet game for the night. Everyone who is asleep has cards to turn over,
// so a finger moving on a screen gives nobody away. It makes no sound, sends nothing to anyone,
// and puts itself aside the moment a role is called.

import { ROLES, ROLE_IDS } from '../../shared/roles.js';

const RATIO = 0.8 / 1.146; // the same shape as the cards on the table
const SIZES = [18, 16, 14, 12]; // cards on a board

export const shuffled = (list, rand = Math.random) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** A new board. Every picture on it appears exactly twice. */
export const newBoard = (count, rand) => { const pics = shuffled(ROLE_IDS, rand).slice(0, count / 2); return { cards: shuffled([...pics, ...pics], rand), up: [], found: [] }; };

/** Turns card i over and says what came of it. `down` lists cards that had to go back first. */
export function turnOver(b, i) {
  const open = b.up; if (!(i in b.cards) || b.found.includes(i) || (open.length === 1 && open[0] === i)) return { what: 'nothing', down: [] };
  const down = open.length === 2 ? open : []; if (down.length) b.up = []; if (down.includes(i)) return { what: 'down', down };
  b.up = [...b.up, i]; if (b.up.length === 1) return { what: 'up', down };
  const [x, y] = b.up; if (b.cards[x] !== b.cards[y]) return { what: 'miss', down, pair: [x, y] };
  b.up = []; b.found = [...b.found, x, y]; return { what: 'match', down, pair: [x, y], done: b.found.length === b.cards.length };
}

/** The rows and columns that give these cards the most room. */
export function fit(count, w, h, gap = 10, most = 116) {
  let best = { cols: count, rows: 1, size: 0 };
  for (let cols = 2; cols <= count; cols++) { if (count % cols) continue; const rows = count / cols, size = Math.min(most, (w - gap * (cols - 1)) / cols, ((h - gap * (rows - 1)) / rows) * RATIO); if (size > best.size + 0.01) best = { cols, rows, size }; }
  return best;
}
/** As many cards as still make easy targets for a thumb. */
export const boardSize = (w, h) => SIZES.find((n) => fit(n, w, h).size >= (w * h > 360000 ? 92 : 74)) || SIZES.at(-1);

const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, move = (el, steps, how) => el.animate(steps, calm ? { ...how, duration: 1, delay: 0 } : how);

export class Pairs {
  /** face(role) and back give the addresses of the card pictures. */
  constructor({ face, back }) {
    this.face = face; this.back = back; this.board = null; this.spots = []; this.shown = false; this.taps = 0; this.waits = new Set();
    this.el = Object.assign(document.createElement('div'), { className: 'felt' });
    this.el.addEventListener('click', (e) => { const c = e.target.closest('.pc'); if (c) this.tap(+c.dataset.i); });
    this.watch = new ResizeObserver(() => { if (this.measure() && this.board) this.place(); }); this.watch.observe(this.el);
  }
  close() { this.watch.disconnect(); for (const t of this.waits) clearTimeout(t); this.waits.clear(); this.el.remove(); }
  after(ms, f) { const t = setTimeout(() => { this.waits.delete(t); f(); }, ms); this.waits.add(t); }
  measure() { const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h || (w === this.w && h === this.h)) return false; this.w = w; this.h = h; return true; }

  // ---------- laying out ----------
  start() { this.board = newBoard(boardSize(this.w, this.h)); this.build(); this.place(); if (this.shown) this.dealOut(); }
  build() {
    this.el.replaceChildren(...this.board.cards.map((role, i) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'pc', draggable: false }); b.dataset.i = i;
      b.innerHTML = `<span class="flip"><img class="b" src="${this.back}" alt="" draggable="false"><img class="f" src="${this.face(role)}" alt="" draggable="false"></span>`; return b;
    })); this.cards = [...this.el.children]; this.mark();
  }
  place() {
    const n = this.board.cards.length, gap = 10, { cols, rows, size } = fit(n, this.w, this.h, gap), tall = size / RATIO, left = (this.w - cols * size - gap * (cols - 1)) / 2, top = (this.h - rows * tall - gap * (rows - 1)) / 2;
    this.el.style.setProperty('--cw', `${size.toFixed(1)}px`); this.el.style.setProperty('--ch', `${tall.toFixed(1)}px`);
    this.spots = this.board.cards.map((_, i) => [left + (i % cols) * (size + gap), top + Math.floor(i / cols) * (tall + gap)]); this.pile = [this.w / 2 - size / 2, this.h - tall * 0.4]; this.size = [size, tall];
    this.cards.forEach((c, i) => { c.style.transform = this.at(i); });
  }
  at(i, more = '') { const [x, y] = this.spots[i]; return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${more}`; }
  /** Where the cards lie on the screen, as parts of its width and height. */
  places() { if (!this.board) this.start(); const b = this.el.getBoundingClientRect(), [w, h] = this.size; return this.spots.map(([x, y]) => [(b.left + x) / innerWidth, (b.top + y) / innerHeight, w / innerWidth, h / innerHeight]); }
  mark() { const b = this.board; this.cards.forEach((c, i) => { const found = b.found.includes(i), up = found || b.up.includes(i); c.classList.toggle('up', up); c.classList.toggle('found', found); c.setAttribute('aria-label', `Card ${i + 1}, ${up ? ROLES[b.cards[i]].name : 'face down'}`); }); }

  // ---------- moving ----------
  from(i) { const turn = ((i * 37) % 23) - 11; return `translate(${this.pile[0]}px, ${this.pile[1]}px) rotate(${turn}deg) scale(.86)`; }
  dealOut() { this.cards.forEach((c, i) => { for (const a of c.getAnimations()) if (a.id) a.cancel(); move(c, [{ transform: this.from(i), opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: this.at(i), opacity: 1 }], { id: 'deal', duration: 520, delay: 40 + i * 30, easing: 'cubic-bezier(.2,.9,.25,1.04)', fill: 'backwards' }); }); }
  gather() { const n = this.cards.length; this.cards.forEach((c, i) => move(c, [{ transform: this.at(i), opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: this.from(i), opacity: 0 }], { id: 'gather', duration: 360, delay: (n - 1 - i) * 12, easing: 'cubic-bezier(.5,0,.75,.35)', fill: 'forwards' })); return 360 + n * 12; }

  /** Shown while you sleep, put aside while you're awake. The board waits exactly as you left it. */
  show(on) {
    if (on === this.shown) return; this.shown = on; if (!on) { if (this.board) this.gather(); return; }
    this.measure(); if (!this.board) this.start(); else { this.place(); this.dealOut(); }
  }
  tap(i) {
    if (!this.shown || !this.board || this.dealing) return; const b = this.board, r = turnOver(b, i); if (r.what === 'nothing') return; this.taps++; this.turnId = (this.turnId || 0) + 1; const id = this.turnId; this.mark(); this.onTap?.();
    if (r.what !== 'down') move(this.cards[i], [{ transform: this.at(i) }, { transform: this.at(i, 'translateY(-7px) scale(1.08)'), offset: 0.45 }, { transform: this.at(i) }], { duration: 380, easing: 'ease-out' });
    if (r.what === 'match') for (const [k, j] of r.pair.entries()) move(this.cards[j], [{ transform: this.at(j) }, { transform: this.at(j, `rotate(${k ? 3 : -3}deg) scale(1.13)`), offset: 0.4 }, { transform: this.at(j) }], { duration: 560, delay: 300, easing: 'ease-in-out' });
    if (r.what === 'miss') this.after(950, () => { if (id !== this.turnId || this.board !== b) return; for (const j of r.pair) move(this.cards[j], [0, -4, 4, -3, 0].map((d) => ({ transform: this.at(j, `translateX(${d}px)`) })), { duration: 240 }); this.after(170, () => { if (id !== this.turnId || this.board !== b) return; b.up = []; this.mark(); }); });
    if (r.done) { this.dealing = true; this.after(1250, () => { this.cards.forEach((c, j) => { c.style.setProperty('--wait', `${j * 24}ms`); c.classList.remove('up', 'found'); }); this.after(560 + this.cards.length * 24, () => { const t = this.shown ? this.gather() : 0; this.after(t + 60, () => { this.dealing = false; this.start(); }); }); }); }
  }
}
