// Modul-Aufloeser fuer die Tests.
//
// Node kann TypeScript inzwischen selbst (--experimental-strip-types), aber es
// braucht vollstaendige Dateiendungen und kennt den "@/"-Alias nicht. Und ein
// Paket im Anhang benutzt TypeScript-Parameter-Properties, die der eingebaute
// Stripper nicht kann — deshalb werden die drei Module, die es mitziehen, hier
// durch das Noetigste ersetzt. Geprueft wird dadurch immer noch der ECHTE Code
// der Provider-Schicht, nur ohne Datenbank und ohne Garmin-SDK.
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, resolve as pfad } from "node:path";

const WURZEL = pfad(dirname(fileURLToPath(import.meta.url)), "..");
const ERSATZ = {
  "/lib/usage.ts": "export async function protokolliereNutzung(){}",
  "/lib/coach.ts": 'export const COACH_CHAT_MODEL="claude-haiku-4-5"; export const COACH_MAX_TOKENS=8192;',
  "/lib/budget.ts": "export const HAIKU_MAX_TOKENS_GEDROSSELT=2500;",
};

export async function resolve(spec, ctx, next) {
  let s = spec;
  if (s.startsWith("@/")) s = pathToFileURL(pfad(WURZEL, s.slice(2))).href;
  for (const k of [s, s + ".ts", s + "/index.ts"]) {
    try {
      return await next(k, ctx);
    } catch {
      // naechster Kandidat
    }
  }
  return next(spec, ctx);
}

export async function load(url, ctx, next) {
  for (const [p, q] of Object.entries(ERSATZ)) if (url.endsWith(p)) return { format: "module", source: q, shortCircuit: true };
  return next(url, ctx);
}
