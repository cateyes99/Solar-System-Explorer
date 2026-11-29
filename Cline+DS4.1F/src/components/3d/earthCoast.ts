import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Texture } from 'three'

/**
 * Builds Earth's coast-conforming surface mesh.
 *
 * The ordinary terrain sphere is a regular grid of triangles: a triangle can
 * join a high land vertex to a sea vertex, and the seaward part of it stands
 * above the water as a blade. Clipping those fragments in a shader removes the
 * blade but also opens the shell, because the terrain has no side wall and the
 * seafloor-only backing cannot close the vertical cut.
 *
 * This module cuts the geometry itself. Every triangle is classified against
 * the elevation model's sea-level texel and clipped into a land polygon and a
 * water polygon. The two polygons share the same contour points, so the land
 * edge and the seafloor edge are the same vertices at sea level: no blade, no
 * hole, and no separate backing. The original land vertices keep their exact
 * elevation data; only the new contour vertices are placed at sea level.
 *
 * The output is deliberately **non-indexed**. `SphereGeometry` carries a UV
 * seam at longitude 0 and duplicated pole vertices. Cutting an indexed seam
 * leaves a thin crack along the prime meridian. Welding positions for the
 * contour topology and emitting non-indexed corner vertices closes that crack,
 * while every original vertex keeps the UV the sphere gave it.
 *
 * A second coast-only concern is the 160× exaggeration: one 8-bit elevation
 * step at the waterline is kilometres of relief, so the first land vertex is a
 * cliff. `aTaper` is 1 for the interior and falls to 0 at the contour over a
 * narrow band; it spreads that first step into a slope without touching any
 * interior height. `aCoast` pins the contour vertices exactly to sea level.
 */

export interface HeightField {
  /** RGBA pixels as read back from the uploaded height map. */
  data: Uint8ClampedArray
  width: number
  height: number
  /** The map value that means sea level (already 0…1). */
  seaLevel: number
  /** Bilinear height at a map UV; `u` wraps, `v` clamps. */
  heightAt: (u: number, v: number) => number
  /** Approximate distance to the nearest water texel, in height-map texels. */
  coastDistanceAt: (u: number, v: number) => number
}

/** The coast-only taper width, in elevation-model texels. */
export const COAST_TAPER_TEXELS = 8

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / Math.max(edge1 - edge0, 1e-9), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * Reads the uploaded elevation texture back into a small CPU field. The
 * texture is a grayscale data map (no colour-space conversion), so the red
 * channel is the stored height. The readback follows the browser's `flipY`
 * upload: map v = 0 is the south edge of the image.
 */
