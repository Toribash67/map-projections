# Satellite Picture for Export, Phase One: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A picture for export can have a satellite picture of the Earth as its ground, drawn from tiles that ship with the site, in the preview, the PNG and the SVG.

**Architecture:** A script cuts NASA's Blue Marble into an equirectangular pyramid of JPEG tiles, levels 0 to 3, kept in `public/satellite`. For a picture, a regular grid of longitude and latitude is placed with the forward projection the coast is placed with, each cell picks the pyramid level its stretch needs, and WebGL2 draws the cells as textured triangles in blocks onto an ordinary canvas. That canvas is a kept step of `PictureMaker` and is painted, cut to the map's outline, where the sea's fill would be.

**Tech Stack:** TypeScript, Vite, Vitest, Playwright, WebGL2, d3-geo. `sharp` as a development dependency, for the script only.

**Spec:** `docs/superpowers/specs/2026-11-29-satellite-export-design.md`. Phase two of it (finer levels from a server) is not in this plan; nothing here may stand in its way.

## Global Constraints

- The site stays static. No runtime dependency is added; `sharp` is in `devDependencies`.
- Nothing of this is fetched, imported or run until the ground is Satellite: no heavier first load, no slower map.
- The map as it is explored is unchanged. `drawScene` without a `ground` paints exactly what it painted before.
- The picture shown is the file: the preview, the PNG and the SVG use the one warped canvas.
- The warp is made again only when the map, the extent, the size or the ground changes.
- Tiles are 512 px square with a border of one pixel of their neighbours (514 px files), JPEG, at `public/satellite/{z}/{x}_{y}.jpg`. Level `z` is `1024 * 2^z` px across: `2 * 2^z` columns and `2^z` rows. Tile `(x, y)` has its north-west corner at longitude `-180 + x * 180 / 2^z`, latitude `90 - y * 180 / 2^z`.
- `BUNDLED = 3` is the finest level in the repository. Code takes the finest level as a parameter, never as that constant, so that phase two only raises it.
- A cell's edge on the picture is within 0.25 px of the true one, away from the rim of a cap.
- Comments, names and commit messages follow the repository's own: plain sentences that say what a thing is for.
- `npm test`, `npm run build` and `npm run e2e` pass at the end of every task.

## Review Focus

1. A tile that does not come (offline, a 404): the picture is made from the level above it and the view says it is softer; with no tile at all, the ground is drawn and the view says so. Never a rejected export. (Task 4, Task 8)
2. A map that is tilted so that a geographic pole or the antimeridian lies inside a cell: no streak across the picture. (Task 3, Task 5)
3. A transparent background with Satellite: nothing outside the map's outline, in the PNG and in the SVG. (Task 5, Task 7)
4. What was kept of the picture's layers before there was a ground, or with a ground the app does not know: the ground is Drawn and the rest stands. (Task 2)
5. No WebGL2, or its context lost half way: the choice cannot be made, or the picture falls back to Drawn with a notice; the view never hangs on "Drawing…". (Task 8)

---

### Task 1: The pyramid, and the tiles in the repository

**Files:**
- Create: `src/satellite/pyramid.ts`, `scripts/satellite.mjs`, `tests/pyramid.test.ts`, `public/satellite/**` (written by the script)
- Modify: `package.json` (script `"satellite": "node scripts/satellite.mjs"`, devDependency `sharp`), `README.md` (Data section: one paragraph, as the other sources have)

**Interfaces:**
- Produces:
  - `type Tile = { z: number; x: number; y: number }`
  - `const TILE = 512`, `const BUNDLED = 3`
  - `tileBounds(t: Tile): { lon: number; lat: number; span: number }` — north-west corner and the tile's side in degrees.
  - `levelFor(density: number, finest: number): number` — `density` is pixels of the picture to a degree of the globe. The coarsest level with at least that many source pixels to a degree, `ceil(log2(density * 360 / 1024))`, kept within 0 and `finest`.
  - `parent(t: Tile): Tile | null` — the tile of the level above that holds it; null at level 0.
  - `tilesCovering(points: LonLat[], z: number): Tile[]` — every tile of level `z` that a cell with these sample points can touch. May return more than it touches, never fewer.
  - `tileUrl(t: Tile, base: string): string` — `${base}satellite/${z}/${x}_${y}.jpg`.

- [ ] **Step 1: Write the failing tests** in `tests/pyramid.test.ts`

