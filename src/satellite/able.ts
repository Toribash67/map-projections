let able: boolean | null = null;

/**
 * Whether this browser can warp a picture at all: whether it has WebGL 2. Asked once, of a canvas made for the asking, and
 * remembered. It is asked only when a picture of the Earth is wanted or can be chosen, and not as the page loads.
 */
export function canWarp(): boolean {
  if (able === null) {
    try {
      able = typeof document !== 'undefined' && document.createElement('canvas').getContext('webgl2') !== null;
    } catch {
      able = false;
    }
  }
  return able;
}
