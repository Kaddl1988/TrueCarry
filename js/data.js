import { fmt } from './units.js';

// Stammdaten: Standard-Bag, Drill-Bibliothek, Zielgrafik-Konfiguration.

export const CLUB_TYPES = {
  driver: 'Driver', wood: 'Holz', hybrid: 'Hybrid', iron: 'Eisen', wedge: 'Wedge', putter: 'Putter',
};

export const SWINGS = [
  { key: 'nine', label: '9 Uhr' },
  { key: 'tenThirty', label: '10:30 Uhr' },
  { key: 'full', label: 'Voll' },
];

// Faustwerte für Teilschwünge, wenn noch nichts kalibriert ist.
export const SWING_RATIO = { nine: 0.6, tenThirty: 0.82 };

export function swingCarry(club, key) {
  if (key === 'full') return club.carry ?? null;
  return club.swings?.[key] ?? null;
}

export function defaultSwings(carry) {
  return { nine: Math.round(carry * SWING_RATIO.nine), tenThirty: Math.round(carry * SWING_RATIO.tenThirty) };
}

// Beispiel-Bag eines Spielers um Hcp 15 (Meter). Bewusst mit einer Lücke Hybrid 4 → Eisen 5.
export function defaultBag() {
  return [
    { id: 'dr', name: 'Driver', short: 'D', type: 'driver', loft: 10.5, carry: 215, total: 238, dispersion: 34 },
    { id: 'w3', name: 'Holz 3', short: '3W', type: 'wood', loft: 15, carry: 195, total: 212, dispersion: 28 },
    { id: 'w5', name: 'Holz 5', short: '5W', type: 'wood', loft: 18, carry: 183, total: 196, dispersion: 25 },
    { id: 'hy4', name: 'Hybrid 4', short: '4Hy', type: 'hybrid', loft: 22, carry: 172, total: 182, dispersion: 22 },
    { id: 'i5', name: 'Eisen 5', short: '5', type: 'iron', loft: 26, carry: 150, total: 158, dispersion: 19 },
    { id: 'i6', name: 'Eisen 6', short: '6', type: 'iron', loft: 29, carry: 142, total: 149, dispersion: 17 },
    { id: 'i7', name: 'Eisen 7', short: '7', type: 'iron', loft: 33, carry: 133, total: 139, dispersion: 15 },
    { id: 'i8', name: 'Eisen 8', short: '8', type: 'iron', loft: 37, carry: 123, total: 128, dispersion: 14 },
    { id: 'i9', name: 'Eisen 9', short: '9', type: 'iron', loft: 41, carry: 113, total: 117, dispersion: 12 },
    { id: 'pw', name: 'Pitching Wedge', short: 'PW', type: 'wedge', loft: 45, carry: 102, total: 105, dispersion: 11, swings: { nine: 62, tenThirty: 84 } },
    { id: 'gw', name: 'Gap Wedge 50°', short: 'GW', type: 'wedge', loft: 50, carry: 91, total: 93, dispersion: 10, swings: { nine: 55, tenThirty: 75 } },
    { id: 'sw', name: 'Sand Wedge 54°', short: 'SW', type: 'wedge', loft: 54, carry: 79, total: 80, dispersion: 9, swings: { nine: 47, tenThirty: 65 } },
    { id: 'lw', name: 'Lob Wedge 58°', short: 'LW', type: 'wedge', loft: 58, carry: 66, total: 66, dispersion: 8, swings: { nine: 38, tenThirty: 53 } },
    { id: 'pt', name: 'Putter', short: 'P', type: 'putter', loft: 3, carry: null, total: null, dispersion: null },
  ];
}

export const CATEGORIES = {
  wedge: { label: 'Wedges', short: 'Wedges' },
  driver: { label: 'Driver & Hölzer', short: 'Driver' },
  iron: { label: 'Eisen', short: 'Eisen' },
  putting: { label: 'Putting', short: 'Putting' },
  pressure: { label: 'Druck', short: 'Druck' },
};

// Zielgrafiken: r = Trefferradius (bzw. halbe Korridorbreite) im 300er-Koordinatensystem.
export const TARGETS = {
  green: { r: 48, hitLabel: 'Volltreffer', axes: 'both' },
  fairway: { r: 50, hitLabel: 'Fairway', axes: 'x' },
  hole: { r: 24, hitLabel: 'Gelocht', axes: 'both' },
  lag: { r: 56, hitLabel: 'In Zone', axes: 'both' },
};
export const TARGET_LABELS = { green: 'Grün mit Fahne', fairway: 'Fairway-Korridor', hole: 'Loch (Putting)', lag: 'Lag-Zone (1 m)' };

export const RESULT_LABELS = { short: 'Kurz', long: 'Lang', left: 'Links', right: 'Rechts' };

const byId = (clubs, id) => clubs.find((c) => c.id === id);

function midIron(clubs) {
  const irons = clubs.filter((c) => c.type === 'iron' && c.carry).sort((a, b) => a.loft - b.loft);
  return byId(clubs, 'i7') ?? irons[Math.floor(irons.length / 2)] ?? null;
}

