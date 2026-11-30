// A world the maps can be of. The Earth is one, drawn from its land, coast and countries as it always was; another is drawn in bands
// of height, and is all here but its bands and its picture: adding one is a description here, a recipe in `scripts/bodies.mjs` and
// one in `scripts/satellite.mjs`, and their files.
//
// It is a body in code, as `World` is already the Earth's extra data (`src/data/world.ts`). On screen it is a world.

/**
 * The worlds in the order they are listed in, which is the row a trip flies along: outwards from the Sun, the Moon after the Earth
 * it goes round. The one list of them.
 */
export const BODY_IDS = ['mercury', 'venus', 'earth', 'moon', 'mars'] as const;
export type BodyId = (typeof BODY_IDS)[number];

export interface Body {
  id: BodyId;
  name: string;
  /** Its name as a sentence has it: "the Earth", "Mars". */
  said: string;
  /** Its mean radius, which distances on it are measured by: it is a sphere here, as the Earth is. */
  radiusKm: number;
  /** The tilt of its axis in degrees, which its tropics and polar circles are from. */
  tilt: number;
  /** Seven levels in metres and eight colours, the first for the ground under every band. Null for the Earth. */
  bands: { levels: readonly number[]; colours: readonly string[] } | null;
  /** The colours of the lines drawn on it, the same on every theme. Null for the Earth, whose lines are the theme's. */
  lines: { graticule: string; reference: string; standard: string } | null;
  /** Whose data its ground is, for a picture's line of sources. */
  source: string;
  /**
   * Its picture from space, which a picture for export can lie on in place of its ground as it is drawn (see `src/satellite`): whose
   * it is, for the line of sources, and what the choice of it says of itself.
   */
  picture: { credit: string; tip: string };
}

// What a world's picture takes the place of, where the world is drawn in bands.
const FOR_HEIGHTS = 'in place of its heights as they are drawn';

export const BODIES: Record<BodyId, Body> = {
  mercury: {
    id: 'mercury',
    name: 'Mercury',
    said: 'Mercury',
    radiusKm: 2439.7,
    tilt: 0.03,
    // Measured from a sphere of 2,439.4 km, as MESSENGER's grid has it.
    bands: { levels: [-2500, -1000, 0, 1000, 2000, 3000, 4000], colours: ['#6f655c', '#82776d', '#958a7f', '#a89d91', '#bbb0a4', '#cdc3b8', '#dfd6cc', '#f1ebe3'] },
    // A warmer and darker grey than the Moon's, so that the two are not taken for one another: the lines are dark browns, which show
    // on the palest ground and, being darker still, on the lowest.
    lines: { graticule: 'rgba(40, 28, 20, 0.22)', reference: '#4a4138', standard: '#2e2822' },
    source: 'NASA MESSENGER, USGS',
    picture: { credit: 'NASA MESSENGER, JHU APL, Carnegie Institution', tip: `A picture of Mercury from space, from the cameras of NASA's MESSENGER, ${FOR_HEIGHTS}` },
  },
  venus: {
    id: 'venus',
    name: 'Venus',
    said: 'Venus',
    radiusKm: 6051.8,
    // Its axis is upside down, 177.36° from its orbit's: 2.64° from upright.
    tilt: 2.64,
    // Measured from a sphere of 6,051 km, as Magellan's grid has it.
    bands: { levels: [0, 400, 700, 1000, 1500, 2500, 4000], colours: ['#f6e7b4', '#efd592', '#e6c072', '#dba856', '#cc8c40', '#b56f30', '#955425', '#fbf4dc'] },
    // Pale gold lowlands to dark brown highlands, with a near white top as Mars has (only Maxwell, Maat and the tops of Aphrodite reach
    // it): the lines are browns, which show on the palest ground and, being darker still, on the darkest, the band over 2,500 m that
    // rings the top.
    lines: { graticule: 'rgba(60, 40, 30, 0.18)', reference: '#8a5a1e', standard: '#5e3a12' },
    source: 'NASA Magellan, with Pioneer Venus and Venera, USGS',
    // Its ground is under cloud, and no camera has seen it from above: the picture is of radar, in a colour that was given to it.
    picture: {
      credit: 'NASA Magellan radar, in synthetic colour, USGS',
      tip: `Venus as the radar of NASA's Magellan saw it through its clouds, in a colour given to it to look as its ground does, ${FOR_HEIGHTS}. No camera has seen its ground from space`,
    },
  },
  earth: {
    id: 'earth',
    name: 'Earth',
    said: 'the Earth',
    radiusKm: 6371,
    tilt: 23.44,
    bands: null,
    lines: null,
    source: 'Natural Earth',
    picture: { credit: 'NASA Blue Marble', tip: "A picture of the Earth from space, from NASA's Blue Marble, in place of the sea and the land as they are drawn" },
  },
  moon: {
    id: 'moon',
    name: 'Moon',
    said: 'the Moon',
    radiusKm: 1737.4,
    tilt: 1.54,
    // Measured from a sphere of 1,737.4 km, as LOLA's grid has it.
    bands: { levels: [-3000, -1500, -500, 500, 1500, 3000, 5000], colours: ['#8f8d89', '#a3a19d', '#b5b3af', '#c7c5c0', '#d6d4cf', '#e2e0db', '#eeece8', '#faf9f6'] },
    // Grey ground from dark seas to pale highlands: the lines are dark greys, which show on the palest and, being darker still, on the lowest.
    lines: { graticule: 'rgba(60, 40, 30, 0.18)', reference: '#5c5a56', standard: '#3b3a37' },
    source: 'NASA LOLA, Lunar Reconnaissance Orbiter',
    picture: { credit: 'NASA LROC, Arizona State University', tip: `A picture of the Moon from space, from the camera of NASA's Lunar Reconnaissance Orbiter, ${FOR_HEIGHTS}` },
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    said: 'Mars',
    radiusKm: 3389.5,
    tilt: 25.19,
    // Measured from the areoid, as MOLA's grid has it. The highest is near white on purpose: only the tops of the great volcanoes reach it.
    bands: { levels: [-4000, -2500, -1000, 500, 2000, 4000, 8000], colours: ['#f3e2c8', '#e8c9a4', '#dcae84', '#cf9a74', '#b97f5c', '#9c6247', '#7a4735', '#f4efe9'] },
    // A theme's lines are chosen against its own land and sea, and a faint white one would vanish on these lowlands: so they are dark tones of the world.
    lines: { graticule: 'rgba(60, 40, 30, 0.18)', reference: '#7d4a33', standard: '#5a2f22' },
    source: 'NASA MOLA, Mars Global Surveyor',
    picture: { credit: 'NASA Viking, USGS', tip: `A picture of Mars from space, from NASA's Viking orbiters, ${FOR_HEIGHTS}` },
  },
};

export const isBody = (v: unknown): v is BodyId => typeof v === 'string' && Object.hasOwn(BODIES, v);

/** The most points the bands of a world may have, all together, on the map as it is explored: more, and it moves less smoothly than the Earth does. */
export const POINT_LIMIT = 15_000;
