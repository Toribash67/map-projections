import './style.css';
import { App } from './app';
import type { DrawingModel } from './drawing/model';
import { loadPrefs, savePrefs, type Prefs } from './prefs';
import { createLocator } from './locator/locator';
import { createDrawingToolbar } from './ui/drawingToolbar';
import { createExportView, type ExportView } from './ui/exportView';
import { createSidebar } from './ui/sidebar';
import { watchTrip } from './ui/tripSkip';
import { createLayersPanel } from './ui/layersPanel';
import { createZoomControl } from './ui/zoomControl';

declare global {
  interface Window {
    __app: App;
    __drawing: DrawingModel;
    __export: ExportView;
  }
}

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

const canvas = find<HTMLCanvasElement>('#map');
// What was remembered from the last visit, and kept up as it changes.
const prefs: Prefs = loadPrefs();
const app = new App(canvas, prefs);
app.subscribe(() => {
  // The app replaces these when they change, so the same objects mean nothing to keep.
  // The world that is kept is the one that is shown, never one that was only asked for: it may not come.
  if (app.theme === prefs.theme && app.overrides === prefs.overrides && app.layers === prefs.layers && app.body === prefs.body) return;
  Object.assign(prefs, { theme: app.theme, overrides: app.overrides, layers: app.layers, body: app.body });
  savePrefs(prefs);
});
const tools = createDrawingToolbar(app, canvas, find('#notice'), prefs.drawMode, (mode) => {
  prefs.drawMode = mode;
  savePrefs(prefs);
});
find('#tools').append(tools.el);
createLayersPanel(app, find('#actions'));
const exportView = createExportView(app, { app: find('#app'), side: find('#export-side'), preview: find('#preview'), actions: find('#actions') }, prefs.print, (print) => {
  prefs.print = print;
  savePrefs(prefs);
});
find('#zoom').append(createZoomControl(app));
createLocator(find('#locator'), app, prefs.locator, (locator) => {
  prefs.locator = locator;
  savePrefs(prefs);
});
// With a picture being made there is no trip between worlds: the map is not what is looked at.
createSidebar(app, find('#sidebar'), () => exportView.isOpen);
watchTrip(app);
// For tests.
window.__app = app;
window.__drawing = tools.model;
window.__export = exportView;
