import { describe, expect, test } from 'vitest';
import { BODIES, BODY_IDS, type BodyId } from '../src/bodies/body';
import { legendSections, patchColour, sourcesOf } from '../src/plate/legend';
import { bodyStyle, mapStyle } from '../src/render/style';
import { DEFAULT_LAYERS, DEFAULT_MAP_LAYERS, grounded, type Corner, type LayerState } from '../src/layers/layers';
import { buildPlate, FRAME_MARGIN, paddingFor, settingsLine, titleFor, type Plate, type Rect } from '../src/plate/plate';
import { compile, stateForStop } from '../src/projections/compile';
import { computeScreen, mapSize, PADDING } from '../src/screen/screen';
import { stopOf } from './stopOf';
import { VIEW } from './sceneSupport';

const BANDED = BODY_IDS.filter((id): id is Exclude<BodyId, 'earth'> => id !== 'earth');
const measure = (text: string) => 0.6 * text.length;
const layers = (on: Partial<LayerState['on']>, rest: Partial<LayerState> = {}): LayerState => ({ ...DEFAULT_LAYERS, ...rest, on: { ...DEFAULT_LAYERS.on, ...on } });
const bonne = stateForStop(stopOf('bonne'));
const PICTURE: Rect = { x: 100, y: 50, width: 1000, height: 1000 };
const inside = (inner: Rect, outer: Rect) => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
const plate = (on: Partial<LayerState['on']>, rest: Partial<LayerState> = {}, picture = PICTURE): Plate => buildPlate(bonne, stopOf('bonne'), layers(on, rest), picture, measure);
const widthOf = (line: { text: string; size: number; gap: number }) => line.size * measure(line.text) + line.gap * (line.text.length - 1);

describe('the margin', () => {
  test('a frame has more margin round the map, and the fit can be given any margin', () => {
    expect(paddingFor(DEFAULT_LAYERS)).toBe(PADDING);
    expect(paddingFor(layers({ frame: true }))).toBe(PADDING + FRAME_MARGIN);
    // The map as it is explored has no frame.
    expect(paddingFor(DEFAULT_MAP_LAYERS)).toBe(PADDING);
    const c = compile(stateForStop(stopOf('equirectangular')));
    expect(computeScreen(c, VIEW)).toEqual(computeScreen(c, VIEW, PADDING));
    const [plain, wide] = [mapSize(c, VIEW), mapSize(c, VIEW, 40)];
    expect(plain.width).toBeCloseTo(VIEW.width - 2 * PADDING, 6);
    expect(wide.width).toBeCloseTo(VIEW.width - 80, 6);
    // Twice as wide as tall, but for a sliver at each pole.
    expect(wide.height).toBeCloseTo(wide.width / 2, -1);
  });
});

describe('the settings of a projection in a line', () => {
  test('its centre, and whatever is not as the projection has it by default', () => {
    expect(settingsLine(bonne)).toBe('Centre 0°');
    expect(settingsLine({ ...bonne, orientation: { lon: 10, lat: 0, tilt: 0 }, params: { ...bonne.params, phi1: 30 } })).toBe('Centre 10°E · Standard parallel 30°');
    expect(settingsLine({ ...bonne, orientation: { lon: -122.5, lat: 0, tilt: 0 } })).toBe('Centre 122.5°W');
    const globe = stateForStop(stopOf('globe'));
    expect(settingsLine({ ...globe, orientation: { lon: 20, lat: -35, tilt: 15 } })).toMatch(/^Centre 20°E 35°S/);
    // A tilt is said where the map can be tilted, and not where it cannot.
    const mercator = stateForStop(stopOf('mercator'));
    expect(settingsLine({ ...mercator, orientation: { lon: 0, lat: 0, tilt: 15 } }, stopOf('mercator').params)).toBe('Centre 0° · Tilt 15°');
    // Mercator is one setting of a cylinder; another setting of it is said.
    expect(settingsLine({ ...mercator, params: { ...mercator.params, spacing: 0.5 } }, stopOf('mercator').params)).toBe('Centre 0° · Vertical spacing 0.5');
    expect(settingsLine({ ...globe, orientation: { lon: 0, lat: 0, tilt: 15 } })).not.toContain('Tilt');
  });
});

