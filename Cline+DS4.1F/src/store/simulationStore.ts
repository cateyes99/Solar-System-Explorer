import { create } from 'zustand'
import type {
  BodyId,
  CameraMode,
  CameraRequest,
  CustomScale,
  FocusTargetId,
  LessonId,
  OrbitModel,
  OceanColourId,
  QualityLevel,
  ScaleMode,
  SeawaterModeId,
  WaveStyleId,
  WhatIfId,
} from '../types'
import { DEFAULT_SEAWATER_MODE, isSeawaterModeId } from '../data/seawaterModes'
import { DEFAULT_WAVE_STYLE, isWaveStyleId } from '../data/waveStyles'
import { DEFAULT_OCEAN_COLOUR, isOceanColourId } from '../data/oceanColours'
import { WAVE_INTENSITY_DEFAULT } from '../utils/waves'
import {
  AURORA_VIEW_DIRECTION,
  AURORA_VIEW_RADII,
  DEFAULT_AURORA_ACTIVITY,
  DEFAULT_AURORA_ATMOSPHERE_SCALE,
  DEFAULT_AURORA_NIGHT_HAZE_SCALE,
  DEFAULT_AURORA_VARIATION,
} from '../utils/aurora'
import { DEFAULT_CUSTOM_SCALE } from '../utils/scale'
import { clampSpacecraftSize, DEFAULT_SPACECRAFT_SIZE } from '../utils/spacecraftSize'
import { pickFact } from '../data/facts'
import { findClosestSpeed, DEFAULT_SPEED_INDEX, TIME_SPEEDS } from '../data/missions'
import { audio } from '../utils/audio'
import { clock } from '../utils/simulationClock'
import { translate } from '../i18n'
import type { Language } from '../i18n'

export type ToastTone = 'info' | 'fun' | 'alert'

/**
 * A batch of already-validated settings, applied once at startup from the JSONC
 * configuration file (see `src/config/appConfig.ts`). Every field is optional:
 * anything left out keeps its current value.
 */
export interface SettingsPatch {
  language?: Language
  earthAtmosphereOpacity?: number
  earthCloudCoverage?: number
  earthCloudOpacity?: number
  earthCloudDynamics?: number
  earthTerrainRelief?: number
  /** Whether Earth's old mirror-smooth mountain sheen is restored (see `earthMountainSheen`). */
  earthMountainSheen?: boolean
  earthSeafloorRelief?: number
  earthSeawaterOpacity?: number
  /** How full the volumetric ocean is, 0…1 (see `earthSeaLevel`). */
  earthSeaLevel?: number
  /** How strong the volumetric ocean's waves are, 0…1 (see `earthWaveIntensity`). */
  earthWaveIntensity?: number
  /** How fine/dense the volumetric ocean's rings are, 0…1 (see `earthSwellDetail`). */
  earthSwellDetail?: number
  /** How strong the volumetric ocean's sky reflection is, 0…1 (see `earthSkyReflection`). */
  earthSkyReflection?: number
  /** The volumetric ocean's body colour (see `data/oceanColours.ts`). */
  earthOceanColour?: OceanColourId
  /** How wide the volumetric ocean's shallow-shelf band is (see `earthShallowDepth`). */
  earthShallowDepth?: number
  /** Which ocean implementation Earth draws (see `data/seawaterModes.ts`). */
  earthSeawaterMode?: SeawaterModeId
  /** Which wave model the volumetric ocean draws (see `data/waveStyles.ts`). */
  earthWaveStyle?: WaveStyleId
  leftPanelOpacity?: number
  rightPanelOpacity?: number
  /** The spacecraft's size level, 1…100 (see `utils/spacecraftSize`). */
  spacecraftSize?: number
  /** Whether Earth's optional "World map" overlay starts switched on. */
  showEarthMap?: boolean
  /** Whether Solo Earth's auroral ovals start switched on. */
  showAurora?: boolean
  /** Aurora activity, 0…1 (see `auroraActivity`). */
  auroraActivity?: number
  /** Belt variation (shape/brightness motion along the circumference), 0…1. */
  auroraVariation?: number
  /** Night-side atmosphere floor multiplier while auroras are on, 0…1. */
  auroraNightHazeScale?: number
  /** Whole-atmosphere multiplier while auroras are on, 0…1. */
  auroraAtmosphereScale?: number
}

export interface Toast {
  id: number
  message: string
  tone: ToastTone
}

interface UiState {
  settingsOpen: boolean
  educationOpen: boolean
  lessonId: LessonId | null
  whatIfOpen: boolean
  factCardOpen: boolean
  welcomeVisible: boolean
  helpOpen: boolean
  /** Mission Control's own "Spacecraft controls" popup. */
  spacecraftHelpOpen: boolean
  /** The left (controls) and right (information) side panels fold away independently. */
  leftPanelCollapsed: boolean
  rightPanelCollapsed: boolean
  /** The bottom time-and-travel console folds away on its own too. */
  bottomBarCollapsed: boolean
  /** 0…1 opacity of each side panel's body (its header controls never fade). */
  leftPanelOpacity: number
  rightPanelOpacity: number
}

interface CinematicState {
  active: boolean
  paused: boolean
  stageIndex: number
}

export interface SimulationState {
  /* Time */
  paused: boolean
  speedIndex: number
  direction: 1 | -1

  /* Selection */
  selectedId: FocusTargetId | null
  hoveredId: FocusTargetId | null

  /* Camera */
  cameraMode: CameraMode
  followTargetId: FocusTargetId | null
  cameraRequest: CameraRequest | null
  /**
   * When true, following the spacecraft keeps the view behind its nose instead
   * of holding a fixed world-space offset. Only affects the ship, never planets.
   */
  chaseCamera: boolean
  /**
   * When true (and the chase camera is on), engaging the chase flies the camera
   * in to a close, framed distance once, then leaves the zoom to the user.
   */
  chaseAutoFrame: boolean

