// Original test yard: hangar, office tower, containers, a training range and a surrounding city and hills.
import * as THREE from 'three';

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noiseTexture(base = [118, 116, 110], amp = 26) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = (Math.random() - 0.5) * amp;
    img.data[i * 4] = base[0] + v;
    img.data[i * 4 + 1] = base[1] + v;
    img.data[i * 4 + 2] = base[2] + v;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function windowTexture(rand) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#aeb8c2';
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    g.fillStyle = rand() < 0.25 ? '#ffd98a' : '#1d2a36';
    g.fillRect(x * 32 + 6, y * 32 + 8, 20, 16);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildWorld(scene) {
  const rand = mulberry32(1337);
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];   // {min, max} axis-aligned boxes used for walking and camera
  const aimables = [];    // meshes the crosshair can hit
  const hitboxes = [];    // drone hitboxes for repulsor and missile tests
  const drones = [];

  // Ground
  const groundTex = noiseTexture();
  groundTex.repeat.set(90, 90);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);
  aimables.push(ground);

  // Painted yard lanes
  const laneMat = new THREE.MeshStandardMaterial({ color: 0xe8e4d6, roughness: 0.8 });
  for (const x of [-22, 22]) {
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 90), laneMat);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(x, 0.02, -30);
    group.add(lane);
  }

  // Training range ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(17.4, 18, 96),
    new THREE.MeshBasicMaterial({ color: 0xf2c94c, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.03, -26);
  group.add(ring);

  // Buildings: [x, z, w, h, d, color, windows]
  const buildings = [
    [0, -62, 34, 12, 24, 0x6f7b86, false],   // hangar
    [-46, -20, 18, 9, 16, 0x56635d, false],  // service shed
    [46, -40, 16, 24, 14, 0xcfc7b8, true],   // office block
    [72, -70, 12, 40, 12, 0x9aa7b6, true],   // tower
    [-66, -54, 14, 18, 20, 0xb7a58c, true],  // apartments
    [-70, 20, 10, 6, 12, 0x7b6a58, true],
    [-28, 26, 8, 3.2, 3, 0xa64a2b, false],   // containers
    [32, 22, 8, 3, 3, 0x2f6b8a, false],
    [-10, 36, 8, 3, 3, 0x2f6b8a, false],
    [14, 44, 6, 3, 2.4, 0xc7a23a, false],
    [-38, 52, 6, 3, 2.4, 0x3d6b4e, false],
    [60, 10, 14, 2.2, 6, 0x8c8f93, false],   // loading dock
  ];
  for (const [x, z, w, h, d, color, windows] of buildings) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.15 });
    if (windows) {
      const wt = windowTexture(rand).clone();
      wt.needsUpdate = true;
      wt.repeat.set(Math.max(1, w / 6), Math.max(1, h / 6));
      m.map = wt;
    }
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    aimables.push(mesh);
    colliders.push({
      min: new THREE.Vector3(x - w / 2, 0, z - d / 2),
      max: new THREE.Vector3(x + w / 2, h, z + d / 2),
    });
    // Roof lip so the building reads well from the air
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4),
      new THREE.MeshStandardMaterial({ color: 0x40464e, roughness: 0.6, metalness: 0.4 }));
    lip.position.set(x, h + 0.2, z);
    group.add(lip);
  }

  // Distant city ring for skyline and horizon
  const cityMat = [0x6d7682, 0x7e8792, 0x59616b, 0x8d959e].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  for (let i = 0; i < 70; i++) {
    const a = rand() * Math.PI * 2;
    const r = 230 + rand() * 90;
    const w = 14 + rand() * 18, d = 14 + rand() * 18, h = 18 + rand() * 80;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cityMat[i % cityMat.length]);
    b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    group.add(b);
  }

  // Hills on the horizon
  const hillMat = [0x5c6b4a, 0x6e6247, 0x4c5d48].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rand() * 0.2;
    const r = 380 + rand() * 60;
    const sx = 90 + rand() * 90, sy = 22 + rand() * 40;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14), hillMat[i % 3]);
    hill.scale.set(sx, sy, sx * (0.8 + rand() * 0.4));
    hill.position.set(Math.cos(a) * r, -sy * 0.25, Math.sin(a) * r);
    group.add(hill);
  }

  // Ground console (interactable)
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(0, 0, -8);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 0.6), new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.5, metalness: 0.6 }));
  base.position.y = 0.5;
  base.castShadow = true;
  consoleGroup.add(base);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.6, 0.05), new THREE.MeshStandardMaterial({ color: 0x0b2a36, emissive: 0x2ad2ff, emissiveIntensity: 1.6 }));
  screen.position.set(0, 1.12, 0.3);
  consoleGroup.add(screen);
  group.add(consoleGroup);
  colliders.push({ min: new THREE.Vector3(-0.8, 0, -8.3), max: new THREE.Vector3(0.8, 1.0, -7.7) });
  const consolePos = new THREE.Vector3(0, 0, -8);

  // Training drones
  const droneCenter = new THREE.Vector3(0, 0, -26);
  const droneMatBase = new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.4, metalness: 0.8, emissive: 0x000000 });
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
      center() { return this.group.position; },
    };
    hitbox.userData.drone = drone;
    hitboxes.push(hitbox);
    aimables.push(hitbox);
    drones.push(drone);
    return drone;
  }
  for (let i = 0; i < 3; i++) createDrone(i);

  function placeDrone(d, time) {
    const a = d.angle + time * 0.25 * d.spin;
    d.group.position.set(droneCenter.x + Math.cos(a) * 18, 5.5 + Math.sin(time * 1.3 + d.index) * 0.4, droneCenter.z + Math.sin(a) * 18);
    d.group.rotation.y = -a + Math.PI / 2;
  }
  for (const d of drones) placeDrone(d, 0);

  return {
    colliders,
    aimables,
    hitboxes,
    drones,
    consolePos,
    groundMesh: ground,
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
    // Advances drones; returns enemy shots that were fired this frame.
    update(dt, time, playerPos) {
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
