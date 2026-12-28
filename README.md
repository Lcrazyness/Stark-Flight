# Stark-Flight

**SENTINEL: Ascent** — an original browser flight and combat test built with Three.js (no build step).

## Run it
Serve the folder with any static server and open it in a browser, for example:

    python3 -m http.server 8080

Then visit http://localhost:8080. Click the game to capture the mouse.

## Halcyon Point
- Coastal bluff terrain with cliffs down to an animated ocean, a gradient sky, and a city skyline to the east.
- Estate: cantilevered two-level house, pool terrace with rim walls, garage, drive, cypress and palm planting.
- Garage workshop door (E) takes you into a sealed workshop with the Suit Bay console (E).
- Missions: Range Clearance (drones on the east lawn) and Sea Trials (fly 8 rings over the water, in order; splashing in resets the course). Start from the range console and the terrace flight board.
- Suits: EMBER Mk-1 (start), TIDE Mk-2 (clear the range), VANTA Mk-3 (complete Sea Trials). Each has its own stats and palette.
- Bloom can be turned off in Settings.

## Debug hook
Add `?debug` to the URL to expose `window.__sentinel` for automated testing.

## What's in it
- Menu: New Game, Continue, Settings (mouse sensitivity, invert look, erase save), Controls, Credits. Text only, no images.
- Suit-up sequence: armor pieces fly in and lock onto the frame.
- Weapons: press 1 or 2 to draw. Nothing is in hand until it is drawn, and drawing takes a moment. Missile pods stay locked until the Range is cleared.
- Flight: jump, then hold Space to thrust. Thrusters and boost drain energy. Low integrity lowers thrust and repulsor damage.
- Mission: Range Clearance. Walk to the console and press E, then ground the three training drones. Completion is saved.
- Save: progress, settings, and best times are stored in localStorage.

## Layout
- `index.html`, `style.css` — screens, HUD, styling
- `src/main.js` — loop, input, combat, missions, menus
- `src/armor.js` — procedural suit model with joint pivots and suit-up
- `src/player.js` — movement, flight, energy, collision, weapon state
- `src/world.js` — assembles the world, range drones, sea-trial rings, city
- `src/terrain.js` — height function, terrain mesh, ocean waves, sky, palms
- `src/estate.js` — house, pool, garage, workshop interior
- `src/suits.js` — suit stats and unlocks
- `src/main.js` — game loop (see above)
- `src/save.js` — save and settings persistence
- `vendor/` — Three.js r160 (MIT, see `vendor/LICENSE-three.txt`) and its addons

## Models (GLB)

Suits, drones, and trees load from `assets/models/*.glb` (see `src/models.js`). They are generated from
the authoring code in `src/armor.js` and `src/props.js` by `tools/export-models.html`; see `tools/README.md`.
Suit palettes: Ember (Mk-1), Tide, Vanta, and a locked grey variant shown in the Suit Bay until unlocked.
