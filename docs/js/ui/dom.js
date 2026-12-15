// A tiny way to draw the interface: write HTML as text, and only the parts that changed touch the page.
// Everything put into a template is escaped, so names and messages can never run as code.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Safe(s);
const put = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : v == null || v === false ? '' : esc(v));
export const html = (strings, ...vals) => new Safe(strings.reduce((a, s, i) => a + s + (i < vals.length ? put(vals[i]) : ''), ''));

const key = (n) => (n.nodeType === 1 ? n.getAttribute('data-key') || n.id || null : null);
const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && key(a) === key(b);
export function morph(el, content) { const t = document.createElement('template'); t.innerHTML = String(content).trim(); kids(el, t.content); }
function kids(old, next) {
  const want = [...next.childNodes], keyed = new Map(); for (const n of old.childNodes) { const k = key(n); if (k) keyed.set(k, n); }
  let cur = old.firstChild;
  for (const w of want) {
    const k = key(w); let hit = null;
    if (k && keyed.has(k) && same(keyed.get(k), w)) hit = keyed.get(k); else if (!k) { let c = cur; while (c && key(c)) c = c.nextSibling; if (c && same(c, w)) hit = c; }
    if (hit) { if (hit !== cur) old.insertBefore(hit, cur); else cur = cur.nextSibling; node(hit, w); } else old.insertBefore(w, cur);
  }
  while (cur) { const n = cur.nextSibling; old.removeChild(cur); cur = n; }
}
function node(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  if (a.hasAttribute('data-keep') && b.hasAttribute('data-keep')) return; // this part looks after itself
  const live = a === document.activeElement;
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'open') a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value && !(name === 'value' && live)) a.setAttribute(name, value);
  if (a.nodeName === 'INPUT' && !live) { const v = b.getAttribute('value') ?? ''; if (a.type === 'checkbox' || a.type === 'radio') a.checked = b.hasAttribute('checked'); else if (a.type !== 'file' && a.value !== v) a.value = v; }
  if (a.nodeName === 'SELECT' && !live) { kids(a, b); const o = [...b.options].find((x) => x.hasAttribute('selected')); if (o) a.value = o.value; return; }
  kids(a, b);
}

const I = (d, extra = '') => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}${extra}</svg>`);
export const icon = {
  mic: I('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>'), micOff: I('<path d="M9 6a3 3 0 0 1 6 0v5M15 14a3 3 0 0 1-6-1V9M5 11a7 7 0 0 0 11 5.5M19 11a7 7 0 0 1-.6 2.8M12 18v3M9 21h6M3 3l18 18"/>'),
  ear: I('<path d="M6 9a6 6 0 1 1 12 0c0 4-4 4.5-4 8a3 3 0 0 1-5.5 1.6M9 9a3 3 0 0 1 6 0c0 1.8-2 2-2 3.6"/>'), chat: I('<path d="M4 5h16v11H10l-5 4v-4H4z"/>'), emote: I('<circle cx="12" cy="4.5" r="2"/><path d="M4 8l5 1.5V14l-3 6M20 6l-5 3.5V14l4 5M9 9.5h6M9 14h6"/>'),
  outfit: I('<path d="M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0z"/>'), gear: I('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'), sound: I('<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
  soundOff: I('<path d="M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5"/>'),
  link: I('<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17"/>'), copy: I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>'), crown: raw('<svg class="i crown" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18L2 7l6 4 4-7 4 7 6-4-1 11z" fill="currentColor"/></svg>'),
  dice: I('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" stroke-width="3"/>'), x: I('<path d="M5 5l14 14M19 5L5 19"/>'), book: I('<path d="M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14"/>'), door: I('<path d="M14 4h5v16h-5M3 12h11M7 8l-4 4 4 4"/>'),
  lock: I('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), eye: I('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'), replay: I('<path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5"/>'), next: I('<path d="M5 5l8 7-8 7zM18 5v14"/>'), check: I('<path d="M4 12.5l5 5L20 6.5"/>'), plus: I('<path d="M12 5v14M5 12h14"/>'), minus: I('<path d="M5 12h14"/>'), cards: I('<rect x="4" y="6" width="10" height="14" rx="1.5"/><path d="M9 6l1-2 9 3-4 12-1-.3"/>'), sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'), moon: I('<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>'), full: I('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};
export const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
export const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

/** Where an element comes to rest on the screen, ignoring any slide-in that is still playing. */
export function restBox(el) {
  if (!el) return null; let left = 0, top = 0;
  for (let e = el; e; e = e.offsetParent) { left += e.offsetLeft - (e === el ? 0 : e.scrollLeft); top += e.offsetTop - (e === el ? 0 : e.scrollTop); }
  return { left, top, right: left + el.offsetWidth, bottom: top + el.offsetHeight };
}
