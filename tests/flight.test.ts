import { expect, test } from 'vitest';
import { across, ACROSS, APART, darkAt, placed, SPACE, STARS } from '../src/trip/flight';

test('the flight begins on one world and ends on the other, each as large as a globe at rest', () => {
  expect(across(0)).toEqual({ x: 0, zoom: 1, drift: 0 });
  expect(across(1).x).toBe(APART);
  expect(across(1).zoom).toBeCloseTo(1, 12);
  const at = { cx: 500, cy: 300, r: 200 };
  expect(placed(0, 0, at)).toEqual({ x: 500, y: 300, r: 200 });
  const arrived = placed(1, 1, at);
  expect([arrived.x, arrived.y, arrived.r].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([500, 300, 200]);
});

test('half way both worlds are small and in the picture, one to each side of the middle', () => {
  const at = { cx: 500, cy: 300, r: 200 };
  const [left, right] = [placed(0, 0.5, at), placed(1, 0.5, at)];
  expect(left.r).toBeLessThan(20);
  expect(left.r).toBeCloseTo(right.r, 9);
  expect(500 - left.x).toBeCloseTo(right.x - 500, 9);
  expect(left.x - left.r).toBeGreaterThan(0);
  expect(right.x + right.r).toBeLessThan(1000);
});

test('the view only moves on, and pulls back before it closes in', () => {
  let last = across(0);
  for (let u = 0.05; u <= 1; u += 0.05) { const now = across(u); expect(now.x).toBeGreaterThanOrEqual(last.x); last = now; }
  expect(across(0.25).zoom).toBeLessThan(1);
  expect(across(0.5).zoom).toBeLessThan(across(0.25).zoom);
  expect(across(0.75).zoom).toBeCloseTo(across(0.25).zoom, 9);
});

test('the page is light for the first half of a fold and dark at its end, and the stars are the same every time', () => {
  expect([darkAt(0), darkAt(0.5), darkAt(0.75), darkAt(1)]).toEqual([0, 0, 0.5, 1]);
  expect(STARS).toHaveLength(170);
  expect(STARS.every((s) => s.x >= 0 && s.x < 1 && s.y >= 0 && s.y < 1)).toBe(true);
  // Each has how near it is, from the farthest to the nearest, and a size; and no two are in one place.
  expect(STARS.every((s) => s.depth > 0 && s.depth <= 1 && s.size > 0)).toBe(true);
  expect(new Set(STARS.map((s) => `${s.x},${s.y}`)).size).toBe(170);
  expect([ACROSS, APART, SPACE]).toEqual([2200, 14, '#0b1020']);
});
