// Real persistence via localStorage: settings, mission progress, and best times.
const KEY = 'sentinel.save.v1';

export function defaultSave() {
  return {
    v: 1,
    started: false,
    settings: { sensitivity: 100, invertY: false, bloom: true },
    selectedSuit: 'ember',
    missions: {},
    bestTimes: {},
    stats: { dronesDowned: 0 },
  };
}

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v === 1) {
      const base = defaultSave();
      return { ...base, ...s, settings: { ...base.settings, ...s.settings }, stats: { ...base.stats, ...s.stats }, missions: { ...s.missions }, bestTimes: { ...s.bestTimes } };
    }
  } catch (e) { /* corrupt save: fall through to a fresh one */ }
  return defaultSave();
}

export function writeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* storage full or blocked */ }
}

export function clearSave() {
  localStorage.removeItem(KEY);
}
