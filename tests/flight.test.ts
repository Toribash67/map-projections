import { expect, test } from 'vitest';
import { BODIES, BODY_IDS } from '../src/bodies/body';
import { across, ACROSS, DRIFT, DUSK, GAP, pathOf, placed, sighted, SPACE, STARS, viewAt } from '../src/trip/flight';

// The worlds' true radii in the order of the row, and a window 1000 wide with a globe of radius 200 at rest in its middle.
const RADII = BODY_IDS.map((id) => BODIES[id].radiusKm);
const [WIDTH, REST] = [1000, { cx: 500, cy: 300, r: 200 }];
const of = (id: (typeof BODY_IDS)[number]) => BODY_IDS.indexOf(id);
const path = (from: (typeof BODY_IDS)[number], to: (typeof BODY_IDS)[number], width = WIDTH, rest = REST) => pathOf(RADII, of(from), of(to), width, rest);
const round = (v: number) => Math.round(v * 1e6) / 1e6;

test('the worlds are in a row outwards from the Sun, each at its true size beside the others, with the same sky between neighbours', () => {
  const { row } = path('earth', 'mars');
  expect(row.map((world) => round(world.r))).toEqual(RADII.map((km) => round(km / 6371)));
  // The Earth is the largest, and the Moon not much over a quarter of it.
  expect(row[of('earth')]!.r).toBe(1);
  expect(row[of('moon')]!.r).toBeCloseTo(0.2727, 4);
  for (let i = 1; i < row.length; i++) expect(row[i]!.x - row[i]!.r - (row[i - 1]!.x + row[i - 1]!.r)).toBeCloseTo(GAP, 9);
});

test.each([['earth', 'mars'], ['mars', 'earth'], ['moon', 'earth'], ['mercury', 'mars'], ['venus', 'mercury']] as const)('the flight from %s to %s begins on one and ends on the other, each as large as a globe at rest', (from, to) => {
  const way = path(from, to);
  const [left, arrived] = [placed(way, of(from), 0, REST), placed(way, of(to), 1, REST)];
  expect([left.x, left.y, left.r].map(round)).toEqual([500, 300, 200]);
  expect([arrived.x, arrived.y, arrived.r].map(round)).toEqual([500, 300, 200]);
  // Before it sets off and when it has arrived no other world is in the picture.
  for (const u of [0, 1]) {
    const there = BODY_IDS.map((_, which) => placed(way, which, u, REST)).filter((at) => at.x + at.r > 0 && at.x - at.r < WIDTH);
    expect(there).toHaveLength(1);
  }
});

test('at every moment the worlds are at their true sizes beside each other', () => {
  const way = path('mercury', 'mars');
  for (const u of [0, 0.2, 0.5, 0.9, 1]) {
    const radii = BODY_IDS.map((_, which) => placed(way, which, u, REST).r);
    for (const [which, r] of radii.entries()) expect(r / radii[of('earth')]!).toBeCloseTo(RADII[which]! / 6371, 9);
  }
});

test('half way between neighbours both are in the picture, one to each side of the middle, and at least five times smaller than at rest', () => {
  const way = path('earth', 'moon');
  const [earth, moon] = [placed(way, of('earth'), 0.5, REST), placed(way, of('moon'), 0.5, REST)];
  expect(500 - earth.x).toBeCloseTo(moon.x - 500, 9);
  expect(earth.x - earth.r).toBeGreaterThan(0);
  expect(moon.x + moon.r).toBeLessThan(WIDTH);
  expect(Math.sqrt(earth.r * moon.r)).toBeLessThanOrEqual(200 / 5 + 1e-9);
  expect(moon.r / earth.r).toBeCloseTo(1737.4 / 6371, 9);
});

test('half way along the whole row every world is in the picture, and the two at its ends are within four fifths of its width', () => {
  for (const width of [1000, 400]) {
    const rest = { cx: width / 2, cy: 300, r: Math.min(200, width * 0.45) };
    const way = path('mercury', 'mars', width, rest);
    const at = BODY_IDS.map((_, which) => placed(way, which, 0.5, rest));
    for (const each of at) expect(each.x - each.r >= 0 && each.x + each.r <= width).toBe(true);
    expect(at.at(-1)!.x + at.at(-1)!.r - (at[0]!.x - at[0]!.r)).toBeCloseTo(0.8 * width, 6);
    expect(sighted(way, width, rest)).toEqual([true, true, true, true, true]);
  }
});

test('a flight has in sight the two worlds it is between and those it passes, and one towards the Sun goes to the left', () => {
  expect(sighted(path('earth', 'mars'), WIDTH, REST).slice(of('earth'))).toEqual([true, true, true]);
  expect(sighted(path('mars', 'venus'), WIDTH, REST).slice(of('venus'))).toEqual([true, true, true, true]);
  const [out, back] = [path('earth', 'mars'), path('mars', 'earth')];
  expect(across(out, 1).x).toBeGreaterThan(across(out, 0).x);
  expect(across(back, 1).x).toBeLessThan(across(back, 0).x);
});

