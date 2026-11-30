# Map Projections Explorer, satellite picture for export: Design

Builds on `2026-11-15-export-view-design.md` and `2026-11-16-world-layers-design.md`. Where
they disagree, this one wins. Status: phase one built on 2026-11-29; phase two not yet.
What building it changed is at the end. Rewritten on 2026-11-29 after
a review against the code; what the review changed is listed at the end.

Source of the request: the owner, on 2026-11-29: "satellite as an option just used when
exporting, not when morphing"; the source must be finer than the export, because stretched
regions grow, such as the poles on Mercator; vector layers such as borders should lie over
the picture; and the finer pictures can be served from the owner's own server, though the
app should stay a static site that needs none. What the owner chose is marked *(owner)*;
the rest is *(our call)*.

## Intent

A satellite picture of the Earth as the ground of a picture for export. A picture is made
once and need not keep up with a drag, so what kept the satellite off the map as it is
explored does not arise. The map as it is explored stays as it is.

## Two phases

**Phase one** ships with the site and needs nothing else: a picture 8,192 px across, in the
repository. It is sharp for a screen and a 4K export of the whole world and soft at A1.

**Phase two** adds finer pictures from a server of the owner's *(owner)*, down to about
600 m to a pixel. The site does not depend on it: with the server away, phase one is what
there is. Phase two changes no code path of phase one, only how fine a level can be asked
for and where it is fetched from.

## The picture's ground

The export view has a choice, **Ground**: **Drawn** (as now) or **Satellite**. It belongs to
the picture, is Drawn by default, and is kept between visits. *(our call: a choice of
ground and not a layer, because the satellite takes the place of the fills.)*

With Satellite:

- The picture takes the place of the sea, the land, the political colours, the land
  colours (height, biomes, climates), the depth of the sea, the lakes and the ice. None is
  drawn, and their switches are shown as having no effect. What was chosen for them is
  kept, and is back with Drawn.
- Everything else is drawn over the picture as it is switched: coast, borders, provinces,
  graticule, rivers, time zones, plates, marks, drawings, indicatrices, names, the legend,
  the frame and the title box *(owner: borders and the like over the picture)*.
- Choosing Satellite switches nothing else on or off. The coast and the borders are the
  map's own layers, and a change to them in the export view is a change to the map.
- Lines and lettering over the picture are not in the theme's colours, which are chosen
  against the theme's land and sea. There is one colour, **Over the picture**, for every
  line (the graticule and the time zones in it more faintly), and the lettering is in it with an edge of the opposite lightness round each
  letter, so that it reads on snow and on sea alike. Light by default; it can be set.
  What is in the accent colour (drawings, plates, volcanoes, earthquakes, indicatrices)
  stays in it, as the accent is chosen to stand out from anything. The degrees, the
  legend, the frame and the title box are on the page and not on the picture, and are as
  they were.
- A graticule that is set to lie under the land is over the sea only, as it is on land that
  is drawn *(owner)*. No land is painted to cover it, so its lines are cut off at the
  map's own coast, at the detail chosen, whether the coast is drawn or not.
- Outside the map's outline is the background, as now: the page's colour or nothing.

A coast at 1:110m is a simplified shore and will not lie on the picture's. That is the
user's to judge in the preview; the coast is finer with the picture's detail, as now.

## How it is drawn

**Not by inverting the projection for each pixel.** The app has no inverse formulas:
`screenToLonLat` is a search over the forward ones. A second set of thirty projections in
a shader would be a second account of every map, and wherever the two differed the picture
would miss the coast.

**By a mesh, placed with the projection the coast is placed with.**

- For each piece the map draws whole (the frame, or each lobe of an interrupted map), a
  grid of longitude and latitude in the frame. Its corners are put on the picture by the
  same forward projection as the scene's.
- A cell is divided until a straight edge on the picture is within a quarter of a pixel of
  the true one, so the picture lies on the coast to within that.
- Each corner carries its place on the globe as a point in space, and the pixel's longitude
  and latitude are worked out from that. So a tilted map, a pole or the antimeridian
  inside a cell does no harm.
- The triangles are drawn with WebGL, in blocks of at most 2,048 px, and put together on
  an ordinary canvas, cut to the map's outline, which the renderer has already.
