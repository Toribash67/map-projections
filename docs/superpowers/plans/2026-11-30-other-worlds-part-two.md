# Other Worlds, Part Two: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Moon, Venus and Mercury as worlds of the app, each drawn in bands of height in colours of its own, with a choice of world that holds five.

**Architecture:** A world is a description, a recipe and two files, and part one left three places where that is not yet true: a table of files, levels written twice, and tests that name Mars. Those are mended first, and with them a fault in the tracing that Mars never met and Mercury does. Then each world is added as a description, a recipe and its files, and nothing else; and the choice of world is laid out for five.

**Tech Stack:** TypeScript, Vite, canvas 2D, d3-geo, d3-contour and geotiff (scripts), Vitest, Playwright. Node 24 or later: the script imports `src/bodies/body.ts` as it is.

**Spec:** `docs/superpowers/specs/2026-11-29-other-worlds-design.md`. Part two of its three. Names and photographs in export (part three) are not in this plan.

## What was measured for this plan

On 2026-11-30 a throwaway copy of `scripts/bodies.mjs` was run on the real grids of all three worlds. None of it is in the repository. What it found is what this plan is built on:

**The files are there, and are these.**

| World | File | What it is |
| --- | --- | --- |
| Moon | `https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/cylindrical/img/ldem_16.img` (33 MB) | 5760 by 2880 whole numbers, two bytes each with the **low** byte first, each half a metre, above a sphere of 1,737.4 km. From the north pole southward and from longitude 0 eastward. No cell is missing. |
| Venus | `https://planetarymaps.usgs.gov/mosaic/Venus_Magellan_Topography_Global_4641m_v02.tif` (67 MB) | A GeoTIFF of 8192 by 4096 whole metres above a sphere of 6,051 km, from longitude −180 eastward. **2.6% of the sphere is missing** (−32768). |
| Venus, for its holes | `https://pds-geosciences.wustl.edu/mgn/mgn-v-rss-5-gravity-l2-v1/mg_5201/topo/topogrd.dat` (0.5 MB) | Text: 64,800 numbers parted by white space, a grid of 360 by 180 at one degree, kilometres above a sphere of 6,051.848 km, from 89.5° north southward. Its label gives its first longitude as 240°; laid over the USGS grid it fits best (correlation 0.98) with its first column centred on **239.5° east**. |
| Mercury | `https://planetarymaps.usgs.gov/mosaic/Mercury_Messenger_USGS_DEM_Global_665m_v2.tif` (531 MB) | A GeoTIFF of 23040 by 11520 whole metres above a sphere of 2,439.4 km, from longitude 0 eastward. No cell is missing. |

**Venus has holes.** The grid the spec names is Magellan's alone: both poles above about 85°, three wedges in the south up to 15° wide, and slivers elsewhere have no measurement. NASA's one-degree grid of the same heights has them filled from Pioneer Venus and Venera, which is what the spec's "Magellan, with Venera and Pioneer Venus" asks for. So a missing cell takes its height from that grid. Traced so, no seam shows where the two meet.

**The tracing loses a shape that winds more than once round a world.** The grid is traced twice over, side by side, on the reckoning that every shape the side cuts is whole in the middle. Mercury's ground over 0 m, smoothed, has a piece that runs through 506° of longitude without closing on itself: it is whole nowhere in two sheets, and was dropped without a word, leaving that band 1.4% of the sphere where the grid has 52%. Traced over three sheets it is whole. Mars, the Moon and Venus have no such shape at the recipes below.

**Each world comes under its limits**, with the fault mended, at these recipes. Counts are of the trial's own files, made by the script's own code:

| World | Cells averaged | | Smoothed over | Tolerance | Least area | Points | Size |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Moon | 2 each way | coarse | 0.8° | 0.25° | 2 sq. degrees | 12,756 | 217 kB |
| | | fine | 0.25° | 0.06° | 0.05 | 98,619 | 1.67 MB |
| Venus | 2 each way | coarse | 0.5° | 0.3° | 2 | 13,268 | 222 kB |
| | | fine | 0.2° | 0.08° | 0.1 | 76,863 | 1.29 MB |
| Mercury | 8 each way | coarse | 0.8° | 0.3° | 2 | 13,711 | 234 kB |
| | | fine | 0.3° | 0.08° | 0.1 | 85,021 | 1.45 MB |

Not smoothed, Venus is 37,000 points and Mercury 49,000. No ring crossed in any of them. Each band's share of the sphere was within 0.003 of its smoothed grid's own share over that level. And the coarse bands of all three went through `buildScene` in a morph from the globe to Mercator and to Robinson with no place drawn wrongly, which is the fault part one had.

**Levels for Venus and Mercury** were chosen as the spec says, so that each band has a fair share of the world, from the measured spread of each world's heights:

