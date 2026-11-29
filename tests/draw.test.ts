import { expect, test } from 'vitest';
import type { Scene, SceneIndicatrix, ScenePiece } from '../src/morph/scene';
import { drawScene } from '../src/render/draw';
import { BODIES } from '../src/bodies/body';
import { bodyStyle, mapStyle } from '../src/render/style';
import { INDICATRIX_RADIUS } from '../src/tissot/indicatrix';

// The tests run in light mode, as the browser is told to, unless one says otherwise.
const LIGHT_STYLE = mapStyle('light');

/** `clips` is how many clips an operation is under, and `rule` the rule a clip was made by, where it was given one. */
type Op = { op: string; args: number[]; style?: string; alpha: number; width?: number; transform: number[]; path: number[][]; clips?: number; rule?: string };

/** A context that writes down what is painted, with what, and through which transform each path point went. */
function recordingContext(base = [2, 0, 0, 2, 0, 0]) {
  const ops: Op[] = [];
  let path: number[][] = [];
  let transform = [...base];
  const saved: number[][] = [];
  // How many clips are on, and how many there were at each save.
  let clips = 0;
  const savedClips: number[] = [];
  const ctx = {
    canvas: { width: 2000, height: 1200 },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    lineJoin: 'miter',
    lineCap: 'butt',
    getTransform: () => ({ a: transform[0], b: transform[1], c: transform[2], d: transform[3], e: transform[4], f: transform[5] }),
    setTransform: (...m: any[]) => void (transform = typeof m[0] === 'object' ? [m[0].a, m[0].b, m[0].c, m[0].d, m[0].e, m[0].f] : m),
    save: () => {
      saved.push([...transform]);
      savedClips.push(clips);
    },
    restore: () => {
      transform = saved.pop()!;
      clips = savedClips.pop()!;
    },
    clip: (...args: unknown[]) => {
      ops.push({ op: 'clip', args: [], alpha: ctx.globalAlpha, transform: [...transform], path: [...path], rule: args.find((a): a is string => typeof a === 'string') });
      clips++;
    },
    beginPath: () => void (path = []),
    closePath: () => {},
    moveTo: (x: number, y: number) => void path.push([x, y]),
    lineTo: (x: number, y: number) => void path.push([x, y]),
    arc: (...args: number[]) => {
      const m = transform;
      const at = (x: number, y: number) => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!];
      path.push(at(1, 0), at(0, 1), at(0, 0));
      ops.push({ op: 'arc', args, alpha: ctx.globalAlpha, transform: [...transform], path: [] });
    },
    fillRect: (...args: number[]) => void ops.push({ op: 'fillRect', args, style: ctx.fillStyle, alpha: ctx.globalAlpha, transform: [...transform], path: [] }),
    fill: () => void ops.push({ op: 'fill', args: [], style: ctx.fillStyle, alpha: ctx.globalAlpha, transform: [...transform], path: [...path] }),
    stroke: () => void ops.push({ op: 'stroke', args: [], style: ctx.strokeStyle, alpha: ctx.globalAlpha, width: ctx.lineWidth, transform: [...transform], path: [...path], clips }),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops, transform: () => transform };
}

function piece(from: number[], to: number[], options: Partial<ScenePiece> = {}): ScenePiece {
  return { closed: true, src: new Float32Array(from), dst: new Float32Array(to), ringStarts: new Uint32Array([0]), alphaSrc: 1, alphaDst: 1, behind: false, out: false, ...options };
}

const square = (x: number) => [x, 0, x + 10, 0, x + 10, 10, x, 10];
const emptyLayers = () => ({ ocean: [], land: [], graticule: [], coast: [], drawings: [] });

function indicatrix(options: Partial<SceneIndicatrix> = {}): SceneIndicatrix {
  return { srcPos: [10, 20], dstPos: [30, 60], srcMat: [100, 0, 0, 100], dstMat: [300, 40, -20, 100], alphaSrc: 1, alphaDst: 1, behind: false, cuts: [], ...options };
}

/** An ocean that holds every indicatrix of these tests, so that its outline clips none of them. */
const bigOcean = () => piece([-1000, -1000, 1000, -1000, 1000, 1000, -1000, 1000], [-1000, -1000, 1000, -1000, 1000, 1000, -1000, 1000]);