- The warped picture is a kept step of making a picture, like the cut. It is made again
  only when the map, the extent, the size or the ground changes: not for a title, a
  colour, a name or a layer.

**The source is tiles, from the start.** An equirectangular pyramid of JPEG tiles, 512 px
square, each with a border of one pixel of its neighbours so that nothing shows where two
meet. Level 0 is 1,024 px across the world and each level doubles it.

| Level | Across | Ground to a pixel at the equator | Where |
| --- | --- | --- | --- |
| 0 to 3 | 1,024 to 8,192 | 39 km to 4.9 km | in the repository, about 170 files |
| 4 | 16,384 | 2.4 km | the server |
| 5 | 32,768 | 1.2 km | the server |
| 6 | 65,536 | 610 m | the server |

**The level is chosen cell by cell**, from how many pixels of the picture a degree takes
there, which the mesh already knows. It is the coarsest level with at least one pixel of
source to a pixel of picture, and the finest there is where none is fine enough. So the
poles of a Mercator take a fine level and its equator a coarse one, a map that squeezes
the poles asks for little there, and a zoomed export fetches only what it shows
*(owner: finer than the export where the map stretches)*.

What that comes to, for the whole world on Mercator, which is cut at 85°:

| Export | Needs at the equator | Phase one (4.9 km) | With level 6 (610 m) |
| --- | --- | --- | --- |
| 4K, 3,840 px | 10.4 km | sharp to 62° | sharp throughout |
| A3, 4,961 px | 8.1 km | sharp to 52° | sharp throughout |
| A1, 9,933 px | 4.0 km | a little soft everywhere | sharp to 81° |

**When the picture is softer than the export**, the export view says so beside the
picture: over how much of the map, and by how much at the worst. Nothing is written on
the picture about it.

## The files

**PNG**: the warped picture under the scene, at the export's size.

**SVG**: the warped picture as one JPEG inside the file, 4,096 px across, cut by a
clip path of the map's outline, with the vector layers over it at full sharpness. The
export view says what size the picture in it is.

**Preview**: the picture shown is the one the file has, as the export view requires. The
word on the picture says when tiles are being fetched.

## The server (phase two)

- Files only: a folder of tiles behind a web server. No program runs there.
- It must serve over HTTPS with a certificate browsers trust, as the site is on HTTPS; send
  `Access-Control-Allow-Origin` for the site, without which a browser will neither draw
  the tiles nor let the picture be saved; and let tiles be cached for a long time.
- Its address is one setting of the build. Without it, levels 0 to 3 are all there are.
- A tile that does not come is replaced by the level above it, and the export view says
  the picture is softer for it. An export never fails for the server.
- A script makes the pyramid from the source pictures. Levels 0 to 3 are committed; 4 to 6
  are written to a folder to be copied to the server, and are not in the repository.

## Whose the data is

| What | From | Terms |
| --- | --- | --- |
| Satellite picture | NASA Blue Marble: Next Generation, with topography and bathymetry | public domain |

No credit is asked. It is named in the title box's line of sources all the same.

## Without WebGL

The Satellite choice cannot be made, and its tip says why. If the drawing is lost half way,
the picture is made again once; if that fails, the ground is Drawn and the view says so.

## Non-goals

- The satellite on the map as it is explored, or in a morph.
- Night lights, land cover and shaded relief: other pictures, which can come by the same
  tiles and mesh.
- A theme's colours on the picture.
- A level past the source's own, which would only enlarge its pixels.
- A server that does anything but hand out files.

## Anti-goals

- A picture that does not lie on the coast drawn over it, beyond the simplification of the
  coast itself.
- A site that fails, or an export that fails, because the server is away.
- A first load, or a map as it is explored, heavier for any of this.
- A file that differs from the picture shown.
- A warp made again for a change that does not move the map.

## Tests

- The mesh as pure functions: its corners agree with `projectPoint`; its edges are within
  a quarter of a pixel; a cell is never across a seam; the level chosen for a cell, with
  the table's cases above as fixtures.
- The pixel's place from the corner's point in space, against `screenToLonLat`, on a tilted
  map and at a pole.
