import { expect, test, type Page } from '@playwright/test';
import { open, openExport, pick, pictured, settle } from './support';

const side = (page: Page) => page.locator('#export-side');
/** Picks what the picture lies on, and waits for the picture. */
const ground = async (page: Page, name: 'Drawn' | 'Satellite') => {
  await side(page).getByRole('radio', { name, exact: true }).check();
  await pictured(page);
};
type Place = [number, number];
/** The pixel of the Earth's picture, as it is warped for the picture to export, at a place of the globe: red, green, blue and how solid. Null where the map does not show the place. */
const at = (page: Page, place: Place): Promise<number[] | null> =>
  page.evaluate((place) => {
    const view = (window as any).__export;
    const xy = view.project(place);
    if (!xy) return null;
    const canvas: HTMLCanvasElement = view.picture.exported.ground.canvas;
    return [...canvas.getContext('2d')!.getImageData(Math.round(xy[0]), Math.round(xy[1]), 1, 1).data];
  }, place);
/** The same at a pixel of the picture. */
const pixel = (page: Page, x: number, y: number): Promise<number[]> =>
  page.evaluate(([x, y]) => [...((window as any).__export.picture.exported.ground.canvas as HTMLCanvasElement).getContext('2d')!.getImageData(x!, y!, 1, 1).data], [x, y]);

// A tile of the Earth's picture, as it is asked for: a file by its level, column and row, in the Earth's folder. (The app's own code is under a folder of the same name.)
const TILE = /\/satellite\/earth\/\d+\/\d+_\d+\.jpg$/;
const SAHARA: Place = [10, 23];
const PACIFIC: Place = [-140, 0];
const GREENLAND: Place = [-40, 75];

/** A stop in the export view at the coast the map has, on the Earth's picture. */
async function onSatellite(page: Page, id: string, centre?: { lon: number; lat: number; tilt: number }) {
  await open(page);
  await pick(page, id);
  await settle(page);
  if (centre) {
    await page.evaluate((orientation) => {
      (window as any).__app.setLive({ orientation });
    }, centre);
    await settle(page);
  }
  await openExport(page);
  await side(page).getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  await pictured(page);
  await ground(page, 'Satellite');
}

const sandy = (c: number[]) => c[0]! > c[2]! + 40;
const watery = (c: number[]) => c[2]! > c[0]! + 20;
const icy = (c: number[]) => Math.min(c[0]!, c[1]!, c[2]!) > 170;

for (const id of ['robinson', 'mercator', 'goode', 'peirce', 'butterfly']) {
  test(`${id}: the Sahara is sand, the Pacific is sea and Greenland is ice`, async ({ page }) => {
    await onSatellite(page, id);
    const [sahara, pacific, greenland] = [await at(page, SAHARA), await at(page, PACIFIC), await at(page, GREENLAND)];
    expect(sahara && sandy(sahara), `Sahara ${sahara}`).toBe(true);
    expect(pacific && watery(pacific), `Pacific ${pacific}`).toBe(true);
    expect(greenland && icy(greenland), `Greenland ${greenland}`).toBe(true);
    for (const c of [sahara!, pacific!, greenland!]) expect(c[3]).toBe(255);
  });
}

test('a globe turned to Africa has the Sahara and Greenland, and no Pacific', async ({ page }) => {
  await onSatellite(page, 'globe', { lon: 10, lat: 30, tilt: 0 });
  const [sahara, pacific, greenland] = [await at(page, SAHARA), await at(page, PACIFIC), await at(page, GREENLAND)];
  expect(sahara && sandy(sahara), `Sahara ${sahara}`).toBe(true);
  expect(greenland && icy(greenland), `Greenland ${greenland}`).toBe(true);
  expect(pacific).toBeNull();
});

test('an azimuthal map is the Earth to its rim: nothing of the far point lies across it', async ({ page }) => {
  // The far point of the globe is the whole rim of this map. Queensland and New Zealand are near the rim, and are land.
  await onSatellite(page, 'azimuthal-equidistant');
  const [queensland, zealand, sahara] = [await at(page, [146, -24]), await at(page, [170.5, -44.5]), await at(page, SAHARA)];
  expect(queensland && queensland[0]! > queensland[2]! + 20, `Queensland ${queensland}`).toBe(true);
  expect(zealand && zealand[1]! > zealand[2]!, `New Zealand ${zealand}`).toBe(true);
  expect(sahara && sandy(sahara), `Sahara ${sahara}`).toBe(true);
});