const painted = (ops: Op[]) => ops.filter((o) => o.op === 'fill' || o.op === 'stroke');

test('draw: pieces are positioned at the blend of their two ends', () => {
  const { ctx, ops } = recordingContext();
  const scene: Scene = { layers: { ...emptyLayers(), land: [piece(square(0), square(100))] }, indicatrices: [] };
  drawScene(ctx, scene, 0.25, LIGHT_STYLE);
  const fill = painted(ops).find((o) => o.op === 'fill')!;
  expect(fill.path).toEqual([[25, 0], [35, 0], [35, 10], [25, 10]]);
  expect(fill.style).toBe(LIGHT_STYLE.land);
});

test('draw: a piece that either end shows is drawn at full strength at every moment of a morph, and one that neither shows is not drawn', () => {
  const leaving = piece(square(0), square(0), { alphaSrc: 1, alphaDst: 0 });
  const gone = piece(square(50), square(50), { alphaSrc: 0, alphaDst: 0 });
  const arriving = piece(square(100), square(100), { alphaSrc: 0, alphaDst: 1 });
  const partly = piece(square(150), square(150), { alphaSrc: 0.25, alphaDst: 1 });
  for (const t of [0, 0.01, 0.25, 0.5, 0.99, 1]) {
    const { ctx, ops } = recordingContext();
    drawScene(ctx, { layers: { ...emptyLayers(), land: [leaving, gone, arriving, partly] }, indicatrices: [] }, t, LIGHT_STYLE);
    const land = painted(ops).filter((o) => o.op === 'fill' && o.style === LIGHT_STYLE.land);
    // Nothing fades: what a map cannot show is folded onto its edge, where it has no area.
    // The pieces of a layer are one shape, filled as one: the three that are shown, each from its first corner.
    expect(land.map((o) => o.alpha), `t ${t}`).toEqual([1]);
    expect(land[0]!.path.filter((_, i) => i % 4 === 0).map((p) => p[0]), `t ${t}`).toEqual([0, 100, 150]);
    expect(ctx.globalAlpha).toBe(1);
  }
});

test('draw: no fill or stroke of a piece is ever painted at less than full strength', () => {
  const { ctx, ops } = recordingContext();
  const open = { closed: false };
  const layers = {
    ocean: [piece(square(0), square(0), { alphaSrc: 0, alphaDst: 1 })],
    land: [piece(square(0), square(20), { alphaSrc: 1, alphaDst: 0 })],
    graticule: [piece(square(0), square(0), { ...open, alphaSrc: 0, alphaDst: 1 })],
    coast: [piece(square(0), square(0), { ...open, alphaSrc: 1, alphaDst: 0 })],
    drawings: [piece(square(0), square(0), { ...open, alphaSrc: 0.4, alphaDst: 0 })],
    capOcean: [piece(square(0), square(0), { alphaSrc: 0, alphaDst: 1, out: true })],
  };
  drawScene(ctx, { layers, indicatrices: [] }, 0.5, LIGHT_STYLE);
  expect(painted(ops).length).toBeGreaterThanOrEqual(6);
  for (const op of painted(ops)) expect(op.alpha).toBe(1);
});

test('draw: a line the target cannot show thins away over the last twentieth of the morph, and one no source shows thickens over the first', () => {
  const open = { closed: false };
  const leaving = piece(square(0), square(0), { ...open, alphaSrc: 1, alphaDst: 0 });
  const arriving = piece(square(100), square(100), { ...open, alphaSrc: 0, alphaDst: 1 });
  const staying = piece(square(200), square(200), open);
  const widthsAt = (t: number) => {
    const { ctx, ops } = recordingContext();
    drawScene(ctx, { layers: { ...emptyLayers(), coast: [leaving, arriving, staying] }, indicatrices: [] }, t, LIGHT_STYLE);
    const strokes = painted(ops).filter((o) => o.op === 'stroke' && o.style === LIGHT_STYLE.coast);
    // By where each stroke's path starts: a line folded onto an edge leaves no trace there on the frame next to rest.
    return Object.fromEntries(strokes.flatMap((o) => [0, 100, 200].filter((x) => o.path.some((point) => point[0] === x)).map((x) => [x, o.width])));
  };
  const full = LIGHT_STYLE.coastWidth;
  expect(widthsAt(0.5)).toEqual({ 0: full, 100: full, 200: full });
  expect(widthsAt(0.975)[0]).toBeCloseTo(full / 2, 9);
  expect(widthsAt(0.975)[100]).toBe(full);
  expect(widthsAt(0.025)[100]).toBeCloseTo(full / 2, 9);
  expect(widthsAt(0.025)[0]).toBe(full);
  // At the very ends it is not drawn at all.
  expect(widthsAt(1)).toEqual({ 100: full, 200: full });
  expect(widthsAt(0)).toEqual({ 0: full, 200: full });
});

