import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeGaps, playsLike, recommend, windFactor, relativeWind, gapTolerance } from '../js/calc.js';
import { defaultBag } from '../js/data.js';

const cfg = (o = {}) => ({ distance: 140, windSpeed: 0, windDir: 0, elevation: 0, altitude: 100, refAltitude: 100, temp: 20, ...o });

test('ohne Wind und Höhe ist Plays-Like gleich der Fahnen-Distanz', () => {
  assert.equal(playsLike(cfg()).playsLike, 140);
});

test('Gegenwind verlängert stärker als Rückenwind verkürzt', () => {
  const head = playsLike(cfg({ windSpeed: 20, windDir: 0 })).playsLike - 140;
  const tail = 140 - playsLike(cfg({ windSpeed: 20, windDir: 180 })).playsLike;
  assert.ok(head > 0 && tail > 0);
  assert.ok(head > tail);
});

test('bergauf zählt 1:1, dünne Luft und Wärme verkürzen', () => {
  assert.equal(playsLike(cfg({ elevation: 10 })).playsLike, 150);
  assert.ok(playsLike(cfg({ altitude: 1600 })).playsLike < 140);
  assert.ok(playsLike(cfg({ temp: 35 })).playsLike < 140);
  assert.ok(playsLike(cfg({ temp: 0 })).playsLike > 140);
});

test('Wind von rechts → rechts der Fahne zielen', () => {
  assert.equal(playsLike(cfg({ windSpeed: 20, windDir: 90 })).aim.side, 'rechts');
  assert.equal(playsLike(cfg({ windSpeed: 20, windDir: 270 })).aim.side, 'links');
});

test('Wind-Faktor: Wedge reagiert stärker als Driver, Teilschwung flacher', () => {
  const bag = defaultBag();
  const dr = bag.find((c) => c.id === 'dr');
  const lw = bag.find((c) => c.id === 'lw');
  assert.ok(windFactor(lw) > windFactor(dr));
  assert.ok(windFactor(lw, '9 Uhr') < windFactor(lw));
});

test('Empfehlung: 140 m windstill → Eisen 6 (142 m)', () => {
  const rec = recommend(defaultBag(), cfg());
  assert.equal(rec.best.club.id, 'i6');
  assert.equal(rec.best.swing, 'Voll');
});

test('Empfehlung nutzt Teilschwünge der Wedges', () => {
  const rec = recommend(defaultBag(), cfg({ distance: 48 }));
  assert.equal(rec.best.club.id, 'sw');
  assert.equal(rec.best.swing, '9 Uhr');
});

test('Reichweiten-Warnung bei zu langer Distanz', () => {
  assert.equal(recommend(defaultBag(), cfg({ distance: 260 })).outOfRange, 'long');
});

test('Lücken-Check: Hybrid 4 → Eisen 5 ist kritisch, Wedge-Abstände sind ok', () => {
  const gaps = analyzeGaps(defaultBag());
  assert.equal(gaps.find((g) => g.from.id === 'hy4').level, 'critical');
  assert.equal(gaps.find((g) => g.from.id === 'gw').level, 'ok');
});

test('Erlaubte Lücke wächst mit der Distanz', () => {
  assert.equal(gapTolerance(80), 13);
  assert.ok(gapTolerance(220) > 19);
});

test('Überlappung wird erkannt', () => {
  const clubs = [{ id: 'a', name: 'A', type: 'iron', loft: 30, carry: 150 }, { id: 'b', name: 'B', type: 'iron', loft: 32, carry: 148 }];
  assert.equal(analyzeGaps(clubs)[0].level, 'overlap');
});

test('Relative Windrichtung aus Wetter + Spielrichtung', () => {
  assert.equal(relativeWind(0, 0), 0); // Wind aus N, Spiel nach N → Gegenwind
  assert.equal(relativeWind(90, 0), 90); // aus O, Spiel nach N → von rechts
  assert.equal(relativeWind(0, 180), 180); // aus N, Spiel nach S → Rückenwind
  assert.equal(relativeWind(300, 0), 315); // auf 45° gerundet
});
