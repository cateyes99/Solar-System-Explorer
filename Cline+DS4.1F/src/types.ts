/**
 * Domain types for the Solar System Explorer.
 *
 * Scientific data lives in `src/data` and never imports from `components`/`store`.
 * Presentation-only hints (textures, glow, rings) live in `src/data/visuals.ts`.
 */

export type BodyId =
  | 'sun'
  | 'mercury'
  | 'venus'
  | 'earth'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'pluto'
  | 'moon'
  | 'belt'
  | 'comet'
  | 'halley'

/** Every body that can be orbited, focused and followed. */
export type FocusTargetId = BodyId | 'spacecraft'

/**
 * `dwarf` is a world that is round and orbits the Sun but has not cleared its
 * lane — which is exactly why Pluto is no longer counted among the planets.
 */
export type BodyKind = 'star' | 'planet' | 'dwarf' | 'moon' | 'belt' | 'comet'

export interface CelestialBody {
  id: BodyId
  name: string
  kind: BodyKind
  /** Child-friendly classification, e.g. "Rocky world" or "Gas giant". */
  type: string
  diameterKm: number
  /** Mean distance from the Sun (0 for the Sun itself). */
  distanceFromSunKm: number
  /** Sidereal orbital period in Earth days (0 for the Sun). */
  orbitalPeriodDays: number
  /** Sidereal rotation period in hours; negative means retrograde spin. */
  rotationPeriodHours: number
  /** Semi-major axis in kilometres. */
  semiMajorAxisKm: number
  orbitalEccentricity: number
  /** Longitude of perihelion (degrees) at J2000. */
  longitudeOfPeriapsisDeg: number
  /** Mean longitude (degrees) at J2000. */
  meanLongitudeJ2000Deg: number
  /** Inclination of the orbit to the ecliptic (degrees, J2000). */
  orbitalInclinationDeg: number
  /** Longitude of the ascending node (degrees, J2000). */
  longitudeOfAscendingNodeDeg: number
  /**
   * Secular rates of change of the orbital elements, per Julian century, from
   * JPL's "Keplerian Elements for Approximate Positions of the Major Planets"
   * (E. M. Standish). When present, the elements are advanced from J2000 to the
   * simulated date, so the orbit keeps its real shape, tilt and orientation for
   * centuries instead of slowly drifting away from the true path.
   *
   * The mean longitude's own rate is not stored: the mean anomaly already
   * advances at the sidereal rate implied by `orbitalPeriodDays`, which equals
   * the published L̇ − ϖ̇ to the precision of the data.
   */
  semiMajorAxisRateKmPerCentury?: number
  eccentricityRatePerCentury?: number
  inclinationRateDegPerCentury?: number
  ascendingNodeRateDegPerCentury?: number
  longitudeOfPeriapsisRateDegPerCentury?: number
  axialTiltDeg: number
  /** Number of confirmed natural satellites (rounded, approximate). */
  moons: number
  /** Mean surface / cloud-top temperature in Celsius. */
  temperatureC: number
  massEarths: number
  /** Surface gravity in m/s². */
  surfaceGravity: number
  /** Representative colour used for UI accents. */
  color: string
  tagline: string
  description: string
  facts: string[]
  didYouKnow: string
  /**
   * Shown the first time a visitor clicks this body in the scene, when finding
   * it is meant to feel like a discovery (the comets). Most bodies have no
   * message of their own, so clicking them simply selects them.
   */
  discoveryToast?: string
  /** Set for natural satellites. */
  parentId?: BodyId
}

/** A small visual satellite rendered around a planet. */
export interface SatelliteDefinition {
  id: string
  name: string
  parentId: BodyId
  diameterKm: number
  orbitalRadiusKm: number
  orbitalPeriodDays: number
  color: string
  note: string
  /**
   * Inclination of the moon's orbit to the ecliptic (degrees). Most large moons
   * circle their planet's equator, so this is close to the planet's obliquity —
   * which is why Titan's orbit leans 27° and Titania's stands nearly upright.
   */
  orbitalInclinationDeg?: number
  /** Longitude of the ascending node (degrees); 0 when not measured here. */
  longitudeOfAscendingNodeDeg?: number
  /** Argument of periapsis (degrees). */
  argumentOfPeriapsisDeg?: number
  /** Orbital eccentricity — small, but real: our Moon's is 0.055. */
  orbitalEccentricity?: number
  /** Mean anomaly at J2000.0 (degrees): where the moon sits on its orbit. */
  meanAnomalyJ2000Deg?: number
}

export type ScaleMode = 'educational' | 'relativeSize' | 'distances' | 'custom'

/**
 * Which set of orbital elements the scene draws.
 *
 *  - `realistic`   : the JPL/Standish elements advanced to the simulated date by
 *                    their secular rates, with the measured J2000 mean anomalies
 *                    and ascending nodes for the moons. This is the true Solar
 *                    System — the real shapes, tilts, orientations and positions.
 *  - `educational` : the same orbits frozen at J2000, with the moons' starting
 *                    angles seeded from their names instead of measured. Tidier
 *                    and easier to read, but no longer the real thing.
 */
export type OrbitModel = 'realistic' | 'educational'

/**
 * Graphics quality. `ultra` is "high, plus the 16K Earth maps" — a deliberately
 * chosen tier that only Earth's day and night maps answer to; everything else
 * (geometry, stars, asteroids, post-processing) is identical to `high`. It is
 * never selected automatically (see `SolarSystemScene`).
 */
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra'