test('draw: each group paints ocean, land, graticule, coast, drawings, in order, behind group first', () => {
  const { ctx, ops } = recordingContext();
  const open = { closed: false };
  const groups = (behind: boolean) => ({
    ocean: piece(square(0), square(0), { behind }),
    land: piece(square(0), square(0), { behind }),
    graticule: piece(square(0), square(0), { ...open, behind }),
    coast: piece(square(0), square(0), { ...open, behind }),
    drawing: piece(square(0), square(0), { ...open, behind }),
  });
  const [front, behind] = [groups(false), groups(true)];
  const scene: Scene = {
    layers: {
      ocean: [front.ocean, behind.ocean],
      land: [front.land, behind.land],
      graticule: [front.graticule, behind.graticule],
      coast: [front.coast, behind.coast],
      drawings: [front.drawing, behind.drawing],
    },
    indicatrices: [],
  };
  drawScene(ctx, scene, 0.5, LIGHT_STYLE);
  const { ocean, land, graticule, coast, accent } = LIGHT_STYLE;
  const colours = painted(ops).map((o) => o.style).filter((s, i, all) => s !== all[i - 1]);
  expect(colours).toEqual([ocean, land, graticule, coast, accent, ocean, land, graticule, coast, accent]);
});

test('draw: a polygon of a drawing is filled and not outlined, so a cut edge along a seam does not show', () => {
  const { ctx, ops } = recordingContext();
  const polygon = piece(square(0), square(0));
  const line = piece(square(50), square(50), { closed: false });
  drawScene(ctx, { layers: { ...emptyLayers(), drawings: [polygon, line] }, indicatrices: [] }, 0.5, LIGHT_STYLE);
  const drawn = painted(ops);
  expect(drawn.map((o) => [o.op, o.style, o.path[0]![0]])).toEqual([
    ['fill', LIGHT_STYLE.accentFill, 0],
    ['stroke', LIGHT_STYLE.accent, 50],
  ]);
});

test('draw: an indicatrix is the blended matrix times the shared radius, through the device scale', () => {
  const { ctx, ops, transform } = recordingContext();
  drawScene(ctx, { layers: { ...emptyLayers(), ocean: [bigOcean()] }, indicatrices: [indicatrix()] }, 0.5, LIGHT_STYLE);
  const arc = ops.find((o) => o.op === 'arc')!;
  expect(arc.args.slice(0, 3)).toEqual([0, 0, 1]);
  const r = INDICATRIX_RADIUS;
  // Device x = 2 (m00 east + m01 north + x), device y = 2 (m10 east + m11 north + y), at (1-t) src + t dst.
  const expected = [2 * r * 200, 2 * r * -10, 2 * r * 20, 2 * r * 100, 40, 80];
  arc.transform.forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 9));
  // It is a translucent fill with no outline, and the transform is put back after it.
  expect(transform()).toEqual([2, 0, 0, 2, 0, 0]);
  const last = painted(ops).at(-1)!;
  expect([last.op, last.style]).toEqual(['fill', LIGHT_STYLE.indicatrix]);
  expect(painted(ops).some((o) => o.op === 'stroke' && o.style === LIGHT_STYLE.accent)).toBe(false);
});

