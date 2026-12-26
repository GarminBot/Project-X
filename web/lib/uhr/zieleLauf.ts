// Alle Ziele ausser Garmin in EINEM Lauf — die eine Stelle, die Plan und
// Cron aufrufen.
//
// Ohne dieses Modul muesste jeder Ausloeser (Plan-Neuaufbau, Chat-Aenderung,
// proaktiver Lauf, Aufhol-Netz) jedes Ziel einzeln kennen. Das ist genau die
// Stelle, an der man beim naechsten Ziel eines vergisst — und ein vergessener
// Ausloeser sieht aus wie ein kaputtes Geraet.
//
// Garmin laeuft weiterhin ueber lib/garminWorkouts.ts (eigene Spalten,
// 22 Charakterisierungstests). Wer hier ein Ziel ergaenzt, muss an keiner
// anderen Stelle etwas anfassen.

import { getPlannedWorkoutsByIds, offeneZieleZeilen } from "../repo";
import { todayIsoIn, todayIsoZurich, zeitzoneOderZurich } from "../time";
import { getAthleteProfile } from "../repo";
import { genauBisAm } from "../planFenster";
import { corosZiel } from "./corosZiel";
import { intervalsZiel } from "./intervalsZiel";
import { wahooZiel } from "./wahooZiel";
import { pushOffeneEinheiten, raeumeZielWaisen, zielFensterBis, type PushZeile, type ZielAdapter } from "./zielPush";
import { alleZielZeilen, loescheZielZeilenFuer, ZIEL_MAX_VERSUCHE } from "./zielSpeicher";
import type { ZielKennung } from "./faehigkeiten";

/**
 * Die angebundenen Fern-Ziele. Apple kommt hier dazu, sobald es gebaut ist —
 * mehr ist dann nicht zu verdrahten.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- die Adapter tragen je einen eigenen Zugangstyp; hier zaehlt nur, dass sie dem Vertrag folgen.
const ZIELE: ZielAdapter<any>[] = [intervalsZiel, wahooZiel, corosZiel];

async function fensterFuer(userId: string): Promise<{ heute: string; genauBis: string }> {
  const profil = await getAthleteProfile(userId);
  return {
    // In der Zeitzone des Athleten, nicht der des Servers: sonst beginnt das
    // Push-Fenster zwischen Mitternacht und 02 Uhr am falschen Tag.
    heute: todayIsoIn(zeitzoneOderZurich(profil.timezone)),
    // Der genau geplante Teil (lib/planFenster.ts) — dieselbe Grenze wie beim
    // Garmin-Push und auf /plan. Die Vorschau kommt nie auf ein Geraet.
    genauBis: genauBisAm(todayIsoZurich(), profil.planLastRegeneratedAt),
  };
}

const alsPushZeile = (r: Awaited<ReturnType<typeof getPlannedWorkoutsByIds>>[number]): PushZeile => ({
  id: r.id,
  title: r.title,
  detail: r.detail,
  date: r.date,
  startTime: r.startTime,
  watchEligible: r.watchEligible,
  watchPlan: r.watchPlan,
  // Damit auch Intervals.icu, Wahoo und COROS nur eine Struktur bekommen, die
  // die ganze Einheit ist (lib/uhr/strukturPruefung.ts).
  durationMin: r.durationMin,
  arbeitMin: r.arbeitMin,
  // Daran haengen die festen Regeln (vorgabeFuer) und der Renntag (lib/renntag.ts).
  sessionTyp: r.sessionTyp,
});

export type ZielLaufErgebnis = { ziel: string; gesetzt: number; fehler: number; grund?: string };

/** Offene Einheiten auf alle Fern-Ziele bringen. Wirft nie. */
export async function pusheAlleZiele(userId: string): Promise<ZielLaufErgebnis[]> {
  const { heute, genauBis } = await fensterFuer(userId);
  const ergebnisse: ZielLaufErgebnis[] = [];
  for (const adapter of ZIELE) {
    try {
      const r = await pushOffeneEinheiten(
        adapter,
        userId,
        heute,
        async (ids) => (await getPlannedWorkoutsByIds(userId, ids)).map(alsPushZeile),
        genauBis,
      );
      ergebnisse.push({ ziel: adapter.kennung, gesetzt: r.gesetzt, fehler: r.fehler, grund: r.grund });
    } catch (err) {
      // Ein Ziel darf die anderen nicht mitreissen.
      console.error(`Push auf ${adapter.kennung} fuer ${userId} fehlgeschlagen:`, err);
      ergebnisse.push({ ziel: adapter.kennung, gesetzt: 0, fehler: 1, grund: err instanceof Error ? err.message : undefined });
    }
  }
  return ergebnisse;
}

