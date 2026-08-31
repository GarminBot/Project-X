// Anbieter-Pinning fuer Athleten, die Zyklusdaten teilen.
//
// ── WAS HIER DURCHGESETZT WIRD ─────────────────────────────────────────────
//
// Menstruationsdaten sind eine besondere Kategorie personenbezogener Daten
// (Art. 9 DSGVO). Sie stehen im Athletenkontext, und der geht an OpenRouter.
// Dort laufen unsere Aufrufe normalerweise mit `allow_fallbacks: true` ueber
// eine Liste von Anbietern — in dieser Installation belegt: DREI verschiedene
// in EINEM Lauf (Together, Modal, DeepInfra).
//
// Fuer gewoehnliche Trainingsdaten ist das richtig und ausdruecklich so
// gebaut (es hat die Erfolgsquote von 3/5 auf 5/5 gehoben). Fuer Art.-9-Daten
// ist es untragbar: der Empfaenger muss im Voraus bestimmbar sein, sonst
// laesst sich weder ein Verarbeitungsverzeichnis (Art. 30) fuehren noch eine
// Transfer-Folgenabschaetzung machen.
//
// ── WARUM IM TRANSPORT UND NICHT AN DEN AUFRUFSTELLEN ──────────────────────
//
// Die naheliegende Loesung waere ein Feld im Routing, das jeder Aufrufer
// weiterreicht. Es gibt aber ueber ein Dutzend Aufrufstellen, und eine
// vergessene hiesse: Art.-9-Daten gehen doch an einen beliebigen Anbieter —
// ohne Fehler, ohne Meldung, ohne dass es je auffiele.
//
// Dieses Projekt hat genau diese Fehlerklasse mehrfach bezahlt (zuletzt: eine
// neue Quelle muss in VIER handgepflegten Listen stehen). Deshalb liegt die
// Entscheidung dort, wo die Anfrage tatsaechlich gebaut wird. Wer einen neuen
// Aufrufer schreibt, erbt den Schutz, ohne ihn zu kennen.
//
// ── WARUM EIN CACHE HIER UNGEFAEHRLICH IST ─────────────────────────────────
//
// Die Reihenfolge beim Widerruf ist: ERST die Daten loeschen, DANN die
// Einwilligung. Ein veralteter Cache kann deshalb nur in die harmlose
// Richtung irren — er pinnt weiter, obwohl es nicht mehr noetig waere. Der
// gefaehrliche Fall (Daten da, Cache sagt "kein Schutz") kann nicht
// entstehen, weil es zu diesem Zeitpunkt keine Daten mehr gibt.
//
// Und beim ERTEILEN: der Cache sagt bis zu 60 Sekunden "kein Schutz", aber in
// dieser Zeit ist auch noch nichts gespeichert — der Ingest nimmt Zyklusdaten
// erst an, wenn die Einwilligung in der Datenbank steht.

import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles } from "@/db/schema";

/** Wie lange eine Antwort gilt. Dieselbe Spanne wie bei der Modellwahl. */
const CACHE_MS = 60_000;

// ── WARUM DIESER ZUSTAND IM MODULSCOPE LIEGEN DARF ────────────────────────
//
// Auf Vercel hat jede Invocation ihren eigenen Speicher — ein Cache hier ist
// also KEINE gemeinsame Wahrheit, sondern hoechstens eine Ersparnis innerhalb
// eines einzelnen Laufs. Genau das ist hier der Zweck: eine Chat-Nachricht
// loest mehrere Modellaufrufe aus (Werkzeug-Runde, Abschluss, Rueckfall), und
// jeder davon fragt hier nach. Ohne den Cache waeren das drei identische
// Datenbankabfragen fuer eine Antwort, die sich waehrenddessen nicht aendern
// kann.
//
// Und der Zustand ist gefahrlos, weil ein veralteter Eintrag nur in die
// HARMLOSE Richtung irren kann: er pinnt weiter, obwohl es nicht mehr noetig
// waere. Der gefaehrliche Fall (Daten da, Cache sagt "kein Schutz") kann nicht
// entstehen — der Widerruf loescht die Daten VOR der Einwilligung, und der
// Ingest nimmt Zyklusdaten erst an, wenn die Einwilligung in der Datenbank
// steht. Dieselbe Ueberlegung wie beim Cache der Modellwahl, nur mit einer
// Asymmetrie, die hier ausdruecklich gewollt ist.
const cache = new Map<string, { at: number; ja: boolean }>();

