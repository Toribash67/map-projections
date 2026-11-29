import type { CompiledProjection, LonLat } from '../projections/types';
import { projectFrame, regions, type Region, type ScreenTransform, type Viewport } from '../screen/screen';
import { TILE } from './pyramid';

/**
 * The globe as triangles laid on a picture of a map, by which a picture of the Earth is warped to the map. A corner knows where it
 * is on the picture and where it is on the globe; between corners both go evenly, which is true to the map to within a tolerance.
 * The corners are placed by the very projection that places the coast, so that the picture lies under the coast.
 */
export interface Mesh {
  /** Each corner on the picture: x, y. */
  positions: Float32Array;
  /** Each corner on the globe, as a unit vector: x to 0°N 0°E, y to 0°N 90°E, z to the north pole. */
  globe: Float32Array;
  /** Each triangle as three corners, by number. */
  triangles: Uint32Array;
  /**
   * For each triangle, how many pixels of the picture a degree takes there, where it takes most: a degree of the sheet of longitude
   * and latitude that the Earth's picture is kept on, as it is that sheet's pixels the picture's are drawn from.
   */
  density: Float32Array;
}

/** How far, in pixels, the middle of a triangle's side may be from where the map really puts it. */
export const TOLERANCE = 0.25;

const rad = Math.PI / 180;
type Pair = [number, number];
type Vec = [number, number, number];

// The cells a region starts as, in degrees, and how many of the smallest a cell may be halved to are along its side: the smallest
// is a five-hundredth of a degree. Only hard by a point that a map draws as a ring, or as a line, is any cell so small.
const ROOT = 2;
const FINE = 1024;
// A cell that the edge of the map runs through is halved to an eighth of a degree at least, and then cut along the edge.
const RIM = FINE / 16;
// A cell that cannot be halved again, and is still this many pixels from true, is left out: a gap too small to see is better than a
// triangle that lies across the map.
const WILD = 1;
// More cells than this and the mesh is given up: a mesh has to end, and one that ended short would leave holes in the picture.
const MOST = 1_500_000;

/** A map bends too much, at the size of this picture, for a mesh of it to be made. */
export class MeshTooFine extends Error {
  constructor() {
    super('The map is too finely bent for a picture of the Earth at this size');
    this.name = 'MeshTooFine';
  }
}
// Of the picture's area, the share that is left out as the very worst when saying how much finer than its source a picture is.
const WORST = 0.002;

const unit = (lon: number, lat: number): Vec => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];

/** What is gathered of every corner while a mesh is made. A corner that the map does not show has no place on the picture. */
class Corners {
  xy: number[] = [];
  globe: number[] = [];
  frame: number[] = [];
  on: boolean[] = [];
  add(frame: LonLat, at: Pair | null, globe: Vec): number {
    this.frame.push(frame[0], frame[1]);
    this.xy.push(at ? at[0] : NaN, at ? at[1] : NaN);
    this.globe.push(globe[0], globe[1], globe[2]);
    this.on.push(at !== null);
    return this.on.length - 1;
  }
}

/** A cell that is drawn. One that the rim of the map runs through has what is left of it on the map's side: its corners, in order. */
type Leaf = { ix: number; iy: number; size: number; kept?: number[] };

/**
 * The mesh of a map on a picture. Each region the map draws in one piece (the whole frame, or a lobe of an interrupted map) is laid
 * out in cells of two degrees, and a cell is halved, and its quarters again, until the map is straight across it to within the
 * tolerance. So the mesh is fine where the map bends and coarse where it does not. A corner that comes to lie in the middle of a
 * larger neighbour's side is put on that side, so that no gap opens between the two. Where the map ends inside a cell, at the rim of
 * what it cannot show, the cell is cut along the rim.
 *
 * `picture` is how large the picture is, where the map is larger than it: a picture of a view zoomed in shows a small part of the
 * map, and at the picture's scale the rest of the map is a mesh of millions of cells that are never seen. A cell that lies off the
 * picture is left out, and is not halved. Without it the mesh is of the whole map. Throws `MeshTooFine` where even so it would have
 * more cells than a mesh can.
 */
