import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversine, projector, greenDistances, reachCarry, pointInPolygon, hazardsAhead, parseOSM, courseChoices, buildCourse, centroid, parseNearby, paddedBox } from '../js/geo.js';

const P = { lat: 50, lon: 8 };
const pr = projector(P);
// Rechteck in Metern relativ zum Spieler (x = Ost, y = Nord) → lat/lon-Polygon
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]].map(([x, y]) => pr.toLL({ x, y }));
const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

test('Haversine: 1° Breite ≈ 111 km', () => {
  assert.ok(near(haversine({ lat: 50, lon: 8 }, { lat: 51, lon: 8 }), 111195, 50));
});

test('Projektion hin und zurück ist verlustfrei', () => {
  const q = pr.toLL({ x: 120, y: -80 });
  const back = pr.toXY(q);
  assert.ok(near(back.x, 120, 0.01) && near(back.y, -80, 0.01));
});

test('Grün vorne/Mitte/hinten: 20 m tiefes Grün 100 m nördlich', () => {
  const g = greenDistances(P, rect(-12, 90, 12, 110));
  assert.ok(near(g.front, 90), `vorne ${g.front}`);
  assert.ok(near(g.center, 100), `mitte ${g.center}`);
  assert.ok(near(g.back, 110), `hinten ${g.back}`);
});

test('Auf dem Grün: vorne 0', () => {
  const g = greenDistances(P, rect(-10, -10, 10, 10));
  assert.equal(g.front, 0);
});

test('Hindernis: bis hin und darüber hinweg', () => {
  const { reach, carry } = reachCarry(P, rect(-5, 150, 5, 170));
  assert.ok(near(reach, 150));
  assert.ok(near(carry, Math.hypot(5, 170)));
});

test('Hindernisse entlang der Bahn mit Seite, sortiert; hinter dem Spieler ignoriert', () => {
  const green = centroid(rect(-10, 290, 10, 310));
  const features = [
    { type: 'bunker', poly: rect(-30, 200, -18, 215) }, // links
    { type: 'water', poly: rect(15, 120, 40, 140) }, // rechts
    { type: 'bunker', poly: rect(-5, -60, 5, -40) }, // hinter dem Spieler
  ];
  const hz = hazardsAhead(P, green, features);
  assert.equal(hz.length, 2);
  assert.equal(hz[0].type, 'water');
  assert.equal(hz[0].side, 'rechts');
  assert.equal(hz[1].side, 'links');
});

test('Punkt-in-Polygon', () => {
  const poly = rect(0, 0, 100, 100);
  assert.ok(pointInPolygon(pr.toLL({ x: 50, y: 50 }), poly));
  assert.ok(!pointInPolygon(pr.toLL({ x: 150, y: 50 }), poly));
});

test('OSM-Daten: Löcher je Platz, sortiert, Grün zugeordnet, Nachbarplatz getrennt', () => {
  const ll = (x, y) => { const q = pr.toLL({ x, y }); return { lat: q.lat, lon: q.lon }; };
  const way = (id, tags, pts) => ({ type: 'way', id, tags, geometry: pts.map(([x, y]) => ll(x, y)) });
  const json = {
    elements: [
      way(1, { leisure: 'golf_course', name: 'GC Testplatz' }, [[-100, -100], [600, -100], [600, 900], [-100, 900], [-100, -100]]),
      way(10, { golf: 'hole', ref: '2', par: '3' }, [[0, 500], [0, 650]]),
      way(11, { golf: 'hole', ref: '1', par: '4', handicap: '7' }, [[0, 0], [0, 350]]),
      way(20, { golf: 'green' }, [[-12, 340], [12, 340], [12, 362], [-12, 362], [-12, 340]]),
      way(21, { golf: 'green' }, [[-10, 640], [10, 640], [10, 660], [-10, 660], [-10, 640]]),
      way(30, { golf: 'bunker' }, [[15, 300], [25, 300], [25, 310], [15, 310], [15, 300]]),
      // Nachbarplatz ohne Umriss, 3 km entfernt
      way(40, { golf: 'hole', ref: '1' }, [[3000, 0], [3000, 300]]),
    ],
  };
  const raw = parseOSM(json);
  const choices = courseChoices(raw, P);
  assert.equal(choices.length, 2);
  assert.equal(choices[0].name, 'GC Testplatz');
  const course = buildCourse(raw, choices[0].id, P);
  assert.deepEqual(course.holes.map((h) => h.ref), ['1', '2']);
  assert.equal(course.holes[0].greenId, 20);
  assert.equal(course.holes[1].greenId, 21);
  assert.equal(course.holes[0].par, 4);
  assert.equal(course.holes[0].hcp, 7);
  assert.ok(near(course.holes[0].length, 350, 1));
  assert.equal(course.bunkers.length, 1);
});

test('Plätze in der Nähe: nach Entfernung sortiert, Mitte aus Umriss, Dubletten zusammengefasst', () => {
  const bb = (lat, lon) => ({ minlat: lat - 0.005, minlon: lon - 0.008, maxlat: lat + 0.005, maxlon: lon + 0.008 });
  const json = {
    elements: [
      { type: 'way', id: 1, bounds: bb(50.2, 8), tags: { leisure: 'golf_course', name: 'GC Fern', 'addr:city': 'Fernstadt' } },
      { type: 'way', id: 2, bounds: bb(50.05, 8), tags: { leisure: 'golf_course', name: 'GC Nah', website: 'gc-nah.de' } },
      // Gleicher Platz zusätzlich als Relation erfasst → nur einmal anzeigen, Infos zusammenführen
      { type: 'relation', id: 3, center: { lat: 50.0505, lon: 8.0005 }, tags: { leisure: 'golf_course', name: 'GC Nah', 'addr:city': 'Nahdorf', holes: '18' } },
      { type: 'way', id: 4, center: { lat: 50.1, lon: 8.1 }, tags: { leisure: 'golf_course' } },
    ],
  };
  const list = parseNearby(json, P);
  assert.deepEqual(list.map((c) => c.name), ['GC Nah', 'Golfplatz ohne Namen', 'GC Fern']);
  assert.equal(list[0].city, 'Nahdorf');
  assert.equal(list[0].holes, 18);
  assert.equal(list[0].website, 'gc-nah.de');
  assert.ok(near(list[0].dist, 5560, 30), `Distanz ${list[0].dist}`);
  assert.ok(list[0].bbox);
});

test('Lade-Rechteck: Umriss plus Rand, ohne Umriss großzügig um die Mitte', () => {
  const withBox = paddedBox({ center: { lat: 50, lon: 8 }, bbox: { s: 49.99, w: 7.99, n: 50.01, e: 8.01 } });
  assert.ok(Number(withBox.s) < 49.99 && Number(withBox.n) > 50.01);
  assert.ok(Number(withBox.s) > 49.985); // ~250 m Rand
  const noBox = paddedBox({ center: { lat: 50, lon: 8 }, bbox: null });
  assert.ok(Number(noBox.n) - Number(noBox.s) > 0.02); // ~1,5 km in jede Richtung
});
