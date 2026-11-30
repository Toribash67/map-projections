/**
 * The flight between two worlds, as numbers: where the view is at each moment, and the stars. What draws it is in the app. The
 * worlds are in a row, in the order they are listed in, each at its true size beside the others: the view pulls back from the world
 * it leaves, goes along the row past the worlds between, and closes in on the other. How far apart they are is made up: at their
 * true distances no two would be in one picture.
 *
 * A flight need not begin on a world: one that is left for another world part of the way goes on from where its view was, moving as
 * it was.
 */

/** How long (ms) the view takes from one world to the other, where the map neither folds nor unfolds on the way. */
export const ACROSS = 2200;
/** How long (ms) the page takes to darken to space as a trip begins, and to come back as it ends. */
export const DUSK = 600;
/** How far apart neighbours in the row are at the least, from the ground of one to the ground of the next, in radii of the largest world. */
export const GAP = 3;
/** How far the nearest stars move across the picture, as a share of its width, for each radius of the largest world that the view goes along the row. */
export const DRIFT = 0.05;
/** The colour of space. */
export const SPACE = '#0b1020';

// How many times smaller than at rest the two worlds are half way, at the least: by their mean, as one may be much the larger.
const PULL_BACK = 5;
// How much of the picture's width the stretch that is flown takes half way, at the most: a longer flight pulls back further, so that both its ends are in the picture.
const FIT = 0.8;
// How many moments of a flight are looked at to tell which worlds are ever in the picture.
const LOOKS = 64;
// How far to each side of a moment (as a share of the flight) the view is read to tell how it is moving.
const NUDGE = 1e-4;

/** A globe at rest in the picture, in pixels: its middle and its radius. */
type Rest = { cx: number; cy: number; r: number };

/**
 * A view of the row and how it is moving: looking at `x` along it, with a world of radius `size` as large as a globe at rest;
 * `vx` and `vsize` are how fast `x` and the logarithm of `size` change, for each whole flight.
 */
export interface Moving {
  x: number;
  size: number;
  vx: number;
  vsize: number;
}

/** A flight along the row of worlds, for one window. */
export interface Path {
  /** Each world of the row: its middle along the row and its radius, in radii of the largest. */
  row: readonly { x: number; r: number }[];
  /** The view it begins with. */
  from: Moving;
  /** Which world is arrived at. */
  to: number;
  /** How many times further back the view is half way than it would be were it only to go from its first size to its last. */
  pull: number;
}

/**
 * The flight to a world of a row, in a picture `width` wide where a globe at rest is at `rest`. `radii` are the worlds' true radii,
 * in any one unit, in the order of the row. It begins on the world `from`, at rest, or with the view `from` of a flight that is
 * left. Neighbours are far enough apart that from a world at rest, as large as the window has it, no other is in the picture.
 */
export function pathOf(radii: readonly number[], from: number | Moving, to: number, width: number, rest: Rest): Path {
  const largest = Math.max(...radii);
  // How far the picture reaches from the middle of a globe at rest, in its radii. A neighbour's ground is at least 1 + gap of them away.
  const gap = Math.max(GAP, Math.max(rest.cx, width - rest.cx) / rest.r);
  const row: { x: number; r: number }[] = [];
  for (const [i, radius] of radii.entries()) {
    const r = radius / largest;
    row.push({ x: i === 0 ? 0 : row[i - 1]!.x + row[i - 1]!.r + gap + r, r });
  }
  const first: Moving = typeof from === 'number' ? { x: row[from]!.x, size: row[from]!.r, vx: 0, vsize: 0 } : from;
  const last = row[to]!;
  // The world it sets off from, or is nearest as it sets off.
  const near = row.reduce((best, world) => (Math.abs(world.x - first.x) < Math.abs(best.x - first.x) ? world : best));
  // Half way, the size it would have with no pulling back: the mean of its first and last, moved by how it was moving.
  const middle = Math.exp((Math.log(first.size) + Math.log(last.r)) / 2 + first.vsize / 8);
  const stretch = Math.abs(last.x - first.x) + near.r + last.r;
  // Far enough back for the stretch to fit; and on the way to another world, far enough for both to be small. Back to the world it
  // has hardly left, it does not pull back to come in again.
  const least = Math.max(near === last ? 0 : PULL_BACK * Math.sqrt(near.r * last.r), stretch / (FIT * (width / rest.r)));
  // A flight that is left when it is already far back pulls back no further than it needs.
  return { row, from: first, to, pull: Math.max(1, least / middle) };
}

/**
 * Where the view is `u` of the way across, 0 to 1: looking at `x` along the row, with a world of radius 1 there `scale` times as
 * large as a globe at rest. It sets off moving as its first view was, which for a world at rest is not at all, comes to rest on
 * the other world, which is then as large as a globe at rest, and is furthest back half way.
 */
export function across(path: Path, u: number): { x: number; scale: number } {
  const [{ from }, last] = [path, path.row[path.to]!];
  // A cubic from one place to another that begins as fast as it is told and ends still.
  const [stay, push, go] = [2 * u ** 3 - 3 * u ** 2 + 1, u ** 3 - 2 * u ** 2 + u, 3 * u ** 2 - 2 * u ** 3];
  const size = Math.exp(stay * Math.log(from.size) + push * from.vsize + go * Math.log(last.r)) * (1 + (path.pull - 1) * Math.sin(Math.PI * u) ** 2);
  return { x: stay * from.x + push * from.vx + go * last.x, scale: 1 / size };
}

/**
 * The view `u` of the way across and how it is moving, for a flight that begins there: `per` is how long that flight is, as a
 * share of this one, and 0 for a view that is held still.
 */
export function viewAt(path: Path, u: number, per = 1): Moving {
  const [before, after] = [Math.max(0, u - NUDGE), Math.min(1, u + NUDGE)];
  const [a, now, b] = [across(path, before), across(path, u), across(path, after)];
  return { x: now.x, size: 1 / now.scale, vx: (per * (b.x - a.x)) / (after - before), vsize: (per * Math.log(a.scale / b.scale)) / (after - before) };
}

/** Where a world of the row is drawn `u` of the way across: its middle and radius, for a globe at rest at `rest`. */
export function placed(path: Path, which: number, u: number, rest: Rest): { x: number; y: number; r: number } {
  const { x, scale } = across(path, u);
  const world = path.row[which]!;
  return { x: rest.cx + (world.x - x) * scale * rest.r, y: rest.cy, r: world.r * scale * rest.r };
}

/** Which worlds of the row are in the picture at any moment of a flight: the one arrived at, and those it passes or that come into the picture as the view pulls back. */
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
