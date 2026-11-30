// A picture of a whole world as a mission's archive has it, made small enough to cut into tiles: read over the network a few rows
// at a time and averaged as it comes, so that it is never on disk. The largest is 92,160 pixels across and twelve gigabytes.
//
// What is read is a GeoTIFF as the USGS publishes its mosaics: not compressed, a row to a strip, a sample of eight bits, and each
// colour a plane of its own, one after another. Anything else is refused.
import { fromUrl } from 'geotiff';

// How many bytes are asked for at once, and how many such askings are on their way together.
const ASKED = 16 * 1024 * 1024;
const TOGETHER = 6;
const TRIES = 4;

/**
 * Makes a plane of `width` by `height` samples smaller, to `across` by `down`, a row at a time: each sample of what comes of it is
 * the mean of all that lies under it, a sample that lies under two counted in each by the share of it that does. `push` takes the
 * rows from the top; `out` is whole when the last has been pushed.
 */
export function shrinker(width, height, across, down) {
  if (across > width || down > height) throw new Error(`${width} by ${height} is not made larger, to ${across} by ${down}`);
  const out = new Uint8Array(across * down);
  const [fx, fy] = [width / across, height / down];
  // Where each sample of a row that is made begins and ends in the row it is made of, and how much of the first and the last it has.
  const [first, last, head, tail] = [new Int32Array(across), new Int32Array(across), new Float64Array(across), new Float64Array(across)];
  for (let j = 0; j < across; j++) {
    const [a, b] = [j * fx, (j + 1) * fx];
    first[j] = Math.floor(a);
    last[j] = Math.min(width - 1, Math.ceil(b) - 1);
    head[j] = first[j] + 1 - a;
    tail[j] = b - last[j];
  }
  const line = new Float64Array(across);
  let [sums, next] = [new Float64Array(across), new Float64Array(across)];
  let y = 0;
  return {
    out,
    push(row) {
      for (let j = 0; j < across; j++) {
        const [a, b] = [first[j], last[j]];
        let sum = 0;
        if (a === b) sum = row[a] * fx;
        else {
          sum = row[a] * head[j] + row[b] * tail[j];
          for (let i = a + 1; i < b; i++) sum += row[i];
        }
        line[j] = sum / fx;
      }
      // The row lies over this much of what is made, which is one row of it, or the foot of one and the head of the next.
      const [top, bottom] = [y / fy, (y + 1) / fy];
      const into = Math.min(down - 1, Math.floor(top + 1e-9));
      const over = Math.max(0, bottom - (into + 1));
      const share = bottom - top - over;
      for (let j = 0; j < across; j++) {
        sums[j] += line[j] * share;
        next[j] = line[j] * over;
      }
      y++;
      if (bottom >= into + 1 - 1e-9 || y === height) {
        for (let j = 0; j < across; j++) out[into * across + j] = Math.round(sums[j]);
        [sums, next] = [next, sums];
        next.fill(0);
      }
    },
  };
}

async function bytes(url, from, length) {
  for (let tried = 1; ; tried++) {
    try {
      const response = await fetch(url, { headers: { Range: `bytes=${from}-${from + length - 1}` } });
      if (response.status !== 206) throw new Error(`${response.status}, not a part of the file`);
      const got = new Uint8Array(await response.arrayBuffer());
      if (got.length !== length) throw new Error(`${got.length} bytes, not ${length}`);
      return got;
    } catch (error) {
      if (tried === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * tried));
    }
  }
}

/**
 * The picture at `url` made `across` pixels wide and half as high, in red, green and blue whatever it has: `across * across / 2`
 * pixels of three bytes. `said` is told how far it has come, as a share.
 */
export async function reduced(url, across, said = () => {}) {
  const image = await (await fromUrl(url)).getImage(0);
  const [width, height, planes] = [image.getWidth(), image.getHeight(), image.getSamplesPerPixel()];
  const tags = image.fileDirectory;
  const [compression, rows, planar, bits] = await Promise.all(['Compression', 'RowsPerStrip', 'PlanarConfiguration', 'BitsPerSample'].map((tag) => tags.loadValue(tag)));
  if (compression !== 1 || rows !== 1 || (planes > 1 && planar !== 2) || [...bits].some((b) => b !== 8) || (planes !== 1 && planes !== 3)) {
    throw new Error(`${url}: not a picture of bytes, a row to a strip, each colour a plane of its own`);
  }
  const offsets = await tags.loadValue('StripOffsets');
  if (offsets.length !== planes * height) throw new Error(`${url}: ${offsets.length} strips, not ${planes * height}`);
  for (let i = 1; i < offsets.length; i++) if (Number(offsets[i]) - Number(offsets[i - 1]) !== width) throw new Error(`${url}: its rows do not follow one another`);

  const down = across / 2;
  const whole = planes * height * width;
  const start = Number(offsets[0]);
  const made = [];
  let [plane, at, coming] = [shrinker(width, height, across, down), 0, []];
  // A row can lie across two askings: what is left of one is kept for the next.
  let rest = new Uint8Array(0);
  for (let from = 0; from < whole || coming.length > 0; ) {
    while (coming.length < TOGETHER && from < whole) {
      const length = Math.min(ASKED, whole - from);
      coming.push(bytes(url, start + from, length));
      from += length;
    }
    const got = await coming.shift();
    let data = got;
    if (rest.length > 0) {
      data = new Uint8Array(rest.length + got.length);
      data.set(rest);
      data.set(got, rest.length);
    }
    let i = 0;
    for (; i + width <= data.length; i += width) {
      plane.push(data.subarray(i, i + width));
      if (++at % height === 0) {
        made.push(plane.out);
        plane = shrinker(width, height, across, down);
      }
    }
    rest = data.slice(i);
    said(at / (planes * height));
  }
  if (made.length !== planes) throw new Error(`${url}: ${made.length} planes, not ${planes}`);

  const pixels = Buffer.alloc(across * down * 3);
  for (let p = 0; p < across * down; p++) for (let c = 0; c < 3; c++) pixels[p * 3 + c] = made[planes === 1 ? 0 : c][p];
  return pixels;
}