| World | Levels, in metres | Share of the world over each, as measured |
| --- | --- | --- |
| Mars (as built) | −4000, −2500, −1000, 500, 2000, 4000, 8000 | 86, 69, 57, 45, 17, 4, 0.3% |
| Moon (the spec's) | −3000, −1500, −500, 500, 1500, 3000, 5000 | 93, 68, 47, 32, 21, 10, 3% |
| Venus | 0, 400, 700, 1000, 1500, 2500, 4000 | 89, 68, 49, 33, 18, 6, 2% |
| Mercury | −2500, −1000, 0, 1000, 2000, 3000, 4000 | 89, 70, 52, 34, 20, 10, 4% |

Venus's are close together because Venus is flat: four fifths of it lies within a kilometre of its mean.

## Global Constraints

- The worlds, in the order they are listed in: `earth`, `mars`, `moon`, `venus`, `mercury`. On screen: Earth, Mars, Moon, Venus, Mercury.
- A world is added by a description in `src/bodies/body.ts`, a recipe in `scripts/bodies.mjs`, and its two files. After Task 1 nothing else in `src/` names a world, and no task from 3 on may add a line to `src/` outside `body.ts` except where this plan says so.
- The bands of a world on the map as it is explored are **no more than 15,000 points** in all. No data file is more than two megabytes. No ring crosses itself or another, and a band is a shape on the sphere, as part one has them.
- A world's data is fetched when the world is first chosen. The map as it starts on the Earth fetches nothing of any other world.
- The Earth and Mars are drawn, listed, exported and stored exactly as they are now. **`src/data/bodies/mars-coarse.json` and `mars-fine.json` do not change by a byte**: after any change to the script, `npm run bodies -- mars` and `git diff --stat src/data/bodies` shows nothing. If it shows something, stop and say what.
- Every existing test passes unchanged, except where this plan says a test is changed.
- A world's levels, colours and the colours of its lines are the values in its task. They are the owner's to look at: if a line does not show on a world's lowest or highest ground, change that line's colour and nothing else, and record it.
- A recipe's numbers are where to start, and the trial's counts are what they should come to. If a file misses a limit, tune its smoothing, tolerance and least area and nothing else, and record what was used in the script. If a count is far from the trial's, find out why before tuning.
- Tests are named and commented in the project's plain style. Colour literals stay out of `src/render/style.ts` and the other files `tests/palette.test.ts` polices: a world's colours live in its description. Run `npm test` before every commit.
- Commit after each task. Do not push, and do not deploy: the owner looks at each world in the running app first.
- The script keeps what it fetches in `node_modules/.cache/bodies/`: 632 MB for the three worlds.
- The whole browser suite takes about eleven minutes and cannot share the checkout's port: run it in a detached worktree of the commit, outside the repository, at the end of Tasks 6 and 7, and the named spec files otherwise.
- **Not in this plan:** part three; the Earth's own height bands; and the minors the review of part one deferred (the zoom after a trip ended early, the swallowed click, browser shortcuts in a trip, "Earth radii" on another world, the name of an exported file). They are the owner's to decide.

## Review Focus

1. **A band that fills the far side of a globe in a morph**, which is how part one's bands first went wrong: on every world, from the globe to a flat map, each band is drawn where it is and nowhere else. *(Task 1 writes the test for every world there is; each world's task must pass it.)*
2. **A shape that winds more than once round a world**, and one that winds more than twice: it is traced whole, and a band that is not the share of the sphere its grid says is never written. *(Task 2)*
3. **Where Venus was never measured**: both poles and the middles of its holes are in the bands the filling grid puts them in, not in the lowest ground. *(Task 5)*
4. **A trip between two worlds neither of which is the Earth:** it flies from one to the other, and arrives on the same map with nothing of the world that was left. *(Task 6)*
5. **Several worlds asked for one after another by the arrow keys**, as a held key does in a row of five: each press ends the trip under way on the world it was going to, as one press does now; the map ends on the last world asked for, on the map that was left, and no trip is left running. *(Task 6)*

---

### Task 1: A world is a description, a recipe and its files

Nothing a visitor sees changes in this task.

**Files:**
- Modify: `src/bodies/body.ts`, `src/bodies/bands.ts`, `scripts/bodies.mjs`
- Test: `tests/bodies.test.ts`, `tests/plate.test.ts`, `e2e/bodies.spec.ts`

**Interfaces:**
- Produces:

```ts
// src/bodies/body.ts
export const BODY_IDS = ['earth', 'mars'] as const;      // the order they are listed in: the one list of worlds
export type BodyId = (typeof BODY_IDS)[number];
// BODIES, Body, isBody, POINT_LIMIT: as they are. The file keeps to syntax Node can strip: no enum, no namespace.

// src/bodies/bands.ts: loadBands and bandsNow as they are, but
// - the files are found by import.meta.glob('../data/bodies/*.json'), not listed: each still a chunk of its own, fetched when asked for;
// - a world with no file is refused by name: loadBands rejects with Error(`no bands for ${id}-${detail}`).
```

```js
// scripts/bodies.mjs
import { BODIES, POINT_LIMIT } from '../src/bodies/body.ts';
// A recipe has no `levels`: they are BODIES[id].bands.levels. POINT_LIMIT is not written here again.
// Before anything is fetched: every world with bands has a recipe and every recipe a world, or it throws, naming which.
// `npm run bodies -- moon venus` makes those worlds only; with none named, all of them.
```

- [ ] **Step 1: Rewrite `tests/bodies.test.ts` so that no test of a world's bands names Mars.** What is true of every world is asserted of every world; what is known of one is a row of a table.

