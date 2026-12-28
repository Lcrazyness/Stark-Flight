// Armored suit. The suit is authored once in code (buildArmorModel), exported to GLB by tools/export-models.html,
// and at runtime every suit is a clone of the loaded GLB. wrapArmor() finds the named joints in that GLB and drives them.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cloneModel } from './models.js';

export const PALETTES = {
  ember: { hull: 0x2b2f36, hullDeep: 0x17191e, accent: 0xe0662a, dark: 0x16181c, visor: 0x06080b, glow: 0xff8a3d, roughness: 0.42, clearcoat: 0.25 },
  tide:  { hull: 0x1d6170, hullDeep: 0x0b2f37, accent: 0xb8733a, dark: 0x1f2228, visor: 0x06090d, glow: 0x2fd3ff, roughness: 0.3, clearcoat: 0.7 },
  vanta: { hull: 0x0f1218, hullDeep: 0x07090d, accent: 0xd9e6f2, dark: 0x0b0d11, visor: 0x05070a, glow: 0x7ff0ff, roughness: 0.22, clearcoat: 1.0 },
  locked: { hull: 0x4a4f57, hullDeep: 0x2c3036, accent: 0x6b6f77, dark: 0x2a2d33, visor: 0x111316, glow: 0x555a60, roughness: 0.6, clearcoat: 0 },
};

function makeMaterials(p) {
  return {
    hull: new THREE.MeshPhysicalMaterial({ color: p.hull, roughness: p.roughness, metalness: 0.7, clearcoat: p.clearcoat, clearcoatRoughness: 0.18 }),
    hullDeep: new THREE.MeshPhysicalMaterial({ color: p.hullDeep, roughness: p.roughness + 0.15, metalness: 0.6, clearcoat: p.clearcoat * 0.5 }),
    accent: new THREE.MeshStandardMaterial({ color: p.accent, roughness: 0.2, metalness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: p.dark, roughness: 0.55, metalness: 0.5 }),
    visor: new THREE.MeshStandardMaterial({ color: p.visor, roughness: 0.04, metalness: 0.9 }),
    glow: new THREE.MeshStandardMaterial({ color: p.glow, emissive: p.glow, emissiveIntensity: 2.6, roughness: 0.2 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffa640, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
}

const shadowed = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
const rbox = (w, h, d, r, m) =>
  shadowed(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), m));
const cyl = (rt, rb, h, m, seg = 16) => shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m));
const place = (obj, x, y, z, parent) => { obj.position.set(x, y, z); parent.add(obj); return obj; };
const pivot = (parent, x, y, z, name) => { const g = new THREE.Group(); g.position.set(x, y, z); g.name = name || ''; parent.add(g); return g; };
const lerp = (a, b, t) => a + (b - a) * t;

// Helmet: a lathe-turned dome, so the silhouette is smooth instead of a scaled sphere.
function helmetGeometry() {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = -Math.PI / 2 + (i / 24) * Math.PI;
    pts.push(new THREE.Vector2(0.2 * Math.cos(a) * (0.9 + 0.1 * Math.cos(a)), 0.25 * Math.sin(a) + 0.02));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.scale(1, 1, 1.08);
  return geo;
}

