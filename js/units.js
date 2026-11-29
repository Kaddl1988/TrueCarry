// Einheiten: intern wird immer in Metern gerechnet und gespeichert, angezeigt in m oder yd.
export const YD = 0.9144;
let unit = 'm';

export function setUnit(u) { unit = u === 'yd' ? 'yd' : 'm'; }
export const getUnit = () => unit;

export const toDisplay = (m) => (m == null ? null : unit === 'yd' ? m / YD : m);
export const fromDisplay = (v) => (v == null ? null : unit === 'yd' ? v * YD : v);

/** Zahl in Anzeige-Einheit, gerundet, ohne Einheit. */
export const d = (m) => (m == null || Number.isNaN(m) ? '–' : String(Math.round(toDisplay(m))));
/** Zahl mit Einheit, z. B. „144 m“ oder „157 yd“. */
export const fmt = (m) => (m == null || Number.isNaN(m) ? '–' : `${d(m)} ${unit}`);
/** Mit Vorzeichen, z. B. „+6 m“ / „−3 yd“. */
export function fmtSigned(m) {
  const v = Math.round(toDisplay(m));
  return `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v)} ${unit}`;
}
