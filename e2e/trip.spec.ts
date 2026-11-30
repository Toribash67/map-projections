import { expect, test, type Page } from '@playwright/test';
import type { ProjectionState } from '../src/projections/types';
import { BODIES } from '../src/bodies/body';
import { coloursOn, near, openPaused, pick, rgb, state, stop, travel, type Rgb } from './support';

/** Mars is rust, lowlands and highlands alike: red over blue by 30 or more. */
const rust = (c: Rgb) => c[0] - c[2] >= 30;
/** Space is dark: every channel under 60. No theme's page is, in light mode. */
const dark = (c: Rgb) => c.every((v) => v < 60);

// How long (ms) a trip takes on a map, which folds over its first half and unfolds over its second; how long from the globe, where
// there is neither; and how long the page takes to darken as it begins and to lighten as it ends.
const [TRIP, ACROSS, DUSK] = [2800, 2200, 600];
// A place in the sky beside the globe, where no star is.
const SKY: [number, number] = [270, 10];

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
const middle = async (page: Page): Promise<Rgb> => {
  const { width, height } = await app<{ width: number; height: number }>(page, 'app.viewport');
  return mapPixel(page, width / 2, height / 2);
};

/**
 * What is in the sky along the middle row of the map: each run of pixels that are not dark and is wider than a star, as where it
 * begins and how wide it is, and how tall the same thing is through its middle, all in CSS pixels.
 */
const worlds = (page: Page): Promise<{ x: number; width: number; height: number }[]> =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#map')!;
    const ratio = canvas.width / canvas.clientWidth;
    const ctx = canvas.getContext('2d')!;
    const lit = (data: Uint8ClampedArray, i: number) => data[4 * i]! >= 60 || data[4 * i + 1]! >= 60 || data[4 * i + 2]! >= 60;
    const y = Math.round(canvas.height / 2);
    const row = ctx.getImageData(0, y, canvas.width, 1).data;
    const runs: { x: number; width: number; height: number }[] = [];
    for (let x = 0; x < canvas.width; x++) {
      if (!lit(row, x)) continue;
      let end = x;
      while (end < canvas.width && lit(row, end)) end++;
      if (end - x >= 5 * ratio) {
        const column = ctx.getImageData(Math.round((x + end) / 2), 0, 1, canvas.height).data;
        let [top, bottom] = [y, y];
        while (top > 0 && lit(column, top - 1)) top--;
        while (bottom < canvas.height - 1 && lit(column, bottom + 1)) bottom++;
        runs.push({ x: x / ratio, width: (end - x) / ratio, height: (bottom - top + 1) / ratio });
      }
      x = end;
    }
    return runs;
  });
const worldsInSight = async (page: Page) => (await worlds(page)).length;

const app = <T>(page: Page, read: string): Promise<T> => page.evaluate((read) => new Function('app', `return ${read}`)((window as any).__app), read) as Promise<T>;
const travelling = (page: Page) => app<boolean>(page, 'app.isTravelling');
const body = (page: Page) => app<string>(page, 'app.body');

/**
 * Has a world (Mars, unless another is named) fetched ahead of a trip, so that the trip does not wait for it: on the paused clock a
 * file still comes when it comes. The map is on the Earth again after it.
 */
async function fetched(page: Page, id = 'mars') {
  await page.evaluate((id) => (window as any).__app.setBody(id, { trip: false }), id);
  await expect.poll(() => body(page)).toBe(id);
  await page.evaluate(() => (window as any).__app.setBody('earth', { trip: false }));
  await expect.poll(() => body(page)).toBe('earth');
  await page.clock.runFor(32);
}

/** A named projection at rest on the paused clock, on the Earth, with Mars fetched. */
async function onMap(page: Page, id: string) {
  await openPaused(page);
  await fetched(page);
  if (id !== 'globe') await pick(page, id);
  await page.clock.runFor(1500);
}

/** Notes on the page whether a trip is ever under way from now on. */
const watchForTrips = (page: Page) =>
  page.evaluate(() => {
    const a = (window as any).__app;
    (window as any).__travelled = a.isTravelling === true;
    a.subscribe(() => void (a.isTravelling && ((window as any).__travelled = true)));
  });
const travelled = (page: Page) => page.evaluate(() => (window as any).__travelled as boolean);

