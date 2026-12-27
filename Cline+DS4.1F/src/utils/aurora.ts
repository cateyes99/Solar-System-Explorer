import { Matrix4, Quaternion, Vector3 } from 'three'
// Explicit `.ts` extensions let Node's test runner import this pure helper
// directly (see tests/tsconfig.json); Vite resolves the same specifiers.
import { lonLatToDirection } from './geo.ts'
import { clamp } from './random.ts'

/**
 * Pure helpers and tuning defaults for Solo Earth's auroras.
 *
 * The rendering lives in `components/3d/Aurora.tsx`; everything here is the
 * small piece of geometry and policy that can be tested without a WebGL context.
 */

/**
 * The aurora activity used until the viewer or `config.jsonc` changes it. A
 * little above the midpoint: the ovals reach into the auroral zone and show
 * their crimson tops clearly while still leaving the quiet and storm extremes
 * as real endpoints on the slider.
 */
export const DEFAULT_AURORA_ACTIVITY = 0.68

/**
 * Default for the belt-variation slider (0…1).
 *
 * Activity says how wide and red the belt is; variation says how strongly its
 * path and brightness evolve along the circumference over time. 0.6 gives
 * clearly travelling bends and bright/dark pulses while keeping the two ovals
 * readable as belts, with calm (0) and stormy-looking (1) as real endpoints.
 */
export const DEFAULT_AURORA_VARIATION = 0.6

/**
 * How much of the atmosphere's night-side floor survives while auroras are on.
 *
 * `Atmosphere` never drops to zero at night: its light factor bottoms out at
 * 12% of full daylight strength. With the default haze slider that floor is
 * still a noticeable blue halo around the limb — exactly where an auroral
 * curtain is most visible. The default here removes 85% of that night floor
 * while leaving the day-side atmosphere untouched. 0 clears the night floor
 * completely; 1 restores the original atmosphere.
 */
export const DEFAULT_AURORA_NIGHT_HAZE_SCALE = 0.15

/**
 * A second, whole-atmosphere multiplier applied only while auroras are active.
 *
 * In Solo Earth's equinox presentation the whole limb sits in the atmosphere's
 * sunset band (`day` is never near zero there), so reducing only the 12% night
 * floor is not enough: the warm limb halo would still compete with the
 * curtains. 0.18 leaves a clean dark frame around the aurora while preserving a
 * trace of air; 1 leaves the atmosphere exactly as the night scale sets it; 0
 * hides Earth's atmosphere completely in aurora mode (the approved fallback).
 */
export const DEFAULT_AURORA_ATMOSPHERE_SCALE = 0.18

/**
 * The dedicated "Fly to the auroras" camera shot, in Earth radii. Far enough
 * that both limb-hugging ovals clear the top header and bottom time bar in the
 * default desktop layout, close enough for the curtains to read clearly.
 */
export const AURORA_VIEW_RADII = 4.75

/**
 * Direction from Earth's centre to the camera for the aurora shot, in world
 * space. Solo Earth's night side is +X (the light is at the origin, Earth at
 * `SOLO_EARTH_POSITION`), and in the equinox orientation both ovals arch across
 * that hemisphere. A little elevation and a slight swing toward dusk give the
 * volumetric curtains more depth than a dead-on equatorial view while keeping
 * both hemispheres in frame.
 */
export const AURORA_VIEW_DIRECTION: [number, number, number] = [1, 0.1, 0.28]

/** Geomagnetic north pole (the centred dipole, not the wandering magnetic pole). */
export const GEOMAGNETIC_NORTH_POLE_LAT = 80.7
export const GEOMAGNETIC_NORTH_POLE_LON = -72.7

/** Deep-night floor of the atmosphere shader, before `uNightHazeScale`. */
export const ATMOSPHERE_NIGHT_FLOOR = 0.12

export interface AuroraAtmosphereOverride {
  /** Multiplier on the atmosphere's night-side floor (`uNightHazeScale`). */
  nightHazeScale: number
  /** Multiplier on the whole atmosphere opacity while auroras are shown. */
  atmosphereScale: number
}

function clampUnit(value: number, fallback: number): number {
  return Number.isFinite(value) ? clamp(value, 0, 1) : fallback
}

