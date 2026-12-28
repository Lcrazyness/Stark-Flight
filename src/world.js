// Halcyon Point world: coastal bluff, estate, range, sea-trial rings, and the interior workshop.
import * as THREE from 'three';
import { buildTerrain, buildSky, heightAt, PLATEAU_Y, SEA_Y } from './terrain.js';
import { buildEstate, buildRangeGround, buildWorkshop, POINTS } from './estate.js';
import { PALETTES } from './armor.js';
import { SUITS, isSuitUnlocked } from './suits.js';

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sea-trial waypoint rings, flown in order over the open water.
export const RING_POINTS = [
  [-150, 30, -40], [-190, 38, -10], [-232, 32, 20], [-262, 44, 52],
  [-244, 50, 90], [-204, 36, 112], [-162, 28, 96], [-140, 32, 58],
];

// Standard color for the suit preview palette: unlocked suits show their own colors, others read as locked.
const paletteFor = (save) => (id) => (isSuitUnlocked(id, save) ? PALETTES[id] ? id : 'tide' : 'locked');

export function buildWorld(scene, save) {
  const rand = mulberry32(2026);
  const sky = buildSky(scene);
  const terrain = buildTerrain(scene);
  const estate = buildEstate(scene);
  const rangeGround = buildRangeGround(scene);
  const workshop = buildWorkshop(scene, paletteFor(save));
  scene.add(workshop.group);
  workshop.group.visible = false;

  const aimables = [];
  const hitboxes = [];
  const drones = [];
  const rings = [];

  // Aimable meshes: terrain, estate, range pad
  aimables.push(terrain.group.children[0]);
  estate.group.traverse((o) => { if (o.isMesh) aimables.push(o); });
  rangeGround.group.traverse((o) => { if (o.isMesh) aimables.push(o); });

  // City cluster to the east for surroundings and skyline
  const cityMats = [0x6d7682, 0x7e8792, 0x59616b, 0x8d959e].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  const cityGroup = new THREE.Group();
  scene.add(cityGroup);
  for (let i = 0; i < 90; i++) {
    const x = 240 + rand() * 140;
    const z = -220 + rand() * 440;
    const w = 14 + rand() * 18, d = 14 + rand() * 18, h = 14 + rand() * 90;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cityMats[i % cityMats.length]);
    b.position.set(x, heightAt(x, z) + h / 2, z);
    b.castShadow = true;
    cityGroup.add(b);
  }

  // Training drones over the range
  const droneMatBase = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.4, metalness: 0.8, emissive: 0x000000 });
  const droneCenter = POINTS.range;
  function placeDrone(d, time) {
    const a = d.angle + time * 0.25 * d.spin;
    d.group.position.set(droneCenter.x + Math.cos(a) * 18, PLATEAU_Y + 5.5 + Math.sin(time * 1.3 + d.index) * 0.4, droneCenter.z + Math.sin(a) * 18);
    d.group.rotation.y = -a + Math.PI / 2;
  }
  function createDrone(index) {
    const g = new THREE.Group();
    const coreMat = droneMatBase.clone();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 14), coreMat);
    core.castShadow = true;
    g.add(core);
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.05, 8, 32),
      new THREE.MeshStandardMaterial({ color: 0xb8733a, metalness: 0.9, roughness: 0.25 }));
    ringMesh.rotation.x = Math.PI / 2.4;
    g.add(ringMesh);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xff3b2e, emissive: 0xff3b2e, emissiveIntensity: 2 }));
    eye.position.z = 0.5;
    g.add(eye);
    const hitbox = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 8), new THREE.MeshBasicMaterial());
    g.add(hitbox);
    scene.add(g);
    const drone = {
      index, group: g, core, coreMat, hitbox, hp: 100, alive: true, flash: 0, fall: 0,
      angle: index * 2.1, cooldown: 1 + index * 0.4, spin: index % 2 ? 1 : -1,
    };
    hitbox.userData.drone = drone;
    hitboxes.push(hitbox);
    aimables.push(hitbox);
    drones.push(drone);
    placeDrone(drone, 0);
  }
  for (let i = 0; i < 3; i++) createDrone(i);

  // Sea-trial rings
  RING_POINTS.forEach(([x, y, z], i) => {
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const torus = new THREE.Mesh(new THREE.TorusGeometry(4, 0.22, 12, 48),
      new THREE.MeshStandardMaterial({ color: 0x555a60, emissive: 0x000000, metalness: 0.6, roughness: 0.3 }));
    grp.add(torus);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(3.8, 40), new THREE.MeshBasicMaterial({ color: 0x2fd3ff, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }));
    grp.add(glow);
    // Face the ring toward the next waypoint for a readable course
    const next = RING_POINTS[(i + 1) % RING_POINTS.length];
    grp.lookAt(next[0], next[1], next[2]);
    scene.add(grp);
    rings.push({ index: i, pos: new THREE.Vector3(x, y, z), group: grp, torus, glow, state: 'pending' });
  });

  function setRingState(i, state) {
    const r = rings[i];
    if (!r) return;
    r.state = state;
    const done = state === 'done';
    const next = state === 'next';
    r.torus.material.color.setHex(done ? 0x3ce08a : next ? 0x2fd3ff : 0x555a60);
    r.torus.material.emissive.setHex(done ? 0x1b7a4a : next ? 0x0f6e88 : 0x000000);
    r.glow.material.opacity = next ? 0.25 : done ? 0.12 : 0;
  }

  // Exterior and workshop areas
  const exteriorGroups = [terrain.group, estate.group, rangeGround.group, cityGroup];
  const exteriorColliders = [...estate.colliders, ...rangeGround.colliders];

  const area = { name: 'exterior' };

  return {
    sky,
    terrain,
    estate,
    workshop,
    heightAt,
    seaY: SEA_Y,
    aimables,
    hitboxes,
    drones,
    rings,
    points: POINTS,
    // Only one area is visible at a time; returns what the player needs to walk around in it.
    setArea(name) {
      area.name = name;
      const inside = name === 'workshop';
      for (const g of exteriorGroups) g.visible = !inside;
      scene.add(workshop.group);
      workshop.group.visible = inside;
      sky.mesh.visible = true;
      if (inside) {
        return {
          colliders: workshop.colliders,
          groundFn: () => 0,
          spawn: workshop.spawn.clone(),
        };
      }
      return {
        colliders: exteriorColliders,
        groundFn: heightAt,
        spawn: POINTS.spawn.clone(),
      };
    },
    currentArea: () => area.name,
    setRingState,
    resetRings() { rings.forEach((r, i) => setRingState(i, i === 0 ? 'next' : 'pending')); },
    aliveCount: () => drones.filter(d => d.alive).length,
    resetDrones() {
      for (const d of drones) {
        d.alive = true; d.hp = 100; d.fall = 0; d.flash = 0;
        d.group.visible = true; d.cooldown = 1 + d.index * 0.4;
        d.coreMat.emissive.setHex(0x000000);
        placeDrone(d, 0);
      }
    },
    // Returns true if this hit killed the drone.
    damageDrone(d, dmg) {
      if (!d.alive) return false;
      d.hp -= dmg;
      d.flash = 0.15;
      d.coreMat.emissive.setHex(0xff6a3a);
      if (d.hp <= 0) { d.alive = false; d.fall = 0; return true; }
      return false;
    },
    // Advances drones and returns enemy shots fired this frame.
    update(dt, time, playerPos) {
      terrain.update(time);
      sky.update(playerPos);
      workshop.update(dt, time);
      rings.forEach((r) => { if (r.state === 'next') r.glow.material.opacity = 0.2 + Math.sin(time * 4) * 0.08; });
      const shots = [];
      for (const d of drones) {
        if (d.alive) {
          placeDrone(d, time);
          d.cooldown -= dt;
          const dist = d.group.position.distanceTo(playerPos);
          if (d.cooldown <= 0 && dist < 42) {
            d.cooldown = 1.6 + Math.random() * 0.8;
            shots.push({ from: d.group.position.clone(), to: playerPos.clone().add(new THREE.Vector3(0, 1.1, 0)) });
          }
          d.flash = Math.max(0, d.flash - dt);
          if (d.flash === 0 && d.hp > 0) d.coreMat.emissive.setHex(0x000000);
        } else if (d.fall < 2) {
          d.fall += dt;
          d.group.position.y -= dt * 9;
          d.group.rotation.z += dt * 6;
          if (d.fall >= 2) d.group.visible = false;
        }
      }
      return shots;
    },
  };
}

export { SUITS };