```ts
test('a level is the coarsest that is fine enough', () => {
  expect(levelFor(1000 / 360, 3)).toBe(0);
  expect(levelFor(3840 / 360, 3)).toBe(2);          // a 4K world needs 4,096 across
  expect(levelFor(3840 / 360 / Math.cos(62.5 * Math.PI / 180), 6)).toBe(4);
  expect(levelFor(9933 / 360, 3)).toBe(3);          // A1 needs more than there is
  expect(levelFor(0.01, 3)).toBe(0);
});
test('tiles are addressed from the north-west', () => {
  expect(tileBounds({ z: 0, x: 0, y: 0 })).toEqual({ lon: -180, lat: 90, span: 180 });
  expect(tileBounds({ z: 3, x: 15, y: 7 })).toEqual({ lon: 157.5, lat: -67.5, span: 22.5 });
  expect(parent({ z: 3, x: 15, y: 7 })).toEqual({ z: 2, x: 7, y: 3 });
  expect(parent({ z: 0, x: 1, y: 0 })).toBeNull();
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
```

- [ ] **Step 2: Run them and see them fail.** `npx vitest run tests/pyramid.test.ts` — FAIL, module not found.

- [ ] **Step 3: Write `src/satellite/pyramid.ts`.** `tilesCovering` is the one body the signature does not settle:

```
sort the points' longitudes; find the largest gap between neighbours, going round.
if that gap is under 180 the points go more than half way round: the cell holds a pole
  (or is beside one). Take every column, and stretch the latitudes to the nearer pole.
otherwise the longitudes run from the far side of the gap round to its near side,
  which crosses the antimeridian when the gap does not.
latitudes run from the least to the greatest of the points.
widen both ranges by 1e-9 degrees, and take every tile either range touches.
```

- [ ] **Step 4: Run them and see them pass.**

- [ ] **Step 5: Write `scripts/satellite.mjs`**, after the manner of `scripts/world-data.mjs` (same cache folder, `node_modules/.cache/`, same header comment of what is fetched and on what terms).
  - Source: NASA Blue Marble: Next Generation with topography and bathymetry, August 2004, at 21,600 × 10,800. Believed to be `https://eoimages.gsfc.nasa.gov/images/imagerecords/73000/73776/world.topo.bathy.200408.3x21600x10800.jpg`; confirm on NASA Visible Earth (record 73776) before relying on it, and put the address that works in the script.
  - `sharp` with `limitInputPixels: false`. For each level 0 to `BUNDLED`: resize the source to `1024 * 2^z` across (Lanczos), then cut each tile as 514 × 514: its 512 and one pixel more on every side, taken from the neighbour across the antimeridian at the east and west edges of the world, and by repeating the edge row at the poles.
  - JPEG quality 88, `mozjpeg: true`. Print the count and the total size when done.
  - An argument `--levels=4-6 --out=<folder>` is not written now; leave the level range and the output folder as two constants at the top, which phase two will make arguments.

- [ ] **Step 6: Run it.** `npm i -D sharp && npm run satellite`. Expected: 170 files under `public/satellite` (2 + 8 + 32 + 128), every one 514 × 514, in the order of 5 MB altogether. Open `public/satellite/0/0_0.jpg` and `0/1_0.jpg`: the Americas and Greenland in the first, Africa to Australia in the second, north up.

- [ ] **Step 7: Add the README paragraph, then commit.**

```bash
git add src/satellite/pyramid.ts tests/pyramid.test.ts scripts/satellite.mjs public/satellite package.json package-lock.json README.md
git commit -m "feat: the Earth from space as a pyramid of tiles, four levels with the site"
```

---

### Task 2: The ground of a picture, in its layers and what is kept

**Files:**
- Modify: `src/layers/layers.ts`, `src/prefs.ts`, `src/export/render.ts` (`pictureOf`), `src/export/picture.ts` (`sceneKey`), `src/plate/legend.ts` (`sourcesOf`)
- Test: `tests/layers.test.ts`, `tests/prefs.test.ts`, `tests/world.test.ts`

**Interfaces:**
- Produces, in `src/layers/layers.ts`:
  - `type Ground = 'drawn' | 'satellite'`, `const GROUNDS: readonly Ground[]`, `const GROUND_NAMES: Record<Ground, string>` (`Drawn`, `Satellite`)
  - `PrintLayers.ground: Ground` (default `'drawn'`), so `LayerState.ground` too.
  - `const UNDER_GROUND: readonly LayerId[] = ['land', 'political', 'depth', 'lakes', 'ice']` — what a satellite picture takes the place of, besides the land colours.
  - `grounded(layers: LayerState): LayerState` — with Satellite, the same layers with `UNDER_GROUND` off and `cover: 'none'`; with Drawn, the same object.
