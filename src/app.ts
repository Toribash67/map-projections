import { BODIES, BODY_IDS, type BodyId } from './bodies/body';
import { capOceanLayer } from './geo/capCells';
import { shapeToGeoJSON, type Shape } from './drawing/model';
import { DURATION, MorphController } from './morph/controller';
import { buildScene, type Scene } from './morph/scene';
import { canSlide, Slide } from './morph/slide';
import { getDef, stops } from './projections/catalog';
import { ACROSS, across, DRIFT, DUSK, pathOf, placed, sighted, viewAt, type Moving, type Path } from './trip/flight';
import { discOf, globePicture, paintFlight, paintSky, type Disc } from './trip/globe';
import { compile, stateForStop } from './projections/compile';
import type { CompiledProjection, LonLat, ProjectionState, Stop } from './projections/types';
import { drawScene } from './render/draw';
import { bodyStyle, styleOf, type Style } from './render/style';
import type { MapSnapshot } from './export/render';
import { COARSE, DEFAULT_MAP_LAYERS, sceneLayers, type GraticuleStep, type MapData, type MapLayerId, type MapLayers } from './layers/layers';
import { bodyDataNow, loadBodyData, NO_DATA } from './layers/mapData';
import { matchStop } from './projections/compile';
import { computeScreen, isCovered, projectPoint, screenToLonLat, type ScreenTransform, type Viewport } from './screen/screen';
import { applyView, clampView, FIT, zoomAbout, type View } from './screen/view';
import { visibleCap } from './screen/visible';
import { indicatrixStep, type Member } from './tissot/indicatrix';
import { currentScheme, watchScheme } from './theme/scheme';
import { applyToPage, chromeScheme, resolvePalette, type ColourKey, type Overrides, type ThemeId } from './theme/themes';

type Pair = [number, number];

// How long (ms) a zoom from a button or a key takes.
const ZOOM_TIME = 150;
// Zoomed in this far, the map is drawn with finer coastlines, or on another world finer bands. They are too many to cut whole on every frame of a drag, so only what is in the window is cut.
const FINE_FROM = 3;
// Where even that takes longer than this (ms), as where the window shows most of a map that is slow to work out, a map that is moving
// has the coarse coastlines, and the finer ones come when it has been left alone this long (ms).
const FINE_BUDGET = 40;
const FINE_AFTER = 250;
const REST_SHARE = 0.6;
// How long (ms) the map has to have been still before it is painted with what is only worth painting for a map that is: see `drawScene`.
const STILL_AFTER = 150;

/**
 * A trip between two worlds under way: a flight along the row of worlds, in which the map folds into a globe as the view pulls back
 * and the other world's globe unfolds into the map it was as the view closes in. See `App.setBody`.
 */
interface Trip {
  /** The world travelled to. */
  to: BodyId;
  /** The map the trip began on, or that the map was going to: the map it ends on. */
  home: ProjectionState;
  /** The globe it folds into and unfolds from, with `home`'s centre. */
  globe: ProjectionState;
  /** What the world travelled to is drawn from, once it has come. */
  data: MapData | null;
  /** Where its flight begins: on a world at rest, or with the view of the flight that was left for this one, moving as it was. */
  from: BodyId | Moving;
  /** How long (ms) a flight of this trip from one world to another is: longer where the map folds and unfolds on the way. */
  whole: number;
  /** How long (ms) the flight is, how much of it has gone, and when its last frame was. It is held half way until the world has come. */
  length: number;
  gone: number;
  last: number;
  /** Whether it has been half way, where the map becomes the other world's and its globe begins to unfold. */
  turned: boolean;
  /** How dark the page is, 0 to 1. */
  dark: number;
  /** Where along the row the trip began: the stars are as they were there, and move as the view moves from it. */
  origin: number | null;
  /** The flight for the window as it is, where a globe at rest is in that window, and which worlds it ever has in sight: made when first needed, and again if the window changes. */
  flight: { path: Path; disc: Disc; seen: boolean[] } | null;
  /**
   * Still pictures of the globes that are not the map's own, which is drawn as the map is. `data` is what each was drawn from,
   * `whole` whether it has as many pixels as the screen, and `left` whether it is of a world the map has been of in this trip,
   * which is kept as the map had it.
   */
  pictures: Map<BodyId, { canvas: HTMLCanvasElement; data: MapData | null; whole: boolean; left: boolean }>;
}

const GLOBE = stops.find((s) => s.id === 'globe')!;
// The worlds' true radii, in the order of the row.
const RADII = BODY_IDS.map((id) => BODIES[id].radiusKm);
// A world that is passed in a flight is never as large as the two it is between: its picture has this share of their pixels each way.
const PASSED = 0.5;
// The colour of a world that is passed before anything of it has been fetched: the middle of its bands.
const MIDDLE = 3;
const drawingsOf = (shapes: Shape[]): GeoJSON.GeometryCollection => ({ type: 'GeometryCollection', geometries: shapes.map(shapeToGeoJSON) });

