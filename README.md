# Emberline Circuit

A golden-hour flight game in a desert canyon. Thread ten golden gates up
the Emberline gorge — over the river, across the rooftops of Ember Town,
around the far bend — then bring the little tail-dragger home to the
strip before the light goes.

## Play

Open `game/index.html` in a desktop browser (any static file server
works; no network requests, no build step). Press Enter or click to roll.

- **Mouse or arrow keys** — bank and pitch
- **W / S** (or Shift / Ctrl) — throttle
- **A / D** — rudder · **G** gear · **F** flaps · **B** brake
- **C** — chase / cockpit camera · **P** pause · **M** sound · **R** restart
- **1 / 2 / 3** on the menu — Calm Dusk, Canyon Breeze, Ember Storm

Take off north from the strip, follow the gold gate (the minimap and the
target cue keep you honest), mind the stall buffet, and land back on the
asphalt with the gear down. Centre hits pay a bonus; a greased landing
and leftover daylight pay more. Clear a level and the next circuit has
tighter gates, stronger wind and less light.

## How it is built

Plain JavaScript modules under `game/src/`, one job each:

- `world.js` — the canyon itself: river centreline, heightfield terrain,
  town, trees, clouds, and the ten-gate course.
- `flight.js` — the aeroplane: thrust, drag, lift, stall, banked turns,
  touchdown grading, gate-crossing tests. Pure functions, unit-tested.
- `render.js` — software-3D canvas renderer: pinhole camera, near-plane
  polygon clipping, strata-lit terrain, river, strip, town, rings, and
  the aircraft drawn large in chase view.
- `hud.js` — compass tape, speed/altitude tapes, horizon, minimap,
  throttle quadrant, the cockpit six-pack, and the menu/end screens.
- `audio.js` — WebAudio synthesis only: engine, wind, gate chimes.
- `main.js` — game loop, input, objectives, scoring, difficulty, levels,
  particles, and the deterministic `?shot=` scenes the screenshots use.

`main.ts` hands the entry in: it copies `game/` and `screenshots/` to the
output directory and writes `dossier.json` with the kit's
`buildDossier` from `vendor/makefun-game.ts` (unchanged).

## License

MIT — see `LICENSE`.