- `pictureOf(map, print)` returns `grounded(pictureLayers(map.layers, print))`. So the scene, the legend, the sources and every key follow, and what the user chose is untouched in `print`.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/layers.test.ts
test('a satellite picture takes the place of the fills, and of nothing else', () => {
  const all = { ...DEFAULT_LAYERS, ground: 'satellite' as const, cover: 'biomes' as const,
    on: { ...DEFAULT_LAYERS.on, land: true, political: true, depth: true, lakes: true, ice: true, rivers: true, borders: true, coast: true } };
  const g = grounded(all);
  expect(g.cover).toBe('none');
  for (const id of UNDER_GROUND) expect(g.on[id]).toBe(false);
  expect([g.on.rivers, g.on.borders, g.on.coast, g.on.graticule]).toEqual([true, true, true, true]);
  expect(all.on.depth).toBe(true); // what was chosen is as it was
  const drawn = { ...all, ground: 'drawn' as const };
  expect(grounded(drawn)).toBe(drawn);
});
test('its scene has the sea for an outline and no land', () => {
  const layers = sceneLayers(grounded({ ...DEFAULT_LAYERS, ground: 'satellite' }), [compiled], NO_DRAWINGS);
  expect(Object.keys(layers)).toEqual(expect.arrayContaining(['ocean', 'coast', 'graticule']));
  expect(layers.land).toBeUndefined();
});
// tests/prefs.test.ts
test('a ground that was not kept, or is not one, is drawn', () => {
  expect(read({ print: {} }).print.ground).toBe('drawn');
  expect(read({ print: { ground: 'moon' } }).print.ground).toBe('drawn');
  expect(read({ print: { ground: 'satellite' } }).print.ground).toBe('satellite');
});
// tests/world.test.ts
expect(sourcesOf({ ...DEFAULT_LAYERS, ground: 'satellite' })).toEqual(['Natural Earth', 'NASA Blue Marble']);
```

- [ ] **Step 2: Run them and see them fail.** `npx vitest run tests/layers.test.ts tests/prefs.test.ts tests/world.test.ts`

- [ ] **Step 3: Implement.** `readPrint` reads `ground` as it reads `cover`. `PictureMaker.sceneKey` adds `snap.layers.ground`. `sourcesOf` adds `'NASA Blue Marble'` after Natural Earth.

- [ ] **Step 4: Run all unit tests and the build.** `npm test && npm run build` — PASS. (TypeScript will name every place that builds a `PrintLayers` by hand.)

- [ ] **Step 5: Commit.** `git commit -m "feat: a picture's ground is drawn or the Earth from space, which takes the place of its fills"`

---

### Task 3: The mesh

**Files:**
- Create: `src/satellite/mesh.ts`, `tests/mesh.test.ts`
- Modify: `src/screen/screen.ts` (export what the mesh needs)

**Interfaces:**
- Consumes: `levelFor` (Task 1); `Member` from `src/tissot/indicatrix.ts` (`{ compiled, screen }`).
- Produces, from `src/screen/screen.ts`:
  - `export type Region` and `export function regions(c)` (they are there, unexported).
  - `projectFrame(c: CompiledProjection, s: ScreenTransform, frame: LonLat, lobe: number | undefined): Pair` — a point of the frame on the screen by the formula of a named lobe: `rotatedRaw`, scaled and placed as `projectPoint` does it.
- Produces, from `src/satellite/mesh.ts`:

```ts
export interface Mesh {
  /** Each corner on the picture: x, y. */
  positions: Float32Array;
  /** Each corner on the globe, as a unit vector: x to 0°N 0°E, y to 0°N 90°E, z to the north pole. */
  globe: Float32Array;
  /** Each cell as four corners, by number: south-west, south-east, north-east, north-west of the frame. */
  cells: Uint32Array;
  /** For each cell, the pixels of the picture to a degree of the globe along its most stretched edge. */
  density: Float32Array;
}
export const TOLERANCE = 0.25;
export function buildMesh(member: Pick<Member, 'compiled' | 'screen'>, tolerance?: number): Mesh;
/** By how many times the picture is finer than the finest level at the worst cell (1 or less: nowhere), and the share of the map's area on the picture where it is finer at all. */
export function softness(mesh: Mesh, finest: number): { factor: number; share: number };
```

- [ ] **Step 1: Write the failing tests** in `tests/mesh.test.ts`. Use `stateForStop(stop(id))`, `compile` and `computeScreen(compiled, { width: 2000, height: 1200 }, 16)` as `tests/screen.test.ts` does.

```ts
const STOPS = ['robinson', 'mercator', 'goode', 'peirce', 'butterfly', 'stereographic', 'globe', 'hemispheres-nicolosi'];
test.each(STOPS)('%s: every corner is where the map puts it', (id) => {
  // for each corner: lonLat from its unit vector; expect positions ≈ projectFrame(c, s, c.toFrame(lonLat), its region's lobe) within 1e-3 px
});
test.each(STOPS)('%s: a straight edge is within a quarter pixel of the true one', (id) => {
  // for every 7th cell with no corner within 2° of a cap's rim: the middle of each edge and of the cell, on the globe (the
  // normalised mean of the corners' vectors), projected, is within TOLERANCE + 0.05 of the mean of the corners' positions
});
test('goode: no cell is across a seam', () => {
  // every cell's four corners lie in one lobe's rectangle of the frame (edges included)
});
test('a tilted map: a cell that holds the north pole is whole', () => {
  // mollweide centred on [30, 60] tilt 40: exactly one cell's corners surround [0, 90]; its positions are finite and its sides under 60 px
});
test('nothing of a globe is behind it', () => {
  // globe: every corner is within the 'behind' cap's rim or on it: geoDistance(frame, antipode) >= cap.radius - 1e-6
});
test('mercator at 4K is as stretched as the table says', () => {
  // screen fitted to width 3840: density of a cell on the equator ≈ 3840/360 within 3%; of the cell at 60°N ≈ twice that within 3%
  // softness(mesh, 3).factor ≈ (3840/360/cos(85°)) / (8192/360) within 5%; softness(mesh, 6).factor <= 1
});
test('softness is none where the picture is coarse', () => {
  expect(softness(meshOf('robinson', 1500), 3)).toEqual({ factor: expect.any(Number), share: 0 });
});
```

- [ ] **Step 2: Run them and see them fail.**

- [ ] **Step 3: Write `buildMesh`.** The algorithm, as the signature does not settle it:

```
for each region of the map (the whole frame, or each lobe):
  step = 2°. Lay a grid over the region's rectangle: its lines at multiples of the step from the
  rectangle's west and south edges, and its last lines on the east and north edges themselves.
  a corner is "off" if it lies in a cap that is not `regular` (clip or behind), or does not project
  to finite numbers. An off corner in a cell that also has a corner that is on is moved to the rim:
  the point at the cap's radius * (1 + 1e-9) from the cap's centre, on the great circle from the
  centre through the corner (`destination` does this). A corner that is still not finite stays off.
  a cell is kept if none of its corners is off.
  test the grid: for a sample of kept cells (every one where there are under 4,000, else one in
  every n so that about 4,000 are tried), the true middle of each edge and of the cell against the
  mean of its corners. If any is off by more than the tolerance and the step is above 0.125°,
  halve the step and lay the grid again.
