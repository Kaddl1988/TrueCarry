// Geo-Rechnung für den Platz-GPS: Distanzen, lokale Projektion, Grün vorne/Mitte/hinten, Hindernisse,
// Platzdaten aus OpenStreetMap (Overpass API). Punkte sind immer { lat, lon }.

const EARTH = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Ebene Näherung um einen Ursprung (auf Platzgröße < 0,1 % Fehler). x = Ost, y = Nord, in Metern. */
export function projector(origin) {
  // Meter pro Grad abhängig von der Breite (WGS84-Näherung).
  const phi = rad(origin.lat);
  const kx = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
  const ky = 111132.954 - 559.822 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
  return {
    toXY: (p) => ({ x: (p.lon - origin.lon) * kx, y: (p.lat - origin.lat) * ky }),
    toLL: (q) => ({ lat: origin.lat + q.y / ky, lon: origin.lon + q.x / kx }),
  };
}

const trim = (poly) => (poly.length > 1 && poly[0].lat === poly[poly.length - 1].lat && poly[0].lon === poly[poly.length - 1].lon ? poly.slice(0, -1) : poly);

export function centroid(poly) {
  const pts = trim(poly);
  return { lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length, lon: pts.reduce((a, p) => a + p.lon, 0) / pts.length };
}

function distToSegment(p, a, b) {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const len2 = ex * ex + ey * ey;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * ex), p.y - (a.y + t * ey));
}

/** Kürzeste Distanz von einem Punkt zu einer Linie (z. B. Bahnverlauf eines Lochs). */
export function distToPolyline(point, line) {
  const pr = projector(point);
  const pts = line.map(pr.toXY);
  if (pts.length === 1) return Math.hypot(pts[0].x, pts[0].y);
  let min = Infinity;
  for (let i = 0; i < pts.length - 1; i++) min = Math.min(min, distToSegment({ x: 0, y: 0 }, pts[i], pts[i + 1]));
  return min;
}

/** Distanz zum Grün: Mitte = Schwerpunkt, vorne/hinten = Schnittpunkte der Linie Spieler→Mitte mit dem Grün-Rand. */
export function greenDistances(player, poly) {
  const c = centroid(poly);
  const center = haversine(player, c);
  const pr = projector(player);
  const C = pr.toXY(c);
  const len = Math.hypot(C.x, C.y);
  if (len < 1) return { front: 0, center: 0, back: 0 };
  const d = { x: C.x / len, y: C.y / len };
  const pts = trim(poly).map(pr.toXY);
  const ts = [];
  for (let i = 0; i < pts.length; i++) {
    const A = pts[i];
    const B = pts[(i + 1) % pts.length];
    const e = { x: B.x - A.x, y: B.y - A.y };
    const det = e.x * d.y - d.x * e.y;
    if (Math.abs(det) < 1e-9) continue;
    const t = (e.x * A.y - A.x * e.y) / det;
    const u = (d.x * A.y - d.y * A.x) / det;
    if (u >= 0 && u <= 1 && t >= 0) ts.push(t);
  }
  if (ts.length >= 2) return { front: Math.min(...ts), center, back: Math.max(...ts) };
  if (ts.length === 1) return { front: 0, center, back: ts[0] }; // Spieler steht auf dem Grün
  return { front: Math.max(0, center - 10), center, back: center + 10 };
}

/** Bis zu einem Hindernis (vorderste Kante) und darüber hinweg (hinterste Kante). */
export function reachCarry(player, poly) {
  const pr = projector(player);
  const pts = trim(poly).map(pr.toXY);
  let reach = Infinity;
  let carry = 0;
  for (let i = 0; i < pts.length; i++) {
    reach = Math.min(reach, distToSegment({ x: 0, y: 0 }, pts[i], pts[(i + 1) % pts.length]));
    carry = Math.max(carry, Math.hypot(pts[i].x, pts[i].y));
  }
  return { reach, carry };
}