test('from a flat map: it folds into a globe, crosses a dark sky to Mars, and unfolds into the same map', async ({ page }) => {
  await onMap(page, 'robinson');
  await page.evaluate(() => (window as any).__app.setLive({ orientation: { lon: 40, lat: 10, tilt: 0 } }));
  await page.clock.runFor(32);
  const before = await state(page);
  expect(dark(await mapPixel(page, ...SKY))).toBe(false);
  await travel(page, 'mars');
  expect(await travelling(page)).toBe(true);
  // The map folds as the view pulls back and the page darkens: when the page is dark the Earth is small in the sky, and not yet a globe.
  await page.clock.runFor(DUSK + 32);
  expect(dark(await mapPixel(page, ...SKY))).toBe(true);
  const [folding] = await worlds(page);
  expect(folding!.width).toBeLessThan(500);
  expect(folding!.width / folding!.height).toBeGreaterThan(1.1);
  expect(await body(page)).toBe('earth');
  // Half way: small in the sky, the Earth, the Moon that is passed, and Mars, in that order and each at its true size beside the others. The map is Mars's from here.
  await page.clock.runFor(TRIP / 2 - DUSK - 32);
  expect(dark(await mapPixel(page, ...SKY))).toBe(true);
  const row = await worlds(page);
  expect(row).toHaveLength(3);
  expect(row[0]!.width).toBeLessThan(200);
  for (const each of row) expect(Math.abs(each.width - each.height)).toBeLessThanOrEqual(2);
  expect(Math.abs(row[1]!.width / row[0]!.width - BODIES.moon.radiusKm / BODIES.earth.radiusKm)).toBeLessThan(0.03);
  expect(Math.abs(row[2]!.width / row[0]!.width - BODIES.mars.radiusKm / BODIES.earth.radiusKm)).toBeLessThan(0.03);
  await page.clock.runFor(32);
  expect(await app(page, '[app.isTravelling, app.body]')).toEqual([true, 'mars']);
  // Mars unfolds as the view closes in on it: with the page still dark it is the last in the sky, larger than it was, and no longer a globe.
  await page.clock.runFor(TRIP / 2 - DUSK - 64);
  expect(dark(await mapPixel(page, ...SKY))).toBe(true);
  const unfolding = (await worlds(page)).at(-1)!;
  expect(unfolding.width).toBeGreaterThan(row[2]!.width);
  expect(unfolding.width / unfolding.height).toBeGreaterThan(1.1);
  expect(await travelling(page)).toBe(true);
  await page.clock.runFor(DUSK + 32 + 50);
  expect(await app(page, '[app.isTravelling, app.body]')).toEqual([false, 'mars']);
  expect(await state(page)).toEqual(before);
  expect(rust(await middle(page))).toBe(true);
  expect(dark(await mapPixel(page, ...SKY))).toBe(false);
});

test('from the globe there is no fold, and to the globe no unfolding', async ({ page }) => {
  await onMap(page, 'globe');
  const before = await state(page);
  await travel(page, 'mars');
  // The flight begins at once, and the page darkens as it does.
  await page.clock.runFor(DUSK + 32);
  expect(dark(await mapPixel(page, 5, 5))).toBe(true);
  expect(await worldsInSight(page)).toBeGreaterThan(0);
  await page.clock.runFor(ACROSS - DUSK - 32 - 100);
  expect(await travelling(page)).toBe(true);
  await page.clock.runFor(100 + 50);
  expect(await app(page, '[app.isTravelling, app.body]')).toEqual([false, 'mars']);
  expect(await state(page)).toEqual(before);
  expect(dark(await mapPixel(page, 5, 5))).toBe(false);
  expect(rust(await middle(page))).toBe(true);
});

test('from an interrupted map, and zoomed in: it arrives whole, on the same map', async ({ page }) => {
  await onMap(page, 'goode');
  await page.evaluate(() => (window as any).__app.setView({ zoom: 4, panX: 0, panY: 0 }));
  await page.clock.runFor(32);
  const before = await state(page);
  expect(before.defId).toBe(stop('goode').defId);
  await travel(page, 'mars');
  await page.clock.runFor(TRIP + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.view.zoom]')).toEqual([false, 'mars', 1]);
  expect(await state(page)).toEqual(before);
});

