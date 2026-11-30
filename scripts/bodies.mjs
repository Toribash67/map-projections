// Fetches how high the ground of each world other than the Earth is, traces it into bands, and writes them to src/data/bodies.
// Run with `npm run bodies` to make the files again, or to reduce them another way. They are kept in the repo, so the app never
// asks anyone for anything.
//
// - Mars, from the Mars Orbiter Laser Altimeter of NASA's Mars Global Surveyor: the Mission Experiment Gridded Data Record at
//   sixteen cells to a degree, from the PDS Geosciences Node. Metres above the areoid. Public domain.
// - The Moon, from the Lunar Orbiter Laser Altimeter of NASA's Lunar Reconnaissance Orbiter: the LOLA gridded data record at sixteen
//   cells to a degree, from the PDS Geosciences Node. Half metres above a sphere of 1,737.4 km. Public domain.
// - Mercury, from MESSENGER's heights as the USGS publishes them: the global DEM at 665 metres a cell, a GeoTIFF of whole metres above
//   a sphere of 2,439.4 km, from the north pole southward and from longitude 0 eastward. Public domain.
// - Venus, from Magellan's heights as the USGS publishes them: the global topography at 4,641 metres a cell, a GeoTIFF of whole metres
//   above a sphere of 6,051 km, from the north pole southward and from longitude -180 eastward. Magellan did not measure 2.6% of the
//   sphere (both poles above about 85 degrees, wedges in the south, slivers): there the height is NASA's one-degree grid, which has
//   Magellan's with what it did not measure filled from Pioneer Venus and Venera, kilometres above a sphere of 6,051.848 km. Public domain.
//
// A world is a grid of heights, a value for each cell of a sheet of longitude and latitude from the north pole southward. For each
// of its levels all that is higher is traced into polygons, so each band lies within the one before it. They are made twice:
// coarsely, for a map that moves, which may have no more than `POINT_LIMIT` points in all its bands (see src/bodies/body.ts); and
// finely, for a close look and for a picture, in a file of no more than `SIZE_LIMIT`.
//
// The bands are shapes on the sphere, not on the sheet. The app cuts them on the sphere, in a morph along a globe's edge and along
// every seam, and a shape of the sheet, slit along the date line and opened out along each pole, is cut wrongly there: its slit
// has no width, and its edge along a pole is one point many times. So a band that crosses the date line goes on across it, and one
// that covers a pole has a ring round the pole and no edge at it. A ring is wound with what it bounds on its right as it runs with
// north up: clockwise round a small shape, and the other way round a hole in one.
//
// And a band's rings do not cross themselves or one another. Reducing a ring can make it cross itself where it is thin: a spike
// becomes a bow-tie, whose small loop is wound backwards, and on the sphere a loop wound backwards is all the sphere but itself. A
// cut through one, as a globe's edge makes, filled the far side of the globe in a morph. So where the reduction has made two
// segments meet, the points it took from between them are put back, a point at a time, until they are clear of one another.
//
// Another world is another row of `RECIPES`, with a description in src/bodies/body.ts, whose levels it is traced at.
import { readFileSync, statSync } from 'node:fs';
import { geoArea } from 'd3-geo';
import { fromFile } from 'geotiff';
import { BODIES, POINT_LIMIT } from '../src/bodies/body.ts';
import { kept, write } from './reduce.mjs';
import { pointsOf, shareAbove, smoothed, traced } from './trace.mjs';

const CACHE = new URL('../node_modules/.cache/bodies/', import.meta.url);
const OUT = new URL('../src/data/bodies/', import.meta.url);

const SIZE_LIMIT = 2 * 1024 * 1024;
// How far the share of the sphere a band has may be from the share its grid has at its level. A band that is further has lost a
// shape, or has one wound the wrong way: the most a sound one was measured to be from it is 0.006.
const SHARE_LIMIT = 0.01;

