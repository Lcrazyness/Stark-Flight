// SENTINEL: Ascent — entry point, game loop, input, combat, missions, workshop, menus and HUD.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeArmor } from './armor.js';
import { loadModels } from './models.js';
import { buildWorld } from './world.js';
import { POINTS } from './estate.js';
import { Player } from './player.js';
import { SUITS, SUIT_ORDER, isSuitUnlocked } from './suits.js';
import { loadSave, writeSave, defaultSave, clearSave } from './save.js';

// Every GLB model is loaded before the world is built.
await loadModels();

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
let currentColliders = [];   // colliders for the area the player is in
let snapCamera = false;      // set when the player changes area

// ---------- Renderer, post-processing, scene, lights ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;

const scene = new THREE.Scene();
const HORIZON = 0xe2d2b0;
scene.background = new THREE.Color(HORIZON);
scene.fog = new THREE.Fog(HORIZON, 180, 760);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 2000);
scene.add(new THREE.HemisphereLight(0xcfe3f5, 0x5a4a34, 0.5));
const sun = new THREE.DirectionalLight(0xffe2b5, 2.0);
sun.position.set(-60, 110, 90);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -140, right: 140, top: 140, bottom: -140, near: 1, far: 420 });
sun.shadow.bias = -0.0007;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.18, 0.4, 0.97);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ---------- Save, world, suit ----------
let save = loadSave();
if (!isSuitUnlocked(save.selectedSuit, save)) save.selectedSuit = 'ember';
const world = buildWorld(scene, save);
let armor = makeArmor(save.selectedSuit);
scene.add(armor.root);
const player = new Player(armor);
player.applySuit(SUITS[save.selectedSuit].stats);

// Switch areas without touching health, energy, or ammo. Pass a spawn point to move the player.
function enterArea(name, spawn) {
  const env = world.setArea(name);
  currentColliders = env.colliders;
  player.setEnvironment(env.colliders, env.groundFn);
  player.pos.copy(spawn || env.spawn);
  player.vel.set(0, 0, 0);
  snapCamera = true;   // jump the camera into place instead of sweeping across the map
  sun.visible = name !== 'workshop';   // the workshop is sealed: no sunlight through its walls
  $('areaName').textContent = name === 'workshop' ? 'HALCYON POINT · WORKSHOP' : 'HALCYON POINT · ESTATE';
}
enterArea('exterior', POINTS.spawn);

// ---------- Game state ----------
const game = {
  state: 'menu',          // menu | playing | paused | suit
  time: 0,
  camYaw: 0,
  camPitch: 0.25,
  mission: null,          // 'range' | 'sea' while a mission is running
  missionStart: 0,
  seaNext: 0,
  downed: false,
  downTimer: 0,
  hurtTimer: 0,
  lastHit: -99,
  lockedOn: false,
  busy: 0,                // short lock while travelling between areas
};
const effects = [];
const projectiles = [];

// ---------- Input ----------
const keys = new Set();
const pressed = new Set();
const mouse = { left: false, right: false, rightPressed: false, dx: 0, dy: 0 };

window.addEventListener('keydown', (e) => {
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.code === 'Escape') {
    if (game.state === 'playing') pause();
    else if (game.state === 'suit') closeSuitBay();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouse.left = false; mouse.right = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  if (game.state !== 'playing') return;
  if (e.button === 0) mouse.left = true;
  if (e.button === 2) { mouse.right = true; mouse.rightPressed = true; }
});
canvas.addEventListener('click', () => {
  if (game.state === 'playing' && !document.pointerLockElement) canvas.requestPointerLock();
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.left = false;
  if (e.button === 2) mouse.right = false;
});
window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) { mouse.dx += e.movementX; mouse.dy += e.movementY; }
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && game.state === 'playing') pause();
});