test('a key ends the trip at once, on the new world, and does nothing else', async ({ page }) => {
  await onMap(page, 'robinson');
  const before = await state(page);
  await travel(page, 'mars');
  await page.clock.runFor(500);
  expect(await app(page, '[app.isTravelling, app.body]')).toEqual([true, 'earth']);
  // T switches the indicatrices on and off, at any other time.
  await page.keyboard.press('T');
  expect(await app(page, '[app.isTravelling, app.body, app.layers.on.tissot]')).toEqual([false, 'mars', false]);
  expect(await state(page)).toEqual(before);
  await page.clock.runFor(32);
  expect(rust(await middle(page))).toBe(true);
  expect(dark(await mapPixel(page, ...SKY))).toBe(false);
  // And the key works again when the trip is over.
  await page.keyboard.press('T');
  expect(await app(page, 'app.layers.on.tissot')).toBe(true);
});

test('a click ends it too, and draws nothing', async ({ page }) => {
  await onMap(page, 'robinson');
  await page.evaluate(() => (window as any).__drawing.setTool('line'));
  await travel(page, 'mars');
  await page.clock.runFor(TRIP / 2 + 500);
  expect(await travelling(page)).toBe(true);
  const box = (await page.locator('#map').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await app(page, '[app.isTravelling, app.body]')).toEqual([false, 'mars']);
  expect(await page.evaluate(() => [(window as any).__drawing.draft, (window as any).__drawing.shapes.length])).toEqual([null, 0]);
  // The next click is the map's again.
  await page.clock.runFor(32);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await page.evaluate(() => (window as any).__drawing.draft !== null)).toBe(true);
});

test('ended before the world has come, the map is the Earth\'s as it was, and Mars\'s when it comes', async ({ page }) => {
  // Mars's file is held back until it is let go.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/bodies\/mars/, async (route) => {
    await held;
    await route.continue();
  });
  await openPaused(page);
  await pick(page, 'robinson');
  await page.clock.runFor(1500);
  const before = await state(page);
  const sea = await middle(page);
  await travel(page, 'mars');
  // Half way and the world not come: the view waits there, on the dark page, with the Earth a globe, and the Moon and Mars plain ground.
  await page.clock.runFor(TRIP / 2 + 1000);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, 'earth', 'mars']);
  expect(dark(await mapPixel(page, ...SKY))).toBe(true);
  const waiting = await worlds(page);
  expect(waiting).toHaveLength(3);
  // Still there a second later: nothing has moved.
  await page.clock.runFor(1000);
  expect(await worlds(page)).toEqual(waiting);
  await page.evaluate(() => (window as any).__app.endTrip());
  await page.clock.runFor(32);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'mars']);
  expect(await state(page)).toEqual(before);
  expect(await middle(page)).toEqual(sea);
  await watchForTrips(page);
  release();
  await expect.poll(() => body(page)).toBe('mars');
  await page.clock.runFor(32);
  expect(await travelled(page)).toBe(false);
  expect(await state(page)).toEqual(before);
  expect(rust(await middle(page))).toBe(true);
});

test('a world that does not come ends the trip on the Earth as it was, and says so', async ({ page }) => {
  await page.route(/bodies\/mars/, (route) => route.abort());
  await openPaused(page);
  await pick(page, 'robinson');
  await page.clock.runFor(1500);
  const before = await state(page);
  await travel(page, 'mars');
  await expect.poll(() => app(page, 'app.bodyNotice')).toBe('Mars could not be fetched');
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'earth']);
  expect(await state(page)).toEqual(before);
  await page.clock.runFor(32);
  expect(dark(await mapPixel(page, ...SKY))).toBe(false);
  await expect(page.locator('[data-world="earth"] input')).toBeChecked();
});

test('with less motion asked for there is no trip', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await onMap(page, 'robinson');
  const before = await state(page);
  await watchForTrips(page);
  await travel(page, 'mars');
  await expect.poll(() => body(page)).toBe('mars');
  expect(await travelled(page)).toBe(false);
  expect(await state(page)).toEqual(before);
});