  /* Layers */
  showOrbits: boolean
  showLabels: boolean
  showAsteroidBelt: boolean
  showNebula: boolean
  showOrbitFlow: boolean
  /**
   * Whether Earth's optional "World map" overlay is drawn: national and regional
   * borders, capitals and major cities, from Natural Earth vector data. Off by
   * default so the shipped globe looks exactly as it always has, and only Earth
   * reads it (see `components/3d/EarthMap.tsx`).
   */
  showEarthMap: boolean
  /**
   * Which names the "World map" draws on Earth: `false` (the default) names the
   * cities, `true` swaps the smaller cities for the country names. Capitals are
   * named either way — only the third kind of name swaps (see
   * `components/3d/EarthMap.tsx`).
   */
  showCountryNames: boolean
  /**
   * Whether capitals are named *alongside* the country names. It only bites
   * while `showCountryNames` is on: with the city names, capitals are always
   * named. Off by default, because a capital badge next to its country's name
   * occludes the smaller countries.
   */
  showCapitalNames: boolean
  /**
   * How strongly Earth's atmosphere is drawn: 0 = invisible (bare surface),
   * 1 = full strength. Only Earth has this control, so no other body reads it.
   */
  earthAtmosphereOpacity: number
  /**
   * How solid Earth's cloud deck is: 0 = no clouds (fully transparent), 1 = the
   * full cloud layer. Matches the atmosphere slider's direction, so 0% always
   * means “none” on both. Only Earth has clouds, so only Earth reads it.
   */
  earthCloudOpacity: number
  /**
   * How lively the cloud *shapes* are: 0 = frozen mid-drift, 1 = the full swirl
   * and morph. The deck's faster-than-surface rotation is always on, so it keeps
   * slipping over the ground even at 0. Only Earth has clouds.
   */
  earthCloudDynamics: number
  /**
   * How much of the sky the cloud deck fills: 0 = a few scattered wisps, 1 = a
   * near-continuous sheet. Only Earth has clouds, so only Earth reads it.
   */
  earthCloudCoverage: number
  /**
   * How much of Earth's real elevation model is applied: 0 = a smooth globe,
   * 1 = the full vertical exaggeration. Earth is the only body with a terrain
   * model, so no other body reads it. See `TerrainVisuals` for the exaggeration
   * it scales.
   */
  earthTerrainRelief: number
  /**
   * Whether Earth's land is mirror-smooth again, restoring the old "mountain
   * sheen": when sunlight grazes the globe, mountains catch a brilliant, glassy
   * highlight instead of staying matte. Off by default, because it is caused by
   * a long-standing premultiplied-alpha accident in the ocean maps — every land
   * texel ended up with zero roughness, and the partial-alpha coast texels kept
   * their old matte green, drawing pale rectangular frames around the lakes and
   * coasts. The switch is honest about that: on returns the exact pre-fix look,
   * frames included. Only Earth reads it (see `components/3d/terrain.ts`).
   */
  earthMountainSheen: boolean
  /**
   * How far the real seafloor is displaced below sea level: 0 = a flat floor,
   * 1 = the full vertical exaggeration. It is deliberately separate from
   * `earthTerrainRelief`, so the drained ocean can be dialled in on its own.
   * Earth is the only body with a bathymetry model, so no other body reads it.
   */
  earthSeafloorRelief: number
  /**
   * How opaque Earth's ocean is: 1 = fully opaque (the shipped look), 0 = the
   * ocean is drained and the seafloor is revealed. A *nominal* visibility
   * control, not a physical model of underwater light (see `utils/seawater.ts`).
   * One shared slider drives both ocean implementations (see
   * `earthSeawaterMode`), only its label changes.
   */
  earthSeawaterOpacity: number
  /**
   * How full the ocean is in the "volumetric" mode: 1 = the water surface sits
   * at mean sea level and the ocean is at its full depth, 0 = the surface has
   * dropped to the deepest floor and the seafloor is fully exposed. It is
   * independent of `earthSeawaterOpacity` — the level moves the surface, the
   * opacity thins the water. Only Earth reads it, and only the layered water
   * mesh acts on it (see `components/3d/Ocean.tsx`).
   */
  earthSeaLevel: number
  /**
   * How strong the volumetric ocean's wave animation is: 0 = completely still,
   * 1 = the tuned maximum, and the default 0.25 already reads as a living sea.
   * One slider scales the wave amplitude, the flow speed, the churning chop and
   * the coastal surf together (see `utils/waves.ts`). Only the layered water mesh
   * acts on it; the painted "surface" ocean has no waves, so its panel slider is
   * not shown.
   */
  earthWaveIntensity: number
  /**
   * How fine and dense the "volumetric" ocean's rings/arcs (the swell's crests)
   * are, 0…1. At 0 they are the normal shipped size; as it rises a static shear
   * scrunches them progressively smaller and more numerous, up to a very fine,
   * dense sea. Only the layered water mesh acts on it. See `data/visuals.ts`
   * (`swellDetail`) and the panel's "Ring detail" slider.
   */
  earthSwellDetail: number
  /**
   * How strong the "volumetric" ocean's Fresnel reflection of the sky is, 0…1.
   * At 0 the surface shows only its dark body colour and the Sun's point-light
   * glint (the flat, plastic look); at 1 it reflects the full tuned amount, so
   * the limb picks up the bright, view-dependent sheen that reads as water from
   * orbit. One slider scales the surface's `skyStrength` (see `WaterSurfaceVisuals`
   * in `data/visuals.ts`). Only the layered water mesh acts on it.
   */
  earthSkyReflection: number
  /**
   * The body colour of the "volumetric" ocean: `natural` (the default), which
   * leaves the day map's own colour unrecoloured, plus four two-tone recolours —
   * a teal shelf over a deep navy basin (`blue`), a deeper pair, a steel shelf
   * over an ink-blue abyss, and a bright turquoise. Most options give a
   * `shallowTint`/`deepTint` pair (or a single `waterTint`) and an `absorption`
   * that sets how quickly the shelves fall away (see `data/oceanColours.ts`),
   * and only the layered water mesh acts on it. It is the panel's "Ocean colour"
   * switcher.
   */
  earthOceanColour: OceanColourId
  /**
   * How wide the "volumetric" ocean's shallow-shelf band is: the water depth
   * (0…1 of the full column) at which the preset's shallow tint has fully given
   * way to its deep tint. A small value (0.007, the default) leaves only a thin
   * coastal shelf and keeps the deep basins one uniform field; a large one lets
   * the shallow tint cover much of the ocean and shows the seafloor's shape. It
   * is the shader's `smoothstep` edge (see `data/visuals.ts`, `shallowDepth`),
   * and only the layered water mesh acts on it.
   */
  earthShallowDepth: number
  /**
   * Which wave model the "volumetric" ocean draws: the living, procedural
   * "spectral" sea (the default) or the original tiling "ripples" normal map.
   * Both are chosen under Volumetric mode, and only the layered water mesh acts
   * on it; the painted "surface" ocean has no waves. See `data/waveStyles.ts`.
   */
  earthWaveStyle: WaveStyleId
  /**
   * Which implementation draws Earth's ocean: the single-mesh "surface" fade
   * (the default, and the cheaper one) or the two-mesh "volumetric" water layer.
   * Only Earth reads it. See `data/seawaterModes.ts`.
   */
  earthSeawaterMode: SeawaterModeId
  /**
   * Solo Earth's Aurora Borealis and Aurora Australis. Only Earth in Solo Earth
   * mode reads these; the full Solar System never mounts the layer. Off by
   * default — the viewer opts in from Settings → Earth focus.
   */
  showAurora: boolean
  /** 0…1 aurora activity: widens the ovals, strengthens the midnight bulge and red tops. */
  auroraActivity: number
  /**
   * 0…1 belt variation: how strongly animated multi-octave waves displace the
   * belt path, widen/narrow it and modulate brightness along its circumference
   * over time. 0 is a calm, nearly steady belt; 1 is the strongest travelling
   * bends, bright/dark pulses and ragged ray tops.
   */
  auroraVariation: number
  /**
   * How much of the atmosphere's night-side glow survives while auroras are on:
   * 0 clears the night floor, 1 leaves the original atmosphere. The default
   * 0.30 keeps visible night air wrapping around the aurora volume while still
   * softening its blue floor. Kept separate from `earthAtmosphereOpacity`,
   * which is the viewer's stored haze preference.
   */
  auroraNightHazeScale: number
  /**
   * Whole-atmosphere opacity multiplier while auroras are on. The default 0.34
   * leaves a visible atmosphere rim/haze around the curtains, which are rendered
   * below the atmosphere shells and before them in the transparent pass. 1
   * restores the full atmosphere; 0 hides Earth's atmosphere completely in
   * aurora mode.
   */
  auroraAtmosphereScale: number