/** Whether two states are the same map, number for number. */
const sameState = (a: ProjectionState, b: ProjectionState): boolean => {
  const key = (s: ProjectionState) => JSON.stringify([s.defId, Object.entries(s.params).sort(), s.orientation.lon, s.orientation.lat, s.orientation.tilt]);
  return key(a) === key(b);
};

/**
 * The single store: what the map shows, and the canvas it is drawn on. A morph's scene is cut
 * once when it starts, and its frames only blend. A map at rest or changed live is rebuilt with
 * the cheaper live cut. Frames are requested only while there is something to draw.
 *
 * A change between two maps of one definition is a slide, not a morph: the state itself moves from one to the other, and each
 * frame is the real map of the state in between, rebuilt live. While it runs, `state` is that state in between.
 *
 * A change of world is a trip, which has frames of its own: see `setBody` and `tripFrame`.
 *
 * This is the map as it is explored, and it has only the layers that can move with it. The finer layers of land and sea, the names
 * and the title box belong to a picture for export, which is made of the map at rest: see `createExportView`.
 */
export class App {
  state: ProjectionState;
  viewport: Viewport;
  /** How the fitted map is looked at: zoomed and panned. */
  view: View = FIT;
  /** Which layers the map shows. Replaced when it changes, never changed in place. */
  layers: MapLayers = DEFAULT_MAP_LAYERS;
  /** The look of the map and the page, and the colours set by hand over it. */
  theme: ThemeId = 'auto';
  overrides: Overrides = {};
  shapes: Shape[] = [];
  /** The world that is shown. */
  body: BodyId = 'earth';
  /** The world that was asked for: the same, but while another is being fetched or travelled to. */
  wanted: BodyId = 'earth';
  /** Why the world asked for is not shown, until another is asked for. */
  bodyNotice: string | null = null;
  /** What the map is drawn from now: the world's coarse data, or nothing yet of a world the visit began on. */
  data: MapData = COARSE;
  /** The projection last chosen from the list, whose defaults the resets return to. */
  selected: Stop;

  private readonly ctx: CanvasRenderingContext2D;
  private readonly now = () => performance.now();
  private readonly controller = new MorphController(this.now);
  private slide: Slide | null = null;
  private readonly listeners: (() => void)[] = [];
  // Replaced, never changed in place: the live cut caches what it prepares by geometry object.
  private drawings: GeoJSON.GeometryCollection = { type: 'GeometryCollection', geometries: [] };
  private scene: Scene = { layers: {}, indicatrices: [] };
  // The map's colours: the theme's, for the scheme the system is in now, with those set by hand.
  private colours = styleOf(resolvePalette('auto', {}, currentScheme()));
  // The theme's own style, before a world's ground and lines are put in it.
  private themed = this.colours;
  private trip: Trip | null = null;
  // The drawings of the worlds that are not shown, each put by when its world was left: they last as long as the visit.
  private readonly putBy = new Map<BodyId, Shape[]>();
  private stale = true;
  private sceneIsMorph = false;
  private frameId = 0;
  // The last fit, by everything it depends on. Moving the centre does not change it.
  private fitKey = '';
  private fit: ScreenTransform | null = null;
  // The fit under the view, kept so that a map that has not changed keeps the very same screen.
  private viewed: { fit: ScreenTransform; view: View; screen: ScreenTransform } | null = null;
  private zoomTween: { from: View; at: Pair; factor: number; startedAt: number } | null = null;
  // The finer coastlines, or the finer bands of another world, once fetched, and whether they have been asked for.
  private fine: MapData | null = null;
  private fineAsked = false;
  // How long a frame with them last took, about, the layers it was timed with, and whether the map has been left alone since it last changed.
  private fineCost = 0;
  private fineTimed: MapLayers | null = null;
  private rested = false;
  private restTimer = 0;
  // Whether the map has been still a moment, and is painted in full.
  private atEase = false;
  private easeTimer = 0;
  // What choosing a projection needs to know that the state does not say. See stateForStop.
  private centreBeforeConic: LonLat | undefined;
  private tiltByHand = false;

  /** `kept` is what was remembered from the last visit of how the map looks and what it shows. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    kept: { theme?: ThemeId; overrides?: Overrides; layers?: MapLayers; body?: BodyId } = {},
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.theme = kept.theme ?? this.theme;
    this.overrides = kept.overrides ?? this.overrides;
    this.layers = kept.layers ?? this.layers;
    // A visit that begins on another world begins there, with no Earth shown first: its lowest ground, until its bands have come.
    if (kept.body && kept.body !== 'earth') [this.body, this.wanted, this.data] = [kept.body, kept.body, NO_DATA];
    this.selected = GLOBE;
    this.state = stateForStop(this.selected);
    this.viewport = { width: canvas.clientWidth, height: canvas.clientHeight };
    this.controller.jumpTo(this.memberOf(this.state));
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.watchPixelRatio();
    // The scene holds no colours, so a change of scheme only repaints it.
    watchScheme(() => this.restyle());
    // The colours of what was remembered, on the map and the page, before the first frame.
    this.restyle();
    this.resize();
    if (this.data === NO_DATA) this.fetchBody(this.body);
  }

  get isMorphing(): boolean {
    return this.controller.isMorphing;
  }

  get isSliding(): boolean {
    return this.slide !== null;
  }

  /** Whether a trip between two worlds is under way. */
  get isTravelling(): boolean {
    return this.trip !== null;
  }

