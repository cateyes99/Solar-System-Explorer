# Solar System Explorer

An immersive, interactive **3D Solar System** for curious children and the grown-ups who get
dragged into it. Built with React, TypeScript, Three.js and react-three-fiber — every world is
textured with **real, NASA-derived map data** (Blue Marble for Earth, MESSENGER for Mercury,
Cassini for Saturn and its rings, and so on), shipped inside the app so nothing is fetched while
it runs.

Built with AI coding agents: ***Cline*** with the free ***DeepSeek V4.1 Flash*** to begin with,
then ***OpenCode CLI V2*** with the free ***DeepSeek V4.1 Flash*** offered by ***Token Harbor***,
and finally ***OpenCode CLI V2*** with the free ***DeepSeek V4.1 Flash*** on ***Nvidia***.

> **Real spacing, honest sizes.** The app opens in **Real Distances** mode, where the planets sit at
> their true relative distances from the Sun — Mercury huddles close, Neptune stands alone in the
> dark — while planet sizes are compressed just enough to stay visible and clickable. Three other
> scale modes are one click away, and every figure in the information panels is rounded, real
> astronomy from NASA and IAU reference values.

---

## Quick start

```bash
npm install        # install dependencies
npm run dev        # start the dev server (http://localhost:5173)
npm run build      # type-check and build for production (output in dist/)
npm run preview    # serve the production build (http://localhost:4173)
npm run typecheck  # TypeScript only, no build
npm test           # run the unit tests (Node's built-in runner)
```

Node.js 20.19+ (or 22.12+) is required by Vite 8. The 3D scene needs **WebGL 2**; if it is
unavailable the app automatically switches to a polished 2D orrery with the same real data.

---

## What you can do

**Explore**

- Drag to orbit the camera, scroll or pinch to zoom, right-drag or two-finger drag to pan.
  The vertical rotation is unlimited: the view can tumble right over the top of the scene
  instead of stopping at the poles. Passing a pole rolls the horizon, so a **Free tumbling**
  switch in Settings can restore the old level-only behaviour.
- Hold `Alt` while clicking or dragging a world to keep the camera exactly where it is: the
  world is still selected, but it is not flown out to a framing distance — handy for staying
  on a close-up, and especially on Earth in Solo Earth mode.
- Click any planet for a full information panel (diameter, distance, year, day, moons,
  temperature, gravity, facts and a "Did you know?").
- Double-click a planet to **follow** it as it travels around the Sun.
- Turn on **Solo Earth mode** in Settings to strip the scene back to the globe alone: the Sun,
  the Moon and every other world are unmounted and their textures released, so nothing else
  costs anything while you study Earth. The camera orbits the globe and zooms down to its
  surface — mountains included — but can never pass inside it.
- In Solo Earth mode, switch on **Aurora Borealis & Australis** in Settings → Earth focus
  (off by default) and the northern and southern auroras shimmer over the north and south
  geomagnetic ovals as a soft, volumetric aurora — a ray-marched density medium with irregular
  folded green curtains, crimson ray tops, drifting ray bundles, breaking strands and seeded
  substorm surges, visible only on the night side. **Aurora activity** widens the ovals and
  strengthens the midnight bulge; **Belt variation** controls how strongly multi-octave waves
  travelling along each belt bend its path and pulse its width, brightness and ragged curtain
  tops over time (0% is calm, 60% is the default, 100% is the strongest variation); and
  **Fly to the auroras** frames both hemispheres in one balanced night-side view.
  The aurora volume sits inside the atmosphere's rim and haze shells and is rendered before
  them, so the air visibly wraps around the curtains; while auroras are shown, the atmosphere
  opacity and night floor are softened automatically (configurable in `public/config.jsonc`)
  so the envelope stays visible without washing out the belts.
- Hover anything for a subtle highlight, a name label and a pointer cursor.
- Turn on Earth's **World map** — from the Earth panel, the Layers list, or with `G` — to
  overlay real national and regional borders, capitals and major cities. The lines are
  drawn on the surface itself, so they climb the mountains and fade into the night; the
  city names appear as you zoom in, and follow the interface language (Natural Earth's
  localized names), so switching to 汉语 switches the map with it.

