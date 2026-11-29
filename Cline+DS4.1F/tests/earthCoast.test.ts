import test from 'node:test'
import assert from 'node:assert/strict'
import { SphereGeometry } from 'three'
import { buildCoastGeometry, type HeightField } from '../src/components/3d/earthCoast.ts'

/**
 * The coast builder splits a sphere triangle at the heightfield's sea-level
 * contour. Run with `npm test`.
 *
 * A synthetic height field rising with longitude gives a clean meridian coast;
 * the important guarantee is that no output triangle contains both land and
 * water vertices, which is what would let a triangle bridge the coast again.
 */
test('the coast builder never emits a triangle that crosses the shoreline', () => {
  const seaLevel = 0.5
  const field: HeightField = {
    data: new Uint8ClampedArray(0),
    width: 1,
    height: 1,
    seaLevel,
    heightAt: (u) => u,
  }
  const base = new SphereGeometry(1, 16, 8)
  const built = buildCoastGeometry(base, field, 0)
  assert.ok(built, 'the builder returns a geometry')

  const uv = built.getAttribute('uv')
  const index = built.getIndex()
  assert.ok(uv, 'the coast geometry has UVs')
  assert.ok(index, 'the coast geometry is indexed')

  for (let i = 0; i < index.count; i += 3) {
    const heights: number[] = [0, 1, 2].map((offset): number => {
      const vertex: number = index.getX(i + offset)
      return field.heightAt(uv.getX(vertex), uv.getY(vertex))
    })
    const hasLand = heights.some((height: number) => height > seaLevel + 1e-4)
    const hasWater = heights.some((height: number) => height < seaLevel - 1e-4)
    assert.ok(!(hasLand && hasWater), `triangle ${i / 3} still crosses the shore`)
  }
})

test('the coast builder keeps the original vertices and their heights', () => {
  const seaLevel = 0.5
  const field: HeightField = {
    data: new Uint8ClampedArray(0),
    width: 1,
    height: 1,
    seaLevel,
    heightAt: (u) => u,
  }
  const base = new SphereGeometry(1, 8, 4)
  const built = buildCoastGeometry(base, field, 0)
  assert.ok(built)
  const basePosition = base.getAttribute('position')
  const position = built.getAttribute('position')
  for (let i = 0; i < basePosition.count; i += 1) {
    assert.equal(position.getX(i), basePosition.getX(i))
    assert.equal(position.getY(i), basePosition.getY(i))
    assert.equal(position.getZ(i), basePosition.getZ(i))
  }
})
