// Aritmética de alturas deletreadas (equivale a accordo-domain/src/pitch.rs).
import type { Interval, SpelledPitch, StepName } from "./api";

export const STEPS: StepName[] = ["C", "D", "E", "F", "G", "A", "B"];
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const SHARP_ORDER: StepName[] = ["F", "C", "G", "D", "A", "E", "B"];

export function stepIndex(step: StepName): number {
  return STEPS.indexOf(step);
}

export function midi(p: SpelledPitch): number {
  return (p.octave + 1) * 12 + NATURAL[stepIndex(p.step)] + p.alter;
}

/** Alteración que la armadura (en quintas) aplica a una letra. */
export function keyAlter(fifths: number, step: StepName): number {
  const n = Math.abs(fifths);
  if (fifths > 0 && SHARP_ORDER.slice(0, n).includes(step)) return 1;
  if (fifths < 0 && SHARP_ORDER.slice(7 - n).includes(step)) return -1;
  return 0;
}

export function transpose(p: SpelledPitch, iv: Interval): SpelledPitch | null {
  const total = p.octave * 7 + stepIndex(p.step) + iv.steps;
  const step = STEPS[((total % 7) + 7) % 7];
  const octave = Math.floor(total / 7);
  const target = midi(p) + iv.semitones;
  const alter = target - ((octave + 1) * 12 + NATURAL[stepIndex(step)]);
  if (alter < -2 || alter > 2 || target < 0 || target > 127) return null;
  return { step, alter, octave };
}

export function inverse(iv: Interval): Interval {
  return { steps: -iv.steps, semitones: -iv.semitones };
}

/** Nota de la letra indicada (según armadura) en la octava más cercana a `reference` (MIDI). */
export function nearestPitch(step: StepName, fifths: number, reference: number): SpelledPitch {
  const alter = keyAlter(fifths, step);
  let best: SpelledPitch = { step, alter, octave: 4 };
  for (let octave = 0; octave <= 8; octave++) {
    const cand = { step, alter, octave };
    if (Math.abs(midi(cand) - reference) < Math.abs(midi(best) - reference)) best = cand;
  }
  return best;
}

/** Sube o baja una letra respetando la armadura. */
export function stepBy(p: SpelledPitch, delta: number, fifths: number): SpelledPitch {
  const total = p.octave * 7 + stepIndex(p.step) + delta;
  const step = STEPS[((total % 7) + 7) % 7];
  return { step, alter: keyAlter(fifths, step), octave: Math.floor(total / 7) };
}

const NAMES_ES: Record<StepName, string> = { C: "Do", D: "Re", E: "Mi", F: "Fa", G: "Sol", A: "La", B: "Si" };
const ACC: Record<number, string> = { [-2]: "𝄫", [-1]: "♭", 0: "", 1: "♯", 2: "𝄪" };

export function nameEs(p: SpelledPitch): string {
  return `${NAMES_ES[p.step]}${ACC[p.alter] ?? ""}${p.octave}`;
}

const SHARP_NAMES = ["Do", "Do♯", "Re", "Re♯", "Mi", "Fa", "Fa♯", "Sol", "Sol♯", "La", "La♯", "Si"];

/** Nombre de una altura MIDI sonora (con sostenidos; octava científica, Do4 = 60). */
export function midiNameEs(m: number): string {
  return `${SHARP_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
}
