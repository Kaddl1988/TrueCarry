import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Einfacher localStorage-Ersatz für Node
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), clear: () => mem.clear() },
});

const { createLocalClient } = await import('../js/local-auth.js');
const { DEMO_ACCOUNTS } = await import('../js/demo-accounts.js');
const member = DEMO_ACCOUNTS.find((a) => a.role === 'member');
const admin = DEMO_ACCOUNTS.find((a) => a.role === 'admin');

let c;
beforeEach(() => { mem.clear(); c = createLocalClient(); });

const login = (a) => c.auth.signInWithPassword({ email: a.email, password: a.password });

test('Test-Konten Mitglied und Admin werden angelegt, Passwörter nur als Hash', async () => {
  const m = await login(member);
  assert.equal(m.error, null);
  assert.equal(m.data.user.app_metadata.role, 'member');
  assert.equal(m.data.user.user_metadata.first_name, member.firstName);
  await c.auth.signOut();
  const a = await login(admin);
  assert.equal(a.data.user.app_metadata.role, 'admin');
  const raw = localStorage.getItem('truecarry.demo-auth');
  assert.ok(!raw.includes(member.password) && !raw.includes(admin.password), 'kein Klartext-Passwort gespeichert');
});

test('Falsches Passwort und unbekannte E-Mail werden gleich abgewiesen', async () => {
  const a = await c.auth.signInWithPassword({ email: member.email, password: 'Falsch123' });
  const b = await c.auth.signInWithPassword({ email: 'gibts@nicht.test', password: 'Falsch123' });
  assert.equal(a.error.message, 'Invalid login credentials');
  assert.equal(b.error.message, a.error.message);
});

test('Registrierung legt ein Mitglied an und meldet direkt an; doppelte E-Mail abgelehnt', async () => {
  const r = await c.auth.signUp({ email: 'neu@truecarry.test', password: 'Neu12345', options: { data: { first_name: 'Nina', last_name: 'Neu' } } });
  assert.equal(r.error, null);
  assert.equal(r.data.session.user.app_metadata.role, 'member');
  const dup = await c.auth.signUp({ email: 'NEU@truecarry.test', password: 'Neu12345', options: { data: {} } });
  assert.match(dup.error.message, /already registered/);
});

test('Mitglied hat keinen Zugriff auf die Verwaltung und nicht auf fremde Daten', async () => {
  await login(member);
  await assert.rejects(() => c.admin.listUsers(), /Nur für Admins/);
  const res = await c.from('user_data').upsert({ user_id: 'fremde-id', data: {}, updated_at: new Date().toISOString() });
  assert.match(res.error.message, /permission denied/);
});

test('Admin sieht alle Konten, ändert Rollen – der letzte Admin bleibt geschützt', async () => {
  await login(admin);
  const users = await c.admin.listUsers();
  assert.equal(users.length, 2);
  const me = users.find((u) => u.role === 'admin');
  await assert.rejects(() => c.admin.setRole(me.id, 'member'), /mindestens ein Admin/);
  const m = users.find((u) => u.role === 'member');
  await c.admin.setRole(m.id, 'admin');
  await c.admin.setRole(me.id, 'member'); // jetzt erlaubt, es gibt ja einen anderen Admin
  assert.equal((await c.auth.getSession()).data.session.user.app_metadata.role, 'member');
});

test('Gesperrtes Konto kann sich nicht anmelden; sich selbst sperren geht nicht', async () => {
  await login(admin);
  const users = await c.admin.listUsers();
  const me = users.find((u) => u.role === 'admin');
  const m = users.find((u) => u.role === 'member');
  await assert.rejects(() => c.admin.setDisabled(me.id, true), /eigenes Konto/);
  await c.admin.setDisabled(m.id, true);
  await c.auth.signOut();
  assert.equal((await login(member)).error.message, 'Account disabled');
});

test('Passwort vergessen: Link öffnet Sitzung, neues Passwort gilt, Link nur einmal nutzbar', async () => {
  await c.auth.resetPasswordForEmail(member.email);
  const r = await c.openRecovery(member.email);
  assert.equal(r.error, null);
  await c.auth.updateUser({ password: 'Neues2027' });
  await c.auth.signOut();
  assert.ok((await login(member)).error, 'altes Passwort gilt nicht mehr');
  assert.equal((await c.auth.signInWithPassword({ email: member.email, password: 'Neues2027' })).error, null);
  assert.ok((await c.openRecovery(member.email)).error, 'Link verbraucht');
});

test('Cloud-Daten je Konto getrennt; Konto löschen entfernt sie', async () => {
  await login(member);
  const me = (await c.auth.getSession()).data.session.user;
  await c.from('user_data').upsert({ user_id: me.id, data: { version: 1, sessions: [1, 2] }, updated_at: new Date().toISOString() });
  assert.equal((await c.from('user_data').select().eq('user_id', me.id).maybeSingle()).data.data.sessions.length, 2);
  assert.equal((await c.rpc('delete_own_account')).error, null);
  await c.auth.signOut();
  await login(admin);
  const users = await c.admin.listUsers();
  assert.equal(users.length, 1);
  assert.match((await c.rpc('delete_own_account')).error.message, /letzte Admin/);
});