export function createHeightField(texture: Texture, seaLevel: number): HeightField | null {
  if (typeof document === 'undefined') return null
  const image = texture.image as CanvasImageSource | undefined
  if (!image) return null
  const source = image as
    | { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
    | undefined
  const width = Math.max(1, source?.naturalWidth ?? source?.width ?? 2048)
  const height = Math.max(1, source?.naturalHeight ?? source?.height ?? 1024)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  let data: Uint8ClampedArray
  try {
    context.drawImage(image, 0, 0, width, height)
    data = context.getImageData(0, 0, width, height).data
  } catch {
    // A tainted or otherwise unreadable map is not worth failing the launch for:
    // the uncut sphere remains a usable fallback.
    return null
  }

  const heightAt = (u: number, v: number): number => {
    const su = ((u % 1) + 1) % 1
    const sv = clamp(v, 0, 1)
    // Match the GPU's bilinear sample of a flipY-uploaded texture.
    const x = su * width - 0.5
    const y = (1 - sv) * height - 0.5
    const x0 = Math.floor(x)
    const y0 = clamp(Math.floor(y), 0, height - 1)
    const fx = x - x0
    const fy = y - Math.floor(y)
    const y1 = clamp(y0 + 1, 0, height - 1)
    const at = (xx: number, yy: number): number => {
      const wx = ((xx % width) + width) % width
      return data[(yy * width + wx) * 4] / 255
    }
    const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx
    const bottom = at(x0, y1) * (1 - fx) + at(x0 + 1, y1) * fx
    return top * (1 - fy) + bottom * fy
  }

  // Distance to the nearest heightfield water texel. A two-pass chamfer on the
  // water mask is enough for the coastal taper; it never needs exact Euclidean
  // distance, only a monotone "how far inland" ramp.
  const INF = width + height
  const distance = new Float32Array(width * height)
  for (let i = 0; i < distance.length; i += 1) {
    distance[i] = data[i * 4] / 255 <= seaLevel ? 0 : INF
  }
  const at = (x: number, y: number): number =>
    distance[clamp(y, 0, height - 1) * width + ((x % width) + width) % width]
  const diagonal = Math.SQRT2
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x
      let best = distance[i]
      best = Math.min(best, at(x - 1, y) + 1)
      best = Math.min(best, at(x, y - 1) + 1)
      best = Math.min(best, at(x - 1, y - 1) + diagonal)
      best = Math.min(best, at(x + 1, y - 1) + diagonal)
      distance[i] = best
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const i = y * width + x
      let best = distance[i]
      best = Math.min(best, at(x + 1, y) + 1)
      best = Math.min(best, at(x, y + 1) + 1)
      best = Math.min(best, at(x + 1, y + 1) + diagonal)
      best = Math.min(best, at(x - 1, y + 1) + diagonal)
      distance[i] = best
    }
  }

  const coastDistanceAt = (u: number, v: number): number => {
    const su = ((u % 1) + 1) % 1
    const sv = clamp(v, 0, 1)
    const x = su * width - 0.5
    const y = (1 - sv) * height - 0.5
    const x0 = Math.floor(x)
    const y0 = clamp(Math.floor(y), 0, height - 1)
    const fx = x - x0
    const fy = y - Math.floor(y)
    const y1 = clamp(y0 + 1, 0, height - 1)
    const sample = (xx: number, yy: number): number =>
      distance[yy * width + ((xx % width) + width) % width]
    const top = sample(x0, y0) * (1 - fx) + sample(x0 + 1, y0) * fx
    const bottom = sample(x0, y1) * (1 - fx) + sample(x0 + 1, y1) * fx
    return top * (1 - fy) + bottom * fy
  }

  return { data, width, height, seaLevel, heightAt, coastDistanceAt }
}

interface PointData {
  position: [number, number, number]
  normal: [number, number, number]
  uv: [number, number]
  taper: number
  coast: number
}

/**
 * Cuts a unit-sphere terrain geometry along the elevation model's sea-level
 * contour.
 *
 * `base` must be indexed and carry position/normal/uv. `uvOffsetU` is the same
 * longitude shift the surface shader adds; `field.seaLevel` is the same value
 * as `heightWaterAt` uses. The output is non-indexed; original land vertices
 * keep their exact DEM heights, and the contour vertices are exactly at sea
 * level.
 */