/**
 * Was beim Anbieter liegt, aber im Plan nicht mehr vorkommt.
 *
 * ZUERST aufraeumen, DANN pushen — dieselbe Reihenfolge wie beim Garmin-Netz:
 * liegt noch eine Waise vom letzten Mal draussen, soll sie weg sein, bevor
 * fuer denselben Tag etwas Neues entsteht. Sonst stuenden kurzzeitig beide da.
 */
export async function raeumeAlleZielWaisen(userId: string): Promise<number> {
  const { heute } = await fensterFuer(userId);
  let abgeraeumt = 0;
  for (const adapter of ZIELE) {
    try {
      const r = await raeumeZielWaisen(adapter, userId, heute);
      abgeraeumt += r.abgeraeumt;
    } catch (err) {
      console.error(`Waisen-Aufraeumen bei ${adapter.kennung} fuer ${userId} fehlgeschlagen:`, err);
    }
  }
  return abgeraeumt;
}

/**
 * Steht fuer irgendein Fern-Ziel noch etwas offen?
 *
 * Zwei billige Abfragen je Ziel (Verbindung da? Zeilen offen?), damit der
 * proaktive Lauf nur dann eine eigene Invocation anstoesst, wenn es wirklich
 * etwas zu tun gibt.
 *
 * Bewusst OHNE einen Schalter wie den Garmin-Auto-Push: der ist aus, weil
 * Garmin inoffiziell angebunden ist und ein unbeaufsichtigter Schreibzugriff
 * dort ein echtes Konto-Risiko waere. Intervals.icu ist eine offizielle API
 * mit einem Schluessel, den der Athlet selbst erzeugt hat — das Verbinden IST
 * die Freigabe. Ein zweiter Schalter waere eine Huerde ohne Gegenwert.
 */
export async function hatOffeneFernZiele(userId: string): Promise<boolean> {
  const { heute, genauBis } = await fensterFuer(userId);
  for (const adapter of ZIELE) {
    try {
      const z = await adapter.zugang(userId);
      if (!z.ok) continue;
      // Dasselbe Fenster wie beim Push — sonst stiesse eine offene Vorschau-Einheit
      // bei jedem Lauf eine Invocation an, die dann nichts tut.
      const bis = zielFensterBis(heute, adapter.fensterTage, genauBis);
      const offen = await offeneZieleZeilen(userId, adapter.kennung, heute, bis, ZIEL_MAX_VERSUCHE);
      if (offen.length > 0) return true;
    } catch {
      // Eine Diagnosefrage darf den proaktiven Lauf nie kippen.
    }
  }
  return false;
}

/**
 * Alles, was wir bei einem Ziel angelegt haben, wieder entfernen — und die
 * Buchhaltung dazu loeschen.
 *
 * Wird beim TRENNEN aufgerufen, VOR dem Loeschen der Verbindung. Danach gibt
 * es keinen Schluessel mehr, und was drueben liegt, liegt fuer immer dort;
 * derselbe Grund wie beim Garmin- und beim Polar-Zweig in
 * lib/verbindungTrennen.ts.
 *
 * Die Zeilen verschwinden auch dann, wenn das Entfernen scheitert: der Athlet
 * hat „Trennen" gedrueckt, und unsere Buchhaltung ueber ein fremdes Konto darf
 * das nicht ueberleben. Was drueben liegen bleibt, steht in seinem eigenen
 * Kalender und ist dort loeschbar.
 */
export async function entferneAllesVomZiel(userId: string, kennung: ZielKennung): Promise<{ entfernt: number; reste: number }> {
  const adapter = ZIELE.find((z) => z.kennung === kennung);
  if (!adapter) return { entfernt: 0, reste: 0 };
  let entfernt = 0;
  let reste = 0;
  try {
    const zeilen = (await alleZielZeilen(userId, kennung)).filter((z) => z.kennungen);
    const z = await adapter.zugang(userId);
    if (!z.ok) {
      // Kein Zugang mehr — dann bleibt alles drueben liegen. Das ist der
      // Unterschied zwischen "aufgeraeumt" und "wir wissen nichts mehr davon",
      // und der Athlet muss ihn erfahren.
      reste = zeilen.length;
    } else {
      for (const zeile of zeilen) {
        const r = await adapter.entferne(z.zugang, zeile.kennungen!);
        if (r.ok) entfernt += 1;
        else reste += 1;
      }
    }
  } catch (err) {
    console.warn(`Abraeumen bei ${kennung} vor dem Trennen fehlgeschlagen:`, err);
    // Ohne Zugang oder bei einem Netzfehler bleibt alles drueben liegen.
    reste = (await alleZielZeilen(userId, kennung)).filter((z) => z.kennungen).length - entfernt;
  }
  await loescheZielZeilenFuer(userId, kennung);
  return { entfernt, reste: Math.max(0, reste) };
}
