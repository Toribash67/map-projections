import { expect, test, type Page } from '@playwright/test';
import { BODIES, type BodyId } from '../src/bodies/body';
import { open, openExport, pick, pictured, settle, world } from './support';

// Every world but the Earth on its picture from space, in the export view. The Earth's own is in satellite.spec.ts.

const side = (page: Page) => page.locator('#export-side');
const ground = async (page: Page, name: 'Drawn' | 'Satellite') => {
  await side(page).getByRole('radio', { name, exact: true }).check();
  await pictured(page);
};
const picture = <T>(page: Page, read: string): Promise<T> => page.evaluate((read) => new Function('picture', `return ${read}`)((window as any).__export.picture), read) as Promise<T>;
const sceneLayers = (page: Page) => picture<string[]>(page, 'Object.keys(picture.exported.scene.layers)');
const noticeLine = (page: Page) => side(page).locator('.export-notice');
const softLine = (page: Page) => side(page).locator('.export-soft');

type Place = [number, number];
/** The colour of a world's picture, as it is warped for the picture to export, about a place of its globe: the mean of a patch, as one pixel may be a crater's shadow. */
const about = (page: Page, place: Place): Promise<number[]> =>
  page.evaluate((place) => {
    const view = (window as any).__export;
    const [x, y] = view.project(place) as [number, number];
    const canvas: HTMLCanvasElement = view.picture.exported.ground.canvas;
    const { data } = canvas.getContext('2d')!.getImageData(Math.round(x) - 6, Math.round(y) - 6, 13, 13);
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) sum[c]! += data[i + c]!;
    return sum.map((s) => s / (data.length / 4));
  }, place);

/** The tiles that are asked for from here on, by where they are. */
function tilesAsked(page: Page): string[] {
  const tiles: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (/\/satellite\/[a-z]+\/\d+\/\d+_\d+\.jpg$/.test(pathname)) tiles.push(pathname);
  });
  return tiles;
}

/** A world on Robinson's map in the export view, as it is drawn. */
async function inExport(page: Page, id: BodyId) {
  await open(page);
  await world(page, id);
  await pick(page, 'robinson');
  await settle(page);
  await openExport(page);
  await side(page).getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  await pictured(page);
}

const grey = (c: number[]) => Math.max(...c) - Math.min(...c) < 14;
const light = (c: number[]) => (c[0]! + c[1]! + c[2]!) / 3;

/** What is known of each world's picture: that its colour is its own, as a pale place of it has it, and that another place of it is darker. */
const KNOWN: Record<Exclude<BodyId, 'earth'>, { colour: (c: number[]) => boolean; dark: Place; pale: Place }> = {
  // Rust where it is pale, as in Arabia Terra; Syrtis Major beside it is its darkest ground, and is grey-blue.
  mars: { colour: (c) => c[0]! - c[2]! >= 30, dark: [69, 10], pale: [25, 22] },
  // Grey; the Sea of Rains, and the highlands of the far side.
  moon: { colour: grey, dark: [-17, 35], pale: [-150, 20] },
  // Grey; the dark plains about the Caloris basin, and the bright rays of Hokusai.
  mercury: { colour: grey, dark: [120, 40], pale: [16.6, 57.8] },
  // The orange it was given; the dark plains of Guinevere, and the bright heights of Ovda.
  venus: { colour: (c) => c[0]! - c[2]! >= 60, dark: [-35, 25], pale: [90, -5] },
};
const OTHERS = Object.keys(KNOWN) as Exclude<BodyId, 'earth'>[];

for (const id of OTHERS) {
  test(`${id} lies on its own picture from space: its tiles alone, its colours, and none of its bands`, async ({ page }) => {
    const body = BODIES[id];
    await inExport(page, id);
    const tiles = tilesAsked(page);
    expect(await sceneLayers(page)).toContain('band0');
    expect(await picture(page, 'picture.exported.ground')).toBeNull();
    // The choice says which picture it is.
    await expect(side(page).locator('label').filter({ hasText: /^Satellite$/ })).toHaveAttribute('aria-description', body.picture.tip);

    await ground(page, 'Satellite');
    expect(await picture(page, '[picture.snap.body, picture.exported.ground !== null]')).toEqual([id, true]);
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.filter((path) => !path.includes(`/satellite/${id}/`))).toEqual([]);
    await expect(noticeLine(page)).toBeHidden();

    // The picture is of this world: in its colour, and darker where the world is.
    const [dark, pale] = [await about(page, KNOWN[id].dark), await about(page, KNOWN[id].pale)];
    expect(KNOWN[id].colour(pale), `${pale}`).toBe(true);
    expect(light(pale) - light(dark), `${pale} over ${dark}`).toBeGreaterThan(15);

    // Its bands are not drawn on it, and cannot be switched while it is there; the lines of the sphere are drawn on it as ever.
    expect((await sceneLayers(page)).filter((name) => name.startsWith('band'))).toEqual([]);
    expect(await sceneLayers(page)).toEqual(expect.arrayContaining(['ocean', 'graticule']));
    const height = side(page).getByRole('checkbox', { name: 'Height', exact: true });
    await expect(height).toBeDisabled();
    await expect(height).toBeChecked();
    await expect(side(page).locator('label').filter({ hasText: /^Height$/ })).toHaveAttribute('aria-description', `The picture of ${body.said} is in its place`);
    await expect(side(page).getByRole('checkbox', { name: 'Graticule', exact: true })).toBeEnabled();

    // The picture names whose picture it is, and has no legend of heights it does not show.
    await side(page).getByRole('checkbox', { name: 'Title box', exact: true }).check();
    await side(page).getByRole('checkbox', { name: 'Legend', exact: true }).check();
    await pictured(page);
    expect(await picture(page, 'picture.overlay.plate.box.lines.at(-1).text')).toBe(`Data: ${body.picture.credit}`);
    expect(await picture(page, 'picture.overlay.plate.legend')).toBeNull();

    // Drawn again, it is as it was.
    await ground(page, 'Drawn');
    expect(await sceneLayers(page)).toEqual(expect.arrayContaining(['band0', 'band6']));
    expect(await picture(page, 'picture.exported.ground')).toBeNull();
    await expect(height).toBeEnabled();
    expect(await picture(page, 'picture.overlay.plate.box.lines.at(-1).text')).toBe(`Data: ${body.source}`);
    expect(await picture(page, 'picture.overlay.plate.legend !== null')).toBe(true);
  });
}

