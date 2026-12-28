// SENTINEL: Ascent — entry point, game loop, input, combat, mission flow, menus and HUD.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildArmor } from './armor.js';
import { buildWorld } from './world.js';
import { Player } from './player.js';
import { loadSave, writeSave, defaultSave, clearSave } from './save.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');

// ---------- Renderer, scene, lights ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const SKY = 0x9db7cc;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 140, 520);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1200);
scene.add(new THREE.HemisphereLight(0xcfe3f5, 0x3b3226, 0.7));
const sun = new THREE.DirectionalLight(0xffe6c2, 2.4);
sun.position.set(80, 120, 60);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 400 });
sun.shadow.bias = -0.0008;
scene.add(sun);

// ---------- World and suit ----------
const world = buildWorld(scene);
const armor = buildArmor();
scene.add(armor.root);
const player = new Player(armor, world.colliders);

// ---------- Game state ----------
let save = loadSave();
const game = {
  state: 'menu',          // menu | playing | paused
  time: 0,
  camYaw: 0,
  camPitch: 0.25,
  mission: null,          // 'range' while active
  missionActive: false,
  missionStart: 0,
  missionDone: false,
  downed: false,
  downTimer: 0,
  hurtTimer: 0,
  lastHit: -99,
  lockedOn: false,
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
  if (e.code === 'Escape' && game.state === 'playing') pause();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => { keys.clear(); mouse.left = false; mouse.right = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('click', () => {
  if (game.state === 'playing' && !document.pointerLockElement) canvas.requestPointerLock();
});
canvas.addEventListener('mousedown', (e) => {
  if (game.state !== 'playing') return;
  if (e.button === 0) mouse.left = true;
  if (e.button === 2) { mouse.right = true; mouse.rightPressed = true; }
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
const beamMat = (color) => new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
function addBeam(a, b, color, life) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const line = new THREE.Line(geo, beamMat(color));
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
  ray.far = 600;
  const hits = ray.intersectObjects(world.aimables, false)
    .filter(h => !h.object.userData.drone || h.object.userData.drone.alive);
  if (hits.length) {
    return { point: hits[0].point.clone(), drone: hits[0].object.userData.drone || null };
  }
  return { point: ray.ray.at(300, new THREE.Vector3()), drone: null };
}
function pointInColliders(p) {
  for (const b of world.colliders) {
    if (p.x >= b.min.x && p.x <= b.max.x && p.z >= b.min.z && p.z <= b.max.z && p.y <= b.max.y && p.y >= 0) return true;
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

// ---------- Combat ----------
function onDroneKilled(drone) {
  save.stats.dronesDowned++;
  writeSave(save);
  toast('DRONE DOWN');
  addBlast(drone.group.position.clone(), 2.2, 0xffa040, 0.45);
  if (game.missionActive && world.aliveCount() === 0) completeRange();
}
function damageDrone(drone, dmg) {
  if (world.damageDrone(drone, dmg)) onDroneKilled(drone);
}

function fireRepulsor(aim) {
  const origin = new THREE.Vector3();
  armor.muzzleR.getWorldPosition(origin);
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
  if (hitDrone && hitDrone.alive) {
    damageDrone(hitDrone, 26 * player.repulsorMultiplier());
    addBlast(end, 0.5, 0xbff4ff, 0.15);
  }
}

function fireMissile(aim) {
  if (player.missiles <= 0) return;
  player.missiles--;
  player.cooldown = 0.9;
  const origin = new THREE.Vector3();
  armor.missileMuzzle.getWorldPosition(origin);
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
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    p.vel.y -= 3 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    const pos = p.mesh.position;
    let hit = p.life <= 0 || pos.y < 0.2 || pointInColliders(pos);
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
  player.reset();
  armor.startAssembly(game.time);
  game.downed = false;
  $('downOverlay').classList.remove('show');
  toast('SUIT REBOOTED — back in the yard');
}

// ---------- Mission ----------
function startRange() {
  world.resetDrones();
  game.mission = 'range';
  game.missionActive = true;
  game.missionStart = game.time;
  toast('RANGE CLEARANCE — ground the three training drones.', 3.5);
}
function completeRange() {
  game.missionActive = false;
  game.missionDone = true;
  const t = game.time - game.missionStart;
  save.missions.range = true;
  if (!save.bestTimes.range || t < save.bestTimes.range) save.bestTimes.range = t;
  save.started = true;
  writeSave(save);
  toast(`MISSION COMPLETE — ${t.toFixed(1)}s. Missile pods are now installed.`, 5);
}

function missionLines() {
  if (game.missionActive) {
    const left = world.aliveCount();
    return [`Ground the training drones: ${left} of 3 left`, 'Hold Space in the air to thrust'];
  }
  if (game.missionDone || save.missions.range) {
    return ['Range cleared', 'Missile pods installed (press 2)', 'Press E at the console to run it again'];
  }
  return ['Walk to the Range Console and press E', 'Press 1 to draw the repulsor, then hold left mouse'];
}

// ---------- Update ----------
function update(dt) {
  game.time += dt;
  const sens = (save.settings.sensitivity / 100) * 0.0025;
  const pitchSign = save.settings.invertY ? 1 : -1;
  if (document.pointerLockElement === canvas) {
    game.camYaw -= mouse.dx * sens;
    game.camPitch = clamp(game.camPitch + pitchSign * mouse.dy * sens, -0.35, 1.1);
  }
  mouse.dx = mouse.dy = 0;

  const locked = armor.isAssembling(game.time) || game.downed;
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

  // Weapon selection: each key toggles draw/holster
  if (pressed.has('Digit1')) requestWeapon('repulsor');
  if (pressed.has('Digit2')) requestWeapon('missile');
  if (pressed.has('Digit0')) requestWeapon('none');

  // Console interaction
  const nearConsole = player.pos.distanceTo(world.consolePos) < 3.2;
  if (nearConsole && pressed.has('KeyE') && !game.missionActive) startRange();

  // Firing
  if (!locked && document.pointerLockElement === canvas) {
    const aim = computeAim();
    game.lockedOn = !!aim.drone && aim.drone.alive;
    if (player.equipped === 'repulsor' && mouse.left && player.canFire('repulsor')) fireRepulsor(aim);
    if (player.equipped === 'missile' && mouse.rightPressed && player.canFire('missile')) fireMissile(aim);
  }

  // Enemy drones
  const shots = world.update(dt, game.time, player.pos);
  for (const s of shots) {
    addBeam(s.from, s.to, 0xff5544, 0.1);
    if (!game.downed && Math.random() < 0.3) damagePlayer(7);
  }

  updateProjectiles(dt);
  updateEffects(dt);

  // Health regen after a quiet period
  if (!game.downed && game.time - game.lastHit > 5 && player.health < 100) {
    player.health = Math.min(100, player.health + 4 * dt);
  }
  if (game.hurtTimer > 0) game.hurtTimer = Math.max(0, game.hurtTimer - dt);
  if (game.downed) {
    game.downTimer -= dt;
    if (game.downTimer <= 0) respawn();
  }

  updateCamera(dt);
  updateHUD();
  mouse.rightPressed = false;
}

function requestWeapon(kind) {
  if (kind === 'missile' && !save.missions.range) {
    toast('Missile pods are not installed yet — clear the Range first.');
    return;
  }
  const target = player.requestWeapon(kind);
  if (target === 'none') toast('Weapon holstered');
  else toast(`Drawing ${target === 'repulsor' ? 'repulsor' : 'missile pods'}...`, 0.8);
}

function updateCamera(dt) {
  const target = player.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
  const cp = Math.cos(game.camPitch), sp = Math.sin(game.camPitch);
  const dir = new THREE.Vector3(Math.sin(game.camYaw) * cp, sp, Math.cos(game.camYaw) * cp);
  const maxDist = player.thrusting ? 5.6 : 4.6;
  let dist = maxDist;
  // Keep the camera outside walls
  for (let s = maxDist; s > 1.2; s -= 0.2) {
    if (pointInColliders(target.clone().addScaledVector(dir, s))) { dist = Math.max(1.2, s - 0.4); break; }
  }
  const desired = target.clone().addScaledVector(dir, dist);
  camera.position.lerp(desired, 1 - Math.exp(-dt * 12));
  camera.lookAt(target.x, target.y + 0.2, target.z);
  const boostFov = player.boosting ? 80 : 70;
  camera.fov += (boostFov - camera.fov) * (1 - Math.exp(-dt * 4));
  camera.updateProjectionMatrix();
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
function updateHUD() {
  setStyle('barHealth', 'width', `${player.health}%`);
  setStyle('barIntegrity', 'width', `${player.integrity}%`);
  setStyle('barEnergy', 'width', `${player.energy}%`);
  setText('alt', player.pos.y.toFixed(1));
  setText('spd', player.speed.toFixed(1));
  const state = player.grounded ? (player.speed > 7 ? 'RUNNING' : 'GROUNDED')
    : player.thrusting ? (player.boosting ? 'BOOST FLIGHT' : 'FLIGHT') : 'FALLING';
  setText('state', state);
  setText('wState', player.weaponState);
  setText('missiles', String(player.missiles));
  $('wRepulsor').classList.toggle('active', player.equipped === 'repulsor');
  $('wMissile').classList.toggle('active', player.equipped === 'missile');
  $('wMissile').classList.toggle('locked', !save.missions.range);
  $('crosshair').classList.toggle('lock', game.lockedOn);
  $('hurt').style.opacity = String(Math.min(1, game.hurtTimer / 0.35) * 0.6);

  setText('missionTitle', 'RANGE CLEARANCE');
  const lines = missionLines();
  const objKey = lines.join('|');
  if (hudCache.obj !== objKey) {
    hudCache.obj = objKey;
    $('objectives').innerHTML = lines.map(l => `<li>${l}</li>`).join('');
  }

  const nearConsole = player.pos.distanceTo(world.consolePos) < 3.2;
  const prompt = nearConsole && !game.missionActive
    ? (save.missions.range ? 'E — RUN RANGE CLEARANCE AGAIN' : 'E — START RANGE CLEARANCE')
    : '';
  setText('prompt', prompt);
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
  $('bestRange').textContent = save.bestTimes.range
    ? `Best Range Clearance: ${save.bestTimes.range.toFixed(1)}s` : 'Best Range Clearance: —';
  $('dronesDowned').textContent = `Training drones downed: ${save.stats.dronesDowned}`;
}

function beginGame(fresh) {
  if (fresh) {
    const settings = save.settings;
    save = defaultSave();
    save.settings = settings;
    save.started = true;
    writeSave(save);
    game.mission = null;
    game.missionDone = false;
    game.missionActive = false;
    world.resetDrones();
  }
  player.reset();
  armor.startAssembly(game.time);
  game.downed = false;
  $('downOverlay').classList.remove('show');
  game.state = 'playing';
  showScreen(null);
  setHud(true);
  canvas.requestPointerLock();
  toast(fresh ? 'Welcome to the yard. Suit-up sequence running...' : 'Suit online. Welcome back.', 3);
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
      if (save.started && !confirm('Start a new campaign? Mission progress will be reset. Settings are kept.')) return;
      beginGame(true);
    }
    if (a === 'continue') beginGame(false);
    if (a === 'resume') resumeGame();
    if (a === 'quit') quitToMenu();
  });
});
$('sens').addEventListener('input', (e) => {
  save.settings.sensitivity = Number(e.target.value);
  $('sensLabel').textContent = `${save.settings.sensitivity}%`;
  writeSave(save);
});
$('invert').addEventListener('change', (e) => {
  save.settings.invertY = e.target.checked;
  writeSave(save);
});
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
});

refreshMenu();
showScreen('menu');
armor.startAssembly(-10); // suit idles fully assembled behind the menu

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (game.state === 'playing') update(dt);
  else {
    game.time += dt;
    armor.update(dt, game.time, { speed: 0, grounded: true, flying: false, thrust: 0, aim: false });
    updateEffects(dt);
  }
  // Idle camera orbit behind the menu
  if (game.state !== 'playing') {
    const center = new THREE.Vector3(0, 1.0, 10);
    camera.position.set(center.x + Math.sin(game.time * 0.1) * 6, 2.6, center.z + Math.cos(game.time * 0.1) * 6);
    camera.lookAt(center);
    armor.root.position.set(0, 0, 10);
    armor.root.rotation.y = Math.PI + Math.sin(game.time * 0.2) * 0.3;
  }
  pressed.clear();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
