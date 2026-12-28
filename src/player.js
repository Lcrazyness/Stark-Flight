// Suit controller: walking, jumping, thruster flight, energy, weapon draw/holster, and collision.
import * as THREE from 'three';

const GRAVITY = 24;
const RADIUS = 0.45;
const HEIGHT = 1.9;
const BOUNDS = 420;
const SPAWN = new THREE.Vector3(0, 0, 10);

const lerpAngle = (a, b, t) => {
  const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class Player {
  constructor(rig, colliders) {
    this.rig = rig;
    this.colliders = colliders;
    this.pos = SPAWN.clone();
    this.vel = new THREE.Vector3();
    this.facing = 0;
    this.speed = 0;
    this.reset();
  }

  reset() {
    this.pos.copy(SPAWN);
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.thrusting = false;
    this.boosting = false;
    this.energy = 100;
    this.health = 100;
    this.integrity = 100;
    this.equipped = 'none';
    this.equipTarget = 'none';
    this.equipTimer = 0;
    this.cooldown = 0;
    this.missiles = 6;
    this.rig.setWeapon('none');
    this.rig.root.position.copy(this.pos);
  }

  // Integrity consequences: damaged suits thrust weaker and repulsors hit softer.
  thrustMultiplier() { return this.integrity < 25 ? 0.6 : this.integrity < 50 ? 0.8 : 1; }
  repulsorMultiplier() { return this.integrity < 25 ? 0.5 : 1; }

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
    let target = onGround ? (this.boosting ? 9.5 : 5.8) : (this.boosting ? 34 : 17);
    if (this.equipped !== 'none') target *= 0.8;
    target *= this.thrustMultiplier();
    const k = 1 - Math.exp(-(onGround ? 14 : 3.5) * dt);
    this.vel.x += (wx * target - this.vel.x) * k;
    this.vel.z += (wz * target - this.vel.z) * k;

    if (onGround) {
      this.thrusting = false;
      if (inp.jumpPressed) { this.vel.y = 8.5; this.grounded = false; }
    } else {
      this.thrusting = !!inp.thrust && this.energy > 0;
      let ay = -GRAVITY;
      if (this.thrusting) ay += 30 * this.thrustMultiplier();
      if (inp.descend) ay -= 18;
      this.vel.y += ay * dt;
      this.vel.y *= 1 - 0.4 * dt;
    }

    // Energy: thrusters and boost drain, ground recharges fast, gliding recharges slowly.
    const drain = (this.thrusting ? 18 : 0) + (this.boosting && !onGround ? 28 : 0);
    if (drain > 0) this.energy = Math.max(0, this.energy - drain * dt);
    else if (!inp.thrust || onGround) this.energy = Math.min(100, this.energy + (onGround ? 30 : 5) * dt);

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
    let ground = 0;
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
}
