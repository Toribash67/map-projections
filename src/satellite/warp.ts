import { probeCanvas } from '../export/render';
import { canWarp } from './able';
import type { Viewport } from '../screen/screen';
import type { Mesh } from './mesh';
import { levelFor, tileBounds, tilesCovering, TILE, type Tile } from './pyramid';
import type { Got, TileSource } from './tiles';
import type { LonLat } from '../projections/types';

/** The side, in pixels, of the largest piece of a picture that is drawn at once. A picture for print is larger than a graphics card will draw in one. */
export const BLOCK = 2048;
// How many tiles' pictures are kept on the graphics card at once, the longest unused given up first.
const KEPT = 64;
// How many tiles are fetched at once.
const AT_ONCE = 8;

/** This browser has no WebGL 2, or has taken it away while a picture was being drawn. */
export class NoWebGL extends Error {
  constructor() {
    super('The picture of the Earth could not be drawn');
    this.name = 'NoWebGL';
  }
}

const VERTEX = `#version 300 es
in vec2 at;
in vec3 globe;
uniform vec2 corner;
uniform float side;
out vec3 place;
void main() {
  place = globe;
  vec2 p = (at - corner) / side * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
}`;

// A pixel's place on the globe goes evenly between the corners of its triangle, as a point in space; its longitude and latitude
// come of that, so that a pole or the antimeridian within a triangle is no harm. What is drawn of a tile is cut to the tile that
// was asked for (`want`: its west, its north and its side in degrees), and drawn from the tile that came (`have`), which is that
// one or one above it. How fine a copy of the tile to draw from is worked out from the place itself, which has no break in it:
// the longitude has one, at the antimeridian, and would give a line of blur there.
const FRAGMENT = `#version 300 es
precision highp float;
in vec3 place;
uniform sampler2D tile;
uniform vec3 want;
uniform vec3 have;
out vec4 colour;
const float PIXELS = ${TILE}.0;
void main() {
  vec3 n = normalize(place);
  float lon = degrees(atan(n.y, n.x));
  float lat = degrees(asin(clamp(n.z, -1.0, 1.0)));
  float east = mod(lon - want.x + 360.0, 360.0);
  float south = want.y - lat;
  if (east > want.z || south < 0.0 || south > want.z) discard;
  vec2 uv = (vec2(mod(lon - have.x + 360.0, 360.0), have.y - lat) / have.z * PIXELS + 1.0) / (PIXELS + 2.0);
  vec3 dx = dFdx(n);
  vec3 dy = dFdy(n);
  float flat2 = max(n.x * n.x + n.y * n.y, 1e-12);
  float up = max(sqrt(1.0 - n.z * n.z), 1e-6);
  float scale = degrees(1.0) / have.z * PIXELS / (PIXELS + 2.0);
  vec2 gx = vec2((n.x * dx.y - n.y * dx.x) / flat2, -dx.z / up) * scale;
  vec2 gy = vec2((n.x * dy.y - n.y * dy.x) / flat2, -dy.z / up) * scale;
  colour = vec4(textureGrad(tile, uv, gx, gy).rgb, 1.0);
}`;

type Drawer = {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  textures: Map<string, WebGLTexture>;
  spent: WeakSet<ImageBitmap>;
};

let drawer: Drawer | null = null;

function makeDrawer(): Drawer | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = BLOCK;
  // What is drawn is kept until it is cleared: a block is put on the picture after the tiles it is drawn from have come.
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  const shader = (kind: number, source: string): WebGLShader | null => {
    const made = gl.createShader(kind);
    if (!made) return null;
    gl.shaderSource(made, source);
    gl.compileShader(made);
    return gl.getShaderParameter(made, gl.COMPILE_STATUS) ? made : null;
  };
  const [vertex, fragment, program] = [shader(gl.VERTEX_SHADER, VERTEX), shader(gl.FRAGMENT_SHADER, FRAGMENT), gl.createProgram()];
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  const made: Drawer = { canvas, gl, program, textures: new Map(), spent: new WeakSet() };
  // A context that is taken away takes everything made in it: the next picture begins again.
  canvas.addEventListener('webglcontextlost', () => {
    if (drawer === made) drawer = null;
  });
  return made;
}

