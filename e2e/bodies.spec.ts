import { expect, test, type Page } from '@playwright/test';
import { BODIES, BODY_IDS } from '../src/bodies/body';
import { compile } from '../src/projections/compile';
import type { LonLat, ProjectionState } from '../src/projections/types';
import { mapStyle } from '../src/render/style';
import { projectPoint, type ScreenTransform } from '../src/screen/screen';
import { coloursOn, near, open, openExport, pick, pictured, rgb, settle, world, type Rgb } from './support';

// The tests run in light mode, as the browser is told to, unless one says otherwise.
const LIGHT_STYLE = mapStyle('light');

/** Mars is rust, lowlands and highlands alike: red over blue by 30 or more. Nothing of the Earth's light map is. */
const rust = (c: Rgb) => c[0] - c[2] >= 30;

// A place just off the middle of the map, between the lines of the graticule: open sea on the Earth, south of Ghana.
const [CX, CY] = [513, 313];

/** A pixel of the map, at CSS coordinates of its canvas. */
const mapPixel = (page: Page, x: number, y: number): Promise<Rgb> =>
  page.evaluate(
    ([x, y]) => {
      const canvas = document.querySelector<HTMLCanvasElement>('#map')!;
      const ratio = canvas.width / canvas.clientWidth;
      return [...canvas.getContext('2d')!.getImageData(Math.round(x! * ratio), Math.round(y! * ratio), 1, 1).data.slice(0, 3)] as Rgb;
    },
    [x, y],
  );

const frames = (page: Page, count = 2) =>
  page.evaluate((count) => new Promise<void>((done) => { const next = (left: number): void => (left <= 0 ? done() : void requestAnimationFrame(() => next(left - 1))); next(count); }), count);

const app = <T>(page: Page, read: string): Promise<T> => page.evaluate((read) => new Function('app', `return ${read}`)((window as any).__app), read) as Promise<T>;

/** The requests the page has made for a file of any other world, from now on. */
function bodyRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => void (/bodies\/[a-z]+-(coarse|fine)/.test(request.url()) && seen.push(request.url())));
  return seen;
}

test('Mars is drawn in its bands in the Earth\'s place, and the Earth comes back as it was', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await frames(page);
  const sea = await mapPixel(page, CX, CY);
  expect(near(sea, rgb(LIGHT_STYLE.ocean))).toBe(true);
  await world(page, 'mars');
  expect(rust(await mapPixel(page, CX, CY))).toBe(true);
  expect(await app(page, '[app.body, app.state.defId]')).toEqual(['mars', 'robinson']);
  // Several of its colours are on the map, and none of the Earth's sea.
  const colours = await coloursOn(page);
  expect(colours).toEqual(expect.arrayContaining(['#f3e2c8', '#cf9a74', '#7a4735']));
  expect(colours).not.toContain(LIGHT_STYLE.ocean);
  await world(page, 'earth');
  expect(await mapPixel(page, CX, CY)).toEqual(sea);
});