  /** The map at rest or in a slide, with the fit it is drawn with, or null while a morph runs or a trip is under way. */
  get live(): { compiled: CompiledProjection; screen: ScreenTransform } | null {
    if (this.trip || this.controller.tick()) return null;
    const { compiled, screen } = this.controller.source()[0]!;
    return { compiled, screen };
  }

  /** What the map shows now, as everything an export needs of it, or null while a morph, a slide, a zoom or a trip is under way: only a map at rest is exported. */
  snapshot(): MapSnapshot | null {
    if (this.trip || this.controller.tick() || this.slide || this.zoomTween) return null;
    return { body: this.body, state: this.state, named: this.named(), layers: this.layers, style: this.colours, drawings: this.drawings, view: this.view, viewport: this.viewport };
  }

  /** The projection the map is called by: the one chosen from the list while the map is still a setting of it, or the one it has become. */
  private named(): { name: string; params: ProjectionState['params'] } {
    return this.selected.defId === this.state.defId ? this.selected : (matchStop(this.state) ?? { name: 'Custom', params: {} });
  }

  /** Calls `fn` whenever the state, the viewport or the drawings change, and when a morph ends. Returns how to stop. */
  subscribe(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  /** Goes to a named projection: by a slide from a map of the same definition, by a morph from any other, or by redirecting the morph under way. Ignored during a trip. */
  select(stop: Stop): void {
    if (this.trip) return;
    this.selected = stop;
    const conic = (defId: string) => getDef(defId).family === 'conic';
    if (conic(stop.defId) && !conic(this.state.defId)) {
      const { lon, lat } = this.state.orientation;
      this.centreBeforeConic = [lon, lat];
    }
    // What carries over is read from where a slide is going, not from the map in between: a tilt half way to Transverse Mercator's is not one set by hand.
    const from = this.slide?.to ?? this.state;
    const next = stateForStop(stop, from, { centreBeforeConic: this.centreBeforeConic, tiltByHand: this.tiltByHand });
    // A tilt a stop brought, or none, is not one set by hand.
    this.tiltByHand &&= stop.tilt === undefined && next.orientation.tilt !== 0;
    this.goTo(next);
  }

  /** Changes the map with motion, as a reset or a typed value does: a slide if the definition stays, an ordinary morph if not. Ignored while a morph runs. */
  setAnimated(patch: Partial<ProjectionState>): void {
    // Like a live change, it is ignored while a morph runs: only choosing a projection redirects one.
    if (this.trip || this.controller.tick()) return;
    if (patch.orientation && patch.orientation.tilt !== this.state.orientation.tilt) this.tiltByHand = true;
    const next = { ...this.state, ...patch };
    // During a slide the state is the map in between, and a control changes one number of it. The rest of what the slide was going
    // to is kept: whatever the change leaves as it is on screen goes on to where it was going.
    const going = this.slide?.to;
    if (going && going.defId === next.defId) {
      const kept = <T extends Record<string, number>>(now: T, wanted: T, target: T): T =>
        // A parameter left to the map is not among them at all.
        Object.fromEntries(Object.keys({ ...target, ...wanted }).map((key) => [key, wanted[key] === now[key] ? (target[key] ?? wanted[key]) : wanted[key]]).filter(([, value]) => value !== undefined)) as T;
      next.params = kept(this.state.params, next.params, going.params);
      next.orientation = kept(this.state.orientation, next.orientation, going.orientation);
    }
    this.goTo(next);
  }

  /** Changes the map at once, with no morph. It takes over a slide where the slide is, and is ignored while a morph runs. */
  setLive(patch: Partial<ProjectionState>): void {
    if (this.trip || this.controller.tick()) return;
    this.slide = null;
    if (patch.orientation && patch.orientation.tilt !== this.state.orientation.tilt) this.tiltByHand = true;
    this.show({ ...this.state, ...patch });
    this.notify();
  }

  /** Puts a state on screen as the map at rest. */
  private show(state: ProjectionState): void {
    this.state = state;
    this.controller.jumpTo(this.memberOf(state));
    this.invalidate();
  }

  /**
   * Looks at the map another way, at once. Ignored while a morph runs, whose scene is cut for the views it began with. A slide keeps
   * going under the new view.
   */
  setView(view: View): void {
    if (this.trip || this.controller.tick()) return;
    this.zoomTween = null;
    this.applyView(view);
  }

  /** Zooms by a factor about a place on the map, the middle if none is given, over a moment: for a button or a key, which have no cursor to follow. */
  zoomBy(factor: number, at: Pair = [this.viewport.width / 2, this.viewport.height / 2]): void {
    if (this.trip || this.controller.tick()) return;
    // From where a zoom under way is going, so that two presses in a row are two steps.
    const from = this.zoomTween ? zoomAbout(this.zoomTween.from, this.viewport, this.zoomTween.at, this.zoomTween.factor) : this.view;
    this.applyView(from);
    // At the fit, or as far in as the map goes, there is nowhere to zoom to.
    if (zoomAbout(from, this.viewport, at, factor).zoom === from.zoom) {
      this.zoomTween = null;
      return;
    }
    this.zoomTween = { from, at, factor, startedAt: this.now() };
    this.request();
  }

  private applyView(next: View): void {
    const view = clampView(next, this.viewport);
    if (view.zoom === this.view.zoom && view.panX === this.view.panX && view.panY === this.view.panY) return;
    this.view = view;
    this.controller.resize((m) => ({ ...m, screen: this.screenFor(m.compiled) }));
    this.invalidate();
    this.notify();
  }

  /**
   * The view for a map about to be morphed to: the same zoom, with the place now in the middle of the window still in the middle, so
   * that what was being looked at stays in sight. The fit, if the new map cannot show that place, or there is no map at rest to read it from.
   */
  private viewOnto(next: ProjectionState): View {
    if (this.view.zoom === 1) return FIT;
    const live = this.live;
    const [cx, cy] = [this.viewport.width / 2, this.viewport.height / 2];
    const focus = live ? screenToLonLat(live.compiled, live.screen, [cx, cy]) : null;
    const compiled = compile(next);
    if (!focus || !isCovered(compiled, focus)) return live ? FIT : this.view;
    const [x, y] = projectPoint(compiled, this.fitFor(compiled), focus);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return FIT;
    const { zoom } = this.view;
    return clampView({ zoom, panX: -zoom * (x - cx), panY: -zoom * (y - cy) }, this.viewport);
  }

  private goTo(next: ProjectionState): void {
    const morphing = this.controller.tick();
    if (!morphing && canSlide(this.state, next)) {
      // The state on screen is the start, which mid-slide is the map in between. Nothing to do where it is the map asked for already.
      this.slide = sameState(this.state, next) ? null : new Slide(this.state, next, this.now());
      if (this.slide) this.request();
      this.notify();
      return;
    }
    // The controller holds the map in between of a slide cut short, so the morph starts from there.
    this.slide = null;
    this.zoomTween = null;
    // The maps on screen keep the view they have; the one arrived at has its own.
    this.view = this.viewOnto(next);
    this.state = next;
    const before = this.controller.target();
    this.controller.morphTo(this.memberOf(next));
    if (this.controller.target() !== before) this.invalidate();
    this.notify();
  }

  /**
   * Asks for a world. It is shown when its data has come, which for the Earth is at once: the map is then that world's, whole, with
   * the drawings that were made on it, and the finer data of the world that was left is forgotten. If its data does not come the
   * map stays as it is, and `bodyNotice` says why. Asking for the world that is shown takes back an asking that has not come yet.
   *
   * The change is a trip, unless `trip` is false or the system has been asked for less motion. A trip is one flight along the row
   * of worlds, which are each at its true size beside the others and in the order they are listed in:
   *
   * 1. As the view pulls back from the world, the page darkens to space and the map folds into the globe, by the morph it has,
   *    keeping where it is centred and easing back to the whole map. From the globe, whole, there is no fold.
   * 2. The view goes along the row, past the worlds between. They are still pictures of their globes: one that is passed is drawn
   *    from what has been fetched of it, and as plain ground if nothing has, as nothing is fetched for it.
   * 3. Half way the map becomes the other world's, and as the view closes in on it its globe unfolds into the map that was left
   *    and the page lightens. To the globe there is no unfolding. If the world's data has not come by then, the view waits there.
   *
   * The projection, its parameters and its centre are the same on arrival; the zoom is not, and the map arrives whole. While it is
   * under way nothing of the map can be changed. Asking again for the world travelled to does nothing. Asking for another does not
   * begin again: the flight goes on to that world from where the view is, moving as it was (see `aimAt`).
   */
  setBody(id: BodyId, how: { trip?: boolean } = {}): void {
    const flown = how.trip !== false && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.trip) {
      if (id === this.trip.to) return;
      if (flown) {
        this.wanted = id;
        this.bodyNotice = null;
        this.aimAt(id);
        this.notify();
        return;
      }
      this.endTrip();
    }
    if (id === this.wanted && this.bodyNotice === null) return;
    this.wanted = id;
    this.bodyNotice = null;
    if (id !== this.body) {
      if (flown) this.startTrip(id);
      this.fetchBody(id);
    }
    this.notify();
  }