// benchmark = erwartete Trefferquote (%) eines Spielers um Hcp 15. Grundlage für den Leistungs-Index (100 = Richtwert).
export const DRILLS = [
  {
    id: 'wedge-cal',
    name: 'Wedge-Kalibrierung',
    category: 'wedge',
    minutes: 30,
    target: 'green',
    benchmark: 45,
    summary: '3 Bälle je Wedge und Schwunglänge – 9 Uhr, 10:30 Uhr, Voll.',
    description: 'Kalibriert deine Wedge-Matrix auf 30–100 m. Die Ziel-Distanzen kommen direkt aus deinem Bag.',
    resolve(clubs) {
      const wedges = clubs.filter((c) => c.type === 'wedge' && c.carry).sort((a, b) => a.loft - b.loft);
      const steps = [];
      for (const w of wedges) {
        for (const s of SWINGS) {
          const dist = swingCarry(w, s.key);
          if (dist && dist >= 25 && dist <= 110) steps.push({ label: `${w.short} · ${s.label}`, sub: `Ziel ${fmt(dist)}`, balls: 3 });
        }
      }
      return steps.length ? steps : [{ label: 'Wedge · Voll', sub: `Ziel ${fmt(80)}`, balls: 3 }];
    },
  },
  {
    id: 'fairway-finder',
    name: 'Fairway-Finder',
    category: 'driver',
    minutes: 15,
    target: 'fairway',
    benchmark: 55,
    summary: '10 Bälle in ein 30 m breites Ziel-Fenster.',
    description: 'Wähle zwei Ziele auf der Range als Fairway-Begrenzung. Misst Trefferquote und Startlinien-Kontrolle.',
    resolve(clubs) {
      const dr = byId(clubs, 'dr') ?? clubs.find((c) => c.type === 'driver');
      return [{ label: `${dr?.name ?? 'Driver'} · Fairway-Fenster`, sub: `${fmt(30)} breit`, balls: 10 }];
    },
  },
  {
    id: 'iron-dispersion',
    name: 'Iron-Dispersion',
    category: 'iron',
    minutes: 15,
    target: 'green',
    benchmark: 35,
    summary: '10 Schläge auf eine feste Fahne – Längen- und Richtungsstreuung.',
    description: 'Ein Schläger, eine Fahne. Bewertet wird, wie eng dein Treffbild in Länge und Richtung liegt.',
    resolve(clubs) {
      const c = midIron(clubs);
      return [{ label: `${c?.name ?? 'Eisen 7'} · feste Fahne`, sub: c?.carry ? `Ziel ${fmt(c.carry)}` : 'Ziel wählen', balls: 10 }];
    },
  },
  {
    id: 'putting-gates',
    name: 'Putting-Gates',
    category: 'putting',
    minutes: 15,
    target: 'hole',
    benchmark: 70,
    summary: '10 Putts aus 1,5 m und 10 aus 3 m durch ein Tee-Gate.',
    description: 'Zwei Tees knapp breiter als der Putterkopf als Gate. Trainiert Startlinie und Kurz-Putts unter Kontrolle.',
    resolve() {
      return [
        { label: '1,5 m · Gate-Putts', sub: 'Durchs Gate ins Loch', balls: 10 },
        { label: '3 m · Gate-Putts', sub: 'Durchs Gate ins Loch', balls: 10 },
      ];
    },
  },
  {
    id: 'lag-putting',
    name: 'Lag-Putting',
    category: 'putting',
    minutes: 15,
    target: 'lag',
    benchmark: 65,
    summary: '10 lange Putts aus 10–15 m in die 1-m-Zone – 3-Putts vermeiden.',
    description: 'Treffer = der Ball bleibt innerhalb eines Schlägerlänge-Radius um das Loch liegen.',
    resolve() {
      return [
        { label: '10 m · Lag-Putt', sub: 'In die 1-m-Zone', balls: 5 },
        { label: '15 m · Lag-Putt', sub: 'In die 1-m-Zone', balls: 5 },
      ];
    },
  },
  {
    id: 'closing',
    name: 'Druck-Finisher',
    category: 'pressure',
    minutes: 10,
    target: 'green',
    benchmark: 55,
    streak: 5,
    summary: '5 Pflicht-Treffer in Folge. Ein Fehlschlag setzt die Serie zurück.',
    description: 'Der „Closing Drill“ am Ende jeder Einheit. Wähle Schläger und Ziel – erst bei 5 Treffern in Folge ist Schluss.',
    resolve(clubs) {
      const c = byId(clubs, 'i9') ?? midIron(clubs);
      return [{ label: `${c?.name ?? 'Eisen 9'} · Pflicht-Treffer`, sub: c?.carry ? `Ziel ${fmt(c.carry)}` : 'Ziel wählen', balls: Infinity }];
    },
  },
];

// Routinen: mehrere Drills am Stück mit automatischem Übergang.
export const ROUTINES = [
  {
    id: 'tour-60',
    name: 'Tour-Routine',
    minutes: 60,
    summary: 'Putting, Eisen, Driver und Druck-Finisher am Stück – mit automatischem Übergang und Gesamtauswertung.',
    sequence: ['putting-gates', 'iron-dispersion', 'fairway-finder', 'closing'],
  },
];