test('a tilted map has no streak through its pole', async ({ page }) => {
  await onSatellite(page, 'mollweide', { lon: 30, lat: 60, tilt: 40 });
  const run = await page.evaluate(() => {
    const view = (window as any).__export;
    const [x, y] = view.project([0, 89.9]);
    const canvas: HTMLCanvasElement = view.picture.exported.ground.canvas;
    return [...canvas.getContext('2d')!.getImageData(Math.round(x) - 10, Math.round(y) - 10, 20, 20).data];
  });
  // The Arctic Ocean all about the pole, which in this picture of the Earth has no ice on it: every pixel solid, sea, and like its
  // neighbour. A triangle that took its longitudes the wrong way round the pole would draw a streak of land through it.
  for (let i = 0; i < run.length; i += 4) {
    expect(run[i + 3]).toBe(255);
    expect(watery(run.slice(i, i + 3)), `pixel ${i / 4}: ${run.slice(i, i + 3)}`).toBe(true);
    if (i % 80 !== 0) for (const k of [0, 1, 2]) expect(Math.abs(run[i + k]! - run[i + k - 4]!)).toBeLessThan(60);
  }
});

test('the picture lies under the coast: land within it and sea without, all along a shore', async ({ page }) => {
  await onSatellite(page, 'robinson');
  // Either side of the coast of West Africa, half a degree inland and half a degree out to sea, where the desert meets the Atlantic.
  for (const lat of [20, 22, 24]) {
    const shore = lat === 20 ? -16.3 : lat === 22 ? -16.9 : -15.8;
    const [land, sea] = [await at(page, [shore + 1.2, lat]), await at(page, [shore - 1.2, lat])];
    expect(land && sandy(land), `land at ${lat}: ${land}`).toBe(true);
    expect(sea && watery(sea), `sea at ${lat}: ${sea}`).toBe(true);
  }
});

test('outside the map there is nothing', async ({ page }) => {
  await onSatellite(page, 'robinson');
  expect((await pixel(page, 2, 2))[3]).toBe(0);
  // And the picture as it is shown has the Earth in it: sand where the Sahara is on the window.
  const shown = await page.evaluate((place) => {
    const view = (window as any).__export;
    const canvas = document.querySelector<HTMLCanvasElement>('.preview-canvas')!;
    const { data, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let [sand, sea] = [0, 0];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! > data[i + 2]! + 60 && data[i]! > 150) sand++;
      if (data[i + 2]! > data[i]! + 40 && data[i]! < 40) sea++;
    }
    return { sand: sand / (width * height), sea: sea / (width * height), has: view.project(place) !== null };
  }, SAHARA);
  expect(shown.sand).toBeGreaterThan(0.01);
  expect(shown.sea).toBeGreaterThan(0.15);
});

/** Saves the picture as it is chosen, and gives the file as the page was handed it, as a data URL. */
async function saved(page: Page): Promise<string> {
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
  await Promise.all([page.waitForEvent('download'), side(page).locator('.export-go').click()]);
  return page.evaluate(
    () =>
      new Promise<string>((done) => {
        const reader = new FileReader();
        reader.onload = () => done(reader.result as string);
        reader.readAsDataURL((window as any).__made.at(-1));
      }),
  );
}

test('the file is the picture: the Earth within the map, and nothing outside it on a clear background', async ({ page }) => {
  await onSatellite(page, 'robinson');
  await side(page).getByRole('radio', { name: 'Transparent', exact: true }).check();
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: 'Custom' });
  await side(page).getByRole('spinbutton', { name: 'Width in pixels' }).fill('1500');
  await pictured(page);
  const url = await saved(page);
  const read = await page.evaluate(
    async ([url, place]) => {
      const image = new Image();
      image.src = url as string;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const [x, y] = (window as any).__export.project(place);
      return { width: canvas.width, corner: [...ctx.getImageData(2, 2, 1, 1).data], sahara: [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data] };
    },
    [url, SAHARA] as const,
  );
  expect(read.width).toBe(1500);
  expect(read.corner[3]).toBe(0);
  expect(read.sahara[3]).toBe(255);
  expect(sandy(read.sahara), `Sahara ${read.sahara}`).toBe(true);
});

