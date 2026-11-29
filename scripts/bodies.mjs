// Fetches how high the ground of each world other than the Earth is, traces it into bands, and writes them to src/data/bodies.
// Run with `npm run bodies` to make the files again, or to reduce them another way. They are kept in the repo, so the app never
// asks anyone for anything.
//
// - Mars, from the Mars Orbiter Laser Altimeter of NASA's Mars Global Surveyor: the Mission Experiment Gridded Data Record at
//   sixteen cells to a degree, from the PDS Geosciences Node. Metres above the areoid. Public domain.
//
// A world is a grid of heights, a value for each cell of a sheet of longitude and latitude from the north pole southward. For each
// of its levels all that is higher is traced into polygons, as scripts/world-data.mjs traces the height of the Earth's land, so each
// band lies within the one before it. They are made twice: coarsely, for a map that moves, which may have no more than `POINT_LIMIT`
// points in all its bands (see src/bodies/body.ts); and finely, for a close look and for a picture, in a file of no more than
// `SIZE_LIMIT`.
//
// Another world is another row of `RECIPES`, with a description in src/bodies/body.ts, whose levels these are.
import { readFileSync, statSync } from 'node:fs';
import { contours } from 'd3-contour';
import { kept, polygons, write } from './reduce.mjs';

const CACHE = new URL('../node_modules/.cache/bodies/', import.meta.url);
const OUT = new URL('../src/data/bodies/', import.meta.url);

const POINT_LIMIT = 15_000;
const SIZE_LIMIT = 2 * 1024 * 1024;

/**
 * A world's recipe. `grid` is how many cells its file has, across and down, each value in the middle of its cell; `read` is how a
 * value is read from the file's bytes, and `scale` how many metres one is; `west` is the longitude its first column begins at; and
 * `shrink` is how many cells each way are averaged into one before anything is traced. Each detail has how far the grid is smoothed
 * first, in degrees (the sigma of a Gaussian; a world of craters is too heavy without), then the tolerance of the reduction in
 * degrees and the least area a piece may have in square degrees.
 *
 * The tolerances and least areas are what was used: the plan's to start from, tuned until each file came under its limit.
 */
const RECIPES = {
  mars: {
    url: 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img',
    grid: [5760, 2880],
    read: (bytes, i) => bytes.readInt16BE(2 * i),
    scale: 1,
    west: 0,
    shrink: 2,
    levels: [-4000, -2500, -1000, 500, 2000, 4000, 8000],
    coarse: { smooth: 0, tolerance: 0.3, least: 2 },
    fine: { smooth: 0, tolerance: 0.06, least: 0.05 },
  },
};

/** The parts of a grid where its values are `level` or more, as polygons on the sheet: `traced` of scripts/world-data.mjs, for a grid whose values are in the middles of its cells. */
function traced(values, width, height, level, tolerance, least) {
  const [shape] = contours().size([width, height]).thresholds([level])(values);
  // The tracing puts a value in the middle of its cell, and closes a shape along the edge of the grid, which is the edge of the sheet.
  const lon = (x) => (x <= 0 ? -180 : x >= width ? 180 : Math.max(-180, Math.min(180, -180 + (x * 360) / width)));
  const lat = (y) => (y <= 0 ? 90 : y >= height ? -90 : Math.max(-90, Math.min(90, 90 - (y * 180) / height)));
  const onSheet = shape.coordinates.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => [lon(x), lat(y)])));
  return polygons([{ geometry: { type: 'MultiPolygon', coordinates: onSheet } }], tolerance, least, 3);
}

/** A world's file as metres on a sheet that begins at the date line, as the app's does, `shrink` cells each way averaged into one. */
function gridOf({ grid: [across, down], read, scale, west, shrink }, bytes) {
  const [width, height] = [across / shrink, down / shrink];
  const metres = new Float32Array(width * height);
  const roll = Math.round(((west + 180) / 360) * across);
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) metres[Math.floor(y / shrink) * width + Math.floor(((x + roll) % across) / shrink)] += read(bytes, y * across + x) * scale;
  }
  for (let i = 0; i < metres.length; i++) metres[i] /= shrink * shrink;
  return { metres, width, height };
}

/** A grid smoothed by a Gaussian whose sigma is `degrees`: along each row, which goes round from its east edge to its west, then down each column, which stops at the poles. */
function smoothed({ metres, width, height }, degrees) {
  if (degrees <= 0) return metres;
  const sigma = (degrees * width) / 360;
  const reach = Math.ceil(3 * sigma);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-((k - reach) ** 2) / (2 * sigma * sigma)));
  const total = weights.reduce((a, b) => a + b, 0);
  const along = new Float32Array(metres.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += weights[k + reach] * metres[y * width + ((((x + k) % width) + width) % width)];
      along[y * width + x] = sum / total;
    }
  }
  const out = new Float32Array(metres.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -reach; k <= reach; k++) sum += weights[k + reach] * along[Math.max(0, Math.min(height - 1, y + k)) * width + x];
      out[y * width + x] = sum / total;
    }
  }
  return out;
}

const pointsOf = (bands) => bands.reduce((n, band) => n + band.coordinates.reduce((m, polygon) => m + polygon.reduce((k, ring) => k + ring.length, 0), 0), 0);

let over = false;
for (const [id, recipe] of Object.entries(RECIPES)) {
  const grid = gridOf(recipe, readFileSync(await kept(recipe.url, CACHE)));
  for (const detail of ['coarse', 'fine']) {
    const { smooth, tolerance, least } = recipe[detail];
    const values = smoothed(grid, smooth);
    const bands = recipe.levels.map((level) => traced(values, grid.width, grid.height, level, tolerance, least));
    const name = `${id}-${detail}`;
    const points = pointsOf(bands);
    process.stdout.write(`${points} points, `);
    write(OUT, name, bands);
    if (detail === 'coarse' && points > POINT_LIMIT) over = true;
    if (statSync(new URL(`${name}.json`, OUT)).size > SIZE_LIMIT) over = true;
  }
}
if (over) {
  console.error(`over a limit: ${POINT_LIMIT} points for a coarse file, ${SIZE_LIMIT / 1024 / 1024} MB for any`);
  process.exit(1);
}
