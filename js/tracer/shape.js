// Tracer-Geometrie und Flugkurven-Erkennung.
// Koordinaten sind normiert (0..1) im Videobild, y zeigt nach unten. Annahme: Kamera steht hinter dem
// Spieler auf der Ziellinie (Ausrichtungshilfe), Rechtshänder. aspect = Bildbreite / Bildhöhe.
//
// Ein Tracer besteht aus Start S (Ball), Apex A (höchster Punkt im Bild), Landepunkt L und der
// Startrichtung bias (seitliche Abweichung pro Höhe, 0 = gerade nach oben = auf der Ziellinie).

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function defaultTracer(start = { x: 0.5, y: 0.86 }) {
  return {
    S: { ...start },
    A: { x: start.x, y: clamp(start.y - 0.62, 0.05, start.y - 0.15) },
    L: { x: start.x, y: clamp(start.y - 0.42, 0.12, start.y - 0.1) },
    bias: 0,
  };
}

/** Zwei kubische Bézier-Segmente: Steigflug S→A, Sinkflug A→L, mit waagrechter Tangente im Apex. */
export function segments(tr) {
  const { S, A, L } = tr;
  const rise = Math.max(0.02, S.y - A.y);
  const h = (L.x - A.x) * 0.35 + (A.x - S.x) * 0.15;
  return [
    [S, { x: S.x + tr.bias * rise * 0.55, y: S.y - rise * 0.55 }, { x: A.x - h, y: A.y }, A],
    [A, { x: A.x + h, y: A.y }, { x: L.x, y: A.y + (L.y - A.y) * 0.45 }, L],
  ];
}

