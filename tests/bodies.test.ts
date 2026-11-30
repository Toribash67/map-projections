import { geoArea, geoContains } from 'd3-geo';
import { describe, expect, test } from 'vitest';
import { bandsNow, loadBands } from '../src/bodies/bands';
import { BODIES, BODY_IDS, isBody, POINT_LIMIT } from '../src/bodies/body';
import { buildScene } from '../src/morph/scene';
import { referenceCircles } from '../src/layers/layers';
import { bodyStyle, mapStyle, styleOf } from '../src/render/style';
import { resolvePalette } from '../src/theme/themes';
import type { Orientation } from '../src/projections/types';
import { projectPoint } from '../src/screen/screen';
import { filledAt, member } from './sceneSupport';

test('every world has a name, a size and a tilt, and another world seven levels and eight colours', () => {
  expect(BODY_IDS).toEqual(['earth', 'mars']);
  expect(BODIES.earth).toMatchObject({ name: 'Earth', radiusKm: 6371, tilt: 23.44, bands: null, lines: null });
  expect(BODIES.mars).toMatchObject({ name: 'Mars', radiusKm: 3389.5, tilt: 25.19 });
  expect(BODIES.mars.bands!.levels).toEqual([-4000, -2500, -1000, 500, 2000, 4000, 8000]);
  expect(BODIES.mars.bands!.colours).toEqual(['#f3e2c8', '#e8c9a4', '#dcae84', '#cf9a74', '#b97f5c', '#9c6247', '#7a4735', '#f4efe9']);
  for (const id of BODY_IDS) if (BODIES[id].bands) expect(BODIES[id].bands!.colours).toHaveLength(BODIES[id].bands!.levels.length + 1);
  expect([isBody('mars'), isBody('pluto'), isBody(3)]).toEqual([true, false, false]);
});

test('the reference circles are the world\'s own: from its tilt, and the equator alone where it has none', () => {
  const lats = (tilt: number) => referenceCircles(tilt).coordinates.map((line) => line[0]![1]);
  expect(lats(23.44)).toEqual([0, 23.44, -23.44, 66.56, -66.56]);
  expect(lats(25.19)).toEqual([0, 25.19, -25.19, 64.81, -64.81]);
  expect(lats(0.03)).toEqual([0]);
  expect(referenceCircles(25.19)).toBe(referenceCircles(25.19));
});

test('a world brings its ground and its lines to a style, and a theme brings the rest', () => {
  const [light, blueprint] = [mapStyle('light'), styleOf(resolvePalette('blueprint', {}, 'light'))];
  expect(bodyStyle(light, BODIES.earth)).toBe(light);
  for (const style of [light, blueprint]) {
    const mars = bodyStyle(style, BODIES.mars);
    expect(mars.ocean).toBe('#f3e2c8');
    expect(mars.bands).toEqual(BODIES.mars.bands!.colours.slice(1));
    expect([mars.graticule, mars.reference, mars.standard]).toEqual(['rgba(60, 40, 30, 0.18)', '#7d4a33', '#5a2f22']);
    expect([mars.background, mars.accent, mars.indicatrix, mars.ink]).toEqual([style.background, style.accent, style.indicatrix, style.ink]);
    expect(bodyStyle(style, BODIES.mars)).toBe(mars);
  }
  expect(light.bands).toEqual([]);
});

const points = (bands: GeoJSON.MultiPolygon[]) => bands.reduce((n, band) => n + band.coordinates.reduce((m, polygon) => m + polygon.reduce((k, ring) => k + ring.length, 0), 0), 0);