**Watch**

- Time controls: pause, play, slow, normal, fast, "a year a second" and hyperdrive, plus a date
  picker, ±1 day stepping and a "time travel" reverse button.
- The simulated date is always on screen, and the speed is shown both as *days per second* and as
  a multiple of real time.

**Learn**

- **Cinematic Tour**: a 16-stage guided fly-through from the Sun, past the planets and the dwarf planet
  Pluto, out to Halley's Comet and back, with narration, pause / resume / skip / exit.
- **Explore & Learn**: eight lessons (the Sun, planet sizes, distances, gravity, day and night,
  seasons, Moon phases, orbits), each with an interactive widget and a button that shows it
  happening in the 3D scene.
- **What If?**: playful experiments — two moons, a Jupiter-sized Earth, a vanishing Sun and a
  non-rotating Earth — each clearly labelled as an educational simulation, not a prediction.
- **Teach Me Something!**: a large animated card of curated, checkable space facts.

**Fly**

- **Mission Control**: pick a destination, let the autopilot cruise there, or switch the autopilot
  off and fly the spacecraft yourself — `A`/`D` turn left and right, `R`/`F` pitch the nose up and
  down, `W`/`S` thrust forward and back along the nose, and `Shift` boosts. Turning and thrust build
  up smoothly the longer a key is held, and movement always follows the ship's own heading rather
  than the screen. A **Chase camera** switch (off by default) keeps the view easing round behind the
  nose as you turn, and its **Auto framing** option holds a close, fixed distance behind the ship
  while it is on (turn it off to zoom freely). Live telemetry updates as you fly.

**Hidden fun**

- Click the Sun three times.
- Find the comet that drifts through the scene.
- Click the asteroid belt, the Moon, Jupiter's moons, Pluto, Halley's Comet…
- "Surprise Me" in the camera controls jumps you somewhere new.

---

## Keyboard

| Keys | Action |
| --- | --- |
| `Space` | Pause / play |
| `←` `→` | Step one day back / forward |
| `1` … `6` | Simulation speed |
| `Esc` | Close panels, leave a tour or mission |
| `L` `O` `B` `N` `G` | Labels, orbits, asteroid belt, nebula, world map |
| `R` | Return to the full Solar System view |
| `T` | Cinematic tour on / off |
| `E` | Explore & Learn |
| `I` | What If experiments |
| `F` | Random fact |
| `M` | Mute / unmute |
| `S` | Settings |
| `H` | Help (the full list is also in the app) |
| `W` `S` | Spacecraft: thrust forward / back |
| `A` `D` | Spacecraft: turn left / right |
| `R` `F` | Spacecraft: pitch the nose up / down |
| `Shift` | Spacecraft: boost |

While you are flying the spacecraft by hand, the ship's keys take priority over the global
shortcuts above, so `S` will not open Settings and `R` will not reset the view mid-turn.

Every control is also reachable with a mouse or a finger, has a visible focus ring, an accessible
name and a 44 px touch target on phones.

---

## Accessibility

- Full keyboard navigation, visible focus states and screen-reader labels on every control.
- A polite live region announces what is happening, and there is a screen-reader-only list of
  worlds you can jump to directly.
- **Reduce Motion** (in the header or in settings) shortens camera flights, calms the visual
  effects and speeds up the tour. The operating-system `prefers-reduced-motion` preference is
  honoured automatically, and animation is disabled entirely in that mode.
- High-contrast text on glass panels, and an unmissable note that planet sizes are compressed while the
  orbit spacing is real.

---

## The Scale

A physically exact Solar System cannot be taught on a screen: to keep Earth visible the Sun would
have to be a hundred times wider, and to keep that Sun on screen Neptune would fall off the edge of
the world. So the picture is deliberately designed, and the UI says so out loud.

| Mode | What is true | What is compressed |
| --- | --- | --- |
| **Real Distances** *(default)* | Orbit spacing, exactly (linear in AU) | Planet sizes |
| **Educational Scale** | The order of the planets, the shape and direction of their orbits | Planet sizes and orbit spacing |
| **Relative Size** | Planet sizes, exactly, relative to each other | Orbit spacing; the Sun is drawn smaller than reality |
| **Custom** | Whatever you choose with the three sliders | Everything else |

