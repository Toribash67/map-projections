import { describe, expect, test } from 'vitest';
import { compile, stateForStop } from '../src/projections/compile';
import type { CompiledProjection, LonLat, Orientation } from '../src/projections/types';
import { buildMesh, softness, TOLERANCE, type Mesh } from '../src/satellite/mesh';
import { computeScreen, projectFrame, projectPoint, regions, type ScreenTransform } from '../src/screen/screen';
import { stopOf } from './stopOf';

const rad = Math.PI / 180;
type Pair = [number, number];
type Built = { c: CompiledProjection; s: ScreenTransform; mesh: Mesh };

const built = new Map<string, Built>();
/** The mesh of a stop on a picture `width` across, made once. */
function meshOf(id: string, width = 2000, orientation: Partial<Orientation> = {}): Built {
  const key = JSON.stringify([id, width, orientation]);
  let made = built.get(key);
  if (!made) {
    const state = stateForStop(stopOf(id));
    const c = compile({ ...state, orientation: { ...state.orientation, ...orientation } });
    const s = computeScreen(c, { width, height: Math.round(width * 0.6) }, 16);
    made = { c, s, mesh: buildMesh({ compiled: c, screen: s }) };
    built.set(key, made);
  }
  return made;
}

const vectorOf = (mesh: Mesh, i: number): [number, number, number] => [mesh.globe[3 * i]!, mesh.globe[3 * i + 1]!, mesh.globe[3 * i + 2]!];
const placeOf = (v: number[]): LonLat => [Math.atan2(v[1]!, v[0]!) / rad, Math.asin(Math.max(-1, Math.min(1, v[2]! / Math.hypot(v[0]!, v[1]!, v[2]!)))) / rad];
const positionOf = (mesh: Mesh, i: number): Pair => [mesh.positions[2 * i]!, mesh.positions[2 * i + 1]!];
const angle = (a: number[], b: number[]) => Math.acos(Math.max(-1, Math.min(1, (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) / (Math.hypot(...a) * Math.hypot(...b))))) / rad;
const frameVector = ([lon, lat]: LonLat) => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];

/**
 * How far `at` is from where the map puts a place of the globe. A place on a seam is put in more places than one, on either side of
 * it, and the nearest is meant. Null at a pole of the frame, where the map may draw a line and the place alone does not say where on it.
 */
function miss({ c, s }: Built, place: LonLat, at: Pair): number | null {
  const frame = c.toFrame(place);
  if (Math.abs(frame[1]) > 90 - 1e-3) return null;
  let best = Infinity;
  for (const lon of [frame[0], frame[0] - 360, frame[0] + 360]) {
    for (const r of regions(c)) {
      if (lon < r.lonMin - 1e-4 || lon > r.lonMax + 1e-4 || frame[1] < r.latMin - 1e-4 || frame[1] > r.latMax + 1e-4) continue;
      const [x, y] = projectFrame(c, s, [Math.min(r.lonMax, Math.max(r.lonMin, lon)), Math.min(r.latMax, Math.max(r.latMin, frame[1]))], r.lobe);
      best = Math.min(best, Math.hypot(x - at[0], y - at[1]));
    }
  }
  return best;
}

/** How near a place of the globe is to anywhere the map is not smooth: the rim or the middle of a cap, or a point the map names as steep. Degrees. */
function clearance({ c }: Built, place: LonLat): number {
  const frame = frameVector(c.toFrame(place));
  let least = Infinity;
  for (const cap of c.caps) {
    const d = angle(frame, frameVector(cap.frameCenter));
    least = Math.min(least, d, Math.abs(d - cap.radius));
  }
  for (const point of c.def.singular ?? []) least = Math.min(least, angle(frame, frameVector(point)));
  return least;
}

const STOPS = ['robinson', 'mercator', 'goode', 'peirce', 'butterfly', 'stereographic', 'globe', 'nicolosi', 'azimuthal-equidistant', 'albers'];

