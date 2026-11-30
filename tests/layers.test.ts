import { geoArea, geoLength } from 'd3-geo';
import { neighbors } from 'topojson-client';
import { describe, expect, test } from 'vitest';
import { COAST, GRATICULE, LAND } from '../src/data/land';
import { BORDERS, colourIndex, POLITICAL, politicalOf } from '../src/data/countries';
import { loadDetail } from '../src/data/detail';
import { loadWater, RIVER_WEIGHTS } from '../src/data/water';
import { BODIES } from '../src/bodies/body';
import { COARSE } from '../src/layers/layers';
import { loadWaterFor, NO_DATA, withWater } from '../src/layers/mapData';
import politicalColours from '../src/data/politicalColours.json';
import { DEFAULT_LAYERS, DEFAULT_MAP_LAYERS, DEFAULT_PRINT, DRAW_ORDER, EARTH_ONLY, forBody, GROUND_NAMES, GROUNDS, grounded, LAYER_NAMES, layerNames, pictureLayers, referenceCircles, sceneLayers, UNDER_GROUND, type LayerState, type MapData } from '../src/layers/layers';
import { pictureOf } from '../src/export/render';
import { hasStandardLines, standardLines } from '../src/layers/standardLines';
import type { Scene, ScenePiece } from '../src/morph/scene';
import { compile, stateForStop } from '../src/projections/compile';
import type { CompiledProjection, LonLat, Orientation } from '../src/projections/types';
import { drawScene } from '../src/render/draw';
import { bodyStyle, mapStyle } from '../src/render/style';
import { stopOf } from './stopOf';

const compiled = (id: string, orientation: Partial<Orientation> = {}, params: Record<string, number> = {}): CompiledProjection => {
  const state = stateForStop(stopOf(id));
  return compile({ ...state, params: { ...state.params, ...params }, orientation: { ...state.orientation, ...orientation } });
};
const with_ = (on: Partial<LayerState['on']>, rest: Partial<LayerState> = {}): LayerState => ({ ...DEFAULT_LAYERS, ...rest, on: { ...DEFAULT_LAYERS.on, ...on } });
const NONE: GeoJSON.GeometryCollection = { type: 'GeometryCollection', geometries: [] };

describe('countries', () => {
  const SCALES = ['110m', '50m', '10m'] as const;

  test.each(SCALES)('at %s every country has one of five colours, and no two with a border between them have the same', async (scale) => {
    const topology = (await loadDetail(scale)).topology as any;
    const colours = colourIndex(topology);
    const geometries = topology.objects.countries.geometries;
    expect(colours).toHaveLength(geometries.length);
    expect(Math.min(...colours)).toBe(0);
    expect(Math.max(...colours)).toBe(4);
    neighbors(geometries).forEach((near: number[], i: number) => {
      // A country in several pieces can come out as a neighbour of itself.
      for (const j of near) if (j !== i) expect(colours[j], `${geometries[i].properties?.name} and ${geometries[j].properties?.name}`).not.toBe(colours[i]);
    });
    // Each colour is used a fair amount: the map is not one colour with a few specks.
    for (let c = 0; c < 5; c++) expect(colours.filter((v) => v === c).length, `colour ${c}`).toBeGreaterThan(10);
  });

  test('a country has the same colour at every scale, and every country has one chosen for it', async () => {
    const byName = new Map<string, number>();
    for (const scale of SCALES) {
      const topology = (await loadDetail(scale)).topology as any;
      const colours = colourIndex(topology);
      topology.objects.countries.geometries.forEach((country: any, i: number) => {
        const name = country.properties.name as string;
        expect(politicalColours, name).toHaveProperty([name]);
        if (byName.has(name)) expect(colours[i], `${name} at ${scale}`).toBe(byName.get(name));
        byName.set(name, colours[i]!);
      });
    }
    expect(byName.size).toBeGreaterThan(240);
  });

  test('the political layers are the countries by colour, and together all of the land the countries have', () => {
    expect(POLITICAL).toHaveLength(5);
    for (const layer of POLITICAL) expect(layer.type).toBe('MultiPolygon');
    const polygons = POLITICAL.reduce((sum, layer) => sum + layer.coordinates.length, 0);
    expect(polygons).toBeGreaterThan(177);
  });

  test('the borders are the lines between countries only: no coast is among them', () => {
    expect(BORDERS.type).toBe('MultiLineString');
    expect(geoLength(BORDERS)).toBeGreaterThan(1);
    // Shorter than the coasts, which they would be longer than by far if the coasts were among them.
    expect(geoLength(BORDERS)).toBeLessThan(0.7 * geoLength(COAST as any));
  });
});

