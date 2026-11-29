import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultTracer, classify, pathPoints, easeFlight, tracerFromTrack } from '../js/tracer/shape.js';

const S = { x: 0.5, y: 0.86 };
const make = (bias, A, L) => ({ ...defaultTracer(S), bias, A, L });
const ASPECT = 9 / 16;

test('Flugkurven-Erkennung (Rechtshänder, Kamera hinter dem Spieler)', () => {
  const cases = [
    [make(0, { x: 0.5, y: 0.24 }, { x: 0.505, y: 0.45 }), 'Gerade'],
    [make(0, { x: 0.5, y: 0.25 }, { x: 0.42, y: 0.45 }), 'Draw'],
    [make(0, { x: 0.5, y: 0.22 }, { x: 0.58, y: 0.45 }), 'Fade'],
    [make(-0.06, { x: 0.5, y: 0.26 }, { x: 0.72, y: 0.47 }), 'Slice'],
    [make(0.08, { x: 0.52, y: 0.27 }, { x: 0.3, y: 0.47 }), 'Hook'],
    [make(0.12, { x: 0.57, y: 0.25 }, { x: 0.55, y: 0.45 }), 'Push'],
    [make(-0.12, { x: 0.43, y: 0.25 }, { x: 0.45, y: 0.45 }), 'Pull'],
  ];
  for (const [tr, label] of cases) assert.equal(classify(tr, ASPECT).label, label, label);
});

test('Höhe und Zielkorridor', () => {
  assert.equal(classify(make(0, { x: 0.5, y: 0.12 }, { x: 0.5, y: 0.45 })).height, 'Hoch');
  assert.equal(classify(make(0, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.6 })).height, 'Flach');
  assert.ok(classify(make(0, { x: 0.5, y: 0.24 }, { x: 0.51, y: 0.45 })).inCorridor);
  assert.ok(!classify(make(0, { x: 0.5, y: 0.24 }, { x: 0.75, y: 0.45 })).inCorridor);
});

test('Bahn beginnt am Ball, endet am Landepunkt und erreicht den Apex', () => {
  const tr = make(0.05, { x: 0.55, y: 0.2 }, { x: 0.6, y: 0.44 });
  const pts = pathPoints(tr);
  assert.deepEqual(pts[0], tr.S);
  assert.ok(Math.abs(pts[pts.length - 1].x - tr.L.x) < 1e-9);
  assert.ok(Math.abs(Math.min(...pts.map((p) => p.y)) - tr.A.y) < 0.005);
});

test('Flugzeit-Verlauf: Ball am Anfang schneller', () => {
  assert.equal(easeFlight(0), 0);
  assert.equal(easeFlight(1), 1);
  assert.ok(easeFlight(0.5) > 0.5);
});

// Simuliert, was das Auto-Tracking aus einem Video liefert.
function track(tr, flight = 2.3, until = 1) {
  const path = pathPoints(tr, 120);
  const out = [];
  for (let i = 1; i <= 69 * until; i++) {
    const p = i / 69;
    out.push({ t: p * flight, ...path[Math.round(easeFlight(p) * (path.length - 1))] });
  }
  return out;
}

test('Komplett verfolgter Flug → Apex, Landepunkt und Kurve werden rekonstruiert', () => {
  for (const truth of [make(0, { x: 0.5, y: 0.25 }, { x: 0.42, y: 0.45 }), make(-0.06, { x: 0.5, y: 0.26 }, { x: 0.72, y: 0.47 })]) {
    const { tracer, quality, flight } = tracerFromTrack(track(truth), S);
    assert.equal(quality, 'good');
    assert.ok(Math.abs(tracer.A.y - truth.A.y) < 0.02, `Apex-Höhe ${tracer.A.y}`);
    assert.ok(Math.abs(tracer.L.x - truth.L.x) < 0.03, `Landepunkt ${tracer.L.x}`);
    assert.ok(Math.abs(flight - 2.3) < 0.2);
    assert.equal(classify(tracer, ASPECT).label, classify(truth, ASPECT).label);
  }
});

test('Nur Abflug sichtbar → Startrichtung stimmt trotzdem', () => {
  const truth = make(0.15, { x: 0.58, y: 0.25 }, { x: 0.66, y: 0.45 });
  const { tracer } = tracerFromTrack(track(truth, 2.3, 0.25), S);
  assert.ok(tracer.bias > 0.08, `bias ${tracer.bias}`);
  assert.equal(classify(tracer, ASPECT).startText.includes('rechts'), true);
});

test('Ohne verwertbare Punkte bleibt der Standard-Tracer', () => {
  const { quality, tracer } = tracerFromTrack([{ t: 0.1, x: 0.5, y: 0.9 }], S);
  assert.equal(quality, 'none');
  assert.equal(tracer.bias, 0);
});
