// Verifica que los textos cumplen WCAG 2.2 AA (4,5:1) en ambos temas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const { color } = JSON.parse(readFileSync(join(here, "tokens.json"), "utf8"));

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_TOKENS = [
  "text-primary",
  "text-secondary",
  "accent-gold",
  "accent-gold-bright",
  "state-success",
  "state-warning",
  "state-error",
  "state-info",
];

for (const theme of ["dark", "light"]) {
  const c = color[theme];
  for (const bg of ["bg-base", "bg-surface", "bg-raised"]) {
    for (const fg of TEXT_TOKENS) {
      test(`${theme}: ${fg} sobre ${bg} >= 4.5`, () => {
        const ratio = contrast(c[fg], c[bg]);
        assert.ok(ratio >= 4.5, `${fg} ${c[fg]} on ${bg} ${c[bg]} = ${ratio.toFixed(2)}`);
      });
    }
  }
  test(`${theme}: texto sobre botón dorado >= 4.5`, () => {
    assert.ok(contrast(c["text-on-accent"], c["accent-gold"]) >= 4.5);
  });
  test(`${theme}: tinta sobre papel de partitura >= 7`, () => {
    assert.ok(contrast(c["paper-ink"], c["paper"]) >= 7);
  });
}