/**
 * A world's recipe. `grid` is how many cells its file has, across and down, each value in the middle of its cell; `read` is how a
 * value is read from the file's bytes, and `scale` how many metres one is; `west` is the longitude its first column begins at; and
 * `shrink` is how many cells each way are averaged into one before anything is traced. A recipe with `tiff: true` has a GeoTIFF of
 * metres in place of `grid`, `read` and `scale`: its size and values are read from the file, whole. Each detail has how far the grid is smoothed
 * first, in degrees on the ground (the sigma of a Gaussian; a world of craters is too heavy without), then the tolerance of the reduction in
 * degrees and the least area a piece may have in square degrees.
 *
 * A file may not have measured every cell: `missing` is the value that stands for none. Each such cell is measured from `fill` instead,
 * a file of numbers parted by white space, `grid` of them, row by row from the north, each in the middle of its cell, whose first column
 * is centred on the longitude `first`; a height in metres is a number times `scale`, plus `add`. A missing cell takes the fill's height at
 * its own middle, between the four fill cells round it, going round at the date line and held at the poles. This is done on the file's
 * own cells, before they are averaged.
 *
 * The tolerances and least areas are what was used: the plan's to start from, which came under each limit as they were.
 */
const RECIPES = {
  mars: {
    url: 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img',
    grid: [5760, 2880],
    read: (bytes, i) => bytes.readInt16BE(2 * i),
    scale: 1,
    west: 0,
    shrink: 2,
    coarse: { smooth: 0, tolerance: 0.3, least: 2 },
    fine: { smooth: 0, tolerance: 0.06, least: 0.05 },
  },
  moon: {
    url: 'https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/cylindrical/img/ldem_16.img',
    grid: [5760, 2880],
    read: (bytes, i) => bytes.readInt16LE(2 * i),
    scale: 0.5,
    west: 0,
    shrink: 2,
    coarse: { smooth: 0.8, tolerance: 0.25, least: 2 },
    fine: { smooth: 0.25, tolerance: 0.06, least: 0.05 },
  },
  venus: {
    url: 'https://planetarymaps.usgs.gov/mosaic/Venus_Magellan_Topography_Global_4641m_v02.tif',
    tiff: true,
    west: -180,
    shrink: 2,
    missing: -32768,
    // NASA's one-degree grid: Magellan's heights with what it did not measure filled from Pioneer Venus and Venera. Its sphere is 848 m
    // larger in radius than the file's. Its first column is centred on 240 degrees east, as its label says: laid over the file's
    // heights, it fits best within a tenth of a degree of there (a correlation of 0.988; half a degree west, 0.985, and east, 0.979).
    fill: { url: 'https://pds-geosciences.wustl.edu/mgn/mgn-v-rss-5-gravity-l2-v1/mg_5201/topo/topogrd.dat', grid: [360, 180], first: 240, scale: 1000, add: 848 },
    coarse: { smooth: 0.5, tolerance: 0.3, least: 2 },
    fine: { smooth: 0.2, tolerance: 0.08, least: 0.1 },
  },
  mercury: {
    url: 'https://planetarymaps.usgs.gov/mosaic/Mercury_Messenger_USGS_DEM_Global_665m_v2.tif',
    tiff: true,
    west: 0,
    shrink: 8,
    coarse: { smooth: 0.8, tolerance: 0.3, least: 2 },
    fine: { smooth: 0.3, tolerance: 0.08, least: 0.1 },
  },
};

/** A GeoTIFF of metres as the recipe of a file of cells has it: its size, and a reader of its values. */
async function readTiff(file) {
  const image = await (await fromFile(file)).getImage();
  const [values] = await image.readRasters();
  return { grid: [image.getWidth(), image.getHeight()], read: (v, i) => v[i], scale: 1, source: values };
}

const readText = async (url) => readFileSync(await kept(url, CACHE), 'utf8');

/** The height in metres of a recipe's fill at a longitude and latitude, between the four cells round it. */
function filledAt({ grid: [across, down], first, scale, add }, numbers, lon, lat) {
  const c = ((((lon - first) % 360) + 360) % 360) * (across / 360);
  const r = Math.min(down - 1, Math.max(0, ((90 - lat) * down) / 180 - 0.5));
  const [c0, r0] = [Math.floor(c), Math.floor(r)];
  const [c1, r1] = [(c0 + 1) % across, Math.min(r0 + 1, down - 1)];
  const [fc, fr] = [c - c0, r - r0];
  const at = (col, row) => numbers[row * across + col];
  const top = at(c0, r0) * (1 - fc) + at(c1, r0) * fc;
  const bottom = at(c0, r1) * (1 - fc) + at(c1, r1) * fc;
  return (top * (1 - fr) + bottom * fr) * scale + add;
}