test('draw: a far-side indicatrix goes under the near ocean; others on top of everything', () => {
  const { ctx, ops } = recordingContext();
  const near = indicatrix({ srcPos: [1, 1], dstPos: [1, 1] });
  const far = indicatrix({ srcPos: [2, 2], dstPos: [2, 2], behind: true });
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [piece(square(0), square(0))] }, indicatrices: [near, far] };
  drawScene(ctx, scene, 0.5, LIGHT_STYLE);
  const order = ops
    .filter((o) => o.op === 'arc' || (o.op === 'fill' && o.style === LIGHT_STYLE.ocean))
    .map((o) => (o.op === 'arc' ? o.transform[4] : 'ocean'));
  expect(order).toEqual([4, 'ocean', 2]);
});

test('draw: an indicatrix with no strength is skipped, and its strength goes evenly from one end to the other', () => {
  const { ctx, ops } = recordingContext();
  const scene: Scene = {
    layers: { ...emptyLayers(), ocean: [bigOcean()] },
    indicatrices: [indicatrix({ alphaSrc: 0, alphaDst: 0 }), indicatrix({ alphaSrc: 1, alphaDst: 0.2 })],
  };
  drawScene(ctx, scene, 0.25, LIGHT_STYLE);
  const arcs = ops.filter((o) => o.op === 'arc');
  expect(arcs.length).toBe(1);
  expect(arcs[0]!.alpha).toBeCloseTo(0.8, 12);
  // Whatever is painted later is not left at its alpha.
  expect(ctx.globalAlpha).toBe(1);
});

test('draw: the background fills the whole store whatever the transform', () => {
  const { ctx, ops, transform } = recordingContext([3, 0, 0, 3, 0, 0]);
  drawScene(ctx, { layers: emptyLayers(), indicatrices: [] }, 1, LIGHT_STYLE);
  const rect = ops.find((o) => o.op === 'fillRect')!;
  expect(rect.style).toBe(LIGHT_STYLE.background);
  expect(rect.transform).toEqual([1, 0, 0, 1, 0, 0]);
  expect(rect.args).toEqual([0, 0, 2000, 1200]);
  expect(transform()).toEqual([3, 0, 0, 3, 0, 0]);
});

test('draw: ocean cells beyond a globe\'s limb are filled as one path, each wound the same way, in place of the far-side ocean pieces', () => {
  const { ctx, ops } = recordingContext();
  // The second cell is wound the other way round on screen, as a folded cell comes out.
  const clockwise = piece(square(0), square(0), { behind: true, out: true });
  const reversed = piece([20, 0, 20, 10, 30, 10, 30, 0], [20, 0, 20, 10, 30, 10, 30, 0], { behind: true, out: true });
  const farSphere = piece(square(100), square(100), { behind: true, out: true });
  const nearSphere = piece(square(200), square(200));
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [farSphere, nearSphere], capOcean: [clockwise, reversed] }, indicatrices: [] };
  drawScene(ctx, scene, 0.5, LIGHT_STYLE);
  const oceanFills = ops.filter((o) => o.op === 'fill' && o.style === LIGHT_STYLE.ocean);
  // One fill for both cells, then the near ocean; the far Sphere piece is not filled.
  expect(oceanFills.map((o) => o.path[0]![0])).toEqual([0, 200]);
  const cells = oceanFills[0]!.path;
  const area = (ring: number[][]) => ring.reduce((sum, [x, y], i) => sum + x! * ring[(i + 1) % ring.length]![1]! - ring[(i + 1) % ring.length]![0]! * y!, 0) / 2;
  expect(Math.sign(area(cells.slice(0, 4)))).toBe(Math.sign(area(cells.slice(4, 8))));
});

test('draw: cells of ocean beyond a map\'s coverage replace the ocean pieces that lie beyond it, wherever the cap is', () => {
  const { ctx, ops } = recordingContext();
  // Out of coverage at one end but not behind a globe's limb: a clip cap's far side.
  const out = piece(square(100), square(100), { alphaSrc: 0, alphaDst: 1, out: true });
  const covered = piece(square(200), square(200));
  const cell = piece(square(0), square(0), { alphaSrc: 0, alphaDst: 1, out: true });
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [out, covered], capOcean: [cell] }, indicatrices: [] };
  drawScene(ctx, scene, 0.5, LIGHT_STYLE);
  const oceanFills = ops.filter((o) => o.op === 'fill' && o.style === LIGHT_STYLE.ocean);
  expect(oceanFills.map((o) => o.path[0]![0])).toEqual([0, 200]);
  expect(oceanFills[0]!.alpha).toBe(1);
});

