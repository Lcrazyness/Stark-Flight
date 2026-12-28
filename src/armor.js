// Procedural armored-suit model. Every limb is a pivot so animation is joint-based.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const metal = (color, roughness = 0.3, metalness = 0.85) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

const mat = {
  hull: metal(0x1d6170, 0.28),
  hullDeep: metal(0x0b2f37, 0.42),
  copper: metal(0xb8733a, 0.22, 0.95),
  dark: metal(0x1f2228, 0.55),
  visor: new THREE.MeshStandardMaterial({ color: 0x06090d, roughness: 0.05, metalness: 0.9 }),
  glow: new THREE.MeshStandardMaterial({ color: 0x2fd3ff, emissive: 0x2fd3ff, emissiveIntensity: 2.5, roughness: 0.2 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xffa640, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
};

const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
const rbox = (w, h, d, r, m) =>
  shadowed(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), m));
const cyl = (rt, rb, h, m, seg = 16) => shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m));
const place = (obj, x, y, z, parent) => { obj.position.set(x, y, z); parent.add(obj); return obj; };
const pivot = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const lerp = (a, b, t) => a + (b - a) * t;

export function buildArmor() {
  const root = new THREE.Group();
  const body = pivot(root, 0, 0.92, 0);

  // Torso group (separate so the chest can assemble onto the hips)
  const torso = pivot(body, 0, 0, 0);
  place(rbox(0.48, 0.52, 0.28, 0.12, mat.hull), 0, 0.4, 0, torso);
  place(rbox(0.34, 0.26, 0.07, 0.05, mat.copper), 0, 0.44, 0.17, torso);
  const ring = place(cyl(0.085, 0.085, 0.04, mat.copper, 24), 0, 0.44, 0.2, torso);
  ring.rotation.x = Math.PI / 2;
  const reactor = new THREE.Mesh(new THREE.CircleGeometry(0.065, 24), mat.glow);
  place(reactor, 0, 0.44, 0.222, torso);
  place(rbox(0.36, 0.14, 0.24, 0.05, mat.dark), 0, 0.04, 0, torso);
  place(rbox(0.36, 0.44, 0.14, 0.05, mat.hullDeep), 0, 0.42, -0.2, torso);

  // Missile pods (only visible when missiles are equipped)
  const pods = pivot(body, 0, 0, 0);
  for (const s of [-1, 1]) {
    const pod = place(cyl(0.05, 0.05, 0.3, mat.dark, 12), s * 0.31, 0.8, 0.0, pods);
    pod.rotation.x = Math.PI / 2;
    const tip = place(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 12), mat.copper), s * 0.31, 0.8, 0.2, pods);
    tip.rotation.x = Math.PI / 2;
  }
  pods.visible = false;
  const missileMuzzle = place(new THREE.Object3D(), 0.31, 0.8, 0.25, pods);

  // Head
  const head = pivot(body, 0, 0.8, 0);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), mat.hull);
  helmet.scale.set(0.2, 0.25, 0.21);
  helmet.position.set(0, 0.1, 0);
  head.add(shadowed(helmet));
  place(rbox(0.2, 0.2, 0.1, 0.05, mat.copper), 0, 0.0, 0.17, head);
  place(rbox(0.16, 0.05, 0.03, 0.015, mat.visor), 0, 0.04, 0.2, head);
  place(rbox(0.12, 0.012, 0.01, 0.004, mat.glow), 0, 0.04, 0.217, head);
  place(rbox(0.03, 0.09, 0.2, 0.012, mat.copper), 0, 0.33, -0.02, head);

  // Arms
  const buildArm = (side) => {
    const sh = pivot(body, side * 0.31, 0.6, 0);
    place(rbox(0.2, 0.2, 0.22, 0.08, mat.hull), 0, 0, 0, sh);
    place(rbox(0.22, 0.06, 0.24, 0.03, mat.copper), 0, 0.1, 0, sh);
    place(rbox(0.14, 0.24, 0.14, 0.05, mat.hull), 0, -0.22, 0, sh);
    const elbow = pivot(sh, 0, -0.34, 0);
    place(rbox(0.13, 0.3, 0.14, 0.05, mat.dark), 0, -0.15, 0, elbow);
    const wrist = pivot(elbow, 0, -0.32, 0);
    place(rbox(0.15, 0.16, 0.16, 0.05, mat.copper), 0, -0.08, 0, wrist);
    return { sh, elbow, wrist };
  };
  const armL = buildArm(-1);
  const armR = buildArm(1);

  // Right-hand repulsor cannon: hidden until the repulsor is drawn
  const cannon = pivot(armR.wrist, 0, 0, 0);
  place(cyl(0.07, 0.07, 0.16, mat.copper, 20), 0, -0.2, 0, cannon);
  const palmGlow = new THREE.Mesh(new THREE.CircleGeometry(0.055, 20), mat.glow);
  palmGlow.position.set(0, -0.29, 0);
  palmGlow.rotation.x = Math.PI / 2;
  cannon.add(palmGlow);
  cannon.visible = false;
  const muzzleR = place(new THREE.Object3D(), 0, -0.33, 0, armR.wrist);

  // Legs
  const buildLeg = (side) => {
    const hip = pivot(body, side * 0.13, 0, 0);
    place(rbox(0.18, 0.42, 0.2, 0.07, mat.hull), 0, -0.21, 0, hip);
    const knee = pivot(hip, 0, -0.42, 0);
    place(rbox(0.16, 0.4, 0.18, 0.06, mat.dark), 0, -0.2, 0, knee);
    const ankle = pivot(knee, 0, -0.42, 0);
    place(rbox(0.19, 0.16, 0.34, 0.05, mat.copper), 0, 0, 0.05, ankle);
    // Boot thruster flame
    const flame = place(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 12), mat.flame), 0, -0.2, 0.05, ankle);
    flame.rotation.x = Math.PI;
    flame.visible = false;
    return { hip, knee, flame };
  };
  const legs = [buildLeg(-1), buildLeg(1)];

  // Suit-up pieces: each flies in from an offset and locks onto its home.
  const pieces = [
    { obj: legs[0].hip, offset: new THREE.Vector3(0, -0.9, 0), delay: 0.0 },
    { obj: legs[1].hip, offset: new THREE.Vector3(0, -0.9, 0), delay: 0.0 },
    { obj: torso, offset: new THREE.Vector3(0, 0, -0.9), delay: 0.5 },
    { obj: armL.sh, offset: new THREE.Vector3(-0.6, 0.1, 0), delay: 1.0 },
    { obj: armR.sh, offset: new THREE.Vector3(0.6, 0.1, 0), delay: 1.0 },
    { obj: head, offset: new THREE.Vector3(0, 1.0, 0), delay: 1.6 },
  ];
  for (const p of pieces) p.home = p.obj.position.clone();

  const rig = {
    root, body, torso, head, pods, missileMuzzle, muzzleR, cannon, armL, armR, legs,
    weapon: 'none',
    phase: 0, flyBlend: 0, aimBlend: 0,
    assembleStart: -10, assembleEnd: -10,
    setWeapon(kind) {
      this.weapon = kind;
      cannon.visible = kind === 'repulsor';
      pods.visible = kind === 'missile';
    },
    startAssembly(time) {
      this.assembleStart = time;
      this.assembleEnd = time + 2.6;
      for (const p of pieces) p.obj.position.copy(p.home).add(p.offset);
    },
    isAssembling(time) { return time < this.assembleEnd; },
    update(dt, time, s) {
      // Suit-up assembly
      if (time < this.assembleEnd) {
        for (const p of pieces) {
          const t = Math.min(1, Math.max(0, (time - this.assembleStart - p.delay) / 0.9));
          const e = 1 - Math.pow(1 - t, 3);
          p.obj.position.copy(p.home).addScaledVector(p.offset, 1 - e);
        }
      }

      // Walk cycle
      const moving = s.grounded ? s.speed : 0;
      this.phase += dt * (3 + moving * 6);
      this.flyBlend = lerp(this.flyBlend, s.flying ? 1 : 0, 1 - Math.exp(-dt * 6));
      const aimR = s.aim && this.weapon === 'repulsor';
      this.aimBlend = lerp(this.aimBlend, aimR ? 1 : 0, 1 - Math.exp(-dt * 12));

      legs.forEach((leg, i) => {
        const ph = this.phase + (i ? Math.PI : 0);
        const walkHip = Math.sin(ph) * 0.5 * moving;
        const walkKnee = -0.9 * Math.max(0, -Math.cos(ph)) * moving;
        leg.hip.rotation.x = lerp(walkHip, -0.7, this.flyBlend);
        leg.knee.rotation.x = lerp(walkKnee, -1.0, this.flyBlend);
        leg.flame.visible = s.thrust > 0.02;
        leg.flame.scale.set(1, 0.4 + s.thrust * 1.1 + Math.sin(time * 40 + i) * 0.08, 1);
      });

      const armWalk = -Math.sin(this.phase) * 0.4 * moving;
      armL.sh.rotation.x = s.aim && this.weapon === 'missile' ? -0.5 : lerp(-armWalk, 0.25, this.flyBlend);
      armR.sh.rotation.x = lerp(lerp(armWalk, -1.5, this.aimBlend), 0.25, this.flyBlend * (1 - this.aimBlend));
      armR.elbow.rotation.x = -0.1 * this.aimBlend;

      body.rotation.x = lerp(0, 0.3 * s.speed, this.flyBlend);
      torso.rotation.z = Math.sin(time * 1.6) * 0.012;
      head.rotation.y = Math.sin(time * 0.5) * 0.05;
    },
  };

  return rig;
}