test('nothing can be changed during the trip, and nothing exported', async ({ page }) => {
  await onMap(page, 'robinson');
  const before = await state(page);
  expect(await app(page, 'app.snapshot() !== null')).toBe(true);
  await travel(page, 'mars');
  await page.clock.runFor(300);
  const view = await app(page, 'app.view');
  await page.evaluate((mercator) => {
    const a = (window as any).__app;
    a.select(mercator);
    a.setLive({ orientation: { lon: 90, lat: 0, tilt: 0 } });
    a.setAnimated({ orientation: { lon: -90, lat: 0, tilt: 0 } });
    a.zoomBy(2);
    a.setView({ zoom: 3, panX: 10, panY: 10 });
  }, stop('mercator'));
  await page.clock.runFor(100);
  expect(await state(page)).toEqual(before);
  expect(await app(page, 'app.view')).toEqual(view);
  expect(await app(page, '[app.isTravelling, app.snapshot(), app.selected.id]')).toEqual([true, null, 'robinson']);
  // Nor half way, nor as the other world unfolds.
  await page.clock.runFor(TRIP / 2 - 400);
  expect(await app(page, 'app.snapshot()')).toBeNull();
  await page.clock.runFor(TRIP / 2 - 300);
  await page.evaluate(() => (window as any).__app.zoomBy(2));
  expect(await app(page, '[app.isTravelling, app.body, app.snapshot()]')).toEqual([true, 'mars', null]);
  await page.clock.runFor(300 + 50);
  expect(await app(page, '[app.isTravelling, app.snapshot() !== null, app.view.zoom]')).toEqual([false, true, 1]);
  expect(await state(page)).toEqual(before);
});

// Review Focus 1
test('Mars and then the Earth again at once: the map ends on the Earth, with no trip left running', async ({ page }) => {
  await onMap(page, 'robinson');
  const before = await state(page);
  await travel(page, 'mars');
  await page.clock.runFor(300);
  // Nothing begins again: the flight turns back from where it is, and the map, which had begun to fold, unfolds as the view closes in.
  await page.evaluate(() => (window as any).__app.setBody('earth'));
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, 'earth', 'earth']);
  // Back is half as long as across: as long as an unfolding.
  await page.clock.runFor(TRIP / 2 - 100);
  expect(await travelling(page)).toBe(true);
  await page.clock.runFor(100 + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'earth']);
  expect(await state(page)).toEqual(before);
  await expect(page.locator('[data-world="earth"] input')).toBeChecked();
  await page.clock.runFor(5000);
  expect(await app(page, '[app.isTravelling, app.body]')).toEqual([false, 'earth']);
});

test('Mars and then the Earth again before Mars has come: the map stays the Earth\'s, and Mars is not shown when it comes', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/bodies\/mars/, async (route) => {
    await held;
    await route.continue();
  });
  await openPaused(page);
  await pick(page, 'robinson');
  await page.clock.runFor(1500);
  const before = await state(page);
  await travel(page, 'mars');
  await page.clock.runFor(200);
  // The flight turns back to the Earth from where it is.
  await page.evaluate(() => (window as any).__app.setBody('earth'));
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, 'earth', 'earth']);
  await page.clock.runFor(TRIP / 2 + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'earth']);
  expect(await state(page)).toEqual(before);
  await watchForTrips(page);
  const done = page.waitForResponse(/bodies\/mars/);
  release();
  await done;
  await page.clock.runFor(200);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'earth']);
  expect(await travelled(page)).toBe(false);
  await expect(page.locator('[data-world="earth"] input')).toBeChecked();
});

test('Mars asked for twice is one trip', async ({ page }) => {
  await onMap(page, 'robinson');
  await travel(page, 'mars');
  await page.clock.runFor(700);
  await page.evaluate(() => (window as any).__app.setBody('mars'));
  expect(await app(page, '[app.isTravelling, app.body]')).toEqual([true, 'earth']);
  // It is over when the first asking's trip is, not 700 ms later.
  await page.clock.runFor(TRIP - 700 - 100);
  expect(await travelling(page)).toBe(true);
  await page.clock.runFor(100 + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'mars', 'mars']);
});

