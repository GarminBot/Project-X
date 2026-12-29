// Die Schrittstruktur einer Einheit beschaffen — unabhaengig davon, wohin sie
// danach geht.
//
// Bis hierher lebte das in lib/garminWorkouts.ts (resolveWatchPlan): die
// Struktur entstand NUR auf dem Weg zur Garmin-Uhr. Der .fit-Download bekam
// sie deshalb nie — er antwortete ohne gespeicherte Struktur mit 409 "frag den
// Coach", und zwar genau bei den Athleten, fuer die die Datei gebaut wurde
// (Polar, Suunto, COROS, Wahoo). Jetzt holt jedes Ziel die Struktur hier.
//
// Der Garmin-Pfad verhaelt sich unveraendert: er ruft dieselbe Funktion und
// schreibt bei einem Fehlschlag weiterhin selbst `push_failed` an die Zeile.
// Diese Funktion fasst den Zeilen-Status NICHT an — ein Download ist kein Push.

import { isDeepStrictEqual } from "node:util";
import type { SkelettRegel, VorgabeGroesse, WatchPlan, WatchSport } from "@/db/schema";
import { vorgabeRegelFuer } from "../festeRegelnPruefung";
import { fuehrtLautText, GROESSE_NAME } from "../fuehrendeVorgabe";
import { getActivities, getAthleteProfile, getRaces, saveWatchPlan } from "../repo";
import { renntagAthlet, renntagFuerZeile, type RenntagUhr } from "../renntag";
import { ohneZielwerteFuer, vorgabeSchwellen } from "../messbar";
import { schwellenpulsZweifelhaft } from "../schwellenPruefung";
import { zurichDayKey } from "../time";
import { WATCHSTEP_REGEL, pruefeUndZaehle, sperrText } from "../rateLimit";
import { formatPace } from "../analyticsShaping";
import { sichtbareSchwellen } from "../thresholds";
import { ensureWatchPlan, schritteAusText } from "../watchStepGen";
import { nurDauerWiderspricht, uhrHinweis } from "./strukturPruefung";
import type { Schwellen, Verlust } from "./abbildung";

export type StrukturZeile = {
  id: string;
  title: string;
  detail: string;
  /** Tag und Art der Einheit: daran haengt, welche feste Regel gilt (vorgabeFuer). */
  date?: string;
  sessionTyp?: string | null;
  watchEligible: boolean;
  watchPlan: WatchPlan | null;
  watchSport?: WatchSport | null;
  /**
   * Geplante Dauer (planned_workouts.duration_min) — damit die Schritte die
   * ganze Einheit sind (lib/uhr/strukturPruefung.ts). Jeder Aufrufer reicht
   * die Planzeile durch, die das Feld traegt.
   */
  durationMin?: number | null;
  /** Minuten im Zielbereich (planned_workouts.arbeit_min): «4–5×5 Min» wird damit zu einer Zahl. */
  arbeitMin?: number | null;
};

/**
 * So lange darf die Erzeugung einer Struktur auf dem Einzel-Weg dauern (Klick
 * auf /plan, Coach-Werkzeug, .fit-Download): ein zweiter Entwurf passt sicher
 * hinein, ein dritter nur, wenn die ersten schnell waren.
 */
const EINZEL_FRIST_MS = 60_000;

export type StrukturErgebnis =
  | {
      ok: true;
      watchPlan: WatchPlan;
      erzeugt: boolean;
      schwellen: Schwellen | null;
      strukturHinweis?: string;
      /** Zielwerte, die als unplausibel entfallen sind (lib/uhr/zielPlausibilitaet.ts) — fuer den Athleten. */
      verluste?: Verlust[];
    }
  /** `nichtsFuerDieUhr`: kein Fehlschlag, an diesem Renntag gehoert dort nichts hin (lib/renntag.ts). */
  | { ok: false; error: string; nichtsFuerDieUhr?: true };

