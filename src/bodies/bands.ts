import type { BodyId } from './body';

/** How fine a world's bands are: coarse for a map that moves, fine for a close look and for a picture. */
export type BandDetail = 'coarse' | 'fine';

// Traced by scripts/bodies.mjs, which says where each is from. Each file is a chunk of its own, fetched when its world is first
// chosen and never at start-up.
const files: Record<string, () => Promise<{ default: unknown }>> = {
  'mars-coarse': () => import('../data/bodies/mars-coarse.json'),
  'mars-fine': () => import('../data/bodies/mars-fine.json'),
};

const asked = new Map<string, Promise<GeoJSON.MultiPolygon[]>>();
const arrived = new Map<string, GeoJSON.MultiPolygon[]>();

/**
 * All that is higher than each level of a world, the lowest first: each lies within the one before it. The same promise and the
 * same list each time, as the cuts keep what they prepare by object; a fetch that failed is not kept, and the next asking tries again.
 */
export function loadBands(id: Exclude<BodyId, 'earth'>, detail: BandDetail): Promise<GeoJSON.MultiPolygon[]> {
  const file = `${id}-${detail}`;
  let bands = asked.get(file);
  if (!bands) {
    bands = files[file]!().then((module) => {
      const list = module.default as GeoJSON.MultiPolygon[];
      arrived.set(file, list);
      return list;
    });
    asked.set(file, bands);
    bands.catch(() => asked.delete(file));
  }
  return bands;
}

/** What has been fetched already, or null. */
export function bandsNow(id: Exclude<BodyId, 'earth'>, detail: BandDetail): GeoJSON.MultiPolygon[] | null {
  return arrived.get(`${id}-${detail}`) ?? null;
}