test('Mars has a band to a level, each within the one before it, none off the sheet, and few enough points to move', async () => {
  const [coarse, fine] = [await loadBands('mars', 'coarse'), await loadBands('mars', 'fine')];
  for (const bands of [coarse, fine]) {
    expect(bands).toHaveLength(7);
    for (const band of bands) for (const polygon of band.coordinates) for (const ring of polygon) for (const [lon, lat] of ring) expect(Math.abs(lon!) <= 180 && Math.abs(lat!) <= 90).toBe(true);
    // Each lies within the one before it: a higher band is smaller. Measured as tests/world.test.ts measures the Earth's heights.
    const areas = bands.map((band) => band.coordinates.reduce((sum, polygon) => sum + geoArea({ type: 'Polygon', coordinates: polygon }), 0));
    for (let i = 1; i < areas.length; i++) expect(areas[i]!).toBeLessThan(areas[i - 1]!);
    // Wound as the cut reads it. Wound the other way these shares would be what is left of the globe: about two fifths of Mars
    // is over 500 m, and nearly all of it over -4000 m. (A band of Mars may be more than half the globe, as none of the Earth's is.)
    expect(areas[3]! / (4 * Math.PI)).toBeGreaterThan(0.35);
    expect(areas[3]! / (4 * Math.PI)).toBeLessThan(0.5);
    expect(areas[0]! / (4 * Math.PI)).toBeGreaterThan(0.75);
    expect(areas[0]! / (4 * Math.PI)).toBeLessThan(0.97);
  }
  expect(points(coarse)).toBeLessThanOrEqual(POINT_LIMIT);
  expect(points(fine)).toBeGreaterThan(points(coarse));
  // Olympus Mons is in the highest band, and the floor of Hellas in none.
  expect(geoContains(coarse[6]!, [-133.8, 18.65])).toBe(true);
  expect(geoContains(coarse[0]!, [70, -42])).toBe(false);
  expect(await loadBands('mars', 'coarse')).toBe(coarse);
  expect(bandsNow('mars', 'coarse')).toBe(coarse);
});

// Every file of every world, as its text: read as tests/world.test.ts reads the Earth's.
const texts = import.meta.glob<string>('../src/data/bodies/*.json', { query: '?raw', import: 'default' });

test('no file of a world is more than two megabytes', async () => {
  expect(Object.keys(texts).sort()).toEqual(['../src/data/bodies/mars-coarse.json', '../src/data/bodies/mars-fine.json']);
  for (const [name, text] of Object.entries(texts)) expect((await text()).length, name).toBeLessThan(2 * 1024 * 1024);
});

test('Mars\'s bands are cut on every map without a throw, the most interrupted and one with a pole in the middle among them', async () => {
  const bands = await loadBands('mars', 'coarse');
  for (const id of ['goode', 'butterfly', 'peirce', 'globe', 'mercator', 'azimuthal-equidistant']) {
    const m = member(id, id === 'azimuthal-equidistant' ? { lon: 0, lat: 90, tilt: 0 } : undefined);
    const scene = buildScene(Object.fromEntries(bands.map((band, i) => [`band${i}`, band])), [m], null, false);
    expect(scene.layers.band0!.length, id).toBeGreaterThan(0);
  }
});

type Point = [number, number];
/** Which side of the line from a to b the point c is on: above zero to its left, zero on it. */
const side = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Whether two segments cross on the sheet: each has an end to either side of the other. Meeting at an end is not crossing. */
const cross = (a: Point, b: Point, c: Point, d: Point) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const boxOf = (ring: Point[]) => ring.reduce((box, [x, y]) => [Math.min(box[0]!, x), Math.max(box[1]!, x), Math.min(box[2]!, y), Math.max(box[3]!, y)], [Infinity, -Infinity, Infinity, -Infinity]);
const apart = (a: number[], b: number[]) => a[1]! < b[0]! || b[1]! < a[0]! || a[3]! < b[2]! || b[3]! < a[2]!;
/** A ring with longitudes that run on past the date line and do not jump at it, so that it can be read as a line on a sheet. */
const runOn = (ring: Point[]): Point[] => {
  let turns = 0;
  return ring.map(([lon, lat], i) => {
    if (i > 0) turns -= 360 * Math.round((lon - ring[i - 1]![0]) / 360);
    return [lon + turns, lat];
  });
};
/** How many times the segments of one ring cross those of another, or of itself, with the other as many whole turns on as `turns`. */
function crossings(r: Point[], s: Point[], turns = 0): number {
  let count = 0;
  for (let i = 0; i + 1 < r.length; i++) {
    const [a, b] = [r[i]!, r[i + 1]!];
    const box = boxOf([a, b]);
    for (let j = r === s && turns === 0 ? i + 2 : 0; j + 1 < s.length; j++) {
      const [c, d]: [Point, Point] = [[s[j]![0] + turns, s[j]![1]], [s[j + 1]![0] + turns, s[j + 1]![1]]];
      if (!apart(box, boxOf([c, d])) && cross(a, b, c, d)) count++;
    }
  }
  return count;
}
const TURNS = [-720, -360, 0, 360, 720];

