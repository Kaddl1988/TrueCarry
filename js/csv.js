// Launch-Monitor-CSV-Import (TrackMan, Toptracer, FlightScope, Garmin u. a.).
// Erkennt Trennzeichen, Spalten (de/en), Einheiten (Yards/mph) und Schläger-Bezeichnungen.

function detectDelimiter(line) {
  const counts = { ';': 0, ',': 0, '\t': 0 };
  for (const ch of line) if (ch in counts) counts[ch]++;
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
}

function splitLine(line, delim) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted;
    } else if (ch === delim && !quoted) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function fieldFor(header) {
  const h = header.toLowerCase();
  if (/club|schl(ä|ae)ger/.test(h)) return 'club';
  if (/side|offline|lateral|seitlich|abweich|deviation/.test(h)) return 'side';
  if (/spin/.test(h)) return 'spin';
  if (/ball ?speed|ballgeschw/.test(h)) return 'ballSpeed';
  if (/(launch|abflug)/.test(h) && !/dir|richtung/.test(h)) return 'launch';
  if (/carry/.test(h)) return 'carry';
  if (/total|gesamt/.test(h)) return 'total';
  return null;
}

function parseNum(v, decimalComma) {
  if (v == null || v === '') return null;
  let s = String(v).replace(/[^\d,.\-]/g, '');
  s = decimalComma ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/** Normalisiert Schlägernamen auf IDs wie dr, w3, hy4, i7, pw, gw, sw, lw oder loft:52. */
export function canonicalClub(raw) {
  const s = String(raw).toLowerCase().replace(/[\s\-_.]/g, '');
  if (!s) return null;
  if (s.includes('driver') || s === 'dr' || s === '1w') return 'dr';
  if (s.includes('putter')) return 'pt';
  let m;
  if ((m = s.match(/^(?:holz|wood|fairway|fw|w)(\d)$/) || s.match(/^(\d)(?:holz|wood|fairway|fw|w)$/))) return `w${m[1]}`;
  if ((m = s.match(/^(?:hybrid|hyb|hy|h|rescue|ut|utility)(\d)$/) || s.match(/^(\d)(?:hybrid|hyb|hy|h|rescue|ut|utility)$/))) return `hy${m[1]}`;
  if ((m = s.match(/^(?:eisen|iron|e|i)(\d)$/) || s.match(/^(\d)(?:eisen|iron|i|e)$/))) return `i${m[1]}`;
  if (/^(pw|pitchingwedge|pitching|pitch)$/.test(s)) return 'pw';
  if (/^(gw|aw|uw|gapwedge|approachwedge|gap)$/.test(s)) return 'gw';
  if (/^(sw|sandwedge|sand)$/.test(s)) return 'sw';
  if (/^(lw|lobwedge|lob)$/.test(s)) return 'lw';
  if ((m = s.match(/(\d{2})(°|deg|grad)?/))) return `loft:${m[1]}`;
  return null;
}

export function matchClub(clubs, key) {
  if (!key) return null;
  if (key.startsWith('loft:')) {
    const loft = Number(key.slice(5));
    return clubs.find((c) => c.type === 'wedge' && Math.abs(c.loft - loft) <= 1) ?? null;
  }
  return clubs.find((c) => c.id === key) ?? null;
}

const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
const stdev = (arr) => {
  if (arr.length < 2) return null;
  const m = avg(arr);
  return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / (arr.length - 1));
};