a corner's unit vector is that of `c.fromFrame(frame)`: after the move to the rim, where it was moved.
a cell's density is the greatest, over its four edges, of the edge's length on the picture divided by
  the angle between its ends on the globe, in degrees.
corners are shared between the cells of a region, and never between regions.
```

The grid is regular within a region on purpose: cells of different sizes side by side would leave slivers between them where their edges disagree.

- [ ] **Step 4: Run them and see them pass.** If a stop fails the quarter-pixel test only beside a singular point the definition names (`def.singular`), leave those cells out of that test as the cap rims are, and say so in the test.

- [ ] **Step 5: Commit.** `git commit -m "feat: a mesh of the globe, placed on a picture by the map's own projection"`

---

### Task 4: Fetching tiles

**Files:**
- Create: `src/satellite/tiles.ts`, `tests/tiles.test.ts`

**Interfaces:**
- Consumes: `Tile`, `parent`, `tileUrl` (Task 1).
- Produces:

```ts
/** A tile as it was got: the picture, and the tile it is a picture of, which is the one asked for or one above it. */
export type Got<T> = { image: T; of: Tile };
export class NoTiles extends Error {}
/**
 * Gets tiles, each once however often it is asked for while it is on its way. A tile that does not come is the tile above it,
 * and so on up; with none at all, `NoTiles`. `missed` is how many were asked for and came from above.
 */