/** Dieselbe Schrittfolge? Ueber JSON, weil die Datenbank die Felder umordnet. */
export const gleicherPlan = (a: WatchPlan | null, b: WatchPlan | null): boolean =>
  isDeepStrictEqual(JSON.parse(JSON.stringify(a ?? null)), JSON.parse(JSON.stringify(b ?? null)));

/**
 * Am Renntag sagt lib/renntag.ts, was auf die Uhr kommt (R-155), nicht der Generator: er fuellt immer die
 * ganze Dauer der Zeile, und die ist hier das Rennen. null: keine Rennzeile. Fragt die Datenbank nur bei
 * einer Zeile, die eine sein kann.
 */
export async function renntagStruktur(userId: string, row: Pick<StrukturZeile, "title" | "detail" | "date" | "sessionTyp">): Promise<RenntagUhr | null> {
  if (row.sessionTyp !== "wettkampf" && row.sessionTyp !== "fix") return null;
  const [rennen, profil] = await Promise.all([getRaces(userId, { mitAbgesagten: true }), getAthleteProfile(userId)]);
  return renntagFuerZeile(row, rennen, renntagAthlet(profil));
}

/** Die plausiblen Schwellen des Athleten — fuer die Umrechnung in lib/uhr/abbildung.ts. */
export async function schwellenFuerAthlet(userId: string): Promise<Schwellen | null> {
  const s = sichtbareSchwellen((await getAthleteProfile(userId)).performanceSettings);
  if (!s) return null;
  return {
    ftpWatts: s.ftpWatts,
    strydCpWatts: s.strydCpWatts,
    lthrRun: s.lthrRun,
    lthrRide: s.lthrRide,
    thresholdPaceMinPerKm: s.thresholdPaceMinPerKm,
  };
}

/**
 * Kurzfassung der Leistungsschwellen fuer den Struktur-Generator, damit
 * Zielbereiche auf echten Werten beruhen statt geraten zu werden.
 * (Unveraendert aus lib/garminWorkouts.ts uebernommen.)
 */
export function schwellenKurzfassung(s: Schwellen | null, preferPowerTargets = false): string {
  // Gefiltert, nicht roh: ein unplausibler Wert wuerde hier zu einem
  // Zielbereich auf der UHR — "Schwellenpace 50 min/km" ergibt Zonen, in denen
  // jedes Training als hart gilt. Siehe sichtbareSchwellen.
  if (!s) return "Keine Leistungsschwellen hinterlegt — setze keine Zielbereiche.";
  // "nur fuers Rad" / "nur fuers Laufen" ausdruecklich: am 07.11.2026 stand
  // in einem Lauf "Watt 100-160" — Fynns Rad-Watt (FTP 200), bei einer
  // Lauf-CP von 416 W. Die Pruefung faengt das ab (lib/uhr/
  // zielPlausibilitaet.ts), die Beschriftung soll es nicht entstehen lassen.
  const zeilen = [
    s.ftpWatts ? `FTP Rad: ${s.ftpWatts} W (nur fürs Rad)` : null,
    s.lthrRide && !s.ohnePuls?.rad ? `LTHR Rad: ${s.lthrRide} bpm` : null,
    s.lthrRun && !s.ohnePuls?.lauf ? `LTHR Lauf: ${s.lthrRun} bpm` : null,
    s.strydCpWatts ? `Stryd Critical Power Lauf: ${s.strydCpWatts} W (nur fürs Laufen)` : null,
    // Als m:ss, nie dezimal — dieselbe Schreibweise wie auf /analytics und im
    // Coach-Kontext, damit kein Modell "4.75" als 4:75 liest.
    s.thresholdPaceMinPerKm ? `Schwellenpace Lauf: ${formatPace(s.thresholdPaceMinPerKm)}` : null,
    preferPowerTargets ? "Watt-Ziele bevorzugen, wo die passende Schwelle bekannt ist." : null,
  ].filter(Boolean);
  return zeilen.length > 0 ? zeilen.join("\n") : "Keine Leistungsschwellen hinterlegt — setze keine Zielbereiche.";
}

export type SchwellenLage = { schwellen: Schwellen | null; text: string; regeln: readonly SkelettRegel[] };