The real numbers are always available in the planet panels, so the simplified picture never replaces
the science.

### What is real, what is simplified

- **Real:** diameters, masses, mean distances, orbital and rotation periods, axial tilts, surface
  gravities, temperatures, moon counts, light travel times, and the full set of orbital elements —
  eccentricity, inclination to the ecliptic, longitude of the ascending node, periapsis longitude and
  mean longitude at epoch J2000 — for the planets, Pluto, Halley's Comet and the moons. The planets
  and Pluto also carry the JPL/Standish **secular rates** (per Julian century) for eccentricity,
  inclination, node and periapsis, so their orbits keep their true shape and orientation for
  centuries instead of being frozen at the year 2000.
- **Approximated:** positions come from those mean elements, with Kepler's equation solved exactly for
  the ellipse and the perifocal point rotated into space by the real inclination and node. That is
  accurate enough to show which planet is where on a given date — and it produces visibly elliptical
  orbits that are correctly tilted (Mercury's 7°, Pluto's 17°, Halley's retrograde 162°), the speed-up
  at perihelion, and comets that always travel the same way round — but it is not a full VSOP87
  ephemeris, so it will not match a planetarium to the arc-minute. Every moon's place along its path
  comes from its measured J2000 mean anomaly (JPL Solar System Dynamics mean elements), so the moons
  start where they really stood on 1 January 2000.
- **Simplified on purpose:** the scale (above), moon sizes, the compression of moon orbital radii so a
  family fits beside its planet, the lighting falloff (the Sun's light does not fade with distance, so
  distant planets stay readable) and the spacecraft, which is a friendly arcade model rather than a
  real trajectory.
- **Illustrative:** the auroras are a physically motivated visualisation rather than a
  forecast or a reproduction of live space weather. The two ovals sit around a tilted
  geomagnetic dipole, are gated to the night side and use the characteristic oxygen-green
  lower border and red upper emission, but the curtains are a procedural volumetric visualisation
  (there is no magnetohydrodynamic simulation behind them), and their brightness and activity
  follow the viewer's slider rather than a real geomagnetic index. Solo Earth presents the globe at an equinox
  (axis upright and perpendicular to the sunlight) so both hemispheres have a night side to
  show; the date and activity do not claim to reproduce a particular event.
- **Hypothetical:** everything in *What If?* is clearly labelled as an educational simulation.

---

## Architecture

```
src/
  data/       Real astronomy, kept out of the components
              planets.ts (bodies, moons, asteroid belt) · facts.ts · lessons.ts
              tour.ts · whatIf.ts · missions.ts · visuals.ts · earthMap.ts
              (the look of the World-map overlay)
  store/      simulationStore.ts — one Zustand store for all shared UI state
  utils/      astronomy.ts (Keplerian positions) · scale.ts (the four scale modes)
              textures.ts (map loader + procedural painters) · textureSources.ts
              (where each real map comes from) · textureResolution.ts (how much of
              each map reaches the GPU) · buildQueue.ts (single-flight map builds)
              simulationClock.ts · spacecraftSim.ts · bodyRegistry.ts · audio.ts
              format.ts · input.ts · random.ts · webgl.ts · geo.ts (World-map
              projection and geometry) · aurora.ts (geomagnetic frame and aurora
              policy)
  hooks/      useSimulationTime · useMissionReadout · useAssetPreloader
              useKeyboardControls
  components/
    3d/       Sun · Planet · Moon · Rings · Atmosphere · Aurora · Clouds · NightLights · Orbit
              AsteroidBelt · Comet · Spacecraft · StarField · PlanetLabel
              EarthMap (the World-map overlay) · CameraController · TourDirector
              PostProcessing · Timekeeper · SolarSystem
    ui/       Header · BottomBar · TimeControls · SimulationControls · PlanetPanel
              EducationPanel (+ lessons/LessonWidgets) · WhatIfPanel · MissionControl
              SettingsPanel · FactCard · Toast · LoadingScreen · Fallback2D
              Overlays · primitives · icons
  scenes/     SolarSystemScene.tsx — the Canvas, lighting and quality tiers
public/
  textures/   Real map data (equirectangular 2:1; Earth's day + night at 8K) + CREDITS.md
  geo/        Natural Earth vector data for the World map (borders + places)
              + CREDITS.md
tools/
  fetch-textures.mjs — re-downloads the maps and rewrites CREDITS.md
  fetch-geo.mjs — re-downloads and trims the World-map vector data
```

A few decisions worth knowing about:

- **Data is separate from presentation.** Every number shown in the UI comes from `src/data`; a
  component never hard-codes a fact. Adding a new world means adding an entry (and, if it needs one,
  a visual recipe).
- **Tunable settings live in one file.** `public/config.jsonc` (JSON with comments) holds the display
  language, Earth's haze and clouds, the two side-panel opacities and the spacecraft size — a hundred
  levels from 1 (1% of the model) to 100 (full size), defaulting to 10. It is fetched and
  validated before the first render, so a missing file or a bad value can never stop the app
  starting.
- **Two kinds of state.** Anything the interface *renders* lives in the Zustand store. Anything that
  changes every frame (the clock, the spacecraft) lives in a plain mutable module singleton that the
  render loop reads and the HUD samples about five times a second. Orbiting planets never re-render
  React. `Timekeeper` is the one component that writes to that clock: it advances it once per frame
  with the current speed and direction, and every planet, moon and comet derives its position from it —
  so simulated time only moves while that component is mounted inside the canvas.
- **Bodies are found through a registry.** Each 3D body registers its `Object3D` under its id, so the
  camera, tour director and mission autopilot can resolve a target's live world position without prop
  drilling or duplicated orbital maths.
- **Real maps, baked in.** `public/textures` holds real equirectangular map data — NASA / JPL /
  USGS imagery via Solar System Scope, CC BY 4.0, listed in `public/textures/CREDITS.md` — and
  `utils/textures.ts` decodes it into GPU textures before the scene mounts, reporting progress on
  the loading screen. Earth's day and night maps are kept at full 8K (8192×4096) — and a 16K
  (16384×8192) pair for the Ultra tier — because they are the maps a
  viewer inspects most closely — coastlines and terrain by day, city lights by night — and the
  terrain relief only makes their limits more obvious. Whatever has no real counterpart (the Sun's
  corona, the star and comet sprites, Earth's ocean-roughness map, Uranus's ring strip) is still
  painted procedurally, and if a file is ever missing the same painter covers for it, so no world
  can render blank.
- **The relief is band-limited to the mesh that draws it.** Earth's ground is pushed out by a real
  elevation model, exaggerated up to 160×, but a mesh can only hold what its own vertices resolve —
  at the finest rung one vertex every ~50 km, and far less at the coarser rungs a small globe uses.
  Reading the model's texel at each vertex turned every coast into a blade: one vertex landed on a
  coastal mountain while its neighbour landed in the sea, and the exaggerated difference stood up as
  a near-radial fin smeared over the water. The displacement therefore averages the model over one
  cell of the rung actually drawn — a nine-tap box in the vertex shader, the same footprint the mesh
  interpolates across — so a lone coastal texel contributes a ninth of its height and the ground
  rises over the cells that lead inland. The bump map still reads the full-resolution model, so the
  shading keeps every ridge the geometry cannot hold, and the World map's overlay and labels read
  the same band-limited sample, so they stay on the ground the mesh draws.
- **A coast is a slope, not a wall.** Averaging the height cannot remove the step at the waterline,
  because the rise has to happen somewhere: a vertex just inland is genuinely a thousand metres up
  while its seaward neighbour is at sea level, and at 160× that step is a cliff leaning over the
  ocean. So the land rise is faded to zero at the waterline and reaches its full value inland, over
  an apron that is never narrower than one mesh cell — the shortest distance over which the mesh can
  draw a slope, and therefore wider on the coarse rungs and narrower as the globe fills the view.
  The apron reads the ocean's own water mask, so lakes are treated as coasts too, and the World map
  draws its borders and names on the same tapered rise, so nothing floats above the bevelled shore.
- **The World map is real map data too — and it is public domain.** Earth's optional overlay
  (national and regional borders, country names, capitals and cities) is **Natural Earth** vector
  data in
  `public/geo`, fetched and trimmed by `tools/fetch-geo.mjs` and credited in
  `public/geo/CREDITS.md`. Natural Earth is free, accurate and in the public domain, so it ships
  inside the app and loads offline like the textures. The overlay is projected with the *same*
  equirectangular mapping and the *same* longitude offset as the day map, and displaced in the
  vertex shader by the *same* elevation model, so a border climbs the terrain rather than
  sinking into it. It reads that model the way the ground *draws* it, though, not the way the
  file stores it: a globe carries a few hundred segments, so the surface shows a straight-facet
  interpolation of the model, and a facet is a chord that cuts below a convex summit and above a
  concave valley. A border placed on the model's true height would hang above the summit the
  mesh never reaches — visible as lines floating clear of the mountains — and bury itself in the
  valleys. So the overlay snaps to the surface mesh's own grid and interpolates across its own
  triangles, landing on the ground the mesh actually draws at every zoom, and is nudged a hair
  toward the camera only to keep the two coplanar surfaces from stippling. A border is still a run
  of *straight* segments, though, so any segment long enough to skip over the ground between its
  endpoints is split first — the sparse regional lines need it (Greenland's municipal boundaries
  ship as a handful of points across the whole ice sheet), the dense national ones never do. The names are a
  choice rather than a consequence of the data: the map names the cities and their capitals, and a
  "Country names" switch swaps the smaller cities for the country names — with a second switch for
  whether the capitals join them, off by default, since a capital's badge beside its own country's
  name hides the smaller countries. The three kinds are styled apart (an amber ringed badge for a
  capital, a wide-tracked parchment for a country, a cool white dot for a city), and the names
  follow the interface language like every other label. The data loads only when the layer is first
  switched on, and the whole thing is three draw calls however many thousands of segments it holds.
- **The city names are culled and batched, because there are hundreds of them.** A DOM label is a
  text element the browser has to style and paint, and drei's `<Html>` — built for a handful of
  labels — gives each one its own `useFrame` that walks the object's parents, projects the point,
  allocates and writes both a `transform` and a `z-index`. `components/3d/EarthMap.tsx` therefore
  draws them itself: one overlay beside the canvas, one `useFrame` for the lot, the camera and the
  globe folded into a single matrix so a name costs one multiply and one `transform` write, and a
  projection-free cull — one dot product a name — that drops the whole back face *and* the rim,
  where foreshortening piles the names up and their pills overhang the planet. The fade is a CSS
  transition rather than a per-frame opacity write, a name that has not moved is not written at all,
  and there is no `backdrop-filter` or layer-promoting `will-change` on the elements, both of which
  cost far more than they are worth at this count. Profiling the built app, the label pass's own
  JavaScript is now negligible, and the per-frame style work it causes has roughly halved.
  Because a DOM label is never depth-tested, the pass also has to do the depth itself: each name
  tests the ray from the camera against the cheap sphere every world registers (see
  `utils/bodyRegistry.ts`), so the Moon crossing South America hides the names behind it instead of
  having them painted on top of it. The globe is one of those spheres, and its own test is exactly
  the visibility test a fixed cull cannot give a close camera — it never hides a name on the near
  face, and it does hide one that has slipped past the limb.
- **Resolution is spent where it is seen.** `utils/textureResolution.ts` decides how much of each
  source reaches the GPU: a tier's fraction of the source (High = full, Medium = half, Low =
  quarter), reduced by any per-map ceiling and never above the driver's `MAX_TEXTURE_SIZE`. Earth's
  8K day and night maps therefore upload at 8K on High, 4K on Medium and 2K on Low, while the
  ocean-roughness mask derived from the day map is analysed at 2K regardless, so an 8K surface never
  turns into a quarter of a gigabyte of scratch memory. Mipmaps and the driver's best anisotropic
  filtering keep every zoom level clean. An **Ultra** tier sits above High and is the one tier that
  loads different *files*: Earth's day and night maps ship a 16384×8192 pair — built offline from
  public-domain NASA imagery by `tools/fetch-16k-earth.mjs`, and tone-matched to the 8K maps so the
  colour does not change — that only Ultra loads, leaving Low/Medium/High untouched. Ultra is offered
  only when the GPU's `MAX_TEXTURE_SIZE` reaches 16384; below that the button is disabled rather than
  quietly uploading at the smaller limit.