test('a graticule under the land stops at the shore of the Earth\'s picture, and one over the land does not', async ({ page }) => {
  await onSatellite(page, 'robinson');
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: 'Custom' });
  await side(page).getByRole('spinbutton', { name: 'Width in pixels' }).fill('1500');
  await pictured(page);
  // On the equator, which is a line of the graticule however fine it is: in the Congo, and in the middle of the Atlantic.
  const PLACES: Place[] = [[22, 0], [-25, 0]];
  /** By how much the file differs from the Earth's picture under it, at its most, in the few pixels across a line through each place. */
  const lined = async (): Promise<number[]> => {
    const url = await saved(page);
    return page.evaluate(
      async ([url, places]) => {
        const view = (window as any).__export;
        const image = new Image();
        image.src = url as string;
        await image.decode();
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const earth = (view.picture.exported.ground.canvas as HTMLCanvasElement).getContext('2d')!;
        return (places as readonly Place[]).map((place) => {
          const [x, y] = view.project(place).map(Math.round);
          const [file, under] = [ctx.getImageData(x, y - 3, 1, 7).data, earth.getImageData(x, y - 3, 1, 7).data];
          return Math.max(...[...file].map((v, i) => Math.abs(v - under[i]!)));
        });
      },
      [url, PLACES] as const,
    );
  };
  const over = await lined();
  expect(over[0], `over the land, in the Congo: ${over}`).toBeGreaterThan(15);
  expect(over[1], `over the land, in the Atlantic: ${over}`).toBeGreaterThan(15);

  await side(page).getByRole('checkbox', { name: 'Under the land', exact: true }).check();
  await pictured(page);
  expect(await sceneLayers(page)).toEqual(expect.arrayContaining(['shore', 'graticuleUnder']));
  const under = await lined();
  expect(under[0], `under the land, in the Congo: ${under}`).toBeLessThanOrEqual(2);
  expect(under[1], `under the land, in the Atlantic: ${under}`).toBeGreaterThan(15);
});

test('the drawing has the picture in it, cut to the map, and no larger than a drawing can carry', async ({ page }) => {
  await onSatellite(page, 'robinson');
  await side(page).getByRole('radio', { name: 'Transparent', exact: true }).check();
  await side(page).getByRole('radio', { name: 'SVG', exact: true }).check();
  await pictured(page);
  const url = await saved(page);
  const read = await page.evaluate(
    async ([url, place]) => {
      const text = await (await fetch(url as string)).text();
      const hrefs = [...text.matchAll(/<image id="ground" href="(data:image\/jpeg;base64,[^"]+)"/g)].map((m) => m[1]!);
      const inner = new Image();
      inner.src = hrefs[0]!;
      await inner.decode();
      // The whole drawing, as a browser draws it, a thousand pixels across.
      const image = new Image();
      image.src = url as string;
      await image.decode();
      const scale = 1000 / image.naturalWidth;
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [1000, Math.round(image.naturalHeight * scale)];
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const [x, y] = (window as any).__export.project(place);
      return { images: hrefs.length, inner: inner.naturalWidth, width: image.naturalWidth, bytes: text.length, corner: [...ctx.getImageData(2, 2, 1, 1).data], sahara: [...ctx.getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data] };
    },
    [url, SAHARA] as const,
  );
  expect(read.images).toBe(1);
  // A drawing is as large as the window shows the map, and is sharp at any size; the picture in it is larger, for when it is enlarged.
  expect(read.width).toBeLessThan(2000);
  expect(read.inner).toBe(4096);
  expect(read.bytes).toBeLessThan(8_000_000);
  expect(read.corner[3]).toBe(0);
  expect(sandy(read.sahara), `Sahara ${read.sahara}`).toBe(true);
});

test('a title typed does not warp the picture again', async ({ page }) => {
  await onSatellite(page, 'robinson');
  await page.evaluate(() => ((window as any).__ground = (window as any).__export.picture.exported.ground.canvas));
  await side(page).getByRole('checkbox', { name: 'Title box', exact: true }).check();
  await pictured(page);
  await side(page).getByRole('textbox', { name: 'Title', exact: true }).fill('The Earth');
  await pictured(page);
  expect(await page.evaluate(() => (window as any).__ground === (window as any).__export.picture.exported.ground.canvas)).toBe(true);
});

