// Trainer-Bericht – druckoptimierte Seite (Drucken → „Als PDF speichern“).
import * as store from '../store.js';
import { CATEGORIES, CLUB_TYPES, SWINGS, swingCarry } from '../data.js';
import { analyzeGaps } from '../calc.js';
import { weaknessRadar, radarSvg, sessionIndex } from '../analytics.js';
import { findDrill } from '../drills.js';
import { esc, icon, pct } from '../ui.js';
import { d, fmt, getUnit } from '../units.js';

const DAY = 864e5;
const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });
let note = '';

export function render(root) {
  const s = store.get();
  const u = getUnit();
  const clubs = [...s.clubs].filter((c) => c.type !== 'putter').sort((a, b) => a.loft - b.loft);
  const wedges = clubs.filter((c) => c.type === 'wedge');
  const issues = analyzeGaps(s.clubs).filter((g) => g.level !== 'ok');
  const recent = s.sessions.filter((x) => Date.now() - x.date < 28 * DAY);
  const radar = weaknessRadar(s.sessions);
  const now = new Date();

  root.innerHTML = `
    <div class="report-actions no-print">
      <a class="btn btn-ghost" href="#/bag">${icon('back', 16)} Zurück</a>
      <button class="btn btn-primary" data-action="print">${icon('printer', 16)} Drucken / Als PDF speichern</button>
    </div>
    <article class="report">
      <header class="report-head">
        <div>
          <p class="eyebrow">TrueCarry · Trainer-Bericht</p>
          <h1>Bag & Training</h1>
        </div>
        <p class="report-meta">Stand ${dateFmt.format(now)}<br>Training: ${dateFmt.format(new Date(Date.now() - 28 * DAY))} – ${dateFmt.format(now)}</p>
      </header>

      <section class="report-sec">
        <h2>Schläger & Distanzen (${u})</h2>
        <div class="table-wrap"><table class="data-table report-table">
          <thead><tr><th>Schläger</th><th>Typ</th><th>Loft</th><th>Carry</th><th>Total</th><th>Streuung</th><th>Ballspeed</th><th>Launch</th><th>Spin</th></tr></thead>
          <tbody>${clubs.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${CLUB_TYPES[c.type]}</td><td>${c.loft}°</td><td><b>${d(c.carry)}</b></td><td>${d(c.total)}</td><td>${c.dispersion ? d(c.dispersion) : '–'}</td><td>${c.ballSpeed ? `${c.ballSpeed} km/h` : '–'}</td><td>${c.launch ? `${c.launch}°` : '–'}</td><td>${c.spin ?? '–'}</td></tr>`).join('')}</tbody>
        </table></div>
      </section>

      <div class="report-cols">
        <section class="report-sec">
          <h2>Lücken-Check</h2>
          ${issues.length ? `<ul>${issues.map((g) => `<li>${esc(g.message)} (erlaubt bis ${fmt(g.tolerance)})</li>`).join('')}</ul>` : '<p>Keine auffälligen Lücken oder Überlappungen.</p>'}
        </section>
        <section class="report-sec">
          <h2>Wedge-Matrix (${u})</h2>
          ${wedges.length ? `<div class="table-wrap"><table class="data-table report-table"><thead><tr><th>Wedge</th>${SWINGS.map((sw) => `<th>${sw.label}</th>`).join('')}</tr></thead>
            <tbody>${wedges.map((w) => `<tr><td><b>${esc(w.short)}</b> ${w.loft}°</td>${SWINGS.map((sw) => `<td>${d(swingCarry(w, sw.key))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p>Keine Wedges hinterlegt.</p>'}
        </section>
      </div>

      <div class="report-cols">
        <section class="report-sec">
          <h2>Leistungs-Index (4 Wochen)</h2>
          ${radarSvg(radar)}
        </section>
        <section class="report-sec">
          <h2>Je Bereich</h2>
          <div class="table-wrap"><table class="data-table report-table">
            <thead><tr><th>Bereich</th><th>Schläge</th><th>Treffer</th><th>Quote</th><th>Index</th></tr></thead>
            <tbody>${Object.entries(CATEGORIES).map(([k, v]) => `<tr><td>${v.label}</td><td>${radar[k].total}</td><td>${radar[k].hits}</td><td>${radar[k].rate ?? '–'}${radar[k].rate != null ? ' %' : ''}</td><td><b>${radar[k].index ?? '–'}</b></td></tr>`).join('')}</tbody>
          </table></div>
          <p class="muted small">Index 100 = Richtwert eines Spielers um Hcp 15 für den jeweiligen Drill.</p>
        </section>
      </div>

      <section class="report-sec">
        <h2>Einheiten (${recent.length})</h2>
        ${recent.length ? `<div class="table-wrap"><table class="data-table report-table">
          <thead><tr><th>Datum</th><th>Drill</th><th>Schläge</th><th>Treffer</th><th>Quote</th><th>Index</th></tr></thead>
          <tbody>${recent.map((x) => `<tr><td>${shortDate.format(x.date)}</td><td>${esc(findDrill(x.drillId)?.name ?? x.drillName ?? 'Drill')}</td><td>${x.total}</td><td>${x.hits}</td><td>${pct(x.hits, x.total) ?? 0} %</td><td>${sessionIndex(x) ?? '–'}</td></tr>`).join('')}</tbody>
        </table></div>` : '<p>Keine Einheiten in den letzten 4 Wochen.</p>'}
      </section>

      <section class="report-sec">
        <h2>Notiz an den Trainer</h2>
        <textarea class="report-note" id="report-note" rows="4" placeholder="Fragen, Beobachtungen, Ziele …">${esc(note)}</textarea>
        <div class="report-note-print">${esc(note).replace(/\n/g, '<br>') || '—'}</div>
      </section>
    </article>`;

  root.oninput = (e) => {
    if (e.target.id === 'report-note') {
      note = e.target.value;
      root.querySelector('.report-note-print').innerHTML = esc(note).replace(/\n/g, '<br>') || '—';
    }
  };
  root.onclick = (e) => { if (e.target.closest('[data-action="print"]')) window.print(); };
}
