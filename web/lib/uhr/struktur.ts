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

import type { WatchPlan, WatchSport } from "@/db/schema";
import { getAthleteProfile, saveWatchPlan } from "../repo";
import { WATCHSTEP_REGEL, pruefeUndZaehle, sperrText } from "../rateLimit";
import { formatPace } from "../analyticsShaping";
import { sichtbareSchwellen } from "../thresholds";
import { ensureWatchPlan } from "../watchStepGen";
import { strukturHinweisOderNull } from "../uhrStrukturTreue";
import type { Schwellen, Verlust } from "./abbildung";

export type StrukturZeile = {
  id: string;
  title: string;
  detail: string;
  watchEligible: boolean;
  watchPlan: WatchPlan | null;
  watchSport?: WatchSport | null;
};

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
  | { ok: false; error: string };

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
  const zeilen = [
    s.ftpWatts ? `FTP Rad: ${s.ftpWatts} W` : null,
    s.lthrRide ? `LTHR Rad: ${s.lthrRide} bpm` : null,
    s.lthrRun ? `LTHR Lauf: ${s.lthrRun} bpm` : null,
    s.strydCpWatts ? `Stryd Critical Power Lauf: ${s.strydCpWatts} W` : null,
    // Als m:ss, nie dezimal — dieselbe Schreibweise wie auf /analytics und im
    // Coach-Kontext, damit kein Modell "4.75" als 4:75 liest.
    s.thresholdPaceMinPerKm ? `Schwellenpace Lauf: ${formatPace(s.thresholdPaceMinPerKm)}` : null,
    preferPowerTargets ? "Watt-Ziele bevorzugen, wo die passende Schwelle bekannt ist." : null,
  ].filter(Boolean);
  return zeilen.length > 0 ? zeilen.join("\n") : "Keine Leistungsschwellen hinterlegt — setze keine Zielbereiche.";
}

/** Schwellen und Kurzfassung in EINEM Profilabruf — fuer Aufrufer, die beides brauchen. */
export async function schwellenLage(userId: string): Promise<{ schwellen: Schwellen | null; text: string }> {
  const roh = sichtbareSchwellen((await getAthleteProfile(userId)).performanceSettings);
  const schwellen: Schwellen | null = roh
    ? { ftpWatts: roh.ftpWatts, strydCpWatts: roh.strydCpWatts, lthrRun: roh.lthrRun, lthrRide: roh.lthrRide, thresholdPaceMinPerKm: roh.thresholdPaceMinPerKm }
    : null;
  return { schwellen, text: schwellenKurzfassung(schwellen, roh?.preferPowerTargets === true) };
}

/**
 * Liefert die Struktur einer Zeile: gespeichert, oder frisch erzeugt (und dann
 * sofort gespeichert, damit ein zweiter Abruf nichts mehr kostet).
 *
 * Nicht speichern zu koennen ist kein Grund, die Struktur zu verweigern —
 * beim naechsten Mal wird sie eben erneut erzeugt.
 */
export async function beschaffeStruktur(userId: string, row: StrukturZeile): Promise<StrukturErgebnis> {
  // Nur eine ERZEUGUNG kostet einen Modellaufruf; eine gespeicherte Struktur
  // kommt ohne Zaehler zurueck. Ein Fehlschlag wird nicht gemerkt — deshalb
  // war derselbe Aufruf bis zum 15.09.2026 beliebig oft wiederholbar.
  //
  // Seit dem 19.09.2026 zaehlt auch der Fall "gespeichert, aber unvollstaendig"
  // als Erzeugung: er kostet einen Aufruf und soll deshalb unter derselben
  // Drossel stehen wie jeder andere.
  const hatStruktur = (row.watchPlan?.steps?.length ?? 0) > 0;
  const hinweis = hatStruktur ? strukturHinweisOderNull(row.detail, row.watchPlan?.steps, row.watchPlan?.sport) : null;
  const unvollstaendig = hinweis !== null;

  let neuErlaubt = true;
  if (!hatStruktur || unvollstaendig) {
    const drossel = await pruefeUndZaehle("watchstep", userId, WATCHSTEP_REGEL);
    neuErlaubt = drossel.erlaubt;
    // Ohne jede Struktur ist die Sperre ein Fehlschlag — es gibt nichts zu
    // liefern. Mit einer unvollstaendigen nicht: dann bleibt es bei der alten,
    // samt ihrem Hinweis. Eine grobe Struktur ist besser als keine.
    if (!neuErlaubt && !hatStruktur) return { ok: false, error: sperrText(drossel.sperreSekunden) };
  }

  const lage = await schwellenLage(userId);
  // Der bewusste Einzel-Weg darf eine unvollstaendige Struktur neu bauen —
  // der Bulk-Push (lib/garminWorkouts.ts) ruft ensureWatchPlan ohne diese
  // Option und nimmt die gespeicherte.
  const resolved = await ensureWatchPlan(row, lage.text, userId, { neuBeiUnvollstaendig: neuErlaubt, schwellen: lage.schwellen });
  if (!resolved.ok) return resolved;
  if (resolved.erzeugt) {
    try {
      await saveWatchPlan(row.id, resolved.watchPlan);
    } catch (err) {
      console.error(`beschaffeStruktur: Speichern der Uhr-Struktur fehlgeschlagen für ${row.id}:`, err);
    }
  }
  return {
    ok: true,
    watchPlan: resolved.watchPlan,
    erzeugt: resolved.erzeugt,
    schwellen: lage.schwellen,
    strukturHinweis: resolved.strukturHinweis,
    verluste: resolved.verluste,
  };
}
