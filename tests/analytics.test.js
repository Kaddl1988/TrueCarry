import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregate, weaknessRadar, suggestDrill, formQuote } from '../js/analytics.js';
import { fmt, setUnit, fromDisplay } from '../js/units.js';

const sess = (drillId, category, hits, total, daysAgo = 1) => ({ drillId, category, hits, total, date: Date.now() - daysAgo * 864e5 });

test('Index normalisiert auf den Richtwert des Drills', () => {
  assert.equal(aggregate([sess('putting-gates', 'putting', 14, 20)]).index, 100); // 70 % = Richtwert
  assert.equal(aggregate([sess('iron-dispersion', 'iron', 7, 20)]).index, 100); // 35 % = Richtwert
});

test('Schwächster Bereich wird nach Index bestimmt, nicht nach roher Quote', () => {
  const sessions = [
    sess('putting-gates', 'putting', 15, 20), // 75 % → Index 107
    sess('iron-dispersion', 'iron', 4, 10), // 40 % → Index 114
    sess('wedge-cal', 'wedge', 20, 36),
    sess('fairway-finder', 'driver', 6, 10),
    sess('closing', 'pressure', 5, 20), // 25 % → Index 45
  ];
  const radar = weaknessRadar(sessions);
  assert.ok(radar.iron.index > radar.putting.index, 'Eisen 40 % ist relativ stärker als Putting 75 %');
  assert.equal(suggestDrill(sessions).category, 'pressure');
});

test('Form-Quote vergleicht mit der Vorwoche', () => {
  const f = formQuote([sess('wedge-cal', 'wedge', 6, 10, 1), sess('wedge-cal', 'wedge', 4, 10, 9)]);
  assert.equal(f.rate, 60);
  assert.equal(f.delta, 20);
});

test('Einheiten: Yards-Anzeige rechnet korrekt um', () => {
  setUnit('yd');
  assert.equal(fmt(137.16), '150 yd');
  assert.ok(Math.abs(fromDisplay(150) - 137.16) < 0.01);
  setUnit('m');
  assert.equal(fmt(137.16), '137 m');
});
