import { geoArea } from 'd3-geo';
import { expect, test } from 'vitest';
import { shareAbove, smoothed, traced } from '../scripts/trace.mjs';

/** A grid that is 1 on a strip twelve degrees wide which starts at `start`° east and 40° south, and climbs as it runs east through `run`° of longitude, to 40° north; and 0 elsewhere. */
function spiral(start: number, run: number): Float32Array {
  const values = new Float32Array(360 * 180);
  for (let y = 0; y < 180; y++) {
    for (let x = 0; x < 360; x++) {
      const [lon, lat] = [-179.5 + x, 89.5 - y];
      // Every way the strip may pass this longitude: once to a turn.
      for (let along = (((lon - start) % 360) + 360) % 360; along <= run; along += 360) if (Math.abs(lat - (-40 + (80 * along) / run)) < 6) values[y * 360 + x] = 1;
    }
  }
  return values;
}
const share = (band: GeoJSON.MultiPolygon) => geoArea(band) / (4 * Math.PI);

test.each([
  ['less than a turn', 100, 300],
  ['more than a turn, cut by both sides of two sheets', 100, 500],
  ['more than two turns', 100, 800],
])('a strip that winds through %s is traced whole', (_, start, run) => {
  const values = spiral(start, run);
  const { band, crossed } = traced(values, 360, 180, 0.5, 0.01, 0.01);
  expect(crossed).toBe(0);
  expect(band.coordinates).toHaveLength(1);
  expect(share(band)).toBeCloseTo(shareAbove(values, 360, 180, 0.5), 2);
});

test('the share of a grid over a level is of the sphere, not of the sheet', () => {
  const north = new Float32Array(360 * 180).map((_, i) => (i < 360 * 60 ? 1 : 0)); // all that is north of 30° north: a quarter of the sphere
  expect(shareAbove(north, 360, 180, 0.5)).toBeCloseTo(0.25, 3);
  expect(shareAbove(north, 360, 180, 2)).toBe(0);
});

/**
 * A grid that is 1 from 30° north to 30° south over the given columns, `west` in the westernmost of them and `before` in the column
 * to the west of that; and 0 elsewhere. Column 0 begins at the date line.
 */
function blob(columns: number[], west = 1, before = 0): Float32Array {
  const values = new Float32Array(360 * 180);
  const first = columns[0]!;
  for (let y = 60; y < 120; y++) {
    for (const x of columns) values[y * 360 + x] = x === first ? west : 1;
    values[y * 360 + ((first + 359) % 360)] = before;
  }
  return values;
}
const columns = (from: number, count: number) => Array.from({ length: count }, (_, k) => (from + k) % 360);

// Each is a shape of its own, traced once: the date line is no edge of the sphere, wherever the shape begins or ends against it.
test.each([
  ['begins at the date line', columns(0, 10), 1, 0],
  ['begins at the date line, with its west edge traced short of it', columns(0, 10), 1, 0.4],
  ['begins at the date line, with its west edge traced past it', columns(0, 10), 0.6, 0],
  ['ends at the date line', columns(350, 10), 1, 0],
  ['straddles the date line', columns(355, 10), 1, 0],
])('a shape that %s is traced once', (_, cells, west, before) => {
  const values = blob(cells, west, before);
  const { band } = traced(values, 360, 180, 0.5, 0.01, 0.01);
  expect(band.coordinates).toHaveLength(1);
  expect(Math.abs(share(band) - shareAbove(values, 360, 180, 0.5))).toBeLessThan(shareAbove(values, 360, 180, 0.5) / 10);
});

test('a hole that begins at the date line, in a belt round the equator, is traced once', () => {
  const values = new Float32Array(360 * 180).map((_, i) => (i >= 360 * 60 && i < 360 * 120 && !(i >= 360 * 80 && i < 360 * 100 && i % 360 < 10) ? 1 : 0));
  const { band } = traced(values, 360, 180, 0.5, 0.01, 0.01);
  // Its edge to the north, its edge to the south, and the hole.
  expect(band.coordinates).toHaveLength(1);
  expect(band.coordinates[0]).toHaveLength(3);
  expect(share(band)).toBeCloseTo(shareAbove(values, 360, 180, 0.5), 3);
});

/** A grid that is 1 from 50° north to 50° south, but 0 in a valley six degrees wide that climbs from 30° south in column `from` to 30° north in column `to`, which may be a turn or more on. */
function valley(from: number, to: number): Float32Array {
  const values = new Float32Array(360 * 180);
  for (let y = 0; y < 180; y++) if (Math.abs(89.5 - y) < 50) values.fill(1, y * 360, (y + 1) * 360);
  for (let x = from; x <= to; x++) {
    const middle = -30 + (60 * (x - from)) / (to - from);
    for (let y = 0; y < 180; y++) if (Math.abs(89.5 - y - middle) < 3) values[y * 360 + (x % 360)] = 0;
  }
  return values;
}

// The valley is a hole in a band that goes round the sphere. One that begins at column 250 and runs 500 degrees is cut by both
// sides of two sheets, as a hole is in none of them; from column 100, one of its copies is whole in two.
test.each([
  ['from column 100', 100, 599],
  ['from column 250, cut by both sides of two sheets', 250, 749],
  ['more than two turns', 100, 899],
])('a valley that winds more than once round a world, %s, is traced as a hole', (_, from, to) => {
  const values = valley(from, to);
  const { band, crossed } = traced(values, 360, 180, 0.5, 0.01, 0.01);
  expect(crossed).toBe(0);
  // The belt's edge to the north, its edge to the south, and the valley.
  expect(band.coordinates).toHaveLength(1);
  expect(band.coordinates[0]).toHaveLength(3);
  expect(share(band)).toBeCloseTo(shareAbove(values, 360, 180, 0.5), 2);
});

