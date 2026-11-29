// App-Shell: Navigation, Hash-Router, Licht-Modi, Einstellungen, Service Worker.
import * as store from './store.js';
import { icon } from './ui.js';
import { setUnit } from './units.js';
import { openSettings, requestPersistence } from './settings.js';
import * as home from './views/home.js';
import * as tracer from './views/tracer.js';
import * as training from './views/training.js';
import * as bag from './views/bag.js';
import * as caddie from './views/caddie.js';
import * as report from './views/report.js';

const NAV = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'tracer', label: 'Shot-Tracer', icon: 'tracer' },
  { id: 'training', label: 'Training', icon: 'flag' },
  { id: 'bag', label: 'Mein Bag', icon: 'bag' },
  { id: 'caddie', label: 'Caddie', icon: 'caddie' },
];
const VIEWS = { home, tracer, training, bag, caddie, report };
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
      <button class="theme-toggle" type="button" data-action="toggle-theme"></button>
      <button class="theme-toggle" type="button" data-action="settings">${icon('gear', 18)}<span>Einstellungen</span></button>
    </div>
    <p class="side-foot">Phase 1 · MVP · Offline verfügbar</p>`;
  document.getElementById('tabbar').innerHTML = links('tab-link');
  document.querySelector('.top-actions [data-action="settings"]').innerHTML = icon('gear', 20);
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
  const label = name === 'report' ? 'Trainer-Bericht' : NAV.find((n) => n.id === name)?.label;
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
route();
window.addEventListener('hashchange', route);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

// Als installierte App: Browser bitten, die Daten dauerhaft zu behalten (ohne Nachfrage-Dialog im normalen Tab).
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) requestPersistence().catch(() => {});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