export function buildMesh({ compiled: c, screen: s }: { compiled: CompiledProjection; screen: ScreenTransform }, tolerance = TOLERANCE, picture?: Viewport): Mesh {
  // The frame is the globe turned: where its three axes point says where any point of it is.
  const axes = ([[0, 0], [90, 0], [0, 90]] as LonLat[]).map((p) => unit(...c.fromFrame(p)));
  const toGlobe = (f: Vec): Vec => [0, 1, 2].map((k) => f[0] * axes[0]![k]! + f[1] * axes[1]![k]! + f[2] * axes[2]![k]!) as Vec;
  // What the map cannot show: within a cap that is no ordinary point of it. The far side of a globe is one.
  const caps = c.caps.filter((cap) => !cap.regular).map((cap) => ({ centre: unit(...cap.frameCenter), cos: Math.cos(cap.radius * rad) }));

  const corners = new Corners();
  const triangles: number[] = [];
  let cells = 0;
  /**
   * Whether places on the picture, which are of one cell, are all so far off it that the cell is too: the box round them, widened
   * by `share` of its own size and two pixels more, since a cell that bends reaches a little past the places it was tried at.
   */
  const offPicture = (places: (Pair | null)[], share: number): boolean => {
    if (!picture) return false;
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const at of places) if (at) [left, right, top, bottom] = [Math.min(left, at[0]), Math.max(right, at[0]), Math.min(top, at[1]), Math.max(bottom, at[1])];
    const margin = share * Math.max(right - left, bottom - top) + 2;
    return right + margin < 0 || left - margin > picture.width || bottom + margin < 0 || top - margin > picture.height;
  };
  for (const region of regions(c)) meshRegion(region);

  function meshRegion(r: Region): void {
    const cols = Math.max(1, Math.ceil((r.lonMax - r.lonMin) / ROOT - 1e-9));
    const rows = Math.max(1, Math.ceil((r.latMax - r.latMin) / ROOT - 1e-9));
    const [nx, ny] = [cols * FINE, rows * FINE];
    const lonOf = (ix: number) => (ix >= nx ? r.lonMax : r.lonMin + ((r.lonMax - r.lonMin) * ix) / nx);
    const latOf = (iy: number) => (iy >= ny ? r.latMax : r.latMin + ((r.latMax - r.latMin) * iy) / ny);

    /** Where the map puts a point of the frame, or null where it does not show it. */
    const place = (lon: number, lat: number, f: Vec = unit(lon, lat)): Pair | null => {
      for (const cap of caps) if (f[0] * cap.centre[0] + f[1] * cap.centre[1] + f[2] * cap.centre[2] > cap.cos) return null;
      const at = projectFrame(c, s, [lon, lat], r.lobe);
      return Number.isFinite(at[0]) && Number.isFinite(at[1]) ? at : null;
    };
    const add = (lon: number, lat: number): number => {
      const f = unit(lon, lat);
      return corners.add([lon, lat], place(lon, lat, f), toGlobe(f));
    };
    const ids = new Map<number, number>();
    const corner = (ix: number, iy: number): number => {
      const key = iy * (nx + 1) + ix;
      let id = ids.get(key);
      if (id === undefined) ids.set(key, (id = add(lonOf(ix), latOf(iy))));
      return id;
    };
    const xy = (id: number): Pair => [corners.xy[2 * id]!, corners.xy[2 * id + 1]!];
    const off = (at: Pair | null, a: number, b: number): number => {
      if (!at) return Infinity;
      const [p, q] = [xy(a), xy(b)];
      return Math.hypot(at[0] - (p[0] + q[0]) / 2, at[1] - (p[1] + q[1]) / 2);
    };

    // Where a side of a cell crosses the rim: the last point of it that the map shows, the same for both cells that have the side.
    const crossings = new Map<string, number>();
    const crossing = (shown: number, hidden: number): number => {
      const key = shown < hidden ? `${shown} ${hidden}` : `${hidden} ${shown}`;
      let id = crossings.get(key);
      if (id !== undefined) return id;
      const at = (t: number): LonLat => [0, 1].map((k) => corners.frame[2 * shown + k]! + t * (corners.frame[2 * hidden + k]! - corners.frame[2 * shown + k]!)) as LonLat;
      let [lo, hi] = [0, 1];
      for (let i = 0; i < 40; i++) {
        const t = (lo + hi) / 2;
        if (place(...at(t))) lo = t;
        else hi = t;
      }
      crossings.set(key, (id = add(...at(lo))));
      return id;
    };

    const leaves: Leaf[] = [];
    const cell = (ix: number, iy: number, size: number): void => {
      const [sw, se, ne, nw] = [corner(ix, iy), corner(ix + size, iy), corner(ix + size, iy + size), corner(ix, iy + size)];
      const h = size / 2;
      const [west, mid, east, south, middle, north] = [lonOf(ix), lonOf(ix + h), lonOf(ix + size), latOf(iy), latOf(iy + h), latOf(iy + size)];
      const sides = [place(mid, south), place(east, middle), place(mid, north), place(west, middle)];
      const centre = place(mid, middle);
      const shown = [sw, se, ne, nw].filter((id) => corners.on[id]).length + sides.filter((p) => p !== null).length + (centre ? 1 : 0);
      if (shown === 0) return;
      const quarter = () => {
        if (cells >= MOST) throw new MeshTooFine();
        for (const [dx, dy] of [[0, 0], [h, 0], [0, h], [h, h]]) cell(ix + dx!, iy + dy!, h);
      };
      const tried = [...[sw, se, ne, nw].map((id) => (corners.on[id] ? xy(id) : null)), ...sides, centre];
      if (shown < 9) {
        // With the rim in it, a cell may reach from the places it was tried at to the rim, wherever on the picture that is: only
        // one that was tried at several places, and is well off the picture at all of them, is taken to be off it.
        if (size > RIM) return shown >= 4 && offPicture(tried, 1) ? undefined : quarter();
        // What is left of the cell on the map's side of the rim, corner by corner, with a new corner wherever a side crosses the rim.
        const ring = [sw, se, ne, nw];
        const kept: number[] = [];
        const crossed = new Set<number>();
        ring.forEach((a, k) => {
          const b = ring[(k + 1) % 4]!;
          if (corners.on[a]) kept.push(a);
          if (corners.on[a] === corners.on[b]) return;
          const at = corners.on[a] ? crossing(a, b) : crossing(b, a);
          crossed.add(at);
          kept.push(at);
        });
        if (kept.length < 3 || offPicture(kept.map(xy), 0.5)) return;
        // Its sides, but those that run along the rim from one crossing to the next, are held to the tolerance like any other's.
        let miss = 0;
        kept.forEach((a, k) => {
          const b = kept[(k + 1) % kept.length]!;
          if (crossed.has(a) && crossed.has(b)) return;
          miss = Math.max(miss, off(place((corners.frame[2 * a]! + corners.frame[2 * b]!) / 2, (corners.frame[2 * a + 1]! + corners.frame[2 * b + 1]!) / 2), a, b));
        });
        if (miss > tolerance && size > 1) return quarter();
        if (miss <= WILD) {
          leaves.push({ ix, iy, size, kept });
          cells++;
        }
        return;
      }
      if (offPicture(tried, 0.5)) return;
      {
        // The cell is drawn as two triangles that share the side from its south-west to its north-east corner. Along that side the
        // globe goes evenly from the one corner to the other, which at a pole is not the middle of the cell's sheet.
        const [a, b] = [unit(west, south), unit(east, north)];
        const m: Vec = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
        const length = Math.hypot(...m);
        const lat = Math.asin(Math.max(-1, Math.min(1, m[2] / length))) / rad;
        let lon = Math.atan2(m[1], m[0]) / rad;
        if (Math.abs(lat) > 90 - 1e-7 || length < 1e-9) lon = mid;
        while (lon < west - 180) lon += 360;
        while (lon > east + 180) lon -= 360;
        const across = place(Math.min(east, Math.max(west, lon)), Math.min(north, Math.max(south, lat)));
        const miss = Math.max(off(sides[0]!, sw, se), off(sides[1]!, se, ne), off(sides[2]!, ne, nw), off(sides[3]!, nw, sw), off(across, sw, ne));
        if (miss > tolerance && size > 1) return quarter();
        if (miss > WILD) return;
      }
      leaves.push({ ix, iy, size });
      cells++;
    };
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) cell(col * FINE, row * FINE, FINE);

    // A corner in the middle of a larger cell's side is put on that side as the larger cell draws it: straight between its ends.
    // The larger cells first, as the ends of a side may themselves be put on the side of a cell that is larger still.
    const straighten = (ax: number, ay: number, bx: number, by: number): void => {
      if (Math.max(Math.abs(bx - ax), Math.abs(by - ay)) < 2) return;
      const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
      const m = ids.get(my * (nx + 1) + mx);
      if (m === undefined) return;
      const [a, b] = [corner(ax, ay), corner(bx, by)];
      if (corners.on[a] && corners.on[b] && corners.on[m]) {
        for (const k of [0, 1]) corners.xy[2 * m + k] = (corners.xy[2 * a + k]! + corners.xy[2 * b + k]!) / 2;
        const g = [0, 1, 2].map((k) => corners.globe[3 * a + k]! + corners.globe[3 * b + k]!);
        const length = Math.hypot(...g);
        if (length > 1e-9) for (const k of [0, 1, 2]) corners.globe[3 * m + k] = g[k]! / length;
      }
      straighten(ax, ay, mx, my);
      straighten(mx, my, bx, by);
    };
    leaves.sort((a, b) => b.size - a.size);
    for (const { ix, iy, size } of leaves) {
      straighten(ix, iy, ix + size, iy);
      straighten(ix + size, iy, ix + size, iy + size);
      straighten(ix, iy + size, ix + size, iy + size);
      straighten(ix, iy, ix, iy + size);
    }

    for (const { ix, iy, size, kept } of leaves) {
      if (kept) for (let k = 1; k + 1 < kept.length; k++) triangles.push(kept[0]!, kept[k]!, kept[k + 1]!);
      else {
        const ring = [corner(ix, iy), corner(ix + size, iy), corner(ix + size, iy + size), corner(ix, iy + size)];
        triangles.push(ring[0]!, ring[1]!, ring[2]!, ring[0]!, ring[2]!, ring[3]!);
      }
    }
  }

  // Only the corners that a triangle has, renumbered. A triangle with no area on the picture draws nothing, and is left out.
  const renumbered = new Map<number, number>();
  const positions: number[] = [];
  const globe: number[] = [];
  const kept: number[] = [];
  const density: number[] = [];
  const renumber = (id: number): number => {
    let now = renumbered.get(id);
    if (now === undefined) {
      renumbered.set(id, (now = positions.length / 2));
      positions.push(corners.xy[2 * id]!, corners.xy[2 * id + 1]!);
      globe.push(corners.globe[3 * id]!, corners.globe[3 * id + 1]!, corners.globe[3 * id + 2]!);
    }
    return now;
  };
  for (let t = 0; t < triangles.length; t += 3) {
    const ids = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
    const at = ids.map((id): Pair => [corners.xy[2 * id]!, corners.xy[2 * id + 1]!]);
    if (!(areaOf(at) > 1e-9)) continue;
    kept.push(...ids.map(renumber));
    density.push(densityOf(at, ids.map((id): Vec => [corners.globe[3 * id]!, corners.globe[3 * id + 1]!, corners.globe[3 * id + 2]!])));
  }
  return { positions: Float32Array.from(positions), globe: Float32Array.from(globe), triangles: Uint32Array.from(kept), density: Float32Array.from(density) };
}