  /* Scale */
  scaleMode: ScaleMode
  customScale: CustomScale

  /* Orbits */
  orbitModel: OrbitModel

  /* Modes */
  cinematic: CinematicState
  ui: UiState
  whatIfId: WhatIfId | null

  /* Mission Control */
  missionActive: boolean
  destinationId: BodyId | null
  autopilot: boolean
  /** The ship's size level, 1…100. Level 100 is the model's authored size. */
  spacecraftSize: number

  /* Settings */
  soundEnabled: boolean
  volume: number
  reducedMotion: boolean
  /**
   * Whether dragging the view may tumble the camera freely past the poles.
   * When true the vertical rotation is unlimited (the horizon can roll and the
   * scene can end up upside-down); when false the polar angle is clamped to the
   * old 180° range and the horizon stays level. See `utils/freeOrbitControls`.
   */
  freeTumble: boolean
  /**
   * Solo Earth mode: Earth alone, with the Sun, Moon and every other world
   * unmounted and their textures released, and a camera that orbits the globe
   * without ever entering it. See `components/3d/SoloEarth.tsx`.
   */
  soloEarth: boolean
  quality: QualityLevel
  /** The interface language. See `src/i18n`. */
  language: Language

  /* Discoveries and easter eggs */
  factIndex: number
  discoveries: string[]
  flareId: number
  sunClickCount: number
  toast: Toast | null

  /* Boot */
  webglSupported: boolean | null
  assetsProgress: number
  assetsLabel: string
  ready: boolean
  /**
   * True while the surface maps are being rebuilt for a new quality tier. The
   * scene stays mounted throughout (only the maps are swapped), so this drives
   * the loading overlay without unmounting the canvas.
   */
  rebuilding: boolean
  /**
   * Whether the full Solar System's maps are built. It is false while Solo Earth
   * mode holds the reduced map set, so leaving the mode keeps the globe on screen
   * (behind the rebuild overlay) until the other bodies' maps are back — mounting
   * them early would capture the grey fallback instead of their real textures.
   */
  systemTexturesReady: boolean
}

export interface SimulationActions {
  setPaused: (paused: boolean) => void
  togglePaused: () => void
  setSpeedIndex: (index: number) => void
  setDaysPerSecond: (daysPerSecond: number) => void
  nudgeDays: (days: number) => void
  setDirection: (direction: 1 | -1) => void
  resetToToday: () => void
  setSimulationDate: (timeMs: number) => void

  selectBody: (id: FocusTargetId | null) => void
  setHovered: (id: FocusTargetId | null) => void
  focusBody: (id: FocusTargetId, mode?: CameraMode, distanceScale?: number) => void
  resetView: () => void
  setCameraMode: (mode: CameraMode) => void
  setChaseCamera: (enabled: boolean) => void
  setChaseAutoFrame: (enabled: boolean) => void

