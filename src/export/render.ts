import { BODIES, type BodyId } from '../bodies/body';
import type { Detail } from '../data/detail';
import { forBody, grounded, pictureLayers, sceneLayers, type LayerState, type MapData, type MapLayers, type PrintLayers } from '../layers/layers';
import { loadBodyData, loadMapData, loadPictureData, withPictureData } from '../layers/mapData';
import { buildScene, type Scene } from '../morph/scene';
import { compile, matchStop } from '../projections/compile';
import type { CompiledProjection, ProjectionState } from '../projections/types';
import { drawScene, type GroundImage } from '../render/draw';
import { overPicture, type Style } from '../render/style';
import { paddingFor } from '../plate/plate';
import { computeScreen, mapSize, type ScreenTransform, type Viewport } from '../screen/screen';
import { applyView, type View } from '../screen/view';
import { indicatrixStep } from '../tissot/indicatrix';
import { LAND } from '../data/land';
import { loadWater, type Sea } from '../data/water';
import { worldNow } from '../data/world';
import { canvasMeasure, fontFaceCss, loadFont } from '../labels/font';
import { buildOverlay, drawOverlay, overlayToSvg, overlayWanted, type Overlay, type OverlayMeasure, type OverlayWorld } from '../overlay/overlay';
import type { Member } from '../tissot/indicatrix';
import { sceneToSvg } from './svg';

/** What to export: a picture in pixels or a drawing, of the whole map or of what the window shows, how wide in pixels, and from how fine a coast. */
export interface ExportOptions {
  format: 'png' | 'svg';
  extent: 'map' | 'view';
  width: number;
  detail: Detail;
  background: 'screen' | 'transparent';
}

/** Sizes to choose from, by the width in pixels: the window's own, a 4K screen, and paper at 300 dots to the inch, on its side. */
export const SIZE_PRESETS: { id: string; label: string; width: number | 'screen' }[] = [
  { id: 'screen', label: 'Screen', width: 'screen' },
  { id: '4k', label: '4K', width: 3840 },
  { id: 'a3', label: 'A3 at 300 dpi', width: 4961 },
  { id: 'a1', label: 'A1 at 300 dpi', width: 9933 },
];

/** A map as everything a picture of it needs, taken at one moment: the map the app shows, with the layers the picture is to have. */
export interface Snapshot {
  /** The world the map is of. */
  body: BodyId;
  state: ProjectionState;
  /** The projection the map is called by: its name in the list, and its parameters there. */
  named: { name: string; params: ProjectionState['params'] };
  layers: LayerState;
  style: Style;
  drawings: GeoJSON.GeometryCollection;
  view: View;
  viewport: Viewport;
}

/** What the app shows now: a snapshot with the map's own layers and none of print's. */
export type MapSnapshot = Omit<Snapshot, 'layers'> & { layers: MapLayers };

/**
 * The picture of a map as the app shows it, with what print adds to it, on the ground chosen for it (see `grounded`), and with only
 * what its world has: a picture of another world has none of the Earth's layers, whatever was chosen for the Earth (see `forBody`).
 */
export const pictureOf = (map: MapSnapshot, print: PrintLayers): Snapshot => ({ ...map, layers: forBody(grounded(pictureLayers(map.layers, print)), BODIES[map.body] ?? BODIES.earth) });

/** The canvas could not be made, or could not be drawn on: it is larger than this browser allows. */
export class ExportTooLarge extends Error {
  constructor() {
    super('The picture is too large for this browser to make');
    this.name = 'ExportTooLarge';
  }
}

const scaled = (s: ScreenTransform, by: number): ScreenTransform => ({ ...s, k: s.k * by, tx: s.tx * by, ty: s.ty * by });

/** Where an export puts the map: its size, by how much it is larger than the screen, the map as it is placed in it, and how far it is zoomed in. */
export type Placed = { size: Viewport; lineScale: number; member: Member; zoom: number };
/**
 * A picture of the Earth from space, warped as a map is, on a canvas: how much finer than its source the canvas is (see `softness`),
 * and how many of the tiles it was drawn from did not come, and were had from a coarser level. The canvas is as large as the picture
 * for export where that is a picture in pixels; for a drawing, which is as large as the window and is enlarged, it is larger.
 */
