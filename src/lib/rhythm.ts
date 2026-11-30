// Utilidades de la cuadrícula de plantillas de ritmo (mismas reglas que
// accordo-style en el núcleo).
import type { BassDegree, RhythmPattern } from "./api";

export const PPQ = 960;

export function isCompound(num: number, den: number): boolean {
  return num % 3 === 0 && num > 3 && den >= 8;
}

/** Tics de un pulso (tres unidades en compases compuestos). */
export function beatTicks(num: number, den: number): number {
  return ((PPQ * 4) / den) * (isCompound(num, den) ? 3 : 1);
}

/** Paso de la cuadrícula: semicorchea (simple) o sexta parte del pulso (compuesto). */
export function stepTicks(num: number, den: number): number {
  return beatTicks(num, den) / (isCompound(num, den) ? 6 : 4);
}

export function barTicks(num: number, den: number): number {
  return num * ((PPQ * 4) / den);
}

export const DEGREES: (BassDegree | null)[] = [null, "root", "third", "fifth", "octave", "low_fifth"];
export const DEGREE_LABEL: Record<BassDegree, string> = { root: "R", third: "3", fifth: "5", octave: "8", low_fifth: "5↓" };

/** Sonidos de percusión General MIDI que se muestran como filas por defecto. */
export const DEFAULT_DRUMS = [36, 38, 42];

export interface Grid {
  steps: number;
  bass: (BassDegree | null)[];
  harmony: boolean[];
  /** Filas de percusión: tecla GM → golpes. */
  drums: Map<number, boolean[]>;
}

export function patternToGrid(p: RhythmPattern): Grid {
  const step = stepTicks(p.meter.numerator, p.meter.denominator);
  const steps = (barTicks(p.meter.numerator, p.meter.denominator) * p.bars) / step;
  const idx = (at: number) => Math.min(steps - 1, Math.round(at / step));
  const bass: (BassDegree | null)[] = Array(steps).fill(null);
  for (const h of p.bass) bass[idx(h.at)] = h.degree;
  const harmony = Array(steps).fill(false);
  for (const h of p.harmony) harmony[idx(h.at)] = true;
  const drums = new Map<number, boolean[]>();
  for (const k of DEFAULT_DRUMS) drums.set(k, Array(steps).fill(false));
  for (const h of p.percussion) {
    if (!drums.has(h.key)) drums.set(h.key, Array(steps).fill(false));
    drums.get(h.key)![idx(h.at)] = true;
  }
  return { steps, bass, harmony, drums };
}

/** Golpes que no caen en la cuadrícula (p. ej. tresillos): al guardar desde la cuadrícula se redondean. */
export function offGridHits(p: RhythmPattern): number {
  const step = stepTicks(p.meter.numerator, p.meter.denominator);
  return [...p.bass, ...p.harmony, ...p.percussion].filter((h) => h.at % step !== 0).length;
}

/**
 * Convierte la cuadrícula en golpes; cada golpe de bajo o acorde dura hasta el
 * siguiente. Los golpes que ya estaban conservan su fuerza (acentos).
 */
export function gridToPattern(p: RhythmPattern, g: Grid): RhythmPattern {
  const step = stepTicks(p.meter.numerator, p.meter.denominator);
  const total = g.steps * step;
  const idx = (at: number) => Math.round(at / step);
  const bassVel = new Map(p.bass.map((h) => [idx(h.at), h.velocity]));
  const harmVel = new Map(p.harmony.map((h) => [idx(h.at), h.velocity]));
  const drumVel = new Map(p.percussion.map((h) => [`${h.key}:${idx(h.at)}`, h.velocity]));
  const until = (on: number[], i: number) => (i + 1 < on.length ? on[i + 1] * step : total);
  const bassOn = g.bass.map((d, i) => (d ? i : -1)).filter((i) => i >= 0);
  const harmOn = g.harmony.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  return {
    ...p,
    bass: bassOn.map((s, i) => ({ at: s * step, dur: until(bassOn, i) - s * step, degree: g.bass[s]!, velocity: bassVel.get(s) ?? 90 })),
    harmony: harmOn.map((s, i) => ({ at: s * step, dur: until(harmOn, i) - s * step, velocity: harmVel.get(s) ?? 75 })),
    percussion: [...g.drums.entries()].flatMap(([key, row]) =>
      row.map((v, s) => (v ? { at: s * step, dur: step, key, velocity: drumVel.get(`${key}:${s}`) ?? 100 } : null)).filter((x): x is NonNullable<typeof x> => x !== null),
    ),
  };
}

export function newPattern(id: string, num = 2, den = 4): RhythmPattern {
  return {
    id,
    name: "Nueva plantilla",
    genre: "",
    meter: { numerator: num, denominator: den },
    bars: 1,
    bass: [],
    harmony: [],
    percussion: [],
    source: null,
    validated: false,
    notes: "",
  };
}
