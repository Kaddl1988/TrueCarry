// Cloud-Sync: speichert die eigenen App-Daten im Konto (Tabelle user_data, eine Zeile pro Nutzer).
// Offline-first: Lokal wird immer sofort gespeichert, die Cloud wird kurz danach im Hintergrund aktualisiert.
// Shot-Tracer-Videos bleiben auf dem Gerät (zu groß für die Datenbank).
import * as store from './store.js';
import { getClient, getUser } from './auth.js';

const META_KEY = 'truecarry.sync';
const listeners = new Set();
let timer = 0;
let applying = false;
let status = { state: 'idle', at: null, error: null }; // idle | syncing | ok | error | offline

function readMeta() { try { return JSON.parse(localStorage.getItem(META_KEY)) ?? {}; } catch { return {}; } }
function writeMeta(m) { try { localStorage.setItem(META_KEY, JSON.stringify({ ...readMeta(), ...m })); } catch { /* ignore */ } }

export const getStatus = () => ({ ...status, lastSync: readMeta().lastSync ?? null });
export function onStatus(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function setStatus(s) { status = { ...status, ...s }; listeners.forEach((fn) => fn(getStatus())); }

/** Was in die Cloud geht: alles außer gerätebezogenem Kurzzeit-Zustand. */
export function syncable(state) {
  const { activeRun, nearby, lastBackup, ...rest } = state;
  return rest;
}

/** Sind das noch die unveränderten Startdaten (frisch installiert)? */
export function isPristine(state) {
  return !state.sessions?.length && !state.customDrills?.length && !state.gpsShots?.length && !state.clubs?.some((c) => c.history?.length);
}

/**
 * Entscheidung beim ersten Abgleich nach dem Anmelden:
 * 'push' = Gerätedaten hochladen, 'pull' = Cloud-Daten übernehmen, 'ask' = Nutzer fragen.
 */
export function decideFirstSync({ hasRemote, remoteUpdatedAt, localPristine, sameUser, dirty, lastSync }) {
  if (!hasRemote) return 'push';
  if (localPristine) return 'pull';
  if (sameUser && !dirty) return 'pull';
  if (sameUser && dirty && lastSync && new Date(remoteUpdatedAt).getTime() <= lastSync) return 'push';
  return 'ask';
}

// Jede lokale Änderung merken und (angemeldet) kurz darauf hochladen.
store.onChange(() => {
  if (applying) return;
  writeMeta({ dirty: true });
  if (getUser()) { clearTimeout(timer); timer = setTimeout(() => push().catch(() => {}), 2500); }
});

export async function pull() {
  const c = await getClient();
  const { data, error } = await c.from('user_data').select('data, updated_at').eq('user_id', getUser().id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function push() {
  const user = getUser();
  if (!user) return;
  clearTimeout(timer);
  if (!navigator.onLine) { setStatus({ state: 'offline' }); return; }
  setStatus({ state: 'syncing', error: null });
  try {
    const c = await getClient();
    const now = Date.now();
    const { error } = await c.from('user_data').upsert({ user_id: user.id, data: syncable(store.get()), updated_at: new Date(now).toISOString() });
    if (error) throw error;
    writeMeta({ lastSync: now, dirty: false, userId: user.id });
    setStatus({ state: 'ok', at: now });
  } catch (err) {
    setStatus({ state: 'error', error: err.message ?? String(err) });
    throw err;
  }
}

export function applyRemote(remote) {
  const local = store.get();
  applying = true;
  try {
    store.replace({ ...remote.data, activeRun: local.activeRun, nearby: local.nearby, lastBackup: local.lastBackup });
  } finally {
    applying = false;
  }
  writeMeta({ lastSync: Date.now(), dirty: false, userId: getUser().id });
  setStatus({ state: 'ok', at: Date.now() });
}

/**
 * Erster Abgleich nach Anmeldung / App-Start. askUser(remoteSummary) muss 'pull' oder 'push' liefern.
 * Gibt zurück, was passiert ist.
 */
export async function firstSync(askUser) {
  const user = getUser();
  if (!user) return null;
  setStatus({ state: 'syncing', error: null });
  try {
    const remote = await pull();
    const meta = readMeta();
    const local = store.get();
    let decision = decideFirstSync({
      hasRemote: Boolean(remote),
      remoteUpdatedAt: remote?.updated_at,
      localPristine: isPristine(local),
      sameUser: meta.userId === user.id,
      dirty: meta.dirty !== false,
      lastSync: meta.lastSync,
    });
    if (decision === 'ask') {
      decision = await askUser({
        updatedAt: remote.updated_at,
        sessions: remote.data?.sessions?.length ?? 0,
        clubs: remote.data?.clubs?.length ?? 0,
        localSessions: local.sessions.length,
      });
    }
    if (decision === 'pull') applyRemote(remote);
    else if (decision === 'push') await push();
    else { setStatus({ state: 'idle' }); return null; } // Dialog ohne Auswahl geschlossen: nichts überschreiben
    return decision;
  } catch (err) {
    setStatus({ state: navigator.onLine ? 'error' : 'offline', error: err.message ?? String(err) });
    return null;
  }
}

/** Beim Abmelden: Sync-Zuordnung behalten (für den nächsten Abgleich), Timer stoppen. */
export function stop() { clearTimeout(timer); setStatus({ state: 'idle' }); }