// Review Focus 2
test('asked for in the middle of a morph, the trip unfolds into the map that was being gone to', async ({ page }) => {
  await onMap(page, 'robinson');
  await pick(page, 'mercator');
  await page.clock.runFor(300);
  // The state is the map the morph is going to.
  const going = await state(page);
  expect(going.defId).toBe(stop('mercator').defId);
  await travel(page, 'mars');
  expect(await travelling(page)).toBe(true);
  await page.clock.runFor(TRIP + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.isMorphing]')).toEqual([false, 'mars', false]);
  expect(await state(page)).toEqual(going);
  await expect(page.locator('[data-stop="mercator"]')).toHaveAttribute('aria-current', 'true');
});

test('asked for in the middle of a slide, the trip unfolds into the map the slide was going to', async ({ page }) => {
  await onMap(page, 'robinson');
  const start = await state(page);
  await page.evaluate(() => (window as any).__app.setAnimated({ orientation: { lon: 80, lat: 0, tilt: 0 } }));
  await page.clock.runFor(300);
  const between = (await state(page)).orientation.lon;
  expect(between).toBeGreaterThan(0);
  expect(between).toBeLessThan(80);
  await travel(page, 'mars');
  await page.clock.runFor(TRIP + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.isSliding]')).toEqual([false, 'mars', false]);
  expect(await state(page)).toEqual({ ...start, orientation: { lon: 80, lat: 0, tilt: 0 } } satisfies ProjectionState);
});

// Review Focus 3
test('the window made smaller half way across: the worlds are round still, and the map fits on arrival', async ({ page }) => {
  await onMap(page, 'robinson');
  await travel(page, 'mars');
  await page.clock.runFor(TRIP / 2);
  expect(await worldsInSight(page)).toBe(3);
  await page.setViewportSize({ width: 900, height: 420 });
  await expect.poll(() => app(page, 'app.viewport.width')).toBe(640);
  await page.clock.runFor(16);
  const seen = await worlds(page);
  expect(seen).toHaveLength(3);
  for (const each of seen) expect(Math.abs(each.width - each.height)).toBeLessThanOrEqual(2);
  // The two it flies between, one to each side of the middle of the new window.
  expect(seen[0]!.x + seen[0]!.width).toBeLessThan(320);
  expect(seen[2]!.x).toBeGreaterThan(320);
  await page.clock.runFor(TRIP / 2 + 50);
  expect(await app(page, '[app.isTravelling, app.body]')).toEqual([false, 'mars']);
  // The map's outline is inside the canvas, with its margin.
  const outline = await page.evaluate(() => {
    const a = (window as any).__app;
    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const piece of a.scene.layers.ocean) {
      for (let i = 0; i < piece.src.length; i += 2) {
        [minX, maxX] = [Math.min(minX, piece.src[i]), Math.max(maxX, piece.src[i])];
        [minY, maxY] = [Math.min(minY, piece.src[i + 1]), Math.max(maxY, piece.src[i + 1])];
      }
    }
    return { minX, minY, maxX, maxY, ...a.viewport };
  });
  expect(outline.minX).toBeGreaterThan(0);
  expect(outline.minY).toBeGreaterThan(0);
  expect(outline.maxX).toBeLessThan(outline.width);
  expect(outline.maxY).toBeLessThan(outline.height);
  // And as wide as the new window lets it be.
  expect(outline.maxX - outline.minX).toBeGreaterThan(0.9 * outline.width);
});

// From the review of the whole branch: the choice of world is how another is asked for, and it is not out of reach during a trip.
test('another world chosen by its radio during a trip is asked for: the flight turns to it from where it is', async ({ page }) => {
  await onMap(page, 'robinson');
  const before = await state(page);
  await travel(page, 'mars');
  await page.clock.runFor(300);
  await travel(page, 'earth');
  // The map is the Earth's still, and the flight turns back to it.
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, 'earth', 'earth']);
  await expect(page.locator('[data-world="earth"] input')).toBeChecked();
  await page.clock.runFor(TRIP + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'earth']);
  expect(await state(page)).toEqual(before);
  await expect(page.locator('[data-world="earth"] input')).toBeChecked();
});

test('the Earth chosen again by its radio before Mars has come: the map and the choice are the Earth\'s, and stay so', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/bodies\/mars/, async (route) => {
    await held;
    await route.continue();
  });
  await openPaused(page);
  await pick(page, 'robinson');
  await page.clock.runFor(1500);
  await travel(page, 'mars');
  await page.clock.runFor(200);
  await travel(page, 'earth');
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, 'earth', 'earth']);
  await expect(page.locator('[data-world="earth"] input')).toBeChecked();
  await page.clock.runFor(TRIP / 2 + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'earth']);
  const done = page.waitForResponse(/bodies\/mars/);
  release();
  await done;
  await page.clock.runFor(200);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'earth']);
  await expect(page.locator('[data-world="earth"] input')).toBeChecked();
});