/** A grid that is 1 on a strip twelve degrees wide that climbs from 40° south in column `from` to 40° north in column `to`, with `east` in that last column; and 0 elsewhere. */
function strip(from: number, to: number, east: number): Float32Array {
  const values = new Float32Array(360 * 180);
  for (let x = from; x <= to; x++) {
    const middle = -40 + (80 * (x - from)) / (to - from);
    for (let y = 0; y < 180; y++) if (Math.abs(89.5 - y - middle) < 6) values[y * 360 + (x % 360)] = x === to ? east : 1;
  }
  return values;
}

// A shape that begins in column 0 is whole only from a turn on; one that runs to the last column of the sheet, with its east edge
// traced short of the sheet's edge or past it, is cut there by the east side of two sheets.
test.each([
  ['a turn from column 0, with 1 in its last column', 0, 359, 1],
  ['a turn from column 0, with 0.6 in its last column', 0, 359, 0.6],
  ['two turns from column 0, so that it needs three sheets', 0, 719, 0.6],
  ['more than a turn from column 0, so that it needs three sheets', 0, 499, 1],
])('a strip that runs %s is traced whole', (_, from, to, east) => {
  const values = strip(from, to, east);
  const { band, crossed } = traced(values, 360, 180, 0.5, 0.01, 0.01);
  expect(crossed).toBe(0);
  expect(band.coordinates).toHaveLength(1);
  expect(share(band)).toBeCloseTo(shareAbove(values, 360, 180, 0.5), 2);
});

test('a strip that winds round a world more often than the sheets can hold is not traced, and says so', () => {
  // Two degrees wide, from 80° south to 80° north through nine turns: it climbs eighteen degrees a turn, so no turn meets the next.
  const values = new Float32Array(360 * 180);
  for (let x = 0; x < 9 * 360; x++) {
    const middle = -80 + (160 * x) / (9 * 360);
    for (let y = 0; y < 180; y++) if (Math.abs(89.5 - y - middle) < 1) values[y * 360 + (x % 360)] = 1;
  }
  expect(() => traced(values, 360, 180, 0.5, 0.01, 0.01)).toThrow(/winds round the world too often/);
});

test('a cap over a pole and a belt round the equator are traced as they were', () => {
  const cap = new Float32Array(360 * 180).map((_, i) => (i < 360 * 30 ? 1 : 0));
  const belt = new Float32Array(360 * 180).map((_, i) => (i >= 360 * 80 && i < 360 * 100 ? 1 : 0));
  for (const values of [cap, belt]) expect(share(traced(values, 360, 180, 0.5, 0.01, 0.01).band)).toBeCloseTo(shareAbove(values, 360, 180, 0.5), 2);
});

/** A one-degree grid that is 0 but for one cell of 1000 m in the given row, in column 180. */
function bump(row: number): Float32Array {
  const metres = new Float32Array(360 * 180);
  metres[row * 360 + 180] = 1000;
  return metres;
}
/** How far from its middle (degrees) a smoothed bump is half as high as at its highest, along its row and down its column. */
function halfWidths(metres: Float32Array, row: number) {
  const peak = metres[row * 360 + 180]!;
  let [along, down] = [0, 0];
  for (let x = 0; x < 360; x++) if (metres[row * 360 + x]! >= peak / 2) along++;
  for (let y = 0; y < 180; y++) if (metres[y * 360 + 180]! >= peak / 2) down++;
  return { along: along / 2, down: down / 2 };
}

// A degree of longitude is the cosine of the latitude of a degree on the ground: a crater near a pole is smoothed as far across the
// meridians as along them, and not drawn out into a spoke.
test.each([
  ['on the equator', 89],
  ['at 80 degrees north', 10],
])('a bump %s is smoothed as far east to west on the ground as north to south', (_, row) => {
  for (const degrees of [1, 2]) {
    const { along, down } = halfWidths(smoothed({ metres: bump(row), width: 360, height: 180 }, degrees), row);
    const cos = Math.cos(((89.5 - row) * Math.PI) / 180);
    expect(Math.abs(along * cos - down)).toBeLessThanOrEqual(1);
  }
});

test('a grid that is the same all along each row is smoothed down its columns only', () => {
  const metres = new Float32Array(360 * 180).map((_, i) => (Math.floor(i / 360) % 20 < 10 ? 1000 : 0));
  const out = smoothed({ metres, width: 360, height: 180 }, 2);
  // A Gaussian of two cells down each column, held at the poles.
  const weights = Array.from({ length: 13 }, (_, k) => Math.exp(-((k - 6) ** 2) / 8));
  const total = weights.reduce((a, b) => a + b, 0);
  for (let y = 0; y < 180; y++) {
    const column = weights.reduce((sum, w, k) => sum + w * metres[Math.max(0, Math.min(179, y + k - 6)) * 360]!, 0) / total;
    for (let x = 0; x < 360; x++) expect(out[y * 360 + x]).toBeCloseTo(column, 2);
  }
});

test('a grid smoothed by nothing is as it was', () => {
  const metres = bump(10);
  expect(smoothed({ metres, width: 360, height: 180 }, 0)).toBe(metres);
});
