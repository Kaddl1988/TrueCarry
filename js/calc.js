// Reine Rechenlogik: Gapping-Analyse, Plays-Like-Distanz, Schlägerempfehlung (alles in Metern).
// Faustregeln (bewusst einfach und nachvollziehbar gehalten):
//  - Gegenwind: +0,65 % Distanz je km/h, Rückenwind: −0,35 % je km/h (Rückenwind hilft weniger als Gegenwind schadet)
//  - Wind-Faktor je Schläger: hohe Ballflüge (viel Loft) reagieren stärker, Teilschwünge fliegen flacher
//  - Höhenunterschied Ziel: 1 m bergauf ≈ 1 m länger
//  - Platzhöhe: −0,65 % je 100 m über der Höhe, auf der die Bag-Daten gemessen wurden (dünnere Luft)
//  - Temperatur: +0,12 % je °C unter 20 °C (kalte Luft, härterer Ball)
//  - Seitenwind-Drift: ≈ 0,35 m je km/h Querwind und 100 m Distanz
import { fmt } from './units.js';

/** Erlaubter Abstand zum nächstkürzeren Schläger: lange Schläger dürfen größere Lücken haben. */
export const gapTolerance = (carry) => Math.max(13, carry * 0.09);
export const overlapLimit = (carry) => Math.max(4, carry * 0.03);

export function analyzeGaps(clubs) {
  const list = clubs.filter((c) => c.type !== 'putter' && c.carry > 0).sort((a, b) => b.carry - a.carry);
  const out = [];
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    const gap = Math.round(a.carry - b.carry);
    const tol = gapTolerance(a.carry);
    let level = 'ok';
    if (gap < overlapLimit(a.carry)) level = 'overlap';
    else if (gap > tol * 1.35) level = 'critical';
    else if (gap > tol) level = 'warn';
    const message = level === 'overlap'
      ? `Überlappung: ${a.name} und ${b.name} liegen nur ${fmt(gap)} auseinander`
      : level === 'ok' ? `${fmt(gap)} zwischen ${a.name} und ${b.name}` : `${fmt(gap)} Lücke zwischen ${a.name} und ${b.name}`;
    out.push({ from: a, to: b, gap, tolerance: Math.round(tol), level, message });
  }
  return out;
}

export const WIND_DIRS = [
  { deg: 0, label: 'Gegenwind', short: 'Gegen' },
  { deg: 45, label: 'Gegenwind von rechts', short: 'Gegen-R' },
  { deg: 90, label: 'Seitenwind von rechts', short: 'Rechts' },
  { deg: 135, label: 'Rückenwind von rechts', short: 'Rücken-R' },
  { deg: 180, label: 'Rückenwind', short: 'Rücken' },
  { deg: 225, label: 'Rückenwind von links', short: 'Rücken-L' },
  { deg: 270, label: 'Seitenwind von links', short: 'Links' },
  { deg: 315, label: 'Gegenwind von links', short: 'Gegen-L' },
];

export const COMPASS = [
  { deg: 0, label: 'N' }, { deg: 45, label: 'NO' }, { deg: 90, label: 'O' }, { deg: 135, label: 'SO' },
  { deg: 180, label: 'S' }, { deg: 225, label: 'SW' }, { deg: 270, label: 'W' }, { deg: 315, label: 'NW' },
];
export const compassName = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8].label;

/** Wetter-Windrichtung (woher, absolut) + Spielrichtung (wohin, absolut) → Windrichtung relativ zur Ziellinie, auf 45° gerundet. */
export const relativeWind = (windFrom, shotBearing) => (Math.round((((windFrom - shotBearing) % 360) + 360) % 360 / 45) * 45) % 360;

/** Hohe Flugbahn (viel Loft) = mehr Windeinfluss. Driver ≈ 0,89, Eisen 7 ≈ 1,08, Lob Wedge ≈ 1,28. */
export function windFactor(club, swing = 'Voll') {
  const loft = Math.min(60, Math.max(0, club?.loft ?? 30));
  const f = 0.8 + (loft / 60) * 0.5;
  return swing === 'Voll' ? f : f * 0.85;
}

/** windDir = Richtung, AUS der der Wind kommt, relativ zur Ziellinie (0° = vom Ziel her, 90° = von rechts). */
export function playsLike({ distance, windSpeed = 0, windDir = 0, elevation = 0, altitude = 0, refAltitude = 0, temp = 20 }, factor = 1) {
  const rad = (windDir * Math.PI) / 180;
  const head = windSpeed * Math.cos(rad); // + Gegenwind, − Rückenwind (km/h)
  const cross = windSpeed * Math.sin(rad); // + von rechts, − von links
  const wind = distance * (head >= 0 ? head * 0.0065 : head * 0.0035) * factor;
  const elev = elevation;
  const alt = -distance * ((altitude - refAltitude) / 100) * 0.0065;
  const tmp = distance * (20 - temp) * 0.0012;
  const total = distance + wind + elev + alt + tmp;
  const drift = Math.abs(cross) * (distance / 100) * 0.35 * factor;
  return {
    playsLike: Math.max(0, Math.round(total)),
    parts: { wind, elevation: elev, altitude: alt, temp: tmp },
    factor,
    head,
    cross,
    // Wind von rechts treibt den Ball nach links → rechts der Fahne anvisieren.
    aim: drift >= 1 ? { meters: Math.round(drift), side: cross > 0 ? 'rechts' : 'links' } : null,
  };
}

export function clubOptions(clubs) {
  const opts = [];
  for (const c of clubs) {
    if (c.type === 'putter' || !c.carry) continue;
    opts.push({ club: c, swing: 'Voll', carry: c.carry });
    if (c.type === 'wedge' && c.swings) {
      if (c.swings.tenThirty) opts.push({ club: c, swing: '10:30 Uhr', carry: c.swings.tenThirty });
      if (c.swings.nine) opts.push({ club: c, swing: '9 Uhr', carry: c.swings.nine });
    }
  }
  return opts.sort((a, b) => a.carry - b.carry);
}

/** Wählt den Schläger, dessen Carry am besten zu seiner eigenen Plays-Like-Distanz passt (Wind wirkt je Schläger anders). */
export function recommend(clubs, cfg) {
  const opts = clubOptions(clubs).map((o) => {
    const pl = playsLike(cfg, windFactor(o.club, o.swing));
    return { ...o, pl, target: pl.playsLike };
  });
  if (!opts.length) return null;
  let best = opts[0];
  let bestScore = Infinity;
  for (const o of opts) {
    const diff = o.carry - o.target;
    // Lieber minimal zu lang als zu kurz; volle Schwünge leicht bevorzugt.
    const score = Math.abs(diff) + (diff < 0 ? 1 : 0) + (o.swing !== 'Voll' ? 1.5 : 0);
    if (score < bestScore) { best = o; bestScore = score; }
  }
  const i = opts.indexOf(best);
  const neutral = playsLike(cfg).playsLike;
  return {
    best,
    pl: best.pl,
    shorter: opts[i - 1] ?? null,
    longer: opts[i + 1] ?? null,
    diff: best.carry - best.target,
    outOfRange: neutral > opts[opts.length - 1].carry + 8 ? 'long' : neutral < opts[0].carry - 12 ? 'short' : null,
  };
}
