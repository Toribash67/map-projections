# Map Projections Explorer, other worlds: Design

Builds on `2026-11-06-map-projections-design.md`, `2026-11-16-world-layers-design.md` and
`2026-11-29-satellite-export-design.md`. Where they disagree, this one wins. Status: part
one (a choice of world, Mars, and the trip) and part two (the Moon, Venus and Mercury)
built on 2026-11-30, and of part three each world's photograph, the same day; its names not
yet. What building it changed is at the end.

Source of the request: the owner, on 2026-11-29: "Since we've added earth satellite, could
we add other worlds? like the moon, mars, venus, and other bodies in the solar system?";
"world as a choice for the whole app"; "a cool animation when switching world, probably by
animating to the globe projection, then moving across space to the new world, then
unfolding to the same projection as we previously were on, with the same parameters"; of
three mock-ups of that, "B! Looks awesome"; of the ways to draw a world, "I like height
bands for both, which seems the most genuine"; and "The colors should be different
according to the world". What the owner chose is marked *(owner)*; the rest is *(our
call)*.

## Intent

The app shows what a projection does to a sphere, and has only ever had one sphere to show
it on. Every projection, morph and indicatrix works on any sphere. So the Earth becomes
one world of several, chosen for the whole app, and the others are drawn from what is
really known of them: how high their ground is.

## Goals

- A choice of **World** for the whole app: Earth, Mars, the Moon, Venus, Mercury *(owner)*.
- Each world other than the Earth is drawn as **bands of height**, on the map as it is
  explored and in a picture for export alike *(owner)*.
- Each world has **colours of its own**, which a theme does not change *(owner)*.
- Changing world is a **trip**: the map folds into a globe, the view flies across space to
  the other world, and that world unfolds into the same projection with the same
  parameters *(owner)*.
- Everything that depends only on the sphere works on every world as it does on the Earth:
  every projection and its parameters, morphs, the graticule, indicatrices, standard
  lines, drawings, the zoom, both exports.

## Non-goals

- Worlds with no ground to measure, or none measured: the giant planets, and a world the
  user supplies as a picture. Middle-earth was asked about and is not here: its maps are
  under copyright and are not of a globe *(owner dropped these)*.
- The moons of other planets, Pluto, asteroids. The structure should not shut them out.
- A photograph of a world on the map as it is explored. It stays in export, as the Earth's
  does.
- The Earth in bands of height on the map as it is explored. It is drawn as it is now.
- True distances between the worlds in the trip. Their sizes beside each other are true, and
  their order; how far apart they are is made up, as at their true distances no two would be
  in one picture *(our call, told to the owner)*. This line was "True relative sizes in the
  trip" until the owner had looked at part two: see the end of "What building it changed".
- Worlds as ellipsoids. Each is a sphere, as the Earth is in this app.

## Anti-goals

- A first load heavier for any of this: a world's data is fetched when it is first chosen.
- A map that moves less smoothly on another world than the Earth's does with its political
  colours on, which is the heaviest the explored map is today.
- A world that is drawn from invented shapes, or from the Earth's.
- A layer that is offered and does nothing: what a world has no data for is not shown.
- A trip that cannot be skipped, or that plays for someone who has asked their system for
  less motion.

## What a world is

A world is a description, and adding one is adding a description and its files, not code:

- its name;
- its bands of height: the levels, in metres, and the colour of each;
- the colours of the lines that are drawn on it;
- which layers it has (below);
- the tilt of its axis, for its reference circles;
- where its data files are, for the map as it is explored and for export;
- for export, later: its names, and its picture.

The Earth is a world too, with the layers it has now. Its land, coast and countries are
its own way of being drawn, and are not bands.

The code already calls the Earth's extra data `World` (`src/data/world.ts`). What the new
thing is called in code is left to the builder; on screen it is **World**.

## How a world is drawn

**In bands of height** *(owner)*: all that is higher than each of seven levels, each band
lying within the one before it, over the colour of the lowest ground. No line is drawn
round a band. There is no sea and no coast, and the outline of the map is the edge of the
lowest colour.

**Each world has a recipe of its own** *(our call, from the trial)*. The levels are chosen
for the world so that each band has a fair share of it. The trial used, and the owner saw:

