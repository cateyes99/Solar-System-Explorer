import { LANGUAGES } from '../i18n'
import type { Language } from '../i18n'
import type { OceanColourId, SeawaterModeId, WaveStyleId } from '../types'
import { DEFAULT_SEAWATER_MODE, isSeawaterModeId } from '../data/seawaterModes'
import { DEFAULT_WAVE_STYLE, isWaveStyleId } from '../data/waveStyles'
import { DEFAULT_OCEAN_COLOUR, isOceanColourId } from '../data/oceanColours'
import { WAVE_INTENSITY_DEFAULT } from '../utils/waves'
import { useSimulationStore } from '../store/simulationStore'
import type { SettingsPatch } from '../store/simulationStore'
import {
  DEFAULT_AURORA_ACTIVITY,
  DEFAULT_AURORA_ATMOSPHERE_SCALE,
  DEFAULT_AURORA_NIGHT_HAZE_SCALE,
  DEFAULT_AURORA_VARIATION,
} from '../utils/aurora'
import {
  DEFAULT_SPACECRAFT_SIZE,
  SPACECRAFT_SIZE_MAX,
  SPACECRAFT_SIZE_MIN,
} from '../utils/spacecraftSize'

/**
 * JSONC configuration.
 *
 * A single, human-editable file (`public/config.jsonc`) holds the settings a
 * visitor is most likely to want to change: Earth's atmosphere and clouds, the
 * opacity of the two side panels, and the display language. It is fetched and
 * applied *before the first render* (see `main.tsx`), so the chosen language and
 * visual settings are in place from the very first frame.
 *
 * The file is JSON with comments — `//`, `/* … *​/` and trailing commas are all
 * accepted — so it can be documented inline. Everything is optional and every
 * value is validated: a missing file, a broken file, an unknown key or an
 * out-of-range number is reported (in development) and the matching default is
 * used, so the app always starts.
 *
 * The keys are deliberately human-readable. They map onto the store's own
 * identifiers — the same state that the panel sliders and the shaders read — so
 * the file, the controls and the rendering can never drift apart.
 */