  /** Ends a trip at once: on the new world if it has come, as the map was. If it has not, on the world the map is of, as the map was, and the new one is shown with no trip when it comes. */
  endTrip(): void {
    const trip = this.trip;
    if (!trip) return;
    this.trip = null;
    this.controller.jumpTo(this.memberOf(trip.home));
    // Past half way the world has changed already.
    if (trip.to !== this.body && trip.data) this.become(trip.to, trip.data);
    this.invalidate();
    this.notify();
  }

  /** Begins a trip to a world from the map as it is, or from where it is going. */
  private startTrip(id: BodyId): void {
    // Where a slide is going, or a morph, which the state is already.
    const home = this.slide?.to ?? this.state;
    const globe = stateForStop(GLOBE, home, { centreBeforeConic: this.centreBeforeConic, tiltByHand: this.tiltByHand });
    this.slide = null;
    this.zoomTween = null;
    this.state = home;
    // The maps on screen keep the view they have as they fold; the globe is whole, whatever the zoom was.
    this.view = FIT;
    this.controller.morphTo(this.memberOf(globe));
    // From the globe, whole, that did nothing: there is no fold and no unfolding, and the flight is as long as it takes to cross.
    // Otherwise it is as long as a fold and an unfolding, one in each half of it.
    const length = this.controller.isMorphing ? Math.max(ACROSS, 2 * DURATION) : ACROSS;
    this.trip = { to: id, home, globe, data: null, from: this.body, whole: length, length, gone: 0, last: this.now(), turned: false, dark: 0, origin: null, flight: null, pictures: new Map() };
    this.invalidate();
  }

