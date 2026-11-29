import test from 'node:test'
import assert from 'node:assert/strict'
import { SphereGeometry } from 'three'
import { buildCoastGeometry, type HeightField } from '../src/components/3d/earthCoast.ts'

/**
 * The coast builder splits a sphere triangle at the heightfield's sea-level
 * contour. Run with `npm test`.
 *
 * A synthetic height field rising with longitude gives a clean meridian coast;
 * the important guarantees are that no output triangle contains both land and
 * water vertices, and that the non-indexed welded geometry has no boundary
 * edges at the UV seam or poles.
 */
function fieldFor(seaLevel: number): HeightField {
  return {
    data: new Uint8ClampedArray(0),
    width: 1,
    height: 1,
    seaLevel,
    heightAt: (u) => u,
    coastDistanceAt: () => 100,
  }
}

test('the coast builder never emits a triangle that crosses the shoreline', () => {
  const seaLevel = 0.5
  const field = fieldFor(seaLevel)
  const base = new SphereGeometry(1, 16, 8)
  const built = buildCoastGeometry(base, field, 0)
  assert.ok(built, 'the builder returns a geometry')

  const uv = built.getAttribute('uv')
  const position = built.getAttribute('position')
  assert.ok(uv, 'the coast geometry has UVs')
  assert.equal(built.getIndex(), null, 'the coast geometry is non-indexed')

  for (let i = 0; i < position.count; i += 3) {
    const heights: number[] = [0, 1, 2].map((offset): number =>
      field.heightAt(uv.getX(i + offset), uv.getY(i + offset)),
    )
    const hasLand = heights.some((height: number) => height > seaLevel + 1e-4)
    const hasWater = heights.some((height: number) => height < seaLevel - 1e-4)
    assert.ok(!(hasLand && hasWater), `triangle ${i / 3} still crosses the shore`)
  }
})

test('the coast geometry closes the UV seam and the poles', () => {
  const field = fieldFor(0.5)
  const base = new SphereGeometry(1, 24, 12)
  const built = buildCoastGeometry(base, field, 0)
  assert.ok(built)
  const position = built.getAttribute('position')
  assert.ok(position)
  const key = (index: number): string =>
    [
      Math.round(position.getX(index) * 1e4) + 0,
      Math.round(position.getY(index) * 1e4) + 0,
      Math.round(position.getZ(index) * 1e4) + 0,
    ].join(',')
  const counts = new Map<string, number>()
  for (let i = 0; i < position.count; i += 3) {
    const vertices = [key(i), key(i + 1), key(i + 2)]
    for (let k = 0; k < 3; k += 1) {
      const a = vertices[k]
      const b = vertices[(k + 1) % 3]
      const edge = a < b ? `${a}|${b}` : `${b}|${a}`
      counts.set(edge, (counts.get(edge) ?? 0) + 1)
    }
  }
  const boundary = [...counts.values()].filter((count) => count === 1)
  assert.equal(boundary.length, 0, 'the coast geometry has open boundary edges')
})

test('the coast builder preserves the original interior vertices and tapers the shore', () => {
  const seaLevel = 0.5
  const field = fieldFor(seaLevel)
  const base = new SphereGeometry(1, 8, 4)
  const built = buildCoastGeometry(base, field, 0)
  assert.ok(built)
  const basePosition = base.getAttribute('position')
  const position = built.getAttribute('position')
  const taper = built.getAttribute('aTaper')
  const coast = built.getAttribute('aCoast')
  assert.ok(taper)
  assert.ok(coast)
  // Find a base land vertex and confirm its exact position is present as an
  // interior, non-coast point with the full taper.
  let found = false
  for (let i = 0; i < basePosition.count && !found; i += 1) {
    const x = basePosition.getX(i)
    const y = basePosition.getY(i)
    const z = basePosition.getZ(i)
    const height = field.heightAt(
      (Math.atan2(z, -x) + Math.PI) / (2 * Math.PI),
      1 - Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI,
    )
    if (height < 0.6) continue
    for (let v = 0; v < position.count; v += 1) {
      if (
        Math.abs(position.getX(v) - x) < 1e-6 &&
        Math.abs(position.getY(v) - y) < 1e-6 &&
        Math.abs(position.getZ(v) - z) < 1e-6
      ) {
        assert.equal(coast.getX(v), 0)
        assert.equal(taper.getX(v), 1)
        found = true
        break
      }
    }
  }
  assert.ok(found, 'an interior land vertex is preserved')
})
