// Fetches how high the ground of each world other than the Earth is, traces it into bands, and writes them to src/data/bodies.
// Run with `npm run bodies` to make the files again, or to reduce them another way. They are kept in the repo, so the app never
// asks anyone for anything.
//
// - Mars, from the Mars Orbiter Laser Altimeter of NASA's Mars Global Surveyor: the Mission Experiment Gridded Data Record at
//   sixteen cells to a degree, from the PDS Geosciences Node. Metres above the areoid. Public domain.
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
import { contours } from 'd3-contour';
import { BODIES, POINT_LIMIT } from '../src/bodies/body.ts';
import { filled, kept, rounded, sheetArea, write } from './reduce.mjs';

const CACHE = new URL('../node_modules/.cache/bodies/', import.meta.url);
const OUT = new URL('../src/data/bodies/', import.meta.url);

const SIZE_LIMIT = 2 * 1024 * 1024;

/**
 * A world's recipe. `grid` is how many cells its file has, across and down, each value in the middle of its cell; `read` is how a
 * value is read from the file's bytes, and `scale` how many metres one is; `west` is the longitude its first column begins at; and
 * `shrink` is how many cells each way are averaged into one before anything is traced. Each detail has how far the grid is smoothed
 * first, in degrees (the sigma of a Gaussian; a world of craters is too heavy without), then the tolerance of the reduction in
 * degrees and the least area a piece may have in square degrees.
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
};

const PLACES = 3;
// The side (degrees) of the squares the sheet is laid out in, to find what may meet without holding every segment against every other.
const SQUARE = 2;

/** Which side of the line from a to b the point c is on: above zero to its left, zero on it. */
const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const within = (a, b, p) => p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
/** Whether two segments cross, each with an end to either side of the other; or, if `touching` counts, meet at all. */
function meet(a, b, c, d, touching) {
  const [s1, s2, s3, s4] = [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)];
  if (s1 * s2 < 0 && s3 * s4 < 0) return true;
  return touching && ((s1 === 0 && within(a, b, c)) || (s2 === 0 && within(a, b, d)) || (s3 === 0 && within(c, d, a)) || (s4 === 0 && within(c, d, b)));
}

/** Douglas and Peucker's reduction of the points from `a` to `b`, as `reduce` of scripts/reduce.mjs does it, but marking the points that are kept: so that more of them can be kept afterwards. */
function mark(points, a, b, tolerance, keep) {
  const stack = [[a, b]];
  while (stack.length > 0) {
    const [from, to] = stack.pop();
    const at = farthest(points, from, to);
    if (at.index < 0 || at.distance <= tolerance) continue;
    keep[at.index] = 1;
    stack.push([from, at.index], [at.index, to]);
  }
}

/** The point between two others that is farthest from the line through them, and how far it is. */
function farthest(points, a, b) {
  const [ax, ay] = points[a];
  const [dx, dy] = [points[b][0] - ax, points[b][1] - ay];
  const length = Math.hypot(dx, dy);
  let [distance, index] = [-1, -1];
  for (let i = a + 1; i < b; i++) {
    const [px, py] = [points[i][0] - ax, points[i][1] - ay];
    const d = length === 0 ? Math.hypot(px, py) : Math.abs(px * dy - py * dx) / length;
    if (d > distance) [distance, index] = [d, i];
  }
  return { distance, index };
}

/**
 * The segments of some rings that meet another, or another of their own ring that they do not follow: each as its ring and where in
 * it the segment is. A ring is its points in order, with longitudes that run on past the date line and do not jump at it: so two
 * segments are held against one another as near as whole turns bring them. With `touching`, meeting at all counts, so that what is
 * left has nothing near a tangle in it; without, only crossing does.
 */
function meeting(rings, touching) {
  const segments = [];
  rings.forEach((points, r) => {
    for (let k = 0; k + 1 < points.length; k++) segments.push({ r, k, last: points.length - 2, a: points[k], b: points[k + 1] });
  });
  const across = 360 / SQUARE;
  const squares = new Map();
  for (const segment of segments) {
    const { a, b } = segment;
    for (let x = Math.floor(Math.min(a[0], b[0]) / SQUARE); x <= Math.floor(Math.max(a[0], b[0]) / SQUARE); x++) {
      for (let y = Math.floor(Math.min(a[1], b[1]) / SQUARE); y <= Math.floor(Math.max(a[1], b[1]) / SQUARE); y++) {
        const key = (((x % across) + across) % across) * 1000 + y;
        if (!squares.has(key)) squares.set(key, []);
        squares.get(key).push(segment);
      }
    }
  }
  const found = new Set();
  for (const here of squares.values()) {
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const [s, t] = [here[i], here[j]];
        // Two of one ring that follow one another share an end, as its last does with its first.
        if (s.r === t.r && (Math.abs(s.k - t.k) <= 1 || (Math.min(s.k, t.k) === 0 && Math.max(s.k, t.k) === s.last))) continue;
        const turns = 360 * Math.round((s.a[0] - t.a[0]) / 360);
        if (meet(s.a, s.b, [t.a[0] + turns, t.a[1]], [t.b[0] + turns, t.b[1]], touching)) found.add(s).add(t);
      }
    }
  }
  return [...found];
}

