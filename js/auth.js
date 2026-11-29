// Konto: Registrieren (Vorname, Nachname, E-Mail, Passwort), Anmelden, Passwort vergessen/zurücksetzen,
// Profil, Abmelden, Konto löschen. Backend: Supabase Auth. Der Client wird erst bei Bedarf geladen,
// damit die App offline und ohne Konto genauso schnell startet.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
let client = null;
let clientPromise = null;
let session = null;
const listeners = new Set();

/** Konten sind immer verfügbar: mit Supabase echt, sonst im lokalen Demo-Modus. */
export const isConfigured = () => true;
/** Demo-Modus: kein Backend eingetragen → Konten nur lokal im Browser (zum Testen). */
export const isDemo = () => (client ? Boolean(client.demo) : !(SUPABASE_URL && SUPABASE_ANON_KEY));

/** Für Tests: eigenen (Fake-)Client einsetzen. */
export function _setClient(c) { client = c; clientPromise = Promise.resolve(c); }

export async function getClient() {
  if (client) return client;
  if (!(SUPABASE_URL && SUPABASE_ANON_KEY)) {
    clientPromise ??= import('./local-auth.js').then((m) => { client = m.createLocalClient(); return client; });
    return clientPromise;
  }
  clientPromise ??= import(/* @vite-ignore */ CDN).then(({ createClient }) => {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      // „implicit“: Links aus E-Mails funktionieren auch auf einem anderen Gerät als dem, auf dem sie angefordert wurden.
      auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true, storageKey: 'truecarry-auth' },
    });
    return client;
  }).catch(() => {
    clientPromise = null;
    throw new Error('Keine Verbindung zum Konto-Dienst. Bist du online?');
  });
  return clientPromise;
}

/** Gibt es (vermutlich) eine gespeicherte Anmeldung? Ohne Netzwerk prüfbar. */
export const hasStoredSession = () => {
  try { return Boolean(localStorage.getItem('truecarry-auth')); } catch { return false; }
};

export const getSession = () => session;
export const getUser = () => session?.user ?? null;
export function onAuthChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = (event) => listeners.forEach((fn) => fn(event, session));

let initialized = null;
/** Startet die Anmeldung (verarbeitet auch Links aus E-Mails). Mehrfach aufrufbar. */
export function init() {
  initialized ??= (async () => {
    const c = await getClient();
    const { data } = await c.auth.getSession();
    session = data.session;
    c.auth.onAuthStateChange((event, s) => { session = s; emit(event); });
    emit('INITIAL_SESSION');
    return session;
  })().catch((err) => { initialized = null; throw err; });
  return initialized;
}

export const appUrl = () => `${location.origin}${location.pathname}`;
/** Rolle aus app_metadata (vom Nutzer nicht änderbar). Standard: Mitglied. */
export const getRole = (user = getUser()) => (user?.app_metadata?.role === 'admin' ? 'admin' : 'member');
export const isAdmin = (user = getUser()) => getRole(user) === 'admin';
export const ROLE_LABELS = { member: 'Mitglied', admin: 'Admin' };

/** Verwaltungs-Funktionen (nur Demo-Modus; bei Supabase im Dashboard). */
export async function adminApi() {
  const c = await getClient();
  return c.admin ?? null;
}

/** Demo-Modus: öffnet den „Link aus der E-Mail“ zum Zurücksetzen direkt. */
export const openDemoRecovery = (email) => run((c) => c.openRecovery(email));

export const fullName = (user) => [user?.user_metadata?.first_name, user?.user_metadata?.last_name].filter(Boolean).join(' ');

