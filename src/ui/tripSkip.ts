import type { App } from '../app';

/**
 * A click or a key anywhere while a trip between two worlds is under way ends it, and does nothing else: the press does not reach
 * what it was made on. The listeners are on the window, before anything else hears of the press, and stop it only while a trip is
 * under way, or for what is left of a press that ended one.
 */
export function watchTrip(app: App): void {
  // The pointer whose press ended a trip: its release, and the click that comes of it, are not passed on either.
  let swallowed: number | null = null;
  const stop = (e: Event) => {
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  window.addEventListener(
    'pointerdown',
    (e) => {
      swallowed = null;
      if (!app.isTravelling) return;
      swallowed = e.pointerId;
      stop(e);
      app.endTrip();
    },
    true,
  );
  for (const type of ['pointerup', 'pointercancel', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu'] as const) {
    window.addEventListener(
      type,
      (e) => {
        if (swallowed === null) return;
        stop(e);
        // The click is the last of a press.
        if (type === 'click' || type === 'pointercancel') swallowed = null;
      },
      true,
    );
  }
  window.addEventListener(
    'keydown',
    (e) => {
      // A key held down from before the trip, as the arrow that chose the world may be, is not a press.
      if (!app.isTravelling || e.repeat) return;
      // A key that only goes with another is not one either.
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      stop(e);
      app.endTrip();
    },
    true,
  );
}
