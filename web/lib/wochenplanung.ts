// Die Wochenplanung (12.11.2026): in der Nacht auf Montag plant ein Aufruf je
// Athlet die kommende Woche genau und die Woche danach als Vorschau. WAS genau und
// was Vorschau ist und WANN sie faellig ist, steht in lib/planFenster.ts; hier
// steht nur, WER dran ist und wie er angestossen wird.
//
// JE ATHLET EINE EIGENE INVOCATION (lib/plan.ts dispatchWochenplanung ->
// app/api/internal/plan-regenerate). Ein Neuaufbau braucht 30-70 Sekunden, mit
// Zweitversuch mehr; der Planlauf (app/api/cron/plan-review) schafft davon zwei je
// Durchgang. Am Sonntagabend sind aber alle Konten dran — nacheinander in einer
// Invocation passte das ab einer Handvoll Konten nicht mehr.
//
// HOECHSTENS WOCHENPLANUNG_JE_TAKT JE TAKT. Der Takt laeuft alle 15 Minuten
// (vercel.json, /api/cron/wochenplanung), so verteilen sich viele Konten ueber den
// Abend, statt alle gleichzeitig beim Anbieter anzukommen.
//
// ATOMAR BEANSPRUCHT. Zwei Takte, der Planlauf und ein Anstoss aus dem Chat koennen
// sich treffen: beanspruchePlanAnstoss setzt plan_last_attempt_at nur, wenn der
// letzte Versuch laenger als WOCHENPLANUNG_WIEDERHOLEN_MS her ist — ueber
// Invocations hinweg. Wer verliert, stoesst nichts an. Die Route prueft vor dem
// Modellaufruf noch einmal, ob die Woche inzwischen geplant ist.

import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { athleteProfiles } from "@/db/schema";
import { darfProaktiv } from "./budget";
import { dispatchWochenplanung } from "./plan";
import { wochenplanungFaellig } from "./planFenster";
import { beanspruchePlanAnstoss } from "./repo";

/** So viele Wochenplanungen stoesst ein Takt hoechstens an. */
export const WOCHENPLANUNG_JE_TAKT = 10;

/**
 * Nach einem Anstoss wartet derselbe Athlet so lange auf den naechsten. Scheitert
 * eine Wochenplanung (Anbieter weg), versucht es der Takt eine Stunde spaeter
 * wieder — bis Dienstag 18 Uhr (WOCHENPLANUNG_NACHHOLEN_STUNDEN).
 */
export const WOCHENPLANUNG_WIEDERHOLEN_MS = 60 * 60_000;

export type Anstoss = "angestossen" | "ausgesetzt" | "spaeter";

/**
 * Eine faellige Wochenplanung anstossen. Fragt zuerst, ob die Planung ueberhaupt
 * laufen darf (Probezeit, Abo-Pause, Notbremse) — eine Absage stempelt keinen
 * Versuch, sonst stuende dieses Konto bei jedem Takt vorn und belegte einen Platz
 * (dieselbe Lehre wie im Planlauf, 27.10.2026). Dann die atomare Beanspruchung,
 * dann der Anstoss.
 */
export async function wochenplanungAnstossen(userId: string): Promise<{ anstoss: Anstoss; nachricht?: string }> {
  const darf = await darfProaktiv(userId, "plan");
  if (!darf.erlaubt) return { anstoss: "ausgesetzt", nachricht: darf.nachricht };
  if (!(await beanspruchePlanAnstoss(userId, WOCHENPLANUNG_WIEDERHOLEN_MS))) return { anstoss: "spaeter" };
  await dispatchWochenplanung(userId);
  return { anstoss: "angestossen" };
}

export type WochenplanungsTakt = {
  /** Konten mit einem Plan des Coachs. */
  angesehen: number;
  /** Davon war die Wochenplanung faellig. */
  faellig: number;
  angestossen: string[];
  /** Probezeit, Abo-Pause, Notbremse — kein Fehler. */
  ausgesetzt: string[];
  /** Faellig, aber in diesem Takt nicht dran (Deckel, Wiederholsperre). */
  spaeter: number;
};

/**
 * Ein Takt der Wochenplanung: alle Konten mit einem Plan des Coachs, die faellig
 * sind, aeltester Versuch zuerst, hoechstens `max` Anstoesse. Ein Konto ohne Plan
 * des Coachs (Standardplan, Kennenlernen) plant nicht — wie bisher das Rollen.
 *
 * `konten` beschraenkt den Takt auf diese Konten. Die Route ruft ihn ohne; der Test
 * braucht es, weil der Takt sonst jedes faellige Konto der lokalen Datenbank
 * beansprucht — auch die Konten der Tests, die gleichzeitig laufen.
 */
export async function wochenplanungsTakt(
  opts: { jetzt?: Date; max?: number; konten?: readonly string[] } = {},
): Promise<WochenplanungsTakt> {
  const jetzt = opts.jetzt ?? new Date();
  const max = opts.max ?? WOCHENPLANUNG_JE_TAKT;
  if (opts.konten && opts.konten.length === 0) return { angesehen: 0, faellig: 0, angestossen: [], ausgesetzt: [], spaeter: 0 };
  const kandidaten = await db
    .select({
      userId: athleteProfiles.userId,
      planLastRegeneratedAt: athleteProfiles.planLastRegeneratedAt,
    })
    .from(athleteProfiles)
    .where(
      and(
        eq(athleteProfiles.coachIntroCompleted, true),
        isNotNull(athleteProfiles.planPhaseLabel),
        opts.konten ? inArray(athleteProfiles.userId, [...opts.konten]) : undefined,
      ),
    )
    .orderBy(sql`coalesce(${athleteProfiles.planLastAttemptAt}, ${athleteProfiles.planLastRegeneratedAt}) asc nulls first`);
  const faellig = kandidaten.filter((k) => wochenplanungFaellig(jetzt, k.planLastRegeneratedAt).faellig);

  const angestossen: string[] = [];
  const ausgesetzt: string[] = [];
  let spaeter = 0;
  for (const k of faellig) {
    if (angestossen.length >= max) {
      spaeter++;
      continue;
    }
    try {
      const r = await wochenplanungAnstossen(k.userId);
      if (r.anstoss === "angestossen") angestossen.push(k.userId);
      else if (r.anstoss === "ausgesetzt") ausgesetzt.push(`${k.userId}: ${r.nachricht ?? "ausgesetzt"}`);
      else spaeter++;
    } catch (err) {
      // Ein Konto darf den Takt nicht abbrechen: die anderen sind auch dran.
      console.error(`Wochenplanung fuer ${k.userId} nicht angestossen:`, err);
      spaeter++;
    }
  }
  return { angesehen: kandidaten.length, faellig: faellig.length, angestossen, ausgesetzt, spaeter };
}
