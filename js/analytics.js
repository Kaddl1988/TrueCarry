// Trainings-Auswertung: Form-Quote, Leistungs-Index, Schwächen-Radar, Drill-Empfehlung.
// Leistungs-Index: Trefferquote im Verhältnis zum Richtwert des Drills (100 = Richtwert für Hcp ~15).
// So werden 80 % bei 1,5-m-Putts und 80 % beim Lag-Putting fair vergleichbar.
import { CATEGORIES } from './data.js';
import { allDrills } from './drills.js';
import { esc } from './ui.js';

const DAY = 864e5;

export function benchmarkFor(drillId) {
  return allDrills().find((d) => d.id === drillId)?.benchmark ?? 50;
}

export function aggregate(sessions) {
  let hits = 0;
  let total = 0;
  let expected = 0;
  for (const s of sessions) {
    hits += s.hits;
    total += s.total;
    expected += (s.total * benchmarkFor(s.drillId)) / 100;
  }
  return {
    hits,
    total,
    rate: total ? Math.round((hits / total) * 100) : null,
    index: expected ? Math.round((hits / expected) * 100) : null,
  };
}

export function sessionIndex(session) {
  return aggregate([session]).index;
}

export function formQuote(sessions, now = Date.now()) {
  const curList = sessions.filter((s) => now - s.date < 7 * DAY);
  const cur = aggregate(curList);
  const prev = aggregate(sessions.filter((s) => now - s.date >= 7 * DAY && now - s.date < 14 * DAY));
  return {
    ...cur,
    sessions: curList.length,
    delta: cur.rate != null && prev.rate != null ? cur.rate - prev.rate : null,
  };
}

export function weaknessRadar(sessions, days = 28, now = Date.now()) {
  const recent = sessions.filter((s) => now - s.date < days * DAY);
  const out = {};
  for (const key of Object.keys(CATEGORIES)) out[key] = aggregate(recent.filter((s) => s.category === key));
  return out;
}

export function suggestDrill(sessions) {
  const radar = weaknessRadar(sessions);
  const keys = Object.keys(CATEGORIES);
  const untested = keys.filter((k) => radar[k].total === 0);
  let category;
  let reason;
  if (untested.length === keys.length) {
    category = 'wedge';
    reason = 'Starte mit deinen Wedges – sie bringen auf dem Platz die meisten Schläge.';
  } else if (untested.length) {
    category = untested[new Date().getDate() % untested.length];
    reason = `Für ${CATEGORIES[category].label} gibt es noch keine Daten aus den letzten 4 Wochen.`;
  } else {
    category = keys.reduce((a, b) => (radar[b].index < radar[a].index ? b : a));
    reason = `${CATEGORIES[category].label} ist mit Index ${radar[category].index} aktuell dein schwächster Bereich (100 = Richtwert).`;
  }
  const candidates = allDrills().filter((d) => !d.custom && d.category === category);
  const drill = candidates[new Date().getDate() % candidates.length];
  return { drill, reason, category };
}

const RADAR_MAX = 150;

export function radarSvg(radar) {
  const keys = Object.keys(CATEGORIES);
  const cx = 150;
  const cy = 128;
  const R = 82;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / keys.length;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const scale = (v) => (R * Math.min(v ?? 0, RADAR_MAX)) / RADAR_MAX;
  const ring = (v, cls) => `<polygon points="${keys.map((_, i) => pt(i, scale(v)).join(',')).join(' ')}" class="${cls}"/>`;
  const rings = ring(50, 'radar-ring') + ring(150, 'radar-ring') + ring(100, 'radar-ring radar-ref');
  const spokes = keys.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="radar-ring"/>`; }).join('');
  const hasData = keys.some((k) => radar[k].total);
  const poly = hasData
    ? `<polygon class="radar-area" points="${keys.map((k, i) => pt(i, scale(radar[k].index)).join(',')).join(' ')}"/>`
      + keys.map((k, i) => { const [x, y] = pt(i, scale(radar[k].index)); return radar[k].total ? `<circle cx="${x}" cy="${y}" r="4" class="radar-dot"/>` : ''; }).join('')
    : '';
  const labels = keys.map((k, i) => {
    const [x, y] = pt(i, R + 24);
    const anchor = Math.abs(x - cx) < 10 ? 'middle' : x > cx ? 'start' : 'end';
    const val = radar[k].index == null ? '–' : String(radar[k].index);
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" class="radar-label">${esc(CATEGORIES[k].short)}</text><text x="${x}" y="${y + 14}" text-anchor="${anchor}" class="radar-val">${val}</text>`;
  }).join('');
  const desc = keys.map((k) => `${CATEGORIES[k].label} ${radar[k].index ?? 'keine Daten'}`).join(', ');
  return `<svg viewBox="0 0 300 250" class="radar" role="img" aria-label="Schwächen-Radar, Leistungs-Index der letzten 4 Wochen (100 = Richtwert): ${esc(desc)}">${rings}${spokes}${poly}${labels}</svg>
    <p class="radar-legend"><i></i> Gestrichelt = Richtwert für Hcp ~15 (Index 100)</p>`;
}