- **Changing quality rebuilds the maps live.** The Graphics-quality buttons are not just a geometry
  setting: they rebuild the surface maps at the new resolution. The maps are swapped *in place* —
  every material, shader uniform and terrain uniform holds a reference to its texture, so updating
  the image underneath keeps them all valid — which means no scene remount, no new WebGL context and
  no camera reset. A single-flight queue (`utils/buildQueue.ts`) collapses React's development
  double-render and rapid clicks into the one build that matters, and the performance monitor treats
  the rebuild as start-up so it cannot drop the tier the viewer just chose.
- **Measured, not guessed.** Every material setting comes from a measurement rather than a taste:
  the IAU polar flattening squashes Jupiter (6.5%) and Saturn (9.8%), the ring discs begin and end
  at the published ring radii, the Sun's disc is dimmed toward the limb by the Eddington
  grey-atmosphere law, Earth's oceans are glassy while its deserts are matte — which is what
  puts a sun glint on the real planet — and the atmosphere scatters with the Rayleigh and
  Henyey–Greenstein phase functions, so its limb brightens toward the Sun and its warm terminator
  follows the real slant of the sunlight.
- **Quality is adaptive — and recoverable.** A performance monitor inside the scene reduces star, rock
  and segment counts (and drops post-processing) when the frame rate stays low, but it ignores the
  start-up warm-up and any map rebuild, never climbs above the default look on its own, and never
  overrules a viewer who deliberately chose High — so a brief dip can no longer leave the scene
  permanently darker. Lighting is never part of the trade: the Sun burns just as brightly at every
  tier.