  /**
   * Turns a trip under way to another world. Nothing begins again: the flight to that world sets off from where the view is, moving
   * as it was, the page stays as dark as it is, and the map goes on folding, or folds again if it had begun to unfold.
   *
   * Turned back to the world the map is of, the map unfolds from how it is, at once, as the view closes in again: a flight half as
   * long, which is as long as an unfolding.
   */
  private aimAt(id: BodyId): void {
    const trip = this.trip!;
    const { path } = (trip.flight ??= this.flightOf(trip));
    const held = !trip.turned && !trip.data && trip.gone >= trip.length / 2;
    const back = id === this.body;
    const length = back ? trip.whole / 2 : trip.whole;
    trip.from = viewAt(path, Math.min(1, trip.gone / trip.length), held ? 0 : length / trip.length);
    [trip.to, trip.length, trip.gone, trip.turned, trip.flight] = [id, length, 0, back, null];
    trip.data = back ? this.data : null;
    const before = this.controller.target();
    this.controller.morphTo(this.memberOf(back ? trip.home : trip.globe));
    // A morph that goes somewhere else is another scene; one that goes on as it was is not cut again.
    if (this.controller.target() !== before) this.stale = true;
    if (!back) this.fetchBody(id);
    this.request();
  }

  /** Fetches what a world is drawn from, and shows the world when it has come, if it is still the one wanted. */
  private fetchBody(id: BodyId): void {
    loadBodyData(id, 'coarse').then(
      (data) => this.landed(id, data),
      () => this.lost(id),
    );
  }

  /** A world's data has come: a trip to it can go on past half way, and with no trip the world is shown. */
  private landed(id: BodyId, data: MapData): void {
    if (this.trip?.to === id) {
      // If the trip was waiting for it, it goes on from now, and not from when it began to wait.
      if (!this.trip.data) this.trip.last = this.now();
      this.trip.data = data;
      this.request();
    } else this.arrive(id, data);
  }

  /** A world's data has come, with no trip. Unless another has been asked for since, the map is that world's from here on. */
  private arrive(id: BodyId, data: MapData): void {
    if (id !== this.wanted || (id === this.body && data === this.data)) return;
    this.become(id, data);
  }

  /** The map is a world's from here on, drawn from this data. */
  private become(id: BodyId, data: MapData): void {
    if (id !== this.body) {
      // Drawings belong to a world: those of the one that is left are put by, and those made on this one are taken up.
      this.putBy.set(this.body, this.shapes);
      this.shapes = this.putBy.get(id) ?? [];
      this.drawings = drawingsOf(this.shapes);
      this.body = id;
      this.forgetFine();
      // The map arrives whole.
      this.zoomTween = null;
      this.view = FIT;
      this.controller.resize((m) => ({ ...m, screen: this.screenFor(m.compiled) }));
    }
    this.data = data;
    this.invalidate();
    // The world's own ground and lines, in place of those of the world that was left. It tells the listeners too.
    this.restyle();
  }

  /** A world's data did not come. The map stays the world it is, or goes to the Earth if it had nothing yet of the world it began on. */
  private lost(id: BodyId): void {
    if (id !== this.wanted) return;
    // A trip to it is over: the map is as it was, at once.
    if (this.trip?.to === id) {
      this.controller.jumpTo(this.memberOf(this.trip.home));
      this.trip = null;
      this.invalidate();
    }
    const notice = `${BODIES[id].name} could not be fetched`;
    if (id === this.body) {
      this.body = 'earth';
      this.forgetFine();
      this.data = COARSE;
      this.invalidate();
    }
    this.wanted = this.body;
    this.bodyNotice = notice;
    this.restyle();
  }

  /** The finer data is a world's: it is forgotten when the world changes, and what was being fetched of it is dropped when it comes. */
  private forgetFine(): void {
    this.fine = null;
    this.fineAsked = false;
    this.fineCost = 0;
    this.fineTimed = null;
  }