// ---------- Effects ----------
function addBeam(a, b, color, life) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 }));
  scene.add(line);
  effects.push({ obj: line, t: 0, life, fn: (k, o) => { o.material.opacity = 1 - k; } });
}
function addBlast(pos, radius, color, life) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  m.position.copy(pos);
  scene.add(m);
  effects.push({ obj: m, t: 0, life, fn: (k, o) => {
    o.scale.setScalar(radius * Math.min(1, 0.3 + k * 1.5));
    o.material.opacity = 0.9 * (1 - k);
  } });
}
function addSplash(pos) {
  for (let i = 0; i < 14; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 5), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true }));
    d.position.copy(pos);
    scene.add(d);
    const v = new THREE.Vector3((Math.random() - 0.5) * 6, 5 + Math.random() * 5, (Math.random() - 0.5) * 6);
    effects.push({ obj: d, t: 0, life: 0.9, fn: (k, o) => {
      o.position.copy(pos).addScaledVector(v, k * 0.9);
      o.position.y -= k * k * 9;
      o.material.opacity = 1 - k;
    } });
  }
}
function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.t += dt;
    const k = Math.min(1, e.t / e.life);
    e.fn(k, e.obj);
    if (k >= 1) { scene.remove(e.obj); effects.splice(i, 1); }
  }
}

// ---------- Helpers ----------
const ray = new THREE.Raycaster();
const screenCenter = new THREE.Vector2(0, 0);
function computeAim() {
  ray.setFromCamera(screenCenter, camera);
  ray.far = 900;
  const hits = ray.intersectObjects(world.aimables, false)
    .filter(h => !h.object.userData.drone || h.object.userData.drone.alive);
  if (hits.length) return { point: hits[0].point.clone(), drone: hits[0].object.userData.drone || null };
  return { point: ray.ray.at(300, new THREE.Vector3()), drone: null };
}
function pointInColliders(p, colliders) {
  for (const b of colliders) {
    if (p.x >= b.min.x && p.x <= b.max.x && p.z >= b.min.z && p.z <= b.max.z && p.y <= b.max.y && p.y >= b.min.y - 0.01) return true;
  }
  return false;
}
const toast = (text, secs = 2.6) => {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), secs * 1000);
};

function missilesAllowed() { return player.maxMissiles > 0 && !!save.missions.range; }

// ---------- Combat ----------
function onDroneKilled(drone) {
  save.stats.dronesDowned++;
  writeSave(save);
  toast('DRONE DOWN');
  addBlast(drone.group.position.clone(), 2.2, 0xffa040, 0.45);
  if (game.mission === 'range' && world.aliveCount() === 0) completeRange();
}
function damageDrone(drone, dmg) {
  if (world.damageDrone(drone, dmg)) onDroneKilled(drone);
}

function fireRepulsor(aim) {
  const origin = new THREE.Vector3();
  player.rig.muzzleR.getWorldPosition(origin);
  const dir = aim.point.clone().sub(origin).normalize();
  const dist = origin.distanceTo(aim.point);
  const hitRay = new THREE.Raycaster(origin, dir, 0, 400);
  const hits = hitRay.intersectObjects(world.hitboxes, false).filter(h => h.object.userData.drone.alive);
  let end = origin.clone().addScaledVector(dir, Math.min(dist, 300));
  let hitDrone = null;
  if (hits.length && hits[0].distance <= dist + 0.5) {
    hitDrone = hits[0].object.userData.drone;
    end = hits[0].point.clone();
  }
  player.cooldown = 0.22;
  addBeam(origin, end, 0x8fe8ff, 0.12);
  if (hitDrone) {
    damageDrone(hitDrone, player.repulsorDamage * player.repulsorMultiplier());
    addBlast(end, 0.5, 0xbff4ff, 0.15);
  }
}

function fireMissile(aim) {
  if (player.missiles <= 0) return;
  player.missiles--;
  player.cooldown = 0.9;
  const origin = new THREE.Vector3();
  player.rig.missileMuzzle.getWorldPosition(origin);
  const dir = aim.point.clone().sub(origin).normalize();
  const mesh = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10),
    new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.8, roughness: 0.3 }));
  mesh.add(shaft);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 10),
    new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }));
  flame.position.y = -0.4;
  flame.rotation.x = Math.PI;
  mesh.add(flame);
  mesh.position.copy(origin);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  scene.add(mesh);
  projectiles.push({ mesh, vel: dir.multiplyScalar(42), life: 4 });
}

