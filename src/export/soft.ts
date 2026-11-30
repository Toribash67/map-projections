// Finer than its source by less than this, a picture is as sharp as it would be anyway: nothing is said.
const SEEN = 1.05;
// Past this many times, how many is not said: where a map stretches without end, as at the rim of an azimuthal one, the number
// only says that it does.
const MOST = 20;

/**
 * What the export view says beside a picture that lies on a picture of its world from space, where that picture is not as fine as
 * the export: over how much of the map it is coarser, and by how much at the worst (see `softness`); and how many of its tiles could
 * not be fetched, where a coarser one was drawn in the place of each. Of a drawing, which carries the world as a picture of a size
 * of its own, it first says how many pixels `across` that is. `world` is the world as a sentence names it. Null where there is
 * nothing to say.
 */
export function softText({ factor, share }: { factor: number; share: number }, missed: number, world: string, across?: number): string | null {
  const said: string[] = [];
  if (across !== undefined) said.push(`In a drawing ${world} is a picture ${across.toLocaleString('en-GB')} pixels across.`);
  if (factor > SEEN) {
    const percent = Math.max(1, Math.round(share * 100));
    const much = factor > MOST ? `by more than ${MOST} times at its most stretched` : `by up to ${Number(factor.toFixed(1))} times`;
    said.push(`The picture of ${world} is coarser than this export over ${percent >= 100 ? 'all' : `${percent}%`} of the map, ${much}.`);
  }
  if (missed > 0) said.push(`${missed} ${missed === 1 ? 'tile' : 'tiles'} of the picture of ${world} could not be fetched, and it is coarser where ${missed === 1 ? 'it is' : 'they are'}.`);
  return said.length > 0 ? said.join(' ') : null;
}
