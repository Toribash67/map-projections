import { expect, test } from 'vitest';
import { levelFor, parent, tileBounds, tilesCovering, tilesOf, tileUrl } from '../src/satellite/pyramid';

test('a level is the coarsest that is fine enough', () => {
  expect(levelFor(1000 / 360, 3)).toBe(0);
  // A 4K world needs 4,096 across.
  expect(levelFor(3840 / 360, 3)).toBe(2);
  expect(levelFor(3840 / 360 / Math.cos((62.5 * Math.PI) / 180), 6)).toBe(4);
  // A1 needs more than there is.
  expect(levelFor(9933 / 360, 3)).toBe(3);
  expect(levelFor(0.01, 3)).toBe(0);
});

test('tiles are addressed from the north-west', () => {
  expect(tileBounds({ z: 0, x: 0, y: 0 })).toEqual({ lon: -180, lat: 90, span: 180 });
  expect(tileBounds({ z: 3, x: 15, y: 7 })).toEqual({ lon: 157.5, lat: -67.5, span: 22.5 });
  expect(parent({ z: 3, x: 15, y: 7 })).toEqual({ z: 2, x: 7, y: 3 });
  expect(parent({ z: 0, x: 1, y: 0 })).toBeNull();
  // Each world's are in a folder of its own.
  expect(tilesOf('earth', './')).toBe('./satellite/earth/');
  expect(tileUrl({ z: 3, x: 5, y: 2 }, tilesOf('mars', './'))).toBe('./satellite/mars/3/5_2.jpg');
});

test('a cell in the middle of a tile has that tile alone', () => {
  expect(tilesCovering([[10, 23], [11, 23], [11, 24], [10, 24]], 3)).toEqual([{ z: 3, x: 8, y: 2 }]);
});

test('a cell across the antimeridian has the tiles of both sides and none between', () => {
  const tiles = tilesCovering([[179, 10], [-179, 10], [179, 12], [-179, 12]], 3);
  expect(tiles.map((t) => t.x).sort((a, b) => a - b)).toEqual([0, 15]);
});

test('a cell that holds a pole has every tile round it', () => {
  const tiles = tilesCovering([[0, 89.5], [90, 89.5], [180, 89.5], [-90, 89.5]], 3);
  expect(tiles).toHaveLength(16);
  expect(tiles.every((t) => t.y === 0)).toBe(true);
});

test('a cell on a tile edge has the tiles of both sides', () => {
  expect(tilesCovering([[22.5, 0], [22.4, 0.1]], 3).length).toBeGreaterThanOrEqual(2);
});