function updateProjectiles(dt) {
  const colliders = currentColliders;
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    p.vel.y -= 3 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    const pos = p.mesh.position;
    let hit = p.life <= 0 || pos.y < world.heightAt(pos.x, pos.z) || pointInColliders(pos, colliders);
    if (!hit) {
      for (const d of world.drones) {
        if (d.alive && pos.distanceTo(d.group.position) < 1.8) { hit = true; break; }
      }
    }
    if (hit) {
      addBlast(pos.clone(), 3.2, 0xffa040, 0.5);
      for (const d of world.drones) {
        if (!d.alive) continue;
        const dist = d.group.position.distanceTo(pos);
        if (dist < 6) damageDrone(d, 110 * (1 - dist / 6));
      }
      scene.remove(p.mesh);
      projectiles.splice(i, 1);
    }
  }
}

function damagePlayer(dmg) {
  if (game.downed) return;
  player.health = Math.max(0, player.health - dmg);
  player.integrity = Math.max(0, player.integrity - dmg * 0.5);
  game.lastHit = game.time;
  game.hurtTimer = 0.35;
  if (player.health <= 0) {
    game.downed = true;
    game.downTimer = 2.5;
    $('downOverlay').classList.add('show');
  }
}

function respawn() {
  player.reset(POINTS.spawn);
  armor.startAssembly(game.time);
  game.downed = false;
  $('downOverlay').classList.remove('show');
  toast('SUIT REBOOTED — back at the estate');
}

// ---------- Missions ----------
function startRange() {
  if (world.currentArea() !== 'exterior') return;
  world.resetDrones();
  game.mission = 'range';
  game.missionStart = game.time;
  toast('RANGE CLEARANCE — ground the three training drones.', 3.5);
}
function completeRange() {
  game.mission = null;
  const t = game.time - game.missionStart;
  save.missions.range = true;
  if (!save.bestTimes.range || t < save.bestTimes.range) save.bestTimes.range = t;
  save.started = true;
  writeSave(save);
  toast(`RANGE CLEARED — ${t.toFixed(1)}s. Missile pods installed. TIDE Mk-2 is ready in the Suit Bay.`, 5);
}

function startSea() {
  world.resetRings();
  game.mission = 'sea';
  game.missionStart = game.time;
  game.seaNext = 0;
  world.setRingState(0, 'next');
  toast('SEA TRIALS — pass through the rings over the water, in order.', 3.5);
}
function resetSea(reason) {
  game.seaNext = 0;
  world.resetRings();
  toast(reason, 3);
}
function completeSea() {
  game.mission = null;
  const t = game.time - game.missionStart;
  save.missions.sea_trials = true;
  if (!save.bestTimes.sea_trials || t < save.bestTimes.sea_trials) save.bestTimes.sea_trials = t;
  save.started = true;
  writeSave(save);
  toast(`SEA TRIALS COMPLETE — ${t.toFixed(1)}s. VANTA Mk-3 unlocked in the Suit Bay.`, 5);
}
function updateSea() {
  if (game.mission !== 'sea') return;
  const ring = world.rings[game.seaNext];
  if (!ring) return;
  if (player.pos.distanceTo(ring.pos) < 6.2) {
    world.setRingState(game.seaNext, 'done');
    game.seaNext++;
    if (game.seaNext >= world.rings.length) completeSea();
    else {
      world.setRingState(game.seaNext, 'next');
      toast(`Ring ${game.seaNext} of ${world.rings.length}`, 0.9);
    }
  }
}

function missionLines() {
  if (game.mission === 'range') {
    return [`Ground the training drones: ${world.aliveCount()} of 3 left`, 'Hold Space in the air to thrust'];
  }
  if (game.mission === 'sea') {
    return [`Pass the rings in order: ${game.seaNext} of ${world.rings.length}`, 'Stay above the water. Energy runs out fast.'];
  }
  const out = [];
  out.push(save.missions.range ? 'Range Clearance: done' : 'Range Clearance: walk to the range console (E)');
  out.push(save.missions.sea_trials ? 'Sea Trials: done' : 'Sea Trials: start at the flight board on the terrace');
  out.push('Suit Bay: enter the garage workshop (E on the garage door)');
  return out;
}
const MISSION_TITLE = () => (game.mission === 'sea' ? 'SEA TRIALS' : game.mission === 'range' ? 'RANGE CLEARANCE' : 'HALCYON POINT');

