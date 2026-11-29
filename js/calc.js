// Reine Rechenlogik: Gapping-Analyse, Plays-Like-Distanz, Schlägerempfehlung.
// Faustregeln (bewusst einfach und nachvollziehbar gehalten):
//  - Gegenwind: +0,65 % Distanz je km/h, Rückenwind: −0,35 % je km/h (Rückenwind hilft weniger als Gegenwind schadet)
//  - Höhenunterschied Ziel: 1 m bergauf ≈ 1 m länger
//  - Platzhöhe: −0,65 % je 100 m über der Höhe, auf der die Bag-Daten gemessen wurden (dünnere Luft)
//  - Temperatur: +0,12 % je °C unter 20 °C (kalte Luft, härterer Ball)
//  - Seitenwind-Drift: ≈ 0,35 m je km/h Querwind und 100 m Distanz

export function analyzeGaps(clubs) {
  const list = clubs.filter((c) => c.type !== 'putter' && c.carry > 0).sort((a, b) => b.carry - a.carry);
  const out = [];
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    const gap = Math.round(a.carry - b.carry);
    let level = 'ok';
    let message = `${gap} m zwischen ${a.name} und ${b.name}`;
    if (gap < 5) {
      level = 'overlap';
      message = `Überlappung: ${a.name} und ${b.name} liegen nur ${gap} m auseinander`;
    } else if (gap > 20) {
      level = 'critical';
      message = `${gap} m Lücke zwischen ${a.name} und ${b.name}`;
    } else if (gap > 15) {
      level = 'warn';
      message = `${gap} m Lücke zwischen ${a.name} und ${b.name}`;
    }
    out.push({ from: a, to: b, gap, level, message });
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

/** windDir = Richtung, AUS der der Wind kommt, relativ zur Ziellinie (0° = vom Ziel her, 90° = von rechts). */
export function playsLike({ distance, windSpeed = 0, windDir = 0, elevation = 0, altitude = 0, refAltitude = 0, temp = 20 }) {
  const rad = (windDir * Math.PI) / 180;
  const head = windSpeed * Math.cos(rad); // + Gegenwind, − Rückenwind (km/h)
  const cross = windSpeed * Math.sin(rad); // + von rechts, − von links
  const wind = distance * (head >= 0 ? head * 0.0065 : head * 0.0035);
  const elev = elevation;
  const alt = -distance * ((altitude - refAltitude) / 100) * 0.0065;
  const tmp = distance * (20 - temp) * 0.0012;
  const total = distance + wind + elev + alt + tmp;
  const drift = Math.abs(cross) * (distance / 100) * 0.35;
  return {
    playsLike: Math.max(0, Math.round(total)),
    parts: { wind, elevation: elev, altitude: alt, temp: tmp },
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

export function recommend(clubs, target) {
  const opts = clubOptions(clubs);
  if (!opts.length) return null;
  let best = opts[0];
  let bestScore = Infinity;
  for (const o of opts) {
    const diff = o.carry - target;
    // Lieber minimal zu lang als zu kurz; volle Schwünge leicht bevorzugt.
    const score = Math.abs(diff) + (diff < 0 ? 1 : 0) + (o.swing !== 'Voll' ? 1.5 : 0);
    if (score < bestScore) { best = o; bestScore = score; }
  }
  const i = opts.indexOf(best);
  const longest = opts[opts.length - 1].carry;
  return {
    best,
    shorter: opts[i - 1] ?? null,
    longer: opts[i + 1] ?? null,
    diff: best.carry - target,
    outOfRange: target > longest + 8 ? 'long' : target < opts[0].carry - 12 ? 'short' : null,
  };
}
