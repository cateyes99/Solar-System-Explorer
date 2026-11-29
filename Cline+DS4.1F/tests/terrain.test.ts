import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * The Earth coast contract. Run with `npm test`.
 *
 * Node cannot execute the GLSL or build a WebGL geometry, so these are
 * source-level checks of the shared chunks and the CPU coast builder. They pin
 * the properties the fix depends on:
 *
 *  1. the land displacement still uses `height × scale + bias`, with only the
 *     narrow coast band tapered and the contour pinned to sea level;
 *  2. the height map defines the coastline; the day-map colour only excludes ice;
 *  3. the surface uses a coast-conforming mesh, not a fragment clip or backing;
 *  4. the ocean covers the heightfield water while leaving the ice out.
 */

const source = readFileSync(new URL('../src/components/3d/terrain.ts', import.meta.url), 'utf8')
const waterSource = readFileSync(new URL('../src/components/3d/water.ts', import.meta.url), 'utf8')
const coastSource = readFileSync(new URL('../src/components/3d/earthCoast.ts', import.meta.url), 'utf8')

function shaderChunk(name: string): string {
  const match = source.match(new RegExp(`export const ${name} = /\\* glsl \\*/ \`([\\s\\S]*?)\``))
  assert.ok(match, `${name} is an exported GLSL template`)
  return match[1]
}

test('the land displacement keeps the original height formula and tapers only the coast', () => {
  const displacement = shaderChunk('TERRAIN_VERTEX_DISPLACE')
  assert.match(displacement, /terrainHeight \* uTerrainScale \+ uTerrainBias/)
  // The coast mesh's own attributes spread the first waterline step and pin the
  // contour to sea level; interior vertices carry aTaper = 1.
  assert.match(displacement, /aTaper/)
  assert.match(displacement, /aCoast/)
  assert.doesNotMatch(displacement, /terrainHeightAt/)
  assert.doesNotMatch(displacement, /uTerrainCoastTaper/)
  assert.doesNotMatch(displacement, /smoothstep\(0\.5, 1\.0/)
  // No backing define: the coast geometry is the only surface.
  assert.doesNotMatch(displacement, /SEAFLOOR_BACKING/)
})

test('the height map defines the coastline; the day-map colour excludes ice', () => {
  const coast = shaderChunk('COAST_WATER_GLSL')
  assert.match(coast, /uTerrainMap/)
  assert.match(coast, /uSeaLevelTexel/)
  assert.match(coast, /uCoastBandTexels/)
  assert.match(coast, /dayIceAt\(vec3 dayColor\)/)
  assert.doesNotMatch(coast, /uWaterMask/)

  const sink = shaderChunk('SEAFLOOR_VERTEX_DISPLACE')
  assert.match(sink, /heightWaterAt\(seaUv\)/)
  assert.match(sink, /texture2D\(uWaterMask, seaUv\)\.r/)
  assert.match(sink, /float water = heightWater \* dayWater;/)

  const reveal = shaderChunk('SEAFLOOR_FRAGMENT_PARS')
  assert.match(reveal, /float water = heightWater \* \(1\.0 - ice\);/)
  assert.match(reveal, /float seafloorReveal\(vec2 seaUv, float ice\)/)
})

test('zero-depth water never gets the seafloor shelf ramp', () => {
  const reveal = shaderChunk('SEAFLOOR_FRAGMENT_PARS')
  // Real bathymetry alone may paint the shallow ramp. Water over a flat
  // sea-level floor (the old beach strip, low inland lakes and rivers) must not:
  // that is what turned every lake and shallow edge into a pale mass.
  assert.match(reveal, /float shelf = seafloorShelf\(seaUv\);/)
  assert.doesNotMatch(reveal, /max\(seafloorShelf\(seaUv\),\s*water\)/)
})

test('the old fragment clip and seafloor backing are gone', () => {
  assert.doesNotMatch(source, /SEAFLOOR_COAST_CLIP/)
  assert.doesNotMatch(source, /SEAFLOOR_BACKING/)
  assert.doesNotMatch(source, /uLayeredWater/)
  assert.doesNotMatch(source, /vSurfaceRadius/)
})

test('the coast builder cuts every triangle at the sea-level contour', () => {
  assert.match(coastSource, /heights\[index\] > seaLevel/)
  assert.match(coastSource, /heights\[index\] <= seaLevel/)
  assert.match(coastSource, /const contourPoint = \(a: number, b: number\)/)
  assert.match(coastSource, /field\.seaLevel/)
  assert.match(coastSource, /new Float32BufferAttribute\(outPositions, 3\)/)
  // Original land vertices are copied, not recomputed or averaged.
  assert.match(coastSource, /position: \[position\.getX\(i\)/)
})

test('the ocean layer covers heightfield water and leaves the ice out', () => {
  assert.match(waterSource, /\$\{COAST_WATER_PARS\}/)
  assert.match(waterSource, /\$\{COAST_WATER_GLSL\}/)
  assert.match(waterSource, /float ice = dayIceAt\(diffuseColor\.rgb\);/)
  assert.match(waterSource, /float coastWater = heightWaterAt\(seaUv\) \* \(1\.0 - ice\);/)
  assert.match(waterSource, /diffuseColor\.a = coastWater \* uWaterAlpha;/)
})

test('the shared coast uniforms are declared exactly once per chunk', () => {
  const coast = shaderChunk('COAST_WATER_PARS')
  for (const uniform of ['uTerrainMap', 'uSeaLevelTexel', 'uTerrainTexel', 'uCoastBandTexels']) {
    assert.equal(
      coast.match(new RegExp(`uniform (?:sampler2D|float|vec2) ${uniform};`, 'g'))?.length,
      1,
    )
  }
})
