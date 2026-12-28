// Authoring for non-suit props. Exported to GLB by tools/export-models.html; the game loads the GLB files.
import * as THREE from 'three';

export function buildDroneModel() {
  const g = new THREE.Group();
  g.name = 'drone';
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.6, 20, 14),
    new THREE.MeshStandardMaterial({ color: 0x3a4048, roughness: 0.4, metalness: 0.8 }));
  core.name = 'core';
  g.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.05, 8, 32),
    new THREE.MeshStandardMaterial({ color: 0xb8733a, metalness: 0.9, roughness: 0.25 }));
  ring.name = 'ring';
  ring.rotation.x = Math.PI / 2.4;
  g.add(ring);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xff3b2e, emissive: 0xff3b2e, emissiveIntensity: 2 }));
  eye.name = 'eye';
  eye.position.z = 0.5;
  g.add(eye);
  return g;
}

export function buildPalmModel() {
  const g = new THREE.Group();
  g.name = 'palm';
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3e6b3a, roughness: 0.7, side: THREE.DoubleSide });
  const h = 8;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, h, 8), trunkMat);
  trunk.name = 'trunk';
  trunk.position.y = h / 2;
  g.add(trunk);
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.5, 4, 4, 1, true), leafMat);
    leaf.geometry.translate(0, -2, 0);
    leaf.name = 'leaf' + i;
    leaf.position.set(0, h, 0);
    leaf.rotation.set(0.9, (i / 7) * Math.PI * 2, 0);
    leaf.scale.set(1, 1, 0.35);
    g.add(leaf);
  }
  return g;
}

export function buildCypressModel() {
  const g = new THREE.Group();
  g.name = 'cypress';
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1, 6), new THREE.MeshStandardMaterial({ color: 0x5a4632 }));
  trunk.name = 'trunk';
  trunk.position.y = 0.5;
  g.add(trunk);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(1.5, 7, 10), new THREE.MeshStandardMaterial({ color: 0x2f4f36, roughness: 0.9 }));
  crown.name = 'crown';
  crown.position.y = 4;
  g.add(crown);
  return g;
}
