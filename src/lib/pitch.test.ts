import { keyAlter, midi, nameEs, nearestPitch, stepBy, transpose } from "./pitch";

test("midi y nombres", () => {
  expect(midi({ step: "C", alter: 0, octave: 4 })).toBe(60);
  expect(midi({ step: "B", alter: 1, octave: 3 })).toBe(60);
  expect(nameEs({ step: "F", alter: 1, octave: 4 })).toBe("Fa♯4");
});

test("transposición conserva el deletreo (igual que en Rust)", () => {
  expect(transpose({ step: "E", alter: 0, octave: 4 }, { steps: 2, semitones: 4 })).toEqual({ step: "G", alter: 1, octave: 4 });
  expect(transpose({ step: "D", alter: 0, octave: 5 }, { steps: -1, semitones: -2 })).toEqual({ step: "C", alter: 0, octave: 5 });
  expect(transpose({ step: "G", alter: 0, octave: 9 }, { steps: 3, semitones: 5 })).toBeNull();
});

test("armaduras y octava más cercana", () => {
  expect(keyAlter(2, "F")).toBe(1);
  expect(keyAlter(2, "G")).toBe(0);
  expect(keyAlter(-4, "D")).toBe(-1);
  expect(nearestPitch("A", 0, 82)).toEqual({ step: "A", alter: 0, octave: 5 });
  expect(nearestPitch("F", 1, 60)).toEqual({ step: "F", alter: 1, octave: 4 });
  expect(stepBy({ step: "B", alter: 0, octave: 4 }, 1, 0)).toEqual({ step: "C", alter: 0, octave: 5 });
  expect(stepBy({ step: "E", alter: 0, octave: 4 }, 1, 1)).toEqual({ step: "F", alter: 1, octave: 4 });
});
