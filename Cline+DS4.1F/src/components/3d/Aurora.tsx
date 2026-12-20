import { useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Quaternion,
  ShaderMaterial,
  Sphere,
  Vector3,
} from 'three'
import type { Group, Mesh } from 'three'
import type { QualityLevel } from '../../types'
import { smoothstep } from '../../utils/random'
import { auroraBasis, geomagneticNorthPoleLocal } from '../../utils/aurora'
import { SUN_POSITION } from './constants'

/**
 * Aurora Borealis and Aurora Australis for Solo Earth.
 *
 * The ovals are two pairs of shader-displaced ribbons in a geomagnetic frame:
 * the mesh's local +Y is Earth's geomagnetic dipole axis (tilted ~9.4° from the
 * spin axis) and local +Z is magnetic midnight. Every frame the layer is rotated
 * so +Z points away from the Sun, which makes the midnight bulge sun-synchronous
 * while the ovals stay centred on the tilted polar axis. The south ring is the
 * same shape mirrored across the equator, with its own noise seed so the two
 * hemispheres are conjugates rather than identical copies.
 *
 * Each hemisphere carries three ribbons:
 *  - kind 0: the discrete curtain — a tall sheet of field-aligned rays, green
 *    at its lower border and red/crimson toward its diffuse top;
 *  - kind 1: a broad, low diffuse band that gives the oval its body and a soft
 *    halo even where bloom is unavailable (low quality / reduced motion);
 *  - kind 2: a thinner, dimmer poleward arc for the layered look of an active
 *    oval.
 *
 * The layer sits in the transparent pass after the atmosphere veil
 * (`renderOrder` 6), is double-sided so it survives close zoom, and does not
 * write depth. The opaque globe still hides the far-side arcs, while the parts
 * rising over the limb stay visible. Emission is gated by the solar elevation
 * of each curtain's footprint, so the ovals are only seen on the night side.
 */

