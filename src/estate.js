// Halcyon Point estate: cantilevered house on the bluff, pool terrace, garage with workshop door,
// a flight board on the terrace, a range on the east lawn, and a separate interior workshop.
import * as THREE from 'three';
import { PLATEAU_Y } from './terrain.js';
import { makeArmor } from './armor.js';
import { cloneModel } from './models.js';

export const POINTS = {
  spawn: new THREE.Vector3(-30, PLATEAU_Y, -12),
  flightBoard: new THREE.Vector3(-74, PLATEAU_Y, -12),
  workshopDoor: new THREE.Vector3(-12, PLATEAU_Y, -40),
  range: new THREE.Vector3(40, PLATEAU_Y, -80),
  rangeConsole: new THREE.Vector3(40, PLATEAU_Y, -58),
};

const WORKSHOP_ORIGIN = new THREE.Vector3(600, 0, 600);

function box(parent, colliders, x, y, z, w, h, d, mat, solid = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  if (solid) colliders.push({ min: new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2), max: new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2) });
  return m;
}

const mats = {
  concrete: new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.85 }),
  concreteDark: new THREE.MeshStandardMaterial({ color: 0x9d9a94, roughness: 0.85 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x9fc3d1, roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.45, clearcoat: 1 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x8a6444, roughness: 0.7 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xbdb6a6, roughness: 0.9 }),
  water: new THREE.MeshPhysicalMaterial({ color: 0x3fb8d6, roughness: 0.05, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9 }),
  road: new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.9 }),
  lawn: new THREE.MeshStandardMaterial({ color: 0x5f7a3c, roughness: 1 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.5, metalness: 0.6 }),
  screen: new THREE.MeshStandardMaterial({ color: 0x0b2a36, emissive: 0x2ad2ff, emissiveIntensity: 1.6 }),
  warm: new THREE.MeshStandardMaterial({ color: 0xffe2b0, emissive: 0xffd08a, emissiveIntensity: 1.2 }),
};