export class TileSource<T> {
  constructor(load: (url: string) => Promise<T>, base: string);
  get(tile: Tile): Promise<Got<T>>;
  readonly missed: number;
}
/** A tile's picture from the network: fetched, and decoded off the page's thread. */
export const loadBitmap: (url: string) => Promise<ImageBitmap>;
```

  `TileSource` keeps no pictures itself: the browser's cache does, and the warp keeps textures.

- [ ] **Step 1: Write the failing tests** with a `load` that is a `vi.fn`:

```ts
test('a tile is asked for once while it is on its way', async () => { /* two get()s of one tile: load called once, both resolve to the same image */ });
test('a tile that does not come is the one above it', async () => {
  // load rejects for '.../3/5_2.jpg' only: get({z:3,x:5,y:2}) resolves with of = {z:2,x:2,y:1}; missed === 1
});
test('with nothing at all there are no tiles', async () => { /* load always rejects: get rejects with NoTiles */ });
test('a tile that failed is asked for again later', async () => { /* fails once then succeeds: a second get() resolves with of.z === 3 */ });
```

- [ ] **Step 2: Run, fail. Step 3: Implement.** `loadBitmap` is `fetch(url, { mode: 'cors' })`, a status that is not ok rejects, then `createImageBitmap(blob)`. **Step 4: Run, pass.**

- [ ] **Step 5: Commit.** `git commit -m "feat: tiles are fetched once, and one that does not come is the one above it"`

---

### Task 5: The warp, and the picture with it: preview and PNG

**Files:**
- Create: `src/satellite/warp.ts`, `e2e/satellite.spec.ts`
- Modify: `src/export/render.ts`, `src/export/picture.ts`, `src/render/draw.ts`, `src/ui/exportView.ts`, `src/ui/exportSide.ts` (the Ground choice only), `tests/draw.test.ts`

**Interfaces:**
- Consumes: `Mesh`, `buildMesh`, `softness` (Task 3); `TileSource`, `loadBitmap`, `NoTiles` (Task 4); `levelFor`, `tilesCovering`, `tileBounds`, `BUNDLED` (Task 1); `LayerState.ground` (Task 2).
- Produces, from `src/satellite/warp.ts`:

```ts
export const BLOCK = 2048;
export class NoWebGL extends Error {}
/** Whether this browser can warp a picture at all. Asked once and remembered. */
export function canWarp(): boolean;
/**
 * The Earth from space as the map has it, on a canvas of the picture's size, clear wherever the mesh is not.
 * Rejects with `NoWebGL`, with `NoTiles`, or with `ExportTooLarge` where the canvas cannot be made.
 */
export function warp(mesh: Mesh, size: Viewport, tiles: TileSource<ImageBitmap>, finest: number): Promise<HTMLCanvasElement>;
```

- Produces, from `src/export/render.ts`:
  - `type GroundPicture = { canvas: HTMLCanvasElement; soft: { factor: number; share: number }; missed: number }` (not `Ground`, which is the choice, from Task 2)
  - `Exported` gains `ground: GroundPicture | null`.
  - `exportGround(placed: Placed): Promise<GroundPicture>` — the mesh, the warp from `new TileSource(loadBitmap, import.meta.env.BASE_URL)` at `BUNDLED`, and its softness. `warp.ts`, `mesh.ts` and `tiles.ts` are reached only through `await import(...)` here, so they are a chunk of their own.
  - `probeCanvas(size: Viewport): HTMLCanvasElement` — the canvas and its far-corner test, taken out of `toPng`; throws `ExportTooLarge`. `toPng` and `warp` both use it.
- Produces, from `src/render/draw.ts`: `drawScene`'s options gain `ground?: CanvasImageSource`. With it, at rest (`t === 0`), the sea is not filled (neither `ocean` nor `capOcean`), and the ground is drawn in its place, at the picture's origin and size, within `clipToOutline`.
- `PictureMaker` keeps `ground: { key: string; ground: GroundPicture } | null`, keyed by `placeKey` alone, made when `snap.layers.ground === 'satellite'` and put on `exported`. `has()` is false while a wanted ground is not there.
- `window.__export` gains `project(p: LonLat): Pair | null`: a place on the globe in the picture's own pixels (`projectPoint` with the picture's member; null where `isShown` is false). For tests.
- `src/ui/exportSide.ts`: a `choice<Ground>('Ground', ...)` as the first row of the land and sea group, with tips "The map as it is drawn" and "A picture of the Earth from space, from NASA's Blue Marble", calling `host.setPrint({ ground })`.

- [ ] **Step 1: Write the failing unit test** in `tests/draw.test.ts`, with the recording context the file already uses:

```ts
test('with a ground, the sea is not filled and the ground is drawn within the outline', () => {
  // drawScene(ctx, scene, 0, style, { ground: image }): no fill in style.ocean; one drawImage(image, 0, 0, ...) after a clip()
});
test('without one, nothing is drawn that was not before', () => { /* the calls equal those of drawScene(ctx, scene, 0, style) as recorded before the change */ });
```

- [ ] **Step 2: Write the failing e2e tests** in `e2e/satellite.spec.ts`. Helpers: `ground(page, value)` picks Drawn or Satellite as `e2e/export.spec.ts` picks the Background, which is made by the same `choice`, then `pictured(page)`; `at(page, lonLat)` reads one pixel of `window.__export.picture.exported.ground.canvas` at `window.__export.project(lonLat)`, as `[r, g, b, a]`.

```ts
for (const id of ['robinson', 'goode', 'globe']) {
  test(`${id}: the Sahara is sand, the Pacific is sea and Greenland is ice`, async ({ page }) => {
    // open, pick(id), settle, openExport, Detail 110m, ground 'Satellite'
    // globe: first set the centre to [10, 30] with window.__app, so that all three places but the Pacific are shown; skip what project() returns null for
    const [r, g, b] = await at(page, [10, 23]);   expect(r).toBeGreaterThan(b + 40);
    const sea = await at(page, [-140, 0]);        expect(sea[2]).toBeGreaterThan(sea[0] + 20);
    const ice = await at(page, [-40, 75]);        expect(Math.min(...ice.slice(0, 3))).toBeGreaterThan(170);
  });
}
test('a tilted map has no streak through its pole', async ({ page }) => {
  // mollweide, centre [30, 60], tilt 40, Satellite. Along the 20 px round project([0, 89.9]) every pixel of the ground is opaque and
  // differs from its neighbour by under 60 in each channel (ice against ice, no line of another latitude's colour)
});
test('outside the map there is nothing, and the page shows through a clear background', async ({ page }) => {
  // robinson, Satellite, Background Transparent: the ground's pixel at (2, 2) has alpha 0. Save as PNG (the download, decoded in the
  // page): its pixel at (2, 2) has alpha 0 and its pixel at project([10, 23]) has alpha 255 and r > b + 40.
});
test('a title typed does not warp the picture again', async ({ page }) => {
  // Satellite on; keep window.__export.picture.exported.ground.canvas; tick Title box and type a title; pictured: the canvas is the same object
});
test('the map as it is explored fetches no tile', async ({ page }) => {
  // record requests; open, pick, settle, openExport with ground Drawn: no request path contains '/satellite/'
});
```

- [ ] **Step 3: Run both and see them fail.** `npx vitest run tests/draw.test.ts`; `npx playwright test e2e/satellite.spec.ts`.

- [ ] **Step 4: Write `warp`.** What the signature leaves open:

```
one WebGL2 canvas, BLOCK square at most, premultiplied alpha, made once and kept between warps.
vertex shader: a corner's position less the block's corner, to clip space; its globe vector passed on.
fragment shader: normalise the vector; lon = atan(v.y, v.x), lat = asin(v.z), in degrees.
  uniform `want` (lon, lat, span of the tile asked for) and `have` (the same of the tile whose picture is bound).
  outside `want`, discard. u = ((lon - have.lon) / have.span * 512 + 1) / 514, v likewise downward from have.lat. Alpha 1.
