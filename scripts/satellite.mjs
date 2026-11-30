// Fetches a picture of each world from space and cuts it into the tiles the app draws a picture for export from. Run with
// `npm run satellite` to make them all again, or `npm run satellite -- mars` for some. They are kept in the repo, under
// public/satellite, a folder to a world, so the app asks no one for them.
//
// - The Earth: NASA's Blue Marble: Next Generation, with the topography of the land and the bathymetry of the sea, for August 2004:
//   the month the north has least snow, so that its land shows as land. 21,600 by 10,800 pixels, two kilometres to a pixel.
// - The Moon: the global morphology mosaic of the wide-angle camera of NASA's Lunar Reconnaissance Orbiter, by the LROC team at
//   Arizona State University, of June 2013. 100 metres to a pixel, in grey. It asks that its authors be named.
// - Mars: the colour mosaic of the Viking orbiters' pictures, MDIM 2.1, which is placed by the heights the bands are traced from.
//   232 metres to a pixel.
// - Mercury: the global mosaic of MESSENGER's cameras as the mission left it, the map of reflectance (BDR). 166 metres to a pixel,
//   in grey: the mission's mosaic in colour is four times as coarse.
// - Venus: its ground is under cloud and has not been photographed from above. This is the mosaic of Magellan's radar (C3-MIDR),
//   in the colour the USGS gave it to look as the ground does in the pictures of the Venera landers. 4,641 metres to a pixel.
//
// All are public domain, and are as the USGS publishes them but the Earth's, which is NASA's own. Each is a sheet of longitude and
// latitude from the north pole southward and from longitude -180 eastward, as the tiles are.
//
// The tiles are a pyramid on that sheet: level 0 is 1,024 pixels across the world, in two tiles, and each level doubles it (see
// src/satellite/pyramid.ts). A tile is 512 pixels square, and its file has one pixel more on every side, of its neighbours: a pixel
// of the map that falls between the last pixel of one tile and the first of the next is then mixed from both in either, and nothing
// shows where two tiles meet.
//
// The Earth's picture is fetched whole and kept. The others are gigabytes each: they are read over the network and averaged down to
// the finest level as they come (see mosaic.mjs), and what comes of that is kept.
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { BODY_IDS } from '../src/bodies/body.ts';
import { reduced } from './mosaic.mjs';
import { kept } from './reduce.mjs';

const USGS = 'https://planetarymaps.usgs.gov/mosaic/';
/** Where each world's picture is. One with `whole` is fetched as it is; the others are made smaller as they are read. */
const RECIPES = {
  earth: { url: 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/august/world.topo.bathy.200408.3x21600x10800.jpg', whole: true },
  moon: { url: `${USGS}Lunar_LRO_LROC-WAC_Mosaic_global_100m_June2013.tif` },
  mars: { url: `${USGS}Mars_Viking_MDIM21_ClrMosaic_global_232m.tif` },
  mercury: { url: `${USGS}Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m.tif` },
  venus: { url: `${USGS}Venus_Magellan_C3-MDIR_Colorized_Global_Mosaic_4641m.tif` },
};
// The levels made, and where they go. The finer ones are for a server and not for the repo: they will be made by this script too.
const LEVELS = [0, 1, 2, 3];
const OUT = new URL('../public/satellite/', import.meta.url);

const CACHE = new URL('../node_modules/.cache/satellite/', import.meta.url);
const TILE = 512;
const QUALITY = 88;
// How wide the finest level is, which a picture that is read over the network is made.
const FINEST = 2 * TILE * 2 ** LEVELS.at(-1);

const unmade = BODY_IDS.filter((id) => !(id in RECIPES));
if (unmade.length > 0) throw new Error(`no recipe for ${unmade.join(', ')}`);
const asked = process.argv.slice(2);
const stray = asked.filter((id) => !(id in RECIPES));
if (stray.length > 0) throw new Error(`no recipe for ${stray.join(', ')}`);

/** A world's picture on disk, as it was fetched or as it was made smaller. */
async function sourceOf(id) {
  const { url, whole } = RECIPES[id];
  if (whole) return fileURLToPath(await kept(url, CACHE));
  mkdirSync(CACHE, { recursive: true });
  const file = fileURLToPath(new URL(`${id}-${FINEST}.png`, CACHE));
  if (!existsSync(file)) {
    let last = -1;
    const pixels = await reduced(url, FINEST, (share) => {
      const percent = Math.floor(share * 20) * 5;
      if (percent > last) console.log(`${id}: ${(last = percent)}% read`);
    });
    await sharp(pixels, { raw: { width: FINEST, height: FINEST / 2, channels: 3 } }).png().toFile(file);
  }
  return file;
}

for (const id of asked.length > 0 ? asked : Object.keys(RECIPES)) {
  const source = await sourceOf(id);
  const out = new URL(`${id}/`, OUT);
  rmSync(out, { recursive: true, force: true });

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

    mkdirSync(new URL(`${z}/`, out), { recursive: true });
    for (let y = 0; y < 2 ** z; y++) {
      for (let x = 0; x < 2 * 2 ** z; x++) {
        const file = fileURLToPath(new URL(`${z}/${x}_${y}.jpg`, out));
        await sharp(whole, framed).extract({ left: x * TILE, top: y * TILE, width: TILE + 2, height: TILE + 2 }).jpeg({ quality: QUALITY, mozjpeg: true }).toFile(file);
        count++;
        bytes += statSync(file).size;
      }
    }
    console.log(`${id}, level ${z}: ${width} by ${height}`);
  }
  console.log(`${id}: ${count} tiles, ${(bytes / 1e6).toFixed(1)} MB`);
}
