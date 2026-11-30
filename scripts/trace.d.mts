/// <reference types="geojson" />
// The types of what scripts/trace.mjs gives, so that a test in TypeScript can use it.

/** The parts of a grid where its values are `level` or more, as polygons on the sphere, and how many of their rings cross: none, if all is well. */
export function traced(values: Float32Array, width: number, height: number, level: number, tolerance: number, least: number): { band: GeoJSON.MultiPolygon; crossed: number };
/** A grid smoothed by a Gaussian whose sigma is `degrees`. */
export function smoothed(grid: { metres: Float32Array; width: number; height: number }, degrees: number): Float32Array;
/** The share of the sphere where a grid is `level` or more: each cell weighed by the cosine of the latitude of its middle. */
export function shareAbove(values: Float32Array, width: number, height: number, level: number): number;
/** How many points some bands have in all. */
export function pointsOf(bands: GeoJSON.MultiPolygon[]): number;