for (const id of BODY_IDS.filter((id) => id !== 'earth')) {
  test(`${BODIES[id].name} is drawn in its own colours, the same on every theme, and the Earth comes back as it was`, async ({ page }) => {
    await open(page);
    const earth = await coloursOn(page);
    await world(page, id);
    const own = BODIES[id].bands!.colours;
    // Which colours, not in what order: the order is where each is first met, from the top, and the edge of a globe is shaded
    // with the theme's colour, so a band that reaches it is first met lower down on one theme than on another.
    const seen = async () => (await coloursOn(page)).filter((colour) => own.includes(colour)).sort();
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

test('the map as it starts fetches nothing of another world, and Mars is fetched when it is chosen', async ({ page }) => {
  const seen = bodyRequests(page);
  await open(page);
  await pick(page, 'mercator');
  await settle(page);
  expect(seen).toEqual([]);
  await world(page, 'mars');
  expect(seen.length).toBeGreaterThanOrEqual(1);
  // And only what a map that moves is drawn from: the finer bands are for a close look.
  expect(seen.some((url) => url.includes('mars-fine'))).toBe(false);
});

test('a theme changes the page round Mars and not Mars', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await world(page, 'mars');
  const [corner, middle] = [await mapPixel(page, 2, 2), await mapPixel(page, CX, CY)];
  await page.evaluate(() => (window as any).__app.setTheme('blueprint'));
  await frames(page);
  expect(await mapPixel(page, 2, 2)).not.toEqual(corner);
  expect(await mapPixel(page, CX, CY)).toEqual(middle);
  // Nor does a colour set by hand, of those that are the Earth's.
  await page.evaluate(() => (window as any).__app.setOverride('ocean', '#00ff00'));
  await frames(page);
  expect(await mapPixel(page, CX, CY)).toEqual(middle);
});

test('a drawing made on Mars is not on the Earth, and is on Mars again when Mars is come back to', async ({ page }) => {
  await open(page);
  await world(page, 'mars');
  await page.evaluate(() => {
    const model = (window as any).__drawing;
    model.setTool('line');
    model.addPoint([0, 0]);
    model.addPoint([20, 10]);
    model.finish();
  });
  const counts = () => page.evaluate(() => [(window as any).__app.shapes.length, (window as any).__drawing.shapes.length]);
  expect(await counts()).toEqual([1, 1]);
  await world(page, 'earth');
  expect(await counts()).toEqual([0, 0]);
  await world(page, 'mars');
  expect(await counts()).toEqual([1, 1]);
  // One drawn on the Earth meanwhile is the Earth's alone.
  await world(page, 'earth');
  await page.evaluate(() => {
    const model = (window as any).__drawing;
    model.setTool('circle');
    model.addPoint([10, 10]);
    model.addPoint([10, 30]);
    model.addPoint([50, 10]);
    model.addPoint([50, 30]);
  });
  expect(await counts()).toEqual([2, 2]);
  await world(page, 'mars');
  expect(await counts()).toEqual([1, 1]);
});

test('the world is kept across a reload, and starts with no Earth shown first', async ({ page }) => {
  await open(page);
  await world(page, 'mars');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('map-projections:prefs:v1') ?? '{}').body)).toBe('mars');
  // Every frame from here on: what is just off the middle of the map once it has been drawn.
  await page.addInitScript(
    ([x, y]) => {
      const seen: number[][] = ((window as any).__seen = []);
      const request = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (fn) =>
        request((time) => {
          fn(time);
          const canvas = document.querySelector<HTMLCanvasElement>('#map');
          if (!canvas || !(window as any).__app) return;
          const ratio = canvas.width / canvas.clientWidth;
          seen.push([...canvas.getContext('2d')!.getImageData(Math.round(x! * ratio), Math.round(y! * ratio), 1, 1).data.slice(0, 3)]);
        });
    },
    [CX, CY],
  );
  await page.reload();
  await page.waitForFunction(() => (window as any).__app?.data.bands !== undefined);
  await frames(page);
  expect(await app(page, '[app.body, app.wanted]')).toEqual(['mars', 'mars']);
  const seen = await page.evaluate(() => (window as any).__seen as Rgb[]);
  expect(seen.length).toBeGreaterThan(0);
  // The globe it starts on has the Earth's sea or land in its middle, and neither was there: only Mars's lowest ground, and then Mars.
  for (const colour of seen) {
    expect(near(colour, rgb(LIGHT_STYLE.ocean)), String(colour)).toBe(false);
    expect(near(colour, rgb(LIGHT_STYLE.land)), String(colour)).toBe(false);
  }
  expect(rust(seen.at(-1)!)).toBe(true);
});

test('a world that cannot be fetched leaves the map as it was, and says so', async ({ page }) => {
  await page.route(/bodies\/mars/, (route) => route.abort());
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await frames(page);
  const sea = await mapPixel(page, CX, CY);
  // As it is asked for, before the fetch has had time to fail: read in the same step as the asking.
  const asked = await page.evaluate(() => {
    const a = (window as any).__app;
    a.setBody('mars', { trip: false });
    return [a.body, a.wanted, a.bodyNotice];
  });
  expect(asked).toEqual(['earth', 'mars', null]);
  await page.waitForFunction(() => (window as any).__app.bodyNotice !== null);
  expect(await app(page, '[app.body, app.wanted, app.bodyNotice]')).toEqual(['earth', 'earth', 'Mars could not be fetched']);
  await frames(page);
  expect(await mapPixel(page, CX, CY)).toEqual(sea);
  // Asking for the world that is shown takes the line away.
  await page.evaluate(() => (window as any).__app.setBody('earth', { trip: false }));
  expect(await app(page, 'app.bodyNotice')).toBeNull();
});