describe('standard lines', () => {
  const frameLats = (c: CompiledProjection) => standardLines(c)!.coordinates.map((line) => line.map((p) => c.toFrame(p as LonLat)[1]));

  test('a conic has its two standard parallels, in its own frame', () => {
    const albers = compiled('albers');
    const lines = frameLats(albers);
    expect(lines).toHaveLength(2);
    for (const lat of lines[0]!) expect(lat).toBeCloseTo(29.5, 6);
    for (const lat of lines[1]!) expect(lat).toBeCloseTo(45.5, 6);
    // All the way round, in short steps.
    expect(lines[0]!.length).toBeGreaterThan(100);
    // One parallel where the two are the same.
    expect(frameLats(compiled('albers', {}, { p1: 40, p2: 40 }))).toHaveLength(1);
  });

  test('a cylindrical map has the parallel of true scale north and south, or the equator alone, and they tilt with the map', () => {
    const behrmann = frameLats(compiled('behrmann'));
    expect(behrmann.map((line) => Math.round(line[0]!))).toEqual([30, -30]);
    expect(frameLats(compiled('mercator')).map((line) => Math.round(line[0]!))).toEqual([0]);
    const tilted = compiled('gall-peters', { lon: 20, lat: 10, tilt: 40 });
    for (const line of frameLats(tilted)) for (const lat of line) expect(Math.abs(lat)).toBeCloseTo(45, 6);
    // On the Earth they are no longer parallels of latitude.
    const onEarth = standardLines(tilted)!.coordinates[0]!.map((p) => p[1]!);
    expect(Math.max(...onEarth) - Math.min(...onEarth)).toBeGreaterThan(20);
  });

  test('a map with none has none, and the same map gives the same lines, the very object', () => {
    for (const id of ['mollweide', 'globe', 'stereographic', 'goode', 'peirce', 'miller']) {
      expect(standardLines(compiled(id)), id).toBeNull();
      expect(hasStandardLines(stopOf(id).defId), id).toBe(false);
    }
    for (const id of ['albers', 'lambert-conformal', 'mercator', 'behrmann']) expect(hasStandardLines(stopOf(id).defId), id).toBe(true);
    expect(standardLines(compiled('albers'))).toBe(standardLines(compiled('albers')));
    expect(standardLines(compiled('albers', { lon: 30 }))).not.toBe(standardLines(compiled('albers')));
    expect(standardLines(compiled('albers', {}, { p1: 20 }))).not.toBe(standardLines(compiled('albers')));
  });
});

