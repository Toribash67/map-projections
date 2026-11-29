# Other Worlds, Part One: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A choice of world for the whole app, with Mars drawn in bands of height on the map and in export, and a trip through space when the world is changed.

**Architecture:** A world is a description (`Body`) and its data files. Its bands are polygons that go through the scene, the cut and `DRAW_ORDER` as the Earth's land does, with a style made from the theme's by `bodyStyle`. `App` holds the world that is shown, its data, and a drawing list to each world. The trip is a small state machine in `App` over the morph it has: fold to the globe, fly two still pictures of the globes across, unfold.

**Tech Stack:** TypeScript, Vite, canvas 2D, d3-geo, d3-contour (scripts), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-29-other-worlds-design.md`. Part one of its three. The Moon, Venus and Mercury (part two) and names and photographs in export (part three) are not in this plan.

## Global Constraints

- In code the new thing is a **body** (`Body`, `BodyId`, `src/bodies/`), because `World` is already the Earth's extra data (`src/data/world.ts`). On screen it is **World**.
- Worlds in this plan: `earth` and `mars` only. Nothing may be written so that a third needs code beyond a description, a recipe in the script, and its files.
- Mars's levels, in metres: `-4000, -2500, -1000, 500, 2000, 4000, 8000`. Its colours, lowest ground first: `#f3e2c8 #e8c9a4 #dcae84 #cf9a74 #b97f5c #9c6247 #7a4735 #f4efe9`.
- The bands of a world on the map as it is explored are **no more than 15,000 points** in all. No data file is more than two megabytes.
- A world's data is fetched when the world is first chosen. The map as it starts on the Earth fetches nothing of another world.
- A theme changes the page, the accent and the panels on another world, and never its bands or the lines drawn on it.
- The Earth is drawn, listed, exported and stored exactly as it is now. Every existing test passes unchanged, except where this plan says a test is changed.
- Tests are named and commented in the project's plain style. Colour literals stay out of `src/render/style.ts` (an existing test forbids them): a world's colours live in its description.
- Commit after each task. Do not push, and do not deploy: the owner looks at Mars in the running app first.
- The full browser suite takes about eleven minutes: run it in the background at the end of Tasks 5, 6 and 8, and the named spec files otherwise.

## Review Focus

1. **A second world asked for before the first has come** (Mars, then Earth again at once, or Mars twice): the map ends on the last world asked for, with no trip left running and the chooser showing that world. *(Task 8)*
2. **A world asked for while a morph or a slide is under way:** the trip starts from where the map is, and unfolds into the projection the map was going to. *(Task 8)*
3. **The window resized during the trip:** the globes are not stretched, and the map on arrival fits the new window. *(Task 8)*
4. **What was stored before this existed:** no `body` and no `height` flag reads as the Earth with Height on; a `body` the app does not know reads as the Earth. *(Task 4)*
5. **The export view open when the world changes:** there is no trip, and the picture is made again of the new world with none of the Earth's layers in it. *(Task 6)*

---

### Task 1: A world as a description

**Files:**
- Create: `src/bodies/body.ts`
- Modify: `src/render/style.ts` (`Style.bands`, `styleOf`, new `bodyStyle`), `src/layers/layers.ts:155-164` (`TROPIC`, `REFERENCE`)
- Test: `tests/bodies.test.ts` (new)

**Interfaces:**
- Produces:

```ts
// src/bodies/body.ts
export type BodyId = 'earth' | 'mars';
export const BODY_IDS: readonly BodyId[];            // ['earth', 'mars'], the order they are listed in
export interface Body {
  id: BodyId;
  name: string;                                      // 'Earth', 'Mars'
  radiusKm: number;                                  // 6371, 3389.5
  tilt: number;                                      // degrees: 23.44, 25.19
  /** Seven levels in metres and eight colours, the first for the ground under every band. Null for the Earth. */
  bands: { levels: readonly number[]; colours: readonly string[] } | null;
  /** The colours of the lines drawn on it, the same on every theme. Null for the Earth, whose lines are the theme's. */
  lines: { graticule: string; reference: string; standard: string } | null;
  /** Whose data its ground is, for a picture's line of sources. */
  source: string;                                    // 'Natural Earth', 'NASA MOLA, Mars Global Surveyor'
}
export const BODIES: Record<BodyId, Body>;
export const isBody: (v: unknown) => v is BodyId;
export const POINT_LIMIT = 15_000;

// src/layers/layers.ts
export function referenceCircles(tilt: number): GeoJSON.MultiLineString;   // the same object for the same tilt

// src/render/style.ts
// Style gains `bands: string[]`: the colours of the bands above the lowest ground, [] on the Earth.
export function bodyStyle(style: Style, body: Body): Style;                // the same object for the same style and body
```

Mars's lines: graticule `rgba(60, 40, 30, 0.18)`, reference `#7d4a33`, standard `#5a2f22`.

- [ ] **Step 1: Write the failing tests** in `tests/bodies.test.ts`

```ts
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
```

