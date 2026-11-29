/**
 * Seafloor visibility and depth maths.
 *
 * The "Seawater opacity" slider is a **nominal** visibility control, not a model
 * of underwater light transport. At slider value S (0…100):
 *
 *     O = S / 100        normalised ocean opacity
 *     V = 1 − O          nominal seafloor visibility factor
 *
 * 100% (O = 1) leaves the ocean exactly as it was; 0% (V = 1) drains it. The
 * shader multiplies the seafloor's displacement and its colour contribution by
 * V. The *perceived* visibility of the floor also depends on the seafloor colour
 * ramp, the vertical exaggeration, the depth, the sun angle, the cloud and haze
 * layers and the camera distance — all of which the panel's hint text mentions.
 * None of this is a claim about real optical clarity.
 *
 * This module is deliberately free of runtime imports so it can be unit-tested
 * directly under Node (see `tests/seawater.test.ts`).
 */

/** Earth's mean radius in metres — the denominator of every depth fraction. */
export const EARTH_RADIUS_M = 6_371_000

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value
}

/** Turns the panel's 0…1 opacity into the 0…1 seafloor visibility factor. */
export function seawaterVisibility(opacity: number): number {
  return 1 - clamp01(opacity)
}

/**
 * How far the sea surface drops for a "Sea Level" fill value, as a fraction of
 * the ocean's full depth: 1 at 0% fill and 0 at 100%. It is the complement of
 * the fill, clamped to 0…1.
 *
 * The caller scales it by the deepest depth fraction **actually present in the
 * map** (see `SeafloorRelief.deepestFraction`) — not by the encoding's ceiling —
 * so that 0% brings the surface down to the deepest floor exactly, instead of
 * overshooting 400 m below it and leaving a dead band where the slider does
 * nothing.
 *
 * This is the geometry counterpart of the opacity slider. Opacity thins the
 * water; sea level lowers its surface. The two are independent.
 */
export function seaLevelDrop(seaLevel: number): number {
  return 1 - clamp01(seaLevel)
}

/**
 * How far outside the ideal sea-level sphere the transparent water mesh is drawn.
 *
 * The seafloor's bathymetry is zero at the coast, so a water sphere sitting
 * exactly at sea level would be coplanar with the flat shelf (and with the whole
 * floor at 0% seafloor relief). A 1e-5 lift (about 64 m at Earth's real radius,
 * far below a pixel on the exaggerated globe) keeps the water in front of that
 * zero-depth floor. It is the day-map coverage mask, not a recessed water
 * sphere, that keeps the sea ice and the day map's land-side coastal strip out
 * of the water coverage.
 */
export const WATER_SURFACE_LIFT = 1e-5

/** The live sea level and surface radius of the layered ocean, in object units. */
export interface WaterSurfaceState {
  /** Filled-depth fraction removed by the Sea Level slider. */
  drop: number
  /** The water sphere's radius: 1 at full sea level, smaller as it drains. */
  radius: number
}

/**
 * The one place the layered water sphere's radius and its shader drop are
 * derived. `Ocean.tsx` scales the mesh by `radius` and writes `drop` to its
 * fragment shader, so the geometry and the shader can never disagree.
 */
export function waterSurfaceState(
  maxDepthRadius: number,
  deepestFraction: number,
  seaLevel: number,
): WaterSurfaceState {
  const drop = maxDepthRadius > 0 ? seaLevelDrop(seaLevel) * deepestFraction : 0
  return { drop, radius: (1 - drop * maxDepthRadius) * (1 + WATER_SURFACE_LIFT) }
}

/**
 * Inverts the depth field's curve encoding: a stored texel (0…255) back to a
 * 0…1 depth fraction (0 = sea level, 1 = the deepest point).
 *
 *     depthFraction = (texel / 255) ^ exponent
 *
 * `tools/fetch-bathymetry.mjs` writes the map with `exponent = 2`, a square-root
 * curve, so the shallow continental shelves keep most of the 8-bit levels.
 */
export function depthFraction(texelByte: number, exponent: number): number {
  return Math.pow(clamp01(texelByte / 255), exponent)
}

/** The depth a stored texel stands for, in metres. */
export function depthMeters(texelByte: number, maxDepthMeters: number, exponent: number): number {
  return depthFraction(texelByte, exponent) * maxDepthMeters
}

/**
 * The deepest point's displacement, as a fraction of the planet's radius, for a
 * given vertical exaggeration. `maxExaggeration × relief` is the stretch; the
 * true ocean is only ~0.17% of Earth's radius deep, so a large stretch is what
 * makes the floor visible at all (and is disclosed in the UI).
 */
export function seafloorDepthRadius(
  maxDepthMeters: number,
  maxExaggeration: number,
  relief: number,
): number {
  return (maxDepthMeters / EARTH_RADIUS_M) * maxExaggeration * Math.max(0, relief)
}