describe('the layers of a scene', () => {
  const mollweide = compiled('mollweide');

  test('by default: sea, land, graticule, coast and drawings', () => {
    const layers = sceneLayers(DEFAULT_LAYERS, [mollweide], NONE);
    expect(Object.keys(layers).sort()).toEqual(['coast', 'drawings', 'graticule', 'land', 'ocean']);

    expect(layers.land).toBe(LAND);
    expect(layers.coast).toBe(COAST);
    expect(layers.drawings).toBe(NONE);
    expect(DEFAULT_MAP_LAYERS.on).toEqual({ land: true, height: true, coast: true, graticule: true, borders: false, political: false, tissot: false, standard: false, reference: false, drawings: true });
    // Of what only a picture has, nothing is on but the legend, which has nothing to say until something else is.
    expect(Object.entries(DEFAULT_PRINT.on).filter(([, on]) => on)).toEqual([['legend', true]]);
    expect(DEFAULT_LAYERS.on).toEqual({ ...DEFAULT_MAP_LAYERS.on, ...DEFAULT_PRINT.on });
    expect(DEFAULT_LAYERS.graticuleStep).toBe(10);
    expect(DEFAULT_LAYERS).toMatchObject({ graticuleUnder: false, cover: 'none', smallestName: 4, title: 'The World', subtitle: '', corner: 'tr', legendCorner: 'bl' });
  });

  test('a layer turned off is not there, and the same layers give the very same objects, for the cuts to keep what they have prepared', () => {
    const off = sceneLayers(with_({ land: false, coast: false, graticule: false, drawings: false }), [mollweide], NONE);
    expect(Object.keys(off)).toEqual(['ocean']);
    const [a, b] = [sceneLayers(with_({ borders: true, reference: true }), [mollweide], NONE), sceneLayers(with_({ borders: true, reference: true }), [mollweide], NONE)];
    for (const name of Object.keys(a)) expect(a[name], name).toBe(b[name]);
    expect(a.borders).toBe(BORDERS);
  });

  test('the political colours take the land\'s place', () => {
    const layers = sceneLayers(with_({ political: true }), [mollweide], NONE);
    expect(Object.keys(layers).filter((name) => name.startsWith('political')).sort()).toEqual(['political0', 'political1', 'political2', 'political3', 'political4']);
    expect(layers.land).toBeUndefined();
    expect(layers.political2).toBe(POLITICAL[2]);
  });

  test('the graticule is as fine as asked', () => {
    const count = (step: 10 | 15 | 30) => (sceneLayers(with_({}, { graticuleStep: step }), [mollweide], NONE).graticule as GeoJSON.MultiLineString).coordinates.length;
    expect(count(10)).toBeGreaterThan(count(15));
    expect(count(15)).toBeGreaterThan(count(30));
    expect(sceneLayers(with_({}, { graticuleStep: 30 }), [mollweide], NONE).graticule).toBe(sceneLayers(with_({}, { graticuleStep: 30 }), [mollweide], NONE).graticule);
    // At ten degrees it is d3's own: only each ninetieth meridian runs to the poles, where all of them would crowd together.
    const ten = sceneLayers(DEFAULT_LAYERS, [mollweide], NONE).graticule as GeoJSON.MultiLineString;
    expect(ten.coordinates).toEqual((GRATICULE as GeoJSON.MultiLineString).coordinates);
    for (const step of [15, 30] as const) {
      const lines = (sceneLayers(with_({}, { graticuleStep: step }), [mollweide], NONE).graticule as GeoJSON.MultiLineString).coordinates;
      const toPole = lines.filter((line) => Math.abs(line.at(-1)![1]!) > 89.9 || Math.abs(line[0]![1]!) > 89.9);
      expect(toPole, `${step}`).toHaveLength(4);
    }
  });

  test('rivers, lakes and depths are there once they have been fetched, and not before', async () => {
    const on = with_({ rivers: true, lakes: true, depth: true });
    // Nothing has been fetched: the map is drawn without them, from the very data it had.
    expect(withWater(COARSE, '110m')).toBe(COARSE);
    expect(Object.keys(sceneLayers(on, [mollweide], NONE, withWater(COARSE, '110m'))).sort()).toEqual(['coast', 'drawings', 'graticule', 'land', 'ocean']);
    // All that is asked for is already there for a map with none of them on.
    expect(loadWaterFor(DEFAULT_LAYERS.on, '110m')).toBeNull();
    await loadWaterFor(on.on, '110m');
    expect(loadWaterFor(on.on, '110m')).toBeNull();
    const data = withWater(COARSE, '110m');
    expect(withWater(COARSE, '110m')).toBe(data);
    expect(data.land).toBe(LAND);
    const layers = sceneLayers(on, [mollweide], NONE, data);
    expect([layers.rivers0, layers.rivers1, layers.rivers2, layers.rivers3]).toEqual(await loadWater('rivers', '110m'));
    expect(layers.lakes).toBe(await loadWater('lakes', '110m'));
    const depth = await loadWater('depth', '110m');
    expect([layers.depth0, layers.depth1, layers.depth2, layers.depth3]).toEqual(depth);
    // Off, they are not there though the data is.
    expect(Object.keys(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE, data)).sort()).toEqual(['coast', 'drawings', 'graticule', 'land', 'ocean']);
    expect(Object.keys(sceneLayers(with_({ lakes: true }), [mollweide], NONE, data)).sort()).toEqual(['coast', 'drawings', 'graticule', 'lakes', 'land', 'ocean']);
  });

  test('the graticule can lie under the land, as a layer of another name', () => {
    const under = sceneLayers(with_({}, { graticuleUnder: true }), [mollweide], NONE);
    expect(under.graticule).toBeUndefined();
    expect(under.graticuleUnder).toBe(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE).graticule);
    expect(sceneLayers(with_({ graticule: false }, { graticuleUnder: true }), [mollweide], NONE).graticuleUnder).toBeUndefined();
  });

  test('the reference circles are the equator, the tropics and the polar circles', () => {
    const reference = sceneLayers(with_({ reference: true }), [mollweide], NONE).reference as GeoJSON.MultiLineString;
    expect(reference.coordinates.map((line) => +line[0]![1]!.toFixed(2))).toEqual([0, 23.44, -23.44, 66.56, -66.56]);
  });

  test('standard lines: the map\'s own at rest; in a morph the lines of the maps left and of the map arrived at, apart', () => {
    const [albers, mercator] = [compiled('albers'), compiled('mercator')];
    const on = with_({ standard: true });
    expect(sceneLayers(on, [albers], NONE).standard).toBe(standardLines(albers));
    expect(sceneLayers(on, [mollweide], NONE).standard).toBeUndefined();
    // The last map given is the one the morph is going to.
    const morph = sceneLayers(on, [albers, mercator], NONE);
    expect(morph.standard).toBeUndefined();
    expect(morph.standardOut).toBe(standardLines(albers));
    expect(morph.standardIn).toBe(standardLines(mercator));
    const leaving = sceneLayers(on, [albers, mollweide], NONE);
    expect(leaving.standardOut).toBe(standardLines(albers));
    expect(leaving.standardIn).toBeUndefined();
    // Off, there are none.
    expect(Object.keys(sceneLayers(DEFAULT_LAYERS, [albers, mercator], NONE)).some((name) => name.startsWith('standard'))).toBe(false);
  });
});