describe('the frame and the title box', () => {
  test('with neither there is nothing', () => {
    expect(plate({})).toMatchObject({ frame: null, box: null });
  });

  test('the frame lies just inside the picture', () => {
    const { frame, frameWidth } = plate({ frame: true });
    expect(frame).toEqual({ x: 106, y: 56, width: 988, height: 988 });
    expect(frameWidth).toBeCloseTo(1.6, 9);
    expect(plate({ frame: true }).box).toBeNull();
  });

  test.each(['tl', 'tr', 'bl', 'br'] as Corner[])('the box sits in the %s corner, inside the frame, with all its lines inside it', (corner) => {
    const { frame, box } = plate({ frame: true, titleBox: true }, { corner });
    expect(inside(box!, frame!)).toBe(true);
    const [left, top] = [box!.x - PICTURE.x, box!.y - PICTURE.y];
    const [right, bottom] = [PICTURE.width - left - box!.width, PICTURE.height - top - box!.height];
    expect(corner[1] === 'l' ? left : right).toBeCloseTo(20, 6);
    expect(corner[0] === 't' ? top : bottom).toBeCloseTo(20, 6);
  });

  test.each(['tm', 'bm', 'ml', 'mr', 'mm'] as Corner[])('or at the middle of a side, or of the picture (%s): against that side if any, and half way along', (place) => {
    const { box } = plate({ frame: true, titleBox: true }, { corner: place });
    const [left, top] = [box!.x - PICTURE.x, box!.y - PICTURE.y];
    const [right, bottom] = [PICTURE.width - left - box!.width, PICTURE.height - top - box!.height];
    if (place[0] === 'm') expect(top).toBeCloseTo(bottom, 6);
    else expect(place[0] === 't' ? top : bottom).toBeCloseTo(20, 6);
    if (place[1] === 'm') expect(left).toBeCloseTo(right, 6);
    else expect(place[1] === 'l' ? left : right).toBeCloseTo(20, 6);
  });

  test('the lines of the box are inside it, about its middle', () => {
    const { box } = plate({ frame: true, titleBox: true }, { corner: 'tr' });
    for (const line of box!.lines) {
      expect(line.x).toBeCloseTo(box!.x + box!.width / 2, 6);
      expect(line.y).toBeGreaterThan(box!.y + line.size * 0.5);
      expect(line.y).toBeLessThan(box!.y + box!.height);
      expect(widthOf(line)).toBeLessThanOrEqual(box!.width - 1);
    }
    expect(box!.rule!.y).toBeGreaterThan(box!.lines[0]!.y);
  });

  test('it says the title, the projection and its settings, and where the map is from, top to bottom', () => {
    const { box } = plate({ titleBox: true }, { title: 'The World', subtitle: 'for the hall' });
    expect(box!.lines.map((line) => line.text)).toEqual(['THE WORLD', 'FOR THE HALL', 'BONNE PROJECTION', 'Centre 0°', 'Made with Natural Earth']);
    expect(box!.lines.map((line) => line.weight)).toEqual([700, 500, 500, 400, 400]);
    const ys = box!.lines.map((line) => line.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(box!.lines[0]!.size).toBeGreaterThan(2 * box!.lines[1]!.size);
    // The rule is between what was typed and what is filled in.
    expect(box!.rule!.y).toBeGreaterThan(ys[1]!);
    expect(box!.rule!.y).toBeLessThan(ys[2]! - box!.lines[2]!.size * 0.7);
  });

  test('a title or a subtitle left empty has no line, and the box is that much shorter', () => {
    const both = plate({ titleBox: true }, { subtitle: 'a subtitle' }).box!;
    const one = plate({ titleBox: true }, { subtitle: '  ' }).box!;
    const none = plate({ titleBox: true }, { title: '', subtitle: '' }).box!;
    expect(one.lines.map((line) => line.text)).toEqual(['THE WORLD', 'BONNE PROJECTION', 'Centre 0°', 'Made with Natural Earth']);
    expect(none.lines.map((line) => line.text)).toEqual(['BONNE PROJECTION', 'Centre 0°', 'Made with Natural Earth']);
    expect(one.height).toBeLessThan(both.height);
    expect(none.height).toBeLessThan(one.height);
    expect(none.rule).toBeNull();
  });

  test('a title too long for the box is lettered smaller, and the box is never more than 0.45 of the picture', () => {
    const { box } = plate({ titleBox: true }, { title: 'x'.repeat(80), subtitle: 'y'.repeat(80) });
    expect(box!.width).toBeLessThanOrEqual(0.45 * PICTURE.width + 1e-6);
    for (const line of box!.lines) expect(widthOf(line), line.text).toBeLessThanOrEqual(box!.width - 1);
    expect(box!.lines[0]!.size).toBeLessThan(plate({ titleBox: true }).box!.lines[0]!.size);
    expect(inside(box!, PICTURE)).toBe(true);
  });

  test('in a picture twice the size everything is twice the size', () => {
    const small = plate({ frame: true, titleBox: true });
    const large = plate({ frame: true, titleBox: true }, {}, { x: 200, y: 100, width: 2000, height: 2000 });
    expect(large.frameWidth).toBeCloseTo(2 * small.frameWidth, 9);
    expect(large.box!.width).toBeCloseTo(2 * small.box!.width, 6);
    large.box!.lines.forEach((line, i) => expect(line.size).toBeCloseTo(2 * small.box!.lines[i]!.size, 6));
  });
});

describe('a picture of another world', () => {
  test('the legend of another world is its heights, highest first, and its sources are its own', () => {
    const [section] = legendSections(DEFAULT_LAYERS, BODIES.mars);
    expect(section!.title).toBe('Height');
    expect(section!.rows.map((row) => row.text)).toEqual(['over 8000 m', '4000 – 8000 m', '2000 – 4000 m', '500 – 2000 m', '-1000 – 500 m', '-2500 – -1000 m', '-4000 – -2500 m', 'under -4000 m']);
    expect(section!.rows.map((row) => row.sample)).toEqual([7, 6, 5, 4, 3, 2, 1, 0].map((index) => ({ patch: 'bands', index })));
    expect(legendSections({ ...DEFAULT_LAYERS, on: { ...DEFAULT_LAYERS.on, height: false } }, BODIES.mars)).toEqual([]);
    expect(sourcesOf(DEFAULT_LAYERS, BODIES.mars)).toEqual(['NASA MOLA, Mars Global Surveyor']);
    expect(legendSections(DEFAULT_LAYERS)).toEqual(legendSections(DEFAULT_LAYERS, BODIES.earth));
    expect(patchColour(bodyStyle(mapStyle('light'), BODIES.mars), { patch: 'bands', index: 0 })).toBe('#f3e2c8');
    expect(patchColour(bodyStyle(mapStyle('light'), BODIES.mars), { patch: 'bands', index: 7 })).toBe('#f4efe9');
  });

  test.each(BANDED)('the title that is offered, the legend and the source of %s are its own', (id) => {
    const body = BODIES[id];
    expect(titleFor(DEFAULT_LAYERS, body)).toBe(body.name);
    const [section] = legendSections(DEFAULT_LAYERS, body);
    expect(section!.rows).toHaveLength(8);
    expect([section!.rows[0]!.text, section!.rows[7]!.text]).toEqual([`over ${body.bands!.levels[6]} m`, `under ${body.bands!.levels[0]} m`]);
    expect(sourcesOf(DEFAULT_LAYERS, body)).toEqual([body.source]);
  });

  test.each(BANDED)('%s on its picture from space names whose picture it is, and has no legend of heights', (id) => {
    const body = BODIES[id];
    const pictured = grounded({ ...DEFAULT_LAYERS, ground: 'satellite' });
    expect(sourcesOf(pictured, body)).toEqual([body.picture.credit]);
    expect(legendSections(pictured, body)).toEqual([]);
    // The Earth names its picture after Natural Earth, whose coast is on it still.
    expect(sourcesOf(pictured, BODIES.earth)).toEqual(['Natural Earth', 'NASA Blue Marble']);
  });

  test('its legend has nothing of the Earth, whatever is switched on', () => {
    const every = { ...DEFAULT_LAYERS, cover: 'biomes' as const, on: Object.fromEntries(Object.keys(DEFAULT_LAYERS.on).map((id) => [id, true])) as LayerState['on'] };
    expect(legendSections(every, BODIES.mars).map((section) => section.title)).toEqual(['Height']);
    expect(sourcesOf(every, BODIES.mars)).toEqual(['NASA MOLA, Mars Global Surveyor']);
  });

  test('a picture of another world is titled with its name where the title was left alone', () => {
    expect(titleFor(DEFAULT_LAYERS, BODIES.mars)).toBe('Mars');
    expect(titleFor(DEFAULT_LAYERS, BODIES.earth)).toBe('The World');
    expect(titleFor({ ...DEFAULT_LAYERS, title: 'Ares' }, BODIES.mars)).toBe('Ares');
  });

  test('its title box has its name and whose its data is, and with no box its legend says whose', () => {
    const boxed = buildPlate(bonne, stopOf('bonne'), layers({ titleBox: true }), PICTURE, measure, BODIES.mars);
    expect(boxed.box!.lines[0]!.text).toBe('MARS');
    expect(boxed.box!.lines.at(-1)!.text).toBe('Data: NASA MOLA, Mars Global Surveyor');
    expect(boxed.legend!.texts[0]!.text).toBe('HEIGHT');
    expect(boxed.legend!.texts.some((line) => line.text.includes('MOLA'))).toBe(false);
    const bare = buildPlate(bonne, stopOf('bonne'), layers({}), PICTURE, measure, BODIES.mars);
    expect(bare.legend!.texts.at(-1)!.text).toBe('Data: NASA MOLA, Mars Global Surveyor');
    // With neither box, a line at the foot of the picture.
    const neither = buildPlate(bonne, stopOf('bonne'), layers({ legend: false }), PICTURE, measure, BODIES.mars);
    expect(neither.credit!.text).toBe('Data: NASA MOLA, Mars Global Surveyor');
    // And the Earth's is as it was, with no world given or with the Earth.
    expect(buildPlate(bonne, stopOf('bonne'), layers({ titleBox: true }), PICTURE, measure, BODIES.earth)).toEqual(plate({ titleBox: true }));
    expect(plate({ titleBox: true }).box!.lines.at(-1)!.text).toBe('Made with Natural Earth');
  });
});