export function buildEstate(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const interactive = [];

  // Lawn and driveway
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), mats.lawn);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(-20, PLATEAU_Y + 0.02, -40);
  lawn.receiveShadow = true;
  group.add(lawn);

  const drive = new THREE.Mesh(new THREE.PlaneGeometry(22, 60), mats.road);
  drive.rotation.x = -Math.PI / 2;
  drive.position.set(0, PLATEAU_Y + 0.03, -2);
  drive.receiveShadow = true;
  group.add(drive);

  // Main house: ground floor volume + cantilevered upper floor over the terrace
  box(group, colliders, -42, PLATEAU_Y + 2.1, -36, 40, 4.2, 18, mats.concrete);
  const glassWest = box(group, colliders, -62.05, PLATEAU_Y + 2.2, -36, 0.25, 3.6, 16, mats.glass, false);
  glassWest.castShadow = false;
  box(group, colliders, -54, PLATEAU_Y + 6.2, -36, 30, 0.4, 14, mats.concreteDark);
  box(group, colliders, -54, PLATEAU_Y + 8.4, -36, 30, 3.6, 14, mats.concrete);
  box(group, colliders, -69.05, PLATEAU_Y + 8.4, -36, 0.25, 3.2, 12, mats.glass, false);
  box(group, colliders, -54, PLATEAU_Y + 10.4, -36, 30, 0.4, 14, mats.concreteDark);
  // Glass band across the upper floor and a slim support column under the overhang
  box(group, colliders, -35, PLATEAU_Y + 8.4, -29.05, 20, 2.8, 0.2, mats.glass, false);
  box(group, colliders, -68, PLATEAU_Y + 3, -40, 0.7, 6, 0.7, mats.concreteDark);
  // Roof terrace with planters
  box(group, colliders, -48, PLATEAU_Y + 10.8, -36, 14, 0.2, 10, mats.wood, false);

  // Pool terrace and pool with a fenced rim
  box(group, colliders, -82, PLATEAU_Y + 0.01, -40, 36, 0.02, 30, mats.stone, false);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(18, 14), mats.water);
  water.rotation.x = -Math.PI / 2;
  water.position.set(-84, PLATEAU_Y + 0.04, -40);
  group.add(water);
  const rimY = PLATEAU_Y + 0.6;
  box(group, colliders, -84, rimY, -47.3, 19, 1.2, 0.6, mats.stone);
  box(group, colliders, -84, rimY, -32.7, 19, 1.2, 0.6, mats.stone);
  box(group, colliders, -93.7, rimY, -40, 0.6, 1.2, 14, mats.stone);
  box(group, colliders, -74.3, rimY, -40, 0.6, 1.2, 14, mats.stone);
  // Loungers and planters
  for (let i = 0; i < 3; i++) box(group, colliders, -66 - i * 3, PLATEAU_Y + 0.5, -24, 1.6, 0.4, 0.8, mats.wood, false);
  box(group, colliders, -58, PLATEAU_Y + 0.9, -50, 2.2, 1.8, 2.2, mats.concreteDark);

  // Garage wing with workshop door on its west face
  box(group, colliders, -2, PLATEAU_Y + 2.6, -40, 22, 5.2, 18, mats.concrete);
  box(group, colliders, -13.05, PLATEAU_Y + 2.3, -40, 0.2, 4.4, 8, mats.dark, false);
  const door = box(group, [], -13.1, PLATEAU_Y + 2.2, -40, 0.15, 4.2, 6.5, mats.concreteDark, false);
  door.name = 'workshopDoor';
  box(group, [], -13.2, PLATEAU_Y + 4.5, -40, 0.1, 0.25, 6.8, mats.warm, false);

  // Flight board console on the terrace (Sea Trials)
  const board = new THREE.Group();
  board.position.set(POINTS.flightBoard.x, PLATEAU_Y, POINTS.flightBoard.z);
  box(board, [], 0, 0.55, 0, 1.6, 1.1, 0.6, mats.dark, false);
  box(board, [], 0, 1.2, 0.3, 1.25, 0.6, 0.05, mats.screen, false);
  group.add(board);
  colliders.push({ min: new THREE.Vector3(POINTS.flightBoard.x - 0.8, PLATEAU_Y, POINTS.flightBoard.z - 0.3), max: new THREE.Vector3(POINTS.flightBoard.x + 0.8, PLATEAU_Y + 1.1, POINTS.flightBoard.z + 0.3) });

  // Cypress lane along the drive, palms by the terrace
  for (let i = 0; i < 8; i++) {
    const t = cloneModel('cypress');
    t.position.set(-12 + (i % 2) * 14, PLATEAU_Y, -4 - i * 7);
    group.add(t);
  }
  for (let i = 0; i < 6; i++) {
    const p = cloneModel('palm');
    p.position.set(-98 + (i % 3) * 4, PLATEAU_Y, -60 + Math.floor(i / 3) * 40 + (i * 3));
    group.add(p);
  }

  // Lights along the terrace
  for (let i = 0; i < 4; i++) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 8), mats.dark);
    lamp.position.set(-66 + i * 8, PLATEAU_Y + 0.7, -16);
    group.add(lamp);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), mats.warm);
    bulb.position.set(-66 + i * 8, PLATEAU_Y + 1.5, -16);
    group.add(bulb);
  }

  return {
    group,
    colliders,
    door,
    interactive,
    flightBoard: board,
  };
}