```ts
const BANDED = BODY_IDS.filter((id): id is Exclude<BodyId, 'earth'> => id !== 'earth');

/**
 * What is known of each world apart from its files: a place in its highest band, a place in none, and the share of the sphere that
 * two of its bands have. A ring wound the wrong way, or a shape lost in the tracing, changes a share out of all measure.
 */
const KNOWN: Record<Exclude<BodyId, 'earth'>, { top: Point; floor: Point; shares: [band: number, from: number, to: number][] }> = {
  // Olympus Mons, and the floor of Hellas.
  mars: { top: [-133.8, 18.65], floor: [70, -42], shares: [[0, 0.75, 0.97], [3, 0.35, 0.5]] },
};

test('every world has a name, a size and a tilt, and every world but the Earth seven levels, eight colours and lines of its own', () => {
  expect(BODY_IDS).toEqual(['earth', 'mars']);
  expect(Object.keys(BODIES)).toEqual([...BODY_IDS]);
  expect(BODIES.earth).toMatchObject({ name: 'Earth', radiusKm: 6371, tilt: 23.44, bands: null, lines: null });
  for (const id of BODY_IDS) expect(BODIES[id]).toMatchObject({ id, name: expect.stringMatching(/^[A-Z][a-z]+$/), radiusKm: expect.any(Number), source: expect.stringMatching(/\S/) });
  for (const id of BANDED) {
    const { levels, colours } = BODIES[id].bands!;
    expect(levels, id).toHaveLength(7);
    expect([...levels].sort((a, b) => a - b), id).toEqual(levels);
    expect(colours, id).toHaveLength(8);
    expect(new Set(colours).size, id).toBe(8);
    for (const colour of colours) expect(colour, id).toMatch(/^#[0-9a-f]{6}$/);
    expect(Object.keys(BODIES[id].lines!), id).toEqual(['graticule', 'reference', 'standard']);
  }
  // Mars's own, as part one has them.
  expect(BODIES.mars).toMatchObject({ name: 'Mars', radiusKm: 3389.5, tilt: 25.19 });
  expect(BODIES.mars.bands).toEqual({ levels: [-4000, -2500, -1000, 500, 2000, 4000, 8000], colours: ['#f3e2c8', '#e8c9a4', '#dcae84', '#cf9a74', '#b97f5c', '#9c6247', '#7a4735', '#f4efe9'] });
  expect([isBody('mars'), isBody('pluto'), isBody(3)]).toEqual([true, false, false]);
});

test('every world drawn in bands has a coarse file and a fine one, none of more than two megabytes, and there is no other file', async () => {
  expect(Object.keys(texts).sort()).toEqual(BANDED.flatMap((id) => [`../src/data/bodies/${id}-coarse.json`, `../src/data/bodies/${id}-fine.json`]).sort());
  for (const [name, text] of Object.entries(texts)) expect((await text()).length, name).toBeLessThan(2 * 1024 * 1024);
});

test('a world with no files is refused by its name', async () => {
  await expect(loadBands('pluto' as never, 'coarse')).rejects.toThrow('no bands for pluto-coarse');
});

describe.each(BANDED)('the bands of %s', (id) => {
  test('one to a level, each within the one before it, none off the sheet, few enough points to move, and of the share its heights give it', async () => {
    // As the test of Mars is now, of `id`, with these in place of what it says of Mars:
    for (const [band, from, to] of KNOWN[id].shares) { expect(areas[band]! / (4 * Math.PI), `${detail} band ${band}`).toBeGreaterThan(from); expect(areas[band]! / (4 * Math.PI), `${detail} band ${band}`).toBeLessThan(to); }
    expect(geoContains(coarse[6]!, KNOWN[id].top)).toBe(true);
    expect(geoContains(coarse[0]!, KNOWN[id].floor)).toBe(false);
  });
  test('cut on every map without a throw, the most interrupted and one with a pole in the middle among them', async () => { /* as now, of `id` */ });
  test('no ring crosses itself or another ring of its band', async () => { /* as now, of `id` */ });
  test('a shape on the sphere and not on the sheet: no edge along the date line, and no point on a pole', async () => { /* as now, of `id` */ });

  // Review Focus 1. A band's piece that the cut gets inside out fills the far side of the globe until the map is at rest.
  test.each([{ globe: { lon: 0, lat: 0 }, to: 'mercator' }, { globe: { lon: -120, lat: 35 }, to: 'robinson' }])('in a morph from a globe at $globe.lon° to $to, each band is drawn where it is and nowhere else', async ({ globe, to }) => {
    const bands = await loadBands(id, 'coarse');
    const held = (place: Point) => bands.map((band) => geoContains(band, place));
    const [from, flat] = [member('globe', globe), member(to, { lon: globe.lon, lat: 0 })];
    const scene = buildScene(Object.fromEntries(bands.map((band, i) => [`band${i}`, band])), [from], flat, false);
    let asked = 0;
    for (let lon = -170; lon <= 170; lon += 20) {
      for (let lat = -70; lat <= 70; lat += 20) {
        // Only where it is plain what is there: every band says the same two degrees to each side.
        const here = held([lon, lat]);
        if (!([[2, 0], [-2, 0], [0, 2], [0, -2]] as Point[]).every(([dx, dy]) => held([lon + dx, lat + dy]).join() === here.join())) continue;
        asked++;
        const [x, y] = projectPoint(flat.compiled, flat.screen, [lon, lat]);
        expect(bands.map((_, i) => filledAt(scene.layers[`band${i}`]!, (piece) => piece.dst, x, y)), `at ${lon}, ${lat}`).toEqual(here);
      }
    }
    expect(asked).toBeGreaterThanOrEqual(15);
  });
});
```

The two tests that are Mars's alone (its poles, and the morphs at hand-picked places) stay as they are, outside the loop.

- [ ] **Step 2: Add to `tests/plate.test.ts`**, in `a picture of another world`, with `BANDED` as above:

```ts
test.each(BANDED)('the title that is offered, the legend and the source of %s are its own', (id) => {
  const body = BODIES[id];
  expect(titleFor(DEFAULT_LAYERS, body)).toBe(body.name);
  const [section] = legendSections(DEFAULT_LAYERS, body);
  expect(section!.rows).toHaveLength(8);
  expect([section!.rows[0]!.text, section!.rows[7]!.text]).toEqual([`over ${body.bands!.levels[6]} m`, `under ${body.bands!.levels[0]} m`]);
  expect(sourcesOf(DEFAULT_LAYERS, body)).toEqual([body.source]);
});
```

- [ ] **Step 3: Change two things in `e2e/bodies.spec.ts`.** `marsRequests` becomes `bodyRequests`, and sees a file of any world (`/bodies\/[a-z]+-(coarse|fine)/`), so that the test of the map as it starts holds for every world. And add, for every world there is:

```ts
for (const id of BODY_IDS.filter((id) => id !== 'earth')) {
  test(`${BODIES[id].name} is drawn in its own colours, the same on every theme, and the Earth comes back as it was`, async ({ page }) => {
    await open(page);
    const earth = await coloursOn(page);
    await world(page, id);
    const own = BODIES[id].bands!.colours;
    const seen = async () => (await coloursOn(page)).filter((colour) => own.includes(colour));
    // The highest band of a world may be too small to count.
    expect((await seen()).length).toBeGreaterThanOrEqual(6);
    const light = await seen();
    await page.evaluate(() => (window as any).__app.setTheme('blueprint'));
    await frames(page);
    expect(await seen()).toEqual(light);
    await page.evaluate(() => (window as any).__app.setTheme('auto'));   // as it starts
    await world(page, 'earth');
    expect(await coloursOn(page)).toEqual(earth);
  });
}
```

- [ ] **Step 4: Run them.** `npx vitest run tests/bodies.test.ts tests/plate.test.ts`. Expected: FAIL in one test only, `a world with no files is refused by its name` (a TypeError, not the message). The rest pass: Mars is all there is, and these are the tests every world to come must pass.
- [ ] **Step 5: Implement** the three changes of the Interfaces block. `BODIES` stays a `Record<BodyId, Body>`, so that a world in the list with no description does not compile.
- [ ] **Step 6: Run** `npx vitest run tests/bodies.test.ts tests/plate.test.ts tests/layers.test.ts tests/prefs.test.ts`, then `npm run bodies -- mars` and `git diff --stat src/data/bodies`, then `npm run build` and `ls dist/assets | grep mars`, then `npx playwright test e2e/bodies.spec.ts`. Expected: PASS; no difference in Mars's files; a chunk each for `mars-coarse` and `mars-fine`, as before; PASS.
- [ ] **Step 7: Commit.** `refactor: a world is a description, a recipe and its files: the table of files, the levels and the tests no longer name Mars`