// ---------- Interactables ----------
function nearestInteraction() {
  const p = player.pos;
  const list = [];
  if (world.currentArea() === 'exterior') {
    if (!game.mission) {
      list.push({ pos: POINTS.rangeConsole, label: save.missions.range ? 'E — RUN RANGE CLEARANCE AGAIN' : 'E — START RANGE CLEARANCE', run: startRange, r: 3.2 });
      list.push({ pos: POINTS.flightBoard, label: save.missions.sea_trials ? 'E — RUN SEA TRIALS AGAIN' : 'E — START SEA TRIALS', run: startSea, r: 3.2 });
    }
    list.push({ pos: POINTS.workshopDoor, label: 'E — ENTER WORKSHOP', run: travelToWorkshop, r: 3.4 });
  } else {
    list.push({ pos: world.workshop.terminalPos, label: 'E — SUIT BAY', run: openSuitBay, r: 3.0 });
    list.push({ pos: world.workshop.exitPos, label: 'E — LEAVE WORKSHOP', run: travelToEstate, r: 2.6 });
  }
  let best = null, bestD = Infinity;
  for (const it of list) {
    const d = Math.hypot(p.x - it.pos.x, p.z - it.pos.z);
    if (d < it.r && d < bestD) { best = it; bestD = d; }
  }
  return best;
}

function travelTo(fn) {
  if (game.busy > 0) return;
  game.busy = 0.6;
  $('fade').classList.add('on');
  setTimeout(() => {
    fn();
    $('fade').classList.remove('on');
  }, 350);
}
function travelToWorkshop() {
  travelTo(() => {
    enterArea('workshop');
    toast('Workshop. The suits are racked along the far wall.', 3);
  });
}
function travelToEstate() {
  travelTo(() => {
    enterArea('exterior', POINTS.workshopDoor.clone().add(new THREE.Vector3(-4, 0, 0)));
    toast('Back on the estate grounds');
  });
}

// ---------- Suit Bay ----------
function renderSuitList() {
  const list = $('suitList');
  list.innerHTML = '';
  for (const id of SUIT_ORDER) {
    const s = SUITS[id];
    const ok = isSuitUnlocked(id, save);
    const selected = save.selectedSuit === id;
    const row = document.createElement('div');
    row.className = 'suit-row' + (ok ? '' : ' locked') + (selected ? ' selected' : '');
    const st = s.stats;
    const hint = ok ? '' : (s.unlock === 'range' ? 'Locked — clear the Range' : 'Locked — complete Sea Trials');
    row.innerHTML = `
      <div class="suit-head"><b>${s.name}</b><span>${selected ? 'EQUIPPED' : hint}</span></div>
      <div class="suit-blurb">${s.blurb}</div>
      <div class="suit-stats">
        <span>Integrity ${st.integrity}</span><span>Energy ${st.energy}</span><span>Thrust ${Math.round(st.thrust * 100)}%</span>
        <span>Repulsor ${st.repulsor}</span><span>Missiles ${st.missiles}</span><span>Speed ${Math.round(st.speed * 100)}%</span>
      </div>`;
    if (ok && !selected) {
      const b = document.createElement('button');
      b.textContent = 'Equip';
      b.addEventListener('click', () => selectSuit(id));
      row.appendChild(b);
    }
    list.appendChild(row);
  }
}
function openSuitBay() {
  world.workshop.refreshDisplays();
  renderSuitList();
  game.state = 'suit';
  setHud(false);
  showScreen('suitPanel');
  if (document.pointerLockElement) document.exitPointerLock();
}
function closeSuitBay() {
  if (game.state !== 'suit') return;
  game.state = 'playing';
  showScreen(null);
  setHud(true);
  canvas.requestPointerLock();
}
function selectSuit(id) {
  if (!isSuitUnlocked(id, save)) return;
  save.selectedSuit = id;
  writeSave(save);
  scene.remove(armor.root);
  armor = makeArmor(id);
  scene.add(armor.root);
  player.rig = armor;
  player.applySuit(SUITS[id].stats);
  player.reset(player.pos.clone());
  armor.startAssembly(game.time);
  renderSuitList();
  toast(`${SUITS[id].name} equipped. Suit-up sequence running.`, 3);
}

