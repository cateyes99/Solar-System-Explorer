import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import {
  ATMOSPHERE_NIGHT_FLOOR,
  AURORA_VIEW_DIRECTION,
  AURORA_VIEW_RADII,
  DEFAULT_AURORA_ACTIVITY,
  DEFAULT_AURORA_VARIATION,
  DEFAULT_AURORA_ATMOSPHERE_SCALE,
  DEFAULT_AURORA_NIGHT_HAZE_SCALE,
  atmosphereLight,
  auroraAtmosphereOverride,
  auroraBasis,
  geomagneticNorthPoleLocal,
} from '../src/utils/aurora.ts'

/**
 * Aurora helpers. The drawing itself is GPU code, but the atmosphere policy and
 * the geomagnetic frame are pure maths and should not regress.
 */

test('aurora defaults keep the intended atmosphere policy', () => {
  assert.equal(DEFAULT_AURORA_ACTIVITY, 0.68)
  assert.equal(DEFAULT_AURORA_VARIATION, 0.6)
  // The aurora volume sits inside the atmosphere's haze shell, so the night
  // atmosphere is kept visible around it rather than cleared away.
  assert.equal(DEFAULT_AURORA_NIGHT_HAZE_SCALE, 0.30)
  // 0 remains the fully hidden bare-globe fallback.
  assert.equal(DEFAULT_AURORA_ATMOSPHERE_SCALE, 0.34)
})

test('the aurora camera shot stays clear of the volume and looks at the night side', () => {
  // Outside the outer shell (1.13 + terrain peak at full relief < 1.36 radii).
  assert.ok(AURORA_VIEW_RADII > 3)
  assert.ok(AURORA_VIEW_DIRECTION[0] > 0, 'the camera must sit on the night (+X) side')
  const length = Math.hypot(...AURORA_VIEW_DIRECTION)
  assert.ok(length > 0 && Number.isFinite(length))
})

test('the atmosphere override is the identity outside Solo Earth auroras', () => {
  for (const [solo, aurora] of [
    [false, false],
    [false, true],
    [true, false],
  ] as const) {
    assert.deepEqual(auroraAtmosphereOverride(solo, aurora, 0.15, 0), {
      nightHazeScale: 1,
      atmosphereScale: 1,
    })
  }
})

test('the atmosphere override applies the configured scales only while active', () => {
  assert.deepEqual(auroraAtmosphereOverride(true, true, 0.15, 1), {
    nightHazeScale: 0.15,
    atmosphereScale: 1,
  })
  assert.deepEqual(auroraAtmosphereOverride(true, true, 0, 0), {
    nightHazeScale: 0,
    atmosphereScale: 0,
  })
})

test('the atmosphere override clamps bad values and falls back on NaN', () => {
  assert.deepEqual(auroraAtmosphereOverride(true, true, 2, -0.4), {
    nightHazeScale: 1,
    atmosphereScale: 0,
  })
  assert.deepEqual(auroraAtmosphereOverride(true, true, Number.NaN, Infinity), {
    nightHazeScale: DEFAULT_AURORA_NIGHT_HAZE_SCALE,
    atmosphereScale: DEFAULT_AURORA_ATMOSPHERE_SCALE,
  })
})

test('the night light formula reproduces the original atmosphere at scale 1', () => {
  for (const day of [0, 0.246, 0.5, 1]) {
    assert.ok(Math.abs(atmosphereLight(day, 1) - (0.12 + 0.88 * day)) < 1e-12)
  }
})

test('the night light floor scales down while daytime light is untouched', () => {
  assert.ok(Math.abs(atmosphereLight(0, 0.15) - ATMOSPHERE_NIGHT_FLOOR * 0.15) < 1e-12)
  assert.equal(atmosphereLight(1, 0.15), 1)
  assert.equal(atmosphereLight(0, 0), 0)
  // At the aurora's twilight edge the drop is gentler than in deep night.
  const original = atmosphereLight(0.246, 1)
  const dimmed = atmosphereLight(0.246, 0.15)
  assert.ok(dimmed > atmosphereLight(0, 0.15) && dimmed < original)
})

test('the geomagnetic pole is a unit vector about 9.3 degrees off the spin axis', () => {
  for (const offset of [0, 0.55]) {
    const pole = geomagneticNorthPoleLocal(offset)
    assert.ok(Math.abs(pole.length() - 1) < 1e-9)
    const tiltDeg = (Math.acos(pole.y) * 180) / Math.PI
    assert.ok(tiltDeg > 9 && tiltDeg < 10, `tilt ${tiltDeg}`)
  }
})

test('the aurora basis points midnight antisunward and keeps the pole as +Y', () => {
  const up = new Vector3(0, 1, 0)
  const sun = new Vector3(0, 0, -1)
  const q = auroraBasis(up, sun)

  const localUp = new Vector3(0, 1, 0).applyQuaternion(q)
  const localMidnight = new Vector3(0, 0, 1).applyQuaternion(q)
  const localSide = new Vector3(1, 0, 0).applyQuaternion(q)
  assert.ok(localUp.distanceTo(new Vector3(0, 1, 0)) < 1e-9)
  assert.ok(localMidnight.distanceTo(new Vector3(0, 0, 1)) < 1e-9)
  assert.ok(localSide.distanceTo(new Vector3(1, 0, 0)) < 1e-9)
})

test('the aurora frame puts the Sun on the local Y/Z plane, away from midnight', () => {
  const up = new Vector3(0.2, 0.95, 0.1).normalize()
  const sun = new Vector3(-1, 0.1, 0.3).normalize()
  const q = auroraBasis(up, sun)

  const upAfter = new Vector3(0, 1, 0).applyQuaternion(q)
  assert.ok(upAfter.distanceTo(up) < 1e-9)

  const sunLocal = sun.clone().applyQuaternion(q.clone().invert())
  assert.ok(Math.abs(sunLocal.x) < 1e-9, `sun x ${sunLocal.x}`)
  assert.ok(sunLocal.z < 0, 'the Sun must lie on the noon side, opposite local +Z midnight')

  const midnight = new Vector3(0, 0, 1).applyQuaternion(q)
  assert.ok(midnight.dot(sun) < 0, 'midnight must point away from the Sun')
})

test('the aurora basis stays finite when the Sun is over a magnetic pole', () => {
  const q = auroraBasis(new Vector3(0, 1, 0), new Vector3(0, 1, 0))
  const midnight = new Vector3(0, 0, 1).applyQuaternion(q)
  assert.ok(Number.isFinite(midnight.x + midnight.y + midnight.z))
  assert.ok(Math.abs(midnight.length() - 1) < 1e-9)
})