describe('drawing the layers', () => {
  const style = mapStyle('light');
  type Op = { op: 'fill' | 'stroke'; style: string; width: number; dash: number[] };
  function recording() {
    const ops: Op[] = [];
    let dash: number[] = [];
    const ctx: any = {
      canvas: { width: 100, height: 100 }, fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, lineJoin: '', lineCap: '',
      getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), setTransform: () => {}, save: () => {}, restore: () => {}, clip: () => {},
      beginPath: () => {}, closePath: () => {}, moveTo: () => {}, lineTo: () => {}, arc: () => {}, fillRect: () => {},
      setLineDash: (d: number[]) => void (dash = d),
      fill: () => void ops.push({ op: 'fill', style: ctx.fillStyle, width: 0, dash: [] }),
      stroke: () => void ops.push({ op: 'stroke', style: ctx.strokeStyle, width: ctx.lineWidth, dash: [...dash] }),
    };
    return { ctx: ctx as CanvasRenderingContext2D, ops };
  }
  const piece = (closed: boolean): ScenePiece => ({ closed, src: new Float32Array([0, 0, 10, 0, 10, 10]), dst: new Float32Array([0, 0, 10, 0, 10, 10]), ringStarts: new Uint32Array([0]), alphaSrc: 1, alphaDst: 1, behind: false, out: false });
  const sceneOf = (names: string[]): Scene => ({ layers: Object.fromEntries(names.map((name) => [name, [piece(!/graticule|reference|borders|coast|standard|rivers/.test(name))]])), indicatrices: [] });
  /** The same scene as a map at rest has it: each piece the same at both ends. */
  const atRest = (scene: Scene): Scene => ({ ...scene, layers: Object.fromEntries(Object.entries(scene.layers).map(([name, pieces]) => [name, pieces.map((p) => ({ ...p, dst: p.src }))])) });

  test('the sea deepens in its four colours under the land, rivers run under the lakes from hairlines to their full weight, and a lake is the sea\'s colour with no shore', () => {
    const { ctx, ops } = recording();
    drawScene(ctx, atRest(sceneOf(['ocean', 'depth0', 'depth1', 'depth2', 'depth3', 'graticuleUnder', 'land', 'rivers0', 'rivers1', 'rivers2', 'rivers3', 'lakes', 'coast'])), 0, style);
    const colours = ops.map((o) => o.style).filter((s, i, all) => s !== all[i - 1]);
    expect(colours).toEqual([style.ocean, ...style.depth, style.graticule, style.land, style.rivers, style.ocean, style.coast]);
    const strokes = ops.filter((o) => o.op === 'stroke' && o.style === style.rivers).map((o) => o.width);
    expect(strokes).toEqual(RIVER_WEIGHTS.map((weight) => weight * style.riversWidth));
    expect(strokes[0]!).toBeLessThan(style.riversWidth / 2);
  });

  test('a map at rest is filled exactly: each layer as one shape with no line round it, so nothing is larger than its outline', () => {
    const names = ['ocean', 'depth0', 'land', 'political1', 'lakes'];
    const drawn = (scene: Scene, t: number) => {
      const { ctx, ops } = recording();
      drawScene(ctx, scene, t, style);
      return ops.filter((o) => o.op === 'fill' || o.op === 'stroke').map((o) => `${o.op} ${o.style}`);
    };
    // The countries are first filled together in the land's colour, so that where two of them meet it is land that shows between.
    expect(drawn(atRest(sceneOf(names)), 0)).toEqual([style.ocean, style.depth[0], style.land, style.land, style.political[1], style.ocean].map((colour) => `fill ${colour}`));
    // A map on its way somewhere has no such ground, which is not worth its cost in a frame that the next will paint over.
    const quick = recording();
    drawScene(quick.ctx, atRest(sceneOf(names)), 0, style, { quick: true });
    expect(quick.ops.filter((o) => o.op === 'fill').map((o) => o.style)).toEqual([style.ocean, style.depth[0], style.land, style.political[1], style.ocean]);
    // Nor has a morph, which is otherwise filled the same.
    expect(drawn(sceneOf(names), 0.5)).toEqual([style.ocean, style.depth[0], style.land, style.political[1], style.ocean].map((colour) => `fill ${colour}`));
  });

  test('bottom to top: sea, land or the political colours, graticule, reference circles, borders, coast, standard lines, drawings', () => {
    const numbered = (name: string, count: number) => Array.from({ length: count }, (_, i) => `${name}${i}`);
    expect(DRAW_ORDER.map((entry) => entry.layer)).toEqual([
      // Another world's bands lie on its lowest ground, which is where the sea is.
      'ocean', ...numbered('band', 7), ...numbered('depth', 4), 'graticuleUnder', 'land', 'countries', ...numbered('political', 5),
      // What colours the land in place of the countries, and the ice over it all.
      ...numbered('height', 6), ...numbered('biomes', 14), ...numbered('climate', 13), 'ice',
      ...numbered('rivers', 4), 'lakes', 'graticule', 'zonesOdd', 'zonesPart', 'zoneLines', 'reference', 'dateLine', 'provinces', 'borders', 'coast', 'plates',
      'standardOut', 'standardIn', 'standard', 'drawings',
    ]);
    const { ctx, ops } = recording();
    drawScene(ctx, sceneOf(['ocean', 'political0', 'political3', 'graticule', 'reference', 'borders', 'coast', 'standard', 'drawings']), 1, style);
    const colours = ops.map((o) => o.style).filter((s, i, all) => s !== all[i - 1]);
    expect(colours).toEqual([style.ocean, style.political[0], style.political[3], style.graticule, style.reference, style.borders, style.coast, style.standard, style.accentFill]);
    // The reference circles are dashed, and nothing after them is.
    expect(ops.find((o) => o.style === style.reference)!.dash.length).toBeGreaterThan(0);
    expect(ops.find((o) => o.style === style.borders)!.dash).toEqual([]);
    expect(ops.find((o) => o.style === style.coast)!.dash).toEqual([]);
  });

  test('in a morph the standard lines of the map left thin away as those of the map arrived at grow', () => {
    const widths = (t: number) => {
      const { ctx, ops } = recording();
      drawScene(ctx, sceneOf(['ocean', 'standardOut', 'standardIn']), t, style);
      return ops.filter((o) => o.style === style.standard).map((o) => o.width);
    };
    expect(widths(0.25)).toEqual([0.75 * style.standardWidth, 0.25 * style.standardWidth]);
    expect(widths(0.5)).toEqual([0.5 * style.standardWidth, 0.5 * style.standardWidth]);
    // At the ends only one of them is drawn at all.
    expect(widths(0)).toEqual([style.standardWidth]);
    expect(widths(1)).toEqual([style.standardWidth]);
  });
});