test('a visit that starts on a world that cannot be fetched goes to the Earth, and says so', async ({ page }) => {
  await open(page);
  await world(page, 'mars');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('map-projections:prefs:v1') ?? '{}').body)).toBe('mars');
  await page.route(/bodies\/mars/, (route) => route.abort());
  await page.reload();
  await page.waitForFunction(() => (window as any).__app?.bodyNotice != null);
  expect(await app(page, '[app.body, app.wanted, app.bodyNotice]')).toEqual(['earth', 'earth', 'Mars could not be fetched']);
  await frames(page);
  expect((await coloursOn(page)).includes(LIGHT_STYLE.ocean)).toBe(true);
});

test('zoomed in on Mars the finer bands are fetched, and only then', async ({ page }) => {
  const seen = bodyRequests(page);
  const fine = () => seen.filter((url) => url.includes('mars-fine')).length;
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await world(page, 'mars');
  await frames(page, 4);
  expect(fine()).toBe(0);
  await page.evaluate(() => (window as any).__app.setView({ zoom: 4, panX: 0, panY: 0 }));
  await expect.poll(fine).toBe(1);
  await page.waitForFunction(() => (window as any).__app.fine !== null);
  await frames(page);
  // What is drawn then is Mars still, from more points than the coarse bands have in the window.
  expect(rust(await mapPixel(page, CX, CY))).toBe(true);
  expect(await app(page, 'app.fine.bands.length')).toBe(7);
  // And the Earth's finer coast is not what Mars is given: back on the Earth, the finer data is the Earth's own.
  await world(page, 'earth');
  expect(await app(page, 'app.fine === null || app.fine.bands === undefined')).toBe(true);
});

test('a circle drawn on Mars is measured on Mars', async ({ page }) => {
  await open(page);
  await pick(page, 'mercator');
  await settle(page);
  await world(page, 'mars');
  // A circle on the globe has a radius in kilometres.
  await page.locator('#tools [data-mode]').click();
  await page.getByRole('button', { name: 'Circle', exact: true }).click();
  const { state, screen } = await page.evaluate(() => {
    const a = (window as any).__app;
    return { state: JSON.parse(JSON.stringify(a.state)) as ProjectionState, screen: a.live.screen as ScreenTransform };
  });
  const whereIs = (p: LonLat) => projectPoint(compile(state), screen, p);
  const box = (await page.locator('#map').boundingBox())!;
  const [centre, edge] = [whereIs([0, 0]), whereIs([0, 10])];
  await page.mouse.click(box.x + centre[0], box.y + centre[1]);
  await page.mouse.move(box.x + edge[0], box.y + edge[1], { steps: 3 });
  const readout = page.locator('.draw-readout');
  await expect(readout).toBeVisible();
  const km = Number((await readout.textContent())!.replace(/[^0-9.]/g, ''));
  // 10 degrees of a great circle on a sphere of 3389.5 km is 592 km; on the Earth it is 1,112.
  expect(Math.abs(km - 592)).toBeLessThan(12);
});

const worlds = (page: Page) => page.getByRole('radiogroup', { name: 'World' });
const layersButton = (page: Page) => page.getByRole('button', { name: 'Layers and colours' });
const layer = (page: Page, name: string) => page.locator('#layers-panel').getByRole('checkbox', { name, exact: true });
/** The boxes of the Layers panel that can be seen, in order: what each is called, and whether it is ticked. */
const layerRows = (page: Page) =>
  page.locator('#layers-panel').getByRole('checkbox').evaluateAll((els) => els.map((el) => [(el as HTMLInputElement).labels![0]!.textContent!.trim(), (el as HTMLInputElement).checked]));
const sceneLayerNames = (page: Page) => page.evaluate(() => Object.keys((window as any).__app.scene.layers));