/** The numbers of a fill's file: `across` times `down` of them, each a number, or it is not the file its recipe describes. */
function fillNumbers({ url, grid: [across, down] }, text) {
  const numbers = text.trim().split(/\s+/).map(Number);
  if (numbers.length !== across * down) throw new Error(`${url} has ${numbers.length} numbers, not ${across * down}`);
  const odd = numbers.findIndex((n) => !Number.isFinite(n));
  if (odd >= 0) throw new Error(`${url} has something that is not a number as its number ${odd + 1}`);
  return numbers;
}

/** A world's file as metres on a sheet that begins at the date line, as the app's does, `shrink` cells each way averaged into one. */
function gridOf({ grid: [across, down], read, scale, west, shrink, missing, filled }, bytes) {
  const [width, height] = [across / shrink, down / shrink];
  const metres = new Float32Array(width * height);
  const roll = Math.round(((west + 180) / 360) * across);
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      let value = read(bytes, y * across + x);
      if (value === missing) {
        if (!filled) throw new Error('a cell was never measured, and the recipe has no fill');
        value = filledAt(filled.fill, filled.numbers, west + ((x + 0.5) * 360) / across, 90 - ((y + 0.5) * 180) / down) / scale;
      }
      metres[Math.floor(y / shrink) * width + Math.floor(((x + roll) % across) / shrink)] += value * scale;
    }
  }
  for (let i = 0; i < metres.length; i++) metres[i] /= shrink * shrink;
  return { metres, width, height };
}

// Every world with bands has a recipe and every recipe a world, before anything is fetched.
const banded = Object.values(BODIES).filter((body) => body.bands).map((body) => body.id);
const unmade = banded.filter((id) => !(id in RECIPES));
const unknown = Object.keys(RECIPES).filter((id) => !banded.includes(id));
if (unmade.length > 0) throw new Error(`no recipe for ${unmade.join(', ')}, which has bands`);
if (unknown.length > 0) throw new Error(`a recipe for ${unknown.join(', ')}, which is not a world with bands`);
const asked = process.argv.slice(2);
const stray = asked.filter((id) => !(id in RECIPES));
if (stray.length > 0) throw new Error(`no recipe for ${stray.join(', ')}`);

let amiss = false;
for (const id of asked.length > 0 ? asked : Object.keys(RECIPES)) {
  const recipe = RECIPES[id];
  const file = await kept(recipe.url, CACHE);
  const { source, ...tiff } = recipe.tiff ? await readTiff(file) : { source: readFileSync(file) };
  const filled = recipe.fill && { fill: recipe.fill, numbers: fillNumbers(recipe.fill, await readText(recipe.fill.url)) };
  const grid = gridOf({ ...recipe, ...tiff, filled }, source);
  for (const detail of ['coarse', 'fine']) {
    const { smooth, tolerance, least } = recipe[detail];
    const values = smoothed(grid, smooth);
    const made = BODIES[id].bands.levels.map((level) => traced(values, grid.width, grid.height, level, tolerance, least));
    const bands = made.map(({ band }) => band);
    const name = `${id}-${detail}`;
    const crossed = made.reduce((sum, { crossed }) => sum + crossed, 0);
    if (crossed > 0) {
      console.error(`${name}: ${crossed} rings cross themselves or one another`);
      amiss = true;
      continue;
    }
    // Each band holds as much of the sphere as its grid does over its level.
    const unlike = BODIES[id].bands.levels
      .map((level, i) => ({ level, band: geoArea(bands[i]) / (4 * Math.PI), grid: shareAbove(values, grid.width, grid.height, level) }))
      .filter(({ band, grid }) => Math.abs(band - grid) > SHARE_LIMIT);
    if (unlike.length > 0) {
      for (const { level, band, grid } of unlike) console.error(`${name} over ${level} m: the band has ${band.toFixed(4)} of the sphere, and its grid ${grid.toFixed(4)}`);
      amiss = true;
      continue;
    }
    const points = pointsOf(bands);
    process.stdout.write(`${points} points, `);
    write(OUT, name, bands);
    if (detail === 'coarse' && points > POINT_LIMIT) amiss = true;
    if (statSync(new URL(`${name}.json`, OUT)).size > SIZE_LIMIT) amiss = true;
  }
}
if (amiss) {
  console.error(`not as it must be: no ring may cross, a band has the share of the sphere its grid has, a coarse file has ${POINT_LIMIT} points at most, and any file ${SIZE_LIMIT / 1024 / 1024} MB`);
  process.exit(1);
}