describe('the land, at the finest scale', () => {
  test('no piece of land covers more than half the world, at any scale', async () => {
    for (const level of ['110m', '50m', '10m'] as const) {
      const { land } = await loadDetail(level);
      let pieces = 0;
      for (const feature of (land as GeoJSON.FeatureCollection).features) {
        for (const polygon of (feature.geometry as GeoJSON.MultiPolygon).coordinates) {
          pieces++;
          expect(geoArea({ type: 'Polygon', coordinates: polygon }), level).toBeLessThan(2 * Math.PI);
        }
      }
      expect(pieces, level).toBeGreaterThan(100);
    }
  });
});

describe('the countries by colour, at the finest scale', () => {
  test('no country covers more than half the world: an islet too small to have an inside is not turned into everything but itself', async () => {
    const topology = (await loadDetail('10m')).topology;
    for (const colour of politicalOf(topology)) {
      for (const polygon of colour.coordinates) expect(geoArea({ type: 'Polygon', coordinates: polygon })).toBeLessThan(2 * Math.PI);
    }
  });
});

describe('the ground of a picture', () => {
  const satellite = (on: Partial<LayerState['on']> = {}, rest: Partial<LayerState> = {}) => with_(on, { ground: 'satellite', ...rest });

  test('is drawn unless it is chosen', () => {
    expect(DEFAULT_PRINT.ground).toBe('drawn');
    expect(GROUNDS).toEqual(['drawn', 'satellite']);
    expect(GROUND_NAMES).toEqual({ drawn: 'Drawn', satellite: 'Satellite' });
  });

  test('a satellite picture takes the place of the fills, and of nothing else', () => {
    const all = satellite({ land: true, political: true, depth: true, lakes: true, ice: true, rivers: true, borders: true, coast: true }, { cover: 'biomes' });
    const g = grounded(all);
    expect(g.cover).toBe('none');
    for (const id of UNDER_GROUND) expect(g.on[id]).toBe(false);
    expect([g.on.rivers, g.on.borders, g.on.coast, g.on.graticule]).toEqual([true, true, true, true]);
    // What was chosen is as it was.
    expect(all.on.depth).toBe(true);
    expect(all.cover).toBe('biomes');
    const drawn: LayerState = { ...all, ground: 'drawn' };
    expect(grounded(drawn)).toBe(drawn);
  });

  test('its scene has the sea for an outline and no land', () => {
    const layers = sceneLayers(grounded(satellite({ political: true })), [compiled('robinson')], NONE);
    expect(Object.keys(layers)).toEqual(expect.arrayContaining(['ocean', 'coast', 'graticule']));
    expect(Object.keys(layers).filter((name) => /^(land|political|depth|lakes|ice)/.test(name))).toEqual([]);
  });

  test('a graticule under the land has the land with it, as a shore to stop at, and is painted outside it', () => {
    const land = sceneLayers(DEFAULT_LAYERS, [compiled('robinson')], NONE).land;
    const under = sceneLayers(grounded(satellite({}, { graticuleUnder: true })), [compiled('robinson')], NONE);
    expect(under.shore).toBe(land);
    expect(under.land).toBeUndefined();
    // Over the land it needs none, and neither does a graticule that is off, nor a ground that is drawn: its land covers the lines.
    expect(sceneLayers(grounded(satellite()), [compiled('robinson')], NONE).shore).toBeUndefined();
    expect(sceneLayers(grounded(satellite({ graticule: false }, { graticuleUnder: true })), [compiled('robinson')], NONE).shore).toBeUndefined();
    expect(sceneLayers(with_({}, { graticuleUnder: true }), [compiled('robinson')], NONE).shore).toBeUndefined();
    // The shore is not painted itself: it is only what the lines are kept outside.
    expect(DRAW_ORDER.find((entry) => entry.layer === 'graticuleUnder')!.outside).toBe('shore');
    expect(DRAW_ORDER.some((entry) => entry.layer === 'shore' || entry.from?.includes('shore'))).toBe(false);
  });

  test('a picture of a map is grounded, and what was chosen for it is not changed', () => {
    const print = { ...DEFAULT_PRINT, ground: 'satellite' as const, cover: 'height' as const, on: { ...DEFAULT_PRINT.on, depth: true } };
    const snap = pictureOf({ layers: DEFAULT_MAP_LAYERS } as never, print);
    expect(snap.layers.ground).toBe('satellite');
    expect([snap.layers.cover, snap.layers.on.depth, snap.layers.on.land]).toEqual(['none', false, false]);
    expect([print.cover, print.on.depth]).toEqual(['height', true]);
    expect(pictureOf({ layers: DEFAULT_MAP_LAYERS } as never, { ...print, ground: 'drawn' }).layers.on.depth).toBe(true);
  });
});

