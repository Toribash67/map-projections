# Map Projections Explorer, satellite picture for export: Design

Builds on `2026-11-15-export-view-design.md` and `2026-11-16-world-layers-design.md`. Where
they disagree, this one wins. Status: proposed, not yet built.
Source of the request: the owner, on 2026-11-29: "satellite as an option just used when
exporting, not when morphing", and the note that the source must be finer than the export
because stretched regions grow, such as the poles on Mercator. What the owner chose is
marked *(owner)*; the rest is *(our call)*.

## Intent

A satellite picture of the Earth as a base layer, but only in the picture for export. A
picture is made once and need not keep up with a drag, so the costs that kept the satellite
out of the map as it is explored (a warped image cut along the same seams as the shapes,
and a frame rate to keep) do not arise. The map as it is explored stays as it is.

## What is decided

**Where it appears** *(owner)*: only in the export view and the files it writes (PNG and
SVG). Never during a morph, and never on the map as it is explored.

**Where it sits**: under every vector layer. Coast, borders, graticule, rivers, names and
marks are drawn over it. The themes do not colour the picture; the layers over it keep
their colours *(our call)*.

**Option**: a **Satellite** choice in the export view's layers, off by default, kept
between visits like the others.

**Outlines over the picture** *(our call)*: the vector layers are drawn over the satellite,
so borders and coast can be shown on top of it. Turning the satellite on also turns on
the coast and the country borders, in a light colour that stands out from the picture.
They can be switched off in the layers panel as usual. The outline colour is a colour of
its own, set separately from the land colour, so that it can be chosen to suit the
picture. Names and marks over the picture are drawn with a backing stroke, so that they
read against bright and dark terrain alike. Nothing else changes in the layers.

**How it is drawn**: a WebGL pass. For each output pixel, the projection is inverted to a
longitude and latitude, and the picture is looked up there. This is per projection, and
the same inverse the app already uses for the cursor (`screenToLonLat`) is the reference
for the result. A CPU pass over a 7,000 × 5,000 image is too slow to be the route
*(our call)*.

**Resolution** *(our call)*: the source is tiled, as a pyramid of levels. The level needed is
set by the most stretched part of what is shown, not by the output size alone:

- The source must be sampled at the output's pixel size divided by the local scale. The
  local scale is the factor by which the map stretches the ground at that point: on
  Mercator, sec φ.
- At the equator, a full-world A1 export (about 7,000 px across, roughly 19.5 px per
  degree) needs about 5.7 km of ground per source pixel. At 85° on Mercator the same output
  needs about 500 m.
- A single uniform image covering that would need about eleven times the equatorial
  density, roughly 80,000 px across. So a tile pyramid is required, and the tile level is
  chosen per region from the local scale.
- The finest level is the source's own finest resolution. For NASA Blue Marble that is
  about 500 m per pixel *(to be checked when the source is chosen)*. That is roughly what a
  full-world A1 Mercator needs at 85°, so the poles of such an export are about as sharp
  as the source allows.

**Where the cap binds**: where the required level is finer than the finest available,
the picture uses the finest and is softer there. The export says so, in a line in the
title box or, with no title box, at the foot of the legend. A zoomed export costs no more
than the view it shows, since only the tiles under it are fetched.

**Export preview**: the export view shows the satellite as well, so that the user sees what
they will get. It may load in steps, sharpening as tiles arrive; the export itself waits
for the tiles it needs *(our call)*.

**PNG**: at any size, drawn from the same pass. A transparent background is kept as the
current export does, with the satellite on it.

**SVG**: a large picture must not be embedded at full size, or the file becomes very large.
The SVG embeds a reduced-resolution copy, as a single image under the vector layers, and
says so in its title box *(our call; the reduced size to be measured)*.

## Whose the data is

| What | From | Terms |
| --- | --- | --- |
| Satellite picture | NASA Blue Marble, the finest public version | public domain |

The picture is public domain, so no credit is required. The app's credit line for it
is given anyway, as the other sources are *(our call)*.

## Fetching

Tiles are fetched only when the satellite option is on and the export needs them, like the
finer coastlines. Each tile is a chunk of the build or a static file, never part of the
first load. Each level is its own set of tiles.

## Non-goals

- The satellite on the map as it is explored, during a morph, or in the drawing tools.
- Night lights, land cover and shaded relief: other pictures, to come after this one.
- Applying a theme's colours to the picture.
- A zoom past the finest level, which would only enlarge the same pixels.

## Anti-goals

- A picture that is stretched beyond the source's resolution without saying so.
- A first load, or a map as it is explored, heavier for the satellite option.
- An SVG that grows past a size the user would notice when opening it.

## Open questions

1. The exact finest level and tile size of the chosen source, and whether a lower level
   is enough for the SVG.
2. The reduced size for the SVG, and how it is measured against file size.
3. Whether the export preview loads the whole tile set first or sharpens as it goes.
4. Whether to build the single-resolution WebGL pass first, to check the look at A1, before
   adding the tile pyramid. Recommended: yes.
