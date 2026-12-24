// Modul-Aufloeser fuer die Tests.
//
// Node kann TypeScript inzwischen selbst (--experimental-strip-types), aber es
// braucht vollstaendige Dateiendungen und kennt den "@/"-Alias nicht. Ersetzt wird
// nur, was ausserhalb eines Requests nicht laeuft oder echtes Geld verbucht. Garmin
// stellt garminServer.mjs hinter `fetch` nach: geprueft wird der ECHTE Weg.
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, resolve as pfad } from "node:path";

const WURZEL = pfad(dirname(fileURLToPath(import.meta.url)), "..");
const ERSATZ = {
  // usage.ts spricht die Datenbank an. Der Ersatz liefert genau das, was
  // lib/budget.ts daraus importiert — damit laedt budget.ts selbst ECHT.
  // protokolliereFestbetrag (WhatsApp-Kosten, lib/whatsappKosten.ts) legt
  // jeden Aufruf in globalThis.__festbetraege ab — so pruefen die Tests, was
  // verbucht wuerde, ohne dass der Ersatz eine Datenbank braucht.
  "/lib/usage.ts":
    "export async function protokolliereNutzung(){}" +
    "export async function protokolliereFestbetrag(e){(globalThis.__festbetraege??=[]).push(e)}" +
    "export async function leseKostenlage(){return {monatUsd:0,tagUsd:0,chatHeute:0}}" +
    "export async function leseGesamtkosten(){return 0}" +
    "export async function leseKontenUeberGrenze(){return []}",
};

// Next.js-Laufzeitmodule, die es ausserhalb eines Requests nicht gibt. Der
// geprueft Code ruft sie nur als Nebenwirkung (Cache leeren), nie fuer sein
// Ergebnis — ein leerer Ersatz aendert am Verhalten nichts.
const NEXT_ERSATZ = {
  "next/cache": "export function revalidatePath(){} export function revalidateTag(){}",
  // after() plant Arbeit NACH der Antwort ein. Im Test gibt es keine Antwort,
  // also wird der Rueckruf bewusst NICHT ausgefuehrt — sonst liefe bei jedem
  // Import von lib/plan.ts eine Hintergrund-Neuplanung samt Datenbank an.
  // Ein Test, der auf die Wirkung von after() angewiesen ist, muesste die
  // Funktion darin direkt aufrufen — oder sie sich holen: liegt
  // globalThis.__nachAntwort als Liste bereit, landet der Rueckruf dort
  // (tests/marketingTelegramBot.test.mjs). Ausgefuehrt wird er auch dann nicht.
  "next/server": "export function after(f){if(Array.isArray(globalThis.__nachAntwort))globalThis.__nachAntwort.push(f)}",
  "server-only": "",
  // cookies()/headers() und redirect()/notFound() gibt es ausserhalb eines
  // Requests nicht. Die Ersaetze WERFEN, statt still nichts zu tun: ein
  // redirect(), das folgenlos zurueckkehrt, liesse einen Test gruen werden,
  // obwohl der Code gerade abbrechen wollte — genau die Sorte falsche
  // Sicherheit, die eine Sicherheitspruefung wertlos macht.
  "next/headers":
    "const nein=(n)=>{throw new Error(`${n}() gibt es im Test nicht — diese Funktion braucht einen Request-Kontext.`)};" +
    "export const cookies=()=>nein('cookies'); export const headers=()=>nein('headers');",
  "next/navigation":
    "export const redirect=(u)=>{const e=new Error(`redirect(${u})`);e.digest=`NEXT_REDIRECT;push;${u}`;throw e};" +
    "export const notFound=()=>{const e=new Error('notFound()');e.digest='NEXT_NOT_FOUND';throw e};",
};

export async function resolve(spec, ctx, next) {
  if (spec in NEXT_ERSATZ) return { url: `stub:${spec}`, format: "module", shortCircuit: true };
  let s = spec;
  if (s.startsWith("@/")) s = pathToFileURL(pfad(WURZEL, s.slice(2))).href;
  // ".js" zuletzt: "next/og" ist ein Unterpfad ohne exports-Eintrag, den
  // Node als ESM nur mit Endung findet (lib/einheitBild.ts). Als letzter
  // Kandidat macht er nur aus einem Fehlschlag einen Treffer.
  for (const k of [s, s + ".ts", s + "/index.ts", s + ".js"]) {
    try {
      return await next(k, ctx);
    } catch {
      // naechster Kandidat
    }
  }
  return next(spec, ctx);
}

export async function load(url, ctx, next) {
  if (url.startsWith("stub:")) {
    return { format: "module", source: NEXT_ERSATZ[url.slice(5)] ?? "", shortCircuit: true };
  }
  for (const [p, q] of Object.entries(ERSATZ)) if (url.endsWith(p)) return { format: "module", source: q, shortCircuit: true };
  return next(url, ctx);
}