test('a picture that is drawn fetches no tile, and one of the Earth fetches only what it needs', async ({ page }) => {
  const tiles: string[] = [];
  page.on('request', (request) => {
    if (TILE.test(new URL(request.url()).pathname)) tiles.push(new URL(request.url()).pathname);
  });
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await openExport(page);
  await side(page).getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  await pictured(page);
  expect(tiles).toEqual([]);
  await ground(page, 'Satellite');
  expect(tiles.length).toBeGreaterThan(0);
  // A picture the size of the window is drawn from the coarse levels: none of the finest is asked for.
  expect(tiles.filter((path) => path.includes('/satellite/earth/3/'))).toEqual([]);
});

const softLine = (page: Page) => side(page).locator('.export-soft');
const noticeLine = (page: Page) => side(page).locator('.export-notice');
const sceneLayers = (page: Page) => page.evaluate(() => Object.keys((window as any).__export.picture.exported.scene.layers)) as Promise<string[]>;

test('what the picture takes the place of cannot be switched, and comes back as it was', async ({ page }) => {
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await openExport(page);
  await side(page).getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  const depth = side(page).getByRole('checkbox', { name: 'Sea depth', exact: true });
  const land = side(page).getByRole('checkbox', { name: 'Land', exact: true });
  const cover = side(page).getByRole('combobox', { name: 'Land colours' });
  await depth.check();
  await cover.selectOption('biomes');
  await pictured(page);
  expect(await sceneLayers(page)).toEqual(expect.arrayContaining(['depth0', 'biomes0', 'land']));

  await ground(page, 'Satellite');
  for (const control of [depth, land, cover, side(page).getByRole('checkbox', { name: 'Lakes', exact: true }), side(page).getByRole('checkbox', { name: 'Ice', exact: true }), side(page).getByRole('checkbox', { name: 'Political colours', exact: true })]) await expect(control).toBeDisabled();
  // They show what was chosen still.
  await expect(depth).toBeChecked();
  await expect(cover).toHaveValue('biomes');
  expect((await sceneLayers(page)).filter((name) => /^(depth|biomes|land|lakes|ice|political)/.test(name))).toEqual([]);
  // What is drawn over the picture can be switched as ever.
  await expect(side(page).getByRole('checkbox', { name: 'Rivers', exact: true })).toBeEnabled();
  await expect(side(page).getByRole('checkbox', { name: 'Coastline', exact: true })).toBeEnabled();

  await ground(page, 'Drawn');
  for (const control of [depth, land, cover]) await expect(control).toBeEnabled();
  expect(await sceneLayers(page)).toEqual(expect.arrayContaining(['depth0', 'biomes0', 'land']));
  // And the choice is kept: the map's own Layers panel is not changed by it.
  expect(await page.evaluate(() => (window as any).__app.layers.on.land)).toBe(true);
});

test('a picture finer than the Earth\'s says so beside it, and one that is not says nothing', async ({ page }) => {
  await onSatellite(page, 'robinson');
  await expect(softLine(page)).toBeHidden();
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: 'A1 at 300 dpi' });
  await pictured(page);
  await expect(softLine(page)).toHaveText(/^The picture of the Earth is coarser than this export over (all|\d+%) of the map, by up to [\d.]+ times\.$/);
  await expect(softLine(page)).toHaveAttribute('role', 'status');
  // Nothing of it is written on the picture.
  await ground(page, 'Drawn');
  await expect(softLine(page)).toBeHidden();
});

test('with every tile refused the map is drawn in the picture\'s place, says so, and can be saved', async ({ page }) => {
  let refused = 0;
  await page.route(TILE, (route) => {
    refused++;
    return route.abort();
  });
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await openExport(page);
  await side(page).getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  await ground(page, 'Satellite');
  await expect(noticeLine(page)).toHaveText('The picture of the Earth could not be fetched. The map is drawn in its place.');
  expect(await sceneLayers(page)).toContain('land');
  expect(await page.evaluate(() => (window as any).__export.picture.exported.ground)).toBeNull();
  // The choice is as it was made: when the tiles can be had again, so can the picture.
  await expect(side(page).getByRole('radio', { name: 'Satellite', exact: true })).toBeChecked();
  expect((await saved(page)).startsWith('data:image/png')).toBe(true);
  // What does not move the map does not ask for the Earth again: it could not be had a moment ago.
  const asked = refused;
  await side(page).getByRole('checkbox', { name: 'Title box', exact: true }).check();
  await pictured(page);
  await side(page).getByRole('textbox', { name: 'Title', exact: true }).fill('No Earth');
  await pictured(page);
  await side(page).getByRole('checkbox', { name: 'Rivers', exact: true }).check();
  await pictured(page);
  expect(refused).toBe(asked);
  await expect(noticeLine(page)).toHaveText('The picture of the Earth could not be fetched. The map is drawn in its place.');
  // Choosing it again does.
  await page.unroute(TILE);
  await ground(page, 'Drawn');
  await expect(noticeLine(page)).toBeHidden();
  await ground(page, 'Satellite');
  await expect(noticeLine(page)).toBeHidden();
  const sahara = await at(page, SAHARA);
  expect(sahara && sandy(sahara), `Sahara ${sahara}`).toBe(true);
});

