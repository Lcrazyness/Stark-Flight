// Suit controller: walking, jumping, thruster flight, energy, weapon draw/holster, terrain and collision.
import * as THREE from 'three';

const GRAVITY = 24;
const RADIUS = 0.45;
const HEIGHT = 1.9;
const BOUNDS = 1000;   // wide enough for the workshop, which sits away from the estate
const SEA_Y = -2.5;

const lerpAngle = (a, b, t) => {
  const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Player {
  constructor(rig) {
    this.rig = rig;
    this.colliders = [];
    this.groundFn = () => 0;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.facing = 0;
    this.speed = 0;
    this.suitStats = null;
    this.applySuit({ integrity: 100, energy: 100, thrust: 1, boost: 1, speed: 1, repulsor: 26, missiles: 6 });
    this.reset(new THREE.Vector3(0, 0, 0));
  }

  // Stats come from the equipped suit (see suits.js).
  applySuit(stats) {
    this.suitStats = stats;
    this.maxIntegrity = stats.integrity;
    this.maxEnergy = stats.energy;
    this.thrustPower = stats.thrust;
    this.boostPower = stats.boost;
    this.speedFactor = stats.speed;
    this.repulsorDamage = stats.repulsor;
    this.maxMissiles = stats.missiles;
  }

  setEnvironment(colliders, groundFn) {
    this.colliders = colliders;
    this.groundFn = groundFn;
  }

  reset(spawn) {
    if (spawn) this.pos.copy(spawn);
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.thrusting = false;
    this.boosting = false;
    this.health = 100;
    this.integrity = this.maxIntegrity;
    this.energy = this.maxEnergy;
    this.equipped = 'none';
    this.equipTarget = 'none';
    this.equipTimer = 0;
    this.cooldown = 0;
    this.missiles = this.maxMissiles;
    this.rig.setWeapon('none');
    this.rig.root.position.copy(this.pos);
  }

  // Integrity consequences: damaged suits thrust weaker and repulsors hit softer.
  get integrityPct() { return this.integrity / this.maxIntegrity; }
  thrustMultiplier() { return this.integrityPct < 0.25 ? 0.6 : this.integrityPct < 0.5 ? 0.8 : 1; }
  repulsorMultiplier() { return this.integrityPct < 0.25 ? 0.5 : 1; }

  // Press once to draw, press again to holster. Drawing takes time; holstering is instant.
  requestWeapon(kind) {
    const isOn = this.equipped === kind || (this.equipTimer > 0 && this.equipTarget === kind);
    this.equipTarget = isOn ? 'none' : kind;
    this.equipped = 'none';
    this.rig.setWeapon('none');
    this.equipTimer = this.equipTarget === 'none' ? 0 : 0.45;
    return this.equipTarget;
  }

  get weaponState() {
    if (this.equipTimer > 0) return `DRAWING ${this.equipTarget.toUpperCase()}`;
    return this.equipped === 'none' ? 'HOLSTERED' : `${this.equipped.toUpperCase()} READY`;
  }

  canFire(kind) {
    return this.equipped === kind && this.equipTimer <= 0 && this.cooldown <= 0 && (kind !== 'missile' || this.missiles > 0);
  }

  update(dt, inp, camYaw, time) {
    if (this.equipTimer > 0) {
      this.equipTimer -= dt;
      if (this.equipTimer <= 0) {
        this.equipTimer = 0;
        this.equipped = this.equipTarget;
        this.rig.setWeapon(this.equipped);
      }
    }
    this.cooldown = Math.max(0, this.cooldown - dt);

    // Camera-relative wish direction
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    const mx = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const mz = (inp.forward ? 1 : 0) - (inp.back ? 1 : 0);
    let wx = fx * mz + rx * mx, wz = fz * mz + rz * mx;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }

    const onGround = this.grounded;
    this.boosting = !!inp.boost && (onGround || this.energy > 0);
    let target = onGround ? (this.boosting ? 9.5 : 5.8) : (this.boosting ? 34 * this.boostPower : 17);
    if (this.equipped !== 'none') target *= 0.8;
    target *= this.thrustMultiplier() * this.speedFactor;
    const k = 1 - Math.exp(-(onGround ? 14 : 3.5) * dt);
    this.vel.x += (wx * target - this.vel.x) * k;
    this.vel.z += (wz * target - this.vel.z) * k;

    if (onGround) {
      this.thrusting = false;
      if (inp.jumpPressed) { this.vel.y = 8.5; this.grounded = false; }
    } else {
      this.thrusting = !!inp.thrust && this.energy > 0;
      let ay = -GRAVITY;
      if (this.thrusting) ay += 30 * this.thrustPower * this.thrustMultiplier();
      if (inp.descend) ay -= 18;
      this.vel.y += ay * dt;
      this.vel.y *= 1 - 0.4 * dt;
    }

    // Energy: thrusters and boost drain, ground recharges fast, gliding recharges slowly.
    const drain = (this.thrusting ? 18 : 0) + (this.boosting && !onGround ? 28 : 0);
    if (drain > 0) this.energy = Math.max(0, this.energy - drain * dt);
    else if (!inp.thrust || onGround) this.energy = Math.min(this.maxEnergy, this.energy + (onGround ? 30 : 5) * dt);

    // Integrate and resolve collisions
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;
    this.resolveHorizontal();
    this.resolveVertical();
    this.pos.x = clamp(this.pos.x, -BOUNDS, BOUNDS);
    this.pos.z = clamp(this.pos.z, -BOUNDS, BOUNDS);

    this.speed = Math.hypot(this.vel.x, this.vel.z);

    // Facing: aim with the camera when armed, otherwise turn toward travel direction
    const aiming = this.equipped !== 'none';
    let targetFacing = this.facing;
    if (aiming) targetFacing = camYaw + Math.PI;
    else if (this.speed > 0.6) targetFacing = Math.atan2(this.vel.x, this.vel.z);
    this.facing = lerpAngle(this.facing, targetFacing, 1 - Math.exp(-dt * 10));

    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.facing;
    this.rig.update(dt, time, {
      speed: clamp(this.speed / 16, 0, 1),
      grounded: this.grounded,
      flying: !this.grounded && this.thrusting,
      thrust: this.thrusting ? 1 : 0,
      aim: aiming,
    });
  }

  resolveHorizontal() {
    for (const b of this.colliders) {
      if (b.max.y <= this.pos.y + 0.5) continue;       // low enough to step or stand on
      if (this.pos.y + HEIGHT <= b.min.y) continue;     // above us
      const cx = clamp(this.pos.x, b.min.x, b.max.x);
      const cz = clamp(this.pos.z, b.min.z, b.max.z);
      const dx = this.pos.x - cx, dz = this.pos.z - cz;
      const d = Math.hypot(dx, dz);
      if (d >= RADIUS) continue;
      if (d < 1e-5) {
        const left = this.pos.x - b.min.x, right = b.max.x - this.pos.x;
        const back = this.pos.z - b.min.z, front = b.max.z - this.pos.z;
        const m = Math.min(left, right, back, front);
        if (m === left) this.pos.x = b.min.x - RADIUS;
        else if (m === right) this.pos.x = b.max.x + RADIUS;
        else if (m === back) this.pos.z = b.min.z - RADIUS;
        else this.pos.z = b.max.z + RADIUS;
      } else {
        const push = (RADIUS - d) / d;
        this.pos.x += dx * push;
        this.pos.z += dz * push;
      }
    }
  }

  resolveVertical() {
    let ground = this.groundFn(this.pos.x, this.pos.z);
    for (const b of this.colliders) {
      if (this.pos.x < b.min.x - RADIUS || this.pos.x > b.max.x + RADIUS) continue;
      if (this.pos.z < b.min.z - RADIUS || this.pos.z > b.max.z + RADIUS) continue;
      if (b.max.y <= this.pos.y + 0.5 && b.max.y > ground) ground = b.max.y;
    }
    if (this.pos.y <= ground) {
      this.pos.y = ground;
      if (this.vel.y < 0) this.vel.y = 0;
      this.grounded = true;
    } else if (this.pos.y - ground < 0.05 && this.vel.y <= 0.5) {
      this.pos.y = ground;
      this.vel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
  }

  // Splashing into the sea ends a flight attempt.
  get inSea() { return this.pos.y < SEA_Y - 0.5; }
}