const areaOf = ([a, b, c]: Pair[]): number => Math.abs((b![0] - a![0]) * (c![1] - a![1]) - (c![0] - a![0]) * (b![1] - a![1])) / 2;

/**
 * How many pixels of the picture a degree of the sheet takes on a triangle, in the direction it takes most. The sheet's degrees are
 * of longitude and latitude, each as long as the other: so toward a pole a degree of longitude is short on the globe, and the sheet
 * has as many pixels for it as anywhere.
 */
function densityOf(at: Pair[], globe: Vec[]): number {
  const lats = globe.map((g) => Math.asin(Math.max(-1, Math.min(1, g[2]))) / rad);
  const atPole = lats.map((lat) => Math.abs(lat) > 90 - 1e-6);
  const lons = globe.map((g) => Math.atan2(g[1], g[0]) / rad);
  // The longitudes as a run, not broken at the antimeridian: each within half a turn of the first that has one.
  const first = atPole.indexOf(false);
  for (let k = 0; k < 3; k++) {
    if (first < 0 || atPole[k]) continue;
    while (lons[k]! - lons[first]! > 180) lons[k]! -= 360;
    while (lons[k]! - lons[first]! < -180) lons[k]! += 360;
  }
  const plain = lons.filter((_, k) => !atPole[k]);
  const round = plain.length > 0 && Math.max(...plain) - Math.min(...plain) > 90;

  if (!round && !atPole.includes(true)) {
    // The sheet to the picture, as it is on this triangle: the two sides from its first corner say all of it.
    const [g1, g2, g3, g4] = [lons[1]! - lons[0]!, lons[2]! - lons[0]!, lats[1]! - lats[0]!, lats[2]! - lats[0]!];
    const det = g1 * g4 - g2 * g3;
    if (Math.abs(det) > 1e-14) {
      const [s1, s2, s3, s4] = [at[1]![0] - at[0]![0], at[2]![0] - at[0]![0], at[1]![1] - at[0]![1], at[2]![1] - at[0]![1]];
      const [a, b, c, d] = [(s1 * g4 - s2 * g3) / det, (s2 * g1 - s1 * g2) / det, (s3 * g4 - s4 * g3) / det, (s4 * g1 - s3 * g2) / det];
      const sum = a * a + b * b + c * c + d * d;
      const spread = Math.sqrt((a * a + b * b - c * c - d * d) ** 2 + 4 * (a * c + b * d) ** 2);
      return Math.sqrt((sum + spread) / 2);
    }
  }
  // A triangle with a corner at a pole, or round one, or with two corners at one place on the globe: side by side. A side to a pole
  // is drawn as a meridian; a triangle round a pole has no run of longitudes, and its sides are measured on the globe.
  let most = 0;
  for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) {
    const [gi, gj] = [globe[i]!, globe[j]!];
    const apart = Math.acos(Math.max(-1, Math.min(1, gi[0] * gj[0] + gi[1] * gj[1] + gi[2] * gj[2]))) / rad;
    if (apart < 1e-9) continue;
    const onSheet = round ? apart : atPole[i] || atPole[j] ? Math.abs(lats[i]! - lats[j]!) : Math.hypot(lons[i]! - lons[j]!, lats[i]! - lats[j]!);
    if (onSheet > 1e-12) most = Math.max(most, Math.hypot(at[i]![0] - at[j]![0], at[i]![1] - at[j]![1]) / onSheet);
  }
  return most;
}