const keyOf = ({ z, x, y }: Tile): string => `${z}/${x}/${y}`;
const rad = Math.PI / 180;

/** The triangles of a mesh by the block of the picture they are on and the tile they are drawn from: a triangle is in every one it touches. */
function gathered(mesh: Mesh, size: Viewport, finest: number): Map<number, Map<string, { tile: Tile; corners: number[] }>> {
  const blocks = new Map<number, Map<string, { tile: Tile; corners: number[] }>>();
  const across = Math.ceil(size.width / BLOCK);
  const down = Math.ceil(size.height / BLOCK);
  const points: LonLat[] = [[0, 0], [0, 0], [0, 0], [0, 0]];
  for (let t = 0; t < mesh.density.length; t++) {
    const ids = [mesh.triangles[3 * t]!, mesh.triangles[3 * t + 1]!, mesh.triangles[3 * t + 2]!];
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const id of ids) {
      const [x, y] = [mesh.positions[2 * id]!, mesh.positions[2 * id + 1]!];
      [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
    }
    // A pixel is drawn where its middle is in the triangle: a block that the triangle only reaches the edge of has none of it,
    // and is given it all the same, as the edge may be a middle. A triangle off the picture is in no block.
    const [c0, c1] = [Math.max(0, Math.floor(left / BLOCK)), Math.min(across - 1, Math.floor(right / BLOCK))];
    const [r0, r1] = [Math.max(0, Math.floor(top / BLOCK)), Math.min(down - 1, Math.floor(bottom / BLOCK))];
    if (c0 > c1 || r0 > r1) continue;
    const middle = [0, 0, 0];
    ids.forEach((id, k) => {
      const g = [mesh.globe[3 * id]!, mesh.globe[3 * id + 1]!, mesh.globe[3 * id + 2]!];
      for (const i of [0, 1, 2]) middle[i]! += g[i]!;
      points[k] = [Math.atan2(g[1]!, g[0]!) / rad, Math.asin(Math.max(-1, Math.min(1, g[2]!))) / rad];
    });
    const length = Math.hypot(middle[0]!, middle[1]!, middle[2]!) || 1;
    points[3] = [Math.atan2(middle[1]!, middle[0]!) / rad, Math.asin(Math.max(-1, Math.min(1, middle[2]! / length))) / rad];
    const tiles = tilesCovering(points, levelFor(mesh.density[t]!, finest));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        let block = blocks.get(row * across + col);
        if (!block) blocks.set(row * across + col, (block = new Map()));
        for (const tile of tiles) {
          const key = keyOf(tile);
          let entry = block.get(key);
          if (!entry) block.set(key, (entry = { tile, corners: [] }));
          entry.corners.push(ids[0]!, ids[1]!, ids[2]!);
        }
      }
    }
  }
  return blocks;
}

/**
 * The Earth from space as a map has it: a canvas of the picture's size with the Earth's picture drawn through the mesh, and clear
 * wherever the mesh is not. Each triangle is drawn from the level of the tiles that its stretch on the picture asks for, and no
 * finer than `finest`.
 *
 * The picture is drawn a block at a time, and each block put on the canvas. The mesh ends a hair inside the map's edge, where its
 * straight sides cut across the curve of the edge, so the picture is spread a pixel outward into what is clear round it: the map's
 * own outline, which it is cut to when it is painted, is then full to its edge.
 *
 * Rejects with `NoWebGL` where the browser cannot draw it, with `NoTiles` where no tile could be had, and with `ExportTooLarge`
 * where the canvas cannot be made.
 */
