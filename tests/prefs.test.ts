import { describe, expect, test } from 'vitest';
import { DEFAULT_MAP_LAYERS, DEFAULT_PRINT } from '../src/layers/layers';
import { DEFAULT_PREFS, loadPrefs, PREFS_KEY, savePrefs, type Prefs } from '../src/prefs';

/** A store that holds one value, as the browser's does for a key. */
function store(initial: string | null = null) {
  let value = initial;
  return { getItem: (key: string) => (key === PREFS_KEY ? value : null), setItem: (key: string, v: string) => void (key === PREFS_KEY && (value = v)), read: () => value };
}
const stored = (value: unknown) => store(JSON.stringify(value));

describe('preferences', () => {
  test('with nothing kept, they are the defaults', () => {
    expect(loadPrefs(store())).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS).toEqual({ theme: 'auto', overrides: {}, layers: DEFAULT_MAP_LAYERS, print: DEFAULT_PRINT, locator: { surface: true, collapsed: false }, drawMode: 'map', body: 'earth' });
    expect(PREFS_KEY).toBe('map-projections:prefs:v1');
  });

  test('what is saved is read back the same', () => {
    const prefs: Prefs = {
      theme: 'blueprint',
      overrides: { ocean: '#102030', accent: '#AABBCC' },
      layers: { on: { ...DEFAULT_MAP_LAYERS.on, political: true, coast: false, tissot: true }, graticuleStep: 30, graticuleUnder: true },
      print: { on: { ...DEFAULT_PRINT.on, rivers: true, countryNames: true, titleBox: true, plates: true, legend: false }, ground: 'satellite', cover: 'biomes', lineWeight: 0.5, smallestName: 3, title: 'Ma carte', subtitle: 'for the hall', corner: 'bl', legendCorner: 'tm' },
      locator: { surface: false, collapsed: true },
      drawMode: 'globe',
      body: 'mars',
    };
    const s = store();
    savePrefs(prefs, s);
    expect(loadPrefs(s)).toEqual(prefs);
  });

  test('what cannot be read is the defaults, and nothing is thrown', () => {
    for (const bad of ['{not json', '', 'null', '42', '"auto"', '[]']) expect(loadPrefs(store(bad)), bad).toEqual(DEFAULT_PREFS);
    expect(loadPrefs({ getItem: () => { throw new Error('no storage here'); } })).toEqual(DEFAULT_PREFS);
  });

  test('each part that is wrong takes its default, and the rest is kept', () => {
    expect(loadPrefs(stored({ theme: 'neon' }))).toEqual(DEFAULT_PREFS);
    // Nor is a name that every object has a theme.
    for (const theme of ['constructor', 'toString', '__proto__']) expect(loadPrefs(stored({ theme })), theme).toEqual(DEFAULT_PREFS);
    expect(loadPrefs(stored({ theme: 'print', drawMode: 'sideways', locator: { surface: 'yes', collapsed: true } }))).toEqual({ ...DEFAULT_PREFS, theme: 'print', locator: { surface: true, collapsed: true } });
    // A colour has to be six hex digits; a key has to be one of the map's colours.
    expect(loadPrefs(stored({ overrides: { ocean: 'red', land: '#12345', coast: '#abcdef', sky: '#000000', accent: 7 } })).overrides).toEqual({ coast: '#abcdef' });
    // A layer that is not a yes or no, or is missing, is as it is by default; one that is not a layer is dropped.
    const layers = loadPrefs(stored({ layers: { on: { borders: true, land: 'no', clouds: true }, graticuleStep: 20 } })).layers;
    expect(layers).toEqual({ ...DEFAULT_MAP_LAYERS, on: { ...DEFAULT_MAP_LAYERS.on, borders: true } });
    expect(loadPrefs(stored({ layers: 'all' })).layers).toEqual(DEFAULT_MAP_LAYERS);
    expect(loadPrefs(stored({ layers: { on: null, graticuleStep: 15 } })).layers).toEqual({ ...DEFAULT_MAP_LAYERS, graticuleStep: 15 });
    expect(loadPrefs(stored({ layers: { graticuleUnder: 1 } })).layers).toEqual(DEFAULT_MAP_LAYERS);
    // The choices of the names and the plate: one that is not a choice is the default, a size is kept within its limits, and a title is not endless.
    const read = (print: unknown) => loadPrefs(stored({ print })).print;
    expect(read({ corner: 'middle', smallestName: 'x', title: 7, subtitle: null, on: { rivers: 'yes', clouds: true } })).toEqual(DEFAULT_PRINT);
    expect(read({ cover: 'clouds', legendCorner: 7 })).toEqual(DEFAULT_PRINT);
    // A ground that was not kept, or is not one, is drawn.
    expect(read({}).ground).toBe('drawn');
    expect(read({ ground: 'moon' }).ground).toBe('drawn');
    expect(read({ ground: 'satellite' }).ground).toBe('satellite');
    expect(read({ cover: 'height', legendCorner: 'mr' })).toMatchObject({ cover: 'height', legendCorner: 'mr' });
    expect(read({ smallestName: 50 }).smallestName).toBe(10);
    expect([read({ lineWeight: 50 }).lineWeight, read({ lineWeight: 0 }).lineWeight, read({ lineWeight: 'thin' }).lineWeight, read({ lineWeight: 1.75 }).lineWeight]).toEqual([3, 0.25, 1, 1.75]);
    expect(read({ smallestName: -3 }).smallestName).toBe(1);
    expect(read({ smallestName: 7.5 }).smallestName).toBe(7.5);
    expect(read({ title: 'x'.repeat(500), subtitle: 'y'.repeat(500) })).toMatchObject({ title: 'x'.repeat(80), subtitle: 'y'.repeat(80) });
    expect(read({ title: '', corner: 'tl' })).toMatchObject({ title: '', corner: 'tl' });
  });

  test('what a picture has was once kept with the layers of the map, and is read from there', () => {
    const old = { layers: { on: { borders: true, rivers: true, titleBox: true }, graticuleStep: 15, smallestName: 2, title: 'Old', corner: 'bl' } };
    const prefs = loadPrefs(stored(old));
    expect(prefs.layers).toEqual({ ...DEFAULT_MAP_LAYERS, on: { ...DEFAULT_MAP_LAYERS.on, borders: true }, graticuleStep: 15 });
    expect(prefs.print).toEqual({ ...DEFAULT_PRINT, on: { ...DEFAULT_PRINT.on, rivers: true, titleBox: true }, smallestName: 2, title: 'Old', corner: 'bl' });
    // Once it is kept on its own, that is what is read.
    expect(loadPrefs(stored({ ...old, print: { title: 'New' } })).print).toEqual({ ...DEFAULT_PRINT, title: 'New' });
  });

  test('saving where nothing can be kept throws nothing', () => {
    expect(() => savePrefs(DEFAULT_PREFS, { setItem: () => { throw new Error('full'); } })).not.toThrow();
  });

  test('what is read is its own copy: changing it does not change the defaults', () => {
    const prefs = loadPrefs(store());
    prefs.layers.on.land = false;
    prefs.locator.surface = false;
    expect(DEFAULT_PREFS.layers.on.land).toBe(true);
    expect(DEFAULT_PREFS.locator.surface).toBe(true);
  });

  test('the world is kept, and one that is not known, or was never kept, is the Earth with its heights on', () => {
    expect(loadPrefs(stored({ body: 'mars' })).body).toBe('mars');
    expect(loadPrefs(stored({ body: 'pluto' })).body).toBe('earth');
    // From before there were worlds: no world, and layers with no flag for height.
    const old = loadPrefs(stored({ layers: { on: { land: false, coast: true } } }));
    expect([old.body, old.layers.on.height, old.layers.on.land]).toEqual(['earth', true, false]);
  });
});
