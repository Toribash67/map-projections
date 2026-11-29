import type { Body, BodyId } from '../bodies/body';
import { BIOME_COLOURS, CLIMATE_COLOURS, faint, LABEL_EDGES } from '../theme/classes';
import { PALETTES, type Palette, type Scheme } from '../theme/palette';

/** Colours, and line widths in CSS pixels. */
export type Style = {
  background: string;
  /** The title box and the legend: the page's colour, unless they have been given their own. */
  box: string;
  ocean: string;
  land: string;
  graticule: string;
  coast: string;
  accent: string;
  accentFill: string;
  /** The fill of a Tissot indicatrix, which has no outline. */
  indicatrix: string;
  /** The area a locator covers is tinted, and its marker has a halo. */
  tint: string;
  halo: string;
  /** Text and lines drawn over the map. */
  ink: string;
  borders: string;
  /** The standard lines of a map: a second accent. */
  standard: string;
  reference: string;
  /** The fills of the political map, by colour number. */
  political: readonly string[];
  /** Rivers. */
  rivers: string;
  /** The sea by depth, the shallowest step first: from the sea's own colour evenly to its deepest. */
  depth: readonly string[];
  /** The land by height, the lowest step first: from the land's own colour evenly to its highest. */
  height: readonly string[];
  /** The land by biome and by climate, a colour to a class. */
  biomes: readonly string[];
  climate: readonly string[];
  ice: string;
  /** The bands of height of another world above its lowest ground, the lowest first: its lowest ground is `ocean`. None on the Earth. */
  bands: readonly string[];
  /** The wash of every other time zone, the stronger one of a zone that is not a whole hour, and the borders between zones. */
  zone: string;
  zonePart: string;
  zoneLine: string;
  /** The boundaries of the tectonic plates, and what is marked along them: volcanoes and earthquakes. */
  plates: string;
  /** The lettering of countries and of seas, and of the hours of the time zones, which are written on the map. */
  labels: string;
  seaLabels: string;
  zoneLabels: string;
  /** The one colour of the lines and names of a picture that lies on a picture of the Earth: see `overPicture`. */
  over: string;
  /** An edge round each letter of a name on the map, under the letter, or null for none. */
  labelEdge: string | null;
  graticuleWidth: number;
  coastWidth: number;
  drawingWidth: number;
  bordersWidth: number;
  standardWidth: number;
  referenceWidth: number;
  riversWidth: number;
  provincesWidth: number;
  zoneWidth: number;
  platesWidth: number;
};

// Fills of neighbouring pieces meet at a seam; a stroke this wide in their own colour hides the hairline between them.
const WIDTHS = { graticuleWidth: 0.75, coastWidth: 0.6, drawingWidth: 2, bordersWidth: 0.7, standardWidth: 1.6, referenceWidth: 0.9, riversWidth: 0.7, provincesWidth: 0.4, zoneWidth: 0.5, platesWidth: 1.1 };

// How many steps the sea is shaded in, and the land. See DEPTHS in data/water.ts and HEIGHTS in data/world.ts.
const DEPTH_STEPS = 4;
const HEIGHT_STEPS = 6;

/** A colour `t` of the way from one to another, all as '#rrggbb'. */
export function mix(a: string, b: string, t: number): string {
  const channel = (i: number) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t);
  return `#${[1, 3, 5].map((i) => channel(i).toString(16).padStart(2, '0')).join('')}`;
}

const NO_BANDS: readonly string[] = [];

/** The style of the map for a palette: its colours, with the map's line widths. */
export function styleOf(p: Palette): Style {
  return { background: p.paper, box: p.box ?? p.paper, ocean: p.ocean, land: p.land, graticule: p.graticule, coast: p.coast, accent: p.accent, accentFill: p.accentFill, indicatrix: p.indicatrix, tint: p.tint, halo: p.halo, ink: p.ink, borders: p.borders, standard: p.standard, reference: p.reference, political: p.political, rivers: p.rivers, depth: Array.from({ length: DEPTH_STEPS }, (_, i) => mix(p.ocean, p.deep, (i + 1) / DEPTH_STEPS)), height: Array.from({ length: HEIGHT_STEPS }, (_, i) => mix(p.land, p.high, (i + 1) / HEIGHT_STEPS)), biomes: BIOME_COLOURS, climate: CLIMATE_COLOURS, ice: p.ice, bands: NO_BANDS, zone: faint(p.ink, 0.07), zonePart: faint(p.ink, 0.15), zoneLine: faint(p.ink, 0.4), plates: p.accent, labels: p.labels, seaLabels: p.seaLabels, zoneLabels: p.ink, over: p.over, labelEdge: null, ...WIDTHS };
}

const kept = new WeakMap<Style, Style>();

/**
 * A style for what is drawn on a picture of the Earth, of the style it would have on a map that is drawn. A theme's lines and names
 * are chosen against its own land and sea, and on desert, forest, ice and deep water are lost by turns. So they are all one colour,
 * the style's `over`; and each letter of a name has an edge round it of the other lightness, dark round light letters, so that it
 * reads on snow and on sea alike.
 *
 * The accent is as it was, with all that is in it: drawings, indicatrices, the plates and what is marked along them. So is what is
 * on the page and not on the picture: the ink of the frame, the title box, the legend and the degrees. The same style gives the
 * same one each time.
 */
export function overPicture(style: Style): Style {
  let over = kept.get(style);
  if (!over) {
    const c = style.over;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
    const light = 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.5;
    // The graticule and the time zones lie over everything, and are fainter, as they are in a theme: a net of full lines would hide the Earth.
    over = { ...style, coast: c, borders: c, rivers: c, reference: c, standard: c, labels: c, seaLabels: c, zoneLabels: c, graticule: faint(c, 0.35), zoneLine: faint(c, 0.45), zone: faint(c, 0.07), zonePart: faint(c, 0.15), labelEdge: light ? LABEL_EDGES.dark : LABEL_EDGES.light };
    kept.set(style, over);
  }
  return over;
}

const ofBody = new WeakMap<Style, Map<BodyId, Style>>();

/**
 * A style for a world, of the style a theme gives. The Earth's is the theme's. Another world brings its ground, which is its bands
 * over the lowest of them, and the lines that are drawn on it: a theme's are chosen against its own land and sea, and a world's
 * colours are not the theme's to change. The page, the accent and all that is in it, and the ink are the theme's still. The same
 * style and world give the same one each time.
 */
export function bodyStyle(style: Style, body: Body): Style {
  if (!body.bands || !body.lines) return style;
  let kept = ofBody.get(style);
  if (!kept) ofBody.set(style, (kept = new Map()));
  let made = kept.get(body.id);
  if (!made) {
    const [ground, ...bands] = body.bands.colours;
    made = { ...style, ocean: ground!, bands, graticule: body.lines.graticule, reference: body.lines.reference, standard: body.lines.standard };
    kept.set(body.id, made);
  }
  return made;
}

const styles = new Map<Scheme, Style>();

/** A quiet base map, so that drawings and indicatrices stand out in the accent: the palette of a scheme with the map's line widths. The same object each time. */
export function mapStyle(scheme: Scheme): Style {
  let style = styles.get(scheme);
  if (!style) {
    style = styleOf(PALETTES[scheme]);
    styles.set(scheme, style);
  }
  return style;
}
