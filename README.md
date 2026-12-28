# Stark-Flight

**SENTINEL: Ascent** — an original browser flight and combat test built with Three.js (no build step).

## Run it
Serve the folder with any static server and open it in a browser, for example:

    python3 -m http.server 8080

Then visit http://localhost:8080. Click the game to capture the mouse.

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
- `src/world.js` — yard, buildings, city ring, hills, training drones
- `src/save.js` — save and settings persistence
- `vendor/` — Three.js r160 (MIT, see `vendor/LICENSE-three.txt`) and its addons