| World | Levels, in metres | Measured from |
| --- | --- | --- |
| Mars | −4000, −2500, −1000, 500, 2000, 4000, 8000 | the areoid, as the grid has it |
| Moon | −3000, −1500, −500, 500, 1500, 3000, 5000 | a sphere of 1,737.4 km |

Venus and Mercury get levels the same way when they are built, and the owner looks at each
world before it ships, as with these two.

**Colours** *(owner: the world's own)*: eight to a world, from the lowest ground to the
highest. A theme changes the page, the graticule, the accent and the panels, and not the
world: Mars is rust on Blueprint's dark blue. The trial's, which the owner saw:

| World | Lowest to highest |
| --- | --- |
| Mars | `#f3e2c8` `#e8c9a4` `#dcae84` `#cf9a74` `#b97f5c` `#9c6247` `#7a4735` `#f4efe9` |
| Moon | `#8f8d89` `#a3a19d` `#b5b3af` `#c7c5c0` `#d6d4cf` `#e2e0db` `#eeece8` `#faf9f6` |

Mars's highest is near white on purpose: only the tops of the great volcanoes reach it.
They are not among the colours a user can set *(our call)*; the theme's Land, Sea and Coast
colours have no effect on another world and are not offered there.

**The lines on a world are the world's too** *(our call)*. A theme's graticule is chosen
against the theme's land and sea: Blueprint's is a faint white, and would vanish on Mars's
pale lowlands. So the graticule, the reference circles and the standard lines on another
world are in colours the world brings, the same on every theme. The trial drew the
graticule in `rgba(60, 40, 30, 0.18)` on both worlds, which the owner saw; the other two
are the builder's to choose, a dark tone of the world, and the owner's to look at. What is
in the accent colour (indicatrices, drawings) stays the theme's, as the accent is chosen to
stand out from anything. The satellite ground met the same thing and has one colour for
over the picture; this is that, to a world.

**How heavy** *(measured)*: the bands of a world on the map as it is explored are no more
than **15,000 points** in all. The trial timed the real app in a morph and in a drag:

| | Points | Work in a frame of a drag | The same, processor four times slower |
| --- | --- | --- | --- |
| Earth, as it starts | | 5 ms | 24 ms |
| Earth, political colours | | 6 ms | 27 ms |
| Mars | 21,000 | 9 ms | 42 ms |
| Mars | 10,000 | 6 ms | 26 ms |
| Moon, as first traced | 70,000 | 43 ms | 174 ms |
| Moon, smoothed | 13,000 | 9 ms | 37 ms |
| Moon, smoothed more | 7,000 | 6 ms | 28 ms |

So Mars as first traced is over, and the Moon must be smoothed before it is traced: its
craters are what make it heavy. Smoothed to 13,000 points it still reads as the Moon. A
picture for export is not held to this, and has finer bands, as the Earth's heights have a
coarse set and a fine one.

**Zoomed in, the finer bands are drawn** *(our call)*, from the zoom at which the Earth has
its finer coast and by the same means: only what the window shows is cut, and where even
that is too slow the coarse bands are drawn while the map moves and the finer when it
rests. Without them a world looked at closely is plainly made of straight edges.

If a world cannot be brought under the limit and still look like itself, fewer bands are
drawn while the map moves and all of them when it rests, as the app already does for one
of the Earth's layers. That is the fallback, not the plan.

## The layers of a world

On the map as it is explored, another world has: **Height** (its bands, in place of Land),
Graticule, Tissot indicatrices, Standard lines, Reference circles, Drawings. It has no
Coastline, Country borders or Political colours, and those are not shown *(our call)*.

- **One set of choices for every world** *(our call)*: the graticule switched off on the
  Earth is off on Mars. **Height is a switch of its own**, on at first and kept apart from
  Land, so that hiding the Earth's land does not hide Mars. With Height off a world is its
  lowest colour alone, within the map's outline, as the Earth without its land is its sea.

- **Reference circles** are the world's own: its equator, and its tropics and polar circles
  from the tilt of its axis. Mars's is 25.19°. Where the tilt is under a degree (the Moon,
  Venus, Mercury) only the equator is drawn *(our call)*.
- **Drawings belong to a world** *(our call, told to the owner)*: each world keeps its own
  while the app is open, and has them again when it is come back to. They are not kept
  between visits, as the Earth's are not.
- **The small globe in the corner** shows the world that is chosen.
- **Longitude and latitude** are east-positive, from −180° to 180°, and measured from the
  centre of the world, as the grids are *(our call)*.

