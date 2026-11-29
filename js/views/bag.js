// Mein Bag – Golfbag, Gapping-Übersicht & -Kurve, Lücken-Check, Wedge-Matrix, Launch-Monitor-Import, Verlauf je Schläger.
import * as store from '../store.js';
import { CLUB_TYPES, SWINGS, swingCarry, defaultSwings } from '../data.js';
import { analyzeGaps } from '../calc.js';
import { parseLaunchMonitorCSV, sampleCSV, canonicalClub, matchClub } from '../csv.js';
import { esc, icon, openModal, toast, uid } from '../ui.js';
import { d, fmt, fmtSigned, getUnit, toDisplay, fromDisplay } from '../units.js';

let pendingImport = null;

const sortByLoft = (clubs) => [...clubs].sort((a, b) => (a.type === 'putter') - (b.type === 'putter') || a.loft - b.loft);
const LEVEL_TEXT = { ok: '', warn: 'Lücke', critical: 'Kritische Lücke', overlap: 'Überlappung' };
const dateFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

/** Messwert in den Verlauf eines Schlägers schreiben (max. 30 Einträge). */
function pushHistory(club, source, extra = {}) {
  club.history = [...(club.history ?? []), { date: Date.now(), carry: club.carry, total: club.total ?? null, dispersion: club.dispersion ?? null, source, ...extra }].slice(-30);
}

function trend(club) {
  const h = club.history ?? [];
  if (h.length < 2) return '';
  const diff = h[h.length - 1].carry - h[h.length - 2].carry;
  if (Math.round(toDisplay(diff)) === 0) return '';
  return `<span class="trend ${diff > 0 ? 'up' : 'down'}" title="Veränderung zur letzten Messung">${diff > 0 ? '▲' : '▼'} ${fmtSigned(diff)}</span>`;
}

function gappingBars(clubs, gaps, scaleMax) {
  const list = clubs.filter((c) => c.type !== 'putter' && c.carry > 0).sort((a, b) => b.carry - a.carry);
  const rows = [];
  list.forEach((c, i) => {
    const total = Math.max(c.total ?? c.carry, c.carry);
    rows.push(`
      <div class="gap-row">
        <span class="gap-label">${esc(c.short)}</span>
        <div class="gap-track">
          <div class="gap-total" style="width:${(total / scaleMax) * 100}%"></div>
          <div class="gap-carry" style="width:${(c.carry / scaleMax) * 100}%"></div>
          <span class="gap-marker" style="left:${(c.carry / scaleMax) * 100}%"></span>
        </div>
        <span class="gap-val">${d(c.carry)}<small> ${getUnit()}</small></span>
      </div>`);
    const g = gaps[i];
    if (g) rows.push(`<div class="gap-note level-${g.level}" title="Erlaubt bis ${fmt(g.tolerance)}"><span>${fmt(g.gap)}</span>${g.level !== 'ok' ? `<b>${LEVEL_TEXT[g.level]}</b>` : ''}</div>`);
  });
  return `<div class="gap-chart">${rows.join('')}</div>
    <div class="legend"><span><i class="lg-carry"></i>Carry</span><span><i class="lg-total"></i>Total (mit Ausrollen)</span><span><i class="lg-marker"></i>Carry-Punkt</span></div>`;
}