test('with the finer tiles refused the picture is made of the coarser, and says how many did not come', async ({ page }) => {
  await page.route(/\/satellite\/earth\/[23]\/\d+_\d+\.jpg$/, (route) => route.abort());
  await onSatellite(page, 'robinson');
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: '4K' });
  await pictured(page);
  const sahara = await at(page, SAHARA);
  expect(sahara && sandy(sahara), `Sahara ${sahara}`).toBe(true);
  await expect(softLine(page)).toHaveText(/\d+ tiles of the picture of the Earth could not be fetched, and it is coarser where they are\.$/);
  await expect(noticeLine(page)).toBeHidden();
});

test('without WebGL 2 the choice cannot be made, and a choice that was kept is drawn', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as any).getContext = function (kind: string, ...rest: unknown[]) {
      return kind === 'webgl2' ? null : (real as any).call(this, kind, ...rest);
    };
    localStorage.setItem('map-projections:prefs:v1', JSON.stringify({ print: { ground: 'satellite' } }));
  });
  await open(page);
  await pick(page, 'robinson');
  await settle(page);
  await openExport(page);
  const satellite = side(page).getByRole('radio', { name: 'Satellite', exact: true });
  await expect(satellite).toBeDisabled();
  await expect(side(page).getByRole('radio', { name: 'Drawn', exact: true })).toBeChecked();
  expect(await sceneLayers(page)).toContain('land');
  await expect(side(page).getByRole('checkbox', { name: 'Sea depth', exact: true })).toBeEnabled();
  await expect(noticeLine(page)).toBeHidden();
});

test('a zoomed view has the Earth all over it, and is said to be as coarse as it is there and no coarser', async ({ page }) => {
  // The mesh was once of the whole globe at the picture's scale, which for a view zoomed in is millions of cells: it ran out, and
  // the Earth was missing from the picture with nothing said.
  await open(page);
  await pick(page, 'albers');
  await settle(page);
  await page.evaluate(() => (window as any).__app.zoomBy(32));
  await openExport(page);
  await side(page).getByRole('combobox', { name: 'Detail' }).selectOption('110m');
  await side(page).getByRole('radio', { name: 'Zoomed view', exact: true }).check();
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: 'A1 at 300 dpi' });
  await pictured(page);
  await ground(page, 'Satellite');
  const read = await page.evaluate(() => {
    const canvas: HTMLCanvasElement = (window as any).__export.picture.exported.ground.canvas;
    const ctx = canvas.getContext('2d')!;
    let [clear, tried] = [0, 0];
    const seen = new Set<string>();
    for (let i = 0; i < 24; i++) {
      for (let j = 0; j < 16; j++) {
        const [r, g, b, a] = ctx.getImageData(Math.round(((i + 0.5) * canvas.width) / 24), Math.round(((j + 0.5) * canvas.height) / 16), 1, 1).data;
        tried++;
        if (a !== 255) clear++;
        seen.add(`${r! >> 3},${g! >> 3},${b! >> 3}`);
      }
    }
    return { width: canvas.width, tried, clear, colours: seen.size };
  });
  expect(read.width).toBe(9933);
  expect(read.clear).toBe(0);
  // And it is a picture of somewhere: not one colour.
  expect(read.colours).toBeGreaterThan(8);
  await expect(noticeLine(page)).toBeHidden();
  // Thirty-two times a map of 1,000 pixels is far finer than the Earth's picture, all over.
  await expect(softLine(page)).toHaveText(/over all of the map, by more than 20 times at its most stretched\.$/);
});

