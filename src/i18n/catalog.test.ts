// Garantiza que toda clave literal usada con t("…") existe en el catálogo español.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import es from "./es.json";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !name.endsWith(".test.ts") && !name.endsWith(".test.tsx") ? [path] : [];
  });
}

test("todas las claves t() existen en es.json", () => {
  const catalog = es as Record<string, string>;
  const missing: string[] = [];
  for (const file of sourceFiles(join(__dirname, ".."))) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/\bt\(\s*"([a-z0-9_.]+)"/g)) {
      if (!(m[1] in catalog)) missing.push(`${file}: ${m[1]}`);
    }
  }
  expect(missing).toEqual([]);
});

test("las claves de errores del backend usadas existen", () => {
  const catalog = es as Record<string, string>;
  for (const code of ["domain.invalid_tempo", "store.not_a_package", "store.newer_format", "store.corrupt"]) {
    expect(catalog[`error.${code}`]).toBeTruthy();
  }
});