const VERTEX_SHADER = /* glsl */ `
  attribute float aPhi;
  attribute float aLevel;
  attribute float aKind;
  attribute float aHemi;

  uniform float uTime;
  uniform float uActivity;
  uniform float uBaseRadius;
  uniform float uTopRadius;

  varying vec3 vFootDir;
  varying float vPhi;
  varying float vLevel;
  varying float vKind;
  varying float vSeed;
  varying float vHemi;

  const float PI = 3.141592653589793;

  vec3 ovalDirection(float phi, float theta, float hemi) {
    float s = sin(theta);
    return vec3(sin(phi) * s, hemi * cos(theta), cos(phi) * s);
  }

  void main() {
    float phi = aPhi * 2.0 * PI;
    // atan(sin, cos) wraps the angle to (-pi, pi] so midnight (phi = 0) and the
    // wrap at 2*pi produce one seamless bulge.
    float wrapped = atan(sin(phi), cos(phi));
    float hemi = aHemi >= 0.0 ? 1.0 : -1.0;
    float seed = hemi > 0.0 ? 0.0 : 2.37;
    float kind = aKind;
    float level = aLevel;
    float activity = clamp(uActivity, 0.0, 1.0);
    float t = uTime;

    // Long, slow waves fold the centreline; integer frequencies keep the seam
    // at phi = 0/2pi invisible.
    float fold = 0.55 * sin(phi * 3.0 + seed + t * 0.045)
               + 0.30 * sin(phi * 5.0 - seed * 1.7 - t * 0.030)
               + 0.15 * sin(phi * 8.0 + seed * 2.3 + t * 0.020);
    float midnight = exp(-wrapped * wrapped / 1.15);

    // Ring centre: a quiet oval around 66° geomagnetic latitude that swells
    // toward the equator at midnight and with rising activity (to about 60–62°
    // at the default setting).
    float baseTheta = 0.400 + 0.055 * activity + (hemi < 0.0 ? 0.004 : 0.0);
    float bulge = (0.020 + 0.055 * activity) * midnight;
    float thetaCenter = baseTheta + bulge + 0.012 * fold * (0.55 + 0.65 * activity);

    float theta = thetaCenter;
    float azimuth = phi;
    float radius = uBaseRadius;

    if (kind < 0.5) {
      // Discrete curtain. The sheet leans poleward with height and shears along
      // its azimuth, so rays are bent rather than ruler-straight.
      float ripple = 0.007 * sin(phi * 4.0 + seed + t * 0.06)
                   + 0.004 * sin(phi * 9.0 - seed - t * 0.09);
      // The top of the curtain swings across latitude as it rises: that is what
      // turns a single sheet into overlapping folds when seen from orbit.
      theta = thetaCenter + ripple - level * 0.014
            + (level - 0.22) * 0.055 * sin(phi * 2.0 + seed * 1.7 + t * 0.028)
            + (level - 0.22) * 0.022 * sin(phi * 5.0 - seed * 0.9 + t * 0.021);
      azimuth = phi + (level - 0.25) * (
        0.10 * sin(phi * 2.0 + seed * 2.1 + t * 0.025)
        + 0.04 * sin(phi * 4.0 - seed * 0.7 + t * 0.030)
      );
      // Ray heights vary along the oval, so the top is an irregular fringe of
      // rays rather than a smooth neon rim.
      float heightMod = 0.62 + 0.38 * (0.55 + 0.45 * sin(phi * 7.0 + seed + t * 0.035)
                                                 * sin(phi * 3.0 - seed * 0.7 - t * 0.026));
      heightMod *= 0.91 + 0.09 * sin(phi * 17.0 + seed * 2.3 + t * 0.05)
                                   * sin(phi * 5.0 - seed + t * 0.03);
      radius = mix(uBaseRadius, uTopRadius, pow(level, 0.94) * heightMod);
    } else if (kind < 1.5) {
      // Diffuse band: level runs across the band rather than up the curtain.
      float across = level * 2.0 - 1.0;
      // The diffuse oval has a long equatorward tail and a much shorter poleward
      // edge, so the glow spreads down toward the auroral zone rather than
      // looking like a symmetric painted stripe.
      float halfWidth = across > 0.0
        ? 0.095 + 0.095 * activity
        : 0.045 + 0.035 * activity;
      theta = thetaCenter + 0.020 + across * halfWidth
            + 0.003 * sin(phi * 4.0 + seed + t * 0.035) * across;
      radius = uBaseRadius + (uTopRadius - uBaseRadius) * 0.16 * (1.0 - 0.45 * abs(across));
    } else {
      // Thin poleward arc, a little shorter than the main curtain.
      float arcShift = 0.072 + 0.030 * activity;
      float ripple = 0.008 * sin(phi * 4.0 - seed * 1.3 + t * 0.05)
                   + 0.004 * sin(phi * 9.0 + seed + t * 0.09);
      theta = thetaCenter - arcShift + ripple - level * 0.010
            + (level - 0.2) * 0.030 * sin(phi * 3.0 - seed * 1.1 + t * 0.024);
      azimuth = phi - 0.35 + (level - 0.2) * (
        0.13 * sin(phi * 3.0 + seed * 1.4 - t * 0.020)
        + 0.05 * sin(phi * 7.0 + seed + t * 0.035)
      );
      float arcHeight = 0.52 + 0.48 * (0.55 + 0.45 * sin(phi * 5.0 - seed * 1.2 + t * 0.028)
                                                   * sin(phi * 2.0 + seed * 0.6 + t * 0.021));
      radius = mix(
        uBaseRadius + (uTopRadius - uBaseRadius) * 0.03,
        uBaseRadius + (uTopRadius - uBaseRadius) * 0.62,
        pow(level, 0.95) * arcHeight
      );
    }

    vec3 direction = ovalDirection(azimuth, theta, hemi);
    // The footprint on the mean sphere drives the day/night fade. Using the
    // footprint, not the elevated vertex, lets a whole curtain fade together.
    vec3 footprint = ovalDirection(
      phi,
      thetaCenter + ((kind > 0.5 && kind < 1.5) ? 0.030 : 0.0),
      hemi
    );

    vFootDir = footprint;
    vPhi = azimuth;
    vLevel = level;
    vKind = kind;
    vSeed = seed + (hemi > 0.0 ? 0.0 : 1.31);
    vHemi = hemi;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(direction * radius, 1.0);
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uActivity;
  uniform float uIntensity;
  uniform float uDetail;
  uniform float uVisibility;
  uniform vec3 uSunDir;

  varying vec3 vFootDir;
  varying float vPhi;
  varying float vLevel;
  varying float vKind;
  varying float vSeed;
  varying float vHemi;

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
   * Noise sampled on a circle of radius freq, parameterised by the oval's
   * azimuth. It is periodic in phi (no seam) and its cells get finer as freq
   * rises: 3.8 gives ~15° of oval per feature, 18 gives ray bundles a few
   * degrees across, and 97 gives the fine filaments visible in a close-up.
   */
  float ringNoise(float phi, float freq, float z, float seed) {
    float a = phi + seed;
    return noise3(vec3(cos(a) * freq, sin(a) * freq, z));
  }

  void main() {
    float night = smoothstep(0.06, -0.16, dot(normalize(vFootDir), uSunDir));
    if (night <= 0.0001 || uVisibility <= 0.0001) discard;

    float activity = clamp(uActivity, 0.0, 1.0);
    float level = clamp(vLevel, 0.0, 1.0);
    float t = uTime;
    float activityGain = mix(0.75, 1.10, activity);

    vec3 color = vec3(0.0);
    float alpha = 0.0;

    if (vKind > 0.5 && vKind < 1.5) {
      // ------------------------------------------------------ diffuse band
      // This is the aurora's body: a broad, soft, emerald glow that gives the
      // oval width before any discrete curtains are layered on top.
      float across = level * 2.0 - 1.0;
      float edge = pow(max(1.0 - across * across, 0.0), 1.3);
      float phi = vPhi + vSeed * 0.61 + t * 0.006;

      float n1 = ringNoise(phi, 4.2, 0.33 + t * 0.018, vSeed + 1.1);
      float n2 = ringNoise(phi, 11.0, 0.81 - t * 0.013, vSeed + 3.8);
      float n3 = ringNoise(phi, 25.0, 0.52 + t * 0.021, vSeed + 7.2);
      float glow = 0.50 * n1 + 0.32 * n2 + 0.18 * n3;
      float patches = smoothstep(0.30, 0.68, glow);

      vec3 coolGreen = vec3(0.015, 0.32, 0.17);
      vec3 hotGreen = vec3(0.045, 0.86, 0.28);
      color = mix(coolGreen, hotGreen, smoothstep(0.30, 0.74, patches));
      // A faint violet breath in the core adds depth without turning it blue.
      color += vec3(0.14, 0.08, 0.58) * 0.07 * (1.0 - smoothstep(0.0, 0.46, abs(across)));

      alpha = edge * (0.07 + 0.40 * patches) * (0.68 + 0.32 * activity) * night * uVisibility;
    } else {
      // -------------------------------------------------- discrete curtains
      float isArc = step(1.5, vKind);
      float seed = vSeed + isArc * 8.3 + (vHemi < 0.0 ? 1.9 : 0.0) + 2.7;
      float drift = 0.010 + 0.004 * isArc;
      float phi = vPhi + seed * 0.37 + t * drift;

      // Shearing the noise coordinates with height bends the rays, so the
      // curtain looks like folded drapery instead of a barcode.
      float shear = (level - 0.25) * (
        0.11 * sin(vPhi * 2.0 + seed * 1.9 + t * 0.022)
        + 0.04 * sin(vPhi * 5.0 - seed * 0.8 + t * 0.036)
      );
      float p = phi + shear;
      float z = level * 1.15 + t * 0.065;

      float broad = 0.62 * ringNoise(phi + t * 0.004, 3.8, z * 0.30, seed + 1.7)
                  + 0.38 * ringNoise(phi, 7.5, z * 0.34 + 3.1, seed + 2.3);

      // Low frequency along the oval, barely changing with height: this is what
      // stretches the emission into vertical rays. The highest rate is kept
      // modest (and scaled by quality): a curtain should read as draped cloth
      // with striations, not as a row of separate pickets.
      float r1 = ringNoise(p, 18.0, z, seed + 4.2);
      float r2 = ringNoise(p, 45.0, z * 1.25 + 7.3, seed + 8.1);
      float r3 = ringNoise(p, 97.0, z * 1.45 + 1.9, seed + 12.7);
      float rays = (0.48 * r1 + 0.32 * r2 + 0.20 * uDetail * r3) / (0.80 + 0.20 * uDetail);

      // Only a whisper of shimmer: broad motion carries the living feel, while
      // a fast strobing curtain would read as a light show.
      float shimmer = 0.94 + 0.06 * sin(t * 1.1 + p * 3.0 + broad * 5.0);
      float threshold = mix(0.44, 0.35, activity) + isArc * 0.010;
      float rayShape = smoothstep(threshold, threshold + 0.25, rays);
      float redRayShape = smoothstep(threshold + 0.035, threshold + 0.28, rays);
      float broadShape = smoothstep(0.25, 0.72, broad);
      // Near the base the sheet is still mostly continuous; toward the top,
      // only the brighter ray bundles survive, so the curtain breaks into
      // separate rising streamers and the red fringe becomes patchy.
      float rayFloor = mix(0.48, 0.07, smoothstep(0.08, 0.68, level));
      float streamer = (rayFloor + (1.0 - rayFloor) * rayShape) * (0.22 + 0.78 * broadShape) * shimmer;
      float redStreamer = (0.24 + 0.76 * redRayShape) * (0.25 + 0.75 * broadShape) * shimmer;

      // Vertical structure: a soft edge at the base, bright oxygen-green lower
      // border, a crimson-red upper glow, and a violet fringe right at the foot.
      float edge = smoothstep(0.0, 0.085, level) * (1.0 - smoothstep(0.80, 1.0, level));
      float greenBand = smoothstep(0.0, 0.10, level) * (1.0 - smoothstep(0.34, 0.64, level));
      float redBand = smoothstep(0.28, 0.60, level) * (1.0 - smoothstep(0.64, 1.0, level));
      float violetBand = 1.0 - smoothstep(0.0, 0.13, level);

      float topNoise = ringNoise(p, 9.0, level * 1.8 + t * 0.03, seed + 5.0);
      redBand *= 0.50 + 0.65 * smoothstep(0.30, 0.70, topNoise);

      vec3 greenCol = mix(vec3(0.012, 0.74, 0.19), vec3(0.20, 1.00, 0.33), 0.35 + 0.35 * broadShape);
      vec3 redCol = mix(vec3(0.84, 0.03, 0.11), vec3(1.00, 0.11, 0.25), 0.35 + 0.45 * topNoise);
      vec3 violetCol = vec3(0.22, 0.13, 1.00);

      vec3 greenPart = greenCol * greenBand * (0.88 + 0.16 * broadShape)
                     + violetCol * violetBand * (0.28 + 0.20 * (1.0 - greenBand));
      vec3 redPart = redCol * redBand * (0.34 + 0.42 * activity + 0.24 * broadShape);
      // Keep each layer's coverage in the colour (the material is additive, so
      // the final contribution is colour × alpha); green stays continuous while
      // the red top breaks into separate ray-tops.
      color = greenPart * streamer + redPart * redStreamer;
      color *= mix(1.0, 0.86, isArc);

      alpha = edge * night * uVisibility * activityGain * mix(1.0, 0.55, isArc);
    }

    gl_FragColor = vec4(color * uIntensity, clamp(alpha, 0.0, 1.0));
  }
`