  toggleOrbits: () => void
  toggleLabels: () => void
  toggleAsteroidBelt: () => void
  toggleNebula: () => void
  setShowOrbitFlow: (visible: boolean) => void
  toggleEarthMap: () => void
  setShowEarthMap: (visible: boolean) => void
  toggleCountryNames: () => void
  toggleCapitalNames: () => void
  setEarthAtmosphereOpacity: (value: number) => void
  setEarthCloudOpacity: (value: number) => void
  setEarthCloudDynamics: (value: number) => void
  setEarthCloudCoverage: (value: number) => void
  setEarthTerrainRelief: (value: number) => void
  setEarthMountainSheen: (enabled: boolean) => void
  setEarthSeafloorRelief: (value: number) => void
  setEarthSeawaterOpacity: (value: number) => void
  setEarthSeaLevel: (value: number) => void
  setEarthWaveIntensity: (value: number) => void
  setEarthSwellDetail: (value: number) => void
  setEarthSkyReflection: (value: number) => void
  setEarthOceanColour: (colour: OceanColourId) => void
  setEarthShallowDepth: (value: number) => void
  setEarthWaveStyle: (style: WaveStyleId) => void
  setEarthSeawaterMode: (mode: SeawaterModeId) => void
  toggleAurora: () => void
  setShowAurora: (visible: boolean) => void
  setAuroraActivity: (value: number) => void
  setAuroraVariation: (value: number) => void
  /** Flies to the dedicated night-side shot that frames both auroral ovals. */
  focusAurora: () => void

  setScaleMode: (mode: ScaleMode) => void
  setCustomScale: (patch: Partial<CustomScale>) => void

  setOrbitModel: (model: OrbitModel) => void
  toggleOrbitModel: () => void

  startTour: () => void
  pauseTour: () => void
  resumeTour: () => void
  setTourStage: (index: number) => void
  exitTour: () => void

  openEducation: (lessonId?: LessonId | null) => void
  closeEducation: () => void
  setLesson: (lessonId: LessonId | null) => void
  toggleWhatIf: (open?: boolean) => void
  setWhatIf: (id: WhatIfId | null) => void

  startMission: () => void
  endMission: () => void
  setDestination: (id: BodyId | null) => void
  setAutopilot: (on: boolean) => void

  setSoundEnabled: (enabled: boolean) => void
  setVolume: (volume: number) => void
  setReducedMotion: (reduced: boolean) => void
  setFreeTumble: (enabled: boolean) => void
  setSoloEarth: (enabled: boolean) => void
  setQuality: (quality: QualityLevel) => void
  setLanguage: (language: Language) => void
  applySettings: (patch: SettingsPatch) => void

  teachMeSomething: () => void
  closeFactCard: () => void
  registerSunClick: () => void
  registerDiscovery: (id: string) => void
  showToast: (message: string, tone?: ToastTone) => void
  clearToast: () => void
  dismissWelcome: () => void
  toggleHelp: (open?: boolean) => void
  /** Opens or closes Mission Control's "Spacecraft controls" popup. */
  toggleSpacecraftHelp: (open?: boolean) => void
  openSettings: (open?: boolean) => void
  toggleLeftPanel: () => void
  toggleRightPanel: () => void
  toggleBottomBar: () => void
  setLeftPanelOpacity: (value: number) => void
  setRightPanelOpacity: (value: number) => void

  setWebglSupported: (supported: boolean) => void
  setAssetsProgress: (progress: number, label: string) => void
  setReady: (ready: boolean) => void
  setRebuilding: (rebuilding: boolean) => void
  setSystemTexturesReady: (ready: boolean) => void
}

export type SimulationStore = SimulationState & SimulationActions

let toastCounter = 0
let requestCounter = 0

const prefersReducedMotion = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Keeps a batch setting inside 0…1, falling back when it is missing or unusable. */
const clamp01 = (value: number | undefined, fallback: number): number =>
  value === undefined || !Number.isFinite(value) ? fallback : Math.max(0, Math.min(1, value))

/** Keeps the shallow-shelf width inside its accepted 0…0.2 range. */
const clampShallowDepth = (value: number | undefined, fallback: number): number =>
  value === undefined || !Number.isFinite(value) ? fallback : Math.max(0, Math.min(0.2, value))