In the export view, another world has what the explored map has, with finer bands, a legend
of its heights, the frame and the title box. Everything that is the Earth's alone (the
sea's depth, rivers, lakes, ice, biomes, climates, time zones, plates, countries, cities
and their names) is not shown. The Satellite ground was among these until part three gave
every world a picture of itself: see "The photographs of part three" at the end. The title that is offered is the
world's name where it was "The World" *(our call)*.

## The trip *(owner: "B")*

The trip is one flight, and the fold and the unfolding are within it, not before and after
it *(owner, after the look at part two; it was three steps one after another)*.

1. **Fold.** The map morphs to the globe, by the morph the app has, keeping where it is
   centred, as the view pulls back from it. A zoomed view eases back to the whole map as it
   folds. The page darkens to space, with stars, as the trip begins.
2. **Across.** The worlds are in a row, outwards from the Sun with the Moon after the Earth,
   each at its true size beside the others *(owner, after the look at part two)*. The view
   pulls back, goes along the row past the worlds between, and closes in on the other. The
   globes of the other worlds are still pictures.
3. **Unfold.** Half way the map becomes the other world's, and as the view closes in its
   globe morphs to the projection that was left, with its parameters and its centre. The
   page comes back over the last of the trip.

- From the globe there is no fold, and to the globe no unfolding.
- The projection, its parameters and where it is centred carry over; the zoom does not, and
  the map arrives whole *(our call, told to the owner)*.
- A click or a key during the trip ends it at once, on the new world *(our call)*.
- Another world chosen during the trip does not begin it again: the flight goes on to that
  world from where the view is *(owner, after the look at part two)*.
- With the system's setting for less motion, there is no trip: the world changes
  *(our call, told to the owner)*.
- The world that is chosen is kept between visits. A visit that starts on another world
  starts there with no trip.
- **The world changes when its data has come** *(our call)*. The data is asked for when the
  world is chosen. The trip waits half way until it has come, so the globe that unfolds is
  drawn. Ended by a click or a key before then, the map is the old world's
  again, as it was, and becomes the new world's with no trip when the data comes. If the
  data does not come, the map is the old world's again, the choice goes back to it, and a
  line says the world could not be fetched. The world that is kept between visits is the
  one that is shown, never one that was only asked for.

The mock-up the owner chose from is described in "The trial" below; its timings (a fold of
1.4 s, 2.2 s across, 1.4 s to unfold) were where to start. As built now a trip on a map is
2.8 s, a fold in its first half and an unfolding in its second, and from the globe 2.2 s.

## Where the data is from

| World | Height | From | Grid |
| --- | --- | --- | --- |
| Mars | MOLA, Mars Global Surveyor | NASA PDS Geosciences, MEGDR `megt90n000eb` | 16 to a degree |
| Moon | LOLA, Lunar Reconnaissance Orbiter | NASA PDS Geosciences, `ldem_16` | 16 to a degree |
| Venus | Magellan, with Venera and Pioneer Venus | USGS, Global Topography 4641 m | about 23 to a degree |
| Mercury | MESSENGER | USGS, Global DEM 665 m | 64 to a degree |

NASA's and the USGS's own data are in the public domain. Each is named in the sources line
of a picture's title box, as the Earth's are. The first two were fetched and traced in the
trial; the last two had been found and not yet fetched when this was written. They were
fetched in part two, where Venus's grid is used at about eleven cells to a degree and
Mercury's at eight: see "What building it changed".

A script makes the bands, as `scripts/world-data.mjs` makes the Earth's heights, with the
same tracing and reduction (`scripts/reduce.mjs`). The files are in the repository and are
small: Mars's 21,000 points were 360 KB.

What the owner approved is a look, not a file: bands traced from a grid at half a degree,
smoothed over about 0.8°, at the levels and in the colours above. The trial's files are
deleted. Its workings are where to start, and the builder's to tune under the limit, with
the owner's eye on the result:

| | Grid | Smoothed over | Tolerance | Least area | Points |
| --- | --- | --- | --- | --- | --- |
| Mars | 8 to a degree | not at all | 0.2° | 1 sq. degree | 21,000 |
| Mars, reduced harder | 8 to a degree | not at all | 0.4° | 4 | 10,000 |
| Moon, as first traced | 8 to a degree | not at all | 0.2° | 1 | 70,000 |
| Moon, smoothed | 2 to a degree | 0.8° | 0.25° | 2 | 13,000 |
| Moon, smoothed more | 2 to a degree | 1.3° | 0.3° | 3 | 7,000 |