// Indicatrices are clipped to the outline of the map, which is its ocean: the pieces of ocean shown now, or the cells that stand in for them.
const clipsOf = (ops: Op[]) => ops.filter((o) => o.op === 'clip');
const firstOf = (ops: Op[], op: string) => ops.findIndex((o) => o.op === op);

test('draw: an indicatrix is clipped to the ocean pieces of both groups, and the clip is set before it and undone after', () => {
  const { ctx, ops, transform } = recordingContext();
  const near = piece(square(0), square(0));
  const far = piece(square(100), square(100), { behind: true });
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [near, far] }, indicatrices: [indicatrix({ srcPos: [1, 1], dstPos: [1, 1] })] };
  drawScene(ctx, scene, 0.5, LIGHT_STYLE);
  const clips = clipsOf(ops);
  expect(clips).toHaveLength(1);
  // The near ocean and the far: an ellipse across a globe's limb is cut where the map ends, not where the two sides meet.
  expect(clips[0]!.path).toEqual([[0, 0], [10, 0], [10, 10], [0, 10], [100, 0], [110, 0], [110, 10], [100, 10]]);
  expect(clips[0]!.transform).toEqual([2, 0, 0, 2, 0, 0]);
  expect(firstOf(ops, 'clip')).toBeLessThan(firstOf(ops, 'arc'));
  expect(transform()).toEqual([2, 0, 0, 2, 0, 0]);
});

test('draw: a far-side indicatrix is drawn with the far side, and clipped to the whole outline too', () => {
  const { ctx, ops } = recordingContext();
  const near = piece(square(0), square(0));
  const far = piece(square(100), square(100), { behind: true });
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [near, far] }, indicatrices: [indicatrix({ srcPos: [101, 101], dstPos: [101, 101], behind: true })] };
  drawScene(ctx, scene, 0.5, LIGHT_STYLE);
  expect(clipsOf(ops).map((o) => o.path.length)).toEqual([8]);
  // Before the near ocean is filled.
  expect(firstOf(ops, 'arc')).toBeLessThan(ops.findIndex((o) => o.op === 'fill' && o.path[0]![0] === 0));
});

/** Records the arguments of every arc a context draws. */
function arcsOf(ctx: CanvasRenderingContext2D): number[][] {
  const recorded: number[][] = [];
  const arc = (ctx as any).arc;
  (ctx as any).arc = (...args: number[]) => {
    recorded.push(args);
    arc(...args);
  };
  return recorded;
}

test('draw: an indicatrix cut at a seam is the part of the disc on its side of the chord, filled to the chord', () => {
  const { ctx, ops } = recordingContext();
  const arcs = arcsOf(ctx);
  // Keeps m . x <= c for m east and c = 0.5: the west part, from 60 degrees round to 300.
  const cut = indicatrix({ cuts: [[1, 0, 0.5]] });
  drawScene(ctx, { layers: { ...emptyLayers(), ocean: [bigOcean()] }, indicatrices: [cut] }, 0.5, LIGHT_STYLE);
  expect(arcs[0]!.slice(0, 3)).toEqual([0, 0, 1]);
  expect(arcs[0]![3]).toBeCloseTo(Math.PI / 3, 12);
  expect(arcs[0]![4]).toBeCloseTo((5 * Math.PI) / 3, 12);
  expect(ops.filter((o) => o.op === 'fill' && o.style === LIGHT_STYLE.indicatrix)).toHaveLength(1);
});

test('draw: a cut that leaves nothing of the disc draws nothing', () => {
  const { ctx, ops } = recordingContext();
  drawScene(ctx, { layers: { ...emptyLayers(), ocean: [bigOcean()] }, indicatrices: [indicatrix({ cuts: [[1, 0, -1]] })] }, 0.5, LIGHT_STYLE);
  expect(ops.some((o) => o.op === 'arc')).toBe(false);
});