textures: 514 px, CLAMP_TO_EDGE, LINEAR_MIPMAP_LINEAR with mipmaps made, LINEAR up; anisotropic filtering where the browser has it.
  At most 64 are kept, the one longest unused freed first.
each cell's level is levelFor(its density, finest); its tiles are tilesCovering(lon/lat of its four corners and its middle, level).
for each block of the picture, left to right and top to bottom:
  the cells whose box on the picture touches the block, gathered by tile;
  get those tiles (eight at a time), then for each tile: bind what came, set `want` to the tile and `have` to what came, draw its cells
  as two triangles each; put the block on the picture's canvas with drawImage.
a context that is lost during this rejects with NoWebGL.
```

- [ ] **Step 5: Wire it in:** `drawScene`, `exportGround`, `PictureMaker`, `toPng` (passes `exported.ground?.canvas`), `exportView.paintScene` (likewise; the transparent squares stay under it), the hook, and the Ground choice.

- [ ] **Step 6: Run everything.** `npm test && npm run build && npm run e2e` — PASS. Then look at it: `npm run dev`, Mercator, Peirce, the butterfly and a tilted globe with Satellite on and the coast at 1:10m; the coast lies on the shore at 32 times zoom. Save an A1 PNG of Robinson and open it.

- [ ] **Step 7: Commit.** `git commit -m "feat: a picture for export can have the Earth from space for its ground"`

---

### Task 6: Lines and lettering over the picture

**Files:**
- Modify: `src/theme/palette.ts`, `src/theme/themes.ts`, `src/render/style.ts`, `src/overlay/overlay.ts`, `src/export/render.ts` (`pictureOf`), `src/ui/exportView.ts` if it builds a style of its own
- Test: `tests/palette.test.ts`, `tests/overlay.test.ts`

**Interfaces:**
- Produces:
  - `Palette.over: string`, `'#ffffff'` in `LIGHT` and `DARK` and in every theme that does not spread one of them. `ColourKey` gains `'over'`, named `Over the picture` in `COLOUR_NAMES` and listed in `PRINT_COLOURS`.
  - `Style.over: string`, `Style.zoneLabels: string` (the ink, by `styleOf`), `Style.labelEdge: string | null` (null by `styleOf`).
  - `overPicture(style: Style): Style` in `src/render/style.ts`: `coast`, `borders`, `graticule`, `rivers`, `reference`, `standard`, `zoneLine`, `labels`, `seaLabels` and `zoneLabels` are `style.over`; `zone` and `zonePart` are `style.over` at their own strengths (0.07 and 0.15); `labelEdge` is black at 0.6 where `over` is light (relative luminance above 0.5) and white at 0.6 where it is dark. Everything else, the accent and the ink among it, is as it was.
  - `labelColour('zone', style)` is `style.zoneLabels`.
  - `pictureOf` gives the snapshot `overPicture(map.style)` as its style when `print.ground === 'satellite'`.
  - `drawOverlay` and `overlayToSvg`: where `style.labelEdge` is set, each name and each mark's name (not the degrees, the legend or the title box) has an edge of that colour, a sixth of its size wide, round joins, under its fill. On the canvas, `strokeText` before `fillText`, glyph by glyph as the fills are; in the SVG, `stroke`, `stroke-width`, `stroke-linejoin="round"` and `paint-order="stroke"` on the names' group.

- [ ] **Step 1: Write the failing tests.**

```ts
test('over a picture the lines and names are one colour, and the accent is its own', () => {
  const s = overPicture(styleOf(resolvePalette('atlas', { over: '#ffee00' }, 'light')));
  for (const key of ['coast', 'borders', 'graticule', 'rivers', 'labels', 'seaLabels', 'zoneLabels'] as const) expect(s[key]).toBe('#ffee00');
  expect(s.accent).toBe(styleOf(resolvePalette('atlas', {}, 'light')).accent);
  expect(s.labelEdge).toBe('rgba(0, 0, 0, 0.6)');
  expect(overPicture(styleOf(resolvePalette('atlas', { over: '#102030' }, 'light'))).labelEdge).toBe('rgba(255, 255, 255, 0.6)');
});
test('every theme has a colour for over the picture', () => { /* for each ThemeId and scheme: resolvePalette(...).over matches /^#[0-9a-f]{6}$/i */ });
test('a name over a picture has an edge under it, and the title box has none', () => {
  // overlay with one country name and a title box, drawn with labelEdge set: strokeText is called for the name's glyphs before their
  // fillText, never for the title; the SVG's names group has paint-order="stroke" and the title's has not. With labelEdge null: no strokeText.
});
```

- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: `npm test && npm run build && npm run e2e`, pass.**

- [ ] **Step 5: Look at it.** Satellite on with country names, sea names, cities, borders and the graticule: every name reads over the Sahara, over Greenland and over the Pacific.

- [ ] **Step 6: Commit.** `git commit -m "feat: over a picture of the Earth, lines and names are in a colour of their own, the names edged"`

---

### Task 7: The SVG

**Files:**
- Modify: `src/export/svg.ts`, `src/export/render.ts` (`blobOf`)
- Test: `tests/svg.test.ts`, `e2e/satellite.spec.ts`

**Interfaces:**
- Consumes: `Exported.ground` (Task 5).
- Produces:
  - `const SVG_GROUND_WIDTH = 4096`
  - `groundImage(canvas: HTMLCanvasElement): Promise<string>` in `src/export/render.ts` — the canvas as a JPEG data URL (quality 0.9), no wider than `SVG_GROUND_WIDTH`, on black where it is clear.
  - `sceneToSvg`'s options gain `ground?: string`. With it, the `ocean` layer is not written; in its place `<clipPath id="outline">` (the one the indicatrices use, written once) and `<image id="ground" href="…" width height preserveAspectRatio="none" clip-path="url(#outline)"/>` of the picture's whole size.

- [ ] **Step 1: Write the failing tests.**

```ts
// tests/svg.test.ts
test('a ground is an image within the outline, in place of the sea', () => {
  const svg = sceneToSvg(scene, style, size, { background: null, lineScale: 1, ground: 'data:image/jpeg;base64,AAAA' });
  expect(svg).toContain('<image id="ground" href="data:image/jpeg;base64,AAAA"');
  expect(svg).toContain('clip-path="url(#outline)"');
  expect(svg).not.toContain('<g id="ocean"');
  expect(svg.match(/<clipPath id="outline">/g)).toHaveLength(1); // with indicatrices on as well
  expect(svg.indexOf('id="ground"')).toBeLessThan(svg.indexOf('id="coast"'));
});
// e2e/satellite.spec.ts
test('the drawing has the picture in it, cut to the map', async ({ page }) => {
  // robinson, Satellite, A1, Background Transparent, format SVG, saved: the text has one <image id="ground"> whose href is a JPEG;
  // decoded in the page it is 4096 px wide. Drawn onto a canvas in the page at 1000 px wide, its pixel at (2, 2) has alpha 0 and its
  // pixel at project([10, 23]) scaled has r > b + 40.
});
```

- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: Run all, pass.**

- [ ] **Step 5: Commit.** `git commit -m "feat: an exported drawing has the Earth from space in it as a picture, cut to the map"`

---

### Task 8: The side of the export view: what has no effect, what is soft, and what cannot be

**Files:**
- Modify: `src/ui/exportSide.ts`, `src/ui/exportView.ts`, `src/ui/layerControls.ts`, `src/style.css`
- Test: `e2e/satellite.spec.ts`

**Interfaces:**
- Consumes: `UNDER_GROUND`, `grounded` (Task 2); `GroundPicture.soft`, `GroundPicture.missed`, `canWarp`, `NoWebGL`, `NoTiles` (Tasks 4 and 5).
- Produces:
  - The switches of `UNDER_GROUND` and the Land colours select are `disabled` while the ground is Satellite, each with the tip "The picture of the Earth is in its place". They show what was chosen, and are as they were with Drawn.
  - `ExportSide.soft(text: string | null)`: a line under the Ground choice, `role="status"`, apart from `notice`.
  - `softText(soft, missed): string | null`, exported from `src/ui/exportSide.ts`, pure:
    - `factor <= 1.05` and nothing missed: null.
    - otherwise: `The picture of the Earth is coarser than this export over ${percent}% of the map, by up to ${factor} times` (percent whole, at least 1; factor to one decimal), and where `missed > 0`, a second sentence: `${missed} of its tiles did not come and are coarser still`.
  - Where `canWarp()` is false, the Satellite option is disabled with the tip "This browser cannot draw it (it has no WebGL 2)", and a kept ground of Satellite is treated as Drawn without changing what is kept.
  - In `exportView.make`: `NoTiles` and `NoWebGL` from the maker do not fail the picture. The picture is made again with the ground drawn for this making, and `side.notice` says "The picture of the Earth could not be fetched" or "… could not be drawn". The choice stays Satellite, so the next making tries again.

- [ ] **Step 1: Write the failing tests.** Unit, in a new `tests/exportSide.test.ts`:

```ts
expect(softText({ factor: 0.8, share: 0 }, 0)).toBeNull();
expect(softText({ factor: 1.21, share: 1 }, 0)).toBe('The picture of the Earth is coarser than this export over 100% of the map, by up to 1.2 times');
expect(softText({ factor: 5.36, share: 0.004 }, 0)).toContain('over 1% of the map, by up to 5.4 times');
expect(softText({ factor: 0.8, share: 0 }, 3)).toContain('3 of its tiles did not come');
```

  End to end:

```ts
test('what the picture takes the place of cannot be switched, and comes back', async ({ page }) => {
  // robinson; tick Sea depth; Land colours Biomes; Satellite: the Sea depth box and the select are disabled, still checked / 'biomes';
  // scene layers have no depth0 and no biomes0. Drawn: both enabled, and the scene has depth0 and biomes0 again.
});
test('a 4K Mercator says where it is soft, and a screen-sized Robinson says nothing', async ({ page }) => { /* the status line's text, and that it is hidden */ });
test('with the tiles refused the picture is drawn, and says so', async ({ page }) => {
  // page.route('**/satellite/**', (r) => r.abort()); Satellite: pictured resolves; the notice reads 'could not be fetched';
  // the scene's layers have land again; Save gives a PNG.
});
test('with one tile refused the picture is made, and says it is coarser', async ({ page }) => {
  // abort only '**/satellite/3/8_3.jpg'; A1 Robinson, Satellite: the ground's pixel at project([10, 23]) is sand; the status says '1 of its tiles'
});
test('without WebGL 2 the choice cannot be made', async ({ page }) => {
  // addInitScript: HTMLCanvasElement.prototype.getContext returns null for 'webgl2'. The Satellite option is disabled.
});
```

- [ ] **Step 2: Run, fail. Step 3: Implement. Step 4: `npm test && npm run build && npm run e2e`, pass.**

- [ ] **Step 5: Commit.** `git commit -m "feat: the export view says where the Earth's picture is coarse, and draws the map when it cannot be had"`

---

### Task 9: What is written about it

**Files:**
- Modify: `README.md` (Features: one bullet; Data: the paragraph from Task 1, checked against what was built), `docs/ideas.md` ("Satellite map": done for export as phase one, with what phase two adds and what is left: the map as it is explored, night lights, land cover, relief)

- [ ] **Step 1: Write both.** No claim that is not in the tests or was not looked at in Task 5, Step 6.
- [ ] **Step 2: Commit.** `git commit -m "docs: the Earth from space, for a picture to export"`

---

## What phase two will need of this

Left open on purpose, and not to be closed: the finest level is a parameter of `levelFor`, `softness` and `warp`; `TileSource` takes its base address; a missing tile is already the one above it; the script's levels and output folder are two constants. Phase two adds a second base address for levels above `BUNDLED`, the script's arguments, and the server.
