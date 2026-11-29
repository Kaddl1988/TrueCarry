import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRegistration, validatePassword, validateEmail, friendlyError, parseAuthHash, isConfigured, isDemo } from '../js/auth.js';
import { decideFirstSync, syncable, isPristine } from '../js/sync.js';
import { defaultBag } from '../js/data.js';

const ok = { firstName: 'Max', lastName: 'Muster', email: 'max@example.de', password: 'Golf2026!', password2: 'Golf2026!', consent: true };

test('Registrierung: gültige Eingaben ohne Fehler', () => {
  assert.deepEqual(validateRegistration(ok), {});
});

test('Registrierung: Pflichtfelder, E-Mail, Passwort und Einwilligung werden geprüft', () => {
  const e = validateRegistration({ firstName: ' ', lastName: '', email: 'max@', password: 'kurz', password2: 'anders', consent: false });
  assert.deepEqual(Object.keys(e).sort(), ['consent', 'email', 'firstName', 'lastName', 'password', 'password2']);
});

test('Passwort: mindestens 8 Zeichen mit Buchstabe und Zahl, Wiederholung muss passen', () => {
  assert.ok(validatePassword('abcdefgh').password, 'ohne Zahl');
  assert.ok(validatePassword('12345678').password, 'ohne Buchstabe');
  assert.ok(validatePassword('abc123').password, 'zu kurz');
  assert.deepEqual(validatePassword('Fairway7', 'Fairway7'), {});
  assert.ok(validatePassword('Fairway7', 'Fairway8').password2);
  assert.deepEqual(validatePassword('Grün2026'), {}, 'Umlaute erlaubt');
});

test('E-Mail-Prüfung', () => {
  assert.deepEqual(validateEmail('a.b@club-golf.de'), {});
  assert.ok(validateEmail('kein-at.de').email);
  assert.ok(validateEmail('a@b').email);
});

test('Fehlermeldungen auf Deutsch', () => {
  assert.match(friendlyError({ message: 'Invalid login credentials' }), /falsch/);
  assert.match(friendlyError({ message: 'User already registered' }), /schon ein Konto/);
  assert.match(friendlyError({ message: 'Email not confirmed' }), /bestätige/);
  assert.match(friendlyError({ message: 'Email rate limit exceeded' }), /Zu viele/);
  assert.match(friendlyError({ message: 'Email link is invalid or has expired' }), /abgelaufen/);
  assert.match(friendlyError(new TypeError('Failed to fetch')), /Verbindung/);
});

test('Link aus E-Mail wird erkannt (Passwort zurücksetzen, Fehler), normale Routen nicht', () => {
  assert.deepEqual(parseAuthHash('#access_token=abc&refresh_token=x&type=recovery'), { type: 'recovery', error: null, errorCode: null });
  assert.equal(parseAuthHash('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid').errorCode, 'otp_expired');
  assert.equal(parseAuthHash('#/caddie/gps'), null);
});

test('Ohne Backend-Konfiguration laufen Konten im lokalen Demo-Modus', () => {
  assert.equal(isConfigured(), true);
  assert.equal(isDemo(), true);
});

test('Erster Abgleich: richtige Entscheidung je nach Lage', () => {
  const base = { hasRemote: true, remoteUpdatedAt: '2026-11-29T10:00:00Z', localPristine: false, sameUser: true, dirty: false, lastSync: Date.parse('2026-11-29T09:00:00Z') };
  assert.equal(decideFirstSync({ ...base, hasRemote: false }), 'push', 'Konto leer → hochladen');
  assert.equal(decideFirstSync({ ...base, localPristine: true, sameUser: false }), 'pull', 'neues Gerät → Konto laden');
  assert.equal(decideFirstSync(base), 'pull', 'Gerät unverändert → neuere Konto-Daten laden');
  assert.equal(decideFirstSync({ ...base, dirty: true, lastSync: Date.parse('2026-11-29T11:00:00Z') }), 'push', 'nur Gerät geändert → hochladen');
  assert.equal(decideFirstSync({ ...base, dirty: true }), 'ask', 'beide geändert → fragen');
  assert.equal(decideFirstSync({ ...base, sameUser: false }), 'ask', 'anderes Konto auf Gerät mit Daten → fragen');
});

test('Sync-Daten ohne gerätebezogenen Kurzzeit-Zustand; frische Installation erkannt', () => {
  const state = { version: 1, clubs: defaultBag(), sessions: [], customDrills: [], gpsShots: [], activeRun: { x: 1 }, nearby: { items: [] }, lastBackup: 1, unit: 'm' };
  const out = syncable(state);
  assert.equal('activeRun' in out || 'nearby' in out || 'lastBackup' in out, false);
  assert.equal(out.unit, 'm');
  assert.equal(isPristine(state), true);
  assert.equal(isPristine({ ...state, sessions: [{}] }), false);
});