test('the world is chosen beside the projections, and the choice is kept up with what is shown', async ({ page }) => {
  await open(page);
  await expect(worlds(page).getByRole('radio')).toHaveCount(BODY_IDS.length);
  await expect(worlds(page).getByRole('radio', { name: 'Earth' })).toBeChecked();
  // It sits between the heading and the filter.
  const order = await page.locator('#sidebar > *').evaluateAll((els) => els.map((el) => el.tagName === 'H1' ? 'heading' : el.classList.contains('world-chooser') ? 'world' : el.id === 'filter' ? 'filter' : 'other'));
  expect(order.slice(0, 3)).toEqual(['heading', 'world', 'filter']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await worlds(page).getByRole('radio', { name: 'Mars' }).check();
  await page.waitForFunction(() => (window as any).__app.body === 'mars');
  await expect(worlds(page).getByRole('radio', { name: 'Mars' })).toBeChecked();
  // And follows a change made some other way.
  await world(page, 'earth');
  await expect(worlds(page).getByRole('radio', { name: 'Earth' })).toBeChecked();
});

// The second is the narrow layout, as e2e/layout.spec.ts has it: the sidebar under the map, as wide as the window.
for (const width of [1260, 400]) {
  test(`at ${width} px the choice is of five worlds in two rows, three over two, with no name cut short`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    await expect(worlds(page).getByRole('radio')).toHaveCount(5);
    const cells = await page.locator('.world').evaluateAll((els) => els.map((el) => { const box = el.getBoundingClientRect(); return { name: el.textContent, top: Math.round(box.top), left: box.left, right: box.right, cut: el.scrollWidth > el.clientWidth }; }));
    // Outwards from the Sun, the Moon after the Earth: the row a trip flies along.
    expect(cells.map((cell) => cell.name)).toEqual(['Mercury', 'Venus', 'Earth', 'Moon', 'Mars']);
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
  for (const id of ['moon', 'mars', 'mercury', 'venus', 'earth']) {
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction((id) => (window as any).__app.body === id, id);
    await expect(page.locator(`[data-world="${id}"] input`)).toBeChecked();
  }
});

test('on Mars the Layers panel has Height and what the sphere has, and none of the Earth\'s', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await layersButton(page).click();
  await layer(page, 'Land').uncheck();
  await world(page, 'mars');
  expect(await layerRows(page)).toEqual([['Height', true], ['Graticule', true], ['Tissot indicatrices', false], ['Standard lines', false], ['Reference circles', false], ['Drawings', true]]);
  // The Earth's land was hidden, and Mars is not: Height is a switch of its own.
  expect(rust(await mapPixel(page, CX, CY))).toBe(true);
  await layer(page, 'Height').uncheck();
  await frames(page);
  // Its lowest ground alone, within the map's outline.
  expect(await mapPixel(page, CX, CY)).toEqual(rgb('#f3e2c8'));
  await world(page, 'earth');
  expect(await layerRows(page)).toEqual([
    ['Land', false], ['Coastline', true], ['Graticule', true], ['Under the land', false], ['Country borders', false], ['Political colours', false],
    ['Tissot indicatrices', false], ['Standard lines', false], ['Reference circles', false], ['Drawings', true],
  ]);
});

test('the graticule switched off on the Earth is off on Mars', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await layersButton(page).click();
  await layer(page, 'Graticule').uncheck();
  await world(page, 'mars');
  await expect(layer(page, 'Graticule')).not.toBeChecked();
  expect(await sceneLayerNames(page)).not.toContain('graticule');
  expect(await sceneLayerNames(page)).toContain('band0');
});

test('on Mars only the colours that still do something are offered', async ({ page }) => {
  await open(page);
  await layersButton(page).click();
  const offered = () => page.locator('#layers-panel .colour-row').evaluateAll((rows) => rows.filter((row) => !(row as HTMLElement).hidden).map((row) => row.querySelector('.colour')!.textContent));
  expect(await offered()).toEqual(['Sea', 'Land', 'Coast', 'Graticule', 'Borders', 'Accent', 'Background']);
  await world(page, 'mars');
  expect(await offered()).toEqual(['Accent', 'Background']);
  await world(page, 'earth');
  expect(await offered()).toEqual(['Sea', 'Land', 'Coast', 'Graticule', 'Borders', 'Accent', 'Background']);
});

