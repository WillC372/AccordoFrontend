// Catálogo de textos. Todo texto visible debe pasar por t() (RF-UI-01).
import es from "./es.json";

type Catalog = Record<string, string>;
const catalogs: Record<string, Catalog> = { es };
let current: Catalog = catalogs.es;

export function setLocale(locale: string) {
  current = catalogs[locale] ?? catalogs.es;
}

export function t(key: string, vars?: Record<string, string | number>): string {
  const template = current[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}

export function hasKey(key: string): boolean {
  return key in current;
}

/** Mensaje legible para un error del backend. */
export function errorMessage(e: unknown): string {
  if (typeof e === "object" && e !== null && "code" in e) {
    const key = `error.${(e as { code: string }).code}`;
    if (hasKey(key)) return t(key);
    return `${t("error.generic")} (${(e as { code: string }).code})`;
  }
  return t("error.generic");
}

const dateFormat = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" });
export function formatDate(ms: number): string {
  return dateFormat.format(new Date(ms));
}