The smoothing is a Gaussian whose sigma is the distance given. The screenshot of Mars in
the app that the owner saw was the first row.

## In three parts

Each is working software on its own, with a plan of its own *(our call)*.

1. **A choice of world, Mars, and the trip.** The world as a description; the Earth as one;
   Mars in bands on the explored map and in export; the layers of a world; drawings to a
   world; the trip.
2. **The Moon, Venus and Mercury**, by the same recipe: data, levels, colours, and the
   owner's eye on each.
3. **What export adds to a world**: the names of its craters, mountains and plains, from the
   IAU's gazetteer, which the USGS publishes as shapefiles for every world; and its
   photograph as a ground, through the tiles and the warp the Earth's has. Which picture of
   each world, and its terms, are settled then: mission teams' mosaics may carry a credit
   line.

## Approaches

**A. Bands as shapes, through the pipeline the app has** *(owner chose)*. A world's bands
are polygons, cut and drawn as the Earth's land is. Every projection, morph, drawing and
SVG export works with no new machinery. Its one risk was speed while the map moves, which
the trial measured: within reach, under the limit above.

**B. Bands as a picture, warped as the map moves.** The satellite warp, on the explored
map. It would bring photographs to the explored map, and picture-only worlds. But the warp
takes seconds to a picture and has never run in a morph, and an SVG would carry a picture
in place of shapes. Far larger, and what it gains was dropped.

**C. Two tones and a line**, as the Earth is drawn: a low ground and a high, split at one
height, with a "coast". Tried on real data: Mars split at zero reads as a coast; the Moon
by height is specks, and reads only when split by how dark it is. The owner preferred
bands for both.

## The trial

Three throwaways were made, shown to the owner and deleted. None is in the repository.

- **The trip**, as three animations in a browser: a slide across; a flight through space;
  a line-up of the worlds at their true sizes. The owner chose the flight.
- **Mars and the Moon from their real grids**, flat and as a globe, split at several
  heights, by darkness, and in bands; in the world's colours and the theme's.
- **Mars's and the Moon's bands in the real app**, in the Earth's place, timed in morphs
  and drags at full speed and with the processor slowed four times. The cut handled bands
  that cross the antimeridian and cover a pole with nothing wrong to be seen.

## Left to the builder

- What the new thing is called in code, and how the Earth's present data fits under it.
- How the trip is drawn: the trial flew two still pictures of the globes.
- The stars, and how the page darkens on each theme.
- How the levels and smoothing of Venus and Mercury are chosen, within the limit.
- Where the choice of world sits on screen. Beside the list of projections is the
  suggestion.

## Tests

- A world's description: every world has seven levels and eight colours, files that exist,
  and bands under the limit of points.
- The bands of each world: each lies within the one before it; none is outside the sheet;
  they cut on the most interrupted maps and with a pole in the middle without a throw.
- What another world leaves out of the layers, of both panels, and that the Earth has
  everything it had.
- Drawings: one made on Mars is not on the Earth, and is on Mars again when Mars is come
  back to in the same visit.
- The lines on a world are the same colour on every theme, and the accent is the theme's.
- Zoomed in, a world has its finer bands, and only what the window shows of them is cut.
- A world whose data does not come: the map is the old world's, and says so; a trip ended
  before the data has come.
- Reference circles from a tilt, and the equator alone where there is none.
- End to end: Earth to Mars and back from a flat map, from an interrupted one and from the
  globe; the projection, parameters and centre the same on arrival; the trip skipped by a
  key; no trip with less motion asked for; the world kept across a reload; an export of
  Mars as PNG and SVG.
- That the map as it starts fetches nothing of another world.

## What building it changed

Part one, built on 2026-11-30 from `docs/superpowers/plans/2026-11-29-other-worlds-part-one.md`.

- **In code a world is a body** (`Body`, `src/bodies/`), as `World` was taken by the Earth's
  extra data. On screen it is World.
