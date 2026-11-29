// Caddie – On-Course Plays-Like-Rechner mit Schlägerempfehlung aus dem eigenen Bag.
import * as store from '../store.js';
import { playsLike, recommend, WIND_DIRS } from '../calc.js';
import { esc, icon, signed } from '../ui.js';

function compassSvg(selected) {
  const cx = 110;
  const cy = 110;
  const R = 82;
  const buttons = WIND_DIRS.map((d) => {
    const a = (d.deg * Math.PI) / 180;
    const x = cx + Math.sin(a) * R;
    const y = cy - Math.cos(a) * R;
    const active = d.deg === selected;
    // Pfeil zeigt die Strömungsrichtung (vom Rand zur Mitte).
    const ax = Math.sin(a);
    const ay = -Math.cos(a);
    return `<g class="wind-opt${active ? ' is-active' : ''}" data-wind="${d.deg}" role="radio" aria-checked="${active}" tabindex="0" aria-label="${d.label}">
      <circle cx="${x}" cy="${y}" r="20"/>
      <path d="M${x + ax * 8} ${y + ay * 8} L${x - ax * 8} ${y - ay * 8}" class="wind-arrow"/>
      <path d="M${x - ax * 8} ${y - ay * 8} l${(-ax + ay) * 5} ${(-ay - ax) * 5} M${x - ax * 8} ${y - ay * 8} l${(-ax - ay) * 5} ${(-ay + ax) * 5}" class="wind-arrow"/>
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 220 220" class="compass" role="radiogroup" aria-label="Windrichtung relativ zur Ziellinie">
    <circle cx="${cx}" cy="${cy}" r="${R}" class="compass-ring"/>
    <line x1="${cx}" y1="${cy + 40}" x2="${cx}" y2="${cy - 34}" class="compass-line"/>
    <path d="M${cx} ${cy - 44} l-7 12 h14z" class="compass-head"/>
    <circle cx="${cx}" cy="${cy + 44}" r="5" class="compass-ball"/>
    <text x="${cx}" y="${cy + 66}" text-anchor="middle" class="compass-txt">Du</text>
    ${buttons}
  </svg>`;
}

export function render(root) {
  const c = store.get().caddie;

  root.innerHTML = `
    <header class="page-head">
      <p class="eyebrow">Caddie</p>
      <h1>Plays-Like-Rechner</h1>
      <p class="lead">Fahnen-Distanz, Wind und Höhe eingeben – TrueCarry wählt den Schläger aus deinem Bag.</p>
    </header>
    <div class="caddie-layout">
      <section class="card result-card" aria-live="polite" id="caddie-result"></section>
      <div class="stack">
        <section class="card">
          <label class="field-label" for="dist">Fahnen-Distanz</label>
          <div class="big-stepper">
            <button class="step-btn" data-step="distance:-5" aria-label="5 Meter weniger">−5</button>
            <button class="step-btn" data-step="distance:-1" aria-label="1 Meter weniger">−1</button>
            <output class="big-value" id="dist-val">${c.distance}<span>m</span></output>
            <button class="step-btn" data-step="distance:1" aria-label="1 Meter mehr">+1</button>
            <button class="step-btn" data-step="distance:5" aria-label="5 Meter mehr">+5</button>
          </div>
          <input type="range" id="dist" min="20" max="260" value="${c.distance}" data-field="distance" class="range">
        </section>

        <section class="card">
          <div class="card-head"><h2>${icon('wind', 20)} Wind</h2><output class="pill" id="wind-val"></output></div>
          <div class="wind-grid">
            <div id="compass">${compassSvg(c.windDir)}</div>
            <div>
              <label class="field-label" for="wind">Windstärke</label>
              <input type="range" id="wind" min="0" max="50" value="${c.windSpeed}" data-field="windSpeed" class="range">
              <div class="range-scale"><span>0</span><span>25</span><span>50 km/h</span></div>
              <p class="muted small">Tippe auf den Pfeil, aus dessen Richtung der Wind kommt. Die Fahne liegt oben.</p>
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
          <div class="range-scale"><span>bergab</span><span>eben</span><span>bergauf</span></div>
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

  const limits = { distance: [20, 260], windSpeed: [0, 50], elevation: [-40, 40], altitude: [0, 4000], refAltitude: [0, 4000], temp: [-10, 45] };

  function set(field, value) {
    const [lo, hi] = limits[field];
    const v = Math.max(lo, Math.min(hi, Math.round(Number(value) || 0)));
    store.update((s) => { s.caddie[field] = v; });
    refresh();
  }

  function refresh() {
    const s = store.get();
    const cfg = s.caddie;
    const pl = playsLike(cfg);
    const rec = recommend(s.clubs, pl.playsLike);
    const dir = WIND_DIRS.find((d) => d.deg === cfg.windDir);

    root.querySelector('#dist-val').innerHTML = `${cfg.distance}<span>m</span>`;
    root.querySelector('#wind-val').textContent = cfg.windSpeed ? `${cfg.windSpeed} km/h · ${dir.label}` : 'Windstill';
    root.querySelector('#elev-val').textContent = cfg.elevation ? `${signed(cfg.elevation)} m ${cfg.elevation > 0 ? 'bergauf' : 'bergab'}` : 'Eben';
    root.querySelectorAll('[data-field]').forEach((el) => { if (el !== document.activeElement) el.value = cfg[el.dataset.field]; });
    root.querySelector('#compass').innerHTML = compassSvg(cfg.windDir);

    const parts = [
      ['Fahne', cfg.distance, true],
      ['Wind', pl.parts.wind],
      ['Höhe', pl.parts.elevation],
      ['Platzhöhe', pl.parts.altitude],
      ['Temperatur', pl.parts.temp],
    ].filter(([, v, always]) => always || Math.round(v) !== 0);

    const opt = (o, kind) => (o ? `<div class="alt-opt"><span class="muted small">${kind}</span><strong>${esc(o.club.name)}</strong><span>${esc(o.swing)} · ${o.carry} m</span></div>` : '');

    root.querySelector('#caddie-result').innerHTML = rec
      ? `
        <p class="eyebrow on-dark">Empfehlung</p>
        <div class="rec-club">${esc(rec.best.club.name)}</div>
        <div class="rec-line"><span class="rec-swing">${esc(rec.best.swing)}</span> · spielt sich wie <strong>${pl.playsLike} m</strong></div>
        <p class="rec-carry">Carry ${rec.best.carry} m (${rec.diff === 0 ? 'exakt' : `${signed(rec.diff)} m`})</p>
        ${rec.outOfRange === 'long' ? `<p class="rec-warn">${icon('alert', 16)} Außerhalb deiner Reichweite – Layup einplanen.</p>` : ''}
        ${rec.outOfRange === 'short' ? `<p class="rec-warn">${icon('alert', 16)} Kürzer als dein kürzester Wedge-Schwung – Pitch/Chip mit Gefühl.</p>` : ''}
        ${pl.aim ? `<p class="rec-aim">${icon('target', 16)} ${pl.aim.meters} m ${pl.aim.side} der Fahne anvisieren</p>` : ''}
        <ul class="breakdown">${parts.map(([k, v, abs]) => `<li><span>${k}</span><strong>${abs ? `${v} m` : `${signed(v)} m`}</strong></li>`).join('')}
          <li class="sum"><span>Plays-Like</span><strong>${pl.playsLike} m</strong></li></ul>
        <div class="alt-row">${opt(rec.shorter, 'Kürzer')}${opt(rec.longer, 'Länger')}</div>`
      : `<p class="eyebrow on-dark">Empfehlung</p><p>Lege zuerst Schläger mit Carry-Distanzen in <a href="#/bag">Mein Bag</a> an.</p>`;
  }

  root.oninput = (e) => {
    const f = e.target.dataset.field;
    if (f && e.target.type === 'range') set(f, e.target.value);
  };
  root.onchange = (e) => {
    const f = e.target.dataset.field;
    if (f && e.target.type === 'number') set(f, e.target.value);
  };
  root.onclick = (e) => {
    const step = e.target.closest('[data-step]');
    if (step) {
      const [f, d] = step.dataset.step.split(':');
      set(f, store.get().caddie[f] + Number(d));
      return;
    }
    const w = e.target.closest('[data-wind]');
    if (w) {
      store.update((s) => { s.caddie.windDir = Number(w.dataset.wind); });
      refresh();
    }
  };
  root.onkeydown = (e) => {
    const w = e.target.closest('[data-wind]');
    if (w && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); w.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  };

  refresh();
}