/* ---------- Eingaben prüfen (rein, testbar) ---------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateRegistration({ firstName, lastName, email, password, password2, consent }) {
  const errors = {};
  if (!firstName?.trim()) errors.firstName = 'Bitte gib deinen Vornamen an.';
  else if (firstName.trim().length > 50) errors.firstName = 'Höchstens 50 Zeichen.';
  if (!lastName?.trim()) errors.lastName = 'Bitte gib deinen Nachnamen an.';
  else if (lastName.trim().length > 50) errors.lastName = 'Höchstens 50 Zeichen.';
  if (!EMAIL_RE.test(email?.trim() ?? '')) errors.email = 'Bitte gib eine gültige E-Mail-Adresse an.';
  Object.assign(errors, validatePassword(password, password2));
  if (!consent) errors.consent = 'Bitte bestätige die Datenschutzhinweise.';
  return errors;
}

export function validatePassword(password, password2) {
  const errors = {};
  if (!password || password.length < 8) errors.password = 'Mindestens 8 Zeichen.';
  else if (!/[A-Za-zÄÖÜäöüß]/.test(password) || !/\d/.test(password)) errors.password = 'Bitte Buchstaben und mindestens eine Zahl verwenden.';
  if (password2 !== undefined && password !== password2) errors.password2 = 'Die Passwörter stimmen nicht überein.';
  return errors;
}

export const validateEmail = (email) => (EMAIL_RE.test(email?.trim() ?? '') ? {} : { email: 'Bitte gib eine gültige E-Mail-Adresse an.' });

/** Supabase-Fehlermeldungen → verständliches Deutsch. */
export function friendlyError(err) {
  const raw = `${err?.message ?? err ?? ''}`;
  // Eigene deutsche Meldungen (Demo-Backend, Verwaltung) unverändert durchreichen.
  if (/Admin|gesperrt|Konto nicht gefunden|eigenes Konto|Unbekannte Rolle|schon ein Konto/.test(raw)) return raw;
  const m = raw.toLowerCase();
  if (m.includes('account disabled')) return 'Dieses Konto ist gesperrt. Wende dich an einen Admin.';
  if (m.includes('invalid login credentials')) return 'E-Mail oder Passwort ist falsch.';
  if (m.includes('already registered') || m.includes('already been registered')) return 'Für diese E-Mail gibt es schon ein Konto. Melde dich an oder setze dein Passwort zurück.';
  if (m.includes('email not confirmed')) return 'Bitte bestätige zuerst deine E-Mail-Adresse – der Link steht in der Willkommens-Mail.';
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) return 'Zu viele Versuche – bitte warte kurz und versuche es dann erneut.';
  if (m.includes('should be different')) return 'Das neue Passwort muss sich vom alten unterscheiden.';
  if (m.includes('password') && (m.includes('weak') || m.includes('at least'))) return 'Das Passwort ist zu schwach.';
  if (m.includes('expired') || m.includes('otp')) return 'Der Link ist abgelaufen oder wurde schon benutzt. Fordere einfach einen neuen an.';
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('verbindung')) return 'Keine Verbindung zum Konto-Dienst. Bist du online?';
  if (m.includes('noch nicht eingerichtet')) return err.message;
  return 'Das hat leider nicht geklappt. Bitte versuche es erneut.';
}

/* ---------- Aktionen ---------- */

async function run(fn) {
  try {
    const c = await getClient();
    const res = await fn(c);
    if (res?.error) throw res.error;
    return res?.data ?? res;
  } catch (err) {
    throw new Error(friendlyError(err));
  }
}

export function signUp({ firstName, lastName, email, password }) {
  return run((c) => c.auth.signUp({
    email: email.trim(),
    password,
    options: { data: { first_name: firstName.trim(), last_name: lastName.trim() }, emailRedirectTo: appUrl() },
  }));
}

export const signIn = ({ email, password }) => run((c) => c.auth.signInWithPassword({ email: email.trim(), password }));
export const signOut = () => run((c) => c.auth.signOut());

/** Schickt den Link zum Zurücksetzen. Verrät absichtlich nicht, ob es die Adresse gibt. */
export const requestPasswordReset = (email) => run((c) => c.auth.resetPasswordForEmail(email.trim(), { redirectTo: appUrl() }));

export const updatePassword = (password) => run((c) => c.auth.updateUser({ password }));
export const updateProfile = ({ firstName, lastName }) => run((c) => c.auth.updateUser({ data: { first_name: firstName.trim(), last_name: lastName.trim() } }));

/** Löscht Konto und Cloud-Daten (Datenbank-Funktion delete_own_account, siehe supabase/setup.sql). */
export async function deleteAccount() {
  await run((c) => c.rpc('delete_own_account'));
  await run((c) => c.auth.signOut()).catch(() => {});
}

/** Liest Infos aus einem E-Mail-Link (#access_token=…&type=recovery bzw. #error=…), bevor Supabase sie entfernt. */
export function parseAuthHash(hash = location.hash) {
  if (!/access_token=|error_description=|error_code=/.test(hash)) return null;
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  return { type: p.get('type'), error: p.get('error_description') ?? p.get('error') ?? null, errorCode: p.get('error_code') };
}