describe('the layers of another world', () => {
  const mars = BODIES.mars;
  const mollweide = compiled('mollweide');
  // Seven polygons of the tests' own: a square about the origin for each band, each within the one before it.
  const [A, B, C, D, E, F, G] = [70, 60, 50, 40, 30, 20, 10].map((r): GeoJSON.Polygon => ({ type: 'Polygon', coordinates: [[[-r, -r], [-r, r], [r, r], [r, -r], [-r, -r]]] }));
  const data: MapData = { ...NO_DATA, bands: [A!, B!, C!, D!, E!, F!, G!] };
  const every = { ...DEFAULT_LAYERS, on: Object.fromEntries(Object.keys(DEFAULT_LAYERS.on).map((id) => [id, true])) as LayerState['on'] };

  test('are its height, and what depends only on the sphere', () => {
    expect(layerNames(BODIES.earth)).toEqual(LAYER_NAMES);
    expect(layerNames(mars)).toEqual([['height', 'Height'], ['graticule', 'Graticule'], ['tissot', 'Tissot indicatrices'], ['standard', 'Standard lines'], ['reference', 'Reference circles'], ['drawings', 'Drawings']]);
    expect(DEFAULT_MAP_LAYERS.on.height).toBe(true);
  });

  test('its scene is its bands over its lowest ground, with nothing of the Earth whatever is switched on', () => {
    const layers = sceneLayers(forBody(every, mars), [mollweide], NONE, data, mars);
    // Mollweide has no parallel of true scale, so no standard lines; the equirectangular map has, and they are a world's too.
    expect(Object.keys(layers).sort()).toEqual(['band0', 'band1', 'band2', 'band3', 'band4', 'band5', 'band6', 'drawings', 'graticule', 'ocean', 'reference']);
    expect(Object.keys(sceneLayers(forBody(every, mars), [compiled('equirectangular')], NONE, data, mars)).sort()).toEqual(['band0', 'band1', 'band2', 'band3', 'band4', 'band5', 'band6', 'drawings', 'graticule', 'ocean', 'reference', 'standard']);
    expect(layers.band3).toBe(D);
    expect(layers.reference).toBe(referenceCircles(25.19));
  });

  test('with Height off it is its lowest ground alone, and Land hidden on the Earth does not hide it', () => {
    const off = { ...DEFAULT_LAYERS, on: { ...DEFAULT_LAYERS.on, height: false } };
    expect(Object.keys(sceneLayers(off, [mollweide], NONE, data, mars)).filter((name) => name.startsWith('band'))).toEqual([]);
    const noLand = { ...DEFAULT_LAYERS, on: { ...DEFAULT_LAYERS.on, land: false } };
    expect(sceneLayers(noLand, [mollweide], NONE, data, mars).band0).toBe(A);
    // And the Earth has no bands, and is as it was.
    expect(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE)).toEqual(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE, COARSE, BODIES.earth));
    expect(Object.keys(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE)).some((name) => name.startsWith('band'))).toBe(false);
  });

  test('before its bands have come it is its lowest ground and its graticule', () => {
    expect(Object.keys(sceneLayers(DEFAULT_LAYERS, [mollweide], NONE, NO_DATA, mars)).sort()).toEqual(['drawings', 'graticule', 'ocean']);
  });

  test('a picture of it has none of the Earth\'s layers, and one of the Earth has all it had', () => {
    const picture = forBody({ ...every, cover: 'biomes', ground: 'satellite' }, mars);
    for (const id of EARTH_ONLY) expect(picture.on[id], id).toBe(false);
    // The ground is as it was chosen: Mars has a picture of itself from space, as the Earth has.
    expect([picture.cover, picture.ground]).toEqual(['none', 'satellite']);
    expect([picture.on.height, picture.on.graticule, picture.on.legend, picture.on.titleBox, picture.on.frame, picture.on.degrees]).toEqual([true, true, true, true, true, true]);
    expect(forBody(every, BODIES.earth)).toBe(every);
  });

  test('the bands are painted straight after the lowest ground, each in its colour', () => {
    const names = DRAW_ORDER.map((entry) => entry.layer);
    expect(names.slice(0, 8)).toEqual(['ocean', 'band0', 'band1', 'band2', 'band3', 'band4', 'band5', 'band6']);
    const style = bodyStyle(mapStyle('light'), mars);
    expect(DRAW_ORDER.slice(1, 8).map((entry) => entry.fill!(style))).toEqual(mars.bands!.colours.slice(1));
  });
});