export interface AppConfig {
  language: Language
  /** Earth's atmosphere haze, 0…1 (store: `earthAtmosphereOpacity`). */
  earthAtmosphereOpacity: number
  /** Earth's cloud coverage, 0…1 (store: `earthCloudCoverage`). */
  earthCloudCoverage: number
  /** Earth's cloud opacity, 0…1 (store: `earthCloudOpacity`). */
  earthCloudOpacity: number
  /** Earth's cloud dynamics, 0…1 (store: `earthCloudDynamics`). */
  earthCloudDynamics: number
  /**
   * How much of Earth's real elevation model is applied, 0…1 (store:
   * `earthTerrainRelief`). 0 is a smooth globe, 1 is the full exaggeration.
   */
  earthTerrainRelief: number
  /**
   * Whether Earth restores the old mirror-smooth "mountain sheen" (store:
   * `earthMountainSheen`). Off — the matte land — is the shipped look; on brings
   * back the pre-fix highlight, and the pale frames the old map drew around
   * coasts. The planet panel's switch is the live version of this value.
   */
  earthMountainSheen: boolean
  /**
   * How far the real seafloor is displaced, 0…1 (store: `earthSeafloorRelief`).
   * 0 is a flat floor, 1 is the full exaggeration.
   */
  earthSeafloorRelief: number
  /**
   * How opaque Earth's ocean is, 0…1 (store: `earthSeawaterOpacity`). 1 keeps the
   * shipped ocean; 0 drains it and reveals the seafloor.
   */
  earthSeawaterOpacity: number
  /**
   * How full the volumetric ocean is, 0…1 (store: `earthSeaLevel`). 1 is the
   * full-depth ocean; 0 drops the surface to the deepest floor. It is
   * independent of `earthSeawaterOpacity`.
   */
  earthSeaLevel: number
  /**
   * How strong the volumetric ocean's waves are, 0…1 (store:
   * `earthWaveIntensity`). 0 is completely still, the default 0.25 already reads
   * as a living sea, and 1 is the tuned maximum. Only the layered water body has
   * waves. See `utils/waves.ts`.
   */
  earthWaveIntensity: number
  /**
   * How fine and dense the volumetric ocean's rings/arcs are, 0…1 (store:
   * `earthSwellDetail`). 0 is the normal shipped ring size; higher scrunches the
   * crests progressively smaller and more numerous. Only the layered water body
   * acts on it. See `data/visuals.ts` (`swellDetail`).
   */
  earthSwellDetail: number
  /**
   * How strong the volumetric ocean's Fresnel sky reflection is, 0…1 (store:
   * `earthSkyReflection`). 0 leaves only the dark body colour and the Sun's
   * point-light glint (the flat, plastic look); 1 is the full physical Fresnel
   * weight, and the 60% default sits just under the atmosphere's own glow. It is
   * what makes the sea read as water from orbit. Only the layered water body
   * acts on it. See `WaterSurfaceVisuals` in `data/visuals.ts`.
   */
  earthSkyReflection: number
  /**
   * The volumetric ocean's body colour (store: `earthOceanColour`). `natural`
   * (the default) leaves the day map's own ocean colour unrecoloured; `blue`,
   * `deep`, `abyss` and `tropical` each recolour it as a two-tone sea — a shallow
   * shelf colour falling to a deep basin colour. Only the layered water body acts
   * on it. See `data/oceanColours.ts`.
   */
  earthOceanColour: OceanColourId
  /**
   * How wide the volumetric ocean's shallow-shelf band is, 0…0.2 (store:
   * `earthShallowDepth`). It is the water depth (0…1 of the full column) at
   * which a preset's shallow tint has fully given way to its deep tint, so a
   * small value leaves only a thin coastal shelf and a large one lets the
   * shallow tint cover much of the ocean (and shows the seafloor's shape). The
   * 0.007 default is a narrow shelf. See `data/visuals.ts` (`shallowDepth`).
   */
  earthShallowDepth: number
  /**
   * Which wave model the volumetric ocean draws (store: `earthWaveStyle`).
   * `spectral` is the living, procedural sea; `ripples` is the original tiling
   * normal map. Both are chosen under Volumetric mode. See `data/waveStyles.ts`.
   */
  earthWaveStyle: WaveStyleId
  /**
   * Which ocean implementation Earth draws (store: `earthSeawaterMode`). `surface`
   * is the single-mesh fade; `volumetric` is the transparent water layer. See
   * `data/seawaterModes.ts`.
   */
  earthSeawaterMode: SeawaterModeId
  /** Opacity of the left controls panel, 0…1 (store: `ui.leftPanelOpacity`). */
  leftPanelOpacity: number
  /** Opacity of the right information panel, 0…1 (store: `ui.rightPanelOpacity`). */
  rightPanelOpacity: number
  /**
   * The spacecraft's size, as a level from 1 (1% of the model) to 100 (the
   * model's full size). See `utils/spacecraftSize`.
   */
  spacecraftSize: number
  /**
   * Whether Earth's optional "World map" overlay (national and regional borders,
   * capitals and cities, from Natural Earth data) starts switched on. Off by
   * default. The same switch is live in the Earth panel.
   */
  showEarthMap: boolean
  /** Whether Solo Earth starts with the auroral ovals switched on (off by default). */
  showAurora: boolean
  /** Aurora activity, 0…1 (store: `auroraActivity`). */
  auroraActivity: number
  /** Belts' time-varying shape/brightness amplitude, 0…1 (store: `auroraVariation`). */
  auroraVariation: number
  /**
   * How much of the atmosphere's night-side floor survives while auroras are
   * shown, 0…1 (store: `auroraNightHazeScale`). 1 leaves the original
   * atmosphere; 0.30 (the default) keeps visible night air around the aurora
   * volume while softening the blue floor.
   */
  auroraNightHazeScale: number
  /**
   * Whole-atmosphere opacity multiplier while auroras are shown, 0…1 (store:
   * `auroraAtmosphereScale`). 0.34 (the default) keeps a visible atmospheric
   * envelope around the aurora volume; 1 keeps the full atmosphere; 0 removes
   * Earth's haze completely in aurora mode — the bare-globe fallback.
   */
  auroraAtmosphereScale: number
}