describe('the mesh', () => {
  test.each(STOPS)('%s: it has triangles, all of them on the picture and none of them turned to nothing', (id) => {
    const { mesh } = meshOf(id);
    expect(mesh.triangles.length).toBeGreaterThan(300);
    expect(mesh.triangles.length % 3).toBe(0);
    expect(mesh.density).toHaveLength(mesh.triangles.length / 3);
    expect(mesh.positions.every(Number.isFinite)).toBe(true);
    expect(mesh.globe.every(Number.isFinite)).toBe(true);
    expect(mesh.triangles.reduce((most, i) => Math.max(most, i), 0)).toBeLessThan(mesh.positions.length / 2);
    for (let i = 0; i < mesh.globe.length; i += 3) expect(Math.hypot(mesh.globe[i]!, mesh.globe[i + 1]!, mesh.globe[i + 2]!)).toBeCloseTo(1, 5);
  });

  test.each(STOPS)('%s: every corner is where the map puts it', (id) => {
    const made = meshOf(id);
    const { mesh } = made;
    let [tried, exact] = [0, 0];
    for (let i = 0; i < mesh.positions.length / 2; i += 3) {
      const place = placeOf(vectorOf(mesh, i));
      // Hard by a rim the map is too steep for a corner on a neighbour's side to be near where the map would put it.
      if (clearance(made, place) < 2) continue;
      const off = miss(made, place, positionOf(mesh, i));
      if (off === null) continue;
      tried++;
      // A corner in the middle of a larger neighbour's edge is put on that edge, which is straight to within the tolerance.
      expect(off).toBeLessThan(TOLERANCE + 0.05);
      if (off < 0.02) exact++;
    }
    expect(tried).toBeGreaterThan(100);
    expect(exact / tried).toBeGreaterThan(0.8);
  });

  test.each(STOPS)('%s: a straight edge is within a quarter pixel of the true one', (id) => {
    const made = meshOf(id);
    const { mesh } = made;
    let tried = 0;
    for (let t = 0; t < mesh.triangles.length / 3; t += 5) {
      const corners = [0, 1, 2].map((k) => mesh.triangles[3 * t + k]!);
      const vectors = corners.map((i) => vectorOf(mesh, i));
      if (vectors.some((v) => clearance(made, placeOf(v)) < 2)) continue;
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
        const middle = placeOf([0, 1, 2].map((k) => vectors[a]![k]! + vectors[b]![k]!));
        const [pa, pb] = [positionOf(mesh, corners[a]!), positionOf(mesh, corners[b]!)];
        const off = miss(made, middle, [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2]);
        if (off === null) continue;
        tried++;
        // The corners themselves may be a quarter pixel from true where a neighbour is larger.
        expect(off).toBeLessThan(2 * TOLERANCE + 0.05);
      }
    }
    expect(tried).toBeGreaterThan(100);
  });

  test.each(STOPS)('%s: no triangle strays from its place, however steep the map is there', (id) => {
    // Hard by a point that the map draws as a ring, as the far point of an azimuthal map, a triangle whose corners are far apart on
    // the ring would lie across the map as a chord of it, over what belongs there. The middle of every triangle is where it should be.
    const made = meshOf(id);
    const { mesh } = made;
    let worst = 0;
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      const corners = [0, 1, 2].map((k) => mesh.triangles[t + k]!);
      const vectors = corners.map((i) => vectorOf(mesh, i));
      const middle = placeOf([0, 1, 2].map((k) => vectors[0]![k]! + vectors[1]![k]! + vectors[2]![k]!));
      const at = corners.map((i) => positionOf(mesh, i));
      const off = miss(made, middle, [(at[0]![0] + at[1]![0] + at[2]![0]) / 3, (at[0]![1] + at[1]![1] + at[2]![1]) / 3]);
      if (off !== null) worst = Math.max(worst, off);
    }
    expect(worst).toBeLessThan(1.5);
  });

  test('the whole of a map is covered, and none of it twice', () => {
    // The triangles of Robinson, whose outline the fitted screen fills from side to side, come to the area of its outline.
    for (const id of ['robinson', 'goode', 'stereographic']) {
      const { mesh, c, s } = meshOf(id);
      let area = 0;
      for (let t = 0; t < mesh.triangles.length; t += 3) {
        const [a, b, d] = [0, 1, 2].map((k) => positionOf(mesh, mesh.triangles[t + k]!));
        area += Math.abs((b![0] - a![0]) * (d![1] - a![1]) - (d![0] - a![0]) * (b![1] - a![1])) / 2;
      }
      // The same area from a fine sampling of the frame: each small cell of each region, where the map shows its middle.
      let fine = 0;
      const step = 0.25;
      for (const r of regions(c)) {
        for (let lon = r.lonMin; lon < r.lonMax - 1e-9; lon += step) {
          for (let lat = r.latMin; lat < r.latMax - 1e-9; lat += step) {
            const middle: LonLat = [lon + step / 2, lat + step / 2];
            if (c.caps.some((cap) => !cap.regular && angle(frameVector(middle), frameVector(cap.frameCenter)) < cap.radius)) continue;
            const [p, q, u] = [projectFrame(c, s, [lon, lat + step / 2], r.lobe), projectFrame(c, s, [lon + step, lat + step / 2], r.lobe), projectFrame(c, s, [lon + step / 2, lat], r.lobe)];
            const v = projectFrame(c, s, [lon + step / 2, lat + step], r.lobe);
            fine += Math.abs((q[0] - p[0]) * (v[1] - u[1]) - (v[0] - u[0]) * (q[1] - p[1]));
          }
        }
      }
      expect(area / fine).toBeGreaterThan(0.995);
      expect(area / fine).toBeLessThan(1.005);
    }
  });

  test('goode: no triangle is across a seam', () => {
    const { mesh, c } = meshOf('goode');
    const lobes = regions(c);
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      const frames = [0, 1, 2].map((k) => c.toFrame(placeOf(vectorOf(mesh, mesh.triangles[t + k]!))));
      const within = lobes.some((r) => frames.every(([lon, lat]) => [lon, lon - 360, lon + 360].some((l) => l >= r.lonMin - 1e-3 && l <= r.lonMax + 1e-3) && lat >= r.latMin - 1e-3 && lat <= r.latMax + 1e-3));
      expect(within).toBe(true);
    }
  });

  test('a tilted map: the pole is in a triangle like any other place, and no triangle is stretched across the map', () => {
    const made = meshOf('mollweide', 2000, { lon: 30, lat: 60, tilt: 40 });
    const { mesh, c, s } = made;
    const pole = projectPoint(c, s, [0, 90]);
    let holding = 0;
    for (let t = 0; t < mesh.triangles.length; t += 3) {
      const [a, b, d] = [0, 1, 2].map((k) => positionOf(mesh, mesh.triangles[t + k]!)) as [Pair, Pair, Pair];
      expect(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(d[0] - b[0], d[1] - b[1]), Math.hypot(a[0] - d[0], a[1] - d[1]))).toBeLessThan(60);
      const side = (p: Pair, q: Pair) => (q[0] - p[0]) * (pole[1] - p[1]) - (q[1] - p[1]) * (pole[0] - p[0]);
      const [x, y, z] = [side(a, b), side(b, d), side(d, a)];
      if ((x >= 0 && y >= 0 && z >= 0) || (x <= 0 && y <= 0 && z <= 0)) holding++;
    }
    expect(holding).toBeGreaterThanOrEqual(1);
    expect(holding).toBeLessThanOrEqual(6);
  });

  test('nothing of a globe is behind it, and it reaches its limb', () => {
    const { mesh, c } = meshOf('globe');
    const cap = c.caps[0]!;
    let nearest = Infinity;
    for (let i = 0; i < mesh.globe.length / 3; i++) {
      const fromFar = angle(frameVector(c.toFrame(placeOf(vectorOf(mesh, i)))), frameVector(cap.frameCenter));
      expect(fromFar).toBeGreaterThan(cap.radius - 1e-3);
      nearest = Math.min(nearest, fromFar);
    }
    expect(nearest).toBeLessThan(cap.radius + 1e-3);
  });

  test('mercator at 4K is as stretched as the table says', () => {
    const { mesh, s } = meshOf('mercator', 3840);
    const equator = s.k * rad;
    let [low, high, lowCount, highCount] = [0, 0, 0, 0];
    for (let t = 0; t < mesh.triangles.length / 3; t++) {
      const lats = [0, 1, 2].map((k) => placeOf(vectorOf(mesh, mesh.triangles[3 * t + k]!))[1]);
      if (lats.every((lat) => Math.abs(lat) < 2.01)) [low, lowCount] = [low + mesh.density[t]!, lowCount + 1];
      if (lats.every((lat) => lat > 57.99 && lat < 62.01)) [high, highCount] = [high + mesh.density[t]!, highCount + 1];
    }
    expect(lowCount).toBeGreaterThan(0);
    expect(highCount).toBeGreaterThan(0);
    expect(low / lowCount / equator).toBeCloseTo(1, 1);
    expect(high / highCount / (2 * equator)).toBeCloseTo(1, 1);
    const soft = softness(mesh, 3);
    expect(soft.factor / (equator / Math.cos(85 * rad) / (8192 / 360))).toBeGreaterThan(0.95);
    expect(soft.factor / (equator / Math.cos(85 * rad) / (8192 / 360))).toBeLessThan(1.05);
    // Past 62 degrees a 4K Mercator is finer than level 3: a fifth of the picture or so, at both ends.
    expect(soft.share).toBeGreaterThan(0.15);
    expect(soft.share).toBeLessThan(0.45);
    expect(softness(mesh, 6)).toEqual({ factor: expect.any(Number), share: 0 });
    expect(softness(mesh, 6).factor).toBeLessThanOrEqual(1);
  });

  test('a map that draws the pole as a line asks for no more than the sheet has there', () => {
    // Robinson stretches the pole into a line, and so does the sheet the picture is kept on: neither is finer than the other for it.
    const soft = softness(meshOf('robinson', 1500).mesh, 3);
    expect(soft.share).toBe(0);
    expect(soft.factor).toBeLessThan(1);
  });
});