function bezier([p0, p1, p2, p3], t) {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/** Punkte entlang der Flugbahn; der Steigflug dauert länger als der Sinkflug (ca. 60 / 40). */
export function pathPoints(tr, n = 80) {
  const [up, down] = segments(tr);
  const nUp = Math.round(n * 0.6);
  const pts = [];
  for (let i = 0; i <= nUp; i++) pts.push(bezier(up, i / nUp));
  for (let i = 1; i <= n - nUp; i++) pts.push(bezier(down, i / (n - nUp)));
  return pts;
}

/** Fortschritt der Flugzeit → Anteil der gezeichneten Bahn (Ball ist am Anfang am schnellsten). */
export const easeFlight = (p) => 1 - (1 - clamp(p, 0, 1)) ** 1.7;

const LABELS = {
  'C:C': 'Gerade', 'C:L': 'Draw', 'C:R': 'Fade', 'C:LL': 'Hook', 'C:RR': 'Slice',
  'R:C': 'Push', 'R:L': 'Push-Draw', 'R:R': 'Push-Fade', 'R:LL': 'Hook', 'R:RR': 'Push-Slice',
  'L:C': 'Pull', 'L:L': 'Pull-Draw', 'L:R': 'Pull-Fade', 'L:LL': 'Pull-Hook', 'L:RR': 'Slice',
};

/** Ordnet die Flugbahn ein: Startrichtung, Kurve, Höhe, Zielkorridor. */
export function classify(tr, aspect = 9 / 16) {
  const { S, A, L } = tr;
  const startDeg = (Math.atan(tr.bias * aspect) * 180) / Math.PI;
  const drop = Math.max(0.05, S.y - L.y);
  const straightX = S.x + tr.bias * drop;
  const curveRel = ((L.x - straightX) * aspect) / drop;
  const s = startDeg > 1.5 ? 'R' : startDeg < -1.5 ? 'L' : 'C';
  const c = curveRel > 0.25 ? 'RR' : curveRel > 0.04 ? 'R' : curveRel < -0.25 ? 'LL' : curveRel < -0.04 ? 'L' : 'C';
  const label = LABELS[`${s}:${c}`];
  const rise = S.y - A.y;
  const offline = ((L.x - S.x) * aspect) / drop;
  return {
    label,
    family: label.split('-').pop(),
    startDeg: Math.round(startDeg * 10) / 10,
    startText: s === 'C' ? 'Auf der Ziellinie' : `${Math.abs(Math.round(startDeg))}° ${s === 'R' ? 'rechts' : 'links'}`,
    curveText: c === 'C' ? 'Keine' : `${c.length === 2 ? 'Stark ' : ''}${c[0] === 'L' ? 'nach links' : 'nach rechts'}`,
    height: rise > 0.66 ? 'Hoch' : rise < 0.42 ? 'Flach' : 'Mittel',
    inCorridor: Math.abs(offline) < 0.1,
  };
}

/** Kleinste Quadrate für y = a·t² + b·t + c. */
function fitQuadratic(ts, ys) {
  const n = ts.length;
  let s1 = 0; let s2 = 0; let s3 = 0; let s4 = 0; let y0 = 0; let y1 = 0; let y2 = 0;
  for (let i = 0; i < n; i++) {
    const t = ts[i]; const t2 = t * t;
    s1 += t; s2 += t2; s3 += t2 * t; s4 += t2 * t2;
    y0 += ys[i]; y1 += ys[i] * t; y2 += ys[i] * t2;
  }
  // Normalgleichungen [s4 s3 s2; s3 s2 s1; s2 s1 n] · [a b c] = [y2 y1 y0]
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const M = [[s4, s3, s2], [s3, s2, s1], [s2, s1, n]];
  const D = det(M);
  if (Math.abs(D) < 1e-12) return null;
  const col = (k, v) => M.map((row, i) => row.map((x, j) => (j === k ? v[i] : x)));
  const v = [y2, y1, y0];
  return { a: det(col(0, v)) / D, b: det(col(1, v)) / D, c: det(col(2, v)) / D };
}

/**
 * Baut aus automatisch verfolgten Ballpositionen [{t, x, y}] einen Tracer.
 * Startrichtung aus den ersten Punkten, Apex/Landung per Parabel-Extrapolation.
 */
export function tracerFromTrack(points, start, base = defaultTracer(start)) {
  const tr = { ...base, S: { ...start }, A: { ...base.A }, L: { ...base.L } };
  const pts = points.filter((p) => p.y < start.y - 0.005);
  if (pts.length < 3) return { tracer: tr, flight: 2.4, quality: 'none' };

  // Startrichtung: seitliche Abweichung pro Höhe in den ersten 40 % des verfolgten Anstiegs.
  const maxRise = Math.max(...pts.map((p) => start.y - p.y));
  const early = pts.filter((p) => start.y - p.y <= Math.max(0.06, maxRise * 0.4));
  let num = 0; let den = 0;
  for (const p of early) { const r = start.y - p.y; num += (p.x - start.x) * r; den += r * r; }
  tr.bias = den ? clamp(num / den, -1.5, 1.5) : 0;

  let flight = 2.4;
  const last = pts[pts.length - 1];
  let iMin = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i].y < pts[iMin].y) iMin = i;
  const after = pts.slice(iMin + 1);

  // Fall 1: Apex wurde gesehen (danach sinkt der Ball sichtbar) → direkt übernehmen.
  if (after.length >= 3 && last.y - pts[iMin].y > 0.03) {
    const nearTop = pts.filter((p) => p.y - pts[iMin].y < 0.01);
    tr.A = { x: nearTop.reduce((a, p) => a + p.x, 0) / nearTop.length, y: clamp(pts[iMin].y, 0.03, start.y - 0.12) };
    if (last.y >= tr.L.y - 0.03) {
      // Bis zur Landung verfolgt.
      tr.L = { x: last.x, y: Math.max(last.y, tr.A.y + 0.05) };
      flight = clamp(last.t, 1, 5);
    } else {
      // Sinkflug linear bis zur Landehöhe verlängern.
      const a = after[0];
      const dy = last.y - a.y || 1e-6;
      const k = (tr.L.y - last.y) / dy;
      tr.L = { x: clamp(last.x + (last.x - a.x) * k, 0.02, 0.98), y: tr.L.y };
      flight = clamp(last.t + (last.t - a.t) * k, 1, 5);
    }
    return { tracer: tr, flight, quality: 'good' };
  }

  // Fall 2: nur der Steigflug ist sichtbar → Höhe per Parabel, Seite nur linear (weniger Ausreißer).
  const fy = fitQuadratic(pts.map((p) => p.t), pts.map((p) => p.y));
  if (fy && fy.a > 0 && pts.length >= 5) {
    const tApex = -fy.b / (2 * fy.a);
    if (tApex > last.t * 0.9 && tApex < last.t * 3) {
      const at = (t) => fy.a * t * t + fy.b * t + fy.c;
      const early2 = pts[Math.max(0, pts.length - 4)];
      const vx = (last.x - early2.x) / Math.max(1e-3, last.t - early2.t);
      tr.A = { x: clamp(last.x + vx * (tApex - last.t), 0.02, 0.98), y: clamp(at(tApex), 0.03, start.y - 0.15) };
      tr.L = { x: clamp(tr.A.x + vx * tApex * 0.25, 0.02, 0.98), y: tr.L.y };
      flight = clamp(tApex * 1.7, 1.2, 5);
      return { tracer: tr, flight, quality: 'good' };
    }
  }
  // Nur der Abflug ist erkennbar: Richtung übernehmen, Rest aus Standardwerten fortsetzen.
  tr.A.x = clamp(start.x + tr.bias * (start.y - tr.A.y) * 0.8, 0.02, 0.98);
  tr.L.x = clamp(tr.A.x + (tr.A.x - start.x) * 0.3, 0.02, 0.98);
  return { tracer: tr, flight, quality: 'partial' };
}
