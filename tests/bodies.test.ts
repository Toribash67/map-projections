import { geoArea, geoContains } from 'd3-geo';
import { describe, expect, test } from 'vitest';
import { bandsNow, loadBands } from '../src/bodies/bands';
import { BODIES, BODY_IDS, isBody, POINT_LIMIT, type BodyId } from '../src/bodies/body';
import { buildScene } from '../src/morph/scene';
import { referenceCircles } from '../src/layers/layers';
import { bodyStyle, mapStyle, styleOf } from '../src/render/style';
import { resolvePalette } from '../src/theme/themes';
import type { Orientation } from '../src/projections/types';
import { projectPoint } from '../src/screen/screen';
import { filledAt, member } from './sceneSupport';

const BANDED = BODY_IDS.filter((id): id is Exclude<BodyId, 'earth'> => id !== 'earth');

type Point = [number, number];

/**
 * What is known of each world apart from its files: a place in its highest band, a place in none, and the share of the sphere that
 * two of its bands have. A ring wound the wrong way, or a shape lost in the tracing, changes a share out of all measure.
 */
const KNOWN: Record<Exclude<BodyId, 'earth'>, { top: Point; floor: Point; shares: [band: number, from: number, to: number][] }> = {
  // Olympus Mons, and the floor of Hellas.
  mars: { top: [-133.8, 18.65], floor: [70, -42], shares: [[0, 0.75, 0.97], [3, 0.35, 0.5]] },
  // The highlands of the far side, north of Korolev, and the floor of Apollo, in the South Pole-Aitken basin.
  moon: { top: [-158.6, 5.4], floor: [-152, -36], shares: [[0, 0.88, 0.97], [2, 0.42, 0.52]] },
  // The high ground on the equator near 8° west, and Rachmaninoff, the lowest ground there is.
  // The second share is of the band that two sheets lost, when a piece of it that runs through more than a turn of longitude was
  // whole in neither and dropped: half the world is over 0 m.
  mercury: { top: [-8, 6], floor: [57.6, 27.6], shares: [[0, 0.85, 0.95], [2, 0.46, 0.58]] },
  // Maxwell Montes, and Atalanta Planitia.
  venus: { top: [3.3, 65.2], floor: [165, 64], shares: [[0, 0.84, 0.94], [2, 0.43, 0.54]] },
};

