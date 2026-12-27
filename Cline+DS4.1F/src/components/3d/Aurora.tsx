import { useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AddEquation,
  CustomBlending,
  FrontSide,
  OneFactor,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three'
import type { Group, Mesh } from 'three'
import type { QualityLevel } from '../../types'
import { smoothstep } from '../../utils/random'
import { auroraBasis, geomagneticNorthPoleLocal } from '../../utils/aurora'
import { SUN_POSITION } from './constants'
import { HIGH_DETAIL_SPHERE } from './geometry'

/**
 * Aurora Borealis and Aurora Australis for Solo Earth.
 *
 * This is a volumetric renderer rather than a set of ribbon meshes. A single
 * spherical shell marks the outer boundary of the auroral volume; every fragment
 * that passes the polar/night early-outs marches a ray through the tenuous
 * emission medium between `uBaseRadius` and `uTopRadius`, accumulating HDR
 * light with front-to-back transmittance. The medium itself — the ovals, folded
 * curtains, ray bundles, altitude-dependent green/red/violet emission and
 * brightness patches — is defined entirely by a time-evolving density field in
 * the geomagnetic frame (+Y dipole, +Z magnetic midnight).
 *
 * Why a volume:
 *  - The old ribbon surfaces had a hard top edge and moved like rigid sheets.
 *    A ray through a density field has no geometric rim: curtains dissolve into
 *    soft red tops and green lower borders, and overlapping folds attenuate one
 *    another instead of clipping to white.
 *  - Folds are displacements in the density field, so they lean, overlap and
 *    separate with real parallax as the camera moves around the globe.
 *  - Shape is deliberately irregular: domain-warped multi-scale meander, local
 *    width modulation, three independently wandering curtain strands with their
 *    own ray fields and top heights, and seeded substorm cells that are born,
 *    drift and decay on non-repeating cycles. No sine-driven sheet outlines
 *    remain to read as a regular "neon crown".
 *  - The ray/curtain pattern is anchored to the ray's footprint on the middle of
 *    the shell, so integration through the volume softens the aurora without
 *    averaging its rays into a featureless band.
 *
 * Depth and compositing: the march starts at the outer-shell face and stops at
 * the near intersection with the inner base sphere (just above the cloud deck),
 * so the far side is cut off where the planet hides it while limb curtains
 * remain visible. The whole volume sits below the atmosphere's rim and haze
 * shells and is drawn before them (`renderOrder` 4, atmosphere 5/6), so the
 * air visibly wraps around and veils the curtains instead of the aurora
 * floating outside the atmosphere.
 *
 * The output is true additive HDR (custom ONE/ONE blending), so the existing
 * Bloom pass turns the brightest green/red volumes into a soft glow without
 * requiring a second post-processing chain. Low quality and Reduce Motion still
 * look soft because the volumetric integration and diffuse medium provide the
 * falloff even when Bloom is off.
 */

const VERTEX_SHADER = /* glsl */ `
  uniform float uTopRadius;
  varying vec3 vOuterPos;

  void main() {
    // The shell is drawn at the outer boundary of the auroral volume. The
    // fragment shader works in Earth radii (the mesh's own scale applies the
    // planet radius on the way to clip space).
    vec3 p = position * uTopRadius;
    vOuterPos = p;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uActivity;
  uniform float uVariation;
  uniform float uIntensity;
  uniform float uDetail;
  uniform float uVisibility;
  uniform int uSteps;
  uniform float uBaseRadius;
  uniform float uTopRadius;
  uniform vec3 uCameraLocal;
  uniform vec3 uSunDir;
  varying vec3 vOuterPos;

  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  // Cheap deterministic scalar hash for seeded substorm events (cycle index →
  // random longitude, width, drift and amplitude).
  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i + vec3(0.0, 0.0, 0.0)), hash13(i + vec3(1.0, 0.0, 0.0)), u.x),
          mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
      mix(mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), u.x),
          mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
      u.z);
  }

  /*
   * Noise around a circle of radius freq. Sampling the oval's azimuth this way
   * is periodic in phi (no seam at +/-pi) and gives features of roughly
   * 1/freq radians along the oval. The z coordinate is altitude plus advected
   * time, so small z drift stretches structures into vertical, field-aligned
   * rays while time makes them evolve.
   */
  float ringNoise(float phi, float freq, float z, float seed) {
    float a = phi + seed;
    return noise3(vec3(cos(a) * freq, sin(a) * freq, z + seed * 0.731));
  }

  void main() {
    if (uVisibility <= 0.0001) discard;

    vec3 ro = uCameraLocal;
    vec3 rd = normalize(vOuterPos - ro);

    // --- Ray against the outer and inner boundaries -------------------------
    float b = dot(ro, rd);
    float cOuter = dot(ro, ro) - uTopRadius * uTopRadius;
    float discOuter = b * b - cOuter;
    if (discOuter <= 0.0) discard;

    float sqOuter = sqrt(discOuter);
    float tStart = max(-b - sqOuter, 0.0);
    float tEnd = -b + sqOuter;

    // The inner base sphere sits just above the cloud deck. Stopping at its
    // near face keeps the opaque planet (and the lifted cloud shell) opaque to
    // the far-side aurora without needing a shadow test.
    float cBase = dot(ro, ro) - uBaseRadius * uBaseRadius;
    float discBase = b * b - cBase;
    if (discBase > 0.0) {
      float tBase = -b - sqrt(discBase);
      if (tBase > 0.0) tEnd = min(tEnd, tBase);
    }
    if (tEnd <= tStart + 1e-4) discard;

    // --- Early-outs ---------------------------------------------------------
    // The auroral ovals live within ~50 degrees of either geomagnetic pole.
    // Measuring the ray segment's closest approach to the dipole axis rejects
    // equatorial pixels before any noise is evaluated.
    float aHoriz = rd.x * rd.x + rd.z * rd.z;
    float tClosest = clamp(-(ro.x * rd.x + ro.z * rd.z) / max(aHoriz, 1e-5), tStart, tEnd);
    vec3 pClosest = ro + rd * tClosest;
    float capLimit = uTopRadius * 0.86;
    if (pClosest.x * pClosest.x + pClosest.z * pClosest.z > capLimit * capLimit) discard;

    float steps = float(uSteps);
    float dt = (tEnd - tStart) / steps;
    // Midpoint sampling: at these step counts the density varies smoothly across
    // a step, and a fixed offset avoids the per-pixel salt-and-pepper that random
    // jitter leaves on thin curtain tops (Bloom would otherwise amplify it).
    float jitter = 0.5;

    float act = clamp(uActivity, 0.0, 1.0);
    float actGain = mix(0.72, 1.12, act);

    // Belt variation: 0 keeps a calm, slow belt; 1 gives the strongest
    // travelling bends, width changes, brightness pulses and ragged ray tops.
    // The shape clock accelerates slightly with the slider as well as the
    // amplitude, so the difference is visible in motion as well as in stills.
    float variation = clamp(uVariation, 0.0, 1.0);
    float vt = uTime * mix(0.50, 1.40, variation);
    float varAmp = mix(0.30, 1.45, variation);
    float eventAmp = mix(0.45, 1.30, variation);

    // --- Footprint reference direction ---------------------------------------
    // The line of sight cuts across many latitudes and longitudes while it
    // travels through the shell. The shape fields are anchored to where the ray
    // crosses the middle of the auroral shell, so they stay coherent along the
    // line of sight while the volume supplies soft altitude falloff and depth.
    float rRef = (uBaseRadius + uTopRadius) * 0.5;
    float cRef = dot(ro, ro) - rRef * rRef;
    float discRef = b * b - cRef;
    float tRef = discRef > 0.0 ? (-b - sqrt(discRef)) : tClosest;
    tRef = clamp(tRef, tStart, tEnd);
    vec3 refDir = normalize(ro + rd * tRef);

    float hemi = refDir.y >= 0.0 ? 1.0 : -1.0;
    float refPhi = atan(refDir.x, refDir.z); // 0 at magnetic midnight (+Z)
    float seed = hemi > 0.0 ? 0.0 : 1.73;

    // --- Domain warp (flow layer 1) ------------------------------------------
    // Periodic multi-octave warp fields distort longitude before any shape is
    // evaluated, so the outline is a scalloped, warped curve rather than a
    // circle with small ripples added. Both warp octaves drift on the variation
    // clock and scale with the variation amplitude.
    float warpA = (ringNoise(refPhi, 1.6, vt * 0.030, seed + 40.0) - 0.5) * 2.0;
    float warpB = (ringNoise(refPhi, 3.7, vt * 0.044, seed + 41.0) - 0.5) * 2.0;
    float shapedPhi = refPhi + (warpA * 0.95 + warpB * 0.375) * varAmp;

    // --- Travelling multi-octave belt waves ----------------------------------
    // Three octaves of periodic value-noise fBm advected along the belt. The
    // mid octave is domain-warped by the low octave, so crests bunch and spread
    // irregularly rather than sliding as a rigid waveform. beltWave drives
    // both lateral displacement and brightness/width/height modulation, giving
    // the belt a coherent travelling pulse around its circumference.
    float waveLow = (ringNoise(shapedPhi, 1.5, vt * 0.36, seed + 60.0) - 0.5) * 2.0;
    float wavePhi = shapedPhi + 0.35 * waveLow;
    float waveMid = (ringNoise(wavePhi, 3.7, vt * 0.52 + 3.0, seed + 61.0) - 0.5) * 2.0;
    float waveHigh = (ringNoise(wavePhi - 0.25 * waveMid, 8.5, vt * 0.70 + 7.0, seed + 62.0) - 0.5) * 2.0;
    float beltWave = 0.55 * waveLow + 0.30 * waveMid + 0.15 * waveHigh;
    float beltPulse = clamp(0.5 + beltWave, 0.0, 1.0);
    // At variation 0 both factors are exactly 1 (no added pulsing). At 0.6 the
    // brightness pulses roughly 0.6–1.4× and strand presence 0.8–1.2×.
    float beltBright = mix(1.0, 0.35 + 1.30 * beltPulse, variation);
    float beltVisibility = mix(1.0, 0.60 + 0.80 * beltPulse, variation);

    // --- Seeded substorm / surge events --------------------------------------
    // Three independent cells cycle through random longitudes, widths, lifetimes
    // and drift speeds. Each event is born, grows, drifts, decays and is replaced
    // by a different event, so the outline never settles into a short loop.
    float events = 0.0;
    for (int k = 0; k < 3; k++) {
      float fk = float(k);
      float period = 11.0 + 4.0 * fk;
      float offset = hash11(fk * 7.7 + seed * 3.1 + 1.3) * period;
      float local = vt + offset;
      float cycle = floor(local / period);
      float phase = fract(local / period);
      float hc = hash11(cycle * 1.73 + fk * 11.1 + seed * 5.3 + 2.0);
      float hs = hash11(cycle * 2.31 + fk * 5.7 + seed * 7.9 + 6.0);
      float hw = hash11(cycle * 3.11 + fk * 3.3 + seed * 2.7 + 9.0);
      float center = (hc * 2.0 - 1.0) * 2.0;
      float width = 0.30 + 0.55 * hw;
      float drift = (hs * 2.0 - 1.0) * 0.06;
      float pos = center + drift * (phase - 0.5) * period;
      float dp = atan(sin(refPhi - pos), cos(refPhi - pos));
      float cell = exp(-(dp * dp) / (width * width));
      float envelope = smoothstep(0.0, 0.18, phase) * (1.0 - smoothstep(0.30, 1.0, phase));
      float amp = (0.35 + 0.65 * hash11(cycle * 4.7 + fk * 2.1 + seed * 1.7 + 4.0)) * envelope;
      events += cell * amp;
    }
    events = clamp(events * eventAmp, 0.0, 1.5);

    // --- Irregular oval centreline and local width ---------------------------
    float midnight = exp(-(refPhi * refPhi) / 1.25);
    float thetaCenter = 0.400 + 0.055 * act + (hemi < 0.0 ? 0.004 : 0.0)
                      + (0.020 + 0.055 * act) * midnight;
    // Active surge cells push the equatorward boundary outward locally.
    thetaCenter += events * (0.034 + 0.038 * act);
    // Travelling multi-octave waves add a strong, time-varying lateral bend.
    thetaCenter += varAmp * 0.070 * beltWave;

    // Three scales of wander in the warped coordinate: large lobes, kinks and
    // small waviness. sN has roughly [-0.5, 0.5] range, so amplitudes read
    // directly in radians (0.085 rad ≈ 4.9°).
    float sN1 = (ringNoise(shapedPhi, 1.8, vt * 0.034, seed + 1.0) - 0.5) * 2.0;
    float sN2 = (ringNoise(shapedPhi, 4.3, vt * 0.042, seed + 2.0) - 0.5) * 2.0;
    float sN3 = (ringNoise(shapedPhi, 9.0, vt * 0.055, seed + 3.0) - 0.5) * 2.0;
    thetaCenter += varAmp * (0.085 * sN1 + 0.044 * sN2 + 0.016 * sN3);

    // Local width modulation: sectors swell and pinch, with the travelling belt
    // wave adding a synchronous widening/narrowing pulse.
    float widthNoise = 0.70 * sN2 + 0.45 * sN3;
    float widthMod = clamp(1.0 + varAmp * widthNoise + 0.30 * varAmp * beltWave + 0.45 * events, 0.62, 1.78);
    float widthEq = (0.070 + 0.055 * act) * widthMod;
    float widthPole = (0.032 + 0.022 * act) * (0.75 + 0.35 * widthMod);

    // --- Broad brightness sectors -------------------------------------------
    float patchV = smoothstep(0.22, 0.78, ringNoise(shapedPhi, 1.8, vt * 0.018, seed + 14.0));
    // beltBright is the time-varying intensity wave along the belt.
    float bright = (0.45 + 0.55 * patchV + 0.20 * events) * beltBright;

    // --- Independent curtain strands -----------------------------------------
    // Each strand has its own wandering latitude offset, width, lean with height
    // and presence mask along the oval. Masks fade segments in and out, so the
    // strands break, overlap and re-form instead of staying two parallel lanes.
    // Strand centres also ride the travelling belt wave, while their stronger
    // independent wander scales with variation.
    float strengthAmp = mix(0.45, 1.25, variation);
    float nC1 = (ringNoise(shapedPhi, 2.4, vt * 0.036, seed + 50.0) - 0.5) * 2.0;
    float nC2 = (ringNoise(shapedPhi, 3.1, vt * 0.041, seed + 51.0) - 0.5) * 2.0;
    float nC3 = (ringNoise(shapedPhi, 2.0, vt * 0.047, seed + 52.0) - 0.5) * 2.0;
    float c1 = -0.030 + varAmp * (0.070 * nC1 + 0.022 * beltWave);
    float c2 = 0.038 + varAmp * (0.090 * nC2 + 0.020 * beltWave);
    float c3 = 0.085 + varAmp * (0.110 * nC3 + 0.017 * beltWave);
    float w1 = max(0.012, 0.022 + varAmp * 0.014 * nC1);
    float w2 = max(0.018, 0.034 + varAmp * 0.024 * nC2);
    float w3 = max(0.024, 0.048 + varAmp * 0.032 * nC3);
    float lean1 = varAmp * 0.085 * nC1;
    float lean2 = varAmp * 0.085 * nC2;
    float lean3 = varAmp * 0.085 * nC3;

    float nS1 = (ringNoise(shapedPhi + 0.8, 4.0, vt * 0.045, seed + 53.0) - 0.5) * 2.0;
    float nS2 = (ringNoise(shapedPhi - 0.6, 3.2, vt * 0.038, seed + 54.0) - 0.5) * 2.0;
    float nS3 = (ringNoise(shapedPhi + 1.9, 2.6, vt * 0.030, seed + 55.0) - 0.5) * 2.0;
    float str1 = (0.12 + 0.88 * smoothstep(-0.28, 0.26, nS1 * strengthAmp)) * beltVisibility;
    float str2 = (0.12 + 0.88 * smoothstep(-0.30, 0.28, nS2 * strengthAmp)) * beltVisibility;
    float str3 = (0.10 + 0.90 * smoothstep(-0.22, 0.32, nS3 * strengthAmp)) * beltVisibility;

    // --- Independent ray fields ----------------------------------------------
    // Each strand samples its own ray bundles, so overlapping strands do not line
    // up into one radial comb. The ray coordinate rides the belt wave too, so
    // bundles shift and rebuild along the circumference as the wave travels.
    float rayFloorBase = 0.16;
    float rayPhi = shapedPhi + varAmp * 0.18 * beltWave;
    float rA1 = ringNoise(rayPhi, 7.5, 0.110 + vt * 0.062, seed + 21.0);
    float rA2 = ringNoise(rayPhi, 19.0, 0.370 - vt * 0.045, seed + 22.0);
    // The finest filament octave is reserved for High/Ultra. At Medium it is
    // finer than a pixel along the limb and only reads as beading under Bloom.
    float fineW = uDetail > 0.75 ? 0.16 * uDetail : 0.0;
    float rA3 = 0.5;
    if (fineW > 0.0) rA3 = ringNoise(rayPhi, 47.0, 0.810 + vt * 0.058, seed + 23.0);
    float fieldA = (0.52 * rA1 + 0.32 * rA2 + fineW * rA3) / (0.84 + fineW);
    float ray1 = smoothstep(0.25, 0.75, fieldA);

    float fieldB = 0.56 * ringNoise(rayPhi + 0.75, 9.0, 0.340 - vt * 0.051, seed + 24.0)
                 + 0.44 * ringNoise(rayPhi + 0.75, 23.0, 0.720 + vt * 0.039, seed + 25.0);
    float ray2 = smoothstep(0.25, 0.75, fieldB);

    float fieldC = 0.58 * ringNoise(rayPhi - 0.95, 6.0, 0.580 + vt * 0.036, seed + 26.0)
                 + 0.42 * ringNoise(rayPhi - 0.95, 17.0, 0.210 - vt * 0.043, seed + 27.0);
    float ray3 = smoothstep(0.25, 0.75, fieldC);

    float rayAvg = (ray1 + ray2 + ray3) / 3.0;
    float strAvg = (str1 + str2 + str3) / 3.0;
    float riseBase = smoothstep(0.05, 0.82, rayAvg * (0.30 + 0.70 * strAvg) + 0.22 * events);
    float redMask = 0.30 + 0.70 * riseBase;

    // Per-strand top heights. Each strand fades at its own ceiling, and the
    // travelling belt wave lifts and drops all of them together, so curtain
    // tops breathe with the wave while each strand keeps its own ragged height.
    float topWave = varAmp * 0.050 * beltWave;
    float top1 = clamp(0.80 + 0.17 * smoothstep(0.10, 0.85, ray1 * (0.35 + 0.65 * str1) + 0.25 * events) + 0.035 * varAmp * nC1 + topWave, 0.64, 0.98);
    float top2 = clamp(0.82 + 0.15 * smoothstep(0.10, 0.85, ray2 * (0.35 + 0.65 * str2) + 0.25 * events) + 0.035 * varAmp * nC2 + topWave, 0.66, 0.98);
    float top3 = clamp(0.78 + 0.18 * smoothstep(0.10, 0.85, ray3 * (0.35 + 0.65 * str3) + 0.25 * events) + 0.035 * varAmp * nC3 + topWave, 0.62, 0.98);

    float topD = clamp(mix(0.62, 0.90, smoothstep(0.10, 0.85, rayAvg + 0.20 * events)) + 0.5 * topWave, 0.54, 0.94);
    // A whisper of fine shimmer: enough to feel alive up close without strobing.
    // Reduce Motion freezes uTime, so it disappears cleanly.
    float shimmer = 0.95 + 0.05 * sin(vt * 1.35 + shapedPhi * 5.0 + fieldA * 4.0);

    vec3 accum = vec3(0.0);
    float trans = 1.0;

    for (int i = 0; i < 48; i++) {
      if (i >= uSteps) break;

      float t = tStart + dt * (float(i) + jitter);
      vec3 p = ro + rd * t;
      float r = length(p);
      float h = clamp((r - uBaseRadius) / (uTopRadius - uBaseRadius), 0.0, 1.0);
      vec3 dir = p / r;

      // Only the night side is visible: the emission is still there on the day
      // side, but sunlight overwhelms it. Gating each sample keeps the fade soft
      // through twilight instead of clipping the oval at a hard terminator.
      float night = smoothstep(0.06, -0.16, dot(dir, uSunDir));
      if (night <= 0.001) continue;

      // Colatitude from the same geomagnetic pole as the reference footprint.
      float theta = atan(length(dir.xz), max(abs(dir.y), 1e-4));

      // Two advecting fold fields (flow layer 2) shared by all strands. They
      // shift the strand centres with altitude so curtains lean, kink and
      // overlap, while each strand's own centre/lean breaks parallelism.
      float foldA = (ringNoise(shapedPhi, 4.5, h * 0.24 + vt * 0.044, seed + 5.0) - 0.5) * 2.0;
      float foldB = (ringNoise(shapedPhi, 9.0, h * 0.46 - vt * 0.060, seed + 9.0) - 0.5) * 2.0;
      float fold = varAmp * (0.085 * foldA + 0.032 * foldB);
      float d = theta - thetaCenter - fold; // negative = poleward, positive = equatorward

      // Conservative band reject: wide enough for wander, surge shifts and the
      // outer strand's Gaussian tail before the strand envelopes are evaluated.
      if (d > 0.58 || d < -0.36) continue;

      float width = d > 0.0 ? widthEq : widthPole;
      float oval = exp(-(d * d) / (width * width));

      // Folded strand ridges: individual centres wander, widths change and each
      // strand leans by a different amount with height.
      float dd1 = d - c1 - lean1 * h;
      float dd2 = d - c2 - lean2 * h;
      float dd3 = d - c3 - lean3 * h;
      float s1 = exp(-(dd1 * dd1) / (w1 * w1));
      float s2 = exp(-(dd2 * dd2) / (w2 * w2));
      float s3 = exp(-(dd3 * dd3) / (w3 * w3));

      // Ray coverage fades toward the top; strands use different ray fields and
      // strengths, so gaps and bright bundles do not coincide.
      float rayFloor = mix(rayFloorBase, 0.03, smoothstep(0.06, 0.55, h));
      float cov1 = (rayFloor + (1.0 - rayFloor) * ray1) * str1;
      float cov2 = (rayFloor + (1.0 - rayFloor) * ray2) * str2;
      float cov3 = (rayFloor + (1.0 - rayFloor) * ray3) * str3;

      // Each strand has its own soft vertical cut-off.
      float vBase = smoothstep(0.0, 0.06, h);
      float vert1 = vBase * (1.0 - smoothstep(top1 - 0.50, top1, h));
      float vert2 = vBase * (1.0 - smoothstep(top2 - 0.50, top2, h));
      float vert3 = vBase * (1.0 - smoothstep(top3 - 0.50, top3, h));
      float vertD = vBase * (1.0 - smoothstep(topD - 0.42, topD, h));

      float glowGroup = 0.35 + 0.65 * clamp(max(str1, max(str2, str3)), 0.0, 1.0);
      float dens = (oval * 0.055 * glowGroup * vertD
                  + (s1 * cov1 * vert1 + 0.72 * s2 * cov2 * vert2 + 0.55 * s3 * cov3 * vert3)) * bright * night;

      if (dens > 0.0015) {
        // Emission by altitude: atomic oxygen green (557.7 nm) fills the lower
        // border, crimson 630 nm oxygen dominates the diffuse upper glow, and a
        // thin violet/blue fringe sits right at the foot.
        float green = exp(-pow((h - 0.26) / 0.20, 2.0)) * smoothstep(0.0, 0.055, h);
        float red = smoothstep(0.28, 0.58, h) * (1.0 - smoothstep(0.76, 1.0, h));
        float violet = exp(-h * 14.0);

        vec3 greenCol = mix(vec3(0.015, 0.80, 0.22), vec3(0.20, 1.00, 0.34), 0.30 + 0.50 * rayAvg);
        vec3 redCol = mix(vec3(0.82, 0.035, 0.11), vec3(1.00, 0.11, 0.26), 0.32 + 0.48 * patchV);
        vec3 violetCol = vec3(0.22, 0.12, 1.00);

        vec3 emission = greenCol * green
                      + redCol * red * redMask * (0.28 + 0.38 * act + 0.20 * patchV + 0.18 * events)
                      + violetCol * violet * 0.26;
        emission *= actGain * shimmer;

        float wgt = dens * dt;
        accum += trans * emission * wgt;
        // Gentle self-absorption keeps overlapping folds from clipping to
        // white and gives the volume depth; it is weak enough that the aurora
        // still reads as luminous rather than smoky.
        trans *= exp(-wgt * 2.2);
      }

      if (trans < 0.03) break;
    }

    gl_FragColor = vec4(accum * uIntensity * uVisibility, 0.0);

  }
`

/**
 * Steps and ray detail per quality tier. High/Ultra enable the finest filament
 * octave (`uDetail > 0.75`); Low/Medium skip it because it is sub-pixel along
 * the limb at the default view. The shader's loop cap is 48.
 */
function qualitySettings(quality: QualityLevel): { steps: number; detail: number } {
  if (quality === 'low') return { steps: 18, detail: 0 }
  if (quality === 'medium') return { steps: 32, detail: 0 }
  if (quality === 'high') return { steps: 40, detail: 1 }
  return { steps: 48, detail: 1 }
}

/**
 * Overall HDR gain. Integration weights are `density × step length` in Earth
 * radii, so the gain is larger than the old surface shader's multiplier. The
 * shader's gentle self-absorption coefficient is the 2.2 in `exp(-wgt * 2.2)`.
 */
const AURORA_INTENSITY = 46

interface AuroraProps {
  radius: number
  /** Highest terrain rise, in Earth radii (`terrainDisplacement(...).peakRadius`). */
  terrainPeak: number
  /** The surface maps' longitude shift, so the magnetic pole lands on the map. */
  uvOffsetU: number
  quality: QualityLevel
  reducedMotion: boolean
  /** 0…1 geomagnetic activity (the Settings slider / config value). */
  activity: number
  /**
   * 0…1 belt variation: how strongly travelling multi-octave waves displace
   * the belt path and pulse its brightness over time (Settings slider/config).
   */
  variation: number
  /** Earth's spinning group, whose world rotation carries the dipole axis. */
  spinRef: RefObject<Group | null>
}

export function Aurora({
  radius,
  terrainPeak,
  uvOffsetU,
  quality,
  reducedMotion,
  activity,
  variation,
  spinRef,
}: AuroraProps) {
  const meshRef = useRef<Mesh>(null)
  const elapsed = useRef(0)
  const spinWorld = useRef(new Quaternion())
  const basisQuat = useRef(new Quaternion())
  const inverseBasis = useRef(new Quaternion())
  const centre = useRef(new Vector3())
  const cameraWorld = useRef(new Vector3())
  const sunWorld = useRef(new Vector3())
  const sunLocal = useRef(new Vector3())
  const cameraLocal = useRef(new Vector3())
  const dipoleWorld = useRef(new Vector3())
  const poleLocal = useMemo(() => geomagneticNorthPoleLocal(uvOffsetU), [uvOffsetU])

  // The cloud deck sits at `1.012 + peak`; the base clears it by 0.004R. The
  // outer boundary (1.082 + peak) stays well inside the atmosphere's rim shell
  // (1.045 + peak) and haze shell (1.14 + peak); density fades to zero before
  // reaching it. Keeping the volume in this thinner atmospheric band is what
  // makes the curtains read as a layer of air rather than a ring outside it.
  const baseRadius = 1.016 + terrainPeak
  const topRadius = 1.082 + terrainPeak

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uActivity: { value: activity },
          uVariation: { value: variation },
          uIntensity: { value: AURORA_INTENSITY },
          uDetail: { value: 0 },
          uVisibility: { value: 0 },
          uSteps: { value: 32 },
          uBaseRadius: { value: baseRadius },
          uTopRadius: { value: topRadius },
          uCameraLocal: { value: new Vector3(0, 0, 4) },
          uSunDir: { value: new Vector3(0, 0, -1) },
        },
        transparent: true,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendEquationAlpha: AddEquation,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneFactor,
        depthWrite: false,
        depthTest: true,
        side: FrontSide,
        // All uniforms (including the shell radii and quality step count) are
        // written every frame, so activity/terrain/quality changes never rebuild
        // or recompile the program.
      }),
    [],
  )
  useEffect(() => () => material.dispose(), [material])

  useFrame((state, delta) => {
    const mesh = meshRef.current
    const spin = spinRef.current
    if (!mesh || !spin) return

    // Real seconds, not simulation time, so a paused Earth still has living
    // aurora while the planet's spin and terminator stay tied to the clock.
    if (!reducedMotion) elapsed.current += Math.min(delta, 0.05)

    // World orientation of the geomagnetic dipole, then the sun-synchronous
    // aurora frame built from it and the world Sun direction.
    spin.getWorldQuaternion(spinWorld.current)
    dipoleWorld.current.copy(poleLocal).applyQuaternion(spinWorld.current).normalize()
    mesh.getWorldPosition(centre.current)
    sunWorld.current.copy(SUN_POSITION).sub(centre.current).normalize()
    const basis = auroraBasis(dipoleWorld.current, sunWorld.current, basisQuat.current)
    mesh.quaternion.copy(basis)
    const inverse = inverseBasis.current.copy(basis).invert()
    sunLocal.current.copy(sunWorld.current).applyQuaternion(inverse).normalize()

    const camera = state.camera
    camera.getWorldPosition(cameraWorld.current)
    const distance = cameraWorld.current.distanceTo(centre.current)
    const distanceInRadii = distance / Math.max(radius, 1e-4)

    // Camera position in the aurora frame, in Earth radii — the ray origin the
    // fragment shader needs.
    cameraLocal.current
      .copy(cameraWorld.current)
      .sub(centre.current)
      .applyQuaternion(inverse)
      .divideScalar(Math.max(radius, 1e-4))

    // Fade before the camera reaches the outer shell; close-up surface views can
    // pass inside the volume even though they never enter the globe, and a ray
    // starting inside the medium would flash across the view.
    const cameraFade = smoothstep(topRadius + 0.015, topRadius + 0.12, distanceInRadii)
    // Match the globe's own LOD threshold (see Planet's detailRef): once Earth
    // is a speck, the aurora fades with it instead of sparkling.
    const apparentSize = (radius * 2) / Math.max(distance, 1e-4)
    const sizeFade = smoothstep(0.004, 0.014, apparentSize)

    const spec = qualitySettings(quality)
    const uniforms = material.uniforms
    uniforms.uTime.value = elapsed.current
    uniforms.uActivity.value = activity
    uniforms.uVariation.value = Math.max(0, Math.min(1, variation))
    uniforms.uDetail.value = spec.detail
    uniforms.uSteps.value = spec.steps
    uniforms.uVisibility.value = cameraFade * sizeFade
    uniforms.uBaseRadius.value = baseRadius
    uniforms.uTopRadius.value = topRadius
    uniforms.uCameraLocal.value.copy(cameraLocal.current)
    uniforms.uSunDir.value.copy(sunLocal.current)
    uniforms.uIntensity.value = AURORA_INTENSITY
  })

  return (
    <mesh
      ref={meshRef}
      geometry={HIGH_DETAIL_SPHERE}
      material={material}
      scale={radius}
      renderOrder={4}
      frustumCulled={false}
    />
  )
}