test('the ground that was chosen is every world\'s: from the Earth on its picture to Mars on its own, and back', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await openExport(page);
  await side(page).getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  await ground(page, 'Satellite');
  const tiles = tilesAsked(page);

  await world(page, 'mars');
  await pictured(page);
  await expect(side(page).getByRole('radio', { name: 'Satellite', exact: true })).toBeChecked();
  expect(await picture(page, '[picture.snap.body, picture.exported.ground !== null]')).toEqual(['mars', true]);
  expect(tiles.length).toBeGreaterThan(0);
  expect(tiles.filter((path) => !path.includes('/satellite/mars/'))).toEqual([]);
  // Where the Sahara is on the Earth, Mars is rust, not sand beside a blue sea.
  const arabia = await about(page, [13, 23]);
  expect(arabia[0]! - arabia[2]!).toBeGreaterThanOrEqual(30);
  const where = await about(page, [-140, 0]);
  expect(where[2]!, 'no Pacific').toBeLessThan(where[0]!);

  await world(page, 'earth');
  await pictured(page);
  expect(await picture(page, '[picture.snap.body, picture.exported.ground !== null]')).toEqual(['earth', true]);
  const pacific = await about(page, [-140, 0]);
  expect(pacific[2]!).toBeGreaterThan(pacific[0]! + 20);
});

test('Mars on its picture is saved with the picture in it: as pixels, and in a drawing with no band', async ({ page }) => {
  await inExport(page, 'mars');
  await ground(page, 'Satellite');
  await page.evaluate(() => {
    const w = window as any;
    w.__made = [];
    const make = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob) => {
      w.__made.push(blob);
      return make(blob);
    };
  });
  const saved = async (format: 'PNG' | 'SVG'): Promise<string> => {
    await side(page).getByRole('radio', { name: format, exact: true }).check();
    await pictured(page);
    await Promise.all([page.waitForEvent('download'), side(page).locator('.export-go').click()]);
    return page.evaluate(
      () =>
        new Promise<string>((done) => {
          const reader = new FileReader();
          reader.onload = () => done(reader.result as string);
          reader.readAsDataURL((window as any).__made.at(-1));
        }),
    );
  };

  const at = (await page.evaluate(() => (window as any).__export.project([25, 22]))) as [number, number];
  const png = await saved('PNG');
  const there = await page.evaluate(
    async ([url, x, y]) => {
      const image = new Image();
      image.src = url as string;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return [...ctx.getImageData(Math.round(x as number) + 3, Math.round(y as number) + 3, 1, 1).data.slice(0, 3)];
    },
    [png, at[0], at[1]] as const,
  );
  expect(there[0]! - there[2]!).toBeGreaterThanOrEqual(30);

  const svg = decodeURIComponent(escape(atob((await saved('SVG')).split(',')[1]!)));
  expect(svg).toContain('<image id="ground"');
  expect(svg).not.toContain('<g id="band');
  expect(svg).toContain('<g id="graticule"');
  await expect(softLine(page)).toHaveText(/^In a drawing Mars is a picture [\d,]+ pixels across\./);
});

test('with every tile of the Moon refused the Moon is drawn in its picture\'s place, and says so by its name', async ({ page }) => {
  await page.route(/\/satellite\/moon\/\d+\/\d+_\d+\.jpg$/, (route) => route.abort());
  await inExport(page, 'moon');
  await ground(page, 'Satellite');
  await expect(noticeLine(page)).toHaveText('The picture of the Moon could not be fetched. The map is drawn in its place.');
  expect(await picture(page, 'picture.exported.ground')).toBeNull();
  expect(await sceneLayers(page)).toEqual(expect.arrayContaining(['band0', 'band6']));
  // The choice is as it was made, to be tried again.
  await expect(side(page).getByRole('radio', { name: 'Satellite', exact: true })).toBeChecked();
});

test('a picture finer than the Moon\'s says so of the Moon', async ({ page }) => {
  await inExport(page, 'moon');
  await ground(page, 'Satellite');
  await expect(softLine(page)).toBeHidden();
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: 'A1 at 300 dpi' });
  await pictured(page);
  await expect(softLine(page)).toHaveText(/^The picture of the Moon is coarser than this export over (all|\d+%) of the map, by up to [\d.]+ times\.$/);
});
