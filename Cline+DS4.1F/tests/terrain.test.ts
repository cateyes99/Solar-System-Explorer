import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

/**
 * The Earth coast contract. Run with `npm test`.
 *
 * Node cannot execute the GLSL, so these are source-level checks of the shared
 * chunks. They pin the three properties the fix depends on:
 *
 *  1. the land displacement is still the raw `height × scale + bias` (no
 *     averaging or taper of the elevation data);
 *  2. the height map is the coastline authority; the day-map mask is kept only
 *     to exclude sea ice, which sits at sea level in the elevation model;
 *  3. the Volumetric clip removes only heightfield-water fragments and always
 *     has a complete seafloor backing.
 */

const source = readFileSync(new URL('../src/components/3d/terrain.ts', import.meta.url), 'utf8')
const waterSource = readFileSync(new URL('../src/components/3d/water.ts', import.meta.url), 'utf8')

function shaderChunk(name: string): string {
  const match = source.match(new RegExp(`export const ${name} = /\\* glsl \\*/ \`([\\s\\S]*?)\``))
  assert.ok(match, `${name} is an exported GLSL template`)
  return match[1]
}

test('the land displacement keeps the original height data untouched', () => {
  const displacement = shaderChunk('TERRAIN_VERTEX_DISPLACE')
  assert.match(displacement, /terrainHeight \* uTerrainScale \+ uTerrainBias/)
  // None of the old band-limit/taper work may reappear: the fix must not alter
  // the elevation values it renders.
  assert.doesNotMatch(displacement, /terrainHeightAt/)
  assert.doesNotMatch(displacement, /uTerrainCoastTaper/)
  assert.doesNotMatch(displacement, /smoothstep\(0\.5, 1\.0/)
})

test('the height map defines the coastline; the day-map mask excludes ice', () => {
  const coast = shaderChunk('COAST_WATER_GLSL')
  assert.match(coast, /uTerrainMap/)
  assert.match(coast, /uSeaLevelTexel/)
  assert.match(coast, /uCoastBandTexels/)
  assert.doesNotMatch(coast, /uWaterMask/)
  const pars = shaderChunk('COAST_WATER_PARS')
  assert.match(pars, /uniform vec2 uTerrainTexel;/)

  const sink = shaderChunk('SEAFLOOR_VERTEX_DISPLACE')
  assert.match(sink, /heightWaterAt\(seaUv\)/)
  // The day-map mask still excludes the ice, which the heightfield cannot tell
  // from open water because it sits exactly at sea level.
  assert.match(sink, /texture2D\(uWaterMask, seaUv\)\.r/)
  assert.match(sink, /float water = heightWater \* dayWater;/)

  const reveal = shaderChunk('SEAFLOOR_FRAGMENT_PARS')
  assert.match(reveal, /float heightWater = heightWaterAt\(seaUv\);/)
  assert.match(reveal, /float water = heightWater \* dayWater;/)
})

test('the volumetric clip removes only heightfield-water fragments', () => {
  const clip = shaderChunk('SEAFLOOR_COAST_CLIP')
  assert.match(clip, /#ifndef SEAFLOOR_BACKING/)
  assert.match(clip, /uLayeredWater > 0\.5/)
  assert.match(clip, /uBathyEnabled > 0\.5/)
  // Mean sea level, not the live/dropped water radius: exposed seafloor and sea
  // ice can be above the dropped water but must not be clipped.
  assert.match(clip, /vSurfaceRadius > 1\.000001/)
  assert.match(clip, /heightWaterAt\(seaUv\) > 0\.5/)
  assert.match(clip, /discard/)
})

test('the backing is a complete seafloor shell, not a sea-level patch', () => {
  const land = shaderChunk('TERRAIN_VERTEX_DISPLACE')
  assert.match(land, /#ifndef SEAFLOOR_BACKING/)

  const sink = shaderChunk('SEAFLOOR_VERTEX_DISPLACE')
  assert.match(sink, /#ifdef SEAFLOOR_BACKING/)
  assert.match(sink, /transformed \*= 0\.99998/)
  assert.match(sink, /vSurfaceRadius = length\(transformed\)/)

  const clip = shaderChunk('SEAFLOOR_COAST_CLIP')
  assert.match(clip, /#ifndef SEAFLOOR_BACKING/)
})

test('the ocean layer uses the shared heightfield waterline', () => {
  assert.match(waterSource, /\$\{COAST_WATER_PARS\}/)
  assert.match(waterSource, /\$\{COAST_WATER_GLSL\}/)
  assert.match(waterSource, /float coastWater = heightWaterAt\(seaUv\) \* waterMask;/)
  assert.match(waterSource, /if \(coastWater \* uWaterAlpha < 0\.004\) discard;/)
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