- **Mars as it was traced**: from MOLA's grid halved to eight cells to a degree, not
  smoothed. The coarse bands have a tolerance of 0.3° and a least area of 2 square degrees,
  and come to 13,101 points (221 kB); the fine have 0.06° and 0.05, and come to 80,595
  points (1.4 MB). Both are the plan's first numbers, and met their limits untuned. A
  finer picture has the one fine set, at 1:50m and at 1:10m alike.
- **The bands are shapes on the sphere, not on the sheet**, which is not how the Earth's
  heights are traced, and not what the plan said. The plan had them traced as the Earth's
  are: shapes of the sheet, slit along the date line and opened out along each pole. Those
  are only ever drawn at rest. A morph cuts on the sphere, along a globe's edge and every
  seam, and got a slit and a pole's edge wrong: the owner saw the far side of Mars filled
  dark through a morph from the globe to Mercator. So the grid is traced twice over, side
  by side, with a row for each pole: what crosses the date line goes on across it, and
  what covers a pole has a ring round the pole. And no ring crosses itself or another:
  where the reduction made a thin spike into a bow-tie, whose small loop is wound
  backwards and reads on the sphere as all but itself, the points it took are put back
  until the ring is clear. The script refuses to write a band with a crossing in it.
  The Earth's heights have the same faults in them (28 rings of the coarse set cross
  themselves) and are left as they are: they are drawn only at rest, within the land.
- **The lines on Mars**: the reference circles are `#7d4a33` and the standard lines
  `#5a2f22`, with the graticule the trial had. They are the owner's to look at.
- **The choice of world** is a row of two under the heading of the sidebar, over the
  filter. The sidebar is not there while the export view is open, so the world cannot be
  changed from it; a change made some other way while it is open has no trip, and the
  picture is made again.
- **Whose a world's data is, is always said** in a picture of it: in the title box, else
  under the legend, else in a line at the foot. The spec named the title box only; this is
  the rule every source of the Earth's but Natural Earth has.
- **What is hidden on another world** is every layer that is the Earth's alone, the Ground
  and Land colours choices, the smallest name, which has no names to work on, the World
  group, which is left empty, and the colours that are the Earth's. The accent, the
  background and the title box's colour are offered still.
- **The title that is offered** is the world's name wherever the title is "The World": one
  typed as "The World" on Mars reads as Mars too.
- **A drawing that was being made is dropped** when another world is asked for, so that a
  half-drawn line is not put by as a shape of the world that is left.
- **The corner globe** shows the world's bands under the tint it lays over the area the map
  covers, as it does the Earth's land.
- **During the trip the map is the map that was left**: the list, the parameters and the
  corner globe say the projection it will unfold into, not the globe it has folded into.
  Nothing of the map can be changed, and nothing exported, until it has arrived.
- **The two globes that are flown** are pictures of the globes as the map has them, with
  the drawings of each world and the indicatrices if they are on.
- **From the globe**, where there is no fold, the sky is dark from the first frame of the
  flight, and to the globe the page is light at once on arrival: there is no morph for it
  to darken or lighten over.
- **A press that ends the trip does nothing else**: the rest of the click, or the key, does
  not reach what it was made on. A key held from before the trip does not end it. The one
  thing a press still reaches is the choice of world: another world chosen there, by a
  click or an arrow key, ends the trip under way and is asked for from where that leaves
  the map, and a press on the world being travelled to ends the trip there.
- **A trip ended before the world has come** leaves the old world's map whole: the zoom it
  had was let go as it folded, and is not put back.
- **A world that does not come** when the visit began on it: the map goes to the Earth,
  and says so. The spec spoke only of a world asked for from another.

Part two, built on 2026-11-30: the Moon, Venus and Mercury, by the recipe of part one.

- **The files, as made.** No recipe was tuned: each file came under its limits at the plan's
  first numbers. Mars's files are unchanged by a byte. The three were made again after the
  final review, with the same recipes, once they were smoothed by distance (below); this is
  what they came to then, each a little smaller than at first.

  | World | | Cells averaged | Smoothed over | Tolerance | Least area | Points | Size |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | Moon | coarse | 2 each way | 0.8 | 0.25 | 2 | 10,468 | 178 kB |
  | | fine | 2 each way | 0.25 | 0.06 | 0.05 | 85,027 | 1,442 kB |
  | Venus | coarse | 2 each way | 0.5 | 0.3 | 2 | 12,073 | 202 kB |
  | | fine | 2 each way | 0.2 | 0.08 | 0.1 | 71,535 | 1,199 kB |
  | Mercury | coarse | 8 each way | 0.8 | 0.3 | 2 | 11,897 | 202 kB |
  | | fine | 8 each way | 0.3 | 0.08 | 0.1 | 75,085 | 1,274 kB |

  The Moon is smoothed so that its craters do not weigh the bands down, as the trial's was.
