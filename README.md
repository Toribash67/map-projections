# Map projections

An explorer for map projections. Pick a projection from the list and the map morphs into it, so you can see what each one stretches, squeezes and cuts. It is for comparing projections side by side in your head, and for seeing how a straight line on the globe (a great circle, the shortest route) bends or stays straight in each.

Live site: https://toribash67.github.io/map-projections/

## Features

- 31 named projections in eight families: the globe, azimuthal, cylindrical, conic, compromise, equal-area, interrupted and polyhedral (Goode homolosine, Peirce quincuncial, Cahill butterfly), and double hemispheres (Nicolosi globular, stereographic, equal-area). Each says what it preserves, and has a note as a tip.
- A choice of world for the whole app: the Earth, or Mars, the Moon, Venus or Mercury, each of these four drawn in seven bands of height from its own measured heights (laser altimetry for Mars and the Moon, radar for Venus, and MESSENGER's images for Mercury), in colours of its own, which a theme does not change. Every projection, morph, indicatrix and drawing works on it as on the Earth, and it can be exported. Changing world is a trip: the map folds into a globe, the view flies along the row of worlds to the other one, each world at its true size beside the others and in its order from the Sun, and that world unfolds into the same projection. A click or a key ends the trip at once, and there is none where the system asks for less motion.
- Every change of projection is a continuous morph, between any two projections. Between two maps of one kind, such as Mercator and Transverse Mercator, the parameters slide instead, and every frame is a real map. Resets and typed values slide too: nothing jumps.
- The globe is a general perspective view, with the view distance in Earth radii, from close up to infinitely far.
- Centre and tilt, by sliders, number fields, or dragging the map. Zoom by the wheel, a pinch, the buttons or the keys; shift-drag moves a zoomed view.
- Layers: land, coast, graticule (every 10°, 15° or 30°), country borders, a political map in five colours, Tissot indicatrices, the standard parallels of the map on screen, the equator with the tropics and polar circles, and drawings.
- Themes, and every colour of the map can be set by hand. Layers, colours and preferences are remembered between visits.
- Tissot indicatrices: circles of equal size on the globe, drawn as they come out in the map, which shows the local distortion at once.
- Drawing: lines, polygons and circles, either as they are on the globe (great circles and true circles) or straight and round on the map on screen. Draw a straight line on Mercator and watch it bend on any other map.
- The corner globe shows where the map is centred and what it covers, from a fixed view that can be turned by dragging, with the surface the map is projected onto drawn about it: a cylinder, a cone, a plane, an octahedron. A click on it moves the map's centre there.
- An export view, opened from the map at rest: the picture itself, drawn from coastlines at 1:110m, 1:50m or 1:10m, to zoom into and look over. It adds what is too heavy to move with the map: rivers, lakes, the sea shaded by depth, the names of countries and seas fitted to their shapes, degrees on the graticule, a frame and a title box. A name can be dragged to a better place, or taken off.
- The picture can say more of the world: the land coloured by its height, its biomes or its climates, with a legend; ice; time zones and the date line; states and provinces; the tectonic plates, volcanoes and large earthquakes; and capitals, cities, peaks, ranges and deserts by name.
- The picture can lie on its world as it is seen from space, in place of the ground as it is drawn: NASA's Blue Marble for the Earth, and for the Moon, Mars and Mercury the mosaics of the Lunar Reconnaissance Orbiter, the Viking orbiters and MESSENGER. Venus's ground is under cloud and no camera has seen it from space: its picture is Magellan's radar, in the colour it was given to look as the ground does. The picture is warped to the map by the same projection that places the coast, with the coast, the borders, the names and the rest drawn over it in a colour of their own. It is 8,192 pixels across the world, which is sharp for a picture up to 4K and softer for print, and the view says by how much.
- The picture is saved as PNG or SVG: the whole map or the zoomed view, at screen size, 4K, or A3 or A1 at 300 dpi, on the page's colour or a transparent background.

## Keys

| Key | Does |
| --- | --- |
| `L`, `P`, `C` | The line, polygon and circle tools |
| `Enter`, `Escape` | Finish the shape being drawn, or cancel it |
| `T` | Tissot indicatrices on and off |
| `+`, `-`, `0` | Zoom in, zoom out, fit the map to the window |
| `Escape` | Close a panel, or clear the filter |

## Run it

You need Node 22.12 or later (CI uses Node 24).

```
npm install
npm run dev       # development server with live reload
npm test          # unit tests (Vitest)
npm run e2e       # browser tests (Playwright; starts its own dev server)
npm run build     # type check, then a production build into dist/
```

The first `npm run e2e` may need `npx playwright install chromium`. The build uses relative paths, so `dist/` can be served from any folder, and `npx vite preview` serves it locally.

The Pages workflow in `.github/workflows/pages.yml` runs the unit tests and builds on every push to `main`, then deploys `dist/`.

## Data

The coastlines and countries are Natural Earth, from the `world-atlas` package, which redistributes Natural Earth as TopoJSON. The app starts with the 1:110m files. The 1:50m files are fetched when the map is zoomed in, and the 1:50m or 1:10m files for an export that asks for them; each is its own chunk of the build, so none is downloaded until it is needed. The package is under the ISC licence (see `node_modules/world-atlas/LICENSE`). That file covers the package, not the data in it. Natural Earth says on its own site that its data is in the public domain, with no permission or credit needed.

What a picture for export can show besides is in `src/data/ne` and `src/data/world`, written there by `npm run natural-earth` and `npm run world-data` and fetched only when a layer that needs it is turned on. From Natural Earth: rivers, lakes, the sea's depths and names, ice, time zones, the date line, states and provinces, cities, the named regions of the land and its peaks. The height of the land is NOAA's ETOPO5 (public domain); volcanoes are from NOAA NCEI and earthquakes from the USGS (public domain). Three ask to be named where they are shown, and a picture that shows them says so in its title box or legend: biomes are RESOLVE Ecoregions 2017 (Dinerstein et al., CC BY 4.0); climates are Beck et al. 2018, "Present and future Köppen-Geiger climate classification maps at 1-km resolution" (CC BY 4.0); and the plate boundaries are Peter Bird's PB2002 as published by Hugo Ahlenius, Nordpil (Open Data Commons Attribution).

Mars is from the Mars Orbiter Laser Altimeter of NASA's Mars Global Surveyor: the gridded record at sixteen cells to a degree, from the PDS Geosciences Node (public domain). `npm run bodies` (Node 22.18 or later, as it reads the worlds from TypeScript) fetches it and traces all that is higher than each of seven levels into bands, in `src/data/bodies`: a coarse set of under 15,000 points for the map as it moves, and a finer one of up to 100,000 for a close look and for a picture finer than 1:110m, each file under two megabytes. The Moon is from the Lunar Orbiter Laser Altimeter (LOLA) of NASA's Lunar Reconnaissance Orbiter, the same at sixteen cells to a degree, smoothed a little before it is traced so that its craters do not weigh the bands down. Venus is from the radar altimetry of NASA's Magellan, as the USGS publishes its heights: the global topography at 4,641 metres a cell, a GeoTIFF of 67 MB that `npm run bodies` reads whole and shrinks two cells to one. What Magellan did not measure, 2.6% of the sphere (both poles, wedges in the south and slivers), is taken from NASA's one-degree grid of Venus, which has it from Pioneer Venus and Venera (public domain). Mercury is from the images of NASA's MESSENGER, as the USGS publishes the heights measured from them: the global DEM at 665 metres a cell, a GeoTIFF of 531 MB that `npm run bodies` reads whole and shrinks eight cells to one (public domain). The coarse file of a world is fetched when that world is first chosen; the fine one when it is first looked at closely (zoomed in) or pictured more finely than the coarsest detail (a picture at 1:110m is made from the coarse file). Nothing of another world is fetched at start-up. The files are in the repository, and the grids they are traced from are not: `npm run bodies` keeps them in `node_modules/.cache/bodies/`.

The Earth from space is NASA's Blue Marble: Next Generation, with topography and bathymetry, for August 2004 (public domain). `npm run satellite` fetches it and cuts it into tiles on a sheet of longitude and latitude, in `public/satellite/earth`: four levels, from 1,024 to 8,192 pixels across the world, about 5 MB in all. They are files beside the site, and none is fetched until a picture asks for it.

The other worlds from space are mosaics as the USGS publishes them, all in the public domain, each cut into the same four levels in a folder of its own, nine to twelve megabytes a world and 43 MB in all. The Moon is the global morphology mosaic of the wide-angle camera of NASA's Lunar Reconnaissance Orbiter, by the LROC team at Arizona State University (100 metres to a pixel, grey), which asks that its authors be named: a picture that lies on it names them. Mars is the colour mosaic of the Viking orbiters' pictures, MDIM 2.1 (232 metres). Mercury is the global mosaic of MESSENGER's cameras, its map of reflectance (166 metres, grey). Venus is the mosaic of Magellan's radar, C3-MIDR, in the synthetic colour the USGS gave it (4,641 metres, which is as fine as the finest level here). The first three are four to twelve gigabytes each: `npm run satellite` reads them over the network a few rows at a time and averages them down as they come, so none is ever on disk, and keeps what comes of it. `npm run satellite -- mars` makes one world's again.