// Keyboard shortcuts while the Suit Bay is open
function suitBayKeys() {
  SUIT_ORDER.forEach((id, i) => { if (pressed.has('Digit' + (i + 1))) selectSuit(id); });
}

// ---------- Update ----------
function updateCamera(dt) {
  const target = player.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
  const cp = Math.cos(game.camPitch), sp = Math.sin(game.camPitch);
  const dir = new THREE.Vector3(Math.sin(game.camYaw) * cp, sp, Math.cos(game.camYaw) * cp);
  const maxDist = player.thrusting ? 5.6 : 4.6;
  let dist = maxDist;
  for (let s = maxDist; s > 1.2; s -= 0.2) {
    if (pointInColliders(target.clone().addScaledVector(dir, s), currentColliders)) { dist = Math.max(1.2, s - 0.4); break; }
  }
  const desired = target.clone().addScaledVector(dir, dist);
  if (snapCamera) { camera.position.copy(desired); snapCamera = false; }
  else camera.position.lerp(desired, 1 - Math.exp(-dt * 12));
  camera.lookAt(target.x, target.y + 0.2, target.z);
  const boostFov = player.boosting ? 80 : 70;
  camera.fov += (boostFov - camera.fov) * (1 - Math.exp(-dt * 4));
  camera.updateProjectionMatrix();
}