export async function warp(mesh: Mesh, size: Viewport, tiles: TileSource<ImageBitmap>, finest: number): Promise<HTMLCanvasElement> {
  if (!canWarp()) throw new NoWebGL();
  // One that has been taken away is of no more use, and another may be had. The browser says so in its own time: it is asked.
  if (drawer?.gl.isContextLost()) drawer = null;
  drawer ??= makeDrawer();
  if (!drawer) throw new NoWebGL();
  const { gl, program, textures, spent, canvas: block } = drawer;
  const out = probeCanvas(size);
  const ctx = out.getContext('2d')!;
  const blocks = gathered(mesh, size, finest);
  const across = Math.ceil(size.width / BLOCK);

  gl.useProgram(program);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.BLEND);
  gl.viewport(0, 0, BLOCK, BLOCK);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers: WebGLBuffer[] = [];
  const attribute = (name: string, data: Float32Array, parts: number) => {
    const buffer = gl.createBuffer()!;
    buffers.push(buffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, parts, gl.FLOAT, false, 0, 0);
  };
  attribute('at', mesh.positions, 2);
  attribute('globe', mesh.globe, 3);
  const order = gl.createBuffer()!;
  buffers.push(order);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [corner, side, want, have] = [uniform('corner'), uniform('side'), uniform('want'), uniform('have')];
  gl.uniform1f(side, BLOCK);
  gl.uniform1i(uniform('tile'), 0);
  gl.activeTexture(gl.TEXTURE0);
  const sharper = gl.getExtension('EXT_texture_filter_anisotropic');

  /** The picture of a tile on the graphics card, put there if it is not, or null if its picture has been given up since it came. */
  const textureOf = (got: Got<ImageBitmap>): WebGLTexture | null => {
    const key = keyOf(got.of);
    let texture = textures.get(key);
    if (texture) {
      // The most lately used is the last to be given up.
      textures.delete(key);
      textures.set(key, texture);
      return texture;
    }
    if (spent.has(got.image)) return null;
    texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, got.image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharper.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
    // The card has it now, and the picture it came as is not needed again.
    got.image.close();
    spent.add(got.image);
    textures.set(key, texture);
    if (textures.size > KEPT) {
      const [oldest, gone] = textures.entries().next().value!;
      textures.delete(oldest);
      gl.deleteTexture(gone);
    }
    return texture;
  };

  try {
    for (const [index, drawn] of [...blocks].sort((a, b) => a[0] - b[0])) {
      const [bx, by] = [(index % across) * BLOCK, Math.floor(index / across) * BLOCK];
      const entries = [...drawn.values()];
      // The tiles first, a few at a time: nothing of the block is drawn until all it is drawn from has come.
      const gots: Got<ImageBitmap>[] = new Array(entries.length);
      for (let i = 0; i < entries.length; i += AT_ONCE) {
        const some = await Promise.all(entries.slice(i, i + AT_ONCE).map((entry) => tiles.get(entry.tile)));
        some.forEach((got, k) => (gots[i + k] = got));
      }
      if (gl.isContextLost()) throw new NoWebGL();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(corner, bx, by);
      for (let i = 0; i < entries.length; i++) {
        let got = gots[i]!;
        let texture = textureOf(got);
        // Its picture was given up to make room, while others of this block were drawn: it is fetched again, from the browser's own
        // store. What comes this time may be another tile than came before, the tile itself or one above it.
        if (!texture) {
          got = await tiles.get(entries[i]!.tile);
          texture = textureOf(got);
        }
        if (!texture) continue;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        const [asked, came] = [tileBounds(entries[i]!.tile), tileBounds(got.of)];
        gl.uniform3f(want, asked.lon, asked.lat, asked.span);
        gl.uniform3f(have, came.lon, came.lat, came.span);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, Uint32Array.from(entries[i]!.corners), gl.STREAM_DRAW);
        gl.drawElements(gl.TRIANGLES, entries[i]!.corners.length, gl.UNSIGNED_INT, 0);
      }
      gl.finish();
      if (gl.isContextLost()) throw new NoWebGL();
      // Under what is there already, a pixel to every side, and then itself over that.
      ctx.globalCompositeOperation = 'destination-over';
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.drawImage(block, bx + dx!, by + dy!);
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(block, bx, by);
    }
  } finally {
    gl.bindVertexArray(null);
    gl.deleteVertexArray(vao);
    for (const buffer of buffers) gl.deleteBuffer(buffer);
    // The tiles' pictures are let go with the picture made: the next is of another map or size, and the browser has them still.
    for (const texture of textures.values()) gl.deleteTexture(texture);
    textures.clear();
  }
  return out;
}