test('draw: an indicatrix with several cuts is the whole disc clipped by each half-plane in turn, and the clips are undone after it', () => {
  const { ctx, ops, transform } = recordingContext();
  const arcs = arcsOf(ctx);
  // West of x = 0.5 and south of y = 0.25, in the disc's own east and north.
  const quarter = indicatrix({ srcPos: [0, 0], dstPos: [0, 0], srcMat: [100, 0, 0, 100], dstMat: [100, 0, 0, 100], cuts: [[1, 0, 0.5], [0, 1, 0.25]] });
  drawScene(ctx, { layers: { ...emptyLayers(), ocean: [bigOcean()] }, indicatrices: [quarter, indicatrix()] }, 0.5, LIGHT_STYLE);
  // One clip for the outline, then one for each cut, each a four-cornered half-plane that holds the disc's centre and stops at its line.
  const halfPlanes = clipsOf(ops).slice(1);
  expect(halfPlanes).toHaveLength(2);
  // Traced in the disc's own coordinates, through its transform.
  expect(halfPlanes[0]!.transform[0]).toBeCloseTo(2 * 100 * INDICATRIX_RADIUS, 9);
  expect(Math.max(...halfPlanes[0]!.path.map((point) => point[0]!))).toBeCloseTo(0.5, 12);
  expect(Math.min(...halfPlanes[0]!.path.map((point) => point[0]!))).toBeLessThan(-1);
  expect(Math.max(...halfPlanes[1]!.path.map((point) => point[1]!))).toBeCloseTo(0.25, 12);
  expect(Math.min(...halfPlanes[1]!.path.map((point) => point[1]!))).toBeLessThan(-1);
  expect(arcs[0]!.slice(3, 5)).toEqual([0, 2 * Math.PI]);
  // The next indicatrix is whole and filled in the same colour.
  expect(arcs).toHaveLength(2);
  expect(ops.filter((o) => o.op === 'fill' && o.style === LIGHT_STYLE.indicatrix)).toHaveLength(2);
  expect(transform()).toEqual([2, 0, 0, 2, 0, 0]);
});

test('draw: the clip is the outline as the frame draws it at t: blended, without what is not shown, with cells in place of pieces beyond a cap', () => {
  const { ctx, ops } = recordingContext();
  const moving = piece(square(0), square(100));
  const gone = piece(square(500), square(500), { alphaSrc: 0, alphaDst: 0 });
  const out = piece(square(700), square(700), { out: true });
  const cell = piece(square(300), square(300), { out: true });
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [moving, gone, out], capOcean: [cell] }, indicatrices: [indicatrix()] };
  drawScene(ctx, scene, 0.5, LIGHT_STYLE);
  const xs = clipsOf(ops)[0]!.path.map((point) => point[0]);
  // The blended piece (x 50 to 60) and the cell (300 to 310); not the piece at alpha 0, nor the one that a cell stands in for.
  expect(xs.filter((x, i) => i % 4 === 0)).toEqual([50, 300]);
});

test('draw: a piece of the outline that is fading is in the clip, so an indicatrix on it is not cut away while the map still shows', () => {
  const { ctx, ops } = recordingContext();
  const arriving = piece(square(0), square(0), { alphaSrc: 0, alphaDst: 1 });
  drawScene(ctx, { layers: { ...emptyLayers(), ocean: [arriving] }, indicatrices: [indicatrix({ alphaSrc: 0, alphaDst: 1 })] }, 0.25, LIGHT_STYLE);
  expect(clipsOf(ops)).toHaveLength(1);
  const arc = ops.find((o) => o.op === 'arc')!;
  expect(arc.alpha).toBe(0.25);
});