test('a picture of several blocks is the Earth in every one of them, with no line where two meet', async ({ page }) => {
  // At A1 the picture is drawn in blocks of 2,048 pixels: five across and three down.
  await onSatellite(page, 'robinson');
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: 'A1 at 300 dpi' });
  await pictured(page);
  const [sahara, pacific, greenland, australia] = [await at(page, SAHARA), await at(page, PACIFIC), await at(page, GREENLAND), await at(page, [134, -24])];
  expect(sahara && sandy(sahara), `Sahara ${sahara}`).toBe(true);
  expect(pacific && watery(pacific), `Pacific ${pacific}`).toBe(true);
  expect(greenland && icy(greenland), `Greenland ${greenland}`).toBe(true);
  expect(australia && australia[0]! > australia[2]! + 40, `Australia ${australia}`).toBe(true);
  const seams = await page.evaluate(() => {
    const canvas: HTMLCanvasElement = (window as any).__export.picture.exported.ground.canvas;
    const ctx = canvas.getContext('2d')!;
    // Along each line where two blocks meet, how unlike the pixels either side of it are, beside how unlike two neighbours are a little way off.
    const jump = (data: Uint8ClampedArray, n: number) => {
      let sum = 0;
      for (let i = 0; i < n; i++) for (const k of [0, 1, 2]) sum += Math.abs(data[8 * i + k]! - data[8 * i + 4 + k]!);
      return sum / n;
    };
    const out: { at: number; across: number; beside: number; clear: number }[] = [];
    for (let x = 2048; x < canvas.width; x += 2048) {
      const strip = (from: number) => {
        const rows = ctx.getImageData(from, 1500, 2, 2200).data;
        let clear = 0;
        for (let i = 3; i < rows.length; i += 4) if (rows[i] !== 255) clear++;
        return { jump: jump(rows, 2200), clear };
      };
      const [on, off] = [strip(x - 1), strip(x - 40)];
      out.push({ at: x, across: on.jump, beside: off.jump, clear: on.clear });
    }
    return { width: canvas.width, height: canvas.height, out };
  });
  expect(seams.width).toBe(9933);
  expect(seams.out.length).toBe(4);
  for (const seam of seams.out) {
    expect(seam.clear, `clear at ${seam.at}`).toBe(0);
    expect(seam.across, `seam at ${seam.at}: ${seam.across} against ${seam.beside}`).toBeLessThan(2 * seam.beside + 2);
  }
});

test('a block drawn from many tiles, of every level, is the Earth all over', async ({ page }) => {
  // A Mercator of one block, 2,048 pixels: its equator is drawn from the coarse tiles and its poles, which are stretched, from the finest.
  const tiles = new Set<string>();
  page.on('request', (request) => {
    if (TILE.test(new URL(request.url()).pathname)) tiles.add(new URL(request.url()).pathname);
  });
  await onSatellite(page, 'mercator');
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: 'Custom' });
  await side(page).getByRole('spinbutton', { name: 'Width in pixels' }).fill('2048');
  await pictured(page);
  expect(tiles.size).toBeGreaterThan(40);
  for (const level of [1, 2, 3]) expect([...tiles].some((path) => path.includes(`/satellite/earth/${level}/`)), `level ${level}`).toBe(true);
  expect(await page.evaluate(() => (window as any).__export.picture.exported.ground.missed)).toBe(0);
  const places: [string, Place, (c: number[]) => boolean][] = [
    ['Sahara', SAHARA, sandy], ['Pacific', PACIFIC, watery], ['Greenland', GREENLAND, icy], ['Antarctica', [60, -80], icy],
    ['Siberia', [100, 62], (c) => c[1]! >= c[2]!], ['Amazon', [-62, -5], (c) => c[1]! > c[2]!], ['Australia', [134, -24], (c) => c[0]! > c[2]! + 40], ['South Atlantic', [-20, -40], watery],
  ];
  for (const [name, place, is] of places) {
    const c = await at(page, place);
    expect(c && c[3] === 255 && is(c), `${name} ${c}`).toBe(true);
  }
});

/** Keeps every WebGL 2 context the page makes where a test can reach it, and lets the test say that no more can be had. */
const watchContexts = (page: Page) =>
  page.addInitScript(() => {
    const w = window as any;
    w.__contexts = [];
    const real = HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as any).getContext = function (kind: string, ...rest: unknown[]) {
      if (kind !== 'webgl2') return (real as any).call(this, kind, ...rest);
      if (w.__noMore) return null;
      const made = (real as any).call(this, kind, ...rest);
      if (made) w.__contexts.push(made);
      return made;
    };
  });
const loseContexts = (page: Page) => page.evaluate(() => (window as any).__contexts.forEach((gl: WebGL2RenderingContext) => gl.getExtension('WEBGL_lose_context')?.loseContext()));

