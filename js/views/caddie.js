// Caddie – On-Course Plays-Like-Rechner mit Schlägerempfehlung aus dem eigenen Bag.
// Wetter optional per Standort (Open-Meteo, ohne Konto/Schlüssel).
import * as store from '../store.js';
import { playsLike, recommend, WIND_DIRS, COMPASS, compassName, relativeWind } from '../calc.js';
import { esc, icon, signed, toast } from '../ui.js';
import { d, fmt, fmtSigned, getUnit, toDisplay, fromDisplay } from '../units.js';
import * as course from './course.js';

const LIMITS = { distance: [20, 260], windSpeed: [0, 50], elevation: [-40, 40], altitude: [0, 4000], refAltitude: [0, 4000], temp: [-10, 45] };
const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

function compassSvg(selected) {
  const cx = 110;
  const cy = 110;
  const R = 82;
  const buttons = WIND_DIRS.map((w) => {
    const a = (w.deg * Math.PI) / 180;
    const x = cx + Math.sin(a) * R;
    const y = cy - Math.cos(a) * R;
    const active = w.deg === selected;
    // Pfeil zeigt die Strömungsrichtung (vom Rand zur Mitte).
    const ax = Math.sin(a);
    const ay = -Math.cos(a);
    return `<g class="wind-opt${active ? ' is-active' : ''}" data-wind="${w.deg}" role="radio" aria-checked="${active}" tabindex="${active ? 0 : -1}" aria-label="${w.label}">
      <circle cx="${x}" cy="${y}" r="20"/>
      <path d="M${x + ax * 8} ${y + ay * 8} L${x - ax * 8} ${y - ay * 8}" class="wind-arrow"/>
      <path d="M${x - ax * 8} ${y - ay * 8} l${(-ax + ay) * 5} ${(-ay - ax) * 5} M${x - ax * 8} ${y - ay * 8} l${(-ax - ay) * 5} ${(-ay + ax) * 5}" class="wind-arrow"/>
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 220 220" class="compass" role="radiogroup" aria-label="Windrichtung relativ zur Ziellinie – Pfeiltasten zum Drehen">
    <circle cx="${cx}" cy="${cy}" r="${R}" class="compass-ring"/>
    <line x1="${cx}" y1="${cy + 40}" x2="${cx}" y2="${cy - 34}" class="compass-line"/>
    <path d="M${cx} ${cy - 44} l-7 12 h14z" class="compass-head"/>
    <circle cx="${cx}" cy="${cy + 44}" r="5" class="compass-ball"/>
    <text x="${cx}" y="${cy + 66}" text-anchor="middle" class="compass-txt">Du</text>
    ${buttons}
  </svg>`;
}

async function fetchWeather() {
  if (!navigator.geolocation) throw new Error('Standortbestimmung wird nicht unterstützt.');
  const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 12000, maximumAge: 10 * 60 * 1000 }));
  // Auf ~1 km gerundet – genauer braucht es für Wetter nicht.
  const lat = pos.coords.latitude.toFixed(2);
  const lon = pos.coords.longitude.toFixed(2);
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kmh`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Wetterdienst nicht erreichbar.');
  const j = await res.json();
  return {
    windSpeed: j.current.wind_speed_10m,
    windFrom: j.current.wind_direction_10m,
    gusts: j.current.wind_gusts_10m,
    temp: j.current.temperature_2m,
    elevation: j.elevation,
    at: Date.now(),
  };
}

export function render(root, params = []) {
  if (params[0] === 'gps') return course.render(root);
  const c = store.get().caddie;
  const u = getUnit();
  const distMin = Math.round(toDisplay(LIMITS.distance[0]));
  const distMax = Math.round(toDisplay(LIMITS.distance[1]));

  root.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Caddie</p>
      <h1>Plays-Like-Rechner</h1>
      <p class="lead">Fahnen-Distanz, Wind und Höhe eingeben – TrueCarry wählt den Schläger aus deinem Bag.</p>
      ${course.caddieTabs('calc')}
    </header>
    <div class="caddie-layout">
      <section class="card result-card" aria-live="polite" id="caddie-result"></section>
      <div class="stack">
        <section class="card">
          <label class="field-label" for="dist">Fahnen-Distanz</label>
          <div class="big-stepper">
            <button class="step-btn" data-step="distance:-5" aria-label="5 ${u} weniger">−5</button>
            <button class="step-btn" data-step="distance:-1" aria-label="1 ${u} weniger">−1</button>
            <output class="big-value" id="dist-val"></output>
            <button class="step-btn" data-step="distance:1" aria-label="1 ${u} mehr">+1</button>
            <button class="step-btn" data-step="distance:5" aria-label="5 ${u} mehr">+5</button>
          </div>
          <input type="range" id="dist" min="${distMin}" max="${distMax}" value="${d(c.distance)}" data-field="distance" class="range">
        </section>

        <section class="card">
          <div class="card-head"><h2>${icon('wind', 20)} Wind</h2><output class="pill" id="wind-val"></output></div>
          <div class="weather" id="weather"></div>
          <div class="wind-grid">
            <div id="compass">${compassSvg(c.windDir)}</div>
            <div>
              <label class="field-label" for="wind">Windstärke</label>
              <input type="range" id="wind" min="0" max="50" value="${c.windSpeed}" data-field="windSpeed" class="range">
              <div class="range-scale"><span>0</span><span>25</span><span>50 km/h</span></div>
              <p class="muted small">Tippe auf den Pfeil, aus dessen Richtung der Wind kommt. Die Fahne liegt oben. Hohe Ballflüge (Wedges) reagieren stärker auf Wind als flache.</p>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2>${icon('mountain', 20)} Höhenunterschied</h2><output class="pill" id="elev-val"></output></div>
          <div class="stepper-row">
            <button class="step-btn" data-step="elevation:-5">−5</button>
            <button class="step-btn" data-step="elevation:-1">−1</button>
            <input type="range" min="-40" max="40" value="${c.elevation}" data-field="elevation" class="range" aria-label="Höhenunterschied in Metern">
            <button class="step-btn" data-step="elevation:1">+1</button>
            <button class="step-btn" data-step="elevation:5">+5</button>
          </div>
          <div class="range-scale"><span>bergab</span><span>eben (Meter)</span><span>bergauf</span></div>
        </section>

        <details class="card details">
          <summary><h2>${icon('thermo', 20)} Platzhöhe & Temperatur</h2></summary>
          <div class="form-grid">
            <label>Platzhöhe (m ü. NN)<input type="number" inputmode="numeric" data-field="altitude" value="${c.altitude}" min="0" max="4000" step="10"></label>
            <label>Bag-Daten gemessen auf (m ü. NN)<input type="number" inputmode="numeric" data-field="refAltitude" value="${c.refAltitude}" min="0" max="4000" step="10"></label>
            <label>Temperatur (°C)<input type="number" inputmode="numeric" data-field="temp" value="${c.temp}" min="-10" max="45"></label>
          </div>
        </details>
      </div>
    </div>`;

  function set(field, value) {
    const [lo, hi] = LIMITS[field];
    const v = Math.max(lo, Math.min(hi, Number(value) || 0));
    store.update((s) => { s.caddie[field] = field === 'distance' ? Math.round(v * 10) / 10 : Math.round(v); });
    refresh();
  }

  function setWindDir(deg, focus = false) {
    store.update((s) => { s.caddie.windDir = ((deg % 360) + 360) % 360; });
    refresh();
    if (focus) root.querySelector('.wind-opt.is-active')?.focus();
  }

  function renderWeather(cfg) {
    const w = cfg.weather;
    const el = root.querySelector('#weather');
    if (!w) {
      el.innerHTML = `<button class="btn btn-ghost btn-sm" data-action="weather">${icon('locate', 16)} Wetter vom Standort laden</button>
        <p class="muted small">Dein ungefährer Standort (~1 km) wird nur für die Wetterabfrage an Open-Meteo gesendet.</p>`;
      return;
    }
    const age = Math.round((Date.now() - w.at) / 60000);
    el.innerHTML = `
      <p class="weather-line">${icon('wind', 16)} <span><b>${Math.round(w.windSpeed)} km/h aus ${compassName(w.windFrom)}</b> · Böen ${Math.round(w.gusts)} km/h · ${Math.round(w.temp)} °C · ${Math.round(w.elevation)} m ü. NN <small class="muted">(${timeFmt.format(w.at)}${age > 60 ? ', veraltet' : ''})</small></span>
        <button class="btn btn-link btn-sm" data-action="weather">Aktualisieren</button></p>
      <p class="field-label">In welche Himmelsrichtung spielst du?</p>
      <div class="chips bearing" role="radiogroup" aria-label="Spielrichtung zur Fahne">
        ${COMPASS.map((b) => `<button class="chip${cfg.shotBearing === b.deg ? ' is-active' : ''}" data-bearing="${b.deg}" role="radio" aria-checked="${cfg.shotBearing === b.deg}">${b.label}</button>`).join('')}
      </div>
      ${cfg.shotBearing == null ? '<p class="muted small">Wähle die Richtung zur Fahne – dann wird der Wind automatisch relativ zur Ziellinie gesetzt.</p>' : ''}`;
  }

  function refresh() {
    const s = store.get();
    const cfg = s.caddie;
    const rec = recommend(s.clubs, cfg);
    const pl = rec?.pl ?? playsLike(cfg);
    const dir = WIND_DIRS.find((w) => w.deg === cfg.windDir);
    const compassFocused = root.querySelector('#compass')?.contains(document.activeElement);

    root.querySelector('#dist-val').innerHTML = `${d(cfg.distance)}<span>${u}</span>`;
    root.querySelector('#wind-val').textContent = cfg.windSpeed ? `${cfg.windSpeed} km/h · ${dir.label}` : 'Windstill';
    root.querySelector('#elev-val').textContent = cfg.elevation ? `${signed(cfg.elevation)} m ${cfg.elevation > 0 ? 'bergauf' : 'bergab'}` : 'Eben';
    root.querySelectorAll('[data-field]').forEach((el) => {
      if (el === document.activeElement) return;
      el.value = el.dataset.field === 'distance' ? d(cfg[el.dataset.field]) : cfg[el.dataset.field];
    });
    root.querySelector('#compass').innerHTML = compassSvg(cfg.windDir);
    if (compassFocused) root.querySelector('.wind-opt.is-active')?.focus();
    renderWeather(cfg);

    const windLabel = pl.factor > 1.05 ? 'Wind (hoher Ballflug)' : pl.factor < 0.95 ? 'Wind (flacher Ballflug)' : 'Wind';
    const parts = [
      ['Fahne', fmt(cfg.distance)],
      [windLabel, pl.parts.wind],
      ['Höhe', pl.parts.elevation],
      ['Platzhöhe', pl.parts.altitude],
      ['Temperatur', pl.parts.temp],
    ].filter(([, v]) => typeof v === 'string' || Math.round(toDisplay(v)) !== 0);

    const opt = (o, kind) => (o ? `<div class="alt-opt"><span class="muted small">${kind}</span><strong>${esc(o.club.name)}</strong><span>${esc(o.swing)} · Carry ${fmt(o.carry)}</span></div>` : '');
    const disp = rec?.best.club.dispersion;

    root.querySelector('#caddie-result').innerHTML = rec
      ? `
        <p class="eyebrow on-dark">Empfehlung</p>
        <div class="rec-club">${esc(rec.best.club.name)}</div>
        <div class="rec-line"><span class="rec-swing">${esc(rec.best.swing)}</span> · spielt sich wie <strong>${fmt(pl.playsLike)}</strong></div>
        <p class="rec-carry">Carry ${fmt(rec.best.carry)} (${Math.round(toDisplay(rec.diff)) === 0 ? 'exakt' : fmtSigned(rec.diff)})${disp ? ` · Streuung ±${fmt(disp / 2)}` : ''}</p>
        ${rec.outOfRange === 'long' ? `<p class="rec-warn">${icon('alert', 16)} Außerhalb deiner Reichweite – Layup einplanen.</p>` : ''}
        ${rec.outOfRange === 'short' ? `<p class="rec-warn">${icon('alert', 16)} Kürzer als dein kürzester Wedge-Schwung – Pitch/Chip mit Gefühl.</p>` : ''}
        ${pl.aim ? `<p class="rec-aim">${icon('target', 16)} ${fmt(pl.aim.meters)} ${pl.aim.side} der Fahne anvisieren</p>` : ''}
        <ul class="breakdown">${parts.map(([k, v]) => `<li><span>${k}</span><strong>${typeof v === 'string' ? v : fmtSigned(v)}</strong></li>`).join('')}
          <li class="sum"><span>Plays-Like</span><strong>${fmt(pl.playsLike)}</strong></li></ul>
        <div class="alt-row">${opt(rec.shorter, 'Kürzer')}${opt(rec.longer, 'Länger')}</div>`
      : `<p class="eyebrow on-dark">Empfehlung</p><p>Lege zuerst Schläger mit Carry-Distanzen in <a href="#/bag">Mein Bag</a> an.</p>`;
  }

  root.oninput = (e) => {
    const f = e.target.dataset.field;
    if (!f || e.target.type !== 'range') return;
    if (f === 'distance') set(f, fromDisplay(Number(e.target.value)));
    else set(f, e.target.value);
  };
  root.onchange = (e) => {
    const f = e.target.dataset.field;
    if (f && e.target.type === 'number') set(f, e.target.value);
  };
  root.onclick = async (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      const [f, delta] = step.dataset.step.split(':');
      const cur = store.get().caddie[f];
      if (f === 'distance') set(f, fromDisplay(Math.round(toDisplay(cur)) + Number(delta)));
      else set(f, cur + Number(delta));
      return;
    }
    const w = e.target.closest('[data-wind]');
    if (w) { setWindDir(Number(w.dataset.wind), true); return; }
    const b = e.target.closest('[data-bearing]');
    if (b) {
      store.update((s) => {
        s.caddie.shotBearing = Number(b.dataset.bearing);
        if (s.caddie.weather) s.caddie.windDir = relativeWind(s.caddie.weather.windFrom, s.caddie.shotBearing);
      });
      refresh();
      return;
    }
    const wb = e.target.closest('[data-action="weather"]');
    if (wb) {
      wb.disabled = true;
      wb.textContent = 'Wetter wird geladen …';
      try {
        const wx = await fetchWeather();
        store.update((s) => {
          const cc = s.caddie;
          cc.weather = wx;
          cc.windSpeed = Math.min(50, Math.round(wx.windSpeed));
          cc.temp = Math.round(wx.temp);
          cc.altitude = Math.round(wx.elevation);
          if (cc.shotBearing != null) cc.windDir = relativeWind(wx.windFrom, cc.shotBearing);
        });
        refresh();
        toast('Wetter übernommen', 'ok');
      } catch (err) {
        const msg = err?.code === 1 ? 'Standortzugriff verweigert.' : err?.code ? 'Standort nicht ermittelbar.' : (err?.message?.includes('fetch') ? 'Keine Verbindung zum Wetterdienst.' : err?.message || 'Wetter konnte nicht geladen werden.');
        toast(msg, 'error');
        refresh();
      }
    }
  };
  root.onkeydown = (e) => {
    const w = e.target.closest('[data-wind]');
    if (!w) return;
    const cur = Number(w.dataset.wind);
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setWindDir(cur, true); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); setWindDir(cur + 45, true); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); setWindDir(cur - 45, true); }
  };

  refresh();
}
