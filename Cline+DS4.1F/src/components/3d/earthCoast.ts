import { BufferGeometry, Float32BufferAttribute, Uint32BufferAttribute } from 'three'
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
 * It is deliberately a CPU pass over the existing `SphereGeometry`: the
 * elevation model is already on the CPU for the World-map label sampler, and
 * the result keeps the same UVs, normals and indexing the rest of the scene
 * expects.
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
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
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

  return { data, width, height, seaLevel, heightAt }
}

/**
 * Cuts a unit-sphere terrain geometry along the elevation model's sea-level
 * contour.
 *
 * `base` must be indexed and carry position/normal/uv. `uvOffsetU` is the same
 * longitude shift the surface shader adds; `field.seaLevel` is the same value
 * as `heightWaterAt` uses. The output is a new indexed geometry. Original land
 * vertices are copied unchanged, so their DEM heights stay exact.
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
  for (let i = 0; i < vertexCount; i += 1) {
    heights[i] = field.heightAt(uv.getX(i) + uvOffsetU, uv.getY(i))
  }

  const outPositions: number[] = []
  const outNormals: number[] = []
  const outUvs: number[] = []
  for (let i = 0; i < vertexCount; i += 1) {
    outPositions.push(position.getX(i), position.getY(i), position.getZ(i))
    outNormals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
    outUvs.push(uv.getX(i), uv.getY(i))
  }

  const outIndices: number[] = []
  const contourCache = new Map<string, number>()

  /** A contour point on an edge, shared by both polygons that use that edge. */
  const contourPoint = (a: number, b: number): number => {
    const low = Math.min(a, b)
    const high = Math.max(a, b)
    const key = `${low}:${high}`
    const cached = contourCache.get(key)
    if (cached !== undefined) return cached

    const ha = heights[a]
    const hb = heights[b]
    const delta = hb - ha
    if (Math.abs(delta) < 1e-8) return a
    const t = clamp((field.seaLevel - ha) / delta, 0, 1)
    // Snap to an existing vertex when the contour reaches it; this avoids
    // zero-area polygons and keeps the land/water share exact.
    if (t <= 1e-6) {
      contourCache.set(key, a)
      return a
    }
    if (t >= 1 - 1e-6) {
      contourCache.set(key, b)
      return b
    }

    const index = outPositions.length / 3
    const lerp = (x: number, y: number): number => x + (y - x) * t
    const px = lerp(position.getX(a), position.getX(b))
    const py = lerp(position.getY(a), position.getY(b))
    const pz = lerp(position.getZ(a), position.getZ(b))
    const nx = lerp(normal.getX(a), normal.getX(b))
    const ny = lerp(normal.getY(a), normal.getY(b))
    const nz = lerp(normal.getZ(a), normal.getZ(b))
    const nLength = Math.hypot(nx, ny, nz) || 1
    outPositions.push(px, py, pz)
    outNormals.push(nx / nLength, ny / nLength, nz / nLength)
    outUvs.push(lerp(uv.getX(a), uv.getX(b)), lerp(uv.getY(a), uv.getY(b)))
    contourCache.set(key, index)
    return index
  }

  const clip = (triangle: number[], inside: (index: number) => boolean): number[] => {
    const polygon: number[] = []
    for (let k = 0; k < triangle.length; k += 1) {
      const current = triangle[k]
      const next = triangle[(k + 1) % triangle.length]
      const currentInside = inside(current)
      const nextInside = inside(next)
      if (currentInside) polygon.push(current)
      if (currentInside !== nextInside) polygon.push(contourPoint(current, next))
    }
    // Remove repeated vertices (a contour point snapped to a corner, or a
    // polygon that lies wholly on the contour).
    const deduped: number[] = []
    for (const index of polygon) {
      if (deduped[deduped.length - 1] !== index) deduped.push(index)
    }
    if (deduped.length > 1 && deduped[0] === deduped[deduped.length - 1]) deduped.pop()
    return deduped
  }

  const emit = (polygon: number[]): void => {
    if (polygon.length < 3) return
    for (let i = 1; i < polygon.length - 1; i += 1) {
      outIndices.push(polygon[0], polygon[i], polygon[i + 1])
    }
  }

  const seaLevel = field.seaLevel
  for (let i = 0; i < sourceIndex.count; i += 3) {
    const a = sourceIndex.getX(i)
    const b = sourceIndex.getX(i + 1)
    const c = sourceIndex.getX(i + 2)
    const triangle = [a, b, c]
    // The land half-plane is strictly above sea level; the water half-plane is
    // at or below it. Both polygons share the contour points.
    emit(clip(triangle, (index) => heights[index] > seaLevel))
    emit(clip(triangle, (index) => heights[index] <= seaLevel))
  }

  if (outIndices.length === 0) return null
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(outPositions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(outNormals, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(outUvs, 2))
  geometry.setIndex(new Uint32BufferAttribute(outIndices, 1))
  geometry.computeBoundingSphere()
  return geometry
}