export function buildCoastGeometry(
  base: BufferGeometry,
  field: HeightField,
  uvOffsetU: number,
): BufferGeometry | null {
  const position = base.getAttribute('position')
  const normal = base.getAttribute('normal')
  const uv = base.getAttribute('uv')
  const sourceIndex = base.getIndex()
  if (!position || !normal || !uv || !sourceIndex) return null

  const vertexCount = position.count
  const heights = new Float32Array(vertexCount)
  const basePoints: PointData[] = []
  for (let i = 0; i < vertexCount; i += 1) {
    heights[i] = field.heightAt(uv.getX(i) + uvOffsetU, uv.getY(i))
    basePoints.push({
      position: [position.getX(i), position.getY(i), position.getZ(i)],
      normal: [normal.getX(i), normal.getY(i), normal.getZ(i)],
      uv: [uv.getX(i), uv.getY(i)],
      taper: smoothstep(
        0,
        COAST_TAPER_TEXELS,
        field.coastDistanceAt(uv.getX(i) + uvOffsetU, uv.getY(i)),
      ),
      coast: 0,
    })
  }

  // Weld positions for the contour topology only. The base sphere duplicates
  // its seam and pole vertices for UVs; the cut must see one surface there or
  // it opens a crack at longitude 0.
  const weld = new Map<string, number>()
  const welded = new Int32Array(vertexCount)
  for (let i = 0; i < vertexCount; i += 1) {
    const p = basePoints[i].position
    const key = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)},${Math.round(p[2] * 1e5)}`
    const existing = weld.get(key)
    if (existing !== undefined) welded[i] = existing
    else {
      weld.set(key, i)
      welded[i] = i
    }
  }

  const contourPoints: PointData[] = []
  const contourCache = new Map<string, number>()

  /** A contour point on a welded edge, emitted with per-side corner data. */
  const contourPoint = (a: number, b: number): PointData => {
    const low = Math.min(welded[a], welded[b])
    const high = Math.max(welded[a], welded[b])
    const key = `${low}:${high}`
    const cached = contourCache.get(key)
    if (cached !== undefined) return contourPoints[cached]

    const ha = heights[a]
    const hb = heights[b]
    const delta = hb - ha
    const t =
      Math.abs(delta) < 1e-8
        ? 0
        : clamp((field.seaLevel - ha) / delta, 0, 1)
    const lerp = (x: number, y: number): number => x + (y - x) * t
    const nx = lerp(basePoints[a].normal[0], basePoints[b].normal[0])
    const ny = lerp(basePoints[a].normal[1], basePoints[b].normal[1])
    const nz = lerp(basePoints[a].normal[2], basePoints[b].normal[2])
    const nLength = Math.hypot(nx, ny, nz) || 1
    const point: PointData = {
      position: [
        lerp(basePoints[a].position[0], basePoints[b].position[0]),
        lerp(basePoints[a].position[1], basePoints[b].position[1]),
        lerp(basePoints[a].position[2], basePoints[b].position[2]),
      ],
      normal: [nx / nLength, ny / nLength, nz / nLength],
      uv: [
        lerp(basePoints[a].uv[0], basePoints[b].uv[0]),
        lerp(basePoints[a].uv[1], basePoints[b].uv[1]),
      ],
      taper: 0,
      coast: 1,
    }
    contourCache.set(key, contourPoints.length)
    contourPoints.push(point)
    return point
  }

  const outPositions: number[] = []
  const outNormals: number[] = []
  const outUvs: number[] = []
  const outTaper: number[] = []
  const outCoast: number[] = []

  const pushPoint = (point: PointData): void => {
    outPositions.push(...point.position)
    outNormals.push(...point.normal)
    outUvs.push(...point.uv)
    outTaper.push(point.taper)
    outCoast.push(point.coast)
  }

  const clip = (
    triangle: number[],
    points: PointData[],
    inside: (index: number) => boolean,
  ): PointData[] => {
    const polygon: PointData[] = []
    for (let k = 0; k < triangle.length; k += 1) {
      const current = triangle[k]
      const next = triangle[(k + 1) % triangle.length]
      const currentInside = inside(current)
      const nextInside = inside(next)
      if (currentInside) polygon.push(points[k])
      if (currentInside !== nextInside) polygon.push(contourPoint(current, next))
    }
    const deduped: PointData[] = []
    for (const point of polygon) {
      if (deduped[deduped.length - 1] !== point) deduped.push(point)
    }
    if (deduped.length > 1 && deduped[0] === deduped[deduped.length - 1]) deduped.pop()
    return deduped
  }

  const emit = (polygon: PointData[]): void => {
    if (polygon.length < 3) return
    for (let i = 1; i < polygon.length - 1; i += 1) {
      pushPoint(polygon[0])
      pushPoint(polygon[i])
      pushPoint(polygon[i + 1])
    }
  }

  const seaLevel = field.seaLevel
  for (let i = 0; i < sourceIndex.count; i += 3) {
    const a = sourceIndex.getX(i)
    const b = sourceIndex.getX(i + 1)
    const c = sourceIndex.getX(i + 2)
    const triangle = [a, b, c]
    const points = [basePoints[a], basePoints[b], basePoints[c]]
    // The land half-plane is strictly above sea level; the water half-plane is
    // at or below it. Both polygons use the same welded contour points.
    emit(clip(triangle, points, (index) => heights[index] > seaLevel))
    emit(clip(triangle, points, (index) => heights[index] <= seaLevel))
  }

  if (outPositions.length === 0) return null
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(outPositions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(outNormals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(outUvs, 2))
  geometry.setAttribute('aTaper', new Float32BufferAttribute(outTaper, 1))
  geometry.setAttribute('aCoast', new Float32BufferAttribute(outCoast, 1))
  geometry.computeBoundingSphere()
  return geometry
}
