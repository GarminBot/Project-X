// Der Zustand je (geplanter Einheit, Ziel): Kennungen, Status, Versuche,
// Reservierung. Alles, was `watch_ziele` betrifft, steht hier — und nur hier.
//
// EIGENES MODUL STATT lib/repo.ts: die Tabelle wird ausschliesslich von der
// Uhr-Schicht gelesen und geschrieben, wie `healthkit_samples` ausschliesslich
// von lib/healthkit/tresor.ts. Wer wissen will, wie ein Ziel seinen Zustand
// haelt, findet hier alles auf einer Seite statt verteilt in einer 3500-Zeilen-
// Datei.
//
// GARMIN KOMMT HIER NICHT VOR. Sein Zustand liegt in den Spalten von
// `planned_workouts` (siehe db/schema.ts bei `watchZiele`). Das ist keine
// zweite Wahrheit, sondern eine Aufteilung: jedes Ziel hat GENAU EINE Stelle.

import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { watchZiele, type UhrZielKennungen } from "@/db/schema";
import type { ZielKennung } from "./faehigkeiten";

/**
 * Nach so langer Zeit gilt eine Reservierung als verfallen.
 *
 * Derselbe Wert wie beim Garmin-Push (lib/repo.ts WATCH_PUSH_CLAIM_TTL_MS) und
 * aus demselben Grund: ein harter Vercel-Abbruch umgeht jedes try/catch und
 * jedes finally. Ohne Verfall bliebe die Einheit fuer dieses Ziel dauerhaft
 * gesperrt, und zwar lautlos.
 */
export const ZIEL_CLAIM_TTL_MS = 10 * 60 * 1000;

/**
 * So oft wird ein Ziel hoechstens versucht, bevor es liegen bleibt.
 *
 * Ohne Obergrenze faehrt eine dauerhaft kaputte Verbindung alle zehn Minuten
 * einen neuen Anlauf gegen den Anbieter — bei Garmin hat genau das die
 * Anti-Bot-Sperre ausgeloest. Ein Erfolg setzt den Zaehler zurueck.
 */
export const ZIEL_MAX_VERSUCHE = 5;

export type ZielStatus = "offen" | "gesetzt" | "fehler";

export type ZielZeile = {
  id: string;
  plannedWorkoutId: string | null;
  ziel: ZielKennung;
  kennungen: UhrZielKennungen | null;
  status: ZielStatus;
  fehler: string | null;
  versuche: number;
  datum: string | null;
};

function zuZeile(r: {
  id: string;
  plannedWorkoutId: string | null;
  ziel: string;
  kennungen: UhrZielKennungen | null;
  status: string;
  fehler: string | null;
  versuche: number;
  datum: string | null;
}): ZielZeile {
  return { ...r, ziel: r.ziel as ZielKennung, status: r.status as ZielStatus };
}

const SPALTEN = {
  id: watchZiele.id,
  plannedWorkoutId: watchZiele.plannedWorkoutId,
  ziel: watchZiele.ziel,
  kennungen: watchZiele.kennungen,
  status: watchZiele.status,
  fehler: watchZiele.fehler,
  versuche: watchZiele.versuche,
  datum: watchZiele.datum,
};

/**
 * Reserviert (geplante Einheit, Ziel) fuer genau einen Lauf — und legt die
 * Zeile an, falls es sie noch nicht gibt.
 *
 * Warum ein Upsert und kein Lesen-dann-Schreiben: der Push wird aus
 * mindestens vier Richtungen angestossen (Cron, App-Besuch, Chat-Aenderung,
 * Aufhol-Netz). Zwischen einem Lesen und einem Schreiben saehen zwei Laeufe
 * dieselbe Zeile als frei — und legten beim Anbieter je einen eigenen Eintrag
 * an. Genau so standen am 12.08.2026 vier Trainings an einem Freitag in
 * Garmin. Das WHERE an der Konflikt-Behandlung macht daraus ein
 * Vergleichen-und-Setzen: wer verliert, bekommt keine Zeile zurueck.
 *
 * Der Zaehler steigt bei der RESERVIERUNG, nicht erst beim Fehlschlag. Ein
 * harter Abbruch mitten im Schreiben zaehlt damit als Versuch — richtig so,
 * denn beim Anbieter kann dabei sehr wohl etwas entstanden sein.
 */