/** Hindernisse entlang der Bahn zwischen Spieler und Grün, sortiert nach Entfernung. */
export function hazardsAhead(player, greenCenter, features, holeLine = null) {
  const pr = projector(player);
  const G = pr.toXY(greenCenter);
  const gLen = Math.hypot(G.x, G.y) || 1;
  const out = [];
  for (const f of features) {
    const c = centroid(f.poly);
    const P = pr.toXY(c);
    const along = (P.x * G.x + P.y * G.y) / gLen;
    if (along < 5 || along > gLen + 25) continue;
    const off = holeLine ? distToPolyline(c, holeLine) : Math.abs(G.x * P.y - G.y * P.x) / gLen;
    if (off > 55) continue;
    const { reach, carry } = reachCarry(player, f.poly);
    const cross = G.x * P.y - G.y * P.x;
    out.push({ type: f.type, reach, carry, side: Math.abs(cross) / gLen < 8 ? 'mittig' : cross > 0 ? 'links' : 'rechts', poly: f.poly });
  }
  return out.sort((a, b) => a.reach - b.reach);
}

const r6 = (n) => Math.round(n * 1e6) / 1e6;
const geom = (el) => (el.geometry ?? []).map((g) => ({ lat: r6(g.lat), lon: r6(g.lon) }));

/** Overpass-Antwort → kompaktes Platzmodell. Grüns werden dem Loch zugeordnet, dessen Bahn dort endet. */
/** Punkt-in-Polygon (Strahlverfahren) direkt auf lat/lon – auf Platzgröße ausreichend genau. */
export function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a.lat > p.lat) !== (b.lat > p.lat) && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}

/** Overpass-Antwort → Rohdaten aller Plätze im Umkreis (Löcher einem Platz-Umriss zugeordnet). */
export function parseOSM(json) {
  const courses = [];
  const holes = [];
  const greens = [];
  const bunkers = [];
  const water = [];
  for (const el of json.elements ?? []) {
    const t = el.tags ?? {};
    if (t.leisure === 'golf_course') {
      const rings = el.type === 'way' ? [geom(el)] : (el.members ?? []).filter((m) => m.role !== 'inner' && m.geometry?.length).map((m) => geom(m));
      courses.push({ id: `${el.type}/${el.id}`, name: t.name ?? 'Golfplatz', rings: rings.filter((r) => r.length > 2) });
      continue;
    }
    if (el.type !== 'way' || !el.geometry?.length) continue;
    const g = geom(el);
    switch (t.golf) {
      case 'hole': holes.push({ id: el.id, ref: t.ref ?? null, par: t.par ? Number(t.par) : null, hcp: t.handicap ? Number(t.handicap) : null, name: t.name ?? null, line: g }); break;
      case 'green': if (g.length > 2) greens.push({ id: el.id, poly: g }); break;
      case 'bunker': if (g.length > 2) bunkers.push({ type: 'bunker', poly: g }); break;
      case 'water_hazard':
      case 'lateral_water_hazard': if (g.length > 2) water.push({ type: 'water', poly: g }); break;
      default:
    }
  }
  // Loch → Platz: Mitte der Bahn liegt im Umriss. Ohne Umriss landet alles in einem Platz.
  for (const h of holes) {
    const mid = h.line[Math.floor(h.line.length / 2)];
    h.courseId = courses.find((c) => c.rings.some((r) => pointInPolygon(mid, r)))?.id ?? null;
  }
  clusterUnassigned(holes, courses);
  return { courses, holes, greens, bunkers, water };
}

/** Löcher ohne Platz-Umriss (z. B. Platz nur als Relation erfasst): über Nähe zu Plätzen gruppieren. */
function clusterUnassigned(holes, courses) {
  const open = holes.filter((h) => !h.courseId);
  const ends = (h) => [h.line[0], h.line[h.line.length - 1]];
  const close = (a, b) => ends(a).some((p) => ends(b).some((q) => haversine(p, q) < 220));
  const named = courses.filter((c) => !c.rings.length);
  let k = 0;
  for (const h of open) {
    if (h.courseId) continue;
    const id = `cluster/${k++}`;
    h.courseId = id;
    const queue = [h];
    while (queue.length) {
      const a = queue.pop();
      for (const b of open) if (!b.courseId && close(a, b)) { b.courseId = id; queue.push(b); }
    }
  }
  // Genau ein Platz ohne Umriss bekannt → dessen Namen verwenden.
  if (k === 1 && named.length === 1) {
    for (const h of open) h.courseId = named[0].id;
  } else {
    for (let i = 0; i < k; i++) courses.push({ id: `cluster/${i}`, name: named.length === 1 ? named[0].name : 'Golfplatz', rings: [] });
  }
}