function update(dt) {
  game.time += dt;
  game.busy = Math.max(0, game.busy - dt);
  const sens = (save.settings.sensitivity / 100) * 0.0025;
  const pitchSign = save.settings.invertY ? 1 : -1;
  if (document.pointerLockElement === canvas) {
    game.camYaw -= mouse.dx * sens;
    game.camPitch = clamp(game.camPitch + pitchSign * mouse.dy * sens, -0.35, 1.1);
  }
  mouse.dx = mouse.dy = 0;

  const locked = armor.isAssembling(game.time) || game.downed || game.busy > 0;
  const inp = {
    forward: keys.has('KeyW') || keys.has('ArrowUp'),
    back: keys.has('KeyS') || keys.has('ArrowDown'),
    left: keys.has('KeyA') || keys.has('ArrowLeft'),
    right: keys.has('KeyD') || keys.has('ArrowRight'),
    jumpPressed: pressed.has('Space') && !locked,
    thrust: keys.has('Space') && !locked,
    descend: keys.has('ControlLeft') || keys.has('ControlRight'),
    boost: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
  if (locked) { inp.forward = inp.back = inp.left = inp.right = false; inp.descend = false; inp.boost = false; }
  player.update(dt, inp, game.camYaw, game.time);

  if (player.inSea && !game.downed) {
    addSplash(player.pos.clone());
    if (game.mission === 'sea') resetSea('SPLASHDOWN — the course resets. Try again from the first ring.');
    else toast('SPLASHDOWN — back to the estate');
    player.reset(POINTS.spawn);
    armor.startAssembly(game.time);
  }

  if (pressed.has('Digit1')) requestWeapon('repulsor');
  if (pressed.has('Digit2')) requestWeapon('missile');
  if (pressed.has('Digit0')) requestWeapon('none');

  // Interaction
  const near = nearestInteraction();
  if (near && pressed.has('KeyE') && !locked) near.run();

  // Firing
  if (!locked && document.pointerLockElement === canvas) {
    const aim = computeAim();
    game.lockedOn = !!aim.drone && aim.drone.alive;
    if (player.equipped === 'repulsor' && mouse.left && player.canFire('repulsor')) fireRepulsor(aim);
    if (player.equipped === 'missile' && mouse.rightPressed && player.canFire('missile') && missilesAllowed()) fireMissile(aim);
  }

  const shots = world.update(dt, game.time, player.pos);
  for (const s of shots) {
    addBeam(s.from, s.to, 0xff5544, 0.1);
    if (!game.downed && Math.random() < 0.3) damagePlayer(7);
  }

  updateSea();
  updateProjectiles(dt);
  updateEffects(dt);

  if (!game.downed && game.time - game.lastHit > 5 && player.health < 100) {
    player.health = Math.min(100, player.health + 4 * dt);
  }
  if (game.hurtTimer > 0) game.hurtTimer = Math.max(0, game.hurtTimer - dt);
  if (game.downed) {
    game.downTimer -= dt;
    if (game.downTimer <= 0) respawn();
  }

  updateCamera(dt);
  updateHUD(near);
  mouse.rightPressed = false;
}

function requestWeapon(kind) {
  if (kind === 'missile' && !missilesAllowed()) {
    toast(player.maxMissiles === 0 ? 'EMBER Mk-1 has no missile mounts. Equip TIDE or VANTA.' : 'Missile pods are not installed yet. Clear the Range first.');
    return;
  }
  const target = player.requestWeapon(kind);
  if (target === 'none') toast('Weapon holstered', 1.2);
  else toast(`Drawing ${target === 'repulsor' ? 'repulsor' : 'missile pods'}...`, 0.8);
}

// ---------- HUD ----------
const hudCache = {};
function setText(id, text) {
  if (hudCache[id] === text) return;
  hudCache[id] = text;
  $(id).textContent = text;
}
function setStyle(id, prop, value) {
  const key = id + prop;
  if (hudCache[key] === value) return;
  hudCache[key] = value;
  $(id).style[prop] = value;
}
function updateHUD(near) {
  setStyle('barHealth', 'width', `${player.health}%`);
  setStyle('barIntegrity', 'width', `${(player.integrityPct * 100).toFixed(1)}%`);
  setStyle('barEnergy', 'width', `${(player.energy / player.maxEnergy * 100).toFixed(1)}%`);
  setText('alt', player.pos.y.toFixed(1));
  setText('spd', player.speed.toFixed(1));
  const state = player.grounded ? (player.speed > 7 ? 'RUNNING' : 'GROUNDED')
    : player.thrusting ? (player.boosting ? 'BOOST FLIGHT' : 'FLIGHT') : 'FALLING';
  setText('state', state);
  setText('suitName', SUITS[save.selectedSuit].name);
  setText('wState', player.weaponState);
  setText('missiles', `${player.missiles}/${player.maxMissiles}`);
  $('wRepulsor').classList.toggle('active', player.equipped === 'repulsor');
  $('wMissile').classList.toggle('active', player.equipped === 'missile');
  $('wMissile').classList.toggle('locked', !missilesAllowed());
  $('crosshair').classList.toggle('lock', game.lockedOn);
  $('hurt').style.opacity = String(Math.min(1, game.hurtTimer / 0.35) * 0.6);

  setText('missionTitle', MISSION_TITLE());
  const lines = missionLines();
  const objKey = lines.join('|');
  if (hudCache.obj !== objKey) {
    hudCache.obj = objKey;
    $('objectives').innerHTML = lines.map(l => `<li>${l}</li>`).join('');
  }
  setText('prompt', near ? near.label : '');
}

// ---------- Screens ----------
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.add('hidden'));
  if (id) $(id).classList.remove('hidden');
}
function setHud(visible) { $('hud').classList.toggle('hidden', !visible); }
function refreshMenu() {
  $('btnContinue').disabled = !save.started;
  $('sens').value = save.settings.sensitivity;
  $('sensLabel').textContent = `${save.settings.sensitivity}%`;
  $('invert').checked = save.settings.invertY;
  $('bloom').checked = save.settings.bloom;
  $('bestRange').textContent = save.bestTimes.range ? `Best Range Clearance: ${save.bestTimes.range.toFixed(1)}s` : 'Best Range Clearance: —';
  $('bestSea').textContent = save.bestTimes.sea_trials ? `Best Sea Trials: ${save.bestTimes.sea_trials.toFixed(1)}s` : 'Best Sea Trials: —';
  $('dronesDowned').textContent = `Training drones downed: ${save.stats.dronesDowned}`;
}