/**
 * Rings as they were traced, reduced, and with none that crosses itself or another. Each is `{ traced, round, of, first }`: its
 * points, with longitudes that run on; whether it goes round a pole, and so ends a whole turn from where it began; which polygon it
 * is of; and whether a polygon is nothing without it, as it is without its outer ring. Where the reduction has made two segments
 * meet, each has the point put back that it had cut farthest across, and so on until they are clear of one another: as they were
 * traced, they were. A ring too small to keep is left out, with the holes in it; a ring round a pole is never too small.
 */
function untangled(all, tolerance, least) {
  for (const ring of all) {
    ring.points = rounded(ring.traced, PLACES);
    ring.keep = new Uint8Array(ring.points.length);
    ring.keep[0] = ring.keep[ring.points.length - 1] = 1;
    mark(ring.points, 0, ring.points.length - 1, tolerance, ring.keep);
    const reduced = ring.points.filter((_, at) => ring.keep[at]);
    // Too few points to be a ring, or a ring too small to keep: as it is reduced at first, whatever is put back later.
    ring.whole = ring.round || (reduced.length >= 4 && Math.abs(sheetArea(rounded(filled(reduced), PLACES))) >= least);
  }
  const gone = new Set(all.filter((ring) => ring.first && !ring.whole).map((ring) => ring.of));
  const rings = all.filter((ring) => ring.whole && !gone.has(ring.of));
  const keptOf = (ring) => {
    const at = [];
    ring.keep.forEach((on, i) => on && at.push(i));
    return at;
  };
  for (;;) {
    const at = rings.map(keptOf);
    // Those that can have a point put back: one that joins two points next to one another is as it was traced.
    const tangled = meeting(rings.map((ring, r) => at[r].map((i) => ring.points[i])), true)
      .map(({ r, k }) => ({ r, from: at[r][k], to: at[r][k + 1] }))
      .filter(({ from, to }) => to - from > 1);
    if (tangled.length === 0) break;
    for (const { r, from, to } of tangled) rings[r].keep[farthest(rings[r].points, from, to).index] = 1;
  }
  for (const ring of rings) ring.reduced = rounded(filled(ring.points.filter((_, i) => ring.keep[i])), PLACES);
  return rings;
}

/** A longitude that has run on past the date line, as one between -180 and 180. */
const turned = (lon) => Math.round(((((lon + 180) % 360) + 360) % 360 - 180) * 10 ** PLACES) / 10 ** PLACES;

/**
 * The parts of a grid where its values are `level` or more, as polygons on the sphere, and how many of their rings cross: none, if
 * all is well. The grid is `width` by `height` cells from the north-west corner of the sheet, each value in the middle of its cell.
 *
 * The grid is traced twice over, side by side, so that what crosses the date line is traced whole across it; and with a row above
 * it and one below, each the height of its pole all along, so that what covers a pole reaches the head or the foot of the sheet all
 * along too. Of the two of everything, the one that begins in the western sheet is kept. What is left that touches the edge of the
 * doubled sheet goes round the sphere: of each of its lines from one side of the doubled sheet to the other, one whole turn is a
 * ring round a pole, and its edges along the head, the foot and the sides are no part of it.
 */
