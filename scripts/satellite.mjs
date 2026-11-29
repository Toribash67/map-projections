// Fetches a picture of the Earth from space and cuts it into the tiles the app draws a picture for export from. Run with
// `npm run satellite` to make them again. They are kept in the repo, under public/satellite, so the app asks no one for them.
//
// - NASA's Blue Marble: Next Generation, with the topography of the land and the bathymetry of the sea, for August 2004: the month
//   the north has least snow, so that its land shows as land. 21,600 by 10,800 pixels, two kilometres to a pixel. Public domain.
//
// The tiles are a pyramid on a sheet of longitude and latitude: level 0 is 1,024 pixels across the world, in two tiles, and each
// level doubles it (see src/satellite/pyramid.ts). A tile is 512 pixels square, and its file has one pixel more on every side, of
// its neighbours: a pixel of the map that falls between the last pixel of one tile and the first of the next is then mixed from
// both in either, and nothing shows where two tiles meet.
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { kept } from './reduce.mjs';

const SOURCE = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/august/world.topo.bathy.200408.3x21600x10800.jpg';
// The levels made, and where they go. The finer ones are for a server and not for the repo: they will be made by this script too.
const LEVELS = [0, 1, 2, 3];
const OUT = new URL('../public/satellite/', import.meta.url);

const CACHE = new URL('../node_modules/.cache/satellite/', import.meta.url);
const TILE = 512;
const QUALITY = 88;

const source = fileURLToPath(await kept(SOURCE, CACHE));
rmSync(OUT, { recursive: true, force: true });

let [count, bytes] = [0, 0];
for (const z of LEVELS) {
  const [width, height] = [2 * TILE * 2 ** z, TILE * 2 ** z];
  // The whole level, with its border round it: a column from the far side of the world at the east and at the west, as the sheet
  // goes round, and the rows at the poles once more, as nothing is beyond them.
  const { data: level, info } = await sharp(source, { limitInputPixels: false }).resize(width, height, { kernel: 'lanczos3', fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error(`${info.channels} channels, not 3`);
  const whole = Buffer.alloc((width + 2) * (height + 2) * 3);
  for (let row = 0; row < height + 2; row++) {
    const from = Math.min(height - 1, Math.max(0, row - 1)) * width * 3;
    const to = row * (width + 2) * 3;
    level.copy(whole, to + 3, from, from + width * 3);
    level.copy(whole, to, from + (width - 1) * 3, from + width * 3);
    level.copy(whole, to + (width + 1) * 3, from, from + 3);
  }
  const framed = { raw: { width: width + 2, height: height + 2, channels: 3 } };

  mkdirSync(new URL(`${z}/`, OUT), { recursive: true });
  for (let y = 0; y < 2 ** z; y++) {
    for (let x = 0; x < 2 * 2 ** z; x++) {
      const file = fileURLToPath(new URL(`${z}/${x}_${y}.jpg`, OUT));
      await sharp(whole, framed).extract({ left: x * TILE, top: y * TILE, width: TILE + 2, height: TILE + 2 }).jpeg({ quality: QUALITY, mozjpeg: true }).toFile(file);
      count++;
      bytes += statSync(file).size;
    }
  }
  console.log(`level ${z}: ${width} by ${height}`);
}
console.log(`${count} tiles, ${(bytes / 1e6).toFixed(1)} MB`);