---

### Task 2: A shape that winds more than once round a world is traced whole

**Files:**
- Create: `scripts/trace.mjs`, `scripts/trace.d.mts`, `tests/trace.test.ts`
- Modify: `scripts/bodies.mjs`

`scripts/bodies.mjs` is 334 lines and is about to gain three worlds, a second kind of file and a filling of holes. So the tracing moves out of it, as it is, into `scripts/trace.mjs`: everything from `side` to `smoothed`, with `PLACES`, `SQUARE` and `pointsOf`. What stays is what a world is made from: the header, `RECIPES`, `gridOf` and the loop at the foot. `scripts/trace.d.mts` gives the types of the four exports below, so that a test in TypeScript can import them: `npm run build` checks the tests' types.

**Interfaces:**
- Produces:

```ts
// scripts/trace.mjs, typed by scripts/trace.d.mts
/** As it is now, but whole whatever the shape: see below. */
export function traced(values: Float32Array, width: number, height: number, level: number, tolerance: number, least: number): { band: GeoJSON.MultiPolygon; crossed: number };
export function smoothed(grid: { metres: Float32Array; width: number; height: number }, degrees: number): Float32Array;
/** The share of the sphere where a grid is `level` or more: each cell weighed by the cosine of the latitude of its middle. */
export function shareAbove(values: Float32Array, width: number, height: number, level: number): number;
export function pointsOf(bands: GeoJSON.MultiPolygon[]): number;
```

**The fault and its cure.** `traced` lays the grid out twice, side by side, and keeps of each shape the copy that begins in the western sheet, on the reckoning that a shape the side cuts is whole in the middle. A shape that runs through more than 360° of longitude without closing round the sphere is whole nowhere in two sheets. So the grid is laid out over `turns` sheets, from two, and again with one more whenever either of these is so:

- a shape that the west side cuts, with no line from side to side and no edge at the head or the foot, reaches the last sheet (its greatest column is `(turns - 1) * width` or more): its twin a sheet on is cut by the east side;
- `turn` finds no point of a line across the sheets again a whole turn on: the line is not a ring round a pole, but the edge of a shape too long for the sheets.

Past eight sheets it throws. Everything else in `traced` holds for any number of sheets as it is written for two.

**And nothing wrong is written.** The loop in `scripts/bodies.mjs` holds each band it has traced against its grid: `geoArea(band) / (4 * Math.PI)` and `shareAbove` of the same smoothed values at that level differ by no more than `0.01`, or the file is not written, the two shares are printed with the world, the detail and the level, and the script ends amiss, as it does for a ring that crosses. The most any sound band differed by, when measured for this plan, was 0.006: Mars's coarse band over 500 m, as it is in the repository. The three new worlds' were within 0.003.

- [ ] **Step 1: Write the failing tests** in `tests/trace.test.ts`. The grid is one cell to a degree: `width` 360, `height` 180, row 0 at the north.

```ts
/** A grid that is 1 on a strip twelve degrees wide which starts at `start`° east and 40° south, and climbs as it runs east through `run`° of longitude, to 40° north; and 0 elsewhere. */
function spiral(start: number, run: number): Float32Array {
  const values = new Float32Array(360 * 180);
  for (let y = 0; y < 180; y++) {
    for (let x = 0; x < 360; x++) {
      const [lon, lat] = [-179.5 + x, 89.5 - y];
      // Every way the strip may pass this longitude: once to a turn.
      for (let along = (((lon - start) % 360) + 360) % 360; along <= run; along += 360) if (Math.abs(lat - (-40 + (80 * along) / run)) < 6) values[y * 360 + x] = 1;
    }
  }
  return values;
}
const share = (band: GeoJSON.MultiPolygon) => geoArea(band) / (4 * Math.PI);

test.each([
  ['less than a turn', 100, 300],
  ['more than a turn, cut by both sides of two sheets', 100, 500],
  ['more than two turns', 100, 800],
])('a strip that winds through %s is traced whole', (_, start, run) => {
  const values = spiral(start, run);
  const { band, crossed } = traced(values, 360, 180, 0.5, 0.01, 0.01);
  expect(crossed).toBe(0);
  expect(band.coordinates).toHaveLength(1);
  expect(share(band)).toBeCloseTo(shareAbove(values, 360, 180, 0.5), 2);
});

test('the share of a grid over a level is of the sphere, not of the sheet', () => {
  const north = new Float32Array(360 * 180).map((_, i) => (i < 360 * 60 ? 1 : 0));   // all that is north of 30° north: a quarter of the sphere
  expect(shareAbove(north, 360, 180, 0.5)).toBeCloseTo(0.25, 3);
  expect(shareAbove(north, 360, 180, 2)).toBe(0);
});

test('a cap over a pole and a belt round the equator are traced as they were', () => {
  const cap = new Float32Array(360 * 180).map((_, i) => (i < 360 * 30 ? 1 : 0));
  const belt = new Float32Array(360 * 180).map((_, i) => (i >= 360 * 80 && i < 360 * 100 ? 1 : 0));
  for (const values of [cap, belt]) expect(share(traced(values, 360, 180, 0.5, 0.01, 0.01).band)).toBeCloseTo(shareAbove(values, 360, 180, 0.5), 2);
});
```