describe('a picture of a world', () => {
  const map = { layers: DEFAULT_MAP_LAYERS } as never as Parameters<typeof pictureOf>[0];
  const print = { ...DEFAULT_PRINT, ground: 'satellite' as const, cover: 'height' as const, on: { ...DEFAULT_PRINT.on, rivers: true } };

  test('of another world has none of the Earth\'s layers, whatever was chosen for the Earth, and what was chosen is not changed', () => {
    const snap = pictureOf({ ...map, body: 'mars' }, { ...print, ground: 'drawn' });
    expect([snap.body, snap.layers.ground, snap.layers.cover, snap.layers.on.rivers, snap.layers.on.land, snap.layers.on.height]).toEqual(['mars', 'drawn', 'none', false, false, true]);
    expect([print.ground, print.cover, print.on.rivers]).toEqual(['satellite', 'height', true]);
  });

  test('of another world on its picture from space has that for its ground, and its bands of height are not drawn on it', () => {
    const snap = pictureOf({ ...map, body: 'mars' }, print);
    expect([snap.body, snap.layers.ground, snap.layers.cover, snap.layers.on.height, snap.layers.on.graticule]).toEqual(['mars', 'satellite', 'none', false, true]);
    const scene = sceneLayers(snap.layers, [compiled('mollweide')], NONE, { ...COARSE, bands: [{ type: 'MultiPolygon', coordinates: [] } as GeoJSON.MultiPolygon] }, BODIES.mars);
    expect(Object.keys(scene).filter((name) => name.startsWith('band'))).toEqual([]);
    // What was chosen is kept, for when the ground is drawn again.
    expect(DEFAULT_MAP_LAYERS.on.height).toBe(true);
  });

  test('of the Earth is as its ground leaves it', () => {
    const snap = pictureOf({ ...map, body: 'earth' }, print);
    expect(snap.layers).toEqual(grounded(pictureLayers(DEFAULT_MAP_LAYERS, print)));
    expect([snap.body, snap.layers.ground, snap.layers.on.rivers]).toEqual(['earth', 'satellite', true]);
  });
});
