// App-Shell: Navigation, Hash-Router, Licht-Modi, Einstellungen, Service Worker.
import * as store from './store.js';
import { icon, esc, toast, openModal } from './ui.js';
import { setUnit } from './units.js';
import { openSettings, requestPersistence } from './settings.js';
import * as home from './views/home.js';
import * as tracer from './views/tracer.js';
import * as training from './views/training.js';
import * as bag from './views/bag.js';
import * as caddie from './views/caddie.js';
import * as report from './views/report.js';
import * as account from './views/account.js';
import * as admin from './views/admin.js';
import * as auth from './auth.js';
import * as sync from './sync.js';

const NAV = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'tracer', label: 'Shot-Tracer', icon: 'tracer' },
  { id: 'training', label: 'Training', icon: 'flag' },
  { id: 'bag', label: 'Mein Bag', icon: 'bag' },
  { id: 'caddie', label: 'Caddie', icon: 'caddie' },
];
const VIEWS = { home, tracer, training, bag, caddie, report, account, admin };
let cleanup = null;

function currentTheme() {
  const s = store.get();
  return s.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'indoor' : 'daylight');
}

function applyTheme() {
  const t = currentTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]').content = t === 'indoor' ? '#0B1F17' : '#133B2A';
  document.querySelectorAll('[data-action="toggle-theme"]').forEach((b) => {
    b.innerHTML = t === 'indoor' ? `${icon('sun', 18)}<span>Daylight Fairway</span>` : `${icon('moon', 18)}<span>Indoor Simulator</span>`;
    b.setAttribute('aria-label', t === 'indoor' ? 'Zu Daylight Fairway wechseln' : 'Zu Indoor Simulator wechseln');
  });
}

function renderNav() {
  const links = (cls) => NAV.map((n) => `<a class="${cls}" href="#/${n.id}" data-nav="${n.id}">${icon(n.icon, 22)}<span>${n.label}</span></a>`).join('');
  document.getElementById('sidebar').innerHTML = `
    <a class="brand" href="#/home" aria-label="TrueCarry Home">
      <img src="icons/icon.svg" alt="" width="36" height="36">
      <span><strong>TrueCarry</strong><small>Golf Performance</small></span>
    </a>
    <nav class="side-nav" aria-label="Hauptnavigation">${links('side-link')}</nav>
    <div class="side-actions">
      <a class="theme-toggle account-link" href="#/admin" data-nav="admin" data-admin-only hidden>${icon('gear', 18)}<span>Verwaltung</span></a>
      <a class="theme-toggle account-link" href="#/account" data-nav="account">${icon('user', 18)}<span data-account-label>Anmelden</span></a>
      <button class="theme-toggle" type="button" data-action="toggle-theme"></button>
      <button class="theme-toggle" type="button" data-action="settings">${icon('gear', 18)}<span>Einstellungen</span></button>
    </div>
    <p class="side-foot">Offline verfügbar · Daten auf diesem Gerät</p>`;
  document.getElementById('tabbar').innerHTML = links('tab-link');
  document.querySelector('.top-actions [data-action="settings"]').innerHTML = icon('gear', 20);
  document.querySelector('.top-actions [data-nav="account"]').innerHTML = icon('user', 20);
  updateAccountNav();
}

/** Name des angemeldeten Nutzers in der Navigation. */
function updateAccountNav() {
  const user = auth.getUser();
  const first = user?.user_metadata?.first_name;
  document.querySelectorAll('[data-account-label]').forEach((el) => { el.textContent = user ? (first || 'Mein Konto') : 'Anmelden'; });
  document.querySelector('.top-actions [data-nav="account"]')?.setAttribute('aria-label', user ? `Konto von ${first ?? 'dir'}` : 'Anmelden');
  document.querySelectorAll('[data-admin-only]').forEach((el) => { el.hidden = !(user && auth.isAdmin(user)); });
  document.querySelector('.side-foot').textContent = user ? 'Offline verfügbar · mit Konto synchronisiert' : 'Offline verfügbar · Daten auf diesem Gerät';
}