/** Plätze zur Auswahl, nächster zuerst. */
export function courseChoices(raw, player) {
  const ids = [...new Set(raw.holes.map((h) => h.courseId))];
  const list = ids.map((id) => {
    const hs = raw.holes.filter((h) => h.courseId === id);
    const dist = Math.min(...hs.map((h) => distToPolyline(player, h.line)));
    const c = raw.courses.find((x) => x.id === id);
    return { id, name: c?.name ?? 'Golfplatz', holes: hs.length, dist };
  });
  if (!list.length && raw.greens.length) list.push({ id: 'greens', name: 'Grüns in der Nähe', holes: 0, dist: 0 });
  return list.sort((a, b) => a.dist - b.dist);
}

/** Kompaktes Modell eines Platzes: nur dessen Löcher, zugeordnete Grüns und Hindernisse in Bahnnähe. */
export function buildCourse(raw, courseId, origin) {
  const near = (poly, lines) => { const c = centroid(poly); return lines.some((l) => distToPolyline(c, l) < 120); };
  const holes = raw.holes.filter((h) => h.courseId === courseId).map((h) => ({ ...h }));
  const lines = holes.map((h) => h.line);
  const greens = courseId === 'greens' ? raw.greens : raw.greens.filter((g) => near(g.poly, lines));
  for (const h of holes) {
    const end = h.line[h.line.length - 1];
    let best = null;
    let bd = Infinity;
    for (const gr of greens) {
      const dd = haversine(end, centroid(gr.poly));
      if (dd < bd) { bd = dd; best = gr; }
    }
    h.greenId = best && bd < 90 ? best.id : null;
    h.length = h.line.slice(1).reduce((a, p, i) => a + haversine(h.line[i], p), 0);
    delete h.courseId;
  }
  holes.sort((a, b) => (parseInt(a.ref, 10) || 999) - (parseInt(b.ref, 10) || 999));
  const name = raw.courses.find((c) => c.id === courseId)?.name ?? (courseId === 'greens' ? 'Grüns in der Nähe' : 'Golfplatz');
  return {
    name,
    origin: { lat: r6(origin.lat), lon: r6(origin.lon) },
    fetchedAt: Date.now(),
    holes,
    greens,
    bunkers: lines.length ? raw.bunkers.filter((b) => near(b.poly, lines)) : raw.bunkers,
    water: lines.length ? raw.water.filter((w) => near(w.poly, lines)) : raw.water,
  };
}

const FEATURES = 'way["golf"~"^(hole|green|bunker|water_hazard|lateral_water_hazard)$"]';

export function overpassQuery(lat, lon, radius = 2500) {
  const a = `around:${radius},${lat},${lon}`;
  return `[out:json][timeout:40];${FEATURES}(${a});out tags geom;way["leisure"="golf_course"](${a});out tags geom;relation["leisure"="golf_course"](${a});out tags;`;
}

/** Alle Golf-Daten in einem Rechteck (Platz-Umriss + Rand) – zum Laden eines Platzes aus der Umkreissuche. */
export function areaQuery({ s, w, n, e }) {
  const b = `${s},${w},${n},${e}`;
  return `[out:json][timeout:40];${FEATURES}(${b});out tags geom;way["leisure"="golf_course"](${b});out tags geom;relation["leisure"="golf_course"](${b});out tags;`;
}

/** Nur Name, Mittelpunkt und Umriss-Rechteck aller Plätze im Umkreis – klein und schnell. */
export function nearbyQuery(lat, lon, radiusKm = 25) {
  const a = `around:${Math.round(radiusKm * 1000)},${lat},${lon}`;
  return `[out:json][timeout:30];(way["leisure"="golf_course"](${a});relation["leisure"="golf_course"](${a}););out tags center bb;`;
}

