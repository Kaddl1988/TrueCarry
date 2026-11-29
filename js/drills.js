// Alle Drills: eingebaute Bibliothek + selbst angelegte Drills aus dem Speicher.
import * as store from './store.js';
import { DRILLS } from './data.js';

function hydrate(d) {
  return {
    ...d,
    custom: true,
    resolve: () => (d.steps ?? []).map((st) => ({ ...st, balls: d.streak ? Infinity : Number(st.balls) || 1 })),
  };
}

export const customDrills = () => (store.get()?.customDrills ?? []).map(hydrate);
export const allDrills = () => [...DRILLS, ...customDrills()];
export const findDrill = (id) => allDrills().find((d) => d.id === id) ?? null;