/**
 * Schwellen und Kurzfassung in EINEM Profilabruf — fuer Aufrufer, die beides brauchen.
 *
 * Seit dem 23.12.2026 ohne die Schwelle, aus der keine Vorgabe entstehen darf (lib/messbar.ts):
 * kein Leistungsmesser, oder der Wert ist nach einem Test noch in Klaerung. Die Uhr zeigt dann Puls.
 */
export async function schwellenLage(userId: string): Promise<SchwellenLage> {
  const [profil, einheiten] = await Promise.all([getAthleteProfile(userId), getActivities(userId, 200).catch(() => [])]);
  const sichtbar = sichtbareSchwellen(profil.performanceSettings);
  const roh = sichtbar ? vorgabeSchwellen(sichtbar, ohneZielwerteFuer(sichtbar, einheiten, zurichDayKey(new Date()), profil)) : sichtbar;
  const schwellen: Schwellen | null = roh
    ? { ftpWatts: roh.ftpWatts, strydCpWatts: roh.strydCpWatts, lthrRun: roh.lthrRun, lthrRide: roh.lthrRide, thresholdPaceMinPerKm: roh.thresholdPaceMinPerKm, ohnePuls: schwellenpulsZweifelhaft(roh) }
    : null;
  return { schwellen, text: schwellenKurzfassung(schwellen, roh?.preferPowerTargets === true), regeln: profil.trainingSkeleton?.festeRegeln ?? [] };
}

/**
 * Hat er festgelegt, wonach er diese Einheit steuert (lib/festeRegeln.ts, Art "vorgabe"), zeigt
 * auch die Uhr nur das: der Generator bekommt nur die passenden Schwellen, und was trotzdem in
 * einer anderen Groesse dasteht, nimmt ensureWatchPlan weg.
 */
export function vorgabeFuer(lage: SchwellenLage, row: Pick<StrukturZeile, "title" | "detail" | "date" | "sessionTyp" | "watchSport" | "watchPlan">): { fuehrt: VorgabeGroesse | null; text: string } {
  const fuehrt = row.date
    ? (vorgabeRegelFuer({ date: row.date, title: row.title, detail: row.detail, sessionTyp: row.sessionTyp ?? null, watchSport: row.watchSport ?? row.watchPlan?.sport ?? null }, lage.regeln)?.fuehrt ?? null)
    : null;
  if (!fuehrt) {
    // Sagt der Text selbst, was Kontrolle ist (lib/fuehrendeVorgabe.ts mitKontrolle), zeigt die Uhr im Hauptteil nur das andere.
    const lautText = fuehrtLautText(row.detail);
    return { fuehrt, text: lautText ? `${lage.text}\nIn dieser Einheit führt ${GROESSE_NAME[lautText]}: im Hauptteil setzt du target nur in dieser Grösse. Eine Zahl «zur Kontrolle» ist nie ein target.` : lage.text };
  }
  const s = lage.schwellen;
  if (fuehrt === "gefuehl" || !s) return { fuehrt, text: "Der Athlet steuert diese Einheit nach Gefühl — setze KEINE Zielbereiche." };
  const nur: Schwellen =
    fuehrt === "puls" ? { lthrRun: s.lthrRun, lthrRide: s.lthrRide, ohnePuls: s.ohnePuls } : fuehrt === "tempo" ? { thresholdPaceMinPerKm: s.thresholdPaceMinPerKm } : { ftpWatts: s.ftpWatts, strydCpWatts: s.strydCpWatts };
  return { fuehrt, text: schwellenKurzfassung(nur) };
}

/**
 * Liefert die Struktur einer Zeile: gespeichert, oder frisch erzeugt (und dann
 * sofort gespeichert, damit ein zweiter Abruf nichts mehr kostet).
 *
 * Nicht speichern zu koennen ist kein Grund, die Struktur zu verweigern —
 * beim naechsten Mal wird sie eben erneut erzeugt.
 */