/**
 * The values used when the file is missing, or when a setting is absent or
 * invalid. These are exactly the app's built-in defaults, so removing the file
 * restores the original out-of-the-box behaviour.
 */
export const DEFAULT_APP_CONFIG: AppConfig = {
  language: 'en',
  earthAtmosphereOpacity: 0.45,
  earthCloudCoverage: 0.5,
  earthCloudOpacity: 0.5,
  earthCloudDynamics: 0.5,
  earthTerrainRelief: 0.5,
  earthMountainSheen: false,
  earthSeafloorRelief: 0.4,
  earthSeawaterOpacity: 1,
  earthSeaLevel: 1,
  earthWaveIntensity: WAVE_INTENSITY_DEFAULT,
  earthSwellDetail: 0,
  earthSkyReflection: 0.6,
  earthOceanColour: DEFAULT_OCEAN_COLOUR,
  earthShallowDepth: 0.007,
  earthWaveStyle: DEFAULT_WAVE_STYLE,
  earthSeawaterMode: DEFAULT_SEAWATER_MODE,
  leftPanelOpacity: 1,
  rightPanelOpacity: 1,
  spacecraftSize: DEFAULT_SPACECRAFT_SIZE,
  showEarthMap: false,
  showAurora: false,
  auroraActivity: DEFAULT_AURORA_ACTIVITY,
  auroraVariation: DEFAULT_AURORA_VARIATION,
  auroraNightHazeScale: DEFAULT_AURORA_NIGHT_HAZE_SCALE,
  auroraAtmosphereScale: DEFAULT_AURORA_ATMOSPHERE_SCALE,
}

interface NumberField {
  /** The key as written in `config.jsonc`. */
  key: string
  /** The accepted range, inclusive. */
  min: number
  max: number
  /** When true the value must be a whole number. */
  integer?: boolean
  /** Which store value it drives. */
  set: (config: AppConfig, value: number) => void
}

const NUMBER_FIELDS: NumberField[] = [
  { key: 'Earth Atmosphere Haze', min: 0, max: 1, set: (c, v) => { c.earthAtmosphereOpacity = v } },
  { key: 'Earth Cloud Coverage', min: 0, max: 1, set: (c, v) => { c.earthCloudCoverage = v } },
  { key: 'Earth Cloud Opacity', min: 0, max: 1, set: (c, v) => { c.earthCloudOpacity = v } },
  { key: 'Earth Cloud Dynamics', min: 0, max: 1, set: (c, v) => { c.earthCloudDynamics = v } },
  { key: 'Earth Terrain Relief', min: 0, max: 1, set: (c, v) => { c.earthTerrainRelief = v } },
  { key: 'Earth Seafloor Relief', min: 0, max: 1, set: (c, v) => { c.earthSeafloorRelief = v } },
  { key: 'Earth Seawater Opacity', min: 0, max: 1, set: (c, v) => { c.earthSeawaterOpacity = v } },
  { key: 'Earth Sea Level', min: 0, max: 1, set: (c, v) => { c.earthSeaLevel = v } },
  { key: 'Earth Wave Intensity', min: 0, max: 1, set: (c, v) => { c.earthWaveIntensity = v } },
  { key: 'Earth Swell Detail', min: 0, max: 1, set: (c, v) => { c.earthSwellDetail = v } },
  { key: 'Earth Sky Reflection', min: 0, max: 1, set: (c, v) => { c.earthSkyReflection = v } },
  { key: 'Earth Shallow Depth', min: 0, max: 0.2, set: (c, v) => { c.earthShallowDepth = v } },
  { key: 'Earth Aurora Activity', min: 0, max: 1, set: (c, v) => { c.auroraActivity = v } },
  { key: 'Earth Aurora Variation', min: 0, max: 1, set: (c, v) => { c.auroraVariation = v } },
  { key: 'Earth Aurora Night Haze', min: 0, max: 1, set: (c, v) => { c.auroraNightHazeScale = v } },
  { key: 'Earth Aurora Atmosphere', min: 0, max: 1, set: (c, v) => { c.auroraAtmosphereScale = v } },
  { key: 'SimulationControls Opacity', min: 0, max: 1, set: (c, v) => { c.leftPanelOpacity = v } },
  { key: 'PlanetPanel Opacity', min: 0, max: 1, set: (c, v) => { c.rightPanelOpacity = v } },
  {
    key: 'Spacecraft Size',
    min: SPACECRAFT_SIZE_MIN,
    max: SPACECRAFT_SIZE_MAX,
    integer: true,
    set: (c, v) => { c.spacecraftSize = v },
  },
]

