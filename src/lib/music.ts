// Utilidades musicales de presentación (la lógica real vive en Rust).
import type { Mode } from "./api";
import { t } from "../i18n";

// Tónicas en la línea de quintas: índice = fifths + 7 (+3 para menor).
const LINE_OF_FIFTHS = [
  ["F", -1], ["C", -1], ["G", -1], ["D", -1], ["A", -1], ["E", -1], ["B", -1],
  ["F", 0], ["C", 0], ["G", 0], ["D", 0], ["A", 0], ["E", 0], ["B", 0],
  ["F", 1], ["C", 1], ["G", 1], ["D", 1], ["A", 1], ["E", 1], ["B", 1],
] as const;

function tonicName(fifths: number, mode: Mode): string {
  const offset = mode === "Minor" ? 3 : 0;
  const [step, alter] = LINE_OF_FIFTHS[fifths + offset + 8];
  return t(`note.${step}`) + (alter === 1 ? "♯" : alter === -1 ? "♭" : "");
}

function accidentals(fifths: number): string {
  if (fifths === 0) return t("key.no_accidentals");
  const n = Math.abs(fifths);
  return t(fifths > 0 ? (n === 1 ? "key.sharp" : "key.sharps") : n === 1 ? "key.flat" : "key.flats", { n });
}

export interface KeyOption {
  fifths: number;
  mode: Mode;
  label: string;
}

export function keyOptions(): KeyOption[] {
  const out: KeyOption[] = [];
  for (const mode of ["Major", "Minor"] as Mode[]) {
    for (let fifths = -7; fifths <= 7; fifths++) {
      out.push({
        fifths,
        mode,
        label: t("key.label", {
          tonic: tonicName(fifths, mode),
          mode: t(mode === "Major" ? "props.mode_major" : "props.mode_minor").toLowerCase(),
          accidentals: accidentals(fifths),
        }),
      });
    }
  }
  return out;
}

export function keyValue(fifths: number, mode: Mode): string {
  return `${fifths}:${mode}`;
}

export const METER_DENOMINATORS = [2, 4, 8, 16];
