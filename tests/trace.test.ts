import { geoArea } from 'd3-geo';
import { expect, test } from 'vitest';
import { shareAbove, traced } from '../scripts/trace.mjs';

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

test('a cap over a pole and a belt round the equator are traced as they were', () => {
  const cap = new Float32Array(360 * 180).map((_, i) => (i < 360 * 30 ? 1 : 0));
  const belt = new Float32Array(360 * 180).map((_, i) => (i >= 360 * 80 && i < 360 * 100 ? 1 : 0));
  for (const values of [cap, belt]) expect(share(traced(values, 360, 180, 0.5, 0.01, 0.01).band)).toBeCloseTo(shareAbove(values, 360, 180, 0.5), 2);
});