/**
 * Parses JSON with comments.
 *
 * Comments and trailing commas are stripped character by character rather than
 * with a regex, so a `//` inside a string (a URL, say) is never mistaken for a
 * comment. The result is handed to `JSON.parse`, which reports the line of any
 * remaining syntax error.
 */
export function parseJsonc(text: string): unknown {
  let out = ''
  let inString = false
  let inLineComment = false
  let inBlockComment = false

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    const next = text[i + 1]

    if (inLineComment) {
      if (char === '\n') {
        inLineComment = false
        out += char
      }
      continue
    }

    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false
        i += 1
      }
      continue
    }

    if (inString) {
      out += char
      if (char === '\\') {
        out += next ?? ''
        i += 1
      } else if (char === '"') {
        inString = false
      }
      continue
    }

    if (char === '"') {
      inString = true
      out += char
      continue
    }
    if (char === '/' && next === '/') {
      inLineComment = true
      i += 1
      continue
    }
    if (char === '/' && next === '*') {
      inBlockComment = true
      i += 1
      continue
    }
    out += char
  }

  // A comma before a closing brace or bracket is allowed in JSONC.
  out = out.replace(/,(\s*[}\]])/g, '$1')
  return JSON.parse(out)
}

/** Validates a parsed config, keeping the default for anything unusable. */
export function validateAppConfig(raw: unknown): { config: AppConfig; issues: string[] } {
  const config: AppConfig = { ...DEFAULT_APP_CONFIG }
  const issues: string[] = []

  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { config, issues: ['the configuration root must be a JSON object'] }
  }
  const record = raw as Record<string, unknown>

  for (const field of NUMBER_FIELDS) {
    const value = record[field.key]
    if (value === undefined) continue
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      issues.push(`${field.key}: expected a number, got ${JSON.stringify(value)}`)
      continue
    }
    if (value < field.min || value > field.max) {
      issues.push(`${field.key}: ${value} is outside the allowed range ${field.min}–${field.max}`)
      continue
    }
    if (field.integer && !Number.isInteger(value)) {
      issues.push(`${field.key}: expected a whole number, got ${value}`)
      continue
    }
    field.set(config, value)
  }

  const language = record.Language
  if (language !== undefined) {
    if (typeof language === 'string' && LANGUAGES.some((entry) => entry.id === language)) {
      config.language = language as Language
    } else {
      issues.push(`Language: unsupported value ${JSON.stringify(language)}`)
    }
  }

  const seawaterMode = record['Seawater Mode']
  if (seawaterMode !== undefined) {
    if (isSeawaterModeId(seawaterMode)) {
      config.earthSeawaterMode = seawaterMode
    } else {
      issues.push(`Seawater Mode: unsupported value ${JSON.stringify(seawaterMode)}`)
    }
  }

  const waveStyle = record['Wave Style']
  if (waveStyle !== undefined) {
    if (isWaveStyleId(waveStyle)) {
      config.earthWaveStyle = waveStyle
    } else {
      issues.push(`Wave Style: unsupported value ${JSON.stringify(waveStyle)}`)
    }
  }

  const oceanColour = record['Ocean Colour']
  if (oceanColour !== undefined) {
    if (isOceanColourId(oceanColour)) {
      config.earthOceanColour = oceanColour
    } else {
      issues.push(`Ocean Colour: unsupported value ${JSON.stringify(oceanColour)}`)
    }
  }

  const worldMap = record['World Map']
  if (worldMap !== undefined) {
    if (typeof worldMap === 'boolean') {
      config.showEarthMap = worldMap
    } else {
      issues.push(`World Map: expected true or false, got ${JSON.stringify(worldMap)}`)
    }
  }

  const mountainSheen = record['Mountain Sheen']
  if (mountainSheen !== undefined) {
    if (typeof mountainSheen === 'boolean') {
      config.earthMountainSheen = mountainSheen
    } else {
      issues.push(`Mountain Sheen: expected true or false, got ${JSON.stringify(mountainSheen)}`)
    }
  }

  const aurora = record['Earth Aurora']
  if (aurora !== undefined) {
    if (typeof aurora === 'boolean') {
      config.showAurora = aurora
    } else {
      issues.push(`Earth Aurora: expected true or false, got ${JSON.stringify(aurora)}`)
    }
  }

  return { config, issues }
}