test('draw: the cells of a clip are wound the same way, so folded cells that overlap do not cancel', () => {
  const { ctx, ops } = recordingContext();
  const a = piece(square(0), square(0), { out: true });
  const reversed = piece([20, 0, 20, 10, 30, 10, 30, 0], [20, 0, 20, 10, 30, 10, 30, 0], { out: true });
  drawScene(ctx, { layers: { ...emptyLayers(), capOcean: [a, reversed] }, indicatrices: [indicatrix()] }, 0.5, LIGHT_STYLE);
  const path = clipsOf(ops)[0]!.path;
  const area = (ring: number[][]) => ring.reduce((sum, [x, y], i) => sum + x! * ring[(i + 1) % ring.length]![1]! - ring[(i + 1) % ring.length]![0]! * y!, 0) / 2;
  expect(Math.sign(area(path.slice(0, 4)))).toBe(Math.sign(area(path.slice(4, 8))));
});

test('draw: nothing is clipped when no indicatrix is drawn, so a map without Tissot pays nothing', () => {
  const { ctx, ops } = recordingContext();
  drawScene(ctx, { layers: { ...emptyLayers(), ocean: [piece(square(0), square(0))] }, indicatrices: [indicatrix({ alphaSrc: 0, alphaDst: 0 })] }, 0.5, LIGHT_STYLE);
  expect(clipsOf(ops)).toHaveLength(0);
  expect(ops.some((o) => o.op === 'arc')).toBe(false);
});

test('draw: for a picture larger than the screen every line is as many times as wide, and the shapes are where the scene has them', () => {
  const open = { closed: false };
  const layers = { ...emptyLayers(), land: [piece(square(0), square(0))], coast: [piece(square(0), square(0), open)], drawings: [piece(square(20), square(20), open)] };
  const widths = (lineScale?: number) => {
    const { ctx, ops } = recordingContext();
    drawScene(ctx, { layers, indicatrices: [] }, 0, LIGHT_STYLE, lineScale === undefined ? undefined : { lineScale });
    return ops.filter((o) => o.op === 'stroke').map((o) => [o.width, o.path[0]]);
  };
  // The land is filled and has no line round it.
  expect(widths()).toEqual([[LIGHT_STYLE.coastWidth, [0, 0]], [LIGHT_STYLE.drawingWidth, [20, 0]]]);
  expect(widths(3)).toEqual([[3 * LIGHT_STYLE.coastWidth, [0, 0]], [3 * LIGHT_STYLE.drawingWidth, [20, 0]]]);
});

test('draw: with no background the canvas is cleared and nothing is painted behind the map', () => {
  const scene: Scene = { layers: { ...emptyLayers(), land: [piece(square(0), square(0))] }, indicatrices: [] };
  const run = (background?: string | null) => {
    const { ctx, ops } = recordingContext();
    const cleared: number[][] = [];
    (ctx as any).clearRect = (...args: number[]) => void cleared.push(args);
    drawScene(ctx, scene, 0, LIGHT_STYLE, { background });
    return { cleared, filled: ops.filter((o) => o.op === 'fillRect').map((o) => o.style) };
  };
  expect(run()).toEqual({ cleared: [], filled: [LIGHT_STYLE.background] });
  expect(run('#123456')).toEqual({ cleared: [], filled: ['#123456'] });
  expect(run(null)).toEqual({ cleared: [[0, 0, 2000, 1200]], filled: [] });
});

test('draw: with a ground, the sea is not filled and the ground is drawn within the outline', () => {
  const { ctx, ops } = recordingContext();
  const drawn: unknown[][] = [];
  (ctx as any).drawImage = (...args: unknown[]) => {
    drawn.push(args);
    ops.push({ op: 'drawImage', args: [], alpha: 1, transform: [], path: [] });
  };
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [piece(square(0), square(0))], land: [piece(square(2), square(2))], coast: [piece(square(2), square(2), { closed: false })] }, indicatrices: [] };
  // A picture of another size than the map's is drawn to the map's: a drawing carries one of a size of its own.
  const image = { width: 40, height: 40 } as unknown as CanvasImageSource;
  drawScene(ctx, scene, 0, LIGHT_STYLE, { ground: { image, width: 1000, height: 600 } });
  expect(ops.filter((o) => o.style === LIGHT_STYLE.ocean)).toEqual([]);
  // The ground once, where the picture begins, after a clip to the sea's outline and before anything is painted on it.
  expect(drawn).toEqual([[image, 0, 0, 1000, 600]]);
  const order = ops.map((o) => o.op).filter((op) => op !== 'fillRect');
  expect(order.slice(0, 2)).toEqual(['clip', 'drawImage']);
  expect(ops.find((o) => o.op === 'clip')!.path).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
  expect(ops.some((o) => o.style === LIGHT_STYLE.land)).toBe(true);
  expect(ops.some((o) => o.style === LIGHT_STYLE.coast)).toBe(true);
});

