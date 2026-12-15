// The matching cards that everyone plays while asleep.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newBoard, turnOver, fit, boardSize } from '../../docs/js/ui/pairs.js';
import { seeded } from './harness.mjs';

test('cards: every picture appears exactly twice, in a new order each time', () => {
  const seen = new Set(); for (let i = 0; i < 200; i++) for (const n of [12, 14, 16, 18]) {
    const b = newBoard(n, seeded(i * 31 + n)), count = {}; for (const r of b.cards) count[r] = (count[r] || 0) + 1;
    assert.equal(b.cards.length, n); assert.ok(Object.values(count).every((k) => k === 2)); if (n === 16) seen.add(b.cards.join());
  }
  assert.ok(seen.size > 195);
});

test('cards: turning over, missing, matching and finishing', () => {
  const b = { cards: ['seer', 'drunk', 'seer', 'drunk'], up: [], found: [] };
  assert.equal(turnOver(b, 0).what, 'up'); assert.equal(turnOver(b, 0).what, 'nothing', 'the same card twice is not a pair');
  assert.equal(turnOver(b, 1).what, 'miss'); assert.deepEqual(b.up, [0, 1]);
  const r = turnOver(b, 2); assert.equal(r.what, 'up'); assert.deepEqual(r.down, [0, 1], 'a third card sends the other two back at once'); assert.deepEqual(b.up, [2]);
  const m = turnOver(b, 0); assert.equal(m.what, 'match'); assert.equal(m.done, false); assert.deepEqual(b.up, []); assert.equal(turnOver(b, 2).what, 'nothing', 'found cards stay put');
  turnOver(b, 1); assert.equal(turnOver(b, 3).done, true); assert.equal(turnOver(b, 9).what, 'nothing');
});

test('cards: tapping wildly never breaks a board', () => {
  for (let g = 0; g < 100; g++) { const rand = seeded(g), b = newBoard(16, rand); for (let i = 0; i < 4000 && b.found.length < 16; i++) { turnOver(b, Math.floor(rand() * 18) - 1); assert.ok(b.up.length <= 2); assert.equal(new Set(b.found).size, b.found.length); assert.equal(b.found.length % 2, 0); assert.ok(!b.up.some((x) => b.found.includes(x))); } assert.equal(b.found.length, 16); }
});

test('cards: every screen gets a full grid that fits and is easy to tap', () => {
  for (const [w, h] of [[296, 330], [351, 420], [366, 560], [406, 640], [640, 230], [820, 240], [780, 760], [880, 470], [880, 820]]) {
    const n = boardSize(w, h), { cols, rows, size } = fit(n, w, h); assert.equal(cols * rows, n, 'no gaps'); assert.ok(n % 2 === 0 && n >= 12);
    assert.ok(cols * size + 10 * (cols - 1) <= w + 0.5 && (rows * size) / (0.8 / 1.146) + 10 * (rows - 1) <= h + 0.5, `${w}x${h} fits`); assert.ok(size >= 48, `${w}x${h}: cards ${size.toFixed(0)} px wide`);
  }
});