/** Rückfrage, wenn Gerät und Konto unterschiedliche Daten haben. */
function askSyncChoice(remote) {
  return new Promise((resolve) => {
    const when = new Date(remote.updatedAt).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    let chosen = false;
    const close = openModal({
      title: 'Welche Daten sollen gelten?',
      body: `
        <p>In deinem Konto sind bereits Daten gespeichert – und auf diesem Gerät auch.</p>
        <div class="choice-grid">
          <button class="choice" data-choice="pull"><strong>Daten aus dem Konto</strong><small>Stand ${esc(when)} · ${remote.sessions} Einheiten · ${remote.clubs} Schläger</small></button>
          <button class="choice" data-choice="push"><strong>Daten dieses Geräts</strong><small>${remote.localSessions} Einheiten – ersetzt die Daten im Konto</small></button>
        </div>
        <p class="muted small">Tipp: Vor dem Ersetzen in den Einstellungen ein Backup herunterladen.</p>`,
      onMount(modal) {
        modal.addEventListener('click', (e) => {
          const c = e.target.closest('[data-choice]');
          if (!c) return;
          chosen = true;
          obs.disconnect();
          close();
          resolve(c.dataset.choice);
        });
      },
    });
    // Schließen ohne Auswahl: Gerätedaten bleiben, Konto wird nicht überschrieben.
    const obs = new MutationObserver(() => { if (!document.querySelector('#modal-root .modal') && !chosen) { obs.disconnect(); resolve('pull-later'); } });
    obs.observe(document.getElementById('modal-root'), { childList: true });
  });
}

let syncedFor = null;
async function runFirstSync() {
  const uid = auth.getUser()?.id;
  if (!uid || syncedFor === uid) return; // nur einmal pro Anmeldung
  syncedFor = uid;
  const result = await sync.firstSync(askSyncChoice);
  if (result === 'pull') { toast('Daten aus deinem Konto geladen', 'ok'); setUnit(store.get().unit); applyTheme(); route(); }
}

function route() {
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const name = VIEWS[parts[0]] ? parts[0] : 'home';
  const root = document.getElementById('view');
  root.onclick = root.oninput = root.onchange = root.onkeydown = null;
  root.innerHTML = '';
  root.dataset.view = name;
  cleanup = VIEWS[name].render(root, parts.slice(1)) || null;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const active = a.dataset.nav === name;
    a.classList.toggle('is-active', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const label = name === 'report' ? 'Trainer-Bericht' : name === 'account' ? 'Konto' : name === 'admin' ? 'Verwaltung' : NAV.find((n) => n.id === name)?.label;
  document.title = name === 'home' ? 'TrueCarry' : `${label} · TrueCarry`;
  window.scrollTo(0, 0);
}

function onSettingsChange() {
  setUnit(store.get().unit);
  applyTheme();
  route();
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-action="toggle-theme"]')) {
    store.update((s) => { s.theme = currentTheme() === 'indoor' ? 'daylight' : 'indoor'; });
    applyTheme();
  }
  if (e.target.closest('[data-action="settings"]')) openSettings({ onChange: onSettingsChange });
});

store.load();
setUnit(store.get().unit);
renderNav();
applyTheme();

// Konto: Links aus E-Mails (Bestätigung, Passwort zurücksetzen) zuerst auswerten lassen, dann sauber weiterleiten.
const authLink = auth.parseAuthHash();
if (auth.isConfigured()) {
  auth.onAuthChange((event) => {
    updateAccountNav();
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') { if (auth.getUser()) runFirstSync(); }
    if (event === 'SIGNED_OUT') { syncedFor = null; sync.stop(); }
    if (event === 'PASSWORD_RECOVERY') location.hash = '#/account/reset';
  });
}
if (authLink && auth.isConfigured()) {
  document.getElementById('view').innerHTML = '<p class="loading">Anmeldung wird abgeschlossen …</p>';
  auth.init().catch(() => {}).finally(() => {
    const target = authLink.error ? '#/account/forgot' : authLink.type === 'recovery' ? '#/account/reset' : '#/account';
    history.replaceState(null, '', location.pathname + location.search + target);
    if (authLink.error) toast(auth.friendlyError(authLink.error), 'error');
    else if (authLink.type === 'signup' || authLink.type === 'email') toast('E-Mail bestätigt – willkommen bei TrueCarry!', 'ok');
    route();
  });
} else {
  route();
  // Gespeicherte Anmeldung im Hintergrund wiederherstellen (App startet trotzdem sofort, auch offline).
  if (auth.isConfigured() && auth.hasStoredSession()) auth.init().catch(() => {});
}
window.addEventListener('hashchange', route);
window.addEventListener('online', () => { if (auth.getUser()) sync.push().catch(() => {}); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// Als installierte App: Browser bitten, die Daten dauerhaft zu behalten (ohne Nachfrage-Dialog im normalen Tab).
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) requestPersistence().catch(() => {});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