- **The levels of Venus and Mercury** were chosen from each world's measured spread of
  heights, so that each band has a fair share of it, not from the Earth's or Mars's. The
  share of the world over each level is 89, 68, 49, 33, 18, 6 and 2% for Venus, and 89, 70,
  52, 34, 20, 10 and 4% for Mercury. Venus's levels are close together because Venus is
  flat: four fifths of it lies within a kilometre of its mean.
- **The colours.** Mercury's grey is warmer and darker than the Moon's, so that the two are
  not taken for one another. Venus is pale gold to dark brown, and its highest band is near
  white, as Mars's is. The lines on each are dark tones of its ground, chosen so that they
  show on its palest band and on its darkest. On the Moon and Mercury the darkest is the
  lowest; on Venus it is the band over 2,500 m, just under the near-white top. The Moon's
  reference circles are `#5c5a56` and its standard lines `#3b3a37`; Venus's are `#8a5a1e`
  and `#5e3a12`; Mercury's are `#4a4138` and `#2e2822`. The graticule of the Moon and of
  Venus is the brown the trial drew on both its worlds, `rgba(60, 40, 30, 0.18)`, as Mars's
  is; Mercury's is a little darker, `rgba(40, 28, 20, 0.22)`. None of them was changed after
  a look.
- **Venus has holes, and two grids are used where the spec's table named one.** The USGS
  grid is Magellan's alone, and 2.6% of the sphere has no measurement: both poles above
  about 85 degrees, three wedges in the south up to 15 degrees wide, and slivers elsewhere.
  A missing cell takes its height from NASA's one-degree grid (PDS Geosciences, volume
  `MGN-V-RSS-5`, `topo/topogrd.dat`), which has the same heights with what Magellan did not
  measure filled from Pioneer Venus and Venera. It is read between the four cells round the
  missing cell's middle, on the full grid before any averaging. The two grids are measured
  from spheres 848 m apart (6,051.848 km and 6,051 km). The one-degree grid's first column is
  centred on 240 east, as its label gives it. It was read at first with 239.5, which fitted
  better than 240.5, the other that was tried; the final review laid it over one-degree means
  of the USGS grid and found that it fits best within a tenth of a degree of 240 (a
  correlation of 0.988, where 239.5 has 0.985), so it is read at 240. The difference is under
  a cell of the fill and only in the holes, and nothing showed. Where the wedges were, no seam
  shows.
- **A world is smoothed by distance on the ground.** As first made, the Gaussian's sigma was
  the same number of cells along a row as down a column; but a degree of longitude is the
  cosine of its latitude of a degree on the ground, so near a pole the grid was smoothed down
  the meridians and hardly across them (at 80 degrees, six times further north to south than
  east to west), and every crater there was drawn out into a spoke. The Moon and Mercury had
  a plain star of radial streaks at both poles, out to some twenty degrees from them, and
  Venus a fainter one; Mars, which is not smoothed, had none. While building, Venus's was put
  down to its one-degree fill, and the Moon's and Mercury's were not seen, as no look was
  taken at a pole: the final review found them. Now along a row the sigma is divided by the
  cosine of the row's latitude, so that it is the same distance on the ground each way, and a
  row whose Gaussian would reach half way round it is its mean. The three worlds were made
  again, and on the globe turned to either pole there is no star on any of them.
- **The reference circles** are the equator alone where the tilt is under three degrees, not
  under one. The spec said "under a degree (the Moon, Venus, Mercury)", which is so of
  Mercury only (0.03): the Moon's axis is 1.54 degrees from upright, and Venus's is 2.64
  (177.36, upside down). What the spec wanted is kept, and its number is not.
