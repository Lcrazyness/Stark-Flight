// Suit progression. Stats feed the Player directly; unlocks come from completed missions.
export const SUITS = {
  ember: {
    id: 'ember',
    name: 'EMBER Mk-1',
    blurb: 'Heavy first-generation frame. Slow to turn, tough to kill, no missile mounts.',
    unlock: null,                 // available from the start
    stats: { integrity: 120, energy: 90, thrust: 0.85, boost: 0.9, speed: 0.9, repulsor: 22, missiles: 0 },
  },
  tide: {
    id: 'tide',
    name: 'TIDE Mk-2',
    blurb: 'Balanced frame with missile pods. The reliable all-rounder.',
    unlock: 'range',              // unlocked by Range Clearance
    stats: { integrity: 100, energy: 100, thrust: 1.0, boost: 1.0, speed: 1.0, repulsor: 26, missiles: 6 },
  },
  vanta: {
    id: 'vanta',
    name: 'VANTA Mk-3',
    blurb: 'Light, fast, and expensive. Thin armor, big thrusters, deep magazine.',
    unlock: 'sea_trials',         // unlocked by Sea Trials
    stats: { integrity: 80, energy: 120, thrust: 1.25, boost: 1.25, speed: 1.15, repulsor: 30, missiles: 10 },
  },
};

export const SUIT_ORDER = ['ember', 'tide', 'vanta'];

export function isSuitUnlocked(id, save) {
  const s = SUITS[id];
  if (!s) return false;
  return s.unlock === null || !!save.missions[s.unlock];
}