test('the arrow keys in the choice of world ask for another during a trip, and a press on the world travelled to ends the trip there', async ({ page }) => {
  await onMap(page, 'robinson');
  await fetched(page, 'moon');
  await travel(page, 'mars');
  await page.clock.runFor(300);
  // The radio that was pressed has the keys: an arrow chooses the world before it in the row, as it does at any other time.
  await page.keyboard.press('ArrowLeft');
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, 'earth', 'moon']);
  await page.clock.runFor(300);
  // A press on the world that is being travelled to is a press like any other: the trip ends at once, there.
  await page.locator('[data-world="moon"]').click();
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'moon', 'moon']);
  await expect(page.locator('[data-world="moon"] input')).toBeChecked();
});

/** Puts the map on a world with no trip, on the paused clock. */
async function onWorld(page: Page, id: string) {
  await page.evaluate((id) => (window as any).__app.setBody(id, { trip: false }), id);
  await expect.poll(() => body(page)).toBe(id);
  await page.clock.runFor(32);
}

// Review Focus 4
test('from Mars to Venus: it flies from one to the other, towards the Sun and past the Moon and the Earth, and arrives on the same map with nothing of Mars', async ({ page }) => {
  await onMap(page, 'robinson');
  await fetched(page, 'venus');
  await onWorld(page, 'mars');
  const before = await state(page);
  await travel(page, 'venus');
  await page.clock.runFor(TRIP / 2);
  // Venus, the Earth, the Moon and Mars, from the left: the row is outwards from the Sun, and this flight goes inwards.
  const row = await worlds(page);
  expect(row).toHaveLength(4);
  const across = await app<{ height: number }>(page, 'app.viewport');
  const groundOf = (world: { x: number; width: number }) => mapPixel(page, world.x + world.width / 2, across.height / 2);
  // The world that leaves, on the right, is Mars: the ground in its middle is one of Mars's colours, as the Earth's would not be.
  const ground = await groundOf(row[3]!);
  expect(BODIES.mars.bands!.colours.some((colour) => near(ground, rgb(colour))), `${ground}`).toBe(true);
  // The Moon has not been fetched, and nothing is fetched for a world that is passed: it is plain ground in the middle one of its colours, at its true size beside the Earth.
  // Read off the equator, where the graticule has a line; and loosely, as so small a picture blurs the graticule into the ground.
  const plain = await mapPixel(page, row[2]!.x + row[2]!.width / 2 + 3, across.height / 2 - row[2]!.width / 5);
  expect(near(plain, rgb(BODIES.moon.bands!.colours[3]!), 12), `${plain}`).toBe(true);
  expect(Math.abs(row[2]!.width / row[1]!.width - BODIES.moon.radiusKm / BODIES.earth.radiusKm)).toBeLessThan(0.03);
  expect(await page.evaluate(() => performance.getEntriesByType('resource').some((entry) => /moon-/.test(entry.name)))).toBe(false);
  await page.clock.runFor(TRIP / 2 + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'venus', 'venus']);
  expect(await state(page)).toEqual(before);
  // A little off the middle of the map, which is where the graticule's equator crosses its meridian: the ground there is one of Venus's colours, and none of Mars's is anywhere on it.
  const { width, height } = await app<{ width: number; height: number }>(page, 'app.viewport');
  const pixel = await mapPixel(page, width / 2 + 6, height / 2 + 6);
  expect(BODIES.venus.bands!.colours.some((colour) => near(pixel, rgb(colour)))).toBe(true);
  expect((await coloursOn(page)).filter((colour) => BODIES.mars.bands!.colours.includes(colour))).toEqual([]);
});