function beginGame(fresh) {
  if (fresh) {
    const settings = save.settings;
    const suit = save.selectedSuit;
    save = defaultSave();
    save.settings = settings;
    save.started = true;
    save.selectedSuit = 'ember';
    writeSave(save);
    game.mission = null;
    world.resetDrones();
    world.resetRings();
    if (suit !== 'ember') selectSuit('ember');
  }
  // Start from the estate; if the saved suit differs from the rig, rebuild it
  if (armor.palette !== save.selectedSuit) {
    scene.remove(armor.root);
    armor = makeArmor(save.selectedSuit);
    scene.add(armor.root);
    player.rig = armor;
  }
  player.applySuit(SUITS[save.selectedSuit].stats);
  enterArea('exterior', POINTS.spawn);
  player.reset(POINTS.spawn);
  armor.startAssembly(game.time);
  game.downed = false;
  $('downOverlay').classList.remove('show');
  game.state = 'playing';
  showScreen(null);
  setHud(true);
  canvas.requestPointerLock();
  toast(fresh ? 'Welcome to Halcyon Point. Suit-up sequence running...' : 'Suit online. Welcome back.', 3);
}

function resumeGame() {
  game.state = 'playing';
  showScreen(null);
  setHud(true);
  canvas.requestPointerLock();
}

function pause() {
  if (game.state !== 'playing') return;
  game.state = 'paused';
  setHud(false);
  showScreen('pause');
  if (document.pointerLockElement) document.exitPointerLock();
}

function quitToMenu() {
  writeSave(save);
  game.state = 'menu';
  setHud(false);
  showScreen('menu');
  refreshMenu();
  if (document.pointerLockElement) document.exitPointerLock();
}

document.querySelectorAll('[data-go]').forEach(btn => {
  btn.addEventListener('click', () => { showScreen(btn.dataset.go); if (btn.dataset.go === 'menu') refreshMenu(); });
});
document.querySelectorAll('[data-action]').forEach(btn => {
  btn.addEventListener('click', () => {
    const a = btn.dataset.action;
    if (a === 'new') {
      if (save.started && !confirm('Start a new campaign? Mission progress and suit unlocks will be reset. Settings are kept.')) return;
      beginGame(true);
    }
    if (a === 'continue') beginGame(false);
    if (a === 'resume') resumeGame();
    if (a === 'quit') quitToMenu();
    if (a === 'close-suit') closeSuitBay();
  });
});
$('sens').addEventListener('input', (e) => {
  save.settings.sensitivity = Number(e.target.value);
  $('sensLabel').textContent = `${save.settings.sensitivity}%`;
  writeSave(save);
});
$('invert').addEventListener('change', (e) => { save.settings.invertY = e.target.checked; writeSave(save); });
$('bloom').addEventListener('change', (e) => { save.settings.bloom = e.target.checked; writeSave(save); });
$('clearSave').addEventListener('click', () => {
  if (!confirm('Erase all saved progress and settings?')) return;
  clearSave();
  save = defaultSave();
  refreshMenu();
  toast('Save erased');
});

// ---------- Loop ----------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(window.innerWidth, window.innerHeight);
});

refreshMenu();
showScreen('menu');
armor.startAssembly(-10);

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  bloomPass.enabled = !!save.settings.bloom;
  if (game.state === 'playing') {
    update(dt);
  } else if (game.state === 'suit') {
    game.time += dt;
    world.update(dt, game.time, player.pos);
    updateEffects(dt);
    suitBayKeys();
    updateCamera(dt);
  } else {
    game.time += dt;
    // Idle view behind the menu and pause: the suit turns slowly on the bluff
    const center = POINTS.spawn.clone().add(new THREE.Vector3(0, 1.4, 0));
    camera.position.set(center.x + Math.sin(game.time * 0.08) * 7, center.y + 2.4, center.z + Math.cos(game.time * 0.08) * 7);
    camera.lookAt(center);
    armor.root.position.copy(POINTS.spawn);
    armor.root.rotation.y = Math.PI + Math.sin(game.time * 0.2) * 0.3;
    armor.update(dt, game.time, { speed: 0, grounded: true, flying: false, thrust: 0, aim: false });
    world.update(dt, game.time, camera.position);
    updateEffects(dt);
  }
  pressed.clear();
  if (bloomPass.enabled) composer.render(dt);
  else { renderer.render(scene, camera); }
  requestAnimationFrame(frame);
}
frame();

// Test hook: only available with ?debug in the URL (used for automated checks).
if (new URLSearchParams(window.location.search).has('debug')) {
  window.__sentinel = {
    player, game, world, camera, save: () => save,
    startSea, startRange, travelToWorkshop, travelToEstate, openSuitBay, closeSuitBay, selectSuit, beginGame,
    pause, resumeGame,
  };
}