export type GroundPicture = { canvas: HTMLCanvasElement; soft: { factor: number; share: number }; missed: number };

/** How wide, in pixels, the picture of the Earth in a drawing is. A drawing is its lines; a picture as large as a print would make it a file too large to open. */
export const SVG_GROUND_WIDTH = 4096;

/** How wide the picture of the Earth is made for an export: as the export is, but for a drawing that is smaller than a drawing carries. */
export const groundWidth = (opts: Pick<ExportOptions, 'format'>, { size }: Placed): number => (opts.format === 'svg' && size.width < SVG_GROUND_WIDTH ? SVG_GROUND_WIDTH : size.width);

/** The ground of an export as it is painted: its picture, drawn as large as the export. */
export const groundOf = ({ ground, size }: Exported): GroundImage | undefined => (ground ? { image: ground.canvas, ...size } : undefined);
/** An export worked out: its scene, where the map is placed in it, and the picture of the Earth it lies on, if it lies on one. */
export type Exported = Placed & { scene: Scene; ground: GroundPicture | null };

/**
 * The size and line scale of an export, and the map in it. Extent 'map' is the whole map, fitted, with the margin it has on screen;
 * 'view' is the window's own framing. Either way the picture is the screen's, enlarged: `lineScale` is by how much, so that lines
 * drawn that many times as wide look as they do on screen.
 */
export function placeExport(snap: Snapshot, opts: Pick<ExportOptions, 'extent' | 'width'>): Placed {
  const compiled: CompiledProjection = compile(snap.state);
  let lineScale: number;
  let size: Viewport;
  let screen: ScreenTransform;
  const padding = paddingFor(snap.layers);
  if (opts.extent === 'view') {
    lineScale = opts.width / snap.viewport.width;
    size = { width: opts.width, height: Math.round(snap.viewport.height * lineScale) };
    screen = scaled(applyView(computeScreen(compiled, snap.viewport, padding), snap.view, snap.viewport), lineScale);
  } else {
    // The map as the window fits it, in a frame of its own size and the margin round it.
    const fitted = mapSize(compiled, snap.viewport, padding);
    const frame = { width: fitted.width + 2 * padding, height: fitted.height + 2 * padding };
    lineScale = opts.width / frame.width;
    size = { width: opts.width, height: Math.round(frame.height * lineScale) };
    screen = scaled(computeScreen(compiled, frame, padding), lineScale);
  }
  return { size, lineScale, member: { compiled, screen, weight: 1 }, zoom: opts.extent === 'view' ? snap.view.zoom : 1 };
}

/**
 * The scene of an export, from a coast as fine as asked for. `placed` is where the map goes in it, if that has been worked out
 * already: the cut keeps what it has cut by the map it cut it for, so a picture that is built again on the same placing cuts only
 * the layers that are new to it.
 *
 * Another world has its bands in place of a coast: the coarse ones for a picture from the map's own coast, and the finer for any
 * finer picture, as it has no third set.
 */
export async function exportScene(snap: Snapshot, opts: ExportOptions, placed: Placed = placeExport(snap, opts)): Promise<Exported> {
  const { size, lineScale, member, zoom } = placed;
  const body = BODIES[snap.body];
  let data: MapData;
  if (body.bands) data = await loadBodyData(snap.body, opts.detail === '110m' ? 'coarse' : 'fine');
  else {
    // With whatever else of this level the picture shows: its water, and what colours and marks its land.
    const [land] = await Promise.all([loadMapData(opts.detail), loadPictureData(snap.layers, opts.detail)]);
    data = withPictureData(land, opts.detail);
  }
  const layers = sceneLayers(snap.layers, [member.compiled], snap.drawings, data, body);
  // The indicatrices are those of the screen: as many, and as large beside the map.
  const scene = buildScene(layers, [member], null, snap.layers.on.tissot && { step: indicatrixStep(zoom), viewport: size, scale: lineScale });
  return { ...placed, scene, ground: null };
}