export async function beschaffeStruktur(userId: string, row: StrukturZeile): Promise<StrukturErgebnis> {
  const speichere = async (plan: WatchPlan) => {
    try {
      await saveWatchPlan(row.id, plan, { title: row.title, detail: row.detail });
    } catch (err) {
      console.error(`beschaffeStruktur: Speichern der Uhr-Struktur fehlgeschlagen für ${row.id}:`, err);
    }
  };

  const renntag = await renntagStruktur(userId, row);
  if (renntag && !renntag.auf) return { ok: false, error: renntag.grund, nichtsFuerDieUhr: true };
  if (renntag) {
    // Immer frisch gerechnet: es kostet nichts, und die Wahl des Athleten kann sich geaendert haben.
    const erzeugt = !gleicherPlan(row.watchPlan, renntag.plan);
    if (erzeugt) await speichere(renntag.plan);
    return { ok: true, watchPlan: renntag.plan, erzeugt, schwellen: await schwellenFuerAthlet(userId) };
  }

  // Nur eine ERZEUGUNG kostet einen Modellaufruf; eine gespeicherte Struktur
  // kommt ohne Zaehler zurueck. Ein Fehlschlag wird nicht gemerkt — deshalb
  // war derselbe Aufruf bis zum 15.09.2026 beliebig oft wiederholbar.
  //
  // Seit dem 19.09.2026 zaehlt auch der Fall "gespeichert, aber unvollstaendig"
  // als Erzeugung: er kostet einen Aufruf und soll deshalb unter derselben
  // Drossel stehen wie jeder andere.
  const hatStruktur = (row.watchPlan?.steps?.length ?? 0) > 0;
  // Derselbe Hinweis wie auf /plan (lib/plan.ts): Fehler der ganzen Einheit,
  // dann Wiederholungen und Kraft-Namen. Ohne Schwellen — die braucht nur die
  // Schaetzung von Strecken, und dafuer reicht die Vorgabe.
  const hinweis = hatStruktur ? uhrHinweis({ detail: row.detail, durationMin: row.durationMin, watchPlan: row.watchPlan }) : null;
  const unvollstaendig = hinweis !== null && !nurDauerWiderspricht(row);

  const lage = await schwellenLage(userId);
  const vorgabe = vorgabeFuer(lage, row);
  // Baut der Code die Schritte selbst (R-135), kostet es nichts: dann zaehlt und sperrt die Drossel nicht.
  const ohneModell = () =>
    schritteAusText({ ...row, sport: row.watchSport ?? row.watchPlan?.sport ?? "other", schwellen: lage.schwellen, fuehrt: vorgabe.fuehrt }).ok;

  let neuErlaubt = true;
  if ((!hatStruktur || unvollstaendig) && !ohneModell()) {
    const drossel = await pruefeUndZaehle("watchstep", userId, WATCHSTEP_REGEL);
    neuErlaubt = drossel.erlaubt;
    // Ohne jede Struktur ist die Sperre ein Fehlschlag — es gibt nichts zu
    // liefern. Mit einer unvollstaendigen nicht: dann bleibt es bei der alten,
    // samt ihrem Hinweis. Eine grobe Struktur ist besser als keine.
    if (!neuErlaubt && !hatStruktur) return { ok: false, error: sperrText(drossel.sperreSekunden) };
  }

  // Der bewusste Einzel-Weg darf eine unvollstaendige Struktur neu bauen —
  // der Bulk-Push (lib/garminWorkouts.ts) ruft ensureWatchPlan ohne diese
  // Option und nimmt die gespeicherte.
  const resolved = await ensureWatchPlan(row, vorgabe.text, userId, {
    fuehrt: vorgabe.fuehrt,
    neuBeiUnvollstaendig: neuErlaubt,
    schwellen: lage.schwellen,
    bisMs: Date.now() + EINZEL_FRIST_MS,
  });
  if (!resolved.ok) return resolved;
  if (resolved.erzeugt) await speichere(resolved.watchPlan);
  return {
    ok: true,
    watchPlan: resolved.watchPlan,
    erzeugt: resolved.erzeugt,
    schwellen: lage.schwellen,
    strukturHinweis: resolved.strukturHinweis,
    verluste: resolved.verluste,
  };
}
