import type { LonLat } from '../projections/types';

/**
 * A world from space is kept as a pyramid of tiles on a sheet of longitude and latitude, each world's in a folder of its own. Level 0 is 1,024 pixels across the
 * world and each level doubles it: level `z` has `2 * 2^z` columns and `2^z` rows of tiles, counted from the north-west.
 */
export type Tile = { z: number; x: number; y: number };

/** A tile's side in pixels of the picture it holds. Its file has a border of one pixel more on every side, of its neighbours. */
export const TILE = 512;
/** The finest level that comes with the site. */
export const BUNDLED = 3;

const rows = (z: number): number => 2 ** z;
const columns = (z: number): number => 2 * 2 ** z;

/** Where a tile lies: its north-west corner, and its side in degrees. */
export function tileBounds({ z, x, y }: Tile): { lon: number; lat: number; span: number } {
  const span = 180 / rows(z);
  return { lon: -180 + x * span, lat: 90 - y * span, span };
}

/**
 * The level to draw from where the picture has `density` pixels to a degree of the sheet: the coarsest with at least as many of
 * its own, and the finest there is where none has.
 */
export function levelFor(density: number, finest: number): number {
  const wanted = Math.ceil(Math.log2((density * 360) / (2 * TILE)));
  return Math.min(finest, Math.max(0, wanted));
}

/** The tile of the level above that holds this one, or null at the top. */
export const parent = ({ z, x, y }: Tile): Tile | null => (z === 0 ? null : { z: z - 1, x: x >> 1, y: y >> 1 });

/** Where the tiles of a world's picture are, under the site's own address. */
export const tilesOf = (body: string, site: string): string => `${site}satellite/${body}/`;

/** Where a tile's file is, under `base`, which is where its world's tiles are. */
export const tileUrl = ({ z, x, y }: Tile, base: string): string => `${base}${z}/${x}_${y}.jpg`;

// By how much a cell's reach is widened, in degrees, so that one that ends on a tile's edge has the tile beyond it too.
const EDGE = 1e-9;

/**
 * Every tile of a level that a small cell of the globe can touch, given points of it: its corners, and its middle. It may name
 * more than the cell touches and never fewer, as what is drawn of each tile is cut to the tile.
 *
 * The longitudes of a cell are a short run of the circle, which may cross the antimeridian: the run is what is left when the
 * largest gap between them is taken away. Where no gap is as much as half the circle the points go round a pole, or lie beside
 * one, and the cell has every longitude, up to that pole.
 */
export function tilesCovering(points: LonLat[], z: number): Tile[] {
  const lons = points.map(([lon]) => ((((lon + 180) % 360) + 360) % 360) - 180).sort((a, b) => a - b);
  let [south, north] = [Infinity, -Infinity];
  for (const [, lat] of points) [south, north] = [Math.min(south, lat), Math.max(north, lat)];

  // The largest gap, going round: after the last comes the first again.
  let gap = -Infinity;
  let after = 0;
  for (let i = 0; i < lons.length; i++) {
    const next = i + 1 < lons.length ? lons[i + 1]! : lons[0]! + 360;
    if (next - lons[i]! > gap) [gap, after] = [next - lons[i]!, (i + 1) % lons.length];
  }

  const [nx, ny] = [columns(z), rows(z)];
  const span = 180 / ny;
  let [first, count] = [0, nx];
  if (gap >= 180) {
    // From the far side of the gap round to its near side.
    const west = lons[after]! - EDGE;
    const reach = 360 - gap + 2 * EDGE;
    first = Math.floor((west + 180) / span);
    count = Math.min(nx, Math.floor((west + reach + 180) / span) - first + 1);
  } else if (north + south >= 0) north = 90;
  else south = -90;

  const row = (lat: number) => Math.min(ny - 1, Math.max(0, Math.floor((90 - lat) / span)));
  const tiles: Tile[] = [];
  for (let y = row(north + EDGE); y <= row(south - EDGE); y++) {
    for (let i = 0; i < count; i++) tiles.push({ z, x: (((first + i) % nx) + nx) % nx, y });
  }
  return tiles;
}