- [ ] **Step 2: Run them.** `npx vitest run tests/trace.test.ts`. Expected: FAIL, `scripts/trace.mjs` not found.
- [ ] **Step 3: Move the tracing** into `scripts/trace.mjs` with its declarations, unchanged, and write `shareAbove`. Run again. Expected: the strip of less than a turn, the share, and the cap and belt PASS; the two longer strips FAIL, the first with a share near nothing and the second with `a line across the doubled sheet is not the same in both sheets`. If the first of those passes, move its `start` until it fails: it is cut by both sides only where it begins more than 40° east of the date line.
- [ ] **Step 4: Implement** the turns in `traced`, and the holding of each band against its grid in the loop of `scripts/bodies.mjs`.
- [ ] **Step 5: Run** `npx vitest run tests/trace.test.ts tests/bodies.test.ts`, then `npm run bodies -- mars` and `git diff --stat src/data/bodies`. Expected: PASS; Mars's two files are made with no complaint about a share, and do not differ.
- [ ] **Step 6: Commit.** `fix: a shape that winds more than once round a world is traced whole, and a band that is not the share of the sphere its grid has is not written`

---

### Task 3: The Moon

**Files:**
- Create: `src/data/bodies/moon-coarse.json`, `src/data/bodies/moon-fine.json`
- Modify: `src/bodies/body.ts`, `scripts/bodies.mjs`, `src/layers/layers.ts:189-201` (`referenceCircles`), `README.md`
- Test: `tests/bodies.test.ts`

**The description**, after Mars in `BODY_IDS` and in `BODIES`:

| | |
| --- | --- |
| `name`, `radiusKm`, `tilt` | `'Moon'`, `1737.4`, `1.54` |
| `levels` | `-3000, -1500, -500, 500, 1500, 3000, 5000`, measured from a sphere of 1,737.4 km |
| `colours` | `#8f8d89 #a3a19d #b5b3af #c7c5c0 #d6d4cf #e2e0db #eeece8 #faf9f6` |
| `lines` | graticule `rgba(60, 40, 30, 0.18)`, reference `#5c5a56`, standard `#3b3a37` |
| `source` | `'NASA LOLA, Lunar Reconnaissance Orbiter'` |

**The recipe:** the Moon's file of the table at the head of this plan, `grid: [5760, 2880]`, read with `readInt16LE`, `scale: 0.5`, `west: 0`, `shrink: 2`, `coarse: { smooth: 0.8, tolerance: 0.25, least: 2 }`, `fine: { smooth: 0.25, tolerance: 0.06, least: 0.05 }`. This is the first time the smoothing runs on a world that ships.

**Its reference circles.** The spec has the equator alone on the Moon, Venus and Mercury, "where the tilt is under a degree". That is so of Mercury only: the Moon's axis is 1.54° from upright and Venus's 2.64°. What the spec wants is kept and its number is not: `referenceCircles` draws the equator alone where the tilt is **under three degrees**, where tropics would lie all but on the equator and polar circles all but on the poles.

- [ ] **Step 1: Write the failing tests** in `tests/bodies.test.ts`. `BODY_IDS` is expected to be `['earth', 'mars', 'moon']`. In the test of the reference circles: `expect(lats(1.54)).toEqual([0])`, `expect(lats(2.64)).toEqual([0])` and `expect(lats(3)).toEqual([0, 3, -3, 87, -87])`. And:

```ts
// In the test of every world:
expect(BODIES.moon).toMatchObject({ name: 'Moon', radiusKm: 1737.4, tilt: 1.54, source: 'NASA LOLA, Lunar Reconnaissance Orbiter' });
expect(BODIES.moon.bands).toEqual({ levels: [-3000, -1500, -500, 500, 1500, 3000, 5000], colours: ['#8f8d89', '#a3a19d', '#b5b3af', '#c7c5c0', '#d6d4cf', '#e2e0db', '#eeece8', '#faf9f6'] });
expect(BODIES.moon.lines).toEqual({ graticule: 'rgba(60, 40, 30, 0.18)', reference: '#5c5a56', standard: '#3b3a37' });

// In KNOWN: the highlands of the far side, north of Korolev, and the floor of Apollo, in the South Pole-Aitken basin.
moon: { top: [-158.6, 5.4], floor: [-152, -36], shares: [[0, 0.88, 0.97], [2, 0.42, 0.52]] },

test('the seas of the Moon are low and its north pole is in its lowest two bands', async () => {
  const bands = await loadBands('moon', 'coarse');
  const held = (place: Point) => bands.filter((band) => geoContains(band, place)).length;
  // Mare Crisium is under every level, and Mare Imbrium over the lowest alone.
  expect([held([59, 17]), held([-16, 33])]).toEqual([0, 1]);
  expect(held([0, 89.5])).toBe(2);
  // A band that crosses the date line is there on both sides of it: the far side's highlands.
  expect([held([179.5, 30]), held([-179.5, 30])]).toEqual([6, 6]);
});
```

- [ ] **Step 2: Run them.** `npx vitest run tests/bodies.test.ts`. Expected: FAIL, no `moon` in `BODIES`.
- [ ] **Step 3: Implement** the description, the recipe and `referenceCircles`, and make the files: `npm run bodies -- moon`. Expected: about 12,756 points and 217 kB coarse, 98,619 points and 1.67 MB fine, no ring crossing, no share amiss.
- [ ] **Step 4: Run** `npx vitest run tests/bodies.test.ts tests/plate.test.ts tests/layers.test.ts` and `npx playwright test e2e/bodies.spec.ts`. Expected: PASS, the Moon's rows of every loop among them.
- [ ] **Step 5: Look at it.** With the dev server up, save a picture of the Moon on Robinson, on the globe, and zoomed in four times on Mare Imbrium, on the Atlas and Blueprint themes, with the reference circles and standard lines on. Read them: the seas of the near side are dark and whole, the far side pale and pocked, the graticule and both lines show on the darkest ground and the palest, one reference circle, and zoomed in the edges are not straight. Fix what is wrong before going on. Keep the pictures in the scratchpad for the owner.
- [ ] **Step 6: Write it down.** `README.md`: the Moon in the line for the choice of world, and a sentence for LOLA where Mars's data is told of. The header of `scripts/bodies.mjs`: the Moon's source, as Mars's is there.
- [ ] **Step 7: Commit.** `feat: the Moon is a world: its bands of height from LOLA, smoothed so that its craters do not weigh the map down`

---

### Task 4: Mercury

**Files:**
- Create: `src/data/bodies/mercury-coarse.json`, `src/data/bodies/mercury-fine.json`
- Modify: `src/bodies/body.ts`, `scripts/bodies.mjs`, `package.json`, `README.md`
- Test: `tests/bodies.test.ts`

