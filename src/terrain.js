// Coastal bluff terrain, animated ocean, and gradient sky for the Halcyon coast.
import * as THREE from 'three';

export const PLATEAU_Y = 4;     // height of the estate bluff
export const SEA_Y = -2.5;      // sea surface height

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Single source of truth for ground height. Flat bluff in the middle, cliffs to the sea in the west,
// rolling hills toward the horizon in the east and north.
export function heightAt(x, z) {
  const d = Math.hypot(x - 0, z + 30);
  let h = PLATEAU_Y;
  h -= 10 * smooth(-100, -120, x);                       // cliff down to the sea
  h -= Math.max(0, -120 - x) * 0.08;                     // sea floor deepens
  const rough = smooth(160, 320, d);
  h += rough * (Math.sin(x * 0.011) * 9 + Math.cos(z * 0.013) * 7 + (d - 160) * 0.05);
  return h;
}

function palette(h, slope) {
  // Sand near the sea, dry grass on the bluff, rock on steep faces
  if (h < 1.0) return new THREE.Color(0xcdb98c);
  if (slope > 0.45) return new THREE.Color(0x7d7468);
  if (h < 3.4) return new THREE.Color(0x8a9462);
  return new THREE.Color(0x66753f);
}

export function buildTerrain(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const size = 1000, seg = 220;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const e = 0.6;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const dx = heightAt(x + e, z) - heightAt(x - e, z);
    const dz = heightAt(x, z + e) - heightAt(x, z - e);
    const ny = 1 / Math.sqrt(1 + (dx / (2 * e)) ** 2 + (dz / (2 * e)) ** 2);
    const c = palette(h, 1 - ny);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  terrain.receiveShadow = true;
  group.add(terrain);

  // Ocean with vertex waves and a glossy surface
  const oceanGeo = new THREE.PlaneGeometry(1400, 1400, 140, 140);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b5b7a, roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08,
    transparent: true, opacity: 0.93,
  });
  const uniforms = { uTime: { value: 0 } };
  oceanMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float w1 = sin(position.x * 0.045 + uTime * 1.1) * 0.35;
       float w2 = sin(position.z * 0.07 - uTime * 0.9) * 0.25;
       float w3 = sin((position.x + position.z) * 0.13 + uTime * 2.1) * 0.12;
       transformed.y += w1 + w2 + w3;`
    );
  };
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.y = SEA_Y;
  ocean.receiveShadow = true;
  group.add(ocean);

  return {
    group,
    heightAt,
    update(time) { uniforms.uTime.value = time; },
  };
}

export function buildSky(scene) {
  const geo = new THREE.SphereGeometry(900, 32, 16);
  const sunDir = new THREE.Vector3(-0.45, 0.42, 0.78).normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x3d7fb8) },
      horizon: { value: new THREE.Color(0xf0d6a8) },
      sunDir: { value: sunDir },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(horizon, top, pow(h, 0.5));
        float s = max(dot(normalize(vDir), sunDir), 0.0);
        col += vec3(1.0, 0.85, 0.6) * (pow(s, 6.0) * 0.35 + pow(s, 400.0) * 1.5);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  scene.add(sky);
  return {
    mesh: sky,
    horizon: new THREE.Color(0xf0d6a8),
    update(camPos) { sky.position.copy(camPos); },
  };
}

// Simple palm tree for the coast.
export function makePalm(seed = 0) {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x3e6b3a, roughness: 0.7, side: THREE.DoubleSide });
  const h = 7 + (seed % 3);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, h, 8), trunkMat);
  trunk.position.y = h / 2;
  trunk.rotation.z = ((seed % 5) - 2) * 0.04;
  trunk.castShadow = true;
  g.add(trunk);
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.5, 4, 4, 1, true), leafMat);
    leaf.geometry.translate(0, -2, 0);
    leaf.position.set(0, h, 0);
    leaf.rotation.set(0.9, (i / 7) * Math.PI * 2 + seed, 0);
    leaf.scale.set(1, 1, 0.35);
    leaf.castShadow = true;
    g.add(leaf);
  }
  return g;
}

export function makeCypress(seed = 0) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 1, 6), new THREE.MeshStandardMaterial({ color: 0x5a4632 }));
  trunk.position.y = 0.5;
  g.add(trunk);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(1.3 + (seed % 3) * 0.2, 6 + (seed % 4), 10),
    new THREE.MeshStandardMaterial({ color: 0x2f4f36, roughness: 0.9 }));
  crown.position.y = 4;
  crown.castShadow = true;
  g.add(crown);
  return g;
}
