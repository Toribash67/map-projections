import { describe, expect, test } from 'vitest';
import { LAND } from '../src/data/land';
import { DEFAULT_LAYERS, type LayerState } from '../src/layers/layers';
import { buildLetters, buildOverlay, buildPlateOnly, drawOverlay, lettersWanted, overlayOf, overlayWanted, type Overlay, type OverlayInput } from '../src/overlay/overlay';
import type { Rect } from '../src/plate/plate';
import { mapSize } from '../src/screen/screen';
import { mapStyle, overPicture } from '../src/render/style';
import { stopOf } from './stopOf';
import { member, VIEW } from './sceneSupport';

const style = mapStyle('light');
const measure = { label: (text: string) => 0.62 * text.length, plate: (text: string) => 0.6 * text.length };
const layers = (on: Partial<LayerState['on']>, rest: Partial<LayerState> = {}): LayerState => ({ ...DEFAULT_LAYERS, ...rest, on: { ...DEFAULT_LAYERS.on, ...on } });
const mercator = member('mercator');
// The map and its margin, in the middle of the window.
const fitted = mapSize(mercator.compiled, VIEW, 16);
const PICTURE: Rect = { x: (VIEW.width - fitted.width - 32) / 2, y: (VIEW.height - fitted.height - 32) / 2, width: fitted.width + 32, height: fitted.height + 32 };
const input = (state: LayerState): OverlayInput => ({ member: mercator, state: mercator.compiled.state, named: stopOf('mercator'), layers: state, picture: PICTURE, scale: 1 });
const built = (state: LayerState): Overlay => buildOverlay(input(state), measure, null, LAND);

type Op = { op: string; args: (string | number)[]; fill: string; stroke: string; font: string; width: number; at: number[] };
/** A context that writes down what is painted, with what, and where the origin and the turn were. */
function recording() {
  const ops: Op[] = [];
  let [x, y, turn] = [0, 0, 0];
  const saved: number[][] = [];
  const note = (op: string, args: (string | number)[]) => void ops.push({ op, args, fill: ctx.fillStyle, stroke: ctx.strokeStyle, font: ctx.font, width: ctx.lineWidth, at: [x, y, turn] });
  const ctx: any = {
    fillStyle: '', strokeStyle: '', font: '', lineWidth: 1, globalAlpha: 1, textAlign: '', textBaseline: '', lineJoin: '',
    save: () => void saved.push([x, y, turn]),
    restore: () => void ([x, y, turn] = saved.pop() as [number, number, number]),
    translate: (dx: number, dy: number) => void ([x, y] = [x + dx, y + dy]),
    rotate: (a: number) => void (turn += a),
    measureText: (text: string) => ({ width: 6 * text.length }),
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {},
    fillText: (...args: (string | number)[]) => note('fillText', args),
    strokeText: (...args: (string | number)[]) => note('strokeText', args),
    fillRect: (...args: number[]) => note('fillRect', args),
    strokeRect: (...args: number[]) => note('strokeRect', args),
    stroke: () => note('stroke', []),
  };
  return { ctx: ctx as CanvasRenderingContext2D, ops };
}