  /** The colours and line widths the map is drawn with now. */
  get style(): Style {
    return this.colours;
  }

  setTheme(theme: ThemeId): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.restyle();
  }

  /** Sets one of the map's colours by hand, as '#rrggbb', over the theme's; null takes it off again. */
  setOverride(key: ColourKey, colour: string | null): void {
    if ((this.overrides[key] ?? null) === colour) return;
    const { [key]: _, ...rest } = this.overrides;
    this.overrides = colour === null ? rest : { ...rest, [key]: colour };
    this.restyle();
  }

  /** Works out the colours afresh, repaints the map with them, and puts them on the page round it. The scene holds no colours, so it is not cut again. */
  private restyle(): void {
    const system = currentScheme();
    const palette = resolvePalette(this.theme, this.overrides, system);
    // A theme changes the page, the accent and the panels on another world, and never its ground or the lines drawn on it.
    this.themed = styleOf(palette);
    this.colours = bodyStyle(this.themed, BODIES[this.body]);
    // The paper look with nothing set by hand is what the page has of its own, and follows the system by itself.
    const own = this.theme === 'auto' && Object.keys(this.overrides).length === 0;
    applyToPage(document.documentElement, own ? null : palette, chromeScheme(this.theme, system));
    this.request();
    this.notify();
  }

  /** Whether the Tissot indicatrices are shown: one of the layers. */
  get tissot(): boolean {
    return this.layers.on.tissot;
  }

  setTissot(on: boolean): void {
    this.setLayer('tissot', on);
  }

  /** Shows or hides a layer. */
  setLayer(id: MapLayerId, on: boolean): void {
    if (on === this.layers.on[id]) return;
    this.layers = { ...this.layers, on: { ...this.layers.on, [id]: on } };
    this.invalidate();
    this.notify();
  }

  setGraticuleStep(step: GraticuleStep): void {
    this.setLayerOptions({ graticuleStep: step });
  }

  /** Changes the choices that go with the layers: how fine the graticule is, and whether it lies under the land. */
  setLayerOptions(patch: Partial<Omit<MapLayers, 'on'>>): void {
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    if (keys.every((key) => patch[key] === this.layers[key])) return;
    this.layers = { ...this.layers, ...patch };
    this.invalidate();
    this.notify();
  }

  /** Call after replacing `shapes`. */
  invalidateGeometry(): void {
    this.drawings = drawingsOf(this.shapes);
    this.invalidate();
    this.notify();
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  private memberOf(state: ProjectionState): Member {
    const compiled = compile(state);
    return { compiled, screen: this.screenFor(compiled), weight: 1 };
  }

  /** The fit depends on the projection's shape and the viewport, never on its centre longitude and latitude. */
  private fitFor(c: CompiledProjection): ScreenTransform {
    const tilt = c.def.tiltEnabled ? c.state.orientation.tilt : 0;
    const key = JSON.stringify([c.def.id, { ...c.def.defaultParams, ...c.state.params }, tilt, this.viewport]);
    if (key !== this.fitKey || !this.fit) {
      this.fit = computeScreen(c, this.viewport);
      this.fitKey = key;
    }
    return this.fit;
  }

  /** Where a map is drawn: its fit, under the view. */
  private screenFor(c: CompiledProjection): ScreenTransform {
    const fit = this.fitFor(c);
    if (this.viewed?.fit !== fit || this.viewed.view !== this.view) this.viewed = { fit, view: this.view, screen: applyView(fit, this.view, this.viewport) };
    return this.viewed.screen;
  }

  private invalidate(): void {
    this.stale = true;
    if (this.view.zoom >= FINE_FROM && !this.fine && !this.fineAsked) void this.fetchFine();
    this.rested = false;
    this.atEase = false;
    window.clearTimeout(this.restTimer);
    this.restTimer = this.fine && this.view.zoom >= FINE_FROM && this.fineCost > FINE_BUDGET ? window.setTimeout(this.rest, FINE_AFTER) : 0;
    this.request();
  }

  /** The map has been left alone: if it was too slow to have the finer coastlines while it moved, it is drawn with them now. */
  private readonly rest = (): void => {
    if (this.controller.tick() || this.slide || this.zoomTween) return;
    this.rested = true;
    this.stale = true;
    this.request();
  };

  /** Fetches the finer coastlines, or the finer bands of another world, the first time the map is looked at closely, and draws the map again with them. */
  private async fetchFine(): Promise<void> {
    this.fineAsked = true;
    const body = this.body;
    try {
      const fine = await loadBodyData(body, 'fine');
      // The world has changed meanwhile: what came is not this world's.
      if (body !== this.body) return;
      this.fine = fine;
    } catch {
      // The finer data could not be fetched: the map stays as it is, and it is asked for again the next time.
      if (body === this.body) this.fineAsked = false;
      return;
    }
    this.stale = true;
    this.request();
  }

  private request(): void {
    if (!this.frameId) this.frameId = requestAnimationFrame(this.frame);
  }

  /**
   * Cuts the scene of what the controller has on screen: a morph whole and at once, a map at rest by the live cut. `fine` is the
   * finer data to cut it from, for a map at rest that is looked at closely, of which only what the window shows is cut.
   */
  private build(fine: MapData | null): void {
    const [source, target] = [this.controller.source(), this.controller.target()];
    const maps = (target ? [...source, target] : source).map((m) => m.compiled);
    const layers = sceneLayers(this.layers, maps, this.drawings, fine ?? this.data, BODIES[this.body]);
    // What a map cannot show is only seen in a morph, where it folds over as it moves to its place on the other map: its ocean comes as cells too.
    const cells = target ? capOceanLayer([...source, target]) : null;
    if (cells) layers.capOcean = cells;
    // Zoomed in, the indicatrices are closer together and smaller, and only those in or near the window are worked out.
    this.scene = buildScene(layers, source, target, this.tissot && { step: indicatrixStep(this.view.zoom), viewport: this.viewport }, fine ? visibleCap(source[0]!.compiled, source[0]!.screen, this.viewport) : null);
    this.sceneIsMorph = target !== null;
    this.stale = false;
  }

  /**
   * A frame of a trip: the page as dark as it is by now, with the stars; the still pictures of the other worlds' globes where the
   * view has them; and the map's own world as the map is, folding or unfolding, as large as the view has it and where. Half way
   * the map becomes the other world's.
   */
  private tripFrame(trip: Trip): void {
    const { ctx, viewport } = this;
    const [now, half] = [this.now(), trip.length / 2];
    const passed = now - trip.last;
    trip.last = now;
    trip.gone += passed;
    // It waits half way until the world has come: its coming asks for the next frame.
    const held = !trip.turned && trip.gone >= half && !trip.data;
    if (held) trip.gone = half;
    else if (!trip.turned && trip.gone >= half) this.turn(trip);
    const morphing = this.controller.tick();
    if (this.stale || (this.sceneIsMorph && !morphing)) this.build(null);
    const left = trip.length - trip.gone;
    // The page darkens as the trip begins and lightens over the last of it, and is never changed at once: a trip that is turned to another world stays as dark as it is.
    const to = left <= DUSK ? 0 : 1;
    trip.dark += Math.max(-passed / DUSK, Math.min(passed / DUSK, to - trip.dark));
    const flight = (trip.flight ??= this.flightOf(trip));
    const { path, disc } = flight;
    const u = Math.min(1, trip.gone / trip.length);
    paintSky(ctx, viewport, this.themed.background, trip.dark, DRIFT * (across(path, u).x - trip.origin!));
    const here = BODY_IDS.indexOf(this.body);
    paintFlight(ctx, BODY_IDS.map((id, which) => (which !== here && flight.seen[which] ? this.pictureOf(trip, id) : null)), path, disc, viewport, u);
    // The map's own world is drawn as the map is, which fits the window: so as many times smaller as its globe is, about its globe's middle.
    const at = placed(path, here, u, disc);
    const by = at.r / disc.r;
    if (at.x + (viewport.width - disc.cx) * by > 0 && at.x - disc.cx * by < viewport.width) {
      ctx.save();
      ctx.translate(at.x - disc.cx * by, at.y - disc.cy * by);
      ctx.scale(by, by);
      drawScene(ctx, this.scene, this.controller.t(), this.colours, { over: true, quick: true });
      ctx.restore();
    }
    if (left <= 0 && !morphing) {
      // It has arrived. The map is painted as a map at rest is from here on.
      this.trip = null;
      this.invalidate();
      this.notify();
      return;
    }
    if (!held || trip.dark < 1) this.request();
  }

  /**
   * Half way: the map becomes the world travelled to, whose globe unfolds from here into the map that was left. To the globe there
   * is no unfolding. The world that is left is a still picture from here on, as the map had it.
   */
  private turn(trip: Trip): void {
    trip.turned = true;
    const canvas = globePicture(this.memberOf(trip.globe), this.layers, this.data, BODIES[this.body], this.colours, this.viewport, this.canvas.width / this.viewport.width, this.drawings);
    trip.pictures.set(this.body, { canvas, data: this.data, whole: true, left: true });
    this.become(trip.to, trip.data!);
    this.controller.jumpTo(this.memberOf(trip.globe));
    this.controller.morphTo(this.memberOf(trip.home));
    this.stale = true;
  }

  /** A trip's flight for the window as it is: its way along the row, where a globe at rest is, and the worlds it ever has in sight. */
  private flightOf(trip: Trip): NonNullable<Trip['flight']> {
    const disc = discOf(this.memberOf(trip.globe));
    const path = pathOf(RADII, typeof trip.from === 'string' ? BODY_IDS.indexOf(trip.from) : trip.from, BODY_IDS.indexOf(trip.to), this.viewport.width, disc);
    trip.origin ??= path.from.x;
    return { path, disc, seen: sighted(path, this.viewport.width, disc) };
  }

  /**
   * A still picture of the globe of a world that is not the map's own, for the window as it is: as the map would have it, from what
   * has come of it, or plain ground in the middle one of its colours. The world travelled to has as many pixels as the screen, as
   * it is closed in on, and is made again when its data has come. The same picture each time until it would be another.
   */
  private pictureOf(trip: Trip, id: BodyId): HTMLCanvasElement {
    const whole = id === trip.to;
    const data = (whole ? trip.data : null) ?? bodyDataNow(id);
    const had = trip.pictures.get(id);
    if (had && (had.left || (had.data === data && (had.whole || !whole)))) return had.canvas;
    const body = BODIES[id];
    const style = bodyStyle(this.themed, body);
    const ratio = (this.canvas.width / this.viewport.width) * (whole ? 1 : PASSED);
    const canvas = globePicture(this.memberOf(trip.globe), this.layers, data ?? NO_DATA, body, data ? style : { ...style, ocean: body.bands!.colours[MIDDLE]! }, this.viewport, ratio, drawingsOf(this.putBy.get(id) ?? []));
    trip.pictures.set(id, { canvas, data, whole, left: false });
    return canvas;
  }

  private readonly frame = (): void => {
    this.frameId = 0;
    if (this.trip) return this.tripFrame(this.trip);
    const slide = this.slide;
    if (slide) {
      const { state, done } = slide.at(this.now());
      if (done) this.slide = null;
      this.show(state);
    }
    const zooming = this.zoomTween;
    if (zooming) {
      const u = Math.min(1, (this.now() - zooming.startedAt) / ZOOM_TIME);
      if (u >= 1) this.zoomTween = null;
      // Eased out, and even in the zoom's own terms: each moment multiplies by the same.
      this.applyView(zoomAbout(zooming.from, this.viewport, zooming.at, zooming.factor ** (1 - (1 - u) ** 2)));
    }
    const morphing = this.controller.tick();
    const settled = this.sceneIsMorph && !morphing;
    // When a frame with the finer coastlines began to be built, if this is one.
    let began: number | null = null;
    if (this.stale || settled) {
      // A map looked at closely has the finer coastlines, whether it is still or moving, so they do not come and go. A morph is cut
      // whole and at once, which they are too many for: it has the coarse ones.
      const fine = !morphing && this.view.zoom >= FINE_FROM && (this.fineCost <= FINE_BUDGET || this.rested) ? this.fine : null;
      if (fine) began = performance.now();
      this.build(fine);
    }
    const moving = morphing || this.slide !== null || this.zoomTween !== null;
    drawScene(this.ctx, this.scene, this.controller.t(), this.colours, { quick: moving || !this.atEase });
    // A map that has stopped is painted again in full once it has been still a moment: until then it may be about to move again.
    window.clearTimeout(this.easeTimer);
    if (!moving && !this.atEase) {
      this.easeTimer = window.setTimeout(() => {
        this.atEase = true;
        this.request();
      }, STILL_AFTER);
    }
    if (began !== null) {
      // The first frame with a layer is not timed, as it has the layer to make ready. A quick frame is believed at once, and a slow one a quarter, as one frame can be slow by chance.
      // A frame after a rest takes nearly twice as long as the same frame in a run of them, and it is a run that is asked about.
      const took = (performance.now() - began) * (this.rested ? REST_SHARE : 1);
      if (this.fineTimed === this.layers) this.fineCost += took < this.fineCost ? took - this.fineCost : (took - this.fineCost) / 4;
      this.fineTimed = this.layers;
    }
    if (morphing || this.slide || this.zoomTween) this.request();
    if (settled || slide) this.notify();
  };

  /** Sizes the canvas store by the pixel ratio and refits every map on screen to a new viewport, then draws at once, as resizing clears the canvas. */
  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!(width > 0 && height > 0)) return;
    const ratio = window.devicePixelRatio || 1;
    const [storeWidth, storeHeight] = [Math.round(width * ratio), Math.round(height * ratio)];
    const sized = this.canvas.width !== storeWidth || this.canvas.height !== storeHeight;
    if (sized) [this.canvas.width, this.canvas.height] = [storeWidth, storeHeight];
    this.ctx.setTransform(storeWidth / width, 0, 0, storeHeight / height, 0, 0);
    if (width !== this.viewport.width || height !== this.viewport.height) {
      this.viewport = { width, height };
      // A view at its limit in the old window may be past it in the new one.
      this.view = clampView(this.view, this.viewport);
      this.controller.resize((m) => ({ ...m, screen: this.screenFor(m.compiled) }));
      this.stale = true;
      // A trip's flight and the pictures of its globes are of the window as it was: they are made again for this one.
      if (this.trip) {
        this.trip.flight = null;
        this.trip.pictures.clear();
      }
      this.notify();
    }
    if (!sized && !this.stale) return;
    cancelAnimationFrame(this.frameId);
    this.frame();
  }

  /** A change of pixel ratio alone, as on moving to another screen, resizes nothing on the page. */
  private watchPixelRatio(): void {
    matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`).addEventListener(
      'change',
      () => {
        this.resize();
        this.watchPixelRatio();
      },
      { once: true },
    );
  }
}
