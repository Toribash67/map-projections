import { easeInOutCubic } from '../morph/controller';

/**
 * The flight between two worlds, as numbers: where the view is at each moment, how dark the page is, and the stars. What draws it
 * is in the app. It is the mock-up the owner chose: the view pulls back until the world it leaves is small, crosses to the other,
 * which is as small, and closes in on it.
 */

/** How long (ms) the view takes from one world to the other. */
export const ACROSS = 2200;
/** How far apart the two worlds are, in radii of a globe. They are shown as large as each other, and not at their true sizes or distance. */
export const APART = 14;
/** The colour of space. */
export const SPACE = '#0b1020';

// How much smaller than a globe at rest the worlds are half way, less one: at 12.5 both are in the picture, with sky between them.
const PULL_BACK = 12.5;
// How far the stars move across the picture in a flight, as a share of its width, for the nearest of them.
const DRIFT = 0.4;

/**
 * Where the view is `u` of the way across, 0 to 1: looking at `x`, in radii from the world that is left; `zoom` times as large as a
 * globe at rest; the stars moved `drift` of the picture's width. It moves on as a morph does, slowly at each end, and is smallest
 * half way.
 */
export function across(u: number): { x: number; zoom: number; drift: number } {
  const e = easeInOutCubic(u);
  return { x: APART * e, zoom: 1 / (1 + PULL_BACK * Math.sin(Math.PI * u) ** 2), drift: DRIFT * e };
}

/**
 * How dark the page is, 0 to 1, at `t` of a fold (the morph's own eased progress): light for its first half, and dark at its end.
 * An unfolding is a fold run backwards.
 */
export const darkAt = (t: number): number => Math.min(1, Math.max(0, (t - 0.5) / 0.5));

/**
 * Where a world is drawn `u` of the way across: its middle and radius, for a globe at rest at (cx, cy) of radius r. `which` is 0
 * for the world that is left and 1 for the one arrived at.
 */
export function placed(which: 0 | 1, u: number, at: { cx: number; cy: number; r: number }): { x: number; y: number; r: number } {
  const { x, zoom } = across(u);
  return { x: at.cx + (which * APART - x) * at.r * zoom, y: at.cy, r: at.r * zoom };
}

const STAR_COUNT = 170;
const SEED = 20261129;

/** The stars: the same every time, each with a place in the picture from 0 to 1, how near it is (1 the nearest, which moves the most), and its size in pixels. */
export const STARS: readonly { x: number; y: number; depth: number; size: number }[] = (() => {
  // Mulberry32: small, quick, and the same numbers from the same seed everywhere.
  let s = SEED >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: STAR_COUNT }, () => {
    const [x, y, near] = [next(), next(), next()];
    // Most are far, faint and small: a few are near.
    const depth = 0.15 + 0.85 * near * near;
    return { x, y, depth, size: 0.5 + 1.1 * depth };
  });
})();
