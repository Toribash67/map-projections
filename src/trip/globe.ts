import type { Body } from '../bodies/body';
import { sceneLayers, type MapData, type MapLayers } from '../layers/layers';
import { buildScene } from '../morph/scene';
import { drawScene } from '../render/draw';
import { mix, type Style } from '../render/style';
import type { Viewport } from '../screen/screen';
import { indicatrixStep, type Member } from '../tissot/indicatrix';
import { placed, SPACE, STARS, type Path } from './flight';

/**
 * What a trip between two worlds paints that is not the map: the sky, and the globes of the row that is flown along. The globes are
 * still pictures, made once when the flight begins: a scene is not cut for every frame of it.
 */

const NO_DRAWINGS: GeoJSON.GeometryCollection = { type: 'GeometryCollection', geometries: [] };
const SPHERE = { type: 'Sphere' } as unknown as GeoJSON.GeoJsonObject;
const STAR = '#ffffff';

/** Where a globe is in a picture of it, in CSS pixels: its middle and its radius. */
export type Disc = { cx: number; cy: number; r: number };

/**
 * A still picture of a world's globe as the map has it at rest: clear round it, as many pixels as the screen has. `member` is the
 * globe as it is fitted to the window, and `drawings` what has been drawn on that world.
 */
export function globePicture(member: Member, layers: MapLayers, data: MapData, body: Body, style: Style, viewport: Viewport, ratio: number, drawings: GeoJSON.GeoJsonObject = NO_DRAWINGS): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(viewport.width * ratio), Math.round(viewport.height * ratio)];
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(canvas.width / viewport.width, 0, 0, canvas.height / viewport.height, 0, 0);
  const scene = buildScene(sceneLayers(layers, [member.compiled], drawings, data, body), [member], null, layers.on.tissot && { step: indicatrixStep(1), viewport });
  drawScene(ctx, scene, 1, style, { background: null });
  return canvas;
}

/** Where the globe is in such a picture: the box round its outline. */
export function discOf(member: Member): Disc {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { src } of buildScene({ ocean: SPHERE }, [member], null, false).layers.ocean ?? []) {
    for (let i = 0; i < src.length; i += 2) {
      [minX, maxX] = [Math.min(minX, src[i]!), Math.max(maxX, src[i]!)];
      [minY, maxY] = [Math.min(minY, src[i + 1]!), Math.max(maxY, src[i + 1]!)];
    }
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, r: (maxX - minX) / 2 };
}

/**
 * Paints the page behind a trip over the whole canvas: the page's own colour, `dark` of the way to the colour of space, from 0 to 1,
 * and the stars as strongly. `drift` is how far the stars have moved, as a share of the picture's width for the nearest of them:
 * the farther a star, the less it moves. The context's transform maps CSS pixels to the canvas, and is left as it was found.
 */
export function paintSky(ctx: CanvasRenderingContext2D, viewport: Viewport, background: string, dark: number, drift = 0): void {
  const base = ctx.getTransform();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = mix(background, SPACE, dark);
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(base);
  if (dark <= 0) return;
  ctx.fillStyle = STAR;
  for (const star of STARS) {
    // Round the picture: a star that leaves one side comes in at the other.
    const x = ((((star.x - drift * star.depth) % 1) + 1) % 1) * viewport.width;
    ctx.globalAlpha = dark * (0.3 + 0.7 * star.depth);
    ctx.beginPath();
    ctx.arc(x, star.y * viewport.height, star.size / 2, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/**
 * Paints the worlds of the row `u` of the way across, 0 to 1, each from its picture, as large as the view has it and where the view
 * has it. Each picture is of the whole window with its globe at `disc`, whatever its size in pixels, and is drawn whole, so a globe
 * is never stretched. A world with no picture is one the flight never has in sight.
 */
export function paintFlight(ctx: CanvasRenderingContext2D, pictures: readonly (HTMLCanvasElement | null)[], path: Path, disc: Disc, viewport: Viewport, u: number): void {
  ctx.globalAlpha = 1;
  ctx.imageSmoothingQuality = 'high';
  for (const [which, picture] of pictures.entries()) {
    if (!picture) continue;
    const at = placed(path, which, u, disc);
    // Out of the picture altogether.
    if (at.x + at.r < 0 || at.x - at.r > viewport.width) continue;
    const by = at.r / disc.r;
    ctx.drawImage(picture, at.x - disc.cx * by, at.y - disc.cy * by, viewport.width * by, viewport.height * by);
  }
}
