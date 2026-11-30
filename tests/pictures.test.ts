import { expect, test } from 'vitest';
import { BODIES, BODY_IDS } from '../src/bodies/body';
import { BUNDLED, tilesOf, tileUrl } from '../src/satellite/pyramid';

// Every file there is under where the tiles are kept, by where it is. None is read.
const files = import.meta.glob('../public/satellite/**/*');

test('every world has a picture of itself from space: whose it is, and what the choice of it says', () => {
  for (const id of BODY_IDS) {
    const { said, name, picture } = BODIES[id];
    expect([said, id]).toEqual([id === 'earth' || id === 'moon' ? `the ${name}` : name, id]);
    expect(picture.credit, id).toMatch(/^NASA /);
    expect(picture.tip, id).toContain(name);
    expect(picture.tip, id).toMatch(id === 'earth' ? /in place of the sea and the land as they are drawn$/ : /in place of its heights as they are drawn/);
  }
  // Venus's is not a photograph, and says so.
  expect(BODIES.venus.picture.credit).toContain('radar');
  expect(BODIES.venus.picture.tip).toMatch(/radar.*No camera has seen its ground from space$/);
  // The Moon's asks that its authors be named.
  expect(BODIES.moon.picture.credit).toContain('Arizona State University');
});

test('every world has every tile of every level that comes with the site, in a folder of its own, and there is no other', () => {
  const wanted: string[] = [];
  for (const id of BODY_IDS) {
    for (let z = 0; z <= BUNDLED; z++) for (let y = 0; y < 2 ** z; y++) for (let x = 0; x < 2 * 2 ** z; x++) wanted.push(tileUrl({ z, x, y }, tilesOf(id, '../public/')));
  }
  expect(wanted).toHaveLength(BODY_IDS.length * 170);
  expect(Object.keys(files).sort()).toEqual(wanted.sort());
});