test('the view only moves on, and pulls back before it closes in', () => {
  const way = path('venus', 'mars');
  let last = across(way, 0);
  for (let u = 0.05; u <= 1; u += 0.05) { const now = across(way, u); expect(now.x).toBeGreaterThanOrEqual(last.x); last = now; }
  // Venus, which is left, shrinks as the view pulls back, and Mars, which is arrived at, grows as it closes in: half way both are small.
  const sizes = (which: number, us: number[]) => us.map((u) => placed(way, which, u, REST).r);
  const [leaving, arriving] = [sizes(of('venus'), [0, 0.1, 0.25, 0.4]), sizes(of('mars'), [0.6, 0.75, 0.9, 1])];
  expect(leaving).toEqual([...leaving].sort((a, b) => b - a));
  expect(arriving).toEqual([...arriving].sort((a, b) => a - b));
  expect(Math.max(placed(way, of('venus'), 0.5, REST).r, placed(way, of('mars'), 0.5, REST).r)).toBeLessThan(200 / 3);
});

test('in a window so wide that a neighbour would be in the picture at rest, the worlds are further apart', () => {
  const [width, rest] = [3000, { cx: 1500, cy: 300, r: 200 }];
  for (const [from, to] of [['earth', 'venus'], ['venus', 'earth'], ['earth', 'moon']] as const) {
    const way = path(from, to, width, rest);
    const there = BODY_IDS.map((_, which) => placed(way, which, 0, rest)).filter((at) => at.x + at.r > 0 && at.x - at.r < width);
    expect(there).toHaveLength(1);
  }
});

test('a flight that is left part of the way for another world goes on from where the view is, moving as it was', () => {
  const first = path('earth', 'mars');
  for (const u of [0.1, 0.3, 0.5, 0.8]) {
    const view = viewAt(first, u);
    for (const to of ['mercury', 'venus', 'moon'] as const) {
      const next = pathOf(RADII, view, of(to), WIDTH, REST);
      // Where it was, and as large.
      const [was, is] = [across(first, u), across(next, 0)];
      expect(is.x).toBeCloseTo(was.x, 9);
      expect(is.scale).toBeCloseTo(was.scale, 9);
      // And moving as it was, along the row and in size, to within a hundredth.
      const moving = viewAt(next, 0);
      expect(Math.abs(moving.vx - view.vx)).toBeLessThan(0.01 * (1 + Math.abs(view.vx)));
      expect(Math.abs(moving.vsize - view.vsize)).toBeLessThan(0.01 * (1 + Math.abs(view.vsize)));
      // It ends on the world it was turned to, at rest.
      const arrived = placed(next, of(to), 1, REST);
      expect([arrived.x, arrived.y, arrived.r].map(round)).toEqual([500, 300, 200]);
      expect(next.pull).toBeGreaterThanOrEqual(1);
    }
  }
});

test('a view that is held still sets off still, and a shorter flight from it moves as fast at first', () => {
  const first = path('earth', 'mars');
  expect(viewAt(first, 0.4, 0)).toMatchObject({ vx: 0, vsize: 0 });
  const [whole, half] = [viewAt(first, 0.4), viewAt(first, 0.4, 0.5)];
  expect(half.vx).toBeCloseTo(whole.vx / 2, 9);
  expect(half.vsize).toBeCloseTo(whole.vsize / 2, 9);
  // At rest on a world it is not moving at all.
  const rest = viewAt(first, 0);
  expect(Math.abs(rest.vx)).toBeLessThan(1e-2);
  expect(rest.size).toBeCloseTo(1, 9);
});

test('turned back to the world it has hardly left, it does not pull back to come in again', () => {
  const first = path('earth', 'mars');
  const back = pathOf(RADII, viewAt(first, 0.1, 0.5), of('earth'), WIDTH, REST);
  expect(back.pull).toBe(1);
  // The Earth goes on getting smaller for a moment, as the view was moving, and is never much smaller than it was when the flight was turned.
  const was = placed(first, of('earth'), 0.1, REST).r;
  for (let u = 0; u <= 1; u += 0.05) expect(placed(back, of('earth'), u, REST).r).toBeGreaterThan(0.7 * was);
  const home = placed(back, of('earth'), 1, REST);
  expect([home.x, home.r].map(round)).toEqual([500, 200]);
});

test('the stars are the same every time, and move with the view along the row', () => {
  expect(STARS).toHaveLength(170);
  expect(STARS.every((s) => s.x >= 0 && s.x < 1 && s.y >= 0 && s.y < 1)).toBe(true);
  // Each has how near it is, from the farthest to the nearest, and a size; and no two are in one place.
  expect(STARS.every((s) => s.depth > 0 && s.depth <= 1 && s.size > 0)).toBe(true);
  expect(new Set(STARS.map((s) => `${s.x},${s.y}`)).size).toBe(170);
  expect([ACROSS, DUSK, GAP, DRIFT, SPACE]).toEqual([2200, 600, 3, 0.05, '#0b1020']);
});
