import { geoArea, geoContains } from 'd3-geo';
import { expect, test } from 'vitest';
import { bandsNow, loadBands } from '../src/bodies/bands';
import { BODIES, BODY_IDS, isBody, POINT_LIMIT } from '../src/bodies/body';
import { buildScene } from '../src/morph/scene';
import { referenceCircles } from '../src/layers/layers';
import { bodyStyle, mapStyle, styleOf } from '../src/render/style';
import { resolvePalette } from '../src/theme/themes';
import { member } from './sceneSupport';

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
