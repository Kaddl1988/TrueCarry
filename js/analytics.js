// Trainings-Auswertung: Form-Quote, Schwächen-Radar, Drill-Empfehlung.
import { CATEGORIES, DRILLS } from './data.js';
import { esc } from './ui.js';

const DAY = 864e5;

function rate(sessions) {
  let hits = 0;
  let total = 0;
  for (const s of sessions) { hits += s.hits; total += s.total; }
  return { hits, total, rate: total ? Math.round((hits / total) * 100) : null };
}

export function formQuote(sessions, now = Date.now()) {
  const cur = rate(sessions.filter((s) => now - s.date < 7 * DAY));
  const prev = rate(sessions.filter((s) => now - s.date >= 7 * DAY && now - s.date < 14 * DAY));
  return {
    ...cur,
    sessions: sessions.filter((s) => now - s.date < 7 * DAY).length,
    delta: cur.rate != null && prev.rate != null ? cur.rate - prev.rate : null,
  };
}

export function weaknessRadar(sessions, days = 28, now = Date.now()) {
  const recent = sessions.filter((s) => now - s.date < days * DAY);
  const out = {};
  for (const key of Object.keys(CATEGORIES)) out[key] = rate(recent.filter((s) => s.category === key));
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
    category = keys.reduce((a, b) => (radar[b].rate < radar[a].rate ? b : a));
    reason = `${CATEGORIES[category].label} ist mit ${radar[category].rate} % aktuell dein schwächster Bereich.`;
  }
  const candidates = DRILLS.filter((d) => d.category === category);
  const drill = candidates[new Date().getDate() % candidates.length];
  return { drill, reason, category };
}

export function radarSvg(radar) {
  const keys = Object.keys(CATEGORIES);
  const cx = 150;
  const cy = 128;
  const R = 82;
  const pt = (i, r) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / keys.length;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const rings = [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${keys.map((_, i) => pt(i, R * f).join(',')).join(' ')}" class="radar-ring"/>`).join('');
  const spokes = keys.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="radar-ring"/>`; }).join('');
  const hasData = keys.some((k) => radar[k].total);
  const poly = hasData
    ? `<polygon class="radar-area" points="${keys.map((k, i) => pt(i, (R * (radar[k].rate ?? 0)) / 100).join(',')).join(' ')}"/>`
      + keys.map((k, i) => { const [x, y] = pt(i, (R * (radar[k].rate ?? 0)) / 100); return radar[k].total ? `<circle cx="${x}" cy="${y}" r="4" class="radar-dot"/>` : ''; }).join('')
    : '';
  const labels = keys.map((k, i) => {
    const [x, y] = pt(i, R + 24);
    const anchor = Math.abs(x - cx) < 10 ? 'middle' : x > cx ? 'start' : 'end';
    const val = radar[k].rate == null ? '–' : `${radar[k].rate} %`;
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" class="radar-label">${esc(CATEGORIES[k].short)}</text><text x="${x}" y="${y + 14}" text-anchor="${anchor}" class="radar-val">${val}</text>`;
  }).join('');
  return `<svg viewBox="0 0 300 250" class="radar" role="img" aria-label="Schwächen-Radar: Trefferquote je Bereich der letzten 4 Wochen">${rings}${spokes}${poly}${labels}</svg>`;
}
