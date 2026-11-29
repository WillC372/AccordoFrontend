// Genera tokens.css y tokens.ts a partir de tokens.json.
// Uso: node packages/design-tokens/build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const tokens = JSON.parse(readFileSync(join(here, "tokens.json"), "utf8"));

const vars = (obj, prefix = "") =>
  Object.entries(obj)
    .map(([k, v]) => `  --${prefix}${k}: ${v};`)
    .join("\n");

const shared = [
  vars(tokens.size),
  vars(tokens.motion),
  Object.entries(tokens.font)
    .map(([k, v]) => `  --font-${k}: ${v};`)
    .join("\n"),
  tokens.track.map((c, i) => `  --track-${i}: ${c};`).join("\n"),
].join("\n");

const css = `/* Generado por packages/design-tokens/build.mjs. No editar a mano. */
:root {
${shared}
${vars(tokens.color.dark)}
  color-scheme: dark;
}

:root[data-theme="light"] {
${vars(tokens.color.light)}
  color-scheme: light;
}

@media (prefers-reduced-motion: reduce) {
  :root {
    --duration-fast: 0ms;
    --duration-base: 0ms;
  }
}
`;

const ts = `// Generado por packages/design-tokens/build.mjs. No editar a mano.
export const tokens = ${JSON.stringify(tokens, null, 2)} as const;
export const trackColors = tokens.track;
`;

writeFileSync(join(here, "tokens.css"), css);
writeFileSync(join(here, "tokens.ts"), ts);
console.log("design tokens generated");