function curveSvg(clubs) {
  const list = clubs.filter((c) => c.type !== 'putter' && c.carry > 0).sort((a, b) => a.loft - b.loft);
  if (list.length < 2) return '<p class="muted">Mindestens zwei Schläger mit Carry nötig.</p>';
  const W = 360; const H = 210; const L = 34; const B = 26; const T = 14; const Rr = 14;
  const maxC = Math.ceil(Math.max(...list.map((c) => toDisplay(c.carry))) / 50) * 50;
  const minLoft = Math.min(...list.map((c) => c.loft)) - 2;
  const maxLoft = Math.max(...list.map((c) => c.loft)) + 2;
  const x = (loft) => L + ((loft - minLoft) / (maxLoft - minLoft)) * (W - L - Rr);
  const y = (carryM) => H - B - (toDisplay(carryM) / maxC) * (H - B - T);
  const yD = (v) => H - B - (v / maxC) * (H - B - T);
  const grid = [];
  for (let v = 0; v <= maxC; v += 50) grid.push(`<line x1="${L}" x2="${W - Rr}" y1="${yD(v)}" y2="${yD(v)}" class="grid-line"/><text x="${L - 6}" y="${yD(v) + 4}" text-anchor="end" class="axis-txt">${v}</text>`);
  const path = list.map((c, i) => `${i ? 'L' : 'M'}${x(c.loft).toFixed(1)} ${y(c.carry).toFixed(1)}`).join(' ');
  // Beschriftungen abwechselnd über/unter der Kurve, damit sie sich nicht überlappen.
  const pts = list.map((c, i) => `<circle cx="${x(c.loft)}" cy="${y(c.carry)}" r="4.5" class="curve-dot"/><text x="${x(c.loft)}" y="${y(c.carry) + (i % 2 ? 19 : -10)}" text-anchor="middle" class="curve-lbl">${esc(c.short)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="curve" role="img" aria-label="Gapping-Kurve: Carry-Distanz über Loft">
    ${grid.join('')}
    <text x="${W - Rr}" y="${H - 6}" text-anchor="end" class="axis-txt">Loft →</text>
    <text x="${L}" y="${H - 6}" class="axis-txt">Carry (${getUnit()})</text>
    <path d="${path}" class="curve-glow"/><path d="${path}" class="curve-line"/>${pts}
  </svg>`;
}

function clubCard(c) {
  const disp = c.dispersion ? Math.min(44, 10 + c.dispersion) : 0;
  return `
    <button class="club-card" data-edit="${esc(c.id)}" aria-label="${esc(c.name)} bearbeiten">
      <span class="club-badge type-${c.type}">${esc(c.short)}</span>
      <span class="club-info">
        <strong>${esc(c.name)}</strong>
        <span class="muted small">${c.loft}° · ${CLUB_TYPES[c.type]}</span>
        ${c.carry ? `<span class="club-dist"><b>${d(c.carry)}</b> ${getUnit()} Carry${c.total ? ` · ${fmt(c.total)} Total` : ''} ${trend(c)}</span>` : '<span class="muted small">Auf dem Grün zu Hause</span>'}
      </span>
      ${disp ? `<span class="disp" title="Streuung ${fmt(c.dispersion)}"><svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><circle cx="24" cy="24" r="21" class="disp-bg"/><ellipse cx="24" cy="24" rx="${disp / 2}" ry="${Math.max(5, disp / 3.2)}" class="disp-ell"/><circle cx="24" cy="24" r="2" class="disp-c"/></svg><small>±${fmt(c.dispersion / 2)}</small></span>` : ''}
    </button>`;
}

function wedgeMatrix(clubs) {
  const wedges = clubs.filter((c) => c.type === 'wedge').sort((a, b) => a.loft - b.loft);
  if (!wedges.length) return '<p class="muted">Keine Wedges im Bag.</p>';
  return `
    <div class="table-wrap"><table class="matrix">
      <thead><tr><th scope="col">Wedge</th>${SWINGS.map((s) => `<th scope="col">${s.label}</th>`).join('')}</tr></thead>
      <tbody>${wedges.map((w) => `
        <tr><th scope="row">${esc(w.short)} <small>${w.loft}°</small></th>
        ${SWINGS.map((s) => { const v = swingCarry(w, s.key); return `<td><input type="number" inputmode="numeric" class="matrix-input${s.key === 'full' ? ' is-full' : ''}" data-club="${esc(w.id)}" data-swing="${s.key}" value="${v ? d(v) : ''}" min="0" max="250" aria-label="${esc(w.short)} ${s.label} Carry in ${getUnit()}"></td>`; }).join('')}
        </tr>`).join('')}
      </tbody>
    </table></div>
    <p class="muted small">Carry in ${getUnit() === 'yd' ? 'Yards' : 'Metern'}. Werte nach der <a class="link" href="#/training/run/wedge-cal">Wedge-Kalibrierung</a> anpassen – der Caddie nutzt alle Schwunglängen.</p>`;
}

function importPreview(imp, clubs) {
  const rows = imp.groups.map((g) => {
    const club = matchClub(clubs, g.key);
    const diff = club?.carry ? g.carry - club.carry : null;
    return `<tr class="${club ? '' : 'is-unmatched'}">
      <td>${esc(g.rawName)}</td><td>${club ? esc(club.name) : '<span class="muted">nicht im Bag</span>'}</td>
      <td>${g.count}</td><td><b>${d(g.carry)}</b>${diff != null ? ` <small class="${diff >= 0 ? 'up' : 'down'}">(${fmtSigned(diff)})</small>` : ''}</td>
      <td>${g.total ? d(g.total) : '–'}</td><td>${g.dispersion ? d(g.dispersion) : '–'}</td></tr>`;
  }).join('');
  const matched = imp.groups.filter((g) => matchClub(clubs, g.key)).length;
  return `
    <div class="import-preview">
      <h3>${imp.rows} Schläge · ${imp.groups.length} Schläger erkannt</h3>
      <div class="table-wrap"><table class="data-table">
        <thead><tr><th>CSV</th><th>Bag</th><th>n</th><th>Carry Ø</th><th>Total Ø</th><th>Streuung</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
      <p class="muted small">Werte in ${getUnit()}. Die alten Werte bleiben im Verlauf des Schlägers erhalten.</p>
      <div class="btn-row">
        <button class="btn btn-primary" data-action="apply-import" ${matched ? '' : 'disabled'}>${matched} Schläger übernehmen</button>
        <button class="btn btn-ghost" data-action="cancel-import">Verwerfen</button>
      </div>
    </div>`;
}

export function render(root) {
  const s = store.get();
  const clubs = sortByLoft(s.clubs);
  const gaps = analyzeGaps(s.clubs);
  const issues = gaps.filter((g) => g.level !== 'ok');
  const maxDist = Math.max(50, ...clubs.map((c) => Math.max(c.total ?? 0, c.carry ?? 0)));
  const scaleMax = Math.ceil(maxDist / 25) * 25;

  root.innerHTML = `
    <header class="page-head page-head-row">
      <div>
        <p class="eyebrow">Mein Bag</p>
        <h1>Gapping & Analytics</h1>
        <p class="lead">${clubs.length} von 14 Schlägern · ${issues.length ? `${issues.length} Hinweis${issues.length > 1 ? 'e' : ''} im Lücken-Check` : 'sauber abgestuft'}</p>
      </div>
      <div class="btn-row">
        <a class="btn btn-ghost" href="#/report">${icon('printer', 16)} Bericht</a>
        <a class="btn btn-ghost" href="#/bag" data-action="goto-import">${icon('upload', 16)} Import</a>
        <button class="btn btn-primary" data-action="add">${icon('plus', 16)} Schläger</button>
      </div>
    </header>

    <div class="grid-2">
      <section class="card">
        <div class="card-head"><h2>Gapping-Übersicht</h2><span class="muted small">Carry-Abstände</span></div>
        ${gappingBars(s.clubs, gaps, scaleMax)}
      </section>
      <div class="stack">
        <section class="card">
          <h2>Lücken-Check</h2>
          ${issues.length
            ? `<ul class="issue-list">${issues.map((g) => `<li class="issue level-${g.level}">${icon('alert', 18)}<span>${esc(g.message)} <small>(erlaubt bis ${fmt(g.tolerance)})</small></span></li>`).join('')}</ul>`
            : `<p class="ok-line">${icon('check', 18)} Alle Abstände im grünen Bereich.</p>`}
          <p class="muted small">Die erlaubte Lücke wächst mit der Distanz: rund 9 % der Carry, mindestens ${fmt(13)}. Bei Wedges sind also ${fmt(13)} in Ordnung, zwischen Driver und Holz eher ${fmt(19)}. Unter ~3 % Abstand verschenkst du einen Platz im Bag.</p>
        </section>
        <section class="card">
          <div class="card-head"><h2>Gapping-Kurve</h2><span class="muted small">Carry über Loft</span></div>
          ${curveSvg(s.clubs)}
        </section>
      </div>
    </div>

    <section class="card">
      <div class="card-head"><h2>Dein Golfbag</h2><span class="muted small">Tippen zum Bearbeiten & für den Verlauf</span></div>
      <div class="club-grid">${clubs.map(clubCard).join('')}</div>
    </section>

    <div class="grid-2">
      <section class="card">
        <h2>Wedge-Matrix</h2>
        ${wedgeMatrix(clubs)}
      </section>
      <section class="card" id="import">
        <h2>Launch-Monitor-Import</h2>
        <p class="muted">CSV-Exporte von TrackMan, Toptracer, FlightScope, Garmin & Co. Schläger, Einheiten (m/yd, km/h/mph) und Trennzeichen werden automatisch erkannt.</p>
        <label class="dropzone" id="dropzone">
          <input type="file" accept=".csv,.txt,text/csv,text/plain" id="csv-file" class="sr-only">
          ${icon('upload', 28)}
          <span><strong>CSV hierher ziehen</strong> oder <u>Datei wählen</u></span>
        </label>
        <details class="paste">
          <summary>CSV-Text einfügen</summary>
          <textarea id="csv-text" rows="5" placeholder="Club,Carry,Total,Side&#10;7 Iron,134,139,-2.1"></textarea>
          <button class="btn btn-ghost btn-sm" data-action="parse-text">Auswerten</button>
        </details>
        <button class="btn btn-link" data-action="sample">Beispiel-Session laden (TrackMan-Format)</button>
        <p class="muted small">Foto-Scan (OCR) von Launch-Monitor-Screens folgt mit dem Pro-Abo.</p>
        ${pendingImport ? importPreview(pendingImport, s.clubs) : ''}
      </section>
    </div>`;

  const rerender = () => render(root);

  function handleCSV(text) {
    const res = parseLaunchMonitorCSV(text);
    if (res.error) { toast(res.error, 'error'); return; }
    pendingImport = res;
    rerender();
    root.querySelector('.import-preview')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const dz = root.querySelector('#dropzone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('is-over'));
  dz.addEventListener('drop', async (e) => {
    e.preventDefault();
    dz.classList.remove('is-over');
    const file = e.dataTransfer.files[0];
    if (file) handleCSV(await file.text());
  });
  root.querySelector('#csv-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (file) handleCSV(await file.text());
  });

  root.onchange = (e) => {
    const inp = e.target.closest('.matrix-input');
    if (!inp) return;
    const v = Math.round(fromDisplay(Number(inp.value)));
    if (!v || v < 0) { inp.value = ''; return; }
    store.update((st) => {
      const club = st.clubs.find((c) => c.id === inp.dataset.club);
      if (!club) return;
      if (inp.dataset.swing === 'full') {
        if (club.carry !== v) { club.carry = v; pushHistory(club, 'Wedge-Matrix'); }
      } else {
        club.swings = { ...(club.swings ?? defaultSwings(club.carry)), [inp.dataset.swing]: v };
      }
    });
    if (inp.dataset.swing === 'full') rerender(); else toast('Wedge-Matrix gespeichert', 'ok');
  };

  root.onclick = (e) => {
    const edit = e.target.closest('[data-edit]');
    if (edit) { editClub(edit.dataset.edit, rerender); return; }
    const action = e.target.closest('[data-action]')?.dataset.action;
    switch (action) {
      case 'add':
        if (store.get().clubs.length >= 14) { toast('Regel 4.1b: maximal 14 Schläger im Bag. Entferne zuerst einen.', 'error'); return; }
        editClub(null, rerender);
        break;
      case 'goto-import':
        e.preventDefault();
        root.querySelector('#import').scrollIntoView({ behavior: 'smooth' });
        break;
      case 'sample': handleCSV(sampleCSV()); break;
      case 'parse-text': handleCSV(root.querySelector('#csv-text').value); break;
      case 'cancel-import': pendingImport = null; rerender(); break;
      case 'apply-import': applyImport(); rerender(); break;
      default:
    }
  };
}

function applyImport() {
  let n = 0;
  store.update((s) => {
    for (const g of pendingImport.groups) {
      const club = matchClub(s.clubs, g.key);
      if (!club) continue;
      n++;
      // Bisherigen Stand sichern, falls der Schläger noch keinen Verlauf hat.
      if (!club.history?.length && club.carry) pushHistory(club, 'Vorher');
      if (club.type === 'wedge' && club.carry && club.swings) {
        const ratio = g.carry / club.carry;
        club.swings = { nine: Math.round(club.swings.nine * ratio), tenThirty: Math.round(club.swings.tenThirty * ratio) };
      }
      club.carry = g.carry;
      if (g.total) club.total = g.total;
      if (g.dispersion) club.dispersion = g.dispersion;
      if (g.ballSpeed) club.ballSpeed = g.ballSpeed;
      if (g.launch) club.launch = g.launch;
      if (g.spin) club.spin = g.spin;
      pushHistory(club, 'CSV-Import', { shots: g.count });
    }
  });
  pendingImport = null;
  toast(`${n} Schläger aktualisiert`, 'ok');
}

function historyBlock(club) {
  const h = club.history ?? [];
  if (!h.length) return '<p class="muted small">Noch kein Verlauf. Jeder Import und jede geänderte Carry-Distanz wird hier festgehalten.</p>';
  let chart = '';
  if (h.length >= 2) {
    const W = 300; const H = 80; const P = 8;
    const vals = h.map((e) => toDisplay(e.carry));
    const min = Math.min(...vals) - 3;
    const max = Math.max(...vals) + 3;
    const x = (i) => P + (i / (h.length - 1)) * (W - 2 * P);
    const y = (v) => H - P - ((v - min) / (max - min)) * (H - 2 * P);
    const path = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
    chart = `<svg viewBox="0 0 ${W} ${H}" class="spark" role="img" aria-label="Carry-Verlauf von ${Math.round(vals[0])} bis ${Math.round(vals[vals.length - 1])} ${getUnit()}"><path d="${path}" class="curve-line"/>${vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" class="curve-dot"/>`).join('')}</svg>`;
  }
  return `${chart}<ul class="history-list">${h.slice(-5).reverse().map((e) => `<li><span>${dateFmt.format(e.date)}</span><span>${esc(e.source)}${e.shots ? ` · ${e.shots} Schläge` : ''}</span><b>${fmt(e.carry)}</b></li>`).join('')}</ul>`;
}

function editClub(id, done) {
  const existing = id ? store.get().clubs.find((c) => c.id === id) : null;
  const c = existing ?? { name: '', short: '', type: 'iron', loft: 30, carry: null, total: null, dispersion: null };
  const u = getUnit();
  const dist = (v) => (v == null ? '' : Math.round(toDisplay(v)));
  const num = (name, label, val, attrs = '') => `<label>${label}<input type="number" inputmode="decimal" name="${name}" value="${val ?? ''}" ${attrs}></label>`;
  openModal({
    title: existing ? `${existing.name} bearbeiten` : 'Schläger hinzufügen',
    body: `
      <form class="form-grid" id="club-form">
        <label class="span-2">Name<input name="name" required maxlength="30" value="${esc(c.name)}" placeholder="z. B. Eisen 4"></label>
        <label>Kürzel<input name="short" required maxlength="4" value="${esc(c.short)}" placeholder="4"></label>
        <label>Typ<select name="type">${Object.entries(CLUB_TYPES).map(([k, v]) => `<option value="${k}" ${k === c.type ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        ${num('loft', 'Loft (°)', c.loft, 'step="0.5" min="0" max="70" required')}
        ${num('carry', `Carry (${u})`, dist(c.carry), 'min="0" max="400"')}
        ${num('total', `Total (${u})`, dist(c.total), 'min="0" max="420"')}
        ${num('dispersion', `Streuung (${u} Breite)`, dist(c.dispersion), 'min="0" max="90"')}
        ${num('ballSpeed', 'Ballspeed (km/h)', c.ballSpeed, 'min="0" max="350"')}
        ${num('launch', 'Launch (°)', c.launch, 'step="0.1" min="0" max="60"')}
        ${num('spin', 'Spin (U/min)', c.spin, 'min="0" max="15000"')}
        ${existing && existing.type !== 'putter' ? `<div class="span-2 history"><p class="field-label">Carry-Verlauf</p>${historyBlock(existing)}</div>` : ''}
        <div class="btn-row span-2">
          <button class="btn btn-primary" type="submit">${icon('check', 16)} Speichern</button>
          ${existing ? `<button class="btn btn-ghost danger" type="button" data-action="delete-club">${icon('trash', 16)} Entfernen</button>` : ''}
        </div>
      </form>`,
    onMount(modal, close) {
      const form = modal.querySelector('#club-form');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const f = new FormData(form);
        const n = (k) => (f.get(k) === '' || f.get(k) == null ? null : Number(f.get(k)));
        const m = (k) => (n(k) == null ? null : Math.round(fromDisplay(n(k))));
        const data = {
          name: String(f.get('name')).trim(), short: String(f.get('short')).trim(), type: f.get('type'),
          loft: n('loft'), carry: m('carry'), total: m('total'), dispersion: m('dispersion'),
          ballSpeed: n('ballSpeed'), launch: n('launch'), spin: n('spin'),
        };
        // Rundungsfehler beim Umrechnen vermeiden: unveränderte Anzeige-Werte behalten den alten Meterwert.
        if (existing) for (const k of ['carry', 'total', 'dispersion']) if (dist(existing[k]) === n(k)) data[k] = existing[k];
        store.update((s) => {
          let club = existing ? s.clubs.find((x) => x.id === existing.id) : null;
          if (!club) {
            const canon = canonicalClub(data.name);
            club = { id: canon && !canon.startsWith('loft:') && !s.clubs.some((x) => x.id === canon) ? canon : uid() };
            s.clubs.push(club);
          }
          const carryChanged = club.carry !== data.carry;
          Object.assign(club, data);
          if (club.type === 'wedge' && club.carry && !club.swings) club.swings = defaultSwings(club.carry);
          if (carryChanged && club.carry) pushHistory(club, existing ? 'Manuell' : 'Angelegt');
        });
        close();
        toast(existing ? 'Schläger gespeichert' : 'Schläger hinzugefügt', 'ok');
        done();
      });
      modal.querySelector('[data-action="delete-club"]')?.addEventListener('click', () => {
        if (!confirm(`${existing.name} aus dem Bag entfernen?`)) return;
        store.update((s) => { s.clubs = s.clubs.filter((x) => x.id !== existing.id); });
        close();
        done();
      });
    },
  });
}
