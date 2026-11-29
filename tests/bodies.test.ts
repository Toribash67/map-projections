import { expect, test } from 'vitest';
import { BODIES, BODY_IDS, isBody } from '../src/bodies/body';
import { referenceCircles } from '../src/layers/layers';
import { bodyStyle, mapStyle, styleOf } from '../src/render/style';
import { resolvePalette } from '../src/theme/themes';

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
