// Loads every GLB the game uses once at startup. Callers clone from the cache.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FILES = {
  suit_ember: 'assets/models/suit_ember.glb',
  suit_tide: 'assets/models/suit_tide.glb',
  suit_vanta: 'assets/models/suit_vanta.glb',
  suit_locked: 'assets/models/suit_locked.glb',
  drone: 'assets/models/drone.glb',
  palm: 'assets/models/palm.glb',
  cypress: 'assets/models/cypress.glb',
};

const cache = {};
const loader = new GLTFLoader();

export async function loadModels() {
  await Promise.all(Object.entries(FILES).map(async ([key, url]) => {
    const gltf = await loader.loadAsync(url);
    cache[key] = gltf.scene;
  }));
}

// A fresh copy of a loaded model. Geometry is shared; materials are shared unless a caller clones them.
export function cloneModel(key) {
  const m = cache[key];
  if (!m) throw new Error('model not loaded: ' + key);
  return m.clone(true);
}
