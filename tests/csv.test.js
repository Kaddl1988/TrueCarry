import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLaunchMonitorCSV, canonicalClub, sampleCSV, matchClub } from '../js/csv.js';
import { defaultBag } from '../js/data.js';

test('Schlägernamen werden in de/en erkannt', () => {
  const cases = {
    'Eisen 7': 'i7', '7i': 'i7', '7 Iron': 'i7', '3 Wood': 'w3', 'Holz 5': 'w5', '4H': 'hy4',
    'Hybrid 4': 'hy4', 'Sand Wedge': 'sw', PW: 'pw', Driver: 'dr', '52°': 'loft:52',
  };
  for (const [raw, id] of Object.entries(cases)) assert.equal(canonicalClub(raw), id, raw);
});

test('Deutsches CSV mit Semikolon, Dezimalkomma und Yards', () => {
  const r = parseLaunchMonitorCSV('Schläger;Carry (yd);Gesamt (yd)\n7 Eisen;145,5;152\n7 Eisen;140;147\n');
  assert.equal(r.rows, 2);
  assert.equal(r.groups[0].key, 'i7');
  assert.equal(r.groups[0].carry, Math.round(142.75 * 0.9144));
});

test('Vorspann-Zeilen vor dem Kopf werden übersprungen', () => {
  const r = parseLaunchMonitorCSV('Session 12.05.\nSpieler X\nClub,Carry\nPW,100\nPW,104\n');
  assert.equal(r.groups[0].carry, 102);
});

test('Fehlende Carry-Spalte ergibt verständlichen Fehler', () => {
  assert.match(parseLaunchMonitorCSV('Club,Speed\n7i,100').error, /Carry/);
});

test('Beispiel-Session: 60 Schläge, alle dem Standard-Bag zuordenbar, mit Streuung', () => {
  const r = parseLaunchMonitorCSV(sampleCSV());
  assert.equal(r.rows, 60);
  const bag = defaultBag();
  assert.ok(r.groups.every((g) => matchClub(bag, g.key)));
  assert.ok(r.groups.every((g) => g.dispersion > 0));
});