export function parseLaunchMonitorCSV(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { error: 'Die Datei enthält keine Datenzeilen.' };
  // Manche Exporte haben Vorspann-Zeilen: erste Zeile mit „Club“/„Schläger“ als Kopf nehmen.
  let headerIdx = lines.findIndex((l) => /club|schl(ä|ae)ger/i.test(l));
  if (headerIdx < 0) return { error: 'Keine Spalte „Club“ bzw. „Schläger“ gefunden.' };
  const delim = detectDelimiter(lines[headerIdx]);
  const decimalComma = delim !== ',';
  const headers = splitLine(lines[headerIdx], delim);
  const cols = {};
  const units = {};
  headers.forEach((h, i) => {
    const f = fieldFor(h);
    if (f && cols[f] == null) {
      cols[f] = i;
      if (/yd|yard/i.test(h)) units[f] = 'yd';
      if (/mph/i.test(h)) units[f] = 'mph';
    }
  });
  if (cols.carry == null) return { error: 'Keine Carry-Spalte gefunden.' };

  const conv = (f, v) => {
    if (v == null) return null;
    if (units[f] === 'yd') return v * 0.9144;
    if (units[f] === 'mph') return v * 1.609;
    return v;
  };

  const groups = new Map();
  let rows = 0;
  for (const line of lines.slice(headerIdx + 1)) {
    const cells = splitLine(line, delim);
    const rawName = cells[cols.club];
    const carry = conv('carry', parseNum(cells[cols.carry], decimalComma));
    if (!rawName || carry == null || carry <= 0) continue;
    rows++;
    const key = canonicalClub(rawName) ?? `raw:${rawName}`;
    if (!groups.has(key)) groups.set(key, { key, rawName, carry: [], total: [], ballSpeed: [], launch: [], spin: [], side: [] });
    const g = groups.get(key);
    g.carry.push(carry);
    for (const f of ['total', 'ballSpeed', 'launch', 'spin', 'side']) {
      if (cols[f] == null) continue;
      const v = conv(f === 'side' ? 'side' : f, parseNum(cells[cols[f]], decimalComma));
      if (v != null) g[f].push(v);
    }
  }
  if (!rows) return { error: 'Keine gültigen Schläge gefunden.' };

  const result = [...groups.values()].map((g) => {
    const sd = stdev(g.side);
    return {
      key: g.key,
      rawName: g.rawName,
      count: g.carry.length,
      carry: Math.round(avg(g.carry)),
      total: g.total.length ? Math.round(avg(g.total)) : null,
      ballSpeed: g.ballSpeed.length ? Math.round(avg(g.ballSpeed)) : null,
      launch: g.launch.length ? Math.round(avg(g.launch) * 10) / 10 : null,
      spin: g.spin.length ? Math.round(avg(g.spin) / 10) * 10 : null,
      // Streuungsbreite ≈ 3σ der seitlichen Abweichung (deckt ~87 % der Schläge ab)
      dispersion: sd != null ? Math.round(sd * 3) : null,
    };
  });
  return { rows, groups: result };
}

export function sampleCSV() {
  const spec = [
    ['Driver', 218, 240, 148, 12.5, 2700, 10], ['3 Wood', 197, 214, 134, 11.8, 3600, 8],
    ['4 Hybrid', 176, 186, 122, 13.5, 4300, 7], ['5 Iron', 151, 158, 111, 14.8, 5100, 6],
    ['6 Iron', 143, 149, 106, 16.2, 5800, 5.5], ['7 Iron', 135, 140, 101, 18, 6500, 5],
    ['8 Iron', 125, 129, 95, 20.5, 7400, 4.5], ['9 Iron', 114, 117, 89, 23, 8200, 4],
    ['PW', 104, 106, 82, 26, 9000, 3.5], ['GW', 92, 93, 75, 29, 9600, 3],
    ['SW', 81, 82, 67, 32, 10200, 3], ['LW', 68, 68, 58, 35, 10800, 2.5],
  ];
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  const lines = ['Club,Carry (m),Total (m),Ball Speed (mph),Launch Angle,Spin Rate,Side (m)'];
  for (const [club, carry, total, speed, launch, spin, side] of spec) {
    for (let i = 0; i < 5; i++) {
      const k = rnd() * 0.06;
      lines.push([club, (carry * (1 + k)).toFixed(1), (total * (1 + k)).toFixed(1), (speed * (1 + k / 2)).toFixed(1),
        (launch + rnd() * 2).toFixed(1), Math.round(spin * (1 + rnd() * 0.1)), (rnd() * side * 2).toFixed(1)].join(','));
    }
  }
  return lines.join('\n');
}