- **Failure is graceful.** WebGL 2 is probed before the scene is created; if it is unavailable (or the
  context is lost later) a React error boundary swaps in a 2D orrery built from the same data.

## Verification

- `npm run typecheck` and `npm run build` are clean (strict TypeScript, no `any` in application code;
  about 1.5 MB of JavaScript, 420 kB gzipped, including three.js).
- The texture-resolution policy is unit-tested (`npm test`): Earth's 8K day and night maps upload at
  8K / 4K / 2K by tier, are clamped to the driver's maximum texture size, and the elevation model's
  own ceiling still applies. The Ultra tier is covered too — it uploads the full 16K source (clamped
  to the driver), keeps the analysis capped at 2K, and only Earth's day and night maps change file,
  so every other map and every other tier is byte-identical.
- The single-flight build queue is unit-tested too: duplicate requests share one build, a request
  that arrives mid-build supersedes the one in flight, rapid changes collapse to the newest target,
  a failed build is not cached, and `reset` starts over.
- The World-map projection is unit-tested (`npm test`): a longitude/latitude is checked to sample
  the exact texel the surface material reads it from, at several longitude offsets, so the overlay
  can never drift off the continents. The polyline → segment builder and the two-tier label
  ordering are covered as well.
- The 8K day map was checked against the 2K it replaced: its best alignment is a zero-pixel shift at
  42 dB PSNR — the same projection and longitude origin, so it lines up with the terrain and every
  texture offset — and it carries about 2.4× the fine detail of a 4× upscale of the 2K, so it is
  genuinely higher resolution rather than enlarged.
- The shipped build was driven through headless Chrome in WebGL 2 (SwiftShader) with an empty console:
  startup and the quick-travel HUD, planet selection and the information panel, the cinematic tour,
  every lesson, the What If experiments, Mission Control, the desktop HUD and the phone layout.
- Layout was measured rather than eyeballed. The desktop control panel clears the quick-travel strip
  (panel bottom 724 px, chips start at 732 px), the tour card pushes that panel down instead of covering
  it (card bottom 310 px, panel top 320 px), a phone sheet opens above the footer (sheet bottom 652 px,
  chips start at 656 px) and the phone page has no horizontal overflow at 390 × 844.