interface RibbonLevels {
  curtain: number
  diffuse: number
  arc: number
}

function levelsForQuality(quality: QualityLevel): { segments: number; levels: RibbonLevels; detail: number } {
  if (quality === 'low') return { segments: 144, levels: { curtain: 7, diffuse: 4, arc: 5 }, detail: 0 }
  if (quality === 'medium') return { segments: 224, levels: { curtain: 10, diffuse: 5, arc: 7 }, detail: 0.65 }
  return { segments: 320, levels: { curtain: 12, diffuse: 6, arc: 8 }, detail: 1 }
}

/**
 * Builds six ribbon grids (three kinds × two hemispheres) in attribute space.
 * The vertex shader turns `(aPhi, aLevel, aKind, aHemi)` into real positions, so
 * the CPU never rebuilds geometry as the oval breathes. `position` is a
 * placeholder so three.js has a vertex count; frustum culling is disabled and a
 * bounding sphere is set explicitly because the real extent lives in the shader.
 */
function createAuroraGeometry(segments: number, levels: RibbonLevels): BufferGeometry {
  const positions: number[] = []
  const phis: number[] = []
  const heights: number[] = []
  const kinds: number[] = []
  const hemis: number[] = []
  const indices: number[] = []

  const strips: { kind: number; hemi: number; rows: number }[] = [
    { kind: 0, hemi: 1, rows: levels.curtain },
    { kind: 0, hemi: -1, rows: levels.curtain },
    { kind: 1, hemi: 1, rows: levels.diffuse },
    { kind: 1, hemi: -1, rows: levels.diffuse },
    { kind: 2, hemi: 1, rows: levels.arc },
    { kind: 2, hemi: -1, rows: levels.arc },
  ]

  for (const strip of strips) {
    const base = phis.length
    const rowCount = strip.rows + 1
    for (let i = 0; i <= segments; i += 1) {
      const u = i / segments
      for (let j = 0; j < rowCount; j += 1) {
        phis.push(u)
        heights.push(j / strip.rows)
        kinds.push(strip.kind)
        hemis.push(strip.hemi)
        positions.push(0, 0, 0)
      }
    }
    for (let i = 0; i < segments; i += 1) {
      for (let j = 0; j < strip.rows; j += 1) {
        const a = base + i * rowCount + j
        const b = a + 1
        const c = a + rowCount
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aPhi', new Float32BufferAttribute(phis, 1))
  geometry.setAttribute('aLevel', new Float32BufferAttribute(heights, 1))
  geometry.setAttribute('aKind', new Float32BufferAttribute(kinds, 1))
  geometry.setAttribute('aHemi', new Float32BufferAttribute(hemis, 1))
  geometry.setIndex(indices)
  geometry.boundingSphere = new Sphere(new Vector3(), 1.6)
  return geometry
}

/** Overall HDR gain. Kept near the bloom threshold; tuned against the haze. */
const AURORA_INTENSITY = 2.1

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
  const sunWorld = useRef(new Vector3())
  const sunLocal = useRef(new Vector3())
  const centre = useRef(new Vector3())
  const cameraWorld = useRef(new Vector3())
  const dipoleWorld = useRef(new Vector3())
  const basisQuat = useRef(new Quaternion())
  const inverseBasis = useRef(new Quaternion())
  const poleLocal = useMemo(() => geomagneticNorthPoleLocal(uvOffsetU), [uvOffsetU])

  const spec = useMemo(() => levelsForQuality(quality), [quality])
  const { detail } = spec
  const geometry = useMemo(() => createAuroraGeometry(spec.segments, spec.levels), [spec])
  useEffect(() => () => geometry.dispose(), [geometry])

  // The curtain stands above the cloud deck (`1.012 + peak`) and reaches into
  // the outer haze shell (`1.14 + peak`), so neither terrain nor clouds can
  // swallow it. The extra 0.008R clears the cloud surface with room to spare;
  // the 7.5%-of-radius curtain height is a little taller than the real ~100–400
  // km emission layer so it reads clearly above the already-lifted clouds.
  const baseRadius = 1.02 + terrainPeak
  const topRadius = 1.095 + terrainPeak

  const material = useMemo(() => {
    const instance = new ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uActivity: { value: activity },
        uIntensity: { value: AURORA_INTENSITY },
        uDetail: { value: detail },
        uVisibility: { value: 1 },
        uBaseRadius: { value: baseRadius },
        uTopRadius: { value: topRadius },
        uSunDir: { value: new Vector3(0, 0, -1) },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: DoubleSide, // the camera can zoom alongside or inside the curtain shell
    })
    // The uniforms are updated every frame below; only the compiled program is
    // held here, so changing activity or terrain relief never recompiles.
    return instance
  }, [detail])
  useEffect(() => () => material.dispose(), [material])

  useFrame((state, delta) => {
    const mesh = meshRef.current
    const spin = spinRef.current
    if (!mesh || !spin) return

    // Real seconds, not simulation time, so a paused Earth still has a living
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
    sunLocal.current
      .copy(sunWorld.current)
      .applyQuaternion(inverseBasis.current.copy(basis).invert())
      .normalize()

    const camera = state.camera
    camera.getWorldPosition(cameraWorld.current)
    const distance = cameraWorld.current.distanceTo(centre.current)
    const distanceInRadii = distance / Math.max(radius, 1e-4)
    // Fade before the camera reaches the top of the curtain shell: close-up
    // surface views can pass inside the shell even though they never enter the
    // globe, and a clipped additive sheet would flash across the screen.
    const cameraFade = smoothstep(topRadius + 0.015, topRadius + 0.12, distanceInRadii)
    // Match the globe's own LOD threshold (see Planet's detailRef): once Earth
    // is a speck, the aurora fades with it instead of sparkling.
    const apparentSize = (radius * 2) / Math.max(distance, 1e-4)
    const sizeFade = smoothstep(0.004, 0.014, apparentSize)

    const uniforms = material.uniforms
    uniforms.uTime.value = elapsed.current
    uniforms.uActivity.value = activity
    uniforms.uDetail.value = detail
    uniforms.uVisibility.value = cameraFade * sizeFade
    uniforms.uBaseRadius.value = baseRadius
    uniforms.uTopRadius.value = topRadius
    uniforms.uSunDir.value.copy(sunLocal.current)
  })

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      scale={radius}
      renderOrder={6}
      frustumCulled={false}
    />
  )
}