/**
 * How a picture compares with the finest level of the Earth's picture there is for it. `factor` is how many times as fine as that
 * level the picture is where it is finest, but for the very worst five hundredth of its area, which is slivers at the poles; at 1 or
 * less the level is fine enough everywhere. `share` is how much of the map's area on the picture is finer than the level at all.
 *
 * `picture` is how large the picture is, where the mesh reaches past it, as that of a zoomed view does: what is said is of the
 * picture, so a triangle whose middle is off it is not counted.
 */
export function softness(mesh: Mesh, finest: number, picture?: Viewport): { factor: number; share: number } {
  const level = (2 * TILE * 2 ** finest) / 360;
  const count = mesh.density.length;
  const areas = new Float64Array(count);
  let [total, soft] = [0, 0];
  for (let t = 0; t < count; t++) {
    const at = [0, 1, 2].map((k): Pair => [mesh.positions[2 * mesh.triangles[3 * t + k]!]!, mesh.positions[2 * mesh.triangles[3 * t + k]! + 1]!]);
    const [x, y] = [(at[0]![0] + at[1]![0] + at[2]![0]) / 3, (at[0]![1] + at[1]![1] + at[2]![1]) / 3];
    if (picture && (x < 0 || y < 0 || x > picture.width || y > picture.height)) continue;
    areas[t] = areaOf(at);
    total += areas[t]!;
    if (mesh.density[t]! > level) soft += areas[t]!;
  }
  if (!(total > 0)) return { factor: 0, share: 0 };
  // The densest first, until the worst of the area has gone by.
  const order = Array.from({ length: count }, (_, t) => t).sort((a, b) => mesh.density[b]! - mesh.density[a]!);
  let passed = 0;
  let factor = 0;
  for (const t of order) {
    passed += areas[t]!;
    factor = mesh.density[t]! / level;
    if (passed > WORST * total) break;
  }
  return { factor, share: soft / total };
}