// Authoring: builds the suit with named joints. Exported to GLB by tools/export-models.html.
// Parts that start hidden in game (cannon, pods, flames) are kept visible here so the exporter writes them.
export function buildArmorModel(paletteKey) {
  const p = PALETTES[paletteKey] || PALETTES.tide;
  const M = makeMaterials(p);
  const root = new THREE.Group();
  root.name = 'suit';
  const body = pivot(root, 0, 0.86, 0, 'body');

  const torso = pivot(body, 0, 0, 0, 'torso');
  place(rbox(0.48, 0.52, 0.28, 0.12, M.hull), 0, 0.4, 0, torso);
  place(rbox(0.34, 0.26, 0.07, 0.05, M.accent), 0, 0.44, 0.17, torso);
  const ring = place(cyl(0.085, 0.085, 0.04, M.accent, 32), 0, 0.44, 0.2, torso);
  ring.rotation.x = Math.PI / 2;
  const reactor = new THREE.Mesh(new THREE.CircleGeometry(0.065, 32), M.glow);
  reactor.name = 'reactor';
  place(reactor, 0, 0.44, 0.222, torso);
  place(rbox(0.36, 0.14, 0.24, 0.05, M.dark), 0, 0.04, 0, torso);
  place(rbox(0.36, 0.44, 0.14, 0.05, M.hullDeep), 0, 0.42, -0.2, torso);
  for (const s of [-1, 1]) place(rbox(0.03, 0.22, 0.14, 0.01, M.dark), s * 0.245, 0.4, 0, torso);

  const pods = pivot(body, 0, 0, 0, 'pods');
  for (const s of [-1, 1]) {
    const pod = place(cyl(0.05, 0.05, 0.3, M.dark, 16), s * 0.31, 0.8, 0.0, pods);
    pod.rotation.x = Math.PI / 2;
    const tip = place(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 16), M.accent), s * 0.31, 0.8, 0.2, pods);
    tip.rotation.x = Math.PI / 2;
  }
  place(new THREE.Object3D(), 0.31, 0.8, 0.25, pods).name = 'missileMuzzle';

  const head = pivot(body, 0, 0.8, 0, 'head');
  const helmet = shadowed(new THREE.Mesh(helmetGeometry(), M.hull));
  helmet.position.y = 0.1;
  head.add(helmet);
  place(rbox(0.2, 0.2, 0.1, 0.05, M.accent), 0, 0.0, 0.17, head);
  place(rbox(0.16, 0.05, 0.03, 0.015, M.visor), 0, 0.04, 0.2, head);
  place(rbox(0.12, 0.012, 0.01, 0.004, M.glow), 0, 0.04, 0.217, head);
  place(rbox(0.03, 0.09, 0.2, 0.012, M.accent), 0, 0.33, -0.02, head);

  const buildArm = (side, tag) => {
    const sh = pivot(body, side * 0.31, 0.6, 0, 'sh' + tag);
    place(rbox(0.2, 0.2, 0.22, 0.08, M.hull), 0, 0, 0, sh);
    place(rbox(0.22, 0.06, 0.24, 0.03, M.accent), 0, 0.1, 0, sh);
    place(rbox(0.14, 0.24, 0.14, 0.05, M.hull), 0, -0.22, 0, sh);
    const elbow = pivot(sh, 0, -0.34, 0, 'elbow' + tag);
    place(rbox(0.13, 0.3, 0.14, 0.05, M.dark), 0, -0.15, 0, elbow);
    const wrist = pivot(elbow, 0, -0.32, 0, 'wrist' + tag);
    place(rbox(0.15, 0.16, 0.16, 0.05, M.accent), 0, -0.08, 0, wrist);
    return wrist;
  };
  buildArm(-1, 'L');
  const wristR = buildArm(1, 'R');

  const cannon = pivot(wristR, 0, 0, 0, 'cannon');
  place(cyl(0.07, 0.07, 0.16, M.accent, 24), 0, -0.2, 0, cannon);
  const palmGlow = new THREE.Mesh(new THREE.CircleGeometry(0.055, 24), M.glow);
  palmGlow.position.set(0, -0.29, 0);
  palmGlow.rotation.x = Math.PI / 2;
  cannon.add(palmGlow);
  place(new THREE.Object3D(), 0, -0.33, 0, wristR).name = 'muzzleR';

  const buildLeg = (side, tag) => {
    const hip = pivot(body, side * 0.13, 0.06, 0, 'hip' + tag);
    place(rbox(0.18, 0.42, 0.2, 0.07, M.hull), 0, -0.21, 0, hip);
    const knee = pivot(hip, 0, -0.42, 0, 'knee' + tag);
    place(rbox(0.16, 0.4, 0.18, 0.06, M.dark), 0, -0.2, 0, knee);
    const ankle = pivot(knee, 0, -0.42, 0, 'ankle' + tag);
    place(rbox(0.19, 0.16, 0.34, 0.05, M.accent), 0, 0, 0.05, ankle);
    const flame = place(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 14), M.flame), 0, -0.2, 0.05, ankle);
    flame.rotation.x = Math.PI;
    flame.name = 'flame' + tag;
  };
  buildLeg(-1, 'L');
  buildLeg(1, 'R');

  return root;
}

// Runtime: wraps a suit GLB (a clone) with the rig API the game uses.
export function wrapArmor(root, paletteKey) {
  const node = (n) => {
    const o = root.getObjectByName(n);
    if (!o) throw new Error('suit model is missing node ' + n);
    return o;
  };
  const body = node('body');
  const torso = node('torso');
  const head = node('head');
  const pods = node('pods');
  const missileMuzzle = node('missileMuzzle');
  const muzzleR = node('muzzleR');
  const cannon = node('cannon');
  const armL = { sh: node('shL'), elbow: node('elbowL'), wrist: node('wristL') };
  const armR = { sh: node('shR'), elbow: node('elbowR'), wrist: node('wristR') };
  const legs = ['L', 'R'].map((t) => ({ hip: node('hip' + t), knee: node('knee' + t), flame: node('flame' + t) }));
  cannon.visible = false;
  pods.visible = false;
  legs.forEach((l) => { l.flame.visible = false; });

  const pieces = [
    { obj: legs[0].hip, offset: new THREE.Vector3(0, -0.9, 0), delay: 0.0 },
    { obj: legs[1].hip, offset: new THREE.Vector3(0, -0.9, 0), delay: 0.0 },
    { obj: torso, offset: new THREE.Vector3(0, 0, -0.9), delay: 0.5 },
    { obj: armL.sh, offset: new THREE.Vector3(-0.6, 0.1, 0), delay: 1.0 },
    { obj: armR.sh, offset: new THREE.Vector3(0.6, 0.1, 0), delay: 1.0 },
    { obj: head, offset: new THREE.Vector3(0, 1.0, 0), delay: 1.6 },
  ];
  for (const pc of pieces) pc.home = pc.obj.position.clone();

  const rig = {
    root, body, torso, head, pods, missileMuzzle, muzzleR, cannon, armL, armR, legs,
    palette: paletteKey,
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
      for (const pc of pieces) pc.obj.position.copy(pc.home).add(pc.offset);
    },
    isAssembling(time) { return time < this.assembleEnd; },
    update(dt, time, s) {
      if (time < this.assembleEnd) {
        for (const pc of pieces) {
          const t = Math.min(1, Math.max(0, (time - this.assembleStart - pc.delay) / 0.9));
          const e = 1 - Math.pow(1 - t, 3);
          pc.obj.position.copy(pc.home).addScaledVector(pc.offset, 1 - e);
        }
      }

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

// The game's suit: a fresh clone of the GLB for this palette, wrapped with the rig API.
export function makeArmor(paletteKey) {
  const key = 'suit_' + (PALETTES[paletteKey] ? paletteKey : 'tide');
  return wrapArmor(cloneModel(key), paletteKey);
}
