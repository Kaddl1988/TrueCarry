// Offline-first Zustand: alles liegt lokal (localStorage). Backup per JSON-Export in den Einstellungen.
import { defaultBag } from './data.js';

const KEY = 'truecarry.v1';
let state = null;

function defaults() {
  return {
    version: 1,
    theme: null, // null = Systemeinstellung, sonst 'daylight' | 'indoor'
    unit: 'm', // 'm' | 'yd'
    clubs: defaultBag(),
    sessions: [],
    customDrills: [],
    activeRun: null, // laufender Drill – übersteht Neuladen der Seite
    activeRoutine: null,
    lastBackup: null,
    course: null, // geladener Platz (OSM), offline nutzbar
    nearby: null, // letzte Umkreissuche { at, radiusKm, items }
    round: { holeIdx: 0, auto: true, shotStart: null },
    gpsShots: [],
    caddie: { distance: 140, windSpeed: 10, windDir: 0, elevation: 0, altitude: 100, temp: 20, refAltitude: 100, shotBearing: null, weather: null },
  };
}

function normalize(s) {
  const base = defaults();
  const out = { ...base, ...s };
  out.caddie = { ...base.caddie, ...(s.caddie ?? {}) };
  out.round = { ...base.round, ...(s.round ?? {}) };
  for (const k of ['clubs', 'sessions', 'customDrills', 'gpsShots']) if (!Array.isArray(out[k])) out[k] = base[k];
  return out;
}

export function load() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { raw = null; }
  state = raw && raw.version === 1 ? normalize(raw) : defaults();
  return state;
}

export const get = () => state;

const changeListeners = new Set();
/** Benachrichtigung bei jeder gespeicherten Änderung (z. B. für den Cloud-Sync). */
export function onChange(fn) { changeListeners.add(fn); return () => changeListeners.delete(fn); }

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Speicher voll oder gesperrt */ }
  changeListeners.forEach((fn) => { try { fn(state); } catch { /* ignore */ } });
}

/** Kompletten Zustand ersetzen (Cloud-Daten übernehmen). */
export function replace(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.clubs)) throw new Error('Ungültige Daten aus der Cloud.');
  state = normalize(data);
  save();
  return state;
}

export function update(fn) {
  fn(state);
  save();
}

export function resetAll() {
  state = { ...defaults(), theme: state?.theme ?? null, unit: state?.unit ?? 'm' };
  save();
}

/** Backup als JSON-Text. */
export function exportJSON() {
  return JSON.stringify({ app: 'TrueCarry', exportedAt: new Date().toISOString(), data: state }, null, 2);
}

/** Backup einspielen. Wirft einen Fehler mit deutscher Meldung, wenn die Datei nicht passt. */
export function importJSON(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
  const data = parsed?.app === 'TrueCarry' ? parsed.data : parsed;
  if (!data || data.version !== 1 || !Array.isArray(data.clubs)) throw new Error('Das ist kein TrueCarry-Backup.');
  state = normalize(data);
  save();
  return state;
}