export async function beanspruchZiel(
  userId: string,
  plannedWorkoutId: string,
  ziel: ZielKennung,
  datum: string,
): Promise<{ ok: true; zeile: ZielZeile } | { ok: false }> {
  const verfallen = new Date(Date.now() - ZIEL_CLAIM_TTL_MS);
  const rows = await db
    .insert(watchZiele)
    .values({ userId, plannedWorkoutId, ziel, datum, claimedAt: new Date(), versuche: 1 })
    .onConflictDoUpdate({
      target: [watchZiele.plannedWorkoutId, watchZiele.ziel],
      set: {
        claimedAt: new Date(),
        versuche: sql`${watchZiele.versuche} + 1`,
        datum,
        aktualisiertAm: new Date(),
      },
      setWhere: or(isNull(watchZiele.claimedAt), lt(watchZiele.claimedAt, verfallen)),
    })
    // Die Kennungen kommen AUS DER RESERVIERUNG zurueck, nie aus dem Aufrufer:
    // zwischen dem Lesen einer Liste und dem Abarbeiten liegen bis zu vierzig
    // Sekunden, in denen ein anderer Lauf laengst geschrieben haben kann.
    .returning(SPALTEN);
  const row = rows[0];
  return row ? { ok: true, zeile: zuZeile(row) } : { ok: false };
}

/**
 * Der Anbieter hat den Eintrag angenommen. Zaehler zurueck auf null.
 *
 * „gesetzt“ nur, wenn die Einheit seit der Reservierung nicht veraltet ist.
 * Die Reservierung zaehlt `versuche` hoch; `markiereZieleVeraltet` setzt sie
 * auf null. Steht hier also 0, hat jemand die Einheit geaendert, WAEHREND
 * dieser Lauf noch die alte Fassung schrieb — dann bleibt sie „offen“, und
 * der naechste Lauf ersetzt den eben angelegten Eintrag. Die Kennungen werden
 * in beiden Faellen gespeichert: ohne sie bliebe der eben angelegte Eintrag
 * als Leiche beim Anbieter liegen.
 */
export async function merkeZielErfolg(id: string, kennungen: UhrZielKennungen): Promise<void> {
  await db
    .update(watchZiele)
    .set({
      kennungen,
      status: sql`case when ${watchZiele.versuche} > 0 then 'gesetzt' else 'offen' end`,
      fehler: null,
      versuche: 0,
      claimedAt: null,
      aktualisiertAm: new Date(),
    })
    .where(eq(watchZiele.id, id));
}

/**
 * Die Einheit hat sich geaendert — was beim Anbieter liegt, zeigt die alte
 * Fassung.
 *
 * Bis zum 29.10.2026 gab es diesen Weg nicht: eine im Chat geaenderte oder
 * verschobene Einheit blieb fuer Intervals, Wahoo und COROS „gesetzt“, und
 * dort stand weiter das alte Training — am alten Tag. Garmin hatte das nie,
 * weil `setPlannedWorkout` dort `watch_status` zuruecksetzt.
 *
 * Zurueck auf „offen“ mit vollen Versuchen, wie bei Garmin: eine neue Fassung
 * ist ein neuer Sachverhalt. Die Kennungen BLEIBEN — mit ihnen raeumt der
 * naechste Lauf den alten Eintrag ab, bevor er den neuen anlegt. Die
 * Reservierung bleibt ebenfalls stehen: liefe gerade ein Lauf, duerfte kein
 * zweiter daneben anfangen; er merkt die Aenderung an `versuche = 0`
 * (merkeZielErfolg).
 *
 * `datum` geht mit, wenn die Einheit verschoben wurde: an ihm haengt, ob eine
 * spaetere Waise noch in der Zukunft liegt.
 */
export async function markiereZieleVeraltet(plannedWorkoutId: string, datum?: string): Promise<void> {
  await db
    .update(watchZiele)
    .set({ status: "offen", fehler: null, versuche: 0, aktualisiertAm: new Date(), ...(datum ? { datum } : {}) })
    .where(eq(watchZiele.plannedWorkoutId, plannedWorkoutId));
}

/**
 * Die Einheit geht auf kein Geraet mehr (Ruhetag, fester Termin) — was beim
 * Anbieter liegt, muss weg.
 *
 * Die Zeile wird zur Waise (dieselbe Form, die ON DELETE SET NULL erzeugt),
 * und das Aufraeumen entfernt sie beim Anbieter, bevor fuer denselben Tag
 * etwas Neues entsteht. Ein eigener Entfern-Weg waere eine zweite Stelle, an
 * der ein Eintrag verschwinden kann — und die erste ist schon getestet.
 */
export async function verwaiseZiele(plannedWorkoutId: string): Promise<void> {
  await db
    .update(watchZiele)
    .set({ plannedWorkoutId: null, versuche: 0, aktualisiertAm: new Date() })
    .where(eq(watchZiele.plannedWorkoutId, plannedWorkoutId));
}

