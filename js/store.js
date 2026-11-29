// Offline-first Zustand: alles liegt lokal (localStorage). Sync folgt in späteren Phasen.
import { defaultBag } from './data.js';

const KEY = 'truecarry.v1';
let state = null;

function fresh() {
  return {
    version: 1,
    theme: null, // null = Systemeinstellung, sonst 'daylight' | 'indoor'
    clubs: defaultBag(),
    sessions: [],
    caddie: { distance: 140, windSpeed: 10, windDir: 0, elevation: 0, altitude: 100, temp: 20, refAltitude: 100 },
  };
}

export function load() {
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch { state = null; }
  if (!state || state.version !== 1) state = fresh();
  state.caddie = { ...fresh().caddie, ...state.caddie };
  return state;
}

export const get = () => state;

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Speicher voll oder gesperrt */ }
}

export function update(fn) {
  fn(state);
  save();
}

export function resetAll() {
  state = fresh();
  save();
}
