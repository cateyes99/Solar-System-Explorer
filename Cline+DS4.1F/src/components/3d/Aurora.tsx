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
 *  - All motion comes from advected, domain-warped noise: slow drift along the
 *    oval, evolving folds, shimmering ray bundles and travelling bright patches.
 *    There are no sine-driven sheet outlines to read as a regular "neon crown".
 *  - The ray/curtain pattern is anchored to the ray's footprint on the middle of
 *    the shell, so integration through the volume softens the aurora without
 *    averaging its rays into a featureless band.
 *
 * Depth and compositing: the march starts at the outer-shell face and stops at
 * the near intersection with the inner base sphere (just above the cloud deck),
 * so the far side is cut off where the planet hides it while limb curtains
 * remain visible. The opaque globe still writes depth, clouds sit below the
 * base, and the layer draws after the atmosphere veil (`renderOrder` 6).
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
    float capLimit = uTopRadius * 0.82;
    if (pClosest.x * pClosest.x + pClosest.z * pClosest.z > capLimit * capLimit) discard;

    float steps = float(uSteps);
    float dt = (tEnd - tStart) / steps;
    // Midpoint sampling: at these step counts the density varies smoothly across
    // a step, and a fixed offset avoids the per-pixel salt-and-pepper that random
    // jitter leaves on thin curtain tops (Bloom would otherwise amplify it).
    float jitter = 0.5;

    float act = clamp(uActivity, 0.0, 1.0);
    float actGain = mix(0.72, 1.12, act);

    // --- Footprint reference direction ---------------------------------------
    // The line of sight cuts across many latitudes and longitudes while it
    // travels through the shell. If the ray/curtain pattern were evaluated only
    // at each sample, the integration would average it into a smooth neon blur.
    // Instead, the pattern is anchored to where the ray crosses the middle of
    // the auroral shell: it stays coherent along the line of sight, like a
    // curtain hanging at its footprint, while the volume supplies the soft
    // altitude falloff, folds and layered depth.
    float rRef = (uBaseRadius + uTopRadius) * 0.5;
    float cRef = dot(ro, ro) - rRef * rRef;
    float discRef = b * b - cRef;
    float tRef = discRef > 0.0 ? (-b - sqrt(discRef)) : tClosest;
    tRef = clamp(tRef, tStart, tEnd);
    vec3 refDir = normalize(ro + rd * tRef);

    float hemi = refDir.y >= 0.0 ? 1.0 : -1.0;
    float refPhi = atan(refDir.x, refDir.z); // 0 at magnetic midnight (+Z)
    float seed = hemi > 0.0 ? 0.0 : 1.73;

    float midnight = exp(-(refPhi * refPhi) / 1.25);
    float thetaCenter = 0.400 + 0.055 * act + (hemi < 0.0 ? 0.004 : 0.0)
                      + (0.020 + 0.055 * act) * midnight;

    // Slow meander of the whole oval. Value noise clusters near 0.5, so the
    // amplitude is deliberately generous: the oval should wander by a few
    // degrees rather than read as a ruler-drawn circle.
    float meanderA = ringNoise(refPhi, 2.0, uTime * 0.032, seed + 1.3) - 0.5;
    float meanderB = ringNoise(refPhi, 4.2, uTime * 0.036, seed + 2.7) - 0.5;
    thetaCenter += meanderA * 0.12 + meanderB * 0.045;

    // Broad travelling brightness sectors (substorm-like bundles).
    float patchV = smoothstep(0.22, 0.78, ringNoise(refPhi, 1.8, uTime * 0.018, seed + 14.0));
    float bright = 0.45 + 0.55 * patchV;

    // --- Coherent field-aligned rays -----------------------------------------
    // The ray field is evaluated once per footprint, then used at every step.
    // Because it is circularly periodic and advected in time, ray bundles form,
    // drift along the oval and dissolve while staying vertically coherent.
    float r1 = ringNoise(refPhi, 7.5, 0.110 + uTime * 0.062, seed + 21.0);
    float r2 = ringNoise(refPhi, 19.0, 0.370 - uTime * 0.045, seed + 22.0);
    float r3 = 0.5;
    if (uDetail > 0.01) {
      r3 = ringNoise(refPhi, 47.0, 0.810 + uTime * 0.058, seed + 23.0);
    }
    float rayField = (0.50 * r1 + 0.32 * r2 + 0.18 * uDetail * r3) / (0.82 + 0.18 * uDetail);
    // Value noise clusters around 0.5: map the full 0.25–0.75 band instead of a
    // narrow threshold so the rays stay graded and soft, never flat blocks.
    float rayShape = smoothstep(0.25, 0.75, rayField);

    // Slow groups of curtains appear and dissolve, so the oval breaks into soft
    // arc systems with gaps instead of one continuous luminous ring.
    float groupMask = smoothstep(0.22, 0.68, ringNoise(refPhi, 2.6, 0.30 + uTime * 0.022, seed + 31.0));
    float rayRise = smoothstep(0.06, 0.82, rayShape * (0.30 + 0.70 * groupMask));
    float redMask = 0.35 + 0.65 * smoothstep(0.08, 0.84, rayRise);
    // Faint rays die low while strong bundles rise into the red layer, giving
    // the top a ragged, breathing silhouette instead of a flat lid. The upper
    // bound stays below the shell edge and the fade is long, so high rays stay
    // soft instead of converging into antler-like spikes at magnetic midnight.
    float topLimit = mix(0.86, 0.95, rayRise);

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

      // Fold field: smooth undulations advected around the oval and sheared by
      // height. The sheets below are level sets of (theta - centre - fold), so
      // this is what makes them lean, ripple and overlap with altitude.
      float foldA = ringNoise(refPhi, 4.5, h * 0.24 + uTime * 0.044, seed + 5.0) - 0.5;
      float foldB = ringNoise(refPhi, 9.0, h * 0.46 - uTime * 0.060, seed + 9.0) - 0.5;
      float fold = 0.080 * foldA + 0.030 * foldB;
      float d = theta - thetaCenter - fold; // negative = poleward, positive = equatorward

      // Conservative band reject before the sheet envelopes are evaluated.
      if (d > 0.26 || d < -0.16) continue;

      float widthEq = 0.070 + 0.055 * act;
      float widthPole = 0.032 + 0.022 * act;
      float width = d > 0.0 ? widthEq : widthPole;
      float oval = exp(-(d * d) / (width * width));

      // Near the foot the curtain stays mostly continuous; higher up only the
      // stronger ray bundles remain. groupMask carves the slower gaps.
      float rayFloor = mix(0.16, 0.03, smoothstep(0.06, 0.55, h));
      // A whisper of fine shimmer: enough to feel alive up close without
      // ever strobing. Reduce Motion freezes uTime, so it disappears cleanly.
      float shimmer = 0.94 + 0.06 * sin(uTime * 1.35 + refPhi * 5.0 + rayField * 4.0);
      float ray = (rayFloor + (1.0 - rayFloor) * rayShape) * (0.16 + 0.84 * groupMask) * shimmer;

      // Two broad folded curtains: a narrower poleward sheet and a wider
      // equatorward one. Their soft Gaussian ridges are wide enough to sample
      // cleanly at every tier while their undulation gives folds and parallax.
      float sheetOffset = 0.030 * foldA + 0.012 * foldB;
      float s1 = exp(-pow((d + 0.006 + sheetOffset) / 0.024, 2.0));
      float s2 = exp(-pow((d - 0.048 - sheetOffset * 0.8) / 0.036, 2.0)) * 0.65;
      float sheets = (s1 + s2) * (0.62 + 0.38 * patchV);

      // Altitude envelope: soft foot and a ray-dependent ragged top. Density
      // reaches zero before the outer shell boundary, so no geometric rim shows.
      float vert = smoothstep(0.0, 0.065, h) * (1.0 - smoothstep(topLimit - 0.42, topLimit, h));
      float dens = (oval * 0.06 * (0.35 + 0.65 * groupMask) + sheets * ray) * bright * vert * night;

      if (dens > 0.0015) {
        // Emission by altitude: atomic oxygen green (557.7 nm) fills the lower
        // border, crimson 630 nm oxygen dominates the diffuse upper glow, and a
        // thin violet/blue fringe sits right at the foot.
        float green = exp(-pow((h - 0.26) / 0.20, 2.0)) * smoothstep(0.0, 0.055, h);
        float red = smoothstep(0.28, 0.58, h) * (1.0 - smoothstep(0.76, 1.0, h));
        float violet = exp(-h * 14.0);

        vec3 greenCol = mix(vec3(0.015, 0.80, 0.22), vec3(0.20, 1.00, 0.34), 0.30 + 0.50 * rayShape);
        vec3 redCol = mix(vec3(0.82, 0.035, 0.11), vec3(1.00, 0.11, 0.26), 0.32 + 0.48 * patchV);
        vec3 violetCol = vec3(0.22, 0.12, 1.00);

        vec3 emission = greenCol * green
                      + redCol * red * redMask * (0.28 + 0.38 * act + 0.20 * patchV)
                      + violetCol * violet * 0.26;
        emission *= actGain;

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

/** Steps and ray detail per quality tier. The shader's loop cap is 48. */
function qualitySettings(quality: QualityLevel): { steps: number; detail: number } {
  if (quality === 'low') return { steps: 18, detail: 0 }
  if (quality === 'medium') return { steps: 32, detail: 0.55 }
  if (quality === 'high') return { steps: 40, detail: 1 }
  return { steps: 48, detail: 1 }
}

/**
 * Overall HDR gain. Integration weights are `density × step length` in Earth
 * radii, so the gain is larger than the old surface shader's multiplier. The
 * shader's gentle self-absorption coefficient is the 2.2 in `exp(-wgt * 2.2)`.
 */
const AURORA_INTENSITY = 32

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

  // The cloud deck sits at `1.012 + peak`; the base clears it by another
  // 0.008R. The outer boundary (1.13 + peak) stays inside the outer haze shell
  // at `1.14 + peak`, and density fades to zero before reaching it.
  const baseRadius = 1.02 + terrainPeak
  const topRadius = 1.13 + terrainPeak

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        uniforms: {
          uTime: { value: 0 },
          uActivity: { value: activity },
          uIntensity: { value: AURORA_INTENSITY },
          uDetail: { value: 0.55 },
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
      renderOrder={6}
      frustumCulled={false}
    />
  )
}