test('draw: without a ground, nothing is drawn that was not before', () => {
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [piece(square(0), square(0))], land: [piece(square(2), square(2))] }, indicatrices: [] };
  const plain = recordingContext();
  drawScene(plain.ctx, scene, 0, LIGHT_STYLE);
  expect(plain.ops.filter((o) => o.style === LIGHT_STYLE.ocean)).toHaveLength(1);
  expect(plain.ops.some((o) => o.op === 'clip')).toBe(false);
});

test('draw: a graticule under the land of a picture of the Earth is cut off at the shore, and nothing else is', () => {
  const { ctx, ops } = recordingContext();
  (ctx as any).drawImage = () => {};
  const line = (y: number) => piece([0, y, 30, y], [0, y, 30, y], { closed: false });
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [piece(square(0), square(0))], shore: [piece(square(2), square(2))], graticuleUnder: [line(5)], coast: [line(7)] }, indicatrices: [] };
  const style = { ...LIGHT_STYLE, graticule: '#010203', coast: '#040506' };
  drawScene(ctx, scene, 0, style, { ground: { image: {} as CanvasImageSource, width: 1000, height: 600 } });

  // The shore is not painted: it is clipped away from, by the rule that takes what is inside it out of everything.
  expect(ops.some((o) => o.op === 'fill')).toBe(false);
  const cut = ops.filter((o) => o.op === 'clip' && o.rule === 'evenodd');
  expect(cut).toHaveLength(1);
  // Everything, and the shore within it.
  expect(cut[0]!.path.slice(-4)).toEqual([[2, 0], [12, 0], [12, 10], [2, 10]]);
  const [xs, ys] = [cut[0]!.path.slice(0, -4).map(([x]) => x!), cut[0]!.path.slice(0, -4).map(([, y]) => y!)];
  expect([Math.min(...xs), Math.min(...ys)].every((v) => v < -10000)).toBe(true);
  expect([Math.max(...xs), Math.max(...ys)].every((v) => v > 10000)).toBe(true);

  const [graticule, coast] = [ops.find((o) => o.style === style.graticule)!, ops.find((o) => o.style === style.coast)!];
  expect(ops.indexOf(cut[0]!)).toBeLessThan(ops.indexOf(graticule));
  // The picture's own clip is let go before; the shore's is on for the graticule and off again for the coast.
  expect(graticule.clips).toBe(1);
  expect(coast.clips).toBe(0);
});

test('draw: with no shore in the scene a graticule under the land is drawn whole, as it was', () => {
  const { ctx, ops } = recordingContext();
  const scene: Scene = { layers: { ...emptyLayers(), ocean: [piece(square(0), square(0))], land: [piece(square(2), square(2))], graticuleUnder: [piece([0, 5, 30, 5], [0, 5, 30, 5], { closed: false })] }, indicatrices: [] };
  drawScene(ctx, scene, 0, LIGHT_STYLE);
  expect(ops.some((o) => o.op === 'clip')).toBe(false);
  expect(ops.find((o) => o.style === LIGHT_STYLE.graticule)!.clips).toBe(0);
});

test('draw: another world is its lowest ground and then its bands, each filled in its colour and none with a line round it', () => {
  const { ctx, ops } = recordingContext();
  const scene: Scene = { layers: { ocean: [bigOcean()], band0: [piece(square(0), square(0))], band1: [piece(square(2), square(2))] }, indicatrices: [] };
  drawScene(ctx, scene, 0, bodyStyle(LIGHT_STYLE, BODIES.mars));
  expect(painted(ops).filter((o) => o.op === 'fill').map((o) => o.style)).toEqual(['#f3e2c8', '#e8c9a4', '#dcae84']);
  expect(painted(ops).filter((o) => o.op === 'stroke')).toEqual([]);
});
