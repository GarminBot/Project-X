// Modul-Aufloeser fuer die Website-Tests.
//
// Einige Tests lesen Module der App direkt (../../web/lib/bewertung.ts), damit
// App und Website dieselbe Form pruefen. Diese Module importieren ihre
// Nachbarn ohne Endung ("./rollen"), wie Next und tsc es verlangen — Node
// braucht die Endung. Seit web/lib/bewertung.ts am 03.11.2026 lib/rollen.ts
// importiert, scheiterten bewertungen.test und bewertungenSeite.test schon
// beim Laden (ERR_MODULE_NOT_FOUND).
//
// Angehaengt wird ".ts" nur an relative Importe ohne Endung AUS einer
// .ts-Datei, und nur, wenn es die Datei gibt. Alles andere loest Node wie
// immer auf.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export async function resolve(specifier, context, nextResolve) {
  const relativ = specifier.startsWith("./") || specifier.startsWith("../");
  if (relativ && !/\.[a-z0-9]+$/i.test(specifier) && context.parentURL?.endsWith(".ts")) {
    const url = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(fileURLToPath(url))) return nextResolve(url.href, context);
  }
  return nextResolve(specifier, context);
}