/** Overpass-Antwort der Umkreissuche → Liste nach Entfernung, Dubletten (Umriss + Relation) zusammengefasst. */
export function parseNearby(json, player) {
  const list = [];
  for (const el of json.elements ?? []) {
    const t = el.tags ?? {};
    const b = el.bounds;
    // Overpass liefert mit „bb“ oft kein „center“ → Mitte aus dem Umriss-Rechteck.
    const c = el.center ?? (b ? { lat: (b.minlat + b.maxlat) / 2, lon: (b.minlon + b.maxlon) / 2 } : el.lat != null ? { lat: el.lat, lon: el.lon } : null);
    if (!c) continue;
    list.push({
      id: `${el.type}/${el.id}`,
      name: t.name ?? 'Golfplatz ohne Namen',
      center: { lat: r6(c.lat), lon: r6(c.lon) },
      bbox: b ? { s: b.minlat, w: b.minlon, n: b.maxlat, e: b.maxlon } : null,
      city: t['addr:city'] ?? t['addr:place'] ?? null,
      website: t.website ?? t['contact:website'] ?? null,
      holes: Number(t.holes ?? t['golf:holes'] ?? t['golf:course:holes']) || null,
      par: Number(t.par ?? t['golf:par']) || null,
      dist: haversine(player, c),
    });
  }
  list.sort((a, b) => a.dist - b.dist);
  const out = [];
  for (const c of list) {
    const dup = out.find((o) => o.name === c.name && haversine(o.center, c.center) < 1500);
    if (dup) { dup.city ??= c.city; dup.website ??= c.website; dup.holes ??= c.holes; if (!dup.bbox) dup.bbox = c.bbox; continue; }
    out.push(c);
  }
  return out;
}

/** Rechteck um einen Platz, mit Rand – damit am Umriss liegende Grüns/Bunker mitkommen. */
export function paddedBox(course, marginM = 250) {
  const b = course.bbox ?? { s: course.center.lat, w: course.center.lon, n: course.center.lat, e: course.center.lon };
  const dLat = marginM / 111132;
  const dLon = marginM / (111320 * Math.cos(rad(course.center.lat)));
  const pad = course.bbox ? 1 : 6; // ohne Umriss: großzügig um den Mittelpunkt (~1,5 km)
  return { s: (b.s - dLat * pad).toFixed(5), w: (b.w - dLon * pad).toFixed(5), n: (b.n + dLat * pad).toFixed(5), e: (b.e + dLon * pad).toFixed(5) };
}

const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

async function post(url, query, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Overpass-Abfrage mit Wiederholung und Ausweich-Server bei Überlastung. */
async function overpass(query, onStatus = () => {}) {
  const attempts = [ENDPOINTS[0], ENDPOINTS[0], ENDPOINTS[1]];
  let lastError = 'Kartendienst nicht erreichbar.';
  for (let i = 0; i < attempts.length; i++) {
    if (i) { onStatus(i === 2 ? 'Versuche Ausweich-Server …' : 'Kartendienst ausgelastet – neuer Versuch …'); await new Promise((r) => setTimeout(r, 3000)); }
    try {
      const res = await post(attempts[i], query, 45000);
      if (res.ok) {
        const json = await res.json();
        // Server-Zeitüberschreitung kommt als HTTP 200 mit leerer Liste und Hinweis.
        if (json.remark && /timed out|runtime error|out of memory/i.test(json.remark) && !json.elements?.length) { lastError = 'Kartendienst hat zu lange gebraucht – bitte erneut versuchen.'; continue; }
        return json;
      }
      lastError = [429, 502, 503, 504].includes(res.status) ? 'Kartendienst gerade überlastet – bitte gleich noch einmal versuchen.' : `Kartendienst-Fehler (${res.status}).`;
    } catch (err) {
      lastError = err.name === 'AbortError' ? 'Zeitüberschreitung beim Kartendienst.' : 'Keine Internetverbindung zum Kartendienst.';
    }
  }
  throw new Error(lastError);
}

/** Lädt alle Golf-Daten im Umkreis von 2,5 km (Spieler steht auf dem Platz). */
export async function fetchOSM(position, onStatus) {
  // Auf ~100 m gerundet – reicht, um den Platz zu finden.
  return parseOSM(await overpass(overpassQuery(position.lat.toFixed(3), position.lon.toFixed(3)), onStatus));
}

/** Plätze im Umkreis (Standort auf ~1 km gerundet). */
export async function fetchNearby(position, radiusKm, onStatus) {
  return parseNearby(await overpass(nearbyQuery(position.lat.toFixed(2), position.lon.toFixed(2), radiusKm), onStatus), position);
}

/** Platzdaten eines Platzes aus der Umkreissuche. */
export async function fetchCourseArea(course, onStatus) {
  return parseOSM(await overpass(areaQuery(paddedBox(course)), onStatus));
}
