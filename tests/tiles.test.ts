import { expect, test, vi } from 'vitest';
import { NoTiles, TileSource } from '../src/satellite/tiles';

const picture = (url: string) => ({ url });

test('a tile is asked for once while it is on its way', async () => {
  const load = vi.fn(async (url: string) => picture(url));
  const source = new TileSource(load, './satellite/mars/');
  const [a, b] = await Promise.all([source.get({ z: 3, x: 5, y: 2 }), source.get({ z: 3, x: 5, y: 2 })]);
  expect(load).toHaveBeenCalledTimes(1);
  expect(load).toHaveBeenCalledWith('./satellite/mars/3/5_2.jpg');
  expect(a.image).toBe(b.image);
  expect(a.of).toEqual({ z: 3, x: 5, y: 2 });
  expect(source.missed).toBe(0);
});

test('a tile that does not come is the one above it', async () => {
  const load = vi.fn(async (url: string) => {
    if (url.endsWith('/3/5_2.jpg')) throw new Error('404');
    return picture(url);
  });
  const source = new TileSource(load, './satellite/mars/');
  const got = await source.get({ z: 3, x: 5, y: 2 });
  expect(got.of).toEqual({ z: 2, x: 2, y: 1 });
  expect(got.image).toEqual({ url: './satellite/mars/2/2_1.jpg' });
  expect(source.missed).toBe(1);
  // Its neighbour comes as itself, and is not counted.
  expect((await source.get({ z: 3, x: 4, y: 2 })).of).toEqual({ z: 3, x: 4, y: 2 });
  expect(source.missed).toBe(1);
});

test('a tile is counted as missed once, however often it is asked for', async () => {
  const load = vi.fn(async (url: string) => {
    if (url.includes('/3/')) throw new Error('404');
    return picture(url);
  });
  const source = new TileSource(load, './satellite/mars/');
  await source.get({ z: 3, x: 5, y: 2 });
  await source.get({ z: 3, x: 5, y: 2 });
  await source.get({ z: 3, x: 6, y: 2 });
  expect(source.missed).toBe(2);
});

test('with nothing at all there are no tiles', async () => {
  const source = new TileSource(async () => Promise.reject(new Error('offline')), './');
  await expect(source.get({ z: 3, x: 5, y: 2 })).rejects.toBeInstanceOf(NoTiles);
});

test('a tile that failed is asked for again later', async () => {
  let failing = true;
  const load = vi.fn(async (url: string) => {
    if (failing && url.includes('/3/')) throw new Error('timeout');
    return picture(url);
  });
  const source = new TileSource(load, './satellite/mars/');
  expect((await source.get({ z: 3, x: 5, y: 2 })).of.z).toBe(2);
  failing = false;
  expect((await source.get({ z: 3, x: 5, y: 2 })).of.z).toBe(3);
  // And is no longer one that did not come.
  expect(source.missed).toBe(0);
});