/**
 * A world from space as the map of an export has it. What draws it is fetched when this is first asked for, with the tiles it is
 * drawn from: a picture that is drawn has none of it. `across` is how wide it is made, where that is not as wide as the export.
 * Rejects with `NoWebGL`, `NoTiles` or `ExportTooLarge`.
 */
export async function exportGround(placed: Placed, body: BodyId, across = placed.size.width): Promise<GroundPicture> {
  const [{ buildMesh, softness }, { warp }, { TileSource, loadBitmap }, { BUNDLED, tilesOf }] = await Promise.all([import('../satellite/mesh'), import('../satellite/warp'), import('../satellite/tiles'), import('../satellite/pyramid')]);
  const by = across / placed.size.width;
  const size = { width: Math.round(placed.size.width * by), height: Math.round(placed.size.height * by) };
  // Of what the picture shows, which of a view zoomed in is a small part of the map.
  const mesh = buildMesh({ compiled: placed.member.compiled, screen: scaled(placed.member.screen, by) }, undefined, size);
  const tiles = new TileSource(loadBitmap, tilesOf(body, import.meta.env.BASE_URL));
  const canvas = await warp(mesh, size, tiles, BUNDLED);
  return { canvas, soft: softness(mesh, BUNDLED, size), missed: tiles.missed };
}

/**
 * What is over an exported map: the names and degrees fitted to the map as the export has it, and the frame and title box of the
 * export's own picture. They are fitted afresh and not taken from the screen, so the picture of the whole map has the whole map's
 * names though the window is zoomed in; and they are the screen's, as much larger as the picture is.
 */
export function exportOverlay(snap: Snapshot, { size, lineScale, member }: Placed, measure: OverlayMeasure, seas: Sea[] | null, land: GeoJSON.GeoJsonObject, world: OverlayWorld = {}): Overlay {
  return buildOverlay({ member, state: snap.state, named: snap.named, layers: snap.layers, picture: { x: 0, y: 0, ...size }, scale: lineScale, body: BODIES[snap.body] }, measure, seas, land, world);
}

/** How wide, in pixels, an export is that is as the screen shows it, on a screen of a pixel ratio: lines and all the size they are there. */
export function screenWidth(snap: Snapshot | MapSnapshot, extent: ExportOptions['extent'], ratio: number): number {
  const padding = paddingFor(snap.layers);
  const width = extent === 'view' ? snap.viewport.width : mapSize(compile(snap.state), snap.viewport, padding).width + 2 * padding;
  return Math.round(width * ratio);
}

/**
 * How fine the lines of a picture are for the coast it is drawn from, of what they are on the map. A line can show no bend smaller
 * than itself: a coast with ten times the detail under a line of the same width is a blot wherever the coast is intricate. So the
 * finer the coast, the finer the lines, and the map's own coast has the map's own lines.
 */
export const DETAIL_LINES: Record<Detail, number> = { '110m': 1, '50m': 0.75, '10m': 0.5 };

/** How many times as wide as on the map every line of a picture is: as the picture is larger, by the detail it has, and by the weight chosen for it. */
export const lineScaleOf = (snap: Snapshot, opts: ExportOptions, { lineScale }: Placed): number => lineScale * DETAIL_LINES[opts.detail] * snap.layers.lineWeight;

/** The style of what is on the map of a picture: the picture's own, or on a picture of its world from space the one for that. See `overPicture`. */
export const onMapStyle = (snap: Snapshot): Style => (snap.layers.ground === 'satellite' ? overPicture(snap.style) : snap.style);

/** The colour behind the map, or null for none. */
const backgroundOf = (snap: Snapshot, opts: ExportOptions): string | null => (opts.background === 'transparent' ? null : snap.style.background);

/** A canvas of a size, clear. One past what the browser allows is made without complaint and then cannot be drawn on, so it is tried: `ExportTooLarge` if it cannot. */
export function probeCanvas(size: Viewport): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ExportTooLarge();
  // The far corner, painted and read back: on a canvas that could not be made it stays empty, or cannot be read.
  try {
    ctx.fillRect(size.width - 1, size.height - 1, 1, 1);
    if (ctx.getImageData(size.width - 1, size.height - 1, 1, 1).data[3] === 0) throw new ExportTooLarge();
    ctx.clearRect(0, 0, size.width, size.height);
  } catch {
    throw new ExportTooLarge();
  }
  return canvas;
}