- What Satellite leaves undrawn, and that Drawn brings it back as it was.
- End to end: Satellite on, a PNG and an SVG saved, on a plain map, an interrupted one and
  the globe; a tile refused, and the export still made.

## Settled on 2026-11-29

1. **The month** *(owner: no preference; our call)*: August 2004, when the north has the
   least snow, so that the land shows as land.
2. **Level 6 is made** *(owner)*, whatever it comes to in size.
3. **A1 is supported** *(owner)*, and a machine that cannot make it is not the app's to
   provide for. It fails as an export too large for the browser already does, with the
   same words, and nothing is made smaller for its sake.

## What the review changed

- A1 is 9,933 px across in the app, not 7,000, so it needs 4 km at the equator and 350 m
  at 85°. The source's finest is 500 m, so A1 on Mercator is soft past about 81°.
- Mercator stretches latitude only against an equirectangular source, so no picture
  "80,000 px across" was ever needed; the level is chosen cell by cell.
- The picture is drawn by a mesh and not by inverting the projection in a shader.
- Satellite is a ground that takes the place of the fills, where before it lay under
  fills that would have hidden it.
- Choosing it no longer switches the coast and borders on, as those are the map's layers.
- Notes on softness are in the export view, not printed in the title box.
- The source is tiled from the start, as neither it nor an A1 picture fits one texture.
- Where the tiles live is decided: the first levels with the site, the rest on a server.

## What building it changed

- **The mesh is not a grid.** Cells are halved where the map bends, down to a five-hundredth
  of a degree, and a corner in the middle of a larger neighbour's side is put on that
  side. A grid fine enough for one point that a map draws as a ring, as the far point of
  an azimuthal map, would have been millions of cells everywhere. A cell at the rim of
  what a map cannot show is cut along the rim. A smallest cell that is still a pixel from
  true is left out.
- **How fine a level is wanted is measured on the sheet**, in degrees of longitude and
  latitude alike, as the Earth's picture is kept on one. Measured on the globe, every map
  that draws a pole as a line would count as endlessly finer than its source there, though
  the sheet draws the pole as a line too.
- **How much coarser, at the worst**, leaves out the most stretched five-hundredth of the
  picture's area, and past twenty times is said as "more than 20 times": at the rim of an
  azimuthal map the true number is in the hundreds, and says nothing.
- **The graticule and the time zones are fainter** than the other lines over the picture,
  as they are in a theme. At full strength they were a net over the Earth.
- **A drawing's picture is made for the drawing**, 4,096 px across, and not taken from the
  export's: the app's SVG is as large as the window, and its own picture would be a
  thousand pixels, to be enlarged.
- **The picture is spread a pixel past the map's edge**, under what is clear there, so that
  the outline it is cut to is full.
- **Blue Marble has moved**: it is fetched from `assets.science.nasa.gov`.
- **Any failure of the Earth's picture** but a picture too large leaves the map drawn in its
  place, with a line saying so. Not only a tile that does not come.
- **The mesh is of what the picture shows.** Of a view zoomed in that is a small part of
  the map; a mesh of the whole map at that scale ran to millions of cells, ran out, and
  left the Earth missing with nothing said. A review found it. Where a map still bends too
  much for a mesh at the size asked, the map is drawn and the view says so. How much
  coarser the Earth's picture is, is likewise said of the picture and not of the world.
- **A picture that could not be had is not asked for again by every change.** Only when the
  ground is chosen again, the view is opened again, the network comes back, or the map or
  the size is another. Otherwise each letter of a title waited for it and was refused.
- **The Earth's picture is let go when the view is closed**, and made again when it is
  opened: one for print is hundreds of megabytes.
- **The word on the picture is "Drawing…" throughout.** It does not say when tiles are being
  fetched, as this design said it would: they come from beside the site, in a moment.
  With a server that may be slow (phase two) it should.
- **The legend is in the page's colours**, as it is on the page, while what it explains is
  in the colour for over the picture. Its shapes say which is which.
- **Every world has such a picture now**, in tiles of its own: the Earth's are in
  `public/satellite/earth/`, and the Moon's, Mars's, Mercury's and Venus's beside them. See
  "The photographs of part three" in `2026-11-29-other-worlds-design.md`.
