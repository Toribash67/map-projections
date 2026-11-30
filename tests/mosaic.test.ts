import { describe, expect, test } from 'vitest';
import { shrinker } from '../scripts/mosaic.mjs';

/** A plane made smaller, of rows given whole. */
function shrunk(rows: number[][], across: number, down: number): number[][] {
  const plane = shrinker(rows[0]!.length, rows.length, across, down);
  for (const row of rows) plane.push(Uint8Array.from(row));
  return Array.from({ length: down }, (_, y) => [...plane.out.subarray(y * across, (y + 1) * across)]);
}

describe('a picture made smaller', () => {
  test('by a whole number of times: each sample is the mean of those under it', () => {
    expect(shrunk([[0, 20, 100, 100], [40, 60, 100, 100], [8, 8, 0, 0], [8, 8, 0, 200]], 2, 2)).toEqual([[30, 100], [8, 50]]);
  });

  test('by a number that is not whole: a sample under two is counted in each by the share of it that is', () => {
    // Three to two: the middle one is half in each.
    expect(shrunk([[30, 90, 0]], 2, 1)).toEqual([[50, 30]]);
    expect(shrunk([[30], [90], [0]], 1, 2)).toEqual([[50], [30]]);
  });

  test('is as bright as it was, and one colour stays that colour', () => {
    const rows = Array.from({ length: 45 }, (_, y) => Array.from({ length: 90 }, (_, x) => (x * 37 + y * 91) % 256));
    const small = shrunk(rows, 16, 8).flat();
    const mean = (values: number[]): number => values.reduce((sum, v) => sum + v, 0) / values.length;
    expect(mean(small)).toBeCloseTo(mean(rows.flat()), 0);
    expect(new Set(shrunk(Array.from({ length: 45 }, () => new Array<number>(90).fill(173)), 16, 8).flat())).toEqual(new Set([173]));
  });

  test('left as large as it is, is as it was; and is not made larger', () => {
    expect(shrunk([[1, 2], [3, 4]], 2, 2)).toEqual([[1, 2], [3, 4]]);
    expect(() => shrinker(4, 2, 8, 2)).toThrow('not made larger');
  });
});