/**
 * The atmosphere overrides that apply to Earth right now.
 *
 * Only Solo Earth's aurora layer changes the atmosphere. Every other body, and
 * Solo Earth with auroras switched off, gets the exact identity (`1`, `1`), so
 * their rendering is unchanged.
 */
export function auroraAtmosphereOverride(
  soloEarth: boolean,
  showAurora: boolean,
  nightHazeScale: number,
  atmosphereScale: number,
): AuroraAtmosphereOverride {
  const nightScale = clampUnit(nightHazeScale, DEFAULT_AURORA_NIGHT_HAZE_SCALE)
  const wholeScale = clampUnit(atmosphereScale, DEFAULT_AURORA_ATMOSPHERE_SCALE)
  if (!soloEarth || !showAurora) return { nightHazeScale: 1, atmosphereScale: 1 }
  return { nightHazeScale: nightScale, atmosphereScale: wholeScale }
}

/**
 * The night-side light factor of the atmosphere shader, mirrored in TypeScript
 * so the policy can be tested. `day` is its smooth day/night weight (0 = deep
 * night, 1 = full day). With `nightHazeScale = 1` this equals the original
 * `0.12 + 0.88 * day`.
 */
export function atmosphereLight(day: number, nightHazeScale: number): number {
  const d = clamp(day, 0, 1)
  const s = clampUnit(nightHazeScale, 1)
  return (ATMOSPHERE_NIGHT_FLOOR * s) * (1 - d) + d
}

/**
 * Local Earth-fixed direction of the geomagnetic north pole, aligned with the
 * day-map projection so the ovals sit over the right part of the globe (northern
 * Canada / Greenland rather than an arbitrary longitude).
 */
export function geomagneticNorthPoleLocal(uvOffsetU: number): Vector3 {
  const [x, y, z] = lonLatToDirection(
    GEOMAGNETIC_NORTH_POLE_LON,
    GEOMAGNETIC_NORTH_POLE_LAT,
    uvOffsetU,
  )
  return new Vector3(x, y, z).normalize()
}

/**
 * Rotation taking the aurora layer's local frame into world space.
 *
 * The layer is built around +Y with +Z pointing at magnetic midnight. `up` is
 * the world direction of the geomagnetic dipole's north pole and `sunDir` the
 * world direction from Earth's centre to the Sun. The returned basis is
 * right-handed: local +Z is the antisunward direction projected perpendicular
 * to `up`, so the midnight bulge always faces away from the Sun while the ring
 * stays centred on the tilted magnetic pole.
 */
// Scratch objects keep the per-frame call allocation-free in the render loop;
// every call fully overwrites them before use. Passing no target returns a fresh
// quaternion, which is what tests and other callers get.
const basisPole = new Vector3()
const basisSun = new Vector3()
const basisMidnight = new Vector3()
const basisSide = new Vector3()
const basisReference = new Vector3()
const basisMatrix = new Matrix4()

export function auroraBasis(
  up: Vector3,
  sunDir: Vector3,
  target: Quaternion = new Quaternion(),
): Quaternion {
  const pole = basisPole.copy(up)
  if (pole.lengthSq() < 1e-12) pole.set(0, 1, 0)
  pole.normalize()

  const sun = basisSun.copy(sunDir)
  if (sun.lengthSq() < 1e-12) sun.set(0, 0, -1)
  sun.normalize()

  // Antisunward = -sun, minus its component along the dipole axis. That leaves
  // the midnight direction in the plane perpendicular to the pole, making the
  // frame's local X axis the dawn/dusk direction.
  const midnight = basisMidnight.copy(sun).negate().addScaledVector(pole, sun.dot(pole))
  if (midnight.lengthSq() < 1e-10) {
    // The Sun is exactly over a magnetic pole (not reachable in this scene, but
    // keep the basis finite and deterministic anyway).
    const reference = Math.abs(pole.z) < 0.9 ? basisReference.set(0, 0, 1) : basisReference.set(1, 0, 0)
    midnight.copy(reference).addScaledVector(pole, -reference.dot(pole))
  }
  midnight.normalize()
  basisSide.crossVectors(pole, midnight).normalize()
  basisMatrix.makeBasis(basisSide, pole, midnight)
  return target.setFromRotationMatrix(basisMatrix)
}
