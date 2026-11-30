import type { App } from '../app';
import { BODIES, BODY_IDS } from '../bodies/body';
import { el } from './dom';

/**
 * The choice of world, for the whole app: a radio for each, in a group named 'World' that the stylesheet lays out in two rows, and under it why a world that was asked for
 * is not shown. The one that is checked is the one asked for, which is the one shown but while another is on its way; if that one
 * does not come the choice goes back, and the line says so. `quiet` says when a change is to have no trip, as when a picture is
 * being made.
 *
 * During a trip a press on it is not kept from it, as a press anywhere else is: choosing another world asks for that world, and a
 * press on the world that is being travelled to ends the trip there, as a press anywhere else does.
 */
export function createWorldChooser(app: App, quiet: () => boolean): HTMLElement {
  const root = el('div', 'world-chooser');
  const group = el('div', 'worlds');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', 'World');
  const inputs = BODY_IDS.map((id) => {
    const label = el('label', 'world');
    label.dataset.world = id;
    const input = el('input', '');
    input.type = 'radio';
    input.name = 'world';
    input.value = id;
    input.addEventListener('change', () => app.setBody(id, { trip: !quiet() }));
    // The world travelled to is checked already, so a press on it changes nothing: it is a press like any other, and ends the trip.
    input.addEventListener('click', () => {
      if (app.isTravelling && id === app.wanted) app.endTrip();
    });
    label.append(input, el('span', '', BODIES[id].name));
    group.append(label);
    return { id, input };
  });
  // Not a paragraph: the sidebar has no descriptions, and this is there only when something has gone wrong.
  const notice = el('div', 'world-notice');
  notice.setAttribute('role', 'alert');
  root.append(group, notice);

  const render = () => {
    for (const { id, input } of inputs) input.checked = id === app.wanted;
    notice.hidden = app.bodyNotice === null;
    notice.textContent = app.bodyNotice ?? '';
  };
  app.subscribe(render);
  render();
  return root;
}