test('every world has a name, a size and a tilt, and every world but the Earth seven levels, eight colours and lines of its own', () => {
  expect(BODY_IDS).toEqual(['mercury', 'venus', 'earth', 'moon', 'mars']);
  expect(Object.keys(BODIES)).toEqual([...BODY_IDS]);
  expect(BODIES.earth).toMatchObject({ name: 'Earth', radiusKm: 6371, tilt: 23.44, bands: null, lines: null });
  for (const id of BODY_IDS) expect(BODIES[id]).toMatchObject({ id, name: expect.stringMatching(/^[A-Z][a-z]+$/), radiusKm: expect.any(Number), source: expect.stringMatching(/\S/) });
  for (const id of BANDED) {
    const { levels, colours } = BODIES[id].bands!;
    expect(levels, id).toHaveLength(7);
    expect([...levels].sort((a, b) => a - b), id).toEqual(levels);
    expect(colours, id).toHaveLength(8);
    expect(new Set(colours).size, id).toBe(8);
    for (const colour of colours) expect(colour, id).toMatch(/^#[0-9a-f]{6}$/);
    expect(Object.keys(BODIES[id].lines!), id).toEqual(['graticule', 'reference', 'standard']);
  }
  // Mars's own, as part one has them.
  expect(BODIES.mars).toMatchObject({ name: 'Mars', radiusKm: 3389.5, tilt: 25.19 });
  expect(BODIES.mars.bands).toEqual({ levels: [-4000, -2500, -1000, 500, 2000, 4000, 8000], colours: ['#f3e2c8', '#e8c9a4', '#dcae84', '#cf9a74', '#b97f5c', '#9c6247', '#7a4735', '#f4efe9'] });
  expect(BODIES.moon).toMatchObject({ name: 'Moon', radiusKm: 1737.4, tilt: 1.54, source: 'NASA LOLA, Lunar Reconnaissance Orbiter' });
  expect(BODIES.moon.bands).toEqual({ levels: [-3000, -1500, -500, 500, 1500, 3000, 5000], colours: ['#8f8d89', '#a3a19d', '#b5b3af', '#c7c5c0', '#d6d4cf', '#e2e0db', '#eeece8', '#faf9f6'] });
  expect(BODIES.moon.lines).toEqual({ graticule: 'rgba(60, 40, 30, 0.18)', reference: '#5c5a56', standard: '#3b3a37' });
  expect(BODIES.venus).toMatchObject({ name: 'Venus', radiusKm: 6051.8, tilt: 2.64, source: 'NASA Magellan, with Pioneer Venus and Venera, USGS' });
  expect(BODIES.venus.bands).toEqual({ levels: [0, 400, 700, 1000, 1500, 2500, 4000], colours: ['#f6e7b4', '#efd592', '#e6c072', '#dba856', '#cc8c40', '#b56f30', '#955425', '#fbf4dc'] });
  expect(BODIES.venus.lines).toEqual({ graticule: 'rgba(60, 40, 30, 0.18)', reference: '#8a5a1e', standard: '#5e3a12' });
  expect(BODIES.mercury).toMatchObject({ name: 'Mercury', radiusKm: 2439.7, tilt: 0.03, source: 'NASA MESSENGER, USGS' });
  expect(BODIES.mercury.bands).toEqual({ levels: [-2500, -1000, 0, 1000, 2000, 3000, 4000], colours: ['#6f655c', '#82776d', '#958a7f', '#a89d91', '#bbb0a4', '#cdc3b8', '#dfd6cc', '#f1ebe3'] });
  expect(BODIES.mercury.lines).toEqual({ graticule: 'rgba(40, 28, 20, 0.22)', reference: '#4a4138', standard: '#2e2822' });
  expect([isBody('mars'), isBody('pluto'), isBody(3)]).toEqual([true, false, false]);
});

test('the reference circles are the world\'s own: from its tilt, and the equator alone where it has none', () => {
  const lats = (tilt: number) => referenceCircles(tilt).coordinates.map((line) => line[0]![1]);
  expect(lats(23.44)).toEqual([0, 23.44, -23.44, 66.56, -66.56]);
  expect(lats(25.19)).toEqual([0, 25.19, -25.19, 64.81, -64.81]);
  expect(lats(0.03)).toEqual([0]);
  expect(lats(1.54)).toEqual([0]);
  expect(lats(2.64)).toEqual([0]);
  expect(lats(3)).toEqual([0, 3, -3, 87, -87]);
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

// Every file of every world, as its text: read as tests/world.test.ts reads the Earth's.
const texts = import.meta.glob<string>('../src/data/bodies/*.json', { query: '?raw', import: 'default' });

test('every world drawn in bands has a coarse file and a fine one, none of more than two megabytes, and there is no other file', async () => {
  expect(Object.keys(texts).sort()).toEqual(BANDED.flatMap((id) => [`../src/data/bodies/${id}-coarse.json`, `../src/data/bodies/${id}-fine.json`]).sort());
  for (const [name, text] of Object.entries(texts)) expect((await text()).length, name).toBeLessThan(2 * 1024 * 1024);
});

test('a world with no files is refused by its name', async () => {
  await expect(loadBands('pluto' as never, 'coarse')).rejects.toThrow('no bands for pluto-coarse');
});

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

describe.each(BANDED)('the bands of %s', (id) => {
  test('one to a level, each within the one before it, none off the sheet, few enough points to move, and of the share its heights give it', async () => {
    const [coarse, fine] = [await loadBands(id, 'coarse'), await loadBands(id, 'fine')];
    for (const [detail, bands] of [['coarse', coarse], ['fine', fine]] as const) {
      expect(bands, detail).toHaveLength(7);
      for (const band of bands) for (const polygon of band.coordinates) for (const ring of polygon) for (const [lon, lat] of ring) expect(Math.abs(lon!) <= 180 && Math.abs(lat!) <= 90).toBe(true);
      // Each lies within the one before it: a higher band is smaller. Measured as tests/world.test.ts measures the Earth's heights.
      const areas = bands.map((band) => band.coordinates.reduce((sum, polygon) => sum + geoArea({ type: 'Polygon', coordinates: polygon }), 0));
      for (let i = 1; i < areas.length; i++) expect(areas[i]!, `${detail} band ${i}`).toBeLessThan(areas[i - 1]!);
      // Wound as the cut reads it. Wound the other way these shares would be what is left of the globe. (A band of another world
      // may be more than half the globe, as none of the Earth's is.)
      for (const [band, from, to] of KNOWN[id].shares) {
        expect(areas[band]! / (4 * Math.PI), `${detail} band ${band}`).toBeGreaterThan(from);
        expect(areas[band]! / (4 * Math.PI), `${detail} band ${band}`).toBeLessThan(to);
      }
    }
    expect(points(coarse)).toBeLessThanOrEqual(POINT_LIMIT);
    expect(points(fine)).toBeGreaterThan(points(coarse));
    expect(geoContains(coarse[6]!, KNOWN[id].top)).toBe(true);
    expect(geoContains(coarse[0]!, KNOWN[id].floor)).toBe(false);
    expect(await loadBands(id, 'coarse')).toBe(coarse);
    expect(bandsNow(id, 'coarse')).toBe(coarse);
  });

  test('cut on every map without a throw, the most interrupted and one with a pole in the middle among them', async () => {
    const bands = await loadBands(id, 'coarse');
    for (const map of ['goode', 'butterfly', 'peirce', 'globe', 'mercator', 'azimuthal-equidistant']) {
      const m = member(map, map === 'azimuthal-equidistant' ? { lon: 0, lat: 90, tilt: 0 } : undefined);
      const scene = buildScene(Object.fromEntries(bands.map((band, i) => [`band${i}`, band])), [m], null, false);
      expect(scene.layers.band0!.length, map).toBeGreaterThan(0);
    }
  });

  test('no ring crosses itself or another ring of its band: a loop wound backwards reads on the sphere as all but itself', async () => {
    for (const detail of ['coarse', 'fine'] as const) {
      const bands = await loadBands(id, detail);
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
    // Four seconds here and twenty where the site is built, for the world with the most rings.
  }, 120_000);

  test('a shape on the sphere and not on the sheet: no edge along the date line, and no point on a pole', async () => {
    // A shape of the sheet is slit along the date line and opened out along each pole. The cuts of a morph are made on the sphere,
    // where the slit has no width and the edge along a pole is one point many times, and they go wrong there.
    for (const detail of ['coarse', 'fine'] as const) {
      for (const band of await loadBands(id, detail)) {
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

  // A band's piece that the cut gets inside out fills the far side of the globe until the map is at rest.
  test.each([{ globe: { lon: 0, lat: 0 }, to: 'mercator' }, { globe: { lon: -120, lat: 35 }, to: 'robinson' }])('in a morph from a globe at $globe.lon° to $to, each band is drawn where it is and nowhere else', async ({ globe, to }) => {
    const bands = await loadBands(id, 'coarse');
    const held = (place: Point) => bands.map((band) => geoContains(band, place));
    const [from, flat] = [member('globe', globe), member(to, { lon: globe.lon, lat: 0 })];
    const scene = buildScene(Object.fromEntries(bands.map((band, i) => [`band${i}`, band])), [from], flat, false);
    let asked = 0;
    for (let lon = -170; lon <= 170; lon += 20) {
      for (let lat = -70; lat <= 70; lat += 20) {
        // Only where it is plain what is there: every band says the same two degrees to each side.
        const here = held([lon, lat]);
        if (!([[2, 0], [-2, 0], [0, 2], [0, -2]] as Point[]).every(([dx, dy]) => held([lon + dx, lat + dy]).join() === here.join())) continue;
        asked++;
        const [x, y] = projectPoint(flat.compiled, flat.screen, [lon, lat]);
        expect(bands.map((_, i) => filledAt(scene.layers[`band${i}`]!, (piece) => piece.dst, x, y)), `at ${lon}, ${lat}`).toEqual(here);
      }
    }
    expect(asked).toBeGreaterThanOrEqual(15);
  });
});

test('the poles of Mars are in the bands their heights put them in: the north in the lowest two, and the south in the lowest five', async () => {
  const bands = await loadBands('mars', 'coarse');
  expect(bands.map((band) => geoContains(band, [0, 89.5]))).toEqual([true, true, false, false, false, false, false]);
  expect(bands.map((band) => geoContains(band, [0, -89.5]))).toEqual([true, true, true, true, true, false, false]);
  // And a band that crosses the date line is there on both sides of it: the highlands south of Elysium.
  expect([geoContains(bands[2]!, [179.5, -30]), geoContains(bands[2]!, [-179.5, -30])]).toEqual([true, true]);
});

test('the seas of the Moon are low and its north pole is in its lowest two bands', async () => {
  const bands = await loadBands('moon', 'coarse');
  const held = (place: Point) => bands.filter((band) => geoContains(band, place)).length;
  // Mare Crisium is under every level, and Mare Imbrium over the lowest alone.
  expect([held([59, 17]), held([-16, 33])]).toEqual([0, 1]);
  expect(held([0, 89.5])).toBe(2);
  // A band that crosses the date line is there on both sides of it: the far side's highlands.
  expect([held([179.5, 30]), held([-179.5, 30])]).toEqual([6, 6]);
});

test('where Venus was never measured by Magellan it is as Pioneer Venus and Venera measured it, not its lowest ground', async () => {
  for (const detail of ['coarse', 'fine'] as const) {
    const bands = await loadBands('venus', detail);
    const held = (place: Point) => bands.filter((band) => geoContains(band, place)).length;
    // Its north pole is low, and under every level; the ground near its south pole is over the lowest. (The pole itself is too, but
    // by no more than about 100 m, as is all within two degrees of it: three degrees from it the ground is 150 m clear of a level.)
    expect([held([0, 89.5]), held([0, -87])], detail).toEqual([0, 1]);
    // The middles of the two great holes in the south: Lada Terra, and the ground west of it. Unfilled, each would be in no band.
    expect([held([-28, -66]), held([47, -60])], detail).toEqual([4, 3]);
  }
});

test('Lakshmi Planum and Maat Mons are in the highest band of Venus, and Sedna Planitia in none', async () => {
  const bands = await loadBands('venus', 'coarse');
  const held = (place: Point) => bands.filter((band) => geoContains(band, place)).length;
  expect([held([-21, 68.6]), held([-165.4, 0.5]), held([-20, 43])]).toEqual([7, 7, 0]);
  expect([held([179.5, -5]), held([-179.5, -5])]).toEqual([4, 4]);
});

test('the northern plains of Mercury are under every level, and its north pole with them', async () => {
  const bands = await loadBands('mercury', 'coarse');
  const held = (place: Point) => bands.filter((band) => geoContains(band, place)).length;
  expect([held([-80, 73]), held([0, 89.5])]).toEqual([0, 0]);
  expect([held([179.5, 30]), held([-179.5, 30])]).toEqual([3, 3]);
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
