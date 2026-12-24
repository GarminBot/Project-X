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
  // Wer angemeldet ist, liest lib/auth.ts aus der Supabase-Sitzung, und die braucht Cookies einer echten
  // Anfrage. Setzt ein Test globalThis.__angemeldet auf {sub, email}, gilt dieses Konto als angemeldet, und
  // eine Route laeuft wie im Betrieb (tests/webChat.test.mjs). Ohne: niemand, wie bisher.
  // usage.ts spricht die Datenbank an. Der Ersatz liefert genau das, was
  // lib/budget.ts daraus importiert — damit laedt budget.ts selbst ECHT.
  // protokolliereFestbetrag (WhatsApp-Kosten, lib/whatsappKosten.ts) legt
  // jeden Aufruf in globalThis.__festbetraege ab — so pruefen die Tests, was
  // verbucht wuerde, ohne dass der Ersatz eine Datenbank braucht. Fuer die
  // Modellaufrufe ebenso, wenn ein Test globalThis.__nutzung als Liste bereitstellt.
  "/lib/usage.ts":
    "export async function protokolliereNutzung(e){if(Array.isArray(globalThis.__nutzung))globalThis.__nutzung.push(e)}" +
    "export async function protokolliereFestbetrag(e){(globalThis.__festbetraege??=[]).push(e)}" +
    "export async function leseKostenlage(){return {monatUsd:0,tagUsd:0,chatHeute:0}}" +
    "export async function leseGesamtkosten(){return 0}" +
    "export async function leseKontenUeberGrenze(){return []}",
  // garminConnect nutzt TypeScript-Parameter-Properties (DbTokenStorage), die
  // der eingebaute Stripper nicht kann — und zieht ausserdem next/headers,
  // das Garmin-SDK und die Datenbank mit. Die Render-Funktionen in
  // garminMetrics.ts sind reine Textformatierung und rufen nichts davon auf.
  // syncGarminForUser gehoert dazu, seit lib/sync.ts es importiert: ohne den
  // Export scheitert schon der IMPORT von sync.ts (und damit alles, was den
  // Hintergrund-Takt prueft) mit einem SyntaxError, lange bevor ein Test
  // laeuft. Ein Stub muss vollstaendig sein, sonst verschiebt er den Fehler
  // nur an eine unverstaendlichere Stelle.
  // restoreGarminSession ist STEUERBAR: setzt ein Test
  // globalThis.__garminSitzung auf eine Funktion, bekommt der Uhr-Pfad deren
  // Ergebnis (z.B. eine aufzeichnende SDK-Attrappe). Ohne die Funktion bleibt
  // es beim bisherigen Fehler-Stub. So laesst sich lib/garminWorkouts.ts bis
  // zum SDK-Aufruf hinunter pruefen, ohne ein echtes Garmin-Konto — die
  // Vorher/Nachher-Belege fuer den Uhr-Umbau haengen daran.
  //
  // garminRawGetAny ist aus DEMSELBEN Grund steuerbar
  // (globalThis.__garminRohAny): die Funktionen in lib/garminMetrics.ts, die
  // Garmins Antworten lesen und daraus einen Stand schreiben, waren sonst nur
  // per Regex im Quelltext pruefbar — und ein Waechter, der Text liest, haelt
  // weder die Verzweigungen noch das fest, was am Ende in der Datenbank
  // steht. Ohne die Funktion bleibt es bei `null`, also dem bisherigen
  // Verhalten aller uebrigen Tests. garminRawGet ebenso
  // (globalThis.__garminRoh) — das Live-Werkzeug liest Garmins
  // Profileinstellungen darueber (tests/garminVo2max.test.mjs).
  "/lib/supabase/server.ts":
    "export async function supabaseServer(){return {auth:{getClaims:async()=>({data:{claims:globalThis.__angemeldet??null}})}}}",
  "/lib/garminConnect.ts":
    "export async function garminRawGetAny(userId,pfad,query){const f=globalThis.__garminRohAny;return f?f(userId,pfad,query):null} export async function garminRawGet(userId,pfad,query){const f=globalThis.__garminRoh;return f?f(userId,pfad,query):null} export async function restoreGarminSession(userId){const f=globalThis.__garminSitzung;return f?f(userId):{error:'stub'}} export async function syncGarminForUser(){}" +
    // Die MFA- und Verbindungs-Funktionen kamen dazu, weil lib/actions.ts sie
    // importiert. Ohne sie scheitert JEDER Test, der actions.ts laedt, an
    // einem SyntaxError beim Instanziieren des Moduls — und zwar mit einer
    // Meldung, die nach einem Fehler im eigenen Code aussieht.
    "export async function clearPendingGarminMfa(){} export async function getPendingGarminMfa(){return null} export async function setPendingGarminMfa(){}" +
    "export async function connectGarminForUser(){return {error:'stub'}} export async function confirmGarminMfaForUser(){return {error:'stub'}}",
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