- **The tracing lays the grid out over as many sheets as a shape needs.** It was laid out
  twice, side by side, on the reckoning that a shape the side cuts is whole in the middle.
  Mercury's ground over 0 m, smoothed, has a piece that runs through 506 degrees of
  longitude without closing on itself. It was whole nowhere in two sheets, and was dropped
  without a word: that band came to 1.4% of the sphere where its grid has 52%. Now a sheet
  is added whenever a shape cut by the west side reaches the last sheet, or a line across the
  sheets is not a ring round a pole, and past eight sheets the script throws. The final
  review found two more cases, and they add a sheet too. A valley that winds more than once
  round a world, in a band that goes round the sphere, was a hole in no sheet when both sides
  cut it, and was filled in without a word: so a line that leaves the west side and comes
  back to it, and reaches the last sheet, adds a sheet. And a shape whose easternmost column
  was the last of the sheet before the last was taken as whole a sheet on, though its edge
  there may be traced half a column further, past the east side: so "reaches" is now within
  half a column. No file changed with either.
- **A shape whose west edge is on the date line is traced.** This was found while building.
  A shape whose westernmost column is the first, and that is not in the last, was dropped
  from every sheet: its western copy was taken as cut by the side, and its twin a sheet on
  was not counted as beginning in the western sheet. Mars had none, and the new worlds would
  each have lost a shape or two.