describe('what is over a map', () => {
  test('nothing by default; the frame and the box need no fitting, and names and degrees do', () => {
    expect(overlayWanted(DEFAULT_LAYERS)).toBe(false);
    expect(lettersWanted(DEFAULT_LAYERS)).toBe(false);
    for (const id of ['frame', 'titleBox'] as const) expect([overlayWanted(layers({ [id]: true })), lettersWanted(layers({ [id]: true }))]).toEqual([true, false]);
    for (const id of ['countryNames', 'seaNames', 'degrees'] as const) expect([overlayWanted(layers({ [id]: true })), lettersWanted(layers({ [id]: true }))]).toEqual([true, true]);
    // The degrees are the graticule's: with no graticule there are none.
    expect(overlayWanted(layers({ degrees: true, graticule: false }))).toBe(false);
    // Nor has a legend anything to say of a plain map, though it is on.
    expect(built(DEFAULT_LAYERS)).toEqual({ labels: [], marks: [], plate: expect.objectContaining({ frame: null, box: null, legend: null, credit: null }) });
  });

  test('each kind of lettering is there when it is on', () => {
    expect(built(layers({ countryNames: true })).labels.every((label) => label.kind === 'country')).toBe(true);
    expect(built(layers({ countryNames: true })).labels.length).toBeGreaterThan(8);
    const degrees = built(layers({ degrees: true })).labels;
    expect(degrees.length).toBeGreaterThan(8);
    expect(degrees.every((label) => label.kind === 'degree')).toBe(true);
    expect(built(layers({ degrees: true, graticule: false })).labels).toEqual([]);
    // Sea names wait for the seas.
    expect(built(layers({ seaNames: true })).labels).toEqual([]);
    const both = built(layers({ countryNames: true, degrees: true })).labels;
    expect(new Set(both.map((label) => label.kind))).toEqual(new Set(['country', 'degree']));
  });

  test('no name lies under the title box', () => {
    // A box over the middle of Russia: with a long title it is wide, and in the top right corner.
    const state = layers({ countryNames: true, titleBox: true }, { title: 'A very long title for the north of the map', corner: 'tr' });
    const { labels, plate } = built(state);
    const box = plate.box!;
    for (const label of labels) for (const [x, y] of label.discs) expect(x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height, label.text).toBe(false);
    expect(buildPlateOnly(input(state), measure)).toEqual({ labels: [], marks: [], plate });
  });
});

describe('the lettering apart from the plate', () => {
  test('the letters are fitted without regard to the title box, and the box then takes away those it would lie over', () => {
    const state = layers({ countryNames: true, degrees: true, titleBox: true }, { title: 'A very long title for the north of the map' });
    const letters = buildLetters(input(state), measure, null, LAND);
    const { plate } = buildPlateOnly(input(state), measure);
    const whole = built(state);
    expect(overlayOf(letters, plate)).toEqual(whole);
    expect(letters.length).toBeGreaterThan(whole.labels.length);
    // The same letters under another plate: a box in another corner covers other names, and no box covers none.
    const elsewhere = buildPlateOnly(input({ ...state, corner: 'bl' }), measure).plate;
    expect(overlayOf(letters, elsewhere)).toEqual(built({ ...state, corner: 'bl' }));
    const none = buildPlateOnly(input(layers({ countryNames: true, degrees: true })), measure).plate;
    expect(overlayOf(letters, none).labels).toEqual(letters);
  });
});

