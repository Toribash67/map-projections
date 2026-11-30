import { easeInOutCubic } from '../morph/controller';

/**
 * The flight between two worlds, as numbers: where the view is at each moment, how dark the page is, and the stars. What draws it
 * is in the app. The worlds are in a row, in the order they are listed in, each at its true size beside the others: the view pulls
 * back from the world it leaves, goes along the row past the worlds between, and closes in on the other. How far apart they are is
 * made up: at their true distances no two would be in one picture.
 */

/** How long (ms) the view takes from one world to the other. */
export const ACROSS = 2200;
/** How far apart neighbours in the row are at the least, from the ground of one to the ground of the next, in radii of the largest world. */
export const GAP = 3;
/** The colour of space. */
export const SPACE = '#0b1020';

// How many times smaller than at rest the two worlds are half way, at the least: by their mean, as one may be much the larger.
const PULL_BACK = 5;
// How much of the picture's width the stretch that is flown takes half way, at the most: a longer flight pulls back further, so that both its ends are in the picture.
const FIT = 0.8;
// How far the stars move across the picture in a flight, as a share of its width, for the nearest of them.
const DRIFT = 0.4;
// How many moments of a flight are looked at to tell which worlds are ever in the picture.
const LOOKS = 64;

/** A globe at rest in the picture, in pixels: its middle and its radius. */
type Rest = { cx: number; cy: number; r: number };

/** A flight along the row of worlds, for one window. */
export interface Path {
  /** Each world of the row: its middle along the row and its radius, in radii of the largest. */
  row: readonly { x: number; r: number }[];
  /** Which of them is left, and which is arrived at. */
  from: number;
  to: number;
  /** How many times smaller than at rest the two worlds are half way, by their mean. */
  pull: number;
}

/**
 * The flight from one world of a row to another, in a picture `width` wide where a globe at rest is at `rest`. `radii` are the
 * worlds' true radii, in any one unit, in the order of the row. Neighbours are far enough apart that from a world at rest, as large
 * as the window has it, no other is in the picture.
 */
export function pathOf(radii: readonly number[], from: number, to: number, width: number, rest: Rest): Path {
  const largest = Math.max(...radii);
  // How far the picture reaches from the middle of a globe at rest, in its radii. A neighbour's ground is at least 1 + gap of them away.
  const gap = Math.max(GAP, Math.max(rest.cx, width - rest.cx) / rest.r);
  const row: { x: number; r: number }[] = [];
  for (const [i, radius] of radii.entries()) {
    const r = radius / largest;
    row.push({ x: i === 0 ? 0 : row[i - 1]!.x + row[i - 1]!.r + gap + r, r });
  }
  const [a, b] = [row[from]!, row[to]!];
  const mean = Math.sqrt(a.r * b.r);
  const stretch = Math.abs(b.x - a.x) + a.r + b.r;
  return { row, from, to, pull: Math.max(PULL_BACK, stretch / (FIT * (width / rest.r) * mean)) };
}

/**
 * Where the view is `u` of the way across, 0 to 1: looking at `x` along the row; a world of radius 1 there `scale` times as large as
 * a globe at rest; the stars moved `drift` of the picture's width, the way the worlds seem to. It moves on as a morph does, slowly
 * at each end, and is smallest half way. At each end the world that is there is as large as a globe at rest.
 */
export function across(path: Path, u: number): { x: number; scale: number; drift: number } {
  const e = easeInOutCubic(u);
  const [a, b] = [path.row[path.from]!, path.row[path.to]!];
  // The radius that is as large as a globe at rest, were the view not pulled back: it goes from one world's to the other's by ratio.
  const size = a.r ** (1 - e) * b.r ** e;
  return { x: a.x + (b.x - a.x) * e, scale: 1 / (size * (1 + (path.pull - 1) * Math.sin(Math.PI * u) ** 2)), drift: drifted(path.from, path.to) * e };
}

/** How far the stars have moved when a flight is over, where they stay as the other world unfolds: to the left on a flight to the right. */
export const drifted = (from: number, to: number): number => DRIFT * Math.sign(to - from);

/**
 * How dark the page is, 0 to 1, at `t` of a fold (the morph's own eased progress): light for its first half, and dark at its end.
 * An unfolding is a fold run backwards.
 */
export const darkAt = (t: number): number => Math.min(1, Math.max(0, (t - 0.5) / 0.5));

/** Where a world of the row is drawn `u` of the way across: its middle and radius, for a globe at rest at `rest`. */
export function placed(path: Path, which: number, u: number, rest: Rest): { x: number; y: number; r: number } {
  const { x, scale } = across(path, u);
  const world = path.row[which]!;
  return { x: rest.cx + (world.x - x) * scale * rest.r, y: rest.cy, r: world.r * scale * rest.r };
}

/** Which worlds of the row are in the picture at any moment of a flight: the two it is between, and those it passes or that come into the picture as the view pulls back. */
export function sighted(path: Path, width: number, rest: Rest): boolean[] {
  return path.row.map((_, which) => {
    for (let look = 0; look <= LOOKS; look++) {
      const at = placed(path, which, look / LOOKS, rest);
      if (at.x + at.r > 0 && at.x - at.r < width) return true;
    }
    return false;
  });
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