/**
 * Muss fuer diesen Athleten auf EINEN Anbieter gepinnt werden?
 *
 * ── WAS BEI EINEM DATENBANKFEHLER GILT — UND WARUM ICH DAS GEAENDERT HABE ──
 *
 * Erste Fassung: bei einem Fehler VORSORGLICH pinnen ("im Zweifel die
 * strengere Variante"). Das klingt richtig und ist es nicht, aus zwei
 * Gruenden.
 *
 * 1. ES GIBT DANN NICHTS ZU SCHUETZEN. Der Athletenkontext wird aus DERSELBEN
 *    Datenbank gebaut. Ist sie nicht erreichbar, konnte auch kein Kontext
 *    entstehen — eine Nutzlast ohne Art.-9-Daten braucht keinen bestimmbaren
 *    Empfaenger. Der Rest, der ohne Kontext noch rausgeht (Systemtext, die
 *    Frage des Athleten), enthaelt keine besonderen Kategorien.
 *
 * 2. DER SCHADEN WAERE SICHER UND BREIT, der Nutzen hypothetisch und schmal.
 *    Jeder kurze Datenbank-Aussetzer haette JEDEN Athleten auf einen einzigen
 *    Anbieter gezwungen — gemessen 3/5 statt 5/5 erfolgreiche Aufrufe. Fuer
 *    einen Schutz, den heute niemand braucht. Aufgefallen ist es, weil neun
 *    Testdateien kippten: sie ruehren die Transporte an, ohne eine Datenbank
 *    zu brauchen, und bekamen ploetzlich ein anderes Verhalten.
 *
 * Bleibt ein echter Restfall: Kontext gebaut, danach faellt die Datenbank aus,
 * bevor der Transport fragt. Dagegen hilft der Cache — er behaelt die letzte
 * bekannte Antwort und liefert sie auch dann, wenn die Abfrage gerade nicht
 * geht. Genau in diesem Fenster ist die Antwort bekannt, denn derselbe Lauf
 * hat den Kontext ja gerade gelesen.
 *
 * Und die Zusage bleibt trotzdem hart: OHNE erreichbare Datenbank kommen keine
 * Zyklusdaten in den Kontext, und MIT erreichbarer Datenbank wird korrekt
 * gepinnt. Der Fehlerpfad ist der einzige, in dem "nicht pinnen" gilt — und
 * dort gibt es nichts zu pinnen.
 */
export async function brauchtAnbieterPinning(userId: string | undefined): Promise<boolean> {
  if (!userId) return false;
  const treffer = cache.get(userId);
  if (treffer && Date.now() - treffer.at < CACHE_MS) return treffer.ja;
  let ja = false;
  try {
    const [row] = await db
      .select({ id: athleteProfiles.userId })
      .from(athleteProfiles)
      .where(and(eq(athleteProfiles.userId, userId), isNotNull(athleteProfiles.cycleConsentAt)))
      .limit(1);
    ja = Boolean(row);
  } catch (err) {
    // Der letzte bekannte Stand, falls es einen gibt — siehe oben, das ist der
    // Fall "Kontext gebaut, dann Datenbank weg". Sonst nicht pinnen: ohne
    // Datenbank gibt es keinen Kontext und damit nichts zu schuetzen.
    if (treffer) return treffer.ja;
    console.warn(`Zyklus-Einwilligung fuer ${userId} nicht lesbar (ohne Datenbank auch kein Kontext):`, err);
    return false; // NICHT cachen: der naechste Aufruf soll es erneut versuchen.
  }
  cache.set(userId, { at: Date.now(), ja });
  return ja;
}

/** Nach Erteilen oder Widerruf sofort wirksam machen, statt 60 s zu warten. */
export function vergissZyklusEinwilligung(userId: string): void {
  cache.delete(userId);
}