**Interfaces:**
- Produces, for Task 5: a recipe may have `tiff: true` in place of `grid`, `read` and `scale`. Its file is then a GeoTIFF of metres, whose size and values `geotiff` reads (`fromFile`, `getImage`, `readRasters`), as `scripts/world-data.mjs` reads the climates. `west` and `shrink` mean what they do for any world.

**The description**, last in `BODY_IDS` and in `BODIES`:

| | |
| --- | --- |
| `name`, `radiusKm`, `tilt` | `'Mercury'`, `2439.7`, `0.03` |
| `levels` | `-2500, -1000, 0, 1000, 2000, 3000, 4000`, measured from a sphere of 2,439.4 km |
| `colours` | `#6f655c #82776d #958a7f #a89d91 #bbb0a4 #cdc3b8 #dfd6cc #f1ebe3` |
| `lines` | graticule `rgba(40, 28, 20, 0.22)`, reference `#4a4138`, standard `#2e2822` |
| `source` | `'NASA MESSENGER, USGS'` |

It is a warmer and darker grey than the Moon's, so that the two are not taken for one another.

**The recipe:** Mercury's file of the table at the head of this plan, `tiff: true`, `west: 0`, `shrink: 8`, `coarse: { smooth: 0.8, tolerance: 0.3, least: 2 }`, `fine: { smooth: 0.3, tolerance: 0.08, least: 0.1 }`. The file is 531 MB and is read whole: `package.json`'s `bodies` gets `--max-old-space-size=8192`, as `world-data` has.

- [ ] **Step 1: Write the failing tests** in `tests/bodies.test.ts`. `BODY_IDS` is expected to end `'moon', 'mercury'` (Venus comes between them in Task 5). And:

```ts
expect(BODIES.mercury).toMatchObject({ name: 'Mercury', radiusKm: 2439.7, tilt: 0.03, source: 'NASA MESSENGER, USGS' });
expect(BODIES.mercury.bands).toEqual({ levels: [-2500, -1000, 0, 1000, 2000, 3000, 4000], colours: ['#6f655c', '#82776d', '#958a7f', '#a89d91', '#bbb0a4', '#cdc3b8', '#dfd6cc', '#f1ebe3'] });
expect(BODIES.mercury.lines).toEqual({ graticule: 'rgba(40, 28, 20, 0.22)', reference: '#4a4138', standard: '#2e2822' });

// In KNOWN: the high ground on the equator near 8° west, and Rachmaninoff, the lowest ground there is.
// The second share is of the band that was lost before Task 2: half the world is over 0 m.
mercury: { top: [-8, 6], floor: [57.6, 27.6], shares: [[0, 0.85, 0.95], [2, 0.46, 0.58]] },

test('the northern plains of Mercury are under every level, and its north pole with them', async () => {
  const bands = await loadBands('mercury', 'coarse');
  const held = (place: Point) => bands.filter((band) => geoContains(band, place)).length;
  expect([held([-80, 73]), held([0, 89.5])]).toEqual([0, 0]);
  expect([held([179.5, 30]), held([-179.5, 30])]).toEqual([3, 3]);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, no `mercury` in `BODIES`.
- [ ] **Step 3: Implement** the description, the reading of a GeoTIFF and the recipe, and make the files: `npm run bodies -- mercury`. Expected: about 13,711 points and 234 kB coarse, 85,021 points and 1.45 MB fine, no ring crossing, no share amiss. Then `npm run bodies -- mars moon` and `git diff --stat src/data/bodies`: nothing but Mercury's two new files.
- [ ] **Step 4: Run** `npx vitest run tests/bodies.test.ts tests/plate.test.ts` and `npx playwright test e2e/bodies.spec.ts`. Expected: PASS.
- [ ] **Step 5: Look at it**, as the Moon was looked at, zoomed in on Caloris (163° east, 31° north): a world of craters with a pale high belt along the equator, plainly not the Moon beside the Moon's picture, its lines showing on its darkest ground. Keep the pictures for the owner.
- [ ] **Step 6: Write it down** in `README.md` and the script's header: MESSENGER's heights, as the USGS publishes them.
- [ ] **Step 7: Commit.** `feat: Mercury is a world: its bands of height from MESSENGER`

---

### Task 5: Venus

**Files:**
- Create: `src/data/bodies/venus-coarse.json`, `src/data/bodies/venus-fine.json`
- Modify: `src/bodies/body.ts`, `scripts/bodies.mjs`, `README.md`
- Test: `tests/bodies.test.ts`

**Interfaces:**
- Consumes: a recipe with `tiff: true` (Task 4).
- Produces: a recipe may have `missing`, the value that stands for no measurement, and `fill`, where such a cell is measured from instead: `{ url, grid: [across, down], first, scale, add }`. The fill's file is text, numbers parted by white space, row by row from the north, each in the middle of its cell; `first` is the longitude of the middle of its first column, and a height in metres is a number times `scale`, plus `add`. A missing cell takes the fill's height at its own middle, between the four fill cells round it, going round at the date line and held at the poles. A file with a missing cell and no `fill` is an error.

**The description**, between the Moon and Mercury in `BODY_IDS` and in `BODIES`:

| | |
| --- | --- |
| `name`, `radiusKm`, `tilt` | `'Venus'`, `6051.8`, `2.64` (its axis is upside down, 177.36° from its orbit's: 2.64° from upright) |
| `levels` | `0, 400, 700, 1000, 1500, 2500, 4000`, measured from a sphere of 6,051 km |
| `colours` | `#f6e7b4 #efd592 #e6c072 #dba856 #cc8c40 #b56f30 #955425 #fbf4dc` |
| `lines` | graticule `rgba(60, 40, 30, 0.18)`, reference `#8a5a1e`, standard `#5e3a12` |
| `source` | `'NASA Magellan, with Pioneer Venus and Venera, USGS'` |

Its highest is near white, as Mars's is: only Maxwell, Maat and the tops of Aphrodite reach it.