- **No band is written that is not the share of the sphere its grid has.** Each traced band
  is held against its smoothed grid's own share over that level, to within a hundredth of the
  sphere, or the script ends amiss. This is what would have caught the lost piece of
  Mercury. The most a sound band differs by is 0.006 (Mars's coarse band over 500 m).
- **The tracing is in a file of its own**, `scripts/trace.mjs`, typed by `scripts/trace.d.mts`
  and tested by `tests/trace.test.ts`; `scripts/bodies.mjs` keeps what a world is made from.
- **A world is a description, a recipe and its files, and nothing else.** The list of worlds
  is `BODY_IDS` alone; the files are found (`import.meta.glob`) and not listed; the script
  takes the levels and the limit of points from `src/bodies/body.ts`; and `npm run bodies --
  moon` makes one world. A recipe may be a GeoTIFF (`tiff: true`), and may have `missing` and
  `fill`.
- **The choice of world is two rows, three over two**: Earth, Mars and the Moon, then Venus
  and Mercury (since the owner's look: Mercury, Venus and the Earth, then the Moon and Mars). A row of five does not fit a sidebar 260 px wide, and part one's row of two
  was a row of two only for two worlds. It is still one group of radios, in the order of the
  list.
- **The looks.** Standard lines are not offered on Robinson, so the pictures with both lines
  were taken on Behrmann. No line colour and no recipe was changed after any look.

### After the owner's look at part two

The owner looked at the three worlds in the running app, and asked for one change: the worlds
in their true sizes beside each other, and in their order, when changing between them. Of two
ways to show the order the owner chose the row that is flown along.

- **The worlds are listed outwards from the Sun**, the Moon after the Earth it goes round:
  Mercury, Venus, Earth, Moon, Mars. It is the order of `BODY_IDS`, so of the choice of world
  and its arrow keys, and of the row a trip flies along. The Earth is still where a first
  visit starts.
- **A trip flies along the row** (`src/trip/flight.ts`). Each world's radius is its true one
  as a share of the largest, and neighbours are three radii of the largest apart from ground
  to ground, or more in a window so wide that a neighbour would otherwise be in the picture
  beside a globe at rest. The view goes from the world that is left to the one arrived at,
  to the left when that is towards the Sun, and the stars drift the other way. At each end
  the world there is as large as a globe at rest, so the fold and the unfolding are as they
  were; between, the size goes from one to the other by ratio, pulled back to a fifth half
  way, or further where that is what it takes for the stretch flown to fit in four fifths of
  the picture's width. Half way from Mercury to Mars all five are in the picture.
- **A world that is passed is drawn, and nothing is fetched for it** *(our call, agreed)*. It
  is drawn from its coarse bands if they have been fetched in this visit, and otherwise as
  plain ground in the middle one of its colours, with the graticule. The anti-goal stands: a
  world's data is fetched when it is first chosen. Its picture has half the pixels each way
  of the two the flight is between, as it is never as large as they are, and a world that is
  never in the picture has none.
- **Not changed** *(our calls, agreed)*: how far apart the worlds are is made up; a map at
  rest fills the window on every world; the flight takes as long whatever its length.
- **The fold and the unfolding are within the flight** *(owner: "unfolding into or from a map
  projection should not occur after the transition animation, but during")*. A trip was a
  fold, then a flight, then an unfolding: 5 s. It is now one flight of 2.8 s on a map, as
  long as a fold and an unfolding, and of 2.2 s from the globe. The map's own world is drawn
  as the map is, folding or unfolding, as many times smaller as the view has its globe; the
  other worlds are still pictures. Half way the map becomes the other world's and the world
  that is left becomes a picture. If the data has not come by then the view waits there,
  where it used to wait at the end of the fold; the world travelled to is plain ground in
  the picture until it comes.
- **The page darkens over the first 0.6 s of a trip and lightens over its last 0.6 s**, by
  the clock and not by the morph, which no longer has the page to itself; so it does from
  and to the globe too, where it used to change at once. The stars move with the view along
  the row, and not by a share of each flight.
- **Another world chosen during a trip turns the flight to it** *(owner: "the animation
  should not reset, but rather start from the current position")*. The trip under way used
  to end at once on its world, and a new one began there. Now the flight to the new world
  sets off from where the view is and moving as it was (a cubic that begins as fast as the
  view was going and ends at rest), the page stays as dark as it is, and the map goes on
  folding, or folds again if it had begun to unfold. The map is of the world it was of until
  half way to the new one, so a world that is only passed over is never shown as the map.
  Turned back to the world the map is of, the map unfolds from how it is at once, the view
  does not pull back again, and the flight is half as long. A view that goes from rest to
  rest now moves by the same cubic (a smoothstep) where it moved by the morph's own easing.

### The photographs of part three

The owner asked for "satellite images for all worlds", in the export view only, and approved
the way and the pictures below. The names of a world's craters, mountains and plains, the
other half of part three, are left for a round of their own *(our call, told to the owner)*.

- **Every world has a picture of itself from space**, and the **Ground** of a picture for
  export, Drawn or Satellite, is chosen on any world. It is one choice for them all *(our
  call)*: Satellite chosen on the Earth is Satellite on Mars. A world's description
  (`src/bodies/body.ts`) has whose its picture is and what the choice says of it.
- **Which pictures**, all as the USGS publishes them and in the public domain:

  | World | Picture | A pixel | Looks |
  | --- | --- | --- | --- |
  | Moon | LROC wide-angle camera, global morphology mosaic, June 2013 (Arizona State University) | 100 m | grey |
  | Mars | Viking orbiters, colour mosaic, MDIM 2.1 | 232 m | rust and tan |
  | Mercury | MESSENGER MDIS, global map of reflectance (BDR) | 166 m | grey |
  | Venus | Magellan radar, C3-MIDR, in synthetic colour | 4,641 m | orange |

  The Moon's asks that its authors be named, and a picture that lies on it names them.
  Mercury's mosaic in colour is four times as coarse, and was not taken.
- **Venus's is not a photograph.** Its ground is under cloud, and no camera has seen it from
  space. The picture is of radar, in a colour the USGS gave it to look as the ground does in
  the pictures of the Venera landers. The choice and the line of sources say that it is
  radar. Where Magellan's swaths meet at the poles they show as a star of streaks, and where
  it did not look the mosaic is flat colour: both are the mosaic's own.
- **Each world's tiles are in a folder of its own**, `public/satellite/<world>/`, the Earth's
  with them, in the pyramid the Earth's had: four levels with the site, to 8,192 pixels
  across the world. Venus's picture is no finer than that. The finer levels of the others
  wait for the server, as the Earth's do.
- **The mosaics are never on disk.** Three are four to twelve gigabytes each. They are not
  compressed, a row to a strip, so `scripts/mosaic.mjs` reads them over the network a few
  rows at a time and averages them down to the finest level as they come, each pixel the
  mean of all that lies under it. What comes of that is kept beside the other fetched
  sources, and the tiles are cut from it as the Earth's are.
- **On a world drawn in bands the picture takes the place of the bands.** Height stays
  ticked and cannot be switched while the picture is there, as the Earth's fills cannot. The
  legend of heights goes, as the picture shows none, and the line of sources names the
  picture's and not the heights'. The graticule, the circles, the standard lines, the
  drawings, the frame and the title box are as they were, in the one colour that lines over
  a picture have.
- **What is said names the world**: that its picture could not be fetched or drawn, that it
  is coarser than the export, that it is in the place of a layer. It was "the Earth" in each.
- **Not on the map as it is explored**, nor on the globes of a trip: the non-goal above
  stands *(owner: "export view only")*.

