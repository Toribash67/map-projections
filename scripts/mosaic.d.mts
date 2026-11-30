// The types of what scripts/mosaic.mjs gives, so that a test in TypeScript can use it.

/** Makes a plane of samples smaller a row at a time, each sample the mean of all that lies under it: `out` is whole when the last row has been pushed. */
export function shrinker(width: number, height: number, across: number, down: number): { out: Uint8Array; push(row: Uint8Array): void };
/** The picture at `url` made `across` pixels wide and half as high, in red, green and blue. */
export function reduced(url: string, across: number, said?: (share: number) => void): Promise<Buffer>;