test('a flight turned to another world goes on from where it is, moving as it was: nothing jumps, and nothing begins again', async ({ page }) => {
  await onMap(page, 'robinson');
  await fetched(page, 'venus');
  const before = await state(page);
  await travel(page, 'mars');
  await page.clock.runFor(984);
  const [earlier] = await worlds(page);
  await page.clock.runFor(16);
  const [was] = await worlds(page);
  await travel(page, 'venus');
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, 'earth', 'venus']);
  await page.clock.runFor(16);
  // The Earth has moved on by what it moved in the frame before, and is as much smaller: the view was not put back, nor stopped.
  const [is] = await worlds(page);
  expect(Math.abs(is!.x - was!.x - (was!.x - earlier!.x))).toBeLessThanOrEqual(2);
  expect(Math.abs(is!.width - was!.width - (was!.width - earlier!.width))).toBeLessThanOrEqual(2);
  expect(was!.x).toBeLessThan(earlier!.x);
  // The page is as dark as it was.
  expect(dark(await mapPixel(page, ...SKY))).toBe(true);
  // It comes round towards the Sun: Venus, which was out of the picture to the left, is in it, and the map is the Earth's until half way to it.
  await page.clock.runFor(TRIP / 2 - 16 - 32);
  expect(await body(page)).toBe('earth');
  expect(await worldsInSight(page)).toBeGreaterThanOrEqual(2);
  await page.clock.runFor(TRIP / 2 + 32 + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'venus', 'venus']);
  expect(await state(page)).toEqual(before);
});

test('a flight turned back, or turned on after half way: the map unfolds, or folds again, from how it is', async ({ page }) => {
  await onMap(page, 'robinson');
  await fetched(page, 'venus');
  const before = await state(page);
  const shape = async () => { const [world] = await worlds(page); return world!.width / world!.height; };
  await travel(page, 'mars');
  // The page is dark, and the Earth is most of the way to a globe.
  await page.clock.runFor(800);
  const folded = await shape();
  expect(folded).toBeLessThan(1.5);
  await travel(page, 'earth');
  await page.clock.runFor(16);
  // It is as it was a frame ago, and from there it only unfolds.
  const turned = await shape();
  expect(Math.abs(turned - folded)).toBeLessThan(0.05);
  await page.clock.runFor(300);
  const later = await shape();
  expect(later).toBeGreaterThan(turned);
  await page.clock.runFor(300);
  expect(await shape()).toBeGreaterThan(later);
  await page.clock.runFor(TRIP / 2 - 616 + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'earth', 'earth']);
  expect(await state(page)).toEqual(before);
  // To Mars, and when Mars has begun to unfold, on to Venus: Mars, the last in the sky, folds again from how it is.
  await travel(page, 'mars');
  // As late as the page is still dark: it lightens over the last of the trip.
  await page.clock.runFor(TRIP - DUSK - 20);
  expect(await body(page)).toBe('mars');
  const mars = async () => { const world = (await worlds(page)).at(-1)!; return world.width / world.height; };
  const unfolded = await mars();
  expect(unfolded).toBeGreaterThan(1.1);
  await travel(page, 'venus');
  await page.clock.runFor(16);
  const again = await mars();
  expect(Math.abs(again - unfolded)).toBeLessThan(0.05);
  await page.clock.runFor(400);
  expect(await mars()).toBeLessThan(again);
  await page.clock.runFor(TRIP + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([false, 'venus', 'venus']);
  expect(await state(page)).toEqual(before);
});

// Review Focus 5
test('three more worlds asked for one after another by an arrow key: each press turns the flight to its world, and the map ends on the last', async ({ page }) => {
  await onMap(page, 'robinson');
  for (const id of ['moon', 'venus']) await fetched(page, id);
  const before = await state(page);
  await travel(page, 'mars');
  await page.clock.runFor(200);
  // As one press does: the map is the Earth's still, which it has not been half way from, and the flight turns to the world asked for.
  for (const [shown, wanted] of [['earth', 'moon'], ['earth', 'earth'], ['earth', 'venus']]) {
    await page.keyboard.press('ArrowLeft');
    expect(await app(page, '[app.isTravelling, app.body, app.wanted]')).toEqual([true, shown, wanted]);
    await page.clock.runFor(100);
  }
  await page.clock.runFor(TRIP + 50);
  expect(await app(page, '[app.isTravelling, app.body, app.wanted, app.bodyNotice]')).toEqual([false, 'venus', 'venus', null]);
  await expect(page.locator('[data-world="venus"] input')).toBeChecked();
  expect(await state(page)).toEqual(before);
});
