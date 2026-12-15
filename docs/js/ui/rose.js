// The rose window that tells the time at night. Each petal is a role, lit while that role is awake.

import { ROLES } from '../../shared/roles.js';
import { emblem, LEAD } from '../art.js';
import { mmss } from './dom.js';

const TAU = Math.PI * 2, R = 200;
const at = (a, r) => [+(Math.cos(a) * r).toFixed(2), +(Math.sin(a) * r).toFixed(2)];
const inner = (role) => emblem(role).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');

export class Rose {
  constructor(night) {
    this.night = night; const n = night.steps.length, el = (this.el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')); el.setAttribute('viewBox', '-226 -226 452 452'); el.setAttribute('class', 'rose'); el.setAttribute('role', 'img');
    const wide = Math.min(0.62, (TAU / n) * 0.5), med = Math.min(39, 132 * Math.sin(Math.min(Math.PI / n, 0.5)) * 0.92); let petals = '', back = '';
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU, b = ((i + 1) / 24) * TAU; back += `<path d="M0 0L${at(a, R)}L${at(b, R)}Z" fill="${['#141f42', '#1b2a56', '#17244c'][i % 3]}"/>`; }
    night.steps.forEach((s, i) => {
      const m = (i / n) * TAU - Math.PI / 2, a = m - wide, b = m + wide, d = `M${at(m, 66)}C${at(a * 0.45 + m * 0.55, 92)} ${at(a, 122)} ${at(a + wide * 0.12, 158)}C${at(a + wide * 0.35, 190)} ${at(m - wide * 0.2, 196)} ${at(m, 197)}C${at(m + wide * 0.2, 196)} ${at(b - wide * 0.35, 190)} ${at(b - wide * 0.12, 158)}C${at(b, 122)} ${at(b * 0.45 + m * 0.55, 92)} ${at(m, 66)}Z`, [cx, cy] = at(m, 146);
      petals += `<g class="petal" data-step="${s.id}" style="--o:${cx}px ${cy}px"><path class="pane" d="${d}"/><circle class="disc" cx="${cx}" cy="${cy}" r="${med}"/><g transform="translate(${cx - med * 0.7} ${cy - med * 0.7}) scale(${(med * 1.4) / 100})" stroke="${LEAD}" stroke-width="3" stroke-linejoin="round">${inner(s.id === 'doppelinsomniac' ? 'doppelganger' : s.role)}</g><circle class="left" cx="${cx}" cy="${cy}" r="${med + 5}" pathLength="100" transform="rotate(-90 ${cx} ${cy})"/></g>`;
    });
    el.innerHTML = `<title>Night clock</title><circle r="222" fill="${LEAD}"/><g stroke="${LEAD}" stroke-width="3">${back}</g><circle class="track" r="211"/><circle class="burn" r="211" pathLength="100" transform="rotate(-90)"/><g stroke="${LEAD}" stroke-width="5" stroke-linejoin="round">${petals}<circle class="hub" r="59"/></g><text class="time" y="3"></text><text class="small" y="25">to dawn</text>`;
    this.burn = el.querySelector('.burn'); this.time = el.querySelector('.time'); this.petals = [...el.querySelectorAll('.petal')].map((g, i) => ({ g, left: g.querySelector('.left'), s: night.steps[i] }));
  }
  tick(now) {
    const n = this.night, left = Math.max(0, Math.min(1, (n.end - now) / (n.end - n.start))), t = mmss(n.end - now); this.burn.style.strokeDashoffset = 100 * (1 - left); if (this.time.textContent !== t) this.time.textContent = t;
    let cur = null; for (const p of this.petals) { const st = now < p.s.from ? 'soon' : now < p.s.to ? 'lit' : 'past'; if (p.g.dataset.st !== st) p.g.dataset.st = st; if (st === 'lit') { cur = p.s; p.left.style.strokeDashoffset = 100 * (1 - Math.max(0, Math.min(1, (p.s.close - now) / (p.s.close - p.s.open)))); } }
    if (cur !== this.cur) { this.cur = cur; this.el.setAttribute('aria-label', cur ? `Night clock. ${ROLES[cur.role].name} is awake.` : 'Night clock'); } return cur;
  }
}
