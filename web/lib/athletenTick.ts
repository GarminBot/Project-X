// Was pro Athlet und Tick passiert — an EINER Stelle.
//
// ── WARUM DAS EINE EIGENE DATEI IST ────────────────────────────────────────
//
// Bis hierher stand dieser Ablauf als Schleifenkoerper in
// app/api/cron/activity-check/route.ts. Mit dem Fan-out gibt es zwei
// Ausfuehrungsorte: den Verteiler selbst (sequenziell, k = 1) und eine eigene
// Invocation je Athlet (k > 1). Zwei Kopien desselben Ablaufs waeren die
// sicherste Art, den Rueckweg zu verlieren — er soll ja genau das heutige
// Verhalten wiederherstellen, und das kann er nur, wenn es dieselbe Funktion
// ist.
//
// ── DIE REIHENFOLGE IST NICHT BELIEBIG ─────────────────────────────────────
//
// Der Zeitstempel steht bewusst ZWISCHEN Sync und proaktivem Lauf. Stand er
// frueher am Ende, war die Folge teuer: runDueProactiveWork prueft selbst, ob
// der letzte Hintergrund-Lauf zu lange her ist, und synct dann nach
// (lib/proactive.ts MAX_SYNC_GAP_MS). Wurde der Zeitstempel erst danach
// gesetzt, war diese Bedingung beim ersten Tick nach jeder Cron-Luecke immer
// erfuellt — jeder Athlet wurde ZWEIMAL synchronisiert, direkt vor dem
// Modellaufruf, in derselben 60-Sekunden-Invocation. Ausgerechnet nach einem
// Ausfall, wenn man aufholen will, war der Lauf damit am teuersten und brach
// am ehesten ab.
import type { ConnectionProvider } from "@/lib/repo";
import { ergaenzeStartZiel, getAthleteProfile, updateAthleteProfile } from "@/lib/repo";
import { pruefeQuellenAusfall, type QuellenMeldung } from "@/lib/quellenAusfall";
import { currentTimeIn, zeitzoneOderZurich } from "@/lib/time";
import { syncAllProviders } from "@/lib/sync";
import { runDueProactiveWork, type ProactiveOutcome } from "@/lib/proactive";
import { stosseOffeneStreckensuchenAn } from "@/lib/streckenSucheAblauf";

export type TickErgebnis = {
  userId: string;
  /** Fehler aus dem Sync — je Anbieter einer, ohne den Lauf abzubrechen. */
  syncFehler: string[];
  proaktiv: ProactiveOutcome | null;
  /** Tote Datenquellen, die dieser Tick dem Athleten gemeldet hat (lib/quellenAusfall.ts). */
  quellenMeldungen: QuellenMeldung[];
  /** Gesetzt, wenn der proaktive Lauf geworfen hat. */
  proaktivFehler: string | null;
  dauerMs: number;
};

/** Alle Fehler dieses Athleten, so beschriftet wie bisher in der Cron-Schleife. */
export function fehlerAus(e: TickErgebnis): string[] {
  const alle = e.syncFehler.map((f) => `${e.userId}: ${f}`);
  if (e.proaktivFehler) alle.push(`${e.userId}: Proaktiv-Lauf: ${e.proaktivFehler}`);
  return alle;
}

/**
 * Ein Athlet, ein Durchgang.
 *
 * Wirft NIE: jeder der drei Schritte ist einzeln gekapselt, damit ein
 * fehlgeschlagener Sync weder den Zeitstempel noch den proaktiven Lauf
 * mitreisst. Der Aufrufer entscheidet anhand des Ergebnisses, was ein Fehler
 * ist — nicht anhand einer Ausnahme.
 *
 * @param budgetEndetUm Wann die umgebende Invocation endet. Geht an
 *   runDueProactiveWork weiter, damit ein Modellaufruf darin nicht seine volle
 *   Basisfrist nimmt, obwohl kaum noch Zeit ist.
 * @param opts.ueberspringe Anbieter, die dieser Tick auslaesst (Kontingent).
 */
export async function athletenTick(
  userId: string,
  budgetEndetUm: number,
  opts: { ueberspringe?: readonly ConnectionProvider[] } = {},
): Promise<TickErgebnis> {
  const t0 = Date.now();
  const syncFehler: string[] = [];
  let proaktiv: ProactiveOutcome | null = null;
  let proaktivFehler: string | null = null;
  let quellenMeldungen: QuellenMeldung[] = [];

  try {
    const result = await syncAllProviders(userId, { force: false, ueberspringe: opts.ueberspringe });
    syncFehler.push(...result.errors);
  } catch (err) {
    syncFehler.push(err instanceof Error ? err.message : String(err));
  }

  try {
    await updateAthleteProfile(userId, { lastBackgroundCheckAt: new Date() });
  } catch {
    // Reine Anzeige-Information — darf den Sync nie scheitern lassen.
  }

  // NACH dem Sync, VOR dem proaktiven Lauf: die Spur dieses Laufs steht
  // schon, und die Meldung haengt nicht an den Sperren des Modell-Pfads
  // (Probezeit, Nachtschutz). Wer seine Uhr verbunden hat und nie in den Chat
  // schaut, erfaehrt hier, dass sie tot ist — per Telegram, sonst per Mail.
  try {
    const profil = await getAthleteProfile(userId);
    const { hour } = currentTimeIn(zeitzoneOderZurich(profil.timezone));
    quellenMeldungen = await pruefeQuellenAusfall({ userId, stunde: hour, einrichtungFertig: Boolean(profil.coachIntroCompleted) });
  } catch (err) {
    console.error(`Quellen-Ausfall-Pruefung fuer ${userId} fehlgeschlagen:`, err);
  }

  // Abschnitt 19 (R-74d): Start-Ziel-Abstand fuer aeltere Spuren nachtragen,
  // VOR dem proaktiven Lauf — dessen Kontext soll Rundlaeufe schon erkennen.
  // Nach dem ersten Durchgang eine leere Abfrage; wirft nie.
  await ergaenzeStartZiel(userId);

  try {
    proaktiv = await runDueProactiveWork(userId, budgetEndetUm);
  } catch (err) {
    proaktivFehler = err instanceof Error ? err.message : String(err);
  }

  // Ganz am Schluss und nur ein Anstoss (eine Abfrage, die eigentliche Suche
  // laeuft in ihrer eigenen Route): Wettkaempfe, die beim Anlegen keine
  // Streckensuche bekamen — Bestand von vor dem Bau, ein verpasster Anstoss,
  // ein Lauf, der haengen blieb (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 2).
  try {
    await stosseOffeneStreckensuchenAn(userId);
  } catch (err) {
    console.error(`Streckensuche fuer ${userId} nicht angestossen:`, err);
  }

  return { userId, syncFehler, proaktiv, quellenMeldungen, proaktivFehler, dauerMs: Date.now() - t0 };
}