test('no ring of a band crosses itself or another ring of its band: a loop wound backwards reads on the sphere as all but itself', async () => {
  for (const detail of ['coarse', 'fine'] as const) {
    const bands = await loadBands('mars', detail);
    bands.forEach((band, level) => {
      const rings = (band.coordinates.flat() as Point[][]).map(runOn);
      const boxes = rings.map(boxOf);
      expect(rings.filter((ring) => crossings(ring, ring) > 0).length, `${detail} band ${level}: rings that cross themselves`).toBe(0);
      let pairs = 0;
      for (let i = 0; i < rings.length; i++) {
        for (let j = i + 1; j < rings.length; j++) {
          for (const turns of TURNS) {
            const moved = [boxes[j]![0]! + turns, boxes[j]![1]! + turns, boxes[j]![2]!, boxes[j]![3]!];
            if (!apart(boxes[i]!, moved) && crossings(rings[i]!, rings[j]!, turns) > 0) pairs++;
          }
        }
      }
      expect(pairs, `${detail} band ${level}: pairs of rings that cross`).toBe(0);
    });
  }
});

test('a band is a shape on the sphere and not on the sheet: none has an edge along the date line, or a point on a pole', async () => {
  // A shape of the sheet is slit along the date line and opened out along each pole. The cuts of a morph are made on the sphere,
  // where the slit has no width and the edge along a pole is one point many times, and they go wrong there.
  for (const detail of ['coarse', 'fine'] as const) {
    for (const band of await loadBands('mars', detail)) {
      for (const ring of band.coordinates.flat()) {
        expect(ring[0], detail).toEqual(ring.at(-1));
        ring.forEach(([lon, lat], i) => {
          expect(Math.abs(lat!), `${detail}: ${lon}, ${lat}`).toBeLessThan(90);
          if (i > 0 && Math.abs(lon!) === 180) expect(Math.abs(ring[i - 1]![0]!), `${detail}: ${lon}, ${lat}`).not.toBe(180);
        });
      }
    }
  }
});

test('the poles of Mars are in the bands their heights put them in: the north in the lowest two, and the south in the lowest five', async () => {
  const bands = await loadBands('mars', 'coarse');
  expect(bands.map((band) => geoContains(band, [0, 89.5]))).toEqual([true, true, false, false, false, false, false]);
  expect(bands.map((band) => geoContains(band, [0, -89.5]))).toEqual([true, true, true, true, true, false, false]);
  // And a band that crosses the date line is there on both sides of it: the highlands south of Elysium.
  expect([geoContains(bands[2]!, [179.5, -30]), geoContains(bands[2]!, [-179.5, -30])]).toEqual([true, true]);
});

describe('in a morph from the globe, each band of Mars is drawn where the band is, and nowhere else', () => {
  // A band's piece that the cut gets inside out fills the far side of the globe, or the whole map, until the map is at rest.
  const cases: { name: string; globe: Partial<Orientation>; to: string; places: Point[] }[] = [
    // A ring that crossed itself where the globe's edge cut it: the side of Mars that a globe centred on 0 degrees does not show.
    { name: 'to Mercator from a globe on the equator', globe: { lon: 0, lat: 0 }, to: 'mercator', places: [[-160, 20], [150, 40], [120, 45], [170, -30], [-120, -60], [100, 10], [-134, 18.5], [-112, 1], [147, 25]] },
    // A band over the north pole that ran beside the pole and the date line, cut by a seam through the pole.
    { name: 'to Robinson from a globe over Tharsis', globe: { lon: -120, lat: 35 }, to: 'robinson', places: [[130.37, 33.41], [90.37, 13.41], [50.37, -46.59], [-90, 20], [-134, 18.5], [70, -42], [0, 60]] },
  ];
  test.each(cases)('$name', async ({ globe, to, places }) => {
    const bands = await loadBands('mars', 'coarse');
    const [from, flat] = [member('globe', globe), member(to, { lon: globe.lon, lat: 0 })];
    const scene = buildScene(Object.fromEntries(bands.map((band, i) => [`band${i}`, band])), [from], flat, false);
    for (const place of places) {
      const [x, y] = projectPoint(flat.compiled, flat.screen, place);
      const drawn = bands.map((_, i) => filledAt(scene.layers[`band${i}`]!, (piece) => piece.dst, x, y));
      expect(drawn, `at ${place}`).toEqual(bands.map((band) => geoContains(band, place)));
    }
  });
});