describe('drawing what is over a map', () => {
  test('each letter of a name is drawn at its place and turn, in the colour of its kind', () => {
    const overlay: Overlay = {
      marks: [],
      labels: [
        { kind: 'country', text: 'AB', size: 12, glyphs: [{ ch: 'A', x: 10, y: 20, angle: 0 }, { ch: 'B', x: 30, y: 25, angle: 0.5 }], discs: [] },
        { kind: 'sea', text: 'c', size: 9, glyphs: [{ ch: 'c', x: 50, y: 60, angle: 0 }], discs: [] },
        { kind: 'degree', text: '0°', size: 9, glyphs: [{ ch: '0', x: 70, y: 80, angle: 0 }], discs: [] },
      ],
      plate: { frame: null, frameWidth: 1, hairline: 1, box: null, legend: null, credit: null },
    };
    const { ctx, ops } = recording();
    drawOverlay(ctx, overlay, style);
    expect(ops.map((o) => [o.op, o.args[0], o.fill])).toEqual([['fillText', 'A', style.labels], ['fillText', 'B', style.labels], ['fillText', 'c', style.seaLabels], ['fillText', '0', style.ink]]);
    expect(ops[0]).toMatchObject({ args: ['A', 10, 20], at: [0, 0, 0] });
    expect(ops[1]).toMatchObject({ args: ['B', 0, 0], at: [30, 25, 0.5] });
    expect(ops[0]!.font).toMatch(/^500 12px Jost/);
    expect(ops[2]!.font).toMatch(/^italic 400 9px Jost/);
    // The turn of one letter is not left on for the next.
    expect(ops[2]!.at).toEqual([0, 0, 0]);
  });

  test('over a picture of the Earth a name has an edge under each letter, and what is on the page has none', () => {
    const onMap = overPicture(style);
    const { plate } = built(layers({ titleBox: true }));
    const overlay: Overlay = {
      marks: [],
      labels: [
        { kind: 'country', text: 'AB', size: 12, glyphs: [{ ch: 'A', x: 10, y: 20, angle: 0 }, { ch: 'B', x: 30, y: 25, angle: 0.5 }], discs: [] },
        { kind: 'sea', text: 'c', size: 9, glyphs: [{ ch: 'c', x: 50, y: 60, angle: 0 }], discs: [] },
        { kind: 'degree', text: '0°', size: 9, glyphs: [{ ch: '0', x: 70, y: 80, angle: 0 }], discs: [] },
      ],
      plate,
    };
    const { ctx, ops } = recording();
    drawOverlay(ctx, overlay, style, onMap);
    const letters = ops.filter((o) => o.op === 'fillText' || o.op === 'strokeText');
    // Each letter of a name: its edge, then itself over it. The degree is beside the map, on the page, and has no edge.
    expect(letters.slice(0, 7).map((o) => [o.op, o.args[0]])).toEqual([['strokeText', 'A'], ['fillText', 'A'], ['strokeText', 'B'], ['fillText', 'B'], ['strokeText', 'c'], ['fillText', 'c'], ['fillText', '0']]);
    expect(letters[0]).toMatchObject({ stroke: onMap.labelEdge, width: 2, args: ['A', 10, 20] });
    expect(letters[2]).toMatchObject({ args: ['B', 0, 0], at: [30, 25, 0.5] });
    expect(letters[4]!.width).toBeCloseTo(1.5, 6);
    expect([letters[1]!.fill, letters[5]!.fill, letters[6]!.fill]).toEqual([onMap.over, onMap.over, style.ink]);
    // The title box is the page's, in the page's colours, and none of its letters is edged.
    const box = ops.filter((o) => o.op === 'fillRect');
    expect(box.map((o) => o.fill)).toEqual([style.box]);
    expect(letters.slice(7).every((o) => o.op === 'fillText' && o.fill === style.ink)).toBe(true);
    expect(letters.length).toBeGreaterThan(8);
  });

  test('on a map that is drawn no letter has an edge', () => {
    const { ctx, ops } = recording();
    drawOverlay(ctx, { marks: [], labels: [{ kind: 'country', text: 'A', size: 12, glyphs: [{ ch: 'A', x: 10, y: 20, angle: 0 }], discs: [] }], plate: { frame: null, frameWidth: 1, hairline: 1, box: null, legend: null, credit: null } }, style);
    expect(ops.map((o) => o.op)).toEqual(['fillText']);
  });

  test('the frame is a line in the page\'s ink, and the box is the page\'s colour with its lines lettered about its middle', () => {
    const { plate } = built(layers({ frame: true, titleBox: true }));
    const { ctx, ops } = recording();
    drawOverlay(ctx, { labels: [], marks: [], plate }, style);
    const [frame, fill, edge] = ops;
    expect(frame).toMatchObject({ op: 'strokeRect', stroke: style.ink, width: plate.frameWidth, args: [plate.frame!.x, plate.frame!.y, plate.frame!.width, plate.frame!.height] });
    expect(fill).toMatchObject({ op: 'fillRect', fill: style.background, args: [plate.box!.x, plate.box!.y, plate.box!.width, plate.box!.height] });
    expect(edge).toMatchObject({ op: 'strokeRect', stroke: style.ink, width: plate.hairline });
    expect(ops.some((o) => o.op === 'stroke')).toBe(true);
    const letters = ops.filter((o) => o.op === 'fillText');
    expect(letters.map((o) => o.args[0]).join('')).toBe(plate.box!.lines.map((line) => line.text).join(''));
    expect(letters.every((o) => o.fill === style.ink)).toBe(true);
    // The title: its letters are 6 wide here with the line's space between, and their middle is the box's.
    const title = plate.box!.lines[0]!;
    const xs = letters.slice(0, title.text.length).map((o) => o.args[1] as number);
    expect((xs[0]! + xs.at(-1)! + 6) / 2).toBeCloseTo(plate.box!.x + plate.box!.width / 2, 6);
    expect(xs[1]! - xs[0]!).toBeCloseTo(6 + title.gap, 6);
    expect(letters[0]!.font).toMatch(/^700 /);
  });
});
