import { useMemo } from 'react'
import { AnimatePresence } from 'framer-motion'
import { useTranslation } from '../../i18n'
import { useSimulationStore } from '../../store/simulationStore'
import { SimulationControlsContent } from './SimulationControls'
import { SectionTitle, Sheet, SliderRow, ToggleRow, ToolbarButton } from './primitives'
import { maxTextureSize } from '../../utils/webgl'
import type { QualityLevel } from '../../types'

/**
 * Settings.
 *
 * On phones and tablets this sheet is also where the scale picker and the layer
 * toggles live, so nothing is unreachable on a small screen.
 */
const QUALITY_LEVELS: QualityLevel[] = ['low', 'medium', 'high', 'ultra']

/** The smallest MAX_TEXTURE_SIZE that can actually take the 16K Earth maps. */
const ULTRA_MIN_TEXTURE_SIZE = 16384

export function SettingsPanel() {
  const { t } = useTranslation()
  const open = useSimulationStore((state) => state.ui.settingsOpen)
  const openSettings = useSimulationStore((state) => state.openSettings)
  const soundEnabled = useSimulationStore((state) => state.soundEnabled)
  const setSoundEnabled = useSimulationStore((state) => state.setSoundEnabled)
  const volume = useSimulationStore((state) => state.volume)
  const setVolume = useSimulationStore((state) => state.setVolume)
  const reducedMotion = useSimulationStore((state) => state.reducedMotion)
  const setReducedMotion = useSimulationStore((state) => state.setReducedMotion)
  const freeTumble = useSimulationStore((state) => state.freeTumble)
  const setFreeTumble = useSimulationStore((state) => state.setFreeTumble)
  const soloEarth = useSimulationStore((state) => state.soloEarth)
  const setSoloEarth = useSimulationStore((state) => state.setSoloEarth)
  const showAurora = useSimulationStore((state) => state.showAurora)
  const toggleAurora = useSimulationStore((state) => state.toggleAurora)
  const auroraActivity = useSimulationStore((state) => state.auroraActivity)
  const setAuroraActivity = useSimulationStore((state) => state.setAuroraActivity)
  const auroraVariation = useSimulationStore((state) => state.auroraVariation)
  const setAuroraVariation = useSimulationStore((state) => state.setAuroraVariation)
  const focusAurora = useSimulationStore((state) => state.focusAurora)
  const quality = useSimulationStore((state) => state.quality)
  const setQuality = useSimulationStore((state) => state.setQuality)
  const resetView = useSimulationStore((state) => state.resetView)

  // Ultra needs a GPU that accepts a 16384-pixel texture. Below that the maps
  // would silently upload at the smaller limit, so the tier is offered only when
  // it can actually do what it says.
  const ultraAvailable = useMemo(() => maxTextureSize() >= ULTRA_MIN_TEXTURE_SIZE, [])

  return (
    <AnimatePresence>
      {open ? (
        <Sheet label={t('settings.label')}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-parchment">{t('settings.title')}</h2>
            <button
              type="button"
              onClick={() => openSettings(false)}
              className="min-h-[2.5rem] rounded-xl border border-white/12 bg-white/5 px-3 text-sm text-mist transition-colors hover:text-parchment"
            >
              {t('settings.done')}
            </button>
          </div>
          <div className="sse-divider my-3" />

          <section>
            <SectionTitle hint={t('settings.soundHint')}>{t('settings.sound')}</SectionTitle>
            <ToggleRow
              label={t('settings.ambientAudio')}
              description={t('settings.ambientAudioDesc')}
              checked={soundEnabled}
              onChange={() => setSoundEnabled(!soundEnabled)}
            />
            <SliderRow
              label={t('settings.volume')}
              value={volume}
              min={0}
              max={1}
              step={0.05}
              onChange={setVolume}
              format={(value) => `${Math.round(value * 100)}%`}
            />
          </section>

          <section className="mt-4">
            <SectionTitle hint={t('settings.comfortHint')}>{t('settings.comfort')}</SectionTitle>
            <ToggleRow
              label={t('settings.reduceMotion')}
              description={t('settings.reduceMotionDesc')}
              checked={reducedMotion}
              onChange={() => setReducedMotion(!reducedMotion)}
            />
            <ToggleRow
              label={t('settings.freeTumble')}
              description={t('settings.freeTumbleDesc')}
              checked={freeTumble}
              onChange={() => setFreeTumble(!freeTumble)}
            />
          </section>

          <section className="mt-4">
            <SectionTitle hint={t('settings.graphicsHint')}>{t('settings.graphics')}</SectionTitle>
            <div className="flex flex-wrap gap-1.5">
              {QUALITY_LEVELS.map((level) => {
                const disabled = level === 'ultra' && !ultraAvailable
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={quality === level}
                    disabled={disabled}
                    title={disabled ? t('settings.quality.ultraUnavailable') : undefined}
                    onClick={() => setQuality(level)}
                    className={`min-h-[2.5rem] rounded-lg border px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      quality === level
                        ? 'border-ice/60 bg-ice/20 text-parchment'
                        : 'border-white/12 bg-white/4 text-mist hover:text-parchment'
                    }`}
                  >
                    {t(`settings.quality.${level}`)}
                  </button>
                )
              })}
            </div>
            <p className="mt-1 text-[0.68rem] leading-relaxed text-mist/80">
              {t('settings.qualityNote')}
            </p>
            {!ultraAvailable ? (
              <p className="mt-1 text-[0.68rem] leading-relaxed text-solar/85">
                {t('settings.quality.ultraUnavailable')}
              </p>
            ) : null}
          </section>

          <section className="mt-4 md:hidden">
            <SectionTitle hint={t('settings.scaleSectionHint')}>{t('settings.scaleSection')}</SectionTitle>
            <SimulationControlsContent />
          </section>

          <section className="mt-4">
            <SectionTitle hint={t('settings.soloEarthHint')}>
              {t('settings.soloEarthSection')}
            </SectionTitle>
            <ToggleRow
              label={t('settings.soloEarth')}
              description={t('settings.soloEarthDesc')}
              checked={soloEarth}
              onChange={() => setSoloEarth(!soloEarth)}
            />
            <ToggleRow
              label={t('settings.aurora')}
              description={t('settings.auroraDesc')}
              checked={soloEarth && showAurora}
              disabled={!soloEarth}
              onChange={toggleAurora}
            />
            {soloEarth ? null : (
              <p className="px-2 pb-1 text-[0.68rem] leading-relaxed text-mist/80">
                {t('settings.auroraSoloOnly')}
              </p>
            )}
            {soloEarth && showAurora ? (
              <>
                <SliderRow
                  label={t('settings.auroraActivity')}
                  value={auroraActivity}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={setAuroraActivity}
                  format={(value) => `${Math.round(value * 100)}%`}
                  hint={t('settings.auroraActivityHint')}
                />
                <SliderRow
                  label={t('settings.auroraVariation')}
                  value={auroraVariation}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={setAuroraVariation}
                  format={(value) => `${Math.round(value * 100)}%`}
                  hint={t('settings.auroraVariationHint')}
                />
                <div className="px-2 pb-1 pt-1">
                  <ToolbarButton
                    compact
                    onClick={() => {
                      // Close the sheet first so the flight is not hidden behind it.
                      openSettings(false)
                      focusAurora()
                    }}
                  >
                    {t('settings.auroraView')}
                  </ToolbarButton>
                </div>
              </>
            ) : null}
          </section>

          <section className="mt-4">
            <SectionTitle>{t('settings.explore')}</SectionTitle>
            <ToolbarButton compact onClick={resetView}>
              {t('settings.returnView')}
            </ToolbarButton>
          </section>

          <p className="mt-4 text-[0.66rem] leading-relaxed text-mist/75">{t('settings.footer')}</p>
        </Sheet>
      ) : null}
    </AnimatePresence>
  )
}