/** The picture as PNG. */
function toPng(scene: Scene, size: Viewport, lineScale: number, style: Style, onMap: Style, background: string | null, overlay: Overlay | null, ground: GroundImage | undefined): Promise<Blob> {
  const canvas = probeCanvas(size);
  const ctx = canvas.getContext('2d')!;
  drawScene(ctx, scene, 0, onMap, { lineScale, background, ground });
  if (overlay) drawOverlay(ctx, overlay, style, onMap);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new ExportTooLarge())), 'image/png'));
}

// How far, in the pixels of that picture, the Earth is spread past the map's edge under what is clear there, in steps.
const SPREAD = [2, 4, 8];

/**
 * A warped picture of the Earth as the address of a JPEG that holds it, no wider than a drawing carries. A JPEG has nothing clear,
 * and mixes each pixel with those about it: so the Earth is first spread a little past the map's edge, where the drawing cuts it
 * off, and what is left is black. Otherwise the black would shade the rim of the map.
 */
export function groundImage(ground: HTMLCanvasElement): string {
  const scale = Math.min(1, SVG_GROUND_WIDTH / ground.width);
  const canvas = probeCanvas({ width: Math.round(ground.width * scale), height: Math.round(ground.height * scale) });
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(ground, 0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'destination-over';
  for (const by of SPREAD) {
    // The picture as it now is, under itself, to every side. A canvas drawn on itself is drawn as it was before the drawing.
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.drawImage(canvas, dx! * by, dy! * by);
  }
  ctx.fillStyle = 'black';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.9);
}

/** A picture that has been worked out, as a file: a PNG picture or an SVG drawing. Rejects with `ExportTooLarge` when it cannot be made at this size. */
export async function blobOf(snap: Snapshot, opts: ExportOptions, exported: Exported, overlay: Overlay | null): Promise<Blob> {
  const { scene, size } = exported;
  const background = backgroundOf(snap, opts);
  const lineScale = lineScaleOf(snap, opts, exported);
  const onMap = onMapStyle(snap);
  if (opts.format === 'svg') {
    const over = overlay ? overlayToSvg(overlay, snap.style, await fontFaceCss(), onMap) : [];
    return new Blob([sceneToSvg(scene, onMap, size, { background, lineScale, ground: exported.ground ? groundImage(exported.ground.canvas) : undefined }, over)], { type: 'image/svg+xml' });
  }
  return toPng(scene, size, lineScale, snap.style, onMap, background, overlay, groundOf(exported));
}

/** The map as a file, worked out from nothing. Rejects with `ExportTooLarge` when the picture cannot be made at this size. */
export async function exportBlob(snap: Snapshot, opts: ExportOptions): Promise<Blob> {
  const scene = await exportScene(snap, opts);
  const exported: Exported = snap.layers.ground === 'satellite' ? { ...scene, ground: await exportGround(scene, snap.body, groundWidth(opts, scene)) } : scene;
  let overlay: Overlay | null = null;
  if (overlayWanted(snap.layers, BODIES[snap.body])) {
    // The typeface first, as the names are fitted by the widths of its letters; and the seas, if they are named. Either may fail
    // to come: the lettering is then in another typeface, or the seas go unnamed, and the map is exported all the same.
    const [seas] = await Promise.all([snap.layers.on.seaNames ? loadWater('seas', '110m').catch(() => null) : null, loadFont()]);
    const now = <K extends keyof OverlayWorld>(kind: K) => worldNow(kind, opts.detail);
    overlay = exportOverlay(snap, exported, canvasMeasure(), seas, LAND, { regions: now('regions'), cities: now('cities'), peaks: now('peaks'), volcanoes: now('volcanoes'), quakes: now('quakes') });
  }
  return blobOf(snap, opts, exported, overlay);
}

/** The name of the file: the projection as the list has it, or 'custom' where the map is none of them, and the width. */
export function exportName(snap: Snapshot, opts: ExportOptions): string {
  return `map-${matchStop(snap.state)?.id ?? 'custom'}-${opts.width}.${opts.format}`;
}
