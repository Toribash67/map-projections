import type { Page } from '@playwright/test';
import { stops } from '../src/projections/catalog';
import type { ProjectionState } from '../src/projections/types';

export const stop = (id: string) => stops.find((s) => s.id === id)!;

export const open = async (page: Page) => {
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__app !== undefined);
};

/** Opens the app on a clock that only moves when told to, and leaves it paused. */
export const openPaused = async (page: Page) => {
  await page.clock.install({ time: 1000 });
  await page.goto('/');
  await page.waitForFunction(() => (window as any).__app !== undefined);
  await page.clock.pauseAt(60_000);
  await page.clock.runFor(32);
};

export const stopButton = (page: Page, id: string) => page.locator(`[data-stop="${id}"]`);
export const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
export const numberBox = (page: Page, name: string) => page.getByRole('textbox', { name: `${name}, value`, exact: true });
/** Waits for the map to be at rest: no morph and no slide under way. */
export const settle = (page: Page) => page.waitForFunction(() => !(window as any).__app.isMorphing && !(window as any).__app.isSliding);
export const isMorphing = (page: Page): Promise<boolean> => page.evaluate(() => (window as any).__app.isMorphing);
export const isSliding = (page: Page): Promise<boolean> => page.evaluate(() => (window as any).__app.isSliding);
export const state = (page: Page): Promise<ProjectionState> => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__app.state)));
export const isCurrent = (page: Page, selector: string) => page.locator(selector).getAttribute('aria-current').then((v) => v === 'true');

/** Opens the export view on the map at rest, and waits for its picture. */
export async function openExport(page: Page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await pictured(page);
}
/** Waits for the picture in the export view to be the one asked for. */
export const pictured = (page: Page) => page.waitForFunction(() => (window as any).__export.settled);

/** Clicks a named projection in the list. */
export const pick = (page: Page, id: string) => stopButton(page, id).click();

/** The name of the map on screen, as the heading of its parameters has it. */
export const mapName = (page: Page) => page.locator('#parameters h2');

/** Moves a slider the way the browser does: set a value and fire `input`. */
export const move = (page: Page, name: string, value: number) =>
  slider(page, name).evaluate((el: HTMLInputElement, v) => {
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);

/** Types into a slider's number box and confirms with Enter. */
export async function type(page: Page, name: string, text: string) {
  const box = numberBox(page, name);
  await box.fill(text);
  await box.press('Enter');
  // A typed value moves the map there by a slide. A morph under way ignores it, and is not waited for.
  await page.waitForFunction(() => !(window as any).__app.isSliding);
}

/** Asks for a world with no trip, and waits until it is shown and drawn. */
export const world = async (page: Page, id: string) => {
  await page.evaluate((id) => (window as any).__app.setBody(id, { trip: false }), id);
  await page.waitForFunction((id) => (window as any).__app.body === id && !(window as any).__app.isTravelling, id);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
};

/** Chooses a world by its radio, as a visitor does, and does not wait for it: with motion allowed, that is the start of a trip. */
export const travel = (page: Page, id: string) => page.locator(`[data-world="${id}"] input`).check();

export type Rgb = [number, number, number];
export const rgb = (colour: string): Rgb => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)) as Rgb;
export const near = (a: readonly number[], b: readonly number[], tolerance = 3) => b.every((v, i) => Math.abs(a[i]! - v) <= tolerance);

/** Every colour that a fair share of the map is painted in, as '#rrggbb'. */
export const coloursOn = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#map')!;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const counts = new Map<number, number>();
    for (let i = 0; i < data.length; i += 4) {
      const key = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts].filter(([, count]) => count >= 40).map(([key]) => `#${key.toString(16).padStart(6, '0')}`);
  });