/**
 * Which implementation draws Earth's ocean. Only Earth has a sea, so only Earth
 * reads it; the switcher lives in the planet panel (see `data/seawaterModes.ts`).
 *
 *  - `surface`    : the single-mesh "faded floor". The ocean is part of the
 *                   planet's own surface material and fades in place — the floor
 *                   sinks into view and its colour is revealed through a nominal
 *                   water column. One mesh and one material, so it is the
 *                   cheaper option, and it is the default.
 *  - `volumetric` : the two-mesh "real water layer". The seafloor is always drawn
 *                   fully drained and a separate, transparent water mesh sits at
 *                   sea level above it, with depth-based body colour and a sun
 *                   glint. One extra transparent draw call.
 *
 * A planned third implementation only needs a new member here, a matching entry
 * in `SEAWATER_MODES`, and its rendering branch — the switcher and the shared
 * slider follow that registry.
 */
export type SeawaterModeId = 'surface' | 'volumetric'

/**
 * Which wave model draws the volumetric ocean's surface. Both run side by side
 * behind one switcher in the planet panel (see `data/waveStyles.ts`); only the
 * layered "volumetric" seawater mode has a wave field to choose between, so the
 * switcher is shown only while that mode is active.
 *
 *  - `spectral` : the living, procedural sea. A directional spectrum of plane
 *                 waves evaluated from the sphere's own direction, with a
 *                 globe-wide wind field, a crest warp, transient wave sources
 *                 and advected noise chop. There is no map to seam or slide, so
 *                 the surface genuinely evolves. It is the default.
 *  - `ripples`  : the original tiling ripple normal map, slid across the
 *                 surface — a base layer plus a finer, differently-scrolling
 *                 detail layer. Cheaper, but the pattern repeats.
 */
export type WaveStyleId = 'spectral' | 'ripples'

/**
 * The body colour of the volumetric ocean. The panel's "Ocean colour" switcher
 * offers them side by side (see `data/oceanColours.ts`); only the layered
 * "volumetric" mode has a body of water to tint, so the switcher is shown only
 * while that mode is active.
 *
 * Most give their colour as a `waterTint` — or, for a two-tone sea, a
 * `shallowTint` for the shelves and a `deepTint` for the basins — plus an
 * `absorption` that sets how quickly the shelves fall away to the deep colour.
 * The day map's own ocean colour is recoloured by that tint (its brightness
 * kept, its own blue replaced), so the chosen colour is the colour seen from
 * orbit, where only the large-scale colour is visible.
 *
 * The three words `data/oceanColours.ts` defines — **default**, **natural** and
 * **original** — mean the same here:
 *
 *  - `natural`  : the **default** — no tint at all, so the day map's own ocean
 *                 colour is kept exactly as it is, with no recolouring. It leads
 *                 the switcher as the reference every other preset recolours
 *                 from.
 *  - `blue`     : a teal shelf falling to a deep navy basin.
 *  - `deep`     : a deeper, more saturated pair.
 *  - `abyss`    : the darkest option, a steel shelf over an ink-blue basin.
 *  - `tropical` : a bright turquoise over a slightly deeper teal.
 */
export type OceanColourId = 'blue' | 'deep' | 'abyss' | 'tropical' | 'natural'

export interface CustomScale {
  /** 0.2 = strongly compressed sizes, 1 = true relative sizes. */
  sizeExponent: number
  /** 0.5 = tight orbits, 3 = very spread out orbits. */
  orbitSpread: number
  /** Visual radius of the Sun in scene units. */
  sunRadius: number
}

export type CameraMode = 'system' | 'planet' | 'follow' | 'cinematic'

export interface CameraRequest {
  id: number
  targetId: FocusTargetId | null
  mode: CameraMode
  distanceScale: number
  /**
   * Optional exact framing distance in body radii. Used by composed shots such
   * as Solo Earth's aurora view, where the ordinary `radius × distanceScale +
   * radius × 0.9 + 0.35` framing would leave too much empty space and varies
   * with the selected scale mode.
   */
  distanceRadii?: number
  /**
   * Optional world-space direction from the target towards the camera. Without
   * it a flight keeps the viewer's current approach direction.
   */
  direction?: [number, number, number]
}

export interface TimeSpeedOption {
  id: string
  label: string
  daysPerSecond: number
  shortLabel: string
}

export interface AstronomyFact {
  id: string
  text: string
  category: 'planets' | 'stars' | 'moons' | 'space' | 'history'
}

export type LessonId =
  | 'sun'
  | 'sizes'
  | 'distances'
  | 'gravity'
  | 'day-night'
  | 'seasons'
  | 'moon-phases'
  | 'orbits'

export interface Lesson {
  id: LessonId
  title: string
  emoji: string
  summary: string
  steps: LessonStep[]
  /** Actions offered to the child at the end of the lesson. */
  sceneAction?: LessonSceneAction
}

export interface LessonStep {
  text: string
  /** Optional emphasis line shown in larger type. */
  highlight?: string
}

export interface LessonSceneAction {
  label: string
  targetId?: BodyId
  scaleMode?: ScaleMode
  daysPerSecond?: number
  showOrbitFlow?: boolean
}

export type WhatIfId = 'two-moons' | 'earth-jupiter-size' | 'no-sun' | 'no-rotation'

export interface WhatIfScenario {
  id: WhatIfId
  title: string
  question: string
  explanation: string
  takeaway: string
  emoji: string
}

export interface TourStage {
  id: string
  title: string
  narration: string
  targetId: FocusTargetId | null
  distanceScale: number
  duration: number
  /** Optional side effects applied when the stage begins. */
  apply?: {
    daysPerSecond?: number
    scaleMode?: ScaleMode
    showOrbitFlow?: boolean
    showAsteroidBelt?: boolean
  }
}

export interface TravelDestination {
  id: BodyId
  name: string
  description: string
  /** Approximate one-way light time from Earth, in minutes. */
  lightMinutesFromEarth: number
  funFact: string
}