**The recipe:** Venus's file, `tiff: true`, `west: -180`, `shrink: 2`, `missing: -32768`, `fill: { url: <the one-degree grid>, grid: [360, 180], first: 239.5, scale: 1000, add: 848 }`, `coarse: { smooth: 0.5, tolerance: 0.3, least: 2 }`, `fine: { smooth: 0.2, tolerance: 0.08, least: 0.1 }`. The 848 is the difference of the two spheres the grids are measured from, 6,051.848 km and 6,051 km.

- [ ] **Step 1: Write the failing tests** in `tests/bodies.test.ts`. `BODY_IDS` is expected to be `['earth', 'mars', 'moon', 'venus', 'mercury']`. And:

```ts
expect(BODIES.venus).toMatchObject({ name: 'Venus', radiusKm: 6051.8, tilt: 2.64, source: 'NASA Magellan, with Pioneer Venus and Venera, USGS' });
expect(BODIES.venus.bands).toEqual({ levels: [0, 400, 700, 1000, 1500, 2500, 4000], colours: ['#f6e7b4', '#efd592', '#e6c072', '#dba856', '#cc8c40', '#b56f30', '#955425', '#fbf4dc'] });
expect(BODIES.venus.lines).toEqual({ graticule: 'rgba(60, 40, 30, 0.18)', reference: '#8a5a1e', standard: '#5e3a12' });

// In KNOWN: Maxwell Montes, and Atalanta Planitia.
venus: { top: [3.3, 65.2], floor: [165, 64], shares: [[0, 0.84, 0.94], [2, 0.43, 0.54]] },

// Review Focus 3
test('where Venus was never measured by Magellan it is as Pioneer Venus and Venera measured it, not its lowest ground', async () => {
  for (const detail of ['coarse', 'fine'] as const) {
    const bands = await loadBands('venus', detail);
    const held = (place: Point) => bands.filter((band) => geoContains(band, place)).length;
    // Its north pole is low, and under every level; its south pole is over the lowest.
    expect([held([0, 89.5]), held([0, -89.5])], detail).toEqual([0, 1]);
    // The middles of the two great holes in the south: Lada Terra, and the ground west of it. Unfilled, each would be in no band.
    expect([held([-28, -66]), held([45, -60])], detail).toEqual([4, 3]);
  }
});

test('Lakshmi Planum and Maat Mons are in the highest band of Venus, and Sedna Planitia in none', async () => {
  const bands = await loadBands('venus', 'coarse');
  const held = (place: Point) => bands.filter((band) => geoContains(band, place)).length;
  expect([held([-21, 68.6]), held([-165.4, 0.5]), held([-20, 43])]).toEqual([7, 7, 0]);
  expect([held([179.5, 30]), held([-179.5, 30])]).toEqual([3, 3]);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, no `venus` in `BODIES`.
- [ ] **Step 3: Implement** the description, the filling and the recipe, and make the files: `npm run bodies -- venus`. Expected: about 13,268 points and 222 kB coarse, 76,863 points and 1.29 MB fine, no ring crossing, no share amiss. Then `npm run bodies` for every world and `git diff --stat src/data/bodies`: nothing but Venus's two new files.
- [ ] **Step 4: Run** `npx vitest run tests/bodies.test.ts tests/plate.test.ts` and `npx playwright test e2e/bodies.spec.ts`. Expected: PASS.
- [ ] **Step 5: Look at it**, as the Moon was looked at, and besides on an azimuthal map centred on each pole and on Robinson centred on 20° west, where the largest hole is in the middle. Ishtar and Aphrodite stand out dark with pale tops; and where the holes were there is no straight edge, no wedge and no step: the ground runs on. If a seam shows, say so and stop: it is the owner's to decide what Venus's holes are drawn as. Keep the pictures for the owner.
- [ ] **Step 6: Write it down** in `README.md` and the script's header: Magellan's heights as the USGS publishes them, and that what Magellan did not measure is from NASA's one-degree grid, which has it from Pioneer Venus and Venera.
- [ ] **Step 7: Commit.** `feat: Venus is a world: its bands of height from Magellan, and from Pioneer Venus and Venera where Magellan did not measure`

---

### Task 6: The choice of world holds five

**Files:**
- Modify: `src/style.css:267-316` (the choice of world), `src/ui/worldChooser.ts` (its comment; its code if the layout needs it)
- Test: `e2e/bodies.spec.ts`, `e2e/trip.spec.ts`

A row of five does not fit: the sidebar is 260 px wide and "Mercury" alone is a fifth of it. So the choice is **two rows, three worlds over two: Earth, Mars, Moon; Venus, Mercury.** Each row fills the width, with a hairline between any two worlds, across and down. It is still one group of radios, in the order of `BODY_IDS`, and an arrow key goes through all five and round. The world that is chosen is in the accent's wash laid over the panel's colour, as it is now, whatever is behind the hairlines. It is the same below 720 px, where the sidebar is laid out otherwise.

- [ ] **Step 1: Write the failing browser tests.** In `e2e/bodies.spec.ts`, the existing test of the choice expects five radios where it expects two (a test this plan changes). And:

```ts
// The second is the narrow layout, as e2e/layout.spec.ts has it: the sidebar under the map, as wide as the window.
for (const width of [1260, 400]) {
  test(`at ${width} px the choice is of five worlds in two rows, three over two, with no name cut short`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    await expect(worlds(page).getByRole('radio')).toHaveCount(5);
    const cells = await page.locator('.world').evaluateAll((els) => els.map((el) => { const box = el.getBoundingClientRect(); return { name: el.textContent, top: Math.round(box.top), left: box.left, right: box.right, cut: el.scrollWidth > el.clientWidth }; }));
    expect(cells.map((cell) => cell.name)).toEqual(['Earth', 'Mars', 'Moon', 'Venus', 'Mercury']);
    expect(cells.filter((cell) => cell.cut)).toEqual([]);
    const rows = [...new Set(cells.map((cell) => cell.top))];
    expect(rows.map((top) => cells.filter((cell) => cell.top === top).length)).toEqual([3, 2]);
    // Each row fills the choice from side to side, and the choice is within its panel.
    const group = (await worlds(page).boundingBox())!;
    for (const top of rows) {
      const row = cells.filter((cell) => cell.top === top);
      expect(Math.abs(row[0]!.left - group.x)).toBeLessThanOrEqual(2);
      expect(Math.abs(row.at(-1)!.right - (group.x + group.width))).toBeLessThanOrEqual(2);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test('an arrow key goes through the five worlds and round to the first', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await worlds(page).getByRole('radio', { name: 'Earth' }).focus();
  for (const id of ['mars', 'moon', 'venus', 'mercury', 'earth']) {
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((id) => (window as any).__app.body === id, id);
    await expect(page.locator(`[data-world="${id}"] input`)).toBeChecked();
  }
});
```

In `e2e/trip.spec.ts`. Its clock is paused, and a file still comes when it comes: so `fetched` takes the world to have fetched ahead of a trip (`fetched(page, id = 'mars')`), and leaves the map on the Earth as it does now. `rgb`, `near` and `coloursOn` move from `e2e/bodies.spec.ts` to `e2e/support.ts`, and both files import them. `FOLD`, `ACROSS`, `UNFOLD`, `onMap`, `app`, `body`, `middle` and `worldsInSight` are that file's own.

```ts
/** Puts the map on a world with no trip, on the paused clock. */
async function onWorld(page: Page, id: string) {
  await page.evaluate((id) => (window as any).__app.setBody(id, { trip: false }), id);
  await expect.poll(() => body(page)).toBe(id);
  await page.clock.runFor(32);
}

// Review Focus 4
test('from Mars to Venus: it flies from one to the other, and arrives on the same map with nothing of Mars', async ({ page }) => {
  await onMap(page, 'robinson');
  await fetched(page, 'venus');
  await onWorld(page, 'mars');
  const before = await state(page);
  await travel(page, 'venus');
  await page.clock.runFor(FOLD + ACROSS / 2);
  expect(await worldsInSight(page)).toBe(2);
  await page.clock.runFor(ACROSS / 2 + UNFOLD + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'venus', 'venus']);
  expect(await state(page)).toEqual(before);
  // The middle of the map is one of Venus's colours, and none of Mars's is anywhere on it.
  const pixel = await middle(page);
  expect(BODIES.venus.bands!.colours.some((colour) => near(pixel, rgb(colour)))).toBe(true);
  expect((await coloursOn(page)).filter((colour) => BODIES.mars.bands!.colours.includes(colour))).toEqual([]);
});

// Review Focus 5
test('three more worlds asked for one after another by an arrow key: each press ends the trip under way on its world, and the map ends on the last', async ({ page }) => {
  await onMap(page, 'robinson');
  for (const id of ['moon', 'venus', 'mercury']) await fetched(page, id);
  const before = await state(page);
  await travel(page, 'mars');
  await page.clock.runFor(200);
  // As one press does now: the trip under way ends on the world it was going to, and the next begins from there.
  for (const [shown, wanted] of [['mars', 'moon'], ['moon', 'venus'], ['venus', 'mercury']]) {
    await page.keyboard.press('ArrowRight');
    expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, shown, wanted]);
    await page.clock.runFor(100);
  }
  await page.clock.runFor(FOLD + ACROSS + UNFOLD + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted, app.bodyNotice]')).toEqual([false, 'mercury', 'mercury', null]);
  await expect(page.locator('[data-world="mercury"] input')).toBeChecked();
  expect(await state(page)).toEqual(before);
});
```

- [ ] **Step 2: Run them.** `npx playwright test e2e/bodies.spec.ts e2e/trip.spec.ts`. Expected: the two tests of the layout FAIL (one row of five, and "Mercury" cut short or the row wider than its panel). The arrow keys and both trips may pass as they are: part one made no difference between worlds. If one of those three fails, that is a fault of part one that five worlds have brought out: find its cause before changing anything (superpowers:systematic-debugging).
- [ ] **Step 3: Implement** the two rows.
- [ ] **Step 4: Run** the same two files, and `npm test` (`tests/palette.test.ts` and `e2e/layout.spec.ts` police the stylesheet and the sidebar). Expected: PASS.
- [ ] **Step 5: Look at it.** Save the sidebar on the Atlas, Blueprint and dark themes at 1260 px and at 600 px, with Earth chosen and with Mercury chosen, and with the notice of a world that could not be fetched shown. Read them: hairlines of one weight throughout, none doubled and none missing; the chosen world's wash the colour it was in the row of two; the notice under both rows. Keep the pictures for the owner.
- [ ] **Step 6: Run the whole browser suite** in a detached worktree of this commit. Expected: PASS.
- [ ] **Step 7: Commit.** `feat: the choice of world holds five, in two rows`

---

### Task 7: Written down, and ready for the owner

**Files:**
- Modify: `README.md`, `docs/ideas.md`, `docs/superpowers/specs/2026-11-29-other-worlds-design.md`

- [ ] **Step 1: `README.md`.** The line for the choice of world names all five, and says each is from its own measured heights. The paragraph of whose data it is has every world's source as its task wrote it, the limits, and what is true of when the files are fetched: the coarse when a world is first chosen, the fine when it is first looked at closely or pictured. It says now that both are fetched when Mars is chosen, which is not so.
- [ ] **Step 2: `docs/ideas.md`.** Other worlds: part two of three done, with the date.
- [ ] **Step 3: The spec.** Its status line: parts one and two built. In "What building it changed", a part for part two with every ruling that departs from the spec or that the spec left open, each with its reason:
  - the levels and colours of Venus and Mercury, and the colours of the lines on all three;
  - the recipe each world was made with, and the points and size it came to;
  - Venus's holes and what fills them, and that the spec's table named one grid where two are used;
  - the reference circles: the equator alone under three degrees of tilt, not one, and why;
  - the tracing over as many sheets as a shape needs, the fault that called for it, and the share every band is held to;
  - the choice of world in two rows;
  - whatever the looks of Tasks 3 to 6 changed.
- [ ] **Step 4: Run** `npm test`, `npm run build`, and the whole browser suite in a detached worktree. Expected: PASS, all three.
- [ ] **Step 5: Commit.** `docs: the Moon, Venus and Mercury: what was built, and what building it changed`
- [ ] **Step 6: Hand over to the owner.** The pictures of Tasks 3 to 6, by world; the points and size of each file; anything that was tuned or changed from this plan, and why. Nothing is pushed until the owner has looked at each world in the running app.