const initialState: SimulationState = {
  paused: false,
  speedIndex: DEFAULT_SPEED_INDEX,
  direction: 1,

  selectedId: null,
  hoveredId: null,

  cameraMode: 'system',
  followTargetId: null,
  cameraRequest: null,
  chaseCamera: false,
  chaseAutoFrame: true,

  showOrbits: true,
  showLabels: true,
  showAsteroidBelt: true,
  showNebula: true,
  showOrbitFlow: false,
  // The World map is opt-in: it is a cartographic overlay on top of the real
  // imagery, so it stays off until a viewer asks for it.
  showEarthMap: false,
  // City names first, as the map has always shown them; the switch swaps in the
  // country names.
  showCountryNames: false,
  // Capitals off with the country names, so a country's own name is not hidden
  // behind its capital's badge; the viewer can switch them back on.
  showCapitalNames: false,
  // The slider is a 0…1 haze level, mapped onto the shader's opacity range by
  // `atmosphereOpacityFromSlider`. 0.45 is a gentle rim that still lets the whole
  // surface read, with plenty of range to thin it further or fill it out.
  earthAtmosphereOpacity: 0.45,
  // Half the full cloud deck by default, so the continents and oceans read
  // clearly through the clouds instead of being hidden behind them.
  earthCloudOpacity: 0.5,
  // The full swirl-and-morph is a touch brisk for a permanent default, so start
  // at half; the slider goes up to the original liveliness and down to a frozen
  // (but still drifting) deck.
  earthCloudDynamics: 0.5,
  // Half the sky filled by default: a balanced mix of clear and cloudy regions.
  earthCloudCoverage: 0.5,
  // Half the maximum vertical exaggeration — the default a relief globe would
  // ship with: mountains read clearly from orbit without turning Earth into a
  // pincushion when the camera comes close.
  earthTerrainRelief: 0.5,
  // Off by default: the matte land that stays matte under a grazing sun is the
  // shipped look. The switch restores the old mirror-smooth mountain sheen.
  earthMountainSheen: false,
  // A touch less than the land's default, so a drained ocean reads as deep
  // basins and long ridges rather than a pincushion.
  earthSeafloorRelief: 0.4,
  // Fully opaque by default: the ocean looks exactly as it always has until the
  // viewer chooses to drain it.
  earthSeawaterOpacity: 1,
  // A full ocean by default: the sea-level control only lowers the surface when
  // the viewer reaches for it, so the shipped look is untouched.
  earthSeaLevel: 1,
  // A gentle but living sea by default: 25% already gives real swells and a
  // little chop, with room to calm it to a still mirror or build it into a
  // rough, breaking sea.
  earthWaveIntensity: WAVE_INTENSITY_DEFAULT,
  // The normal ring size by default: the finer, denser sea is opt-in via the
  // panel's "Ring detail" slider.
  earthSwellDetail: 0,
  // The sky reflection at 60% by default: it is what makes the sea read as water
  // rather than plastic, while sitting just under the atmosphere's own glow. The
  // slider can thin it to nothing or push it to the full physical weight.
  earthSkyReflection: 0.6,
  // The natural default: a new session opens on the day map's own ocean colour,
  // with the recolouring presets a switch away.
  earthOceanColour: DEFAULT_OCEAN_COLOUR,
  // A thin coastal shelf by default: the deep tint takes over by ~1 km of depth,
  // so the deep basins read as one field and the bathymetry stays off the water.
  earthShallowDepth: 0.007,
  // The living, procedural sea is the default wave model; the tiling ripples are
  // the alternative the viewer can switch to under Volumetric mode.
  earthWaveStyle: DEFAULT_WAVE_STYLE,
  // The single-mesh "surface" fade is the default: it is the cheaper of the two
  // implementations and keeps the photographic ocean at full opacity.
  earthSeawaterMode: DEFAULT_SEAWATER_MODE,
  // Auroras are an opt-in Solo Earth layer and start off; the layer is never
  // mounted in the full Solar System, so this flag has no effect outside the mode.
  showAurora: false,
  auroraActivity: DEFAULT_AURORA_ACTIVITY,
  auroraVariation: DEFAULT_AURORA_VARIATION,
  auroraNightHazeScale: DEFAULT_AURORA_NIGHT_HAZE_SCALE,
  auroraAtmosphereScale: DEFAULT_AURORA_ATMOSPHERE_SCALE,

  scaleMode: 'distances',
  customScale: DEFAULT_CUSTOM_SCALE,

  orbitModel: 'realistic',

  cinematic: { active: false, paused: false, stageIndex: 0 },
  ui: {
    settingsOpen: false,
    educationOpen: false,
    lessonId: null,
    whatIfOpen: false,
    factCardOpen: false,
    welcomeVisible: true,
    helpOpen: false,
    spacecraftHelpOpen: false,
    leftPanelCollapsed: false,
    rightPanelCollapsed: false,
    bottomBarCollapsed: false,
    leftPanelOpacity: 1,
    rightPanelOpacity: 1,
  },
  whatIfId: null,

  missionActive: false,
  destinationId: 'earth',
  autopilot: false,
  spacecraftSize: DEFAULT_SPACECRAFT_SIZE,

  soundEnabled: false,
  volume: 0.4,
  reducedMotion: prefersReducedMotion(),
  // Free tumbling on by default: the vertical rotation is unlimited, which is
  // what the orbit camera was asked for. The horizon can roll once past a pole,
  // so the switch can restore the old level-only behaviour.
  freeTumble: true,
  // The full Solar System is the default; Solo Earth is an opt-in mode.
  soloEarth: false,
  quality: 'medium',
  language: 'en',

  factIndex: -1,
  discoveries: [],
  flareId: 0,
  sunClickCount: 0,
  toast: null,

  webglSupported: null,
  assetsProgress: 0,
  assetsLabel: 'loading.preparing',
  ready: false,
  rebuilding: false,
  systemTexturesReady: false,
}
export const useSimulationStore = create<SimulationStore>((set, get) => ({
  ...initialState,

  setPaused: (paused) => set({ paused }),

  togglePaused: () => {
    audio.play('click')
    set((state) => ({ paused: !state.paused }))
  },

  setSpeedIndex: (index) =>
    set({
      speedIndex: Math.max(0, Math.min(TIME_SPEEDS.length - 1, index)),
      paused: false,
    }),

  setDaysPerSecond: (daysPerSecond) =>
    set({ speedIndex: findClosestSpeed(daysPerSecond), paused: false }),

  nudgeDays: (days) => {
    clock.setTime(clock.time + days * 86_400_000)
    set({ paused: true })
  },

  setDirection: (direction) => set({ direction }),

  resetToToday: () => {
    clock.resetToNow()
    set({ direction: 1, speedIndex: DEFAULT_SPEED_INDEX })
  },

  setSimulationDate: (timeMs) => {
    if (!Number.isFinite(timeMs)) return
    clock.setTime(timeMs)
  },

  // Choosing a world is the clearest signal that the user is exploring, so the
  // welcome card steps aside instead of covering the information panel.
  selectBody: (id) =>
    set((state) => ({
      selectedId: id,
      ui: id && state.ui.welcomeVisible ? { ...state.ui, welcomeVisible: false } : state.ui,
    })),

  setHovered: (id) => set({ hoveredId: id }),

  focusBody: (id, mode = 'planet', distanceScale = 5.4) =>
    set((state) => ({
      cameraMode: mode,
      followTargetId: mode === 'follow' ? id : state.followTargetId,
      cameraRequest: { id: (requestCounter += 1), targetId: id, mode, distanceScale },
    })),

  // In Solo Earth mode "the full view" is the globe itself, so the reset frames
  // Earth rather than the (now empty) Solar System.
  resetView: () =>
    set((state) => ({
      cameraMode: state.soloEarth ? 'follow' : 'system',
      followTargetId: state.soloEarth ? 'earth' : null,
      cameraRequest: {
        id: (requestCounter += 1),
        targetId: state.soloEarth ? 'earth' : null,
        mode: state.soloEarth ? 'follow' : 'system',
        distanceScale: state.soloEarth ? 4 : 0,
      },
    })),

  setCameraMode: (mode) =>
    set((state) => ({
      cameraMode: mode,
      followTargetId: mode === 'follow' ? (state.followTargetId ?? state.selectedId) : null,
    })),

  // Turning the chase camera on always re-engages the ship while a mission is
  // active. The switch is the reliable way back to tracking after any camera
  // change — "return to the full Solar System view" (R) or focusing another
  // body — because those leave the camera pointed somewhere else while the flag
  // stays on. `followTargetId` cannot be trusted here: focusing a body with a
  // non-follow mode keeps the previous target, so it does not mean "following".
  setChaseCamera: (enabled) =>
    set((state) => {
      if (!enabled) return { chaseCamera: false }
      if (!state.missionActive) return { chaseCamera: true }
      return { chaseCamera: true, cameraMode: 'follow', followTargetId: 'spacecraft' }
    }),

  setChaseAutoFrame: (enabled) => set({ chaseAutoFrame: enabled }),

  toggleOrbits: () => set((state) => ({ showOrbits: !state.showOrbits })),
  toggleLabels: () => set((state) => ({ showLabels: !state.showLabels })),
  toggleAsteroidBelt: () => set((state) => ({ showAsteroidBelt: !state.showAsteroidBelt })),
  toggleNebula: () => set((state) => ({ showNebula: !state.showNebula })),
  setShowOrbitFlow: (visible) => set({ showOrbitFlow: visible }),

  toggleEarthMap: () => {
    audio.play('click')
    const next = !get().showEarthMap
    set({ showEarthMap: next })
    // Say where to look: the overlay is only drawn once Earth is more than a
    // speck, so switching it on at the wide Solar-System view shows nothing yet.
    if (next) get().showToast(translate(get().language, 'toast.worldMapOn'), 'info')
  },

  setShowEarthMap: (visible) => set({ showEarthMap: visible }),

  toggleCountryNames: () => set((state) => ({ showCountryNames: !state.showCountryNames })),

  toggleCapitalNames: () => set((state) => ({ showCapitalNames: !state.showCapitalNames })),

  setEarthAtmosphereOpacity: (value) =>
    set({ earthAtmosphereOpacity: Math.max(0, Math.min(1, value)) }),

  setEarthCloudOpacity: (value) =>
    set({ earthCloudOpacity: Math.max(0, Math.min(1, value)) }),

  setEarthCloudDynamics: (value) =>
    set({ earthCloudDynamics: Math.max(0, Math.min(1, value)) }),

  setEarthCloudCoverage: (value) =>
    set({ earthCloudCoverage: Math.max(0, Math.min(1, value)) }),

  setEarthTerrainRelief: (value) =>
    set({ earthTerrainRelief: Math.max(0, Math.min(1, value)) }),

  setEarthMountainSheen: (enabled) => set({ earthMountainSheen: enabled }),

  setEarthSeafloorRelief: (value) =>
    set({ earthSeafloorRelief: Math.max(0, Math.min(1, value)) }),

  setEarthSeawaterOpacity: (value) =>
    set({ earthSeawaterOpacity: Math.max(0, Math.min(1, value)) }),

  setEarthSeaLevel: (value) =>
    set({ earthSeaLevel: Math.max(0, Math.min(1, value)) }),

  setEarthWaveIntensity: (value) =>
    set({ earthWaveIntensity: Math.max(0, Math.min(1, value)) }),

  setEarthSwellDetail: (value) =>
    set({ earthSwellDetail: Math.max(0, Math.min(1, value)) }),

  setEarthSkyReflection: (value) =>
    set({ earthSkyReflection: Math.max(0, Math.min(1, value)) }),

  setEarthOceanColour: (colour) => {
    if (!isOceanColourId(colour)) return
    set({ earthOceanColour: colour })
  },

  setEarthShallowDepth: (value) =>
    set({ earthShallowDepth: Math.max(0, Math.min(0.2, value)) }),

  setEarthWaveStyle: (style) => {
    if (!isWaveStyleId(style)) return
    set({ earthWaveStyle: style })
  },

  setEarthSeawaterMode: (mode) => {
    if (!isSeawaterModeId(mode)) return
    set({ earthSeawaterMode: mode })
  },

  toggleAurora: () => set((state) => ({ showAurora: !state.showAurora })),

  setShowAurora: (visible) => set({ showAurora: visible }),

  setAuroraActivity: (value) =>
    set({ auroraActivity: Math.max(0, Math.min(1, value)) }),

  setAuroraVariation: (value) =>
    set({ auroraVariation: Math.max(0, Math.min(1, value)) }),

  focusAurora: () => {
    audio.play('click')
    set({
      cameraMode: 'follow',
      followTargetId: 'earth',
      selectedId: 'earth',
      cameraRequest: {
        id: (requestCounter += 1),
        targetId: 'earth',
        mode: 'follow',
        distanceScale: 0,
        distanceRadii: AURORA_VIEW_RADII,
        direction: [...AURORA_VIEW_DIRECTION],
      },
    })
  },

  setScaleMode: (mode) => {
    audio.play('click')
    set({ scaleMode: mode })
  },

  setCustomScale: (patch) => set((state) => ({ customScale: { ...state.customScale, ...patch } })),

  setOrbitModel: (model) => {
    audio.play('click')
    set({ orbitModel: model })
  },

  toggleOrbitModel: () => {
    audio.play('click')
    set((state) => ({ orbitModel: state.orbitModel === 'realistic' ? 'educational' : 'realistic' }))
  },

  startTour: () => {
    audio.play('whoosh')
    set({
      cinematic: { active: true, paused: false, stageIndex: 0 },
      cameraMode: 'cinematic',
      selectedId: null,
      hoveredId: null,
      whatIfId: null,
      ui: {
        settingsOpen: false,
        educationOpen: false,
        lessonId: null,
        whatIfOpen: false,
        factCardOpen: false,
        welcomeVisible: false,
        helpOpen: false,
        spacecraftHelpOpen: false,
        leftPanelCollapsed: false,
        rightPanelCollapsed: false,
        bottomBarCollapsed: false,
        leftPanelOpacity: 1,
        rightPanelOpacity: 1,
      },
    })
  },

  pauseTour: () => set((state) => ({ cinematic: { ...state.cinematic, paused: true } })),

  resumeTour: () => set((state) => ({ cinematic: { ...state.cinematic, paused: false } })),

  setTourStage: (index) =>
    set((state) => ({ cinematic: { ...state.cinematic, stageIndex: Math.max(0, index) } })),

  exitTour: () =>
    set((state) => ({
      cinematic: { ...state.cinematic, active: false, paused: false },
      showOrbitFlow: false,
      cameraMode: 'system',
      cameraRequest: { id: (requestCounter += 1), targetId: null, mode: 'system', distanceScale: 0 },
    })),

  openEducation: (lessonId = null) =>
    set((state) => ({
      cinematic: { ...state.cinematic, active: false },
      ui: {
        ...state.ui,
        educationOpen: true,
        lessonId,
        settingsOpen: false,
        factCardOpen: false,
        whatIfOpen: false,
        welcomeVisible: false,
      },
    })),

  closeEducation: () => set((state) => ({ ui: { ...state.ui, educationOpen: false } })),

  setLesson: (lessonId) => set((state) => ({ ui: { ...state.ui, lessonId } })),

  toggleWhatIf: (open) =>
    set((state) => {
      const next = open ?? !state.ui.whatIfOpen
      return {
        cinematic: next ? { ...state.cinematic, active: false } : state.cinematic,
        ui: {
          ...state.ui,
          whatIfOpen: next,
          settingsOpen: false,
          educationOpen: false,
          factCardOpen: false,
          welcomeVisible: false,
        },
        whatIfId: next ? state.whatIfId : null,
      }
    }),

  setWhatIf: (id) => set({ whatIfId: id }),

  startMission: () => {
    audio.play('click')
    set((state) => ({
      missionActive: true,
      // A mission starts on autopilot (see Spacecraft), so the switch opens ON.
      autopilot: true,
      cameraMode: 'follow',
      followTargetId: 'spacecraft',
      ui: { ...state.ui, welcomeVisible: false, factCardOpen: false },
    }))
  },

  endMission: () => {
    set((state) => ({
      missionActive: false,
      autopilot: false,
      cameraMode: 'system',
      followTargetId: null,
      selectedId: null,
      ui: { ...state.ui, welcomeVisible: false, factCardOpen: false, spacecraftHelpOpen: false },
    }))
    get().resetView()
  },

  setDestination: (id) => set({ destinationId: id }),

  setAutopilot: (on) => {
    audio.play('click')
    set({ autopilot: on })
  },

  setSoundEnabled: (enabled) => {
    if (enabled) {
      if (!audio.enable()) {
        set({ soundEnabled: false })
        get().showToast(translate(get().language, 'toast.noAudio'), 'alert')
        return
      }
      audio.setVolume(get().volume)
      audio.play('click')
      set({ soundEnabled: true })
    } else {
      audio.disable()
      set({ soundEnabled: false })
    }
  },

  setVolume: (volume) => {
    audio.setVolume(volume)
    set({ volume })
  },

  setReducedMotion: (reducedMotion) => set({ reducedMotion }),

  setFreeTumble: (freeTumble) => set({ freeTumble }),

  // Entering Solo Earth re-homes the camera onto the globe and stands down
  // everything that scripts other bodies, so nothing is left pointing at a world
  // that is about to unmount.
  setSoloEarth: (enabled) =>
    set((state) => {
      if (enabled) {
        return {
          soloEarth: true,
          cameraMode: 'follow',
          followTargetId: 'earth',
          selectedId: 'earth',
          cameraRequest: {
            id: (requestCounter += 1),
            targetId: 'earth',
            mode: 'follow',
            distanceScale: 4,
          },
          whatIfId: null,
          showOrbitFlow: false,
          cinematic: { ...state.cinematic, active: false, paused: false },
          missionActive: false,
          autopilot: false,
          ui: {
            ...state.ui,
            educationOpen: false,
            whatIfOpen: false,
            factCardOpen: false,
            spacecraftHelpOpen: false,
            welcomeVisible: false,
          },
        }
      }
      return {
        soloEarth: false,
        cameraMode: 'system',
        followTargetId: null,
        cameraRequest: {
          id: (requestCounter += 1),
          targetId: null,
          mode: 'system',
          distanceScale: 0,
        },
      }
    }),

  setQuality: (quality) => set({ quality }),

  setLanguage: (language) => set({ language }),

  applySettings: (patch) =>
    set((state) => ({
      language: patch.language ?? state.language,
      earthAtmosphereOpacity: clamp01(patch.earthAtmosphereOpacity, state.earthAtmosphereOpacity),
      earthCloudCoverage: clamp01(patch.earthCloudCoverage, state.earthCloudCoverage),
      earthCloudOpacity: clamp01(patch.earthCloudOpacity, state.earthCloudOpacity),
      earthCloudDynamics: clamp01(patch.earthCloudDynamics, state.earthCloudDynamics),
      earthTerrainRelief: clamp01(patch.earthTerrainRelief, state.earthTerrainRelief),
      earthMountainSheen: patch.earthMountainSheen ?? state.earthMountainSheen,
      earthSeafloorRelief: clamp01(patch.earthSeafloorRelief, state.earthSeafloorRelief),
      earthSeawaterOpacity: clamp01(patch.earthSeawaterOpacity, state.earthSeawaterOpacity),
      earthSeaLevel: clamp01(patch.earthSeaLevel, state.earthSeaLevel),
      earthWaveIntensity: clamp01(patch.earthWaveIntensity, state.earthWaveIntensity),
      earthSwellDetail: clamp01(patch.earthSwellDetail, state.earthSwellDetail),
      earthSkyReflection: clamp01(patch.earthSkyReflection, state.earthSkyReflection),
      earthOceanColour: isOceanColourId(patch.earthOceanColour)
        ? patch.earthOceanColour
        : state.earthOceanColour,
      earthShallowDepth: clampShallowDepth(patch.earthShallowDepth, state.earthShallowDepth),
      earthWaveStyle: isWaveStyleId(patch.earthWaveStyle)
        ? patch.earthWaveStyle
        : state.earthWaveStyle,
      earthSeawaterMode: isSeawaterModeId(patch.earthSeawaterMode)
        ? patch.earthSeawaterMode
        : state.earthSeawaterMode,
      showAurora: patch.showAurora ?? state.showAurora,
      auroraActivity: clamp01(patch.auroraActivity, state.auroraActivity),
      auroraVariation: clamp01(patch.auroraVariation, state.auroraVariation),
      auroraNightHazeScale: clamp01(patch.auroraNightHazeScale, state.auroraNightHazeScale),
      auroraAtmosphereScale: clamp01(patch.auroraAtmosphereScale, state.auroraAtmosphereScale),
      spacecraftSize: clampSpacecraftSize(patch.spacecraftSize ?? state.spacecraftSize),
      showEarthMap: patch.showEarthMap ?? state.showEarthMap,
      ui: {
        ...state.ui,
        leftPanelOpacity: clamp01(patch.leftPanelOpacity, state.ui.leftPanelOpacity),
        rightPanelOpacity: clamp01(patch.rightPanelOpacity, state.ui.rightPanelOpacity),
      },
    })),

  teachMeSomething: () => {
    audio.play('click')
    set((state) => ({
      factIndex: pickFact(state.factIndex),
      ui: { ...state.ui, factCardOpen: true, welcomeVisible: false },
    }))
  },

  closeFactCard: () => set((state) => ({ ui: { ...state.ui, factCardOpen: false } })),

  registerSunClick: () => {
    const count = get().sunClickCount + 1
    set({ sunClickCount: count })
    if (count % 3 === 0) {
      audio.play('flare')
      set((state) => ({ flareId: state.flareId + 1 }))
      get().showToast(translate(get().language, 'toast.solarFlare'), 'fun')
    }
  },

  registerDiscovery: (id) => {
    if (get().discoveries.includes(id)) return
    set((state) => ({ discoveries: [...state.discoveries, id] }))
  },

  showToast: (message, tone) => set({ toast: { id: (toastCounter += 1), message, tone: tone ?? 'info' } }),

  clearToast: () => set({ toast: null }),

  dismissWelcome: () => set((state) => ({ ui: { ...state.ui, welcomeVisible: false } })),

  toggleHelp: (open) => set((state) => ({ ui: { ...state.ui, helpOpen: open ?? !state.ui.helpOpen } })),

  toggleSpacecraftHelp: (open) =>
    set((state) => ({ ui: { ...state.ui, spacecraftHelpOpen: open ?? !state.ui.spacecraftHelpOpen } })),

  openSettings: (open) =>
    set((state) => ({
      ui: {
        ...state.ui,
        settingsOpen: open ?? !state.ui.settingsOpen,
        educationOpen: false,
        whatIfOpen: false,
        factCardOpen: false,
      },
    })),

  toggleLeftPanel: () =>
    set((state) => ({ ui: { ...state.ui, leftPanelCollapsed: !state.ui.leftPanelCollapsed } })),

  toggleRightPanel: () =>
    set((state) => ({ ui: { ...state.ui, rightPanelCollapsed: !state.ui.rightPanelCollapsed } })),

  toggleBottomBar: () =>
    set((state) => ({ ui: { ...state.ui, bottomBarCollapsed: !state.ui.bottomBarCollapsed } })),

  setLeftPanelOpacity: (value) =>
    set((state) => ({
      ui: { ...state.ui, leftPanelOpacity: Math.max(0, Math.min(1, value)) },
    })),

  setRightPanelOpacity: (value) =>
    set((state) => ({
      ui: { ...state.ui, rightPanelOpacity: Math.max(0, Math.min(1, value)) },
    })),

  setWebglSupported: (webglSupported) => set({ webglSupported }),
  setAssetsProgress: (assetsProgress, assetsLabel) => set({ assetsProgress, assetsLabel }),
  setReady: (ready) => set({ ready }),
  setRebuilding: (rebuilding) => set({ rebuilding }),
  setSystemTexturesReady: (systemTexturesReady) => set({ systemTexturesReady }),
}))

/** Current simulation speed in days per second, including direction. */
export function simulationDaysPerSecond(state: SimulationState): number {
  const speed = TIME_SPEEDS[state.speedIndex] ?? TIME_SPEEDS[DEFAULT_SPEED_INDEX]
  return speed.daysPerSecond * state.direction
}