/** Where the file is served from, honouring a non-root Vite `base`. */
export function configUrl(): string {
  const base = import.meta.env.BASE_URL || '/'
  return `${base.endsWith('/') ? base : `${base}/`}config.jsonc`
}

/**
 * Fetches and validates the file. Never rejects: a missing or broken file simply
 * yields the defaults plus a list of issues to report.
 */
export async function loadAppConfig(
  url: string = configUrl(),
  timeoutMs = 4000,
): Promise<{ config: AppConfig; issues: string[] }> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    const response = await fetch(url, { signal: controller.signal, cache: 'no-cache' })
    clearTimeout(timer)
    if (!response.ok) {
      return { config: { ...DEFAULT_APP_CONFIG }, issues: [`could not load ${url} (HTTP ${response.status})`] }
    }
    const text = await response.text()
    // A dev server (or an SPA host) answers a missing file with the index page,
    // which would otherwise surface as a baffling JSON syntax error.
    if (text.trimStart().startsWith('<')) {
      return { config: { ...DEFAULT_APP_CONFIG }, issues: [`could not load ${url} (not found)`] }
    }
    return validateAppConfig(parseJsonc(text))
  } catch (error) {
    return {
      config: { ...DEFAULT_APP_CONFIG },
      issues: [`could not load ${url} (${error instanceof Error ? error.message : String(error)})`],
    }
  }
}

/** Pushes a validated config into the store, where the UI and the shaders read it. */
export function applyAppConfig(config: AppConfig): void {
  const patch: SettingsPatch = {
    language: config.language,
    earthAtmosphereOpacity: config.earthAtmosphereOpacity,
    earthCloudCoverage: config.earthCloudCoverage,
    earthCloudOpacity: config.earthCloudOpacity,
    earthCloudDynamics: config.earthCloudDynamics,
    earthTerrainRelief: config.earthTerrainRelief,
    earthMountainSheen: config.earthMountainSheen,
    earthSeafloorRelief: config.earthSeafloorRelief,
    earthSeawaterOpacity: config.earthSeawaterOpacity,
    earthSeaLevel: config.earthSeaLevel,
    earthWaveIntensity: config.earthWaveIntensity,
    earthSwellDetail: config.earthSwellDetail,
    earthSkyReflection: config.earthSkyReflection,
    earthOceanColour: config.earthOceanColour,
    earthShallowDepth: config.earthShallowDepth,
    earthWaveStyle: config.earthWaveStyle,
    earthSeawaterMode: config.earthSeawaterMode,
    leftPanelOpacity: config.leftPanelOpacity,
    rightPanelOpacity: config.rightPanelOpacity,
    spacecraftSize: config.spacecraftSize,
    showEarthMap: config.showEarthMap,
    showAurora: config.showAurora,
    auroraActivity: config.auroraActivity,
    auroraVariation: config.auroraVariation,
    auroraNightHazeScale: config.auroraNightHazeScale,
    auroraAtmosphereScale: config.auroraAtmosphereScale,
  }
  useSimulationStore.getState().applySettings(patch)
}

/**
 * The startup entry point: load, validate and apply. Called once, before the
 * first render, so no untranslated text is ever shown.
 */
export async function initializeAppConfig(): Promise<void> {
  const { config, issues } = await loadAppConfig()
  applyAppConfig(config)
  if (import.meta.env.DEV && issues.length > 0) {
    window.console.warn('config.jsonc:', issues.join('; '))
  }
}