test('a world that cannot be fetched says so under the choice, which goes back to the Earth', async ({ page }) => {
  await page.route(/bodies\/mars/, (route) => route.abort());
  await open(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.world-notice')).toBeHidden();
  await worlds(page).getByRole('radio', { name: 'Mars' }).check();
  await expect(page.locator('.world-notice')).toHaveText('Mars could not be fetched');
  await expect(page.locator('.world-notice')).toHaveAttribute('role', 'alert');
  await expect(worlds(page).getByRole('radio', { name: 'Earth' })).toBeChecked();
  expect(await app(page, 'app.body')).toBe('earth');
});

const exportPanel = (page: Page) => page.locator('#export-side');
/** Something of the picture in the export view, read in the page. */
const picture = <T>(page: Page, read: string): Promise<T> => page.evaluate((read) => new Function('picture', `return ${read}`)((window as any).__export.picture), read) as Promise<T>;

/** Saves the picture as it is shown, in a format, and gives what is in the file as a data address. */
async function saved(page: Page, format: 'PNG' | 'SVG'): Promise<string> {
  await exportPanel(page).getByRole('radio', { name: format, exact: true }).check();
  await pictured(page);
  await page.evaluate(() => {
    const w = window as any;
    if (w.__made) return;
    w.__made = [];
    const make = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob) => {
      w.__made.push(blob);
      return make(blob);
    };
  });
  await Promise.all([page.waitForEvent('download'), exportPanel(page).locator('.export-go').click()]);
  return page.evaluate(
    () =>
      new Promise<string>((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result as string);
        reader.readAsDataURL((window as any).__made.at(-1));
      }),
  );
}

test('a picture of Mars has its bands and none of the Earth\'s layers, as PNG and as SVG', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await openExport(page);
  const panel = exportPanel(page);
  await panel.getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  // On the Earth: rivers, the names of countries, and the Earth from space for a ground.
  await panel.getByRole('checkbox', { name: 'Rivers', exact: true }).check();
  await panel.getByRole('checkbox', { name: 'Country names', exact: true }).check();
  await panel.getByRole('radio', { name: 'Satellite', exact: true }).check();
  await pictured(page);
  // Then Mars, with the export view open.
  await world(page, 'mars');
  await pictured(page);
  expect(await picture<string[]>(page, 'Object.keys(picture.exported.scene.layers).sort()')).toEqual(['band0', 'band1', 'band2', 'band3', 'band4', 'band5', 'band6', 'drawings', 'graticule', 'ocean']);
  expect(await picture(page, '[picture.snap.body, picture.exported.ground]')).toEqual(['mars', null]);

  // Where the Sahara is on the Earth, between the lines of the graticule, the saved picture is rust: Arabia Terra.
  const at = (await page.evaluate(() => (window as any).__export.project([13, 23]))) as [number, number];
  const png = await saved(page, 'PNG');
  const there = await page.evaluate(
    async ([url, x, y]) => {
      const image = new Image();
      image.src = url as string;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return [...ctx.getImageData(Math.round(x as number), Math.round(y as number), 1, 1).data.slice(0, 3)];
    },
    [png, at[0], at[1]] as const,
  );
  expect(rust(there as Rgb)).toBe(true);

  const svg = decodeURIComponent(escape(atob((await saved(page, 'SVG')).split(',')[1]!)));
  expect(svg).toContain('<g id="band6"');
  expect(svg).not.toContain('<image id="ground"');
  expect(svg).not.toContain('<g id="rivers');
  expect(svg).not.toContain('<g id="land"');

  // The panel offers nothing that is the Earth's alone, and no group that would be empty.
  for (const name of ['Rivers', 'Lakes', 'Sea depth', 'Ice', 'Time zones', 'Country names', 'Land', 'Coastline']) await expect(panel.getByRole('checkbox', { name, exact: true }), name).toBeHidden();
  await expect(panel.getByRole('radio', { name: 'Satellite', exact: true })).toBeHidden();
  await expect(panel.getByRole('combobox', { name: 'Land colours' })).toBeHidden();
  await expect(panel.getByRole('slider', { name: 'Smallest name' })).toBeHidden();
  expect(await panel.locator('details.group').evaluateAll((groups) => groups.filter((group) => !(group as HTMLElement).hidden).map((group) => group.querySelector('summary')!.textContent))).toEqual(['Map', 'Land, sea and lines', 'Lettering', 'Plate', 'Colours']);
  for (const name of ['Height', 'Graticule', 'Degrees', 'Frame', 'Title box', 'Legend']) await expect(panel.getByRole('checkbox', { name, exact: true }), name).toBeVisible();

  // Back on the Earth, what was chosen for it is as it was chosen.
  await world(page, 'earth');
  await pictured(page);
  await expect(panel.getByRole('checkbox', { name: 'Rivers', exact: true })).toBeChecked();
  await expect(panel.getByRole('checkbox', { name: 'Country names', exact: true })).toBeChecked();
  await expect(panel.getByRole('radio', { name: 'Satellite', exact: true })).toBeChecked();
  expect(await panel.locator('details.group').evaluateAll((groups) => groups.filter((group) => !(group as HTMLElement).hidden).length)).toBe(6);
  expect(await picture(page, '[picture.snap.body, picture.exported.ground !== null]')).toEqual(['earth', true]);
});