// The range sits on the east lawn with its own console, so it lives in the exterior group.
export function buildRangeGround(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const ring = new THREE.Mesh(new THREE.RingGeometry(17.4, 18, 96), new THREE.MeshBasicMaterial({ color: 0xf2c94c, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(POINTS.range.x, PLATEAU_Y + 0.03, POINTS.range.z);
  group.add(ring);
  const pad = new THREE.Mesh(new THREE.CircleGeometry(19, 64), mats.concreteDark);
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(POINTS.range.x, PLATEAU_Y + 0.01, POINTS.range.z);
  pad.receiveShadow = true;
  group.add(pad);
  const colliders = [];
  const c = new THREE.Group();
  c.position.copy(POINTS.rangeConsole);
  box(c, colliders, 0, 0.5, 0, 1.6, 1.0, 0.6, mats.dark);
  box(c, [], 0, 1.12, 0.3, 1.25, 0.6, 0.05, mats.screen, false);
  group.add(c);
  colliders.push({ min: new THREE.Vector3(POINTS.rangeConsole.x - 0.8, PLATEAU_Y, POINTS.rangeConsole.z - 0.3), max: new THREE.Vector3(POINTS.rangeConsole.x + 0.8, PLATEAU_Y + 1.0, POINTS.rangeConsole.z + 0.3) });
  return { group, colliders };
}

// Interior workshop: a closed room away from the exterior, entered through the garage door.
export function buildWorkshop(scene, paletteOf) {
  const group = new THREE.Group();
  group.position.copy(WORKSHOP_ORIGIN);
  scene.add(group);
  const colliders = [];
  const W = 28, D = 20, H = 6;

  // Floor, walls, ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x575c63, roughness: 0.7, metalness: 0.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xbfc4ca, roughness: 0.9 });
  box(group, colliders, 0, H / 2, -D / 2, W, H, 0.5, wallMat);
  box(group, colliders, 0, H / 2, D / 2, W, H, 0.5, wallMat);
  box(group, colliders, -W / 2, H / 2, 0, 0.5, H, D, wallMat);
  box(group, colliders, W / 2, H / 2, 0, 0.5, H, D, wallMat, true);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.9 }));
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  group.add(ceiling);

  // Exit door on the east wall (return to the garage)
  const exitDoor = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.6, 2.8), mats.warm);
  exitDoor.position.set(W / 2 - 0.3, 1.8, 0);
  group.add(exitDoor);
  // Opening through the east wall: remove the collider blocking the doorway
  colliders.pop();
  box(group, colliders, W / 2, H - 0.8, 0, 0.5, 0.4, 3.2, wallMat, false);
  box(group, colliders, W / 2, 0.8, 0, 0.5, 1.6, 3.2, wallMat, false);

  // Lights
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 2 });
  for (const x of [-8, 0, 8]) for (const z of [-5, 5]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.6), lightMat);
    l.position.set(x, H - 0.05, z);
    group.add(l);
    const pl = new THREE.PointLight(0xffe7c2, 6, 14, 1.6);
    pl.position.set(x, H - 0.6, z);
    group.add(pl);
  }

  // Workbench and tool wall along the west wall
  box(group, colliders, -W / 2 + 1.5, 0.45, 0, 2.6, 0.9, 12, mats.dark);
  box(group, colliders, -W / 2 + 0.5, H - 1.5, 0, 0.2, 2.6, 14, mats.dark, false);
  const holo = box(group, [], -W / 2 + 1.5, 1.6, -7, 1.8, 0.9, 0.08, mats.screen, false);
  holo.rotation.y = Math.PI / 2;
  // Parts crates and a barrel rack
  for (let i = 0; i < 4; i++) box(group, colliders, 8 + (i % 2) * 2.2, 0.6, -8 + Math.floor(i / 2) * 2.2, 1.6, 1.2, 1.6, mats.wood);
  // Suit-select terminal
  const term = new THREE.Group();
  term.position.set(-W / 2 + 4, 0, 8);
  box(term, colliders, 0, 0.6, 0, 1.4, 1.2, 0.8, mats.dark);
  box(term, [], 0, 1.5, 0.25, 1.3, 0.7, 0.06, mats.screen, false);
  group.add(term);
  const terminalPos = new THREE.Vector3(-W / 2 + 4, 0, 8).add(WORKSHOP_ORIGIN);

  // Suit display stands, one per suit. Locked suits show in a dim palette.
  const suitIds = ['ember', 'tide', 'vanta'];
  const displays = [];
  suitIds.forEach((id, i) => {
    const x = -6 + i * 6;
    const stand = new THREE.Group();
    stand.position.set(x, 0, -6);
    group.add(stand);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.3, 24), mats.dark);
    base.position.y = 0.15;
    stand.add(base);
    const rig = makeArmor(paletteOf(id));
    rig.root.position.set(0, 0.3, 0);
    stand.add(rig.root);
    rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    displays.push({ id, rig, stand });
  });

  // Rebuild the suit displays so locked and unlocked suits read correctly after progress changes.
  function refreshDisplays() {
    for (const d of displays) {
      d.stand.remove(d.rig.root);
      d.rig = makeArmor(paletteOf(d.id));
      d.rig.root.position.set(0, 0.3, 0);
      d.rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      d.stand.add(d.rig.root);
    }
  }

  return {
    group,
    colliders,
    origin: WORKSHOP_ORIGIN.clone(),
    refreshDisplays,
    spawn: new THREE.Vector3(WORKSHOP_ORIGIN.x - 10, 0, WORKSHOP_ORIGIN.z),
    exitPos: new THREE.Vector3(W / 2 - 1.5, 0, 0).add(WORKSHOP_ORIGIN),
    terminalPos,
    displays,
    update(dt, time) {
      for (const d of displays) {
        d.stand.rotation.y = Math.sin(time * 0.3 + d.stand.position.x) * 0.4;
        d.rig.update(dt, time, { speed: 0, grounded: true, flying: false, thrust: 0, aim: false });
      }
    },
  };
}
