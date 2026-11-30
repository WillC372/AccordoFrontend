import { barTicks, gridToPattern, newPattern, offGridHits, patternToGrid, stepTicks } from "./rhythm";

test("rejilla: semicorcheas en simple, sextos de pulso en compuesto", () => {
  expect(stepTicks(2, 4)).toBe(240);
  expect(stepTicks(6, 8)).toBe(240);
  expect(barTicks(6, 8)).toBe(2880);
  expect(stepTicks(2, 2)).toBe(480);
});

test("ida y vuelta entre plantilla y cuadrícula", () => {
  const p = { ...newPattern("x", 2, 4), bars: 2 };
  const g = patternToGrid(p);
  expect(g.steps).toBe(16);
  g.bass[0] = "root";
  g.bass[4] = "fifth";
  g.harmony[2] = true;
  g.harmony[6] = true;
  g.drums.get(36)![0] = true;
  g.drums.set(70, Array(16).fill(false));
  g.drums.get(70)![15] = true;
  const out = gridToPattern(p, g);
  expect(out.bass).toEqual([
    { at: 0, dur: 960, degree: "root", velocity: 90 },
    { at: 960, dur: 2880, degree: "fifth", velocity: 90 },
  ]);
  expect(out.harmony.map((h) => [h.at, h.dur])).toEqual([
    [480, 960],
    [1440, 2400],
  ]);
  expect(out.percussion).toEqual([
    { at: 0, dur: 240, key: 36, velocity: 100 },
    { at: 3600, dur: 240, key: 70, velocity: 100 },
  ]);
  const back = patternToGrid(out);
  expect(back.bass[4]).toBe("fifth");
  expect(back.drums.get(70)![15]).toBe(true);
});

test("al guardar se conservan los acentos y se cuentan los golpes fuera de la cuadrícula", () => {
  const p = {
    ...newPattern("x", 4, 4),
    harmony: [{ at: 0, dur: 960, velocity: 40 }],
    percussion: [
      { at: 0, dur: 120, key: 36, velocity: 120 },
      { at: 320, dur: 120, key: 63, velocity: 70 },
    ],
  };
  expect(offGridHits(p)).toBe(1);
  const g = patternToGrid(p);
  g.drums.get(36)![4] = true;
  const out = gridToPattern(p, g);
  expect(out.harmony[0].velocity).toBe(40);
  expect(out.percussion.find((h) => h.key === 36 && h.at === 0)?.velocity).toBe(120);
  expect(out.percussion.find((h) => h.key === 36 && h.at === 960)?.velocity).toBe(100);
  // El tresillo (320) se redondea a la semicorchea más cercana (240) y conserva su fuerza.
  expect(out.percussion.find((h) => h.key === 63)).toEqual({ at: 240, dur: 240, key: 63, velocity: 70 });
  expect(offGridHits(out)).toBe(0);
});