- [ ] **Step 2: Run them.** `npx vitest run tests/bodies.test.ts`. Expected: FAIL, `src/bodies/body` not found.
- [ ] **Step 3: Implement** `src/bodies/body.ts`, `referenceCircles` (in place of `REFERENCE`, which `sceneLayers` uses with the Earth's tilt for now), and `bodyStyle` with `Style.bands`. `bodyStyle` is kept by style and body, as `overPicture` is kept by style.
- [ ] **Step 4: Run** `npx vitest run tests/bodies.test.ts tests/layers.test.ts tests/palette.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: a world is a description: its size, its tilt, its bands and the colours of its lines`

---

### Task 2: Mars's bands

**Files:**
- Create: `scripts/bodies.mjs`, `src/bodies/bands.ts`, `src/data/bodies/mars-coarse.json`, `src/data/bodies/mars-fine.json`
- Modify: `package.json` (script `"bodies": "node scripts/bodies.mjs"`)
- Test: `tests/bodies.test.ts`

**Interfaces:**
- Consumes: `BODIES`, `POINT_LIMIT` (Task 1); `kept`, `polygons`, `write` from `scripts/reduce.mjs`.
- Produces:

```ts
// src/bodies/bands.ts
export type BandDetail = 'coarse' | 'fine';
/** All that is higher than each level of a world, the lowest first. The same promise and the same list each time; a fetch that failed is not kept. */
export function loadBands(id: Exclude<BodyId, 'earth'>, detail: BandDetail): Promise<GeoJSON.MultiPolygon[]>;
export function bandsNow(id: Exclude<BodyId, 'earth'>, detail: BandDetail): GeoJSON.MultiPolygon[] | null;
```

Each file is a JSON array of seven `MultiPolygon`s and a chunk of its own, imported only inside `loadBands` (as `src/data/world.ts` does its files).

**The script.** It fetches `https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img` once into `node_modules/.cache/bodies/` with `kept`. The file is 5760 by 2880 whole numbers of metres, two bytes each with the high byte first, from the north pole southward and from longitude 0 eastward, each in the middle of its cell. It is rolled to start at −180°, halved to 2880 by 1440 by averaging, and traced at each level exactly as `traced` in `scripts/world-data.mjs` does (`first` = 0.5). A recipe per world is a row of a table in the script: file, byte order, scale, levels, and for each detail a smoothing (0 for Mars), tolerance and least area.

| Mars | Tolerance | Least area | Must come to |
| --- | --- | --- | --- |
| coarse | 0.3° | 2 sq. degrees | at most 15,000 points |
| fine | 0.06° | 0.05 | at most 2 MB |

These are where to start. If a file misses its limit, tune its two numbers and nothing else, and record what was used in the script.

- [ ] **Step 1: Write the failing tests** in `tests/bodies.test.ts`

```ts
const points = (bands: GeoJSON.MultiPolygon[]) => bands.reduce((n, band) => n + band.coordinates.reduce((m, polygon) => m + polygon.reduce((k, ring) => k + ring.length, 0), 0), 0);

test('Mars has a band to a level, each within the one before it, none off the sheet, and few enough points to move', async () => {
  const [coarse, fine] = [await loadBands('mars', 'coarse'), await loadBands('mars', 'fine')];
  for (const bands of [coarse, fine]) {
    expect(bands).toHaveLength(7);
    for (const band of bands) for (const polygon of band.coordinates) for (const ring of polygon) for (const [lon, lat] of ring) expect(Math.abs(lon!) <= 180 && Math.abs(lat!) <= 90).toBe(true);
    // Each lies within the one before it: a higher band is smaller. Measured as tests/world.test.ts measures the Earth's heights.
    const areas = bands.map((band) => band.coordinates.reduce((sum, polygon) => sum + geoArea({ type: 'Polygon', coordinates: polygon }), 0));
    for (let i = 1; i < areas.length; i++) expect(areas[i]!).toBeLessThan(areas[i - 1]!);
    // Wound as the cut reads it. Wound the other way these shares would be what is left of the globe: about two fifths of Mars
    // is over 500 m, and nearly all of it over -4000 m. (A band of Mars may be more than half the globe, as none of the Earth's is.)
    expect(areas[3]! / (4 * Math.PI)).toBeGreaterThan(0.35);
    expect(areas[3]! / (4 * Math.PI)).toBeLessThan(0.5);
    expect(areas[0]! / (4 * Math.PI)).toBeGreaterThan(0.75);
    expect(areas[0]! / (4 * Math.PI)).toBeLessThan(0.97);
  }
  expect(points(coarse)).toBeLessThanOrEqual(POINT_LIMIT);
  expect(points(fine)).toBeGreaterThan(points(coarse));
  // Olympus Mons is in the highest band, and the floor of Hellas in none.
  expect(geoContains(coarse[6]!, [-133.8, 18.65])).toBe(true);
  expect(geoContains(coarse[0]!, [70, -42])).toBe(false);
  expect(await loadBands('mars', 'coarse')).toBe(coarse);
  expect(bandsNow('mars', 'coarse')).toBe(coarse);
});

test('no file of a world is more than two megabytes', () => {
  for (const name of readdirSync('src/data/bodies')) expect(statSync(`src/data/bodies/${name}`).size, name).toBeLessThan(2 * 1024 * 1024);
});

test('Mars\'s bands are cut on every map without a throw, the most interrupted and one with a pole in the middle among them', async () => {
  const bands = await loadBands('mars', 'coarse');
  for (const id of ['goode', 'butterfly', 'peirce', 'globe', 'mercator', 'azimuthal-equidistant']) {
    const m = member(id, id === 'azimuthal-equidistant' ? { lon: 0, lat: 90, tilt: 0 } : undefined);
    const scene = buildScene(Object.fromEntries(bands.map((band, i) => [`band${i}`, band])), [m], null, false);
    expect(scene.layers.band0!.length, id).toBeGreaterThan(0);
  }
});
```

`member` is `tests/sceneSupport.ts`'s. Use the stop ids the catalog has for these maps.

- [ ] **Step 2: Run them.** Expected: FAIL, `src/bodies/bands` not found.
- [ ] **Step 3: Write `scripts/bodies.mjs`** and the `bodies` script, run `npm run bodies`, and commit what it writes. Expected output: a line for each file with its points and size, within the table's limits.
- [ ] **Step 4: Implement `src/bodies/bands.ts`.**
- [ ] **Step 5: Run** `npx vitest run tests/bodies.test.ts`. Expected: PASS.
- [ ] **Step 6: Commit.** `feat: Mars's heights, traced from MOLA into seven bands, coarse for a map that moves and fine for a close look`

---

### Task 3: A world's layers in a scene

**Files:**
- Modify: `src/layers/layers.ts`, `src/layers/mapData.ts`
- Test: `tests/layers.test.ts`, `tests/draw.test.ts`, `tests/svg.test.ts`

**Interfaces:**
- Consumes: `Body`, `BODIES`, `referenceCircles`, `Style.bands` (Task 1); `loadBands`, `BandDetail` (Task 2).
- Produces:

```ts
// src/layers/layers.ts
export type MapLayerId = 'land' | 'height' | 'coast' | ... ;        // 'height' is new, on by default
export interface MapData { ...; bands?: GeoJSON.GeoJsonObject[] }   // a world's bands, lowest first
/** The layers of the map itself that a world has, in the order they are listed, with what each is called. */
export function layerNames(body: Body): [MapLayerId, string][];
/** Every layer that is the Earth's alone. */
export const EARTH_ONLY: readonly LayerId[];
/** The layers a picture of a world really has: on another world, none of the Earth's, the land not coloured and the ground drawn. The Earth's are as given. */
export function forBody(layers: LayerState, body: Body): LayerState;
export function sceneLayers(state, maps, drawings, data?: MapData, body?: Body): Record<string, GeoJSON.GeoJsonObject>;   // body defaults to the Earth

// src/layers/mapData.ts
/** What a world is drawn from: the Earth's coarse data or its 50m; another world's bands. The same object each time. */
export function loadBodyData(id: BodyId, detail: BandDetail): Promise<MapData>;
/** A world with nothing fetched yet: no land, no coast, no bands. */
export const NO_DATA: MapData;
```

- `layerNames(BODIES.earth)` is today's `LAYER_NAMES` (keep the constant for it). `layerNames(BODIES.mars)` is `height` ("Height"), `graticule`, `tissot`, `standard`, `reference`, `drawings`.
- `EARTH_ONLY`: `land, coast, borders, political`, and every `PrintLayerId` but `degrees, legend, frame, titleBox`.
- For a body with bands, `sceneLayers` gives `ocean`; `band0`…`band6` from `data.bands` where `on.height` and they have come; `graticule` (never `graticuleUnder`: there is no land to lie under); `reference` from the body's tilt; the standard lines; `drawings`. Nothing else, whatever is on.
- `DRAW_ORDER` gains `band0`…`band6` straight after `ocean`: `fill: (s) => s.bands[i]`, `seam: true`. The lowest ground is the `ocean` entry, in the style's `ocean`.

- [ ] **Step 1: Write the failing tests.**

In `tests/layers.test.ts`:

```ts
describe('the layers of another world', () => {
  const mars = BODIES.mars;
  const data: MapData = { ...NO_DATA, bands: [A, B, C, D, E, F, G] };   // seven polygons of the tests' own
  const every = { ...DEFAULT_LAYERS, on: Object.fromEntries(Object.keys(DEFAULT_LAYERS.on).map((id) => [id, true])) as LayerState['on'] };

  test('are its height, and what depends only on the sphere', () => {
    expect(layerNames(BODIES.earth)).toEqual(LAYER_NAMES);
    expect(layerNames(mars)).toEqual([['height', 'Height'], ['graticule', 'Graticule'], ['tissot', 'Tissot indicatrices'], ['standard', 'Standard lines'], ['reference', 'Reference circles'], ['drawings', 'Drawings']]);
    expect(DEFAULT_MAP_LAYERS.on.height).toBe(true);
  });

  test('its scene is its bands over its lowest ground, with nothing of the Earth whatever is switched on', () => {
    const layers = sceneLayers(forBody(every, mars), [mollweide], NONE, data, mars);
    expect(Object.keys(layers).sort()).toEqual(['band0', 'band1', 'band2', 'band3', 'band4', 'band5', 'band6', 'drawings', 'graticule', 'ocean', 'reference', 'standard']);
    expect(layers.band3).toBe(D);
    expect(layers.reference).toBe(referenceCircles(25.19));
  });

  test('with Height off it is its lowest ground alone, and Land hidden on the Earth does not hide it', () => {
    const off = { ...DEFAULT_LAYERS, on: { ...DEFAULT_LAYERS.on, height: false } };
    expect(Object.keys(sceneLayers(off, [mollweide], NONE, data, mars)).filter((name) => name.startsWith('band'))).toEqual([]);
    const noLand = { ...DEFAULT_LAYERS, on: { ...DEFAULT_LAYERS.on, land: false } };
    expect(sceneLayers(noLand, [mollweide], NONE, data, mars).band0).toBe(A);
    // And the Earth has no bands, and is as it was.
    expect(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE)).toEqual(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE, COARSE, BODIES.earth));
    expect(Object.keys(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE)).some((name) => name.startsWith('band'))).toBe(false);
  });

  test('before its bands have come it is its lowest ground and its graticule', () => {
    expect(Object.keys(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE, NO_DATA, mars)).sort()).toEqual(['drawings', 'graticule', 'ocean']);
  });

  test('a picture of it has none of the Earth\'s layers, and one of the Earth has all it had', () => {
    const picture = forBody({ ...every, cover: 'biomes', ground: 'satellite' }, mars);
    for (const id of EARTH_ONLY) expect(picture.on[id], id).toBe(false);
    expect([picture.cover, picture.ground]).toEqual(['none', 'drawn']);
    expect([picture.on.height, picture.on.graticule, picture.on.legend, picture.on.titleBox, picture.on.frame, picture.on.degrees]).toEqual([true, true, true, true, true, true]);
    expect(forBody(every, BODIES.earth)).toBe(every);
  });

  test('the bands are painted straight after the lowest ground, each in its colour', () => {
    const names = DRAW_ORDER.map((entry) => entry.layer);
    expect(names.slice(0, 8)).toEqual(['ocean', 'band0', 'band1', 'band2', 'band3', 'band4', 'band5', 'band6']);
    const style = bodyStyle(mapStyle('light'), mars);
    expect(DRAW_ORDER.slice(1, 8).map((entry) => entry.fill!(style))).toEqual(mars.bands!.colours.slice(1));
  });
});
```

In `tests/draw.test.ts`, one test: a scene of `ocean`, `band0`, `band1` drawn with `bodyStyle(LIGHT_STYLE, BODIES.mars)` fills `#f3e2c8`, then `#e8c9a4`, then `#dcae84`, in that order, and strokes nothing. In `tests/svg.test.ts`, one test: the same scene as SVG has `<g id="band0">` and `<g id="band1">` with those fills, after `<g id="ocean"`.

- [ ] **Step 2: Run them.** `npx vitest run tests/layers.test.ts tests/draw.test.ts tests/svg.test.ts`. Expected: FAIL on the new names.
- [ ] **Step 3: Implement.** Existing tests that list every key of `DEFAULT_MAP_LAYERS.on` gain `height: true`; change nothing else in them.
- [ ] **Step 4: Run** `npm test`. Expected: PASS, every file.
- [ ] **Step 5: Commit.** `feat: another world's scene is its bands of height, with what depends only on the sphere`

---

### Task 4: The app shows a world

**Files:**
- Modify: `src/app.ts`, `src/prefs.ts`, `src/main.ts`, `src/drawing/model.ts`, `src/ui/drawingToolbar.ts`
- Test: `tests/prefs.test.ts`, `tests/drawing.test.ts`, `e2e/bodies.spec.ts` (new), `e2e/support.ts`

**Interfaces:**
- Consumes: `bodyStyle` (Task 1); `sceneLayers(..., body)`, `loadBodyData`, `NO_DATA` (Task 3).
- Produces:

```ts
// src/app.ts
class App {
  /** The world that is shown. */
  readonly body: BodyId;
  /** The world that was asked for: the same, but while another is being fetched or travelled to. */
  readonly wanted: BodyId;
  /** Why the world asked for is not shown, until another is asked for: 'Mars could not be fetched'. */
  readonly bodyNotice: string | null;
  /** What the map is drawn from now. */
  readonly data: MapData;
  /** Asks for a world. It is shown when its data has come. `trip: false` changes it with no trip. In this task there is never a trip. */
  setBody(id: BodyId, how?: { trip?: boolean }): void;
}
// constructor: kept gains `body?: BodyId`
// src/prefs.ts: Prefs gains `body: BodyId` (default 'earth')
// src/drawing/model.ts
export const radiusKm: (deg: number, of?: number) => number;    // `of` is the world's radius in km, the Earth's by default
class DrawingModel { load(shapes: Shape[]): void; radius: number }   // load: these shapes in place of the model's, the draft dropped
// MapSnapshot (src/export/render.ts) gains `body: BodyId`; `snapshot()` gives it.
// e2e/support.ts
export const world: (page: Page, id: string) => Promise<void>;  // asks for a world with no trip and waits until it is shown
```

How it behaves:

- `style` is `bodyStyle(styleOf(palette), BODIES[body])`. A change of theme or of a colour on Mars changes the page and the accent and not the bands.
- The frame uses `sceneLayers(this.layers, maps, this.drawings, fine ?? this.data, BODIES[this.body])`.
- **Changing:** `setBody` sets `wanted`, clears `bodyNotice`, and calls `loadBodyData(id, 'coarse')`. When it comes, and `id` is still what is wanted: the drawings of the old world are put by under its id and the new world's taken up (`shapes`, then `invalidateGeometry`), `body`, `data` and `style` change, the finer data is forgotten (`fine = null`, `fineAsked = false`, `fineCost = 0`), the view is the fit, and listeners are told. If it does not come: `wanted` goes back to `body`, and `bodyNotice` is `` `${name} could not be fetched` ``.
- **Zoomed in:** `fetchFine` asks `loadBodyData(this.body, 'fine')`, and drops what comes if the world has changed meanwhile.
- **Starting on another world** (`kept.body`): `body` is that world from the first frame, `data` is `NO_DATA` until its bands come, and if they do not the app goes to the Earth with the notice.
- **Drawings:** `drawingToolbar` calls `model.load(app.shapes)` and sets `model.radius` whenever `app.body` has changed since it last looked.
- `main.ts` keeps `prefs.body` up with `app.body`, never with `app.wanted`.

- [ ] **Step 1: Write the failing unit tests.**

`tests/prefs.test.ts`:

```ts
test('the world is kept, and one that is not known, or was never kept, is the Earth with its heights on', () => {
  expect(loadPrefs(stored({ body: 'mars' })).body).toBe('mars');
  expect(loadPrefs(stored({ body: 'pluto' })).body).toBe('earth');
  // From before there were worlds: no world, and layers with no flag for height.
  const old = loadPrefs(stored({ layers: { on: { land: false, coast: true } } }));
  expect([old.body, old.layers.on.height, old.layers.on.land]).toEqual(['earth', true, false]);
});
```

`tests/drawing.test.ts`: `radiusKm(90)` is a quarter of the Earth's girth as before, and `radiusKm(90, 3389.5)` is `(Math.PI / 2) * 3389.5`; a model with a shape and a draft, after `load([other])`, has `drawn()` equal to `[other]` and no draft.

- [ ] **Step 2: Write the failing browser tests** in `e2e/bodies.spec.ts`. `mapPixel(page, x, y)` reads a pixel of `#map`; `rust(c)` is red over blue by 30 or more.

```ts
test('Mars is drawn in its bands in the Earth\'s place, and the Earth comes back as it was', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  const [cx, cy] = [630 + 130, 300];                       // the middle of the map, right of the sidebar
  const sea = await mapPixel(page, cx, cy);
  await world(page, 'mars');
  expect(rust(await mapPixel(page, cx, cy))).toBe(true);
  expect(await page.evaluate(() => [(window as any).__app.body, (window as any).__app.state.defId])).toEqual(['mars', 'robinson']);
  // Several of its colours are on the map, and none of the Earth's sea.
  expect(await coloursOn(page)).toEqual(expect.arrayContaining(['#f3e2c8', '#cf9a74', '#7a4735']));
  await world(page, 'earth');
  expect(await mapPixel(page, cx, cy)).toEqual(sea);
});

test('the map as it starts fetches nothing of another world, and Mars is fetched when it is chosen', async ({ page }) => { /* requests matching /bodies\/mars/ : none after open and a morph; one or more after world(page, 'mars') */ });
test('a theme changes the page round Mars and not Mars', async ({ page }) => { /* setTheme('blueprint'): the corner pixel changes, the middle pixel does not */ });
test('a drawing made on Mars is not on the Earth, and is on Mars again when Mars is come back to', async ({ page }) => { /* __app.shapes lengths: 1 on Mars, 0 on Earth, 1 on Mars */ });
test('the world is kept across a reload, and starts with no Earth shown first', async ({ page }) => { /* reload: body 'mars'; no frame has the Earth's sea colour in the middle */ });
test('a world that cannot be fetched leaves the map as it was, and says so', async ({ page }) => { /* route /bodies\/mars/ aborted: body 'earth', wanted 'earth', bodyNotice 'Mars could not be fetched' */ });
test('zoomed in on Mars the finer bands are fetched, and only then', async ({ page }) => { /* no request for mars-fine at zoom 1; one after __app.setView({ zoom: 4, ... }) */ });
test('a circle drawn on Mars is measured on Mars', async ({ page }) => { /* the toolbar's radius for a 10 degree circle is 592 km, not 1,112 */ });
```

Each comment is the test's whole assertion; write them out.

- [ ] **Step 3: Run both.** `npx vitest run tests/prefs.test.ts tests/drawing.test.ts` and `npx playwright test e2e/bodies.spec.ts`. Expected: FAIL, `setBody` is not a function.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** `npm test` and `npx playwright test e2e/bodies.spec.ts e2e/drawing.spec.ts e2e/layers.spec.ts e2e/zoom.spec.ts`. Expected: PASS.
- [ ] **Step 6: Commit.** `feat: the app shows a world: Mars in the Earth's place, with drawings of its own, kept between visits`

---

### Task 5: Choosing a world, and what the panels and the small globe show of it

**Files:**
- Create: `src/ui/worldChooser.ts`
- Modify: `src/ui/sidebar.ts`, `src/ui/layerControls.ts`, `src/ui/layersPanel.ts`, `src/locator/locator.ts`, `src/style.css`, `src/main.ts`
- Test: `e2e/bodies.spec.ts`, `e2e/locator.spec.ts`

**Interfaces:**
- Consumes: `App.body`, `App.wanted`, `App.bodyNotice`, `App.data`, `App.setBody` (Task 4); `layerNames`, `EARTH_ONLY` (Task 3).
- Produces:

```ts
// src/ui/worldChooser.ts
/** The choice of world: a radio for each, in a group named 'World', and under it why a world asked for is not shown. `quiet` says when a change is to have no trip. */
export function createWorldChooser(app: App, quiet: () => boolean): HTMLElement;
// each radio's label has data-world="<id>"; the notice has class 'world-notice' and role 'alert'
// src/ui/sidebar.ts
export function createSidebar(app: App, root: HTMLElement, quiet?: () => boolean): void;   // the chooser sits between the heading and the filter
```

- The radio that is checked is `app.wanted`. Choosing one calls `app.setBody(id, { trip: !quiet() })`. `main.ts` passes `() => exportView.isOpen`.
- `createMapLayerControls` builds a row for every `MapLayerId` once, and on `render` shows those of `layerNames(BODIES[app.body])` in that order and hides the rest. "Under the land" is hidden on another world.
- `createColourControls` hides, on another world, the colours that have no effect there: `ocean, deep, land, high, ice, coast, rivers, graticule, borders, labels, seaLabels, over`. It keeps Accent, Background and Title box.
- The small globe draws the world that is shown: its lowest ground and its bands from `app.data.bands` in `app.style`, in place of the Earth's land and sea.

- [ ] **Step 1: Write the failing browser tests.**

```ts
test('the world is chosen beside the projections, and the choice is kept up with what is shown', async ({ page }) => {
  await open(page);
  const worlds = page.getByRole('radiogroup', { name: 'World' });
  await expect(worlds.getByRole('radio')).toHaveCount(2);
  await expect(worlds.getByRole('radio', { name: 'Earth' })).toBeChecked();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await worlds.getByRole('radio', { name: 'Mars' }).check();
  await page.waitForFunction(() => (window as any).__app.body === 'mars');
  await expect(worlds.getByRole('radio', { name: 'Mars' })).toBeChecked();
});

test('on Mars the Layers panel has Height and what the sphere has, and none of the Earth\'s', async ({ page }) => {
  // the rows that are visible, in order: Height, Graticule, Tissot indicatrices, Standard lines, Reference circles, Drawings; no 'Under the land'
  // Height unticked: the middle of the map is #f3e2c8. On the Earth again the rows are the nine there were, Land ticked as it was.
});
test('the graticule switched off on the Earth is off on Mars', async ({ page }) => {});
test('on Mars only the colours that still do something are offered', async ({ page }) => { /* visible colour rows: Accent, Background */ });
test('a world that cannot be fetched says so under the choice, which goes back to the Earth', async ({ page }) => { /* .world-notice has 'Mars could not be fetched'; Earth is checked */ });
```

In `e2e/locator.spec.ts`: on Mars the small globe's middle pixel is rust, it has three or more of Mars's colours, and none of the Earth's sea colour; on the Earth it is as the existing tests have it.

- [ ] **Step 2: Run them.** Expected: FAIL, no radiogroup named World.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`, then the whole browser suite in the background (`npx playwright test`). Expected: PASS. Existing tests that count the rows of the Layers panel on the Earth are unchanged.
- [ ] **Step 5: Commit.** `feat: the world is chosen beside the projections, and the panels and the small globe show the world that is chosen`

---

### Task 6: A picture of another world

**Files:**
- Modify: `src/export/render.ts`, `src/export/picture.ts`, `src/plate/legend.ts`, `src/plate/plate.ts`, `src/ui/exportSide.ts`, `src/ui/exportView.ts`
- Test: `tests/layers.test.ts`, `tests/plate.test.ts`, `tests/exportRender.test.ts`, `e2e/bodies.spec.ts`

**Interfaces:**
- Consumes: `MapSnapshot.body` (Task 4); `forBody`, `sceneLayers(..., body)`, `loadBodyData` (Task 3); `bodyStyle` (Task 1).
- Produces:

```ts
// src/export/render.ts
export const pictureOf: (map: MapSnapshot, print: PrintLayers) => Snapshot;   // layers are forBody(grounded(...), BODIES[map.body]); Snapshot has `body`
// src/plate/legend.ts
export function legendSections(layers: LayerState, body?: Body): LegendSection[];
export function sourcesOf(layers: LayerState, body?: Body): string[];
// Sample gains { patch: 'bands'; index: number }, where index 0 is the lowest ground
// src/plate/plate.ts
/** The title a picture's box has: the world's name where it was left as 'The World' and the world is not the Earth. */
export function titleFor(layers: LayerState, body: Body): string;
```

- `exportScene` takes its data from `loadBodyData(snap.body, opts.detail === '110m' ? 'coarse' : 'fine')` for another world, and passes the body to `sceneLayers`. The picture's key (`PictureMaker`) has the body in it.
- The legend of another world with Height on is one section, "Height", highest first: `over 8000 m`, `4000 – 8000 m`, … `-4000 – -2500 m`, `under -4000 m`, each with its band's colour. Its sources are the body's `source` alone.
- The export panel hides, on another world, every control of a layer in `EARTH_ONLY`, the Ground and Land colours choices, any group left with nothing in it, and the Detail tip's mention of rivers and borders is left as it is. The map's own layers there are Task 5's.
- A change of world with the export view open has no trip (Task 5's `quiet`), and the picture is made again.

- [ ] **Step 1: Write the failing unit tests.**

```ts
// tests/plate.test.ts
test('the legend of another world is its heights, highest first, and its sources are its own', () => {
  const [section] = legendSections(DEFAULT_LAYERS, BODIES.mars);
  expect(section!.title).toBe('Height');
  expect(section!.rows.map((row) => row.text)).toEqual(['over 8000 m', '4000 – 8000 m', '2000 – 4000 m', '500 – 2000 m', '-1000 – 500 m', '-2500 – -1000 m', '-4000 – -2500 m', 'under -4000 m']);
  expect(section!.rows.map((row) => row.sample)).toEqual([7, 6, 5, 4, 3, 2, 1, 0].map((index) => ({ patch: 'bands', index })));
  expect(legendSections({ ...DEFAULT_LAYERS, on: { ...DEFAULT_LAYERS.on, height: false } }, BODIES.mars)).toEqual([]);
  expect(sourcesOf(DEFAULT_LAYERS, BODIES.mars)).toEqual(['NASA MOLA, Mars Global Surveyor']);
  expect(legendSections(DEFAULT_LAYERS)).toEqual(legendSections(DEFAULT_LAYERS, BODIES.earth));
  expect(patchColour(bodyStyle(mapStyle('light'), BODIES.mars), { patch: 'bands', index: 0 })).toBe('#f3e2c8');
  expect(patchColour(bodyStyle(mapStyle('light'), BODIES.mars), { patch: 'bands', index: 7 })).toBe('#f4efe9');
});

test('a picture of another world is titled with its name where the title was left alone', () => {
  expect(titleFor(DEFAULT_LAYERS, BODIES.mars)).toBe('Mars');
  expect(titleFor(DEFAULT_LAYERS, BODIES.earth)).toBe('The World');
  expect(titleFor({ ...DEFAULT_LAYERS, title: 'Ares' }, BODIES.mars)).toBe('Ares');
});
```

`tests/layers.test.ts`: `pictureOf({ ...map, body: 'mars' }, { ...DEFAULT_PRINT, ground: 'satellite', cover: 'height', on: { ...DEFAULT_PRINT.on, rivers: true } })` has `ground` `'drawn'`, `cover` `'none'`, `on.rivers` false and `body` `'mars'`; with `body: 'earth'` it is as `grounded` leaves it.

- [ ] **Step 2: Write the failing browser tests** in `e2e/bodies.spec.ts`.

```ts
test('a picture of Mars has its bands and none of the Earth\'s layers, as PNG and as SVG', async ({ page }) => {
  // On the Earth: Rivers, Country names and Satellite chosen in the export view. Then Mars, with the export view open.
  // The scene's layers are ocean, band0..band6, graticule, drawings and no other. The Sahara's place in the saved PNG is rust.
  // The saved SVG has <g id="band6"> and no <image id="ground"> and no <g id="rivers">.
  // The panel shows no Rivers, Lakes, Sea depth, Ice, Time zones, Country names, Ground or Land colours control.
  // Back on the Earth: Rivers and Country names are ticked still, and Satellite is chosen still.
});
test('with the export view open the world changes with no trip, and the picture is made again', async ({ page }) => { /* isTravelling never true (Task 8 adds it: until then, body changes within one settle); picture.exported.scene has band0 */ });
test('the legend and the title box of a picture of Mars are Mars\'s', async ({ page }) => { /* overlay: legend section 'Height' with 8 rows; title 'MARS'; sources 'NASA MOLA, Mars Global Surveyor' */ });
```

- [ ] **Step 3: Run them.** Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** `npm test`, then the whole browser suite in the background. Expected: PASS.
- [ ] **Step 6: Commit.** `feat: a picture of another world is its bands, its legend and its name, with none of the Earth's layers`

---

### Task 7: The flight, as numbers

**Files:**
- Create: `src/trip/flight.ts`
- Test: `tests/flight.test.ts` (new)

**Interfaces:**
- Produces:

```ts
// src/trip/flight.ts
export const ACROSS = 2200;                 // ms from one world to the other
export const APART = 14;                    // how far apart the two worlds are, in radii of a globe
export const SPACE = '#0b1020';
/** Where the view is `u` of the way across, 0 to 1: looking at `x`, in radii from the world that is left; `zoom` times as large as a globe at rest; the stars moved `drift` of the picture's width. */
export function across(u: number): { x: number; zoom: number; drift: number };
/** How dark the page is, 0 to 1, at `t` of a fold (the morph's own eased progress): light for its first half, and dark at its end. An unfolding is a fold run backwards. */
export function darkAt(t: number): number;
/** Where a world is drawn `u` of the way across: its middle and radius, for a globe at rest at (cx, cy) of radius r. `which` is 0 for the world that is left and 1 for the one arrived at. */
export function placed(which: 0 | 1, u: number, at: { cx: number; cy: number; r: number }): { x: number; y: number; r: number };
/** The stars: the same every time, each with a place in the picture from 0 to 1, how near it is, and its size. */
export const STARS: readonly { x: number; y: number; depth: number; size: number }[];
```

From the mock-up the owner chose: with `e` the cubic ease the morph has (`easeInOutCubic`), `x = APART * e(u)`, `zoom = 1 / (1 + 12.5 * sin(pi * u) ** 2)`, `drift = 0.4 * e(u)`; `darkAt(t) = clamp((t - 0.5) / 0.5, 0, 1)`; 170 stars from a fixed seed.

- [ ] **Step 1: Write the failing tests.**

```ts
test('the flight begins on one world and ends on the other, each as large as a globe at rest', () => {
  expect(across(0)).toEqual({ x: 0, zoom: 1, drift: 0 });
  expect(across(1).x).toBe(APART);
  expect(across(1).zoom).toBeCloseTo(1, 12);
  const at = { cx: 500, cy: 300, r: 200 };
  expect(placed(0, 0, at)).toEqual({ x: 500, y: 300, r: 200 });
  const arrived = placed(1, 1, at);
  expect([arrived.x, arrived.y, arrived.r].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([500, 300, 200]);
});

test('half way both worlds are small and in the picture, one to each side of the middle', () => {
  const at = { cx: 500, cy: 300, r: 200 };
  const [left, right] = [placed(0, 0.5, at), placed(1, 0.5, at)];
  expect(left.r).toBeLessThan(20);
  expect(left.r).toBeCloseTo(right.r, 9);
  expect(500 - left.x).toBeCloseTo(right.x - 500, 9);
  expect(left.x - left.r).toBeGreaterThan(0);
  expect(right.x + right.r).toBeLessThan(1000);
});

test('the view only moves on, and pulls back before it closes in', () => {
  let last = across(0);
  for (let u = 0.05; u <= 1; u += 0.05) { const now = across(u); expect(now.x).toBeGreaterThanOrEqual(last.x); last = now; }
  expect(across(0.25).zoom).toBeLessThan(1);
  expect(across(0.5).zoom).toBeLessThan(across(0.25).zoom);
  expect(across(0.75).zoom).toBeCloseTo(across(0.25).zoom, 9);
});

test('the page is light for the first half of a fold and dark at its end, and the stars are the same every time', () => {
  expect([darkAt(0), darkAt(0.5), darkAt(0.75), darkAt(1)]).toEqual([0, 0, 0.5, 1]);
  expect(STARS).toHaveLength(170);
  expect(STARS.every((s) => s.x >= 0 && s.x < 1 && s.y >= 0 && s.y < 1)).toBe(true);
});
```

- [ ] **Step 2: Run them.** Expected: FAIL, module not found.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run tests/flight.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: the flight between two worlds, as where the view is at each moment`

---

### Task 8: The trip

**Files:**
- Create: `src/trip/globe.ts`, `src/ui/tripSkip.ts`
- Modify: `src/app.ts`, `src/main.ts`, `e2e/support.ts`, `README.md`, `docs/ideas.md`, the spec's "What building it changed" (new section, as the satellite spec has)
- Test: `e2e/trip.spec.ts` (new)

**Interfaces:**
- Consumes: `across`, `placed`, `darkAt`, `STARS`, `SPACE`, `ACROSS` (Task 7); everything of Task 4.
- Produces:

```ts
// src/app.ts
class App {
  /** Whether a trip between two worlds is under way. */
  readonly isTravelling: boolean;
  /** Ends a trip at once. */
  endTrip(): void;
}
// src/trip/globe.ts
/** A still picture of a world's globe as the map has it at rest: clear round it, as many pixels as the screen has. */
export function globePicture(member: Member, layers: MapLayers, data: MapData, body: Body, style: Style, viewport: Viewport, ratio: number): HTMLCanvasElement;
// src/ui/tripSkip.ts
/** A click or a key anywhere while a trip is under way ends it, and does nothing else. */
export function watchTrip(app: App): void;
// e2e/support.ts: `world` waits for !isTravelling too; `travel(page, id)` chooses a world by its radio and does not wait
```

**The stages.** `setBody(id)` with a trip (the default; never with `trip: false`, with `(prefers-reduced-motion: reduce)`, or when `id` is the world shown and nothing is under way):

1. **Fold.** `home` is the state the map is at or going to (`slide?.to ?? state`). The data is asked for. The map morphs to the globe stop's state from `home` (its centre kept, as `stateForStop` keeps it), arriving at the fit whatever the zoom was. From the globe at the fit there is no fold. While it folds, each frame paints the page `mix(style.background, SPACE, dark)` and the stars at `dark`, then the scene over them (`drawScene`'s `over`), with `dark = darkAt(controller.t())`.
2. **Wait.** The fold done and the data not come: the globe stays, on the dark page.
3. **Across.** Both globes are made once with `globePicture`. For `ACROSS` ms each frame paints the dark page, the stars moved by `drift`, and the two pictures where `placed` puts them. The scene is not built.
4. **Unfold.** The world changes as Task 4 changes it; the map jumps to the new world's globe and morphs to `home`, the page lightening as `darkAt(1 - t)`. To the globe there is no unfolding.

- While a trip is under way `select`, `setAnimated`, `setLive`, `setView` and `zoomBy` do nothing, and `snapshot()` is null.
- **Ended early** (`endTrip`): if the data has come, the map is the new world's at `home`, at once. If not, it is the old world's at `home`, at once, and the new world's with no trip when the data comes.
- **The data does not come:** the old world's at `home`, at once, with Task 4's notice.
- **Asked again during a trip:** for the world being travelled to, nothing. For any other, the trip under way is ended as above and the new asking begins from there.
- **Resized during the trip:** the pictures of the globes are made again for the new window.

- [ ] **Step 1: Write the failing browser tests** in `e2e/trip.spec.ts`. They run on the paused clock (`openPaused`), stepping it with `page.clock.runFor`. `middle(page)` is the pixel at the middle of the map; `dark(c)` is every channel under 60.

```ts
test('from a flat map: it folds into a globe, crosses a dark sky to Mars, and unfolds into the same map', async ({ page }) => {
  await openPaused(page);
  await pick(page, 'robinson'); await page.clock.runFor(1500);
  await page.evaluate(() => (window as any).__app.setLive({ orientation: { lon: 40, lat: 10, tilt: 0 } }));
  const before = await state(page);
  await travel(page, 'mars');
  expect(await page.evaluate(() => (window as any).__app.isTravelling)).toBe(true);
  await page.clock.runFor(1400);                                   // the fold is done: a globe, on a dark page
  expect(dark(await mapPixel(page, 270, 10))).toBe(true);
  expect(await page.evaluate(() => (window as any).__app.body)).toBe('earth');
  await page.clock.runFor(1100);                                   // half way: nothing in the middle but the sky, and two small worlds
  expect(dark(await middle(page))).toBe(true);
  expect(await worldsInSight(page)).toBe(2);                       // runs of pixels along the middle row that are not dark
  await page.clock.runFor(1100 + 1400 + 50);
  expect(await page.evaluate(() => [(window as any).__app.isTravelling, (window as any).__app.body])).toEqual([false, 'mars']);
  expect(await state(page)).toEqual(before);
  expect(rust(await middle(page))).toBe(true);
  expect(dark(await mapPixel(page, 270, 10))).toBe(false);
});

test('from the globe there is no fold, and to the globe no unfolding', async ({ page }) => { /* on 'globe': after 2200 + 50 ms the trip is over */ });
test('from an interrupted map, and zoomed in: it arrives whole, on the same map', async ({ page }) => { /* goode at zoom 4: after the trip view.zoom is 1 and defId is goode's */ });
test('a key ends the trip at once, on the new world, and does nothing else', async ({ page }) => { /* 'T' pressed 500 ms in: body 'mars', isTravelling false, tissot still off */ });
test('a click ends it too, and draws nothing', async ({ page }) => {});
test('ended before the world has come, the map is the Earth\'s as it was, and Mars\'s when it comes', async ({ page }) => { /* the mars chunk held back by a route; endTrip: state as before, body 'earth'; released: body 'mars' with isTravelling never true again */ });
test('with less motion asked for there is no trip', async ({ page }) => { /* emulateMedia reducedMotion: isTravelling never true; body 'mars' */ });
test('nothing can be changed during the trip, and nothing exported', async ({ page }) => { /* select, setLive, zoomBy leave state and view alone; snapshot() is null */ });

// Review Focus 1
test('Mars and then the Earth again at once: the map ends on the Earth, with no trip left running', async ({ page }) => {});
test('Mars asked for twice is one trip', async ({ page }) => {});
// Review Focus 2
test('asked for in the middle of a morph, the trip unfolds into the map that was being gone to', async ({ page }) => { /* pick mercator, 300 ms, travel: after the trip defId is mercator's */ });
// Review Focus 3
test('the window made smaller half way across: the worlds are round still, and the map fits on arrival', async ({ page }) => { /* setViewportSize at u = 0.5: each world's run of pixels is as tall as it is wide, within 2; after: the map's outline is inside the canvas */ });
```

Each comment is the test's whole assertion; write them out.

- [ ] **Step 2: Run them.** `npx playwright test e2e/trip.spec.ts`. Expected: FAIL, `isTravelling` undefined.
- [ ] **Step 3: Implement** the stages in `App`, `globePicture`, and `watchTrip` (called from `main.ts`). The listener for a click or key is on the window in the capture phase, and stops the event only while a trip is under way.
- [ ] **Step 4: Run** `npx playwright test e2e/trip.spec.ts e2e/bodies.spec.ts`. Expected: PASS.
- [ ] **Step 5: Look at it.** With the dev server up, save a frame at the end of the fold, half way across, and at the end of the unfolding, on the Atlas and Blueprint themes, and read them: a round globe on a dark sky with stars; two small worlds; Mars flat on the theme's page. Fix what is wrong before going on.
- [ ] **Step 6: Write it down.** `README.md`: a line for the choice of world under what the app does, and NASA's MOLA under whose data it is. `docs/ideas.md`: other worlds marked as begun, part one. The spec: its status line, and a section "What building it changed" with every ruling that departs from it.
- [ ] **Step 7: Run** `npm test`, `npm run build`, and the whole browser suite in the background. Expected: PASS, all three.
- [ ] **Step 8: Commit.** `feat: changing world is a trip: the map folds into a globe, flies across space, and unfolds on the other world`