/**
 * Der Versuch ist gescheitert. Die Reservierung wird sofort freigegeben, damit
 * der naechste Lauf es erneut versuchen kann — die Obergrenze bremst, nicht
 * die Wartezeit.
 *
 * `kennungen` wird NUR gesetzt, wenn welche uebergeben werden. Ein Fehlschlag
 * darf eine bestehende Kennung nie loeschen: mit ihr raeumt der naechste Lauf
 * den halb entstandenen Eintrag beim Anbieter ab.
 */
export async function merkeZielFehler(id: string, fehler: string, kennungen?: UhrZielKennungen): Promise<void> {
  await db
    .update(watchZiele)
    .set({
      status: "fehler",
      fehler: fehler.slice(0, 500),
      claimedAt: null,
      aktualisiertAm: new Date(),
      ...(kennungen ? { kennungen } : {}),
    })
    .where(eq(watchZiele.id, id));
}

/** Der Eintrag ist beim Anbieter weg — die Zeile hat keinen Zweck mehr. */
export async function loescheZielZeile(id: string): Promise<void> {
  await db.delete(watchZiele).where(eq(watchZiele.id, id));
}

/** Der Zustand aller Ziele zu einer Menge geplanter Einheiten. */
export async function leseZiele(userId: string, plannedWorkoutIds: string[]): Promise<ZielZeile[]> {
  if (plannedWorkoutIds.length === 0) return [];
  const rows = await db
    .select(SPALTEN)
    .from(watchZiele)
    .where(and(eq(watchZiele.userId, userId), inArray(watchZiele.plannedWorkoutId, plannedWorkoutIds)));
  return rows.map(zuZeile);
}

/** Der Zustand EINES Ziels zu EINER Einheit. */
export async function leseZiel(userId: string, plannedWorkoutId: string, ziel: ZielKennung): Promise<ZielZeile | null> {
  const rows = await db
    .select(SPALTEN)
    .from(watchZiele)
    .where(
      and(eq(watchZiele.userId, userId), eq(watchZiele.plannedWorkoutId, plannedWorkoutId), eq(watchZiele.ziel, ziel)),
    )
    .limit(1);
  return rows[0] ? zuZeile(rows[0]) : null;
}

/**
 * Waisen: der Eintrag liegt noch beim Anbieter, die geplante Einheit gibt es
 * nicht mehr (ON DELETE SET NULL, siehe db/schema.ts).
 *
 * Nur ab `abTag` — was in der Vergangenheit liegt, hat der Athlet entweder
 * laengst gemacht oder es steht ihm nicht mehr im Weg. Eine Zeile ohne Datum
 * gilt als aufraeumenswert, weil ohne Datum nicht zu belegen ist, dass sie
 * harmlos ist.
 */
export async function zielWaisen(userId: string, ziel: ZielKennung, abTag: string): Promise<ZielZeile[]> {
  const rows = await db
    .select(SPALTEN)
    .from(watchZiele)
    .where(
      and(
        eq(watchZiele.userId, userId),
        eq(watchZiele.ziel, ziel),
        isNull(watchZiele.plannedWorkoutId),
        or(isNull(watchZiele.datum), sql`${watchZiele.datum} >= ${abTag}`),
        lt(watchZiele.versuche, ZIEL_MAX_VERSUCHE),
      ),
    )
    .limit(50);
  return rows.map(zuZeile);
}

/**
 * Eine Waise, die endgueltig nicht mehr abraeumbar ist, wird nach genug
 * Versuchen vergessen. Sonst laege sie fuer immer in der Tabelle und jeder
 * Aufraeum-Lauf liefe erneut gegen denselben Anbieterfehler.
 */
export async function vergisseErschoepfteWaisen(userId: string, ziel: ZielKennung): Promise<number> {
  const rows = await db
    .delete(watchZiele)
    .where(
      and(
        eq(watchZiele.userId, userId),
        eq(watchZiele.ziel, ziel),
        isNull(watchZiele.plannedWorkoutId),
        sql`${watchZiele.versuche} >= ${ZIEL_MAX_VERSUCHE}`,
      ),
    )
    .returning({ id: watchZiele.id });
  return rows.length;
}

/** Alle Zeilen eines Ziels — fuer das Abraeumen vor dem Trennen. */
export async function alleZielZeilen(userId: string, ziel: ZielKennung): Promise<ZielZeile[]> {
  const rows = await db
    .select(SPALTEN)
    .from(watchZiele)
    .where(and(eq(watchZiele.userId, userId), eq(watchZiele.ziel, ziel)));
  return rows.map(zuZeile);
}

/** Die Buchhaltung eines Ziels loeschen. */
export async function loescheZielZeilenFuer(userId: string, ziel: ZielKennung): Promise<void> {
  await db.delete(watchZiele).where(and(eq(watchZiele.userId, userId), eq(watchZiele.ziel, ziel)));
}