test('with the export view open the world changes with no trip, and the picture is made again', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await openExport(page);
  await exportPanel(page).getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  await pictured(page);
  expect(await picture<string[]>(page, 'Object.keys(picture.exported.scene.layers)')).toContain('land');
  // As the choice of world asks while a picture is being made: with no trip.
  const travelling = await page.evaluate(() => {
    const a = (window as any).__app;
    a.setBody('mars', { trip: false });
    return a.isTravelling === true;
  });
  expect(travelling).toBe(false);
  await page.waitForFunction(() => (window as any).__app.body === 'mars');
  expect(await app(page, 'app.isTravelling === true')).toBe(false);
  await pictured(page);
  const layers = await picture<string[]>(page, 'Object.keys(picture.exported.scene.layers)');
  expect(layers).toContain('band0');
  expect(layers).not.toContain('land');
});

test('the legend and the title box of a picture of Mars are Mars\'s', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await world(page, 'mars');
  await openExport(page);
  const panel = exportPanel(page);
  await panel.getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  await pictured(page);
  // With no title box, the legend says whose the data is.
  const legend = () => picture<string[]>(page, 'picture.overlay.plate.legend.texts.map((text) => text.text)');
  expect(await legend()).toEqual(['HEIGHT', 'over 8000 m', '4000 – 8000 m', '2000 – 4000 m', '500 – 2000 m', '-1000 – 500 m', '-2500 – -1000 m', '-4000 – -2500 m', 'under -4000 m', 'Data: NASA MOLA, Mars Global Surveyor']);
  await panel.getByRole('checkbox', { name: 'Title box', exact: true }).check();
  await pictured(page);
  expect(await picture(page, 'picture.overlay.plate.box.lines[0].text')).toBe('MARS');
  expect(await picture(page, 'picture.overlay.plate.box.lines.at(-1).text')).toBe('Data: NASA MOLA, Mars Global Surveyor');
  expect((await legend()).slice(0, 2)).toEqual(['HEIGHT', 'over 8000 m']);
  expect(await legend()).toHaveLength(9);
  // The title that is offered is the world's name, and one that is typed is kept.
  await expect(panel.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Mars');
  await panel.getByRole('textbox', { name: 'Title', exact: true }).fill('Ares');
  await pictured(page);
  expect(await picture(page, 'picture.overlay.plate.box.lines[0].text')).toBe('ARES');
  // The legend's patches are the world's own colours, the highest first.
  const patches = await page.evaluate(() => {
    const { picture } = (window as any).__export;
    return picture.overlay.plate.legend.samples.map((entry: { sample: unknown }) => entry.sample);
  });
  expect(patches).toEqual([7, 6, 5, 4, 3, 2, 1, 0].map((index) => ({ patch: 'bands', index })));
});