test('what draws the Earth, taken away, is had again: the next picture is the Earth still', async ({ page }) => {
  await watchContexts(page);
  await onSatellite(page, 'robinson');
  await loseContexts(page);
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: '4K' });
  await pictured(page);
  await expect(noticeLine(page)).toBeHidden();
  const sahara = await at(page, SAHARA);
  expect(sahara && sandy(sahara), `Sahara ${sahara}`).toBe(true);
});

test('taken away for good, the map is drawn in its place, and says so', async ({ page }) => {
  await watchContexts(page);
  await onSatellite(page, 'robinson');
  await loseContexts(page);
  await page.evaluate(() => ((window as any).__noMore = true));
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: '4K' });
  await pictured(page);
  await expect(noticeLine(page)).toHaveText('The picture of the Earth could not be drawn. The map is drawn in its place.');
  expect(await sceneLayers(page)).toContain('land');
  expect(await page.evaluate(() => document.querySelector<HTMLElement>('.preview-status')!.hidden)).toBe(true);
});

test('a picture of the Earth too large for the browser says so in the usual words, and no earlier picture is saved in its name', async ({ page }) => {
  await onSatellite(page, 'robinson');
  let downloads = 0;
  page.on('download', () => downloads++);
  // No canvas as wide as a print can be drawn on.
  await page.evaluate(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    (HTMLCanvasElement.prototype as any).getContext = function (kind: string, ...rest: unknown[]) {
      return kind === '2d' && this.width > 9000 ? null : (real as any).call(this, kind, ...rest);
    };
  });
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: 'A1 at 300 dpi' });
  await expect(noticeLine(page)).toHaveText('Too large for this browser. Try a smaller size, or SVG.');
  expect(await page.evaluate(() => (window as any).__export.picture)).toBeNull();
  await side(page).locator('.export-go').click();
  await expect(side(page).locator('.export-go')).toHaveText('Export');
  await page.waitForTimeout(500);
  expect(downloads).toBe(0);
  await expect(noticeLine(page)).toHaveText('Too large for this browser. Try a smaller size, or SVG.');
  // A size it can make is made, and the notice goes.
  await side(page).getByRole('combobox', { name: 'Size' }).selectOption({ label: '4K' });
  await pictured(page);
  await expect(noticeLine(page)).toBeHidden();
});

test('the Earth\'s picture is let go when the view is closed, and made again when it is opened', async ({ page }) => {
  await onSatellite(page, 'robinson');
  expect(await page.evaluate(() => (window as any).__export.picture.exported.ground !== null)).toBe(true);
  await side(page).getByRole('button', { name: 'Back to the map' }).click();
  // A picture for print is hundreds of megabytes: the map as it is explored does not carry it about.
  expect(await page.evaluate(() => (window as any).__export.picture)).toBeNull();
  await openExport(page);
  const sahara = await at(page, SAHARA);
  expect(sahara && sandy(sahara), `Sahara ${sahara}`).toBe(true);
});

for (const [id, format, centre] of [['goode', 'SVG', undefined], ['globe', 'PNG', { lon: 10, lat: 30, tilt: 0 }]] as const) {
  test(`${id}: the ${format} that is saved has the Earth in it`, async ({ page }) => {
    await onSatellite(page, id, centre);
    await side(page).getByRole('radio', { name: format, exact: true }).check();
    await pictured(page);
    const url = await saved(page);
    const sahara = await page.evaluate(
      async ([url, place]) => {
        const image = new Image();
        image.src = url as string;
        await image.decode();
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [image.naturalWidth, image.naturalHeight];
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const view = (window as any).__export;
        const [x, y] = view.project(place);
        const by = canvas.width / view.picture.exported.size.width;
        return [...ctx.getImageData(Math.round(x * by), Math.round(y * by), 1, 1).data];
      },
      [url, SAHARA] as const,
    );
    expect(sandy(sahara), `Sahara ${sahara}`).toBe(true);
  });
}

test('a drawing says how large the picture of the Earth in it is', async ({ page }) => {
  await onSatellite(page, 'robinson');
  await expect(softLine(page)).toBeHidden();
  await side(page).getByRole('radio', { name: 'SVG', exact: true }).check();
  await pictured(page);
  await expect(softLine(page)).toHaveText(/^In a drawing the Earth is a picture 4,096 pixels across\./);
});