function traced(values, width, height, level, tolerance, least) {
  const [across, down] = [2 * width, height + 2];
  const doubled = new Float32Array(across * down);
  const pole = (row) => {
    let sum = 0;
    for (let x = 0; x < width; x++) sum += values[row * width + x];
    return sum / width;
  };
  doubled.fill(pole(0), 0, across);
  doubled.fill(pole(height - 1), (down - 1) * across);
  for (let y = 0; y < height; y++) for (let x = 0; x < across; x++) doubled[(y + 1) * across + x] = values[y * width + (x % width)];
  const [shape] = contours().size([across, down]).thresholds([level])(doubled);

  // The tracing puts a value in the middle of its cell: a column's at half past its number, and likewise a row's. The row of each
  // pole is half a cell from the row next to it, which is half a cell from the pole.
  const cell = 180 / height;
  // The western sheet is the sheet itself, from the date line to the date line, and the eastern goes a whole turn on from there.
  const lon = (x) => -180 + (x * 360) / width;
  const lat = (y) => (y <= 0.5 ? 90 : y <= 1.5 ? 90 - ((y - 0.5) * cell) / 2 : y >= down - 0.5 ? -90 : y >= down - 1.5 ? -90 + ((down - 0.5 - y) * cell) / 2 : 90 - (y - 1) * cell);
  // The tracing winds a ring the other way from the app, once north is up: so each is turned round.
  const placed = (ring) => ring.map(([x, y]) => [lon(x), lat(y)]).reverse();
  /** Which edge of the doubled sheet a traced point is on, if any: there the tracing closes a shape that the sphere does not. */
  const edge = ([x, y]) => (x <= 0 ? 'west' : x >= across ? 'east' : y <= 0 ? 'head' : y >= down ? 'foot' : null);
  /** Whether a ring is the one of its two that is kept: it begins in the western sheet. */
  const western = (ring) => ring.reduce((least, [x]) => Math.min(least, x), Infinity) < width;

  /** One whole turn of a line that goes from one side of the doubled sheet to the other, which is two turns of a ring round a pole. */
  const turn = (line) => {
    const seen = new Map();
    for (let i = 0; i < line.length; i++) {
      const [x, y] = line[i];
      const key = `${Math.round((((x % 360) + 360) % 360) * 1e6)} ${Math.round(y * 1e6)}`;
      const before = seen.get(key);
      if (before !== undefined && Math.abs(Math.abs(x - line[before][0]) - 360) < 1e-6) return [...line.slice(before, i), [line[before][0] + 360 * Math.sign(x - line[before][0]), line[before][1]]];
      if (before === undefined) seen.set(key, i);
    }
    throw new Error('a line across the doubled sheet is not the same in both sheets');
  };

  const all = [];
  shape.coordinates.forEach(([outer, ...holes], of) => {
    const edges = outer.map(edge);
    if (!edges.some(Boolean)) {
      // A shape of its own, with its holes: twice over, and one is kept.
      if (!western(outer)) return;
      all.push({ traced: placed(outer), round: false, of, first: true }, ...holes.map((hole) => ({ traced: placed(hole), round: false, of, first: false })));
      return;
    }
    // Its lines between one edge of the doubled sheet and the next, from where it leaves an edge to where it comes to one.
    const from = edges.findIndex(Boolean);
    const open = [...outer.slice(from, -1), ...outer.slice(0, from + 1)];
    const sides = open.map(edge);
    const lines = [];
    for (let i = 1; i < open.length; i++) {
      if (sides[i]) continue;
      let end = i;
      while (!sides[end + 1]) end++;
      lines.push({ left: sides[i - 1], came: sides[end + 1], points: open.slice(i, end + 1) });
      i = end;
    }
    const round = lines.filter(({ left, came }) => (left === 'west' && came === 'east') || (left === 'east' && came === 'west'));
    // A shape that the side of the doubled sheet cut, and that is whole in the middle of it.
    if (round.length === 0 && !edges.includes('head') && !edges.includes('foot')) return;
    // What goes round the sphere: a ring round a pole for each line across, or none where it covers both poles, and the holes in
    // it, once each. None of its rings is its outer ring: each bounds it as much as any other does.
    all.push(...round.map(({ points }) => ({ traced: turn(placed(points)), round: true, of, first: false })));
    all.push(...holes.filter(western).map((hole) => ({ traced: placed(hole), round: false, of, first: false })));
  });

  const rings = untangled(all, tolerance, least);
  const coordinates = [];
  const at = new Map();
  for (const ring of rings) {
    const points = ring.reduced.map(([x, y]) => [turned(x), y]);
    // A ring round a pole ends where it began, a whole turn on.
    if (ring.round) points[points.length - 1] = points[0];
    if (!at.has(ring.of)) at.set(ring.of, coordinates.push([]) - 1);
    coordinates[at.get(ring.of)].push(points);
  }
  const crossed = new Set(meeting(rings.map((ring) => ring.reduced), false).map(({ r }) => r)).size;
  return { band: { type: 'MultiPolygon', coordinates }, crossed };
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
  const grid = gridOf(recipe, readFileSync(await kept(recipe.url, CACHE)));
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
    const points = pointsOf(bands);
    process.stdout.write(`${points} points, `);
    write(OUT, name, bands);
    if (detail === 'coarse' && points > POINT_LIMIT) amiss = true;
    if (statSync(new URL(`${name}.json`, OUT)).size > SIZE_LIMIT) amiss = true;
  }
}
if (amiss) {
  console.error(`not as it must be: no ring may cross, a coarse file has ${POINT_LIMIT} points at most, and any file ${SIZE_LIMIT / 1024 / 1024} MB`);
  process.exit(1);
}
