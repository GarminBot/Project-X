// Passt die eingegebene Anstrengung zum Puls, und von wem stammt sie? (R-130 und R-146)
//
// ── DER ANLASS ─────────────────────────────────────────────────────────────
// Ein Geraet lieferte die Anstrengung in Zehnerschritten, der Import las die niedrigste Stufe als
// 10 von 10. Der Coach sprach an vier Tagen von «hoechster Anstrengung» nach einem lockeren Lauf,
// und der Trend «Empfinden steigt» nahm die Zahl fuer bare Muenze. Der Import ist seit dem
// 15.11.2026 richtig (leseSelbstEinschaetzung, lib/garminActivityDetail.ts). Diese Pruefung faengt
// den naechsten Fehler derselben Art ab, und den Fehlgriff auf der Skala.
//
// ── DIE REGEL ──────────────────────────────────────────────────────────────
// Passt die Zahl nicht zum Puls, fragt der Coach EINMAL und neutral nach. Bis der Athlet sie
// bestaetigt, steht sie an der Einheit, wirkt aber nicht auf die Lastpruefung. Nennt er sie
// nochmals, gilt sie: das Empfinden gehoert ihm, der Puls widerlegt es nicht.
//
// Im Zweifel nicht fragen: ohne eigene Schwelle in dieser Sportart, bei Intervallen (Spitze ueber
// der Schwelle) und nach sehr langen Einheiten sagt der Ø-Puls nichts gegen eine hohe Zahl.
//
// Rein, ohne Datenbank: tests/rpePruefung.test.mjs.

import type { PerformanceSettings } from "@/db/schema";
import { istMxAufzeichnung } from "./mx";
import { STARTWERTE } from "./startwerte";
import { classifySport } from "./trainingLoad";
import { PCT_LTHR } from "./uhr/zielUmrechnung";

/**
 * Woher ein RPE stammt (activities.rpe_source, Migration 0130). «app» heisst: ueber eine KI-App des
 * Athleten eingetragen — ob er die Zahl selbst genannt hat, weiss hier niemand. Null = unbekannt.
 */
export type RpeQuelle = "chat" | "knopf" | "uhr" | "app" | "bestaetigt";

/** Hat der Athlet diese Zahl selbst genannt? Nur dann darf der Coach sie als seine Angabe zitieren. */
export function vonIhmGenannt(quelle: string | null | undefined): boolean {
  return quelle === "chat" || quelle === "knopf" || quelle === "uhr" || quelle === "bestaetigt";
}

export type RpeEinheit = {
  type: string;
  title?: string | null;
  durationMin?: number | null;
  avgHr?: number | null;
  rpe?: number | null;
  rpeSource?: string | null;
  garminDetail?: { maxHr?: number | null } | null;
};

export type RpeUnpassend = { richtung: "hoch" | "tief"; rpe: number; avgHr: number };

/** Passt dieses RPE nicht zum Puls? Null heisst: es passt, oder es laesst sich nicht sagen. */
export function rpeGegenPuls(e: RpeEinheit, s: PerformanceSettings | null | undefined): RpeUnpassend | null {
  const { hochAb, tiefBis, hoechstensMin, mindestMin } = STARTWERTE.rpePruefung;
  if (e.rpe == null || !e.avgHr) return null;
  const sport = classifySport(e.type);
  // Bei Motocross ist der Puls verzerrt (R-44), bei Fussball und Kraft sagt der Schnitt nichts.
  if ((sport !== "run" && sport !== "ride") || istMxAufzeichnung(e.type, e.title)) return null;
  // Nur die Schwelle DIESER Sportart: der Lauf-Schwellenpuls liegt ueber dem auf dem Rad.
  const schwelle = sport === "ride" ? s?.lthrRide : s?.lthrRun;
  if (!schwelle) return null;
  const dauer = e.durationMin ?? 0;
  const anteil = e.avgHr / schwelle;
  const max = e.garminDetail?.maxHr ?? null;
  if (e.rpe >= hochAb && anteil <= PCT_LTHR.z2 && dauer <= hoechstensMin && (max == null || max <= schwelle)) {
    return { richtung: "hoch", rpe: e.rpe, avgHr: Math.round(e.avgHr) };
  }
  if (e.rpe <= tiefBis && anteil >= PCT_LTHR.z3 && dauer >= mindestMin) {
    return { richtung: "tief", rpe: e.rpe, avgHr: Math.round(e.avgHr) };
  }
  return null;
}

/** Steht die Bestaetigung noch aus? */
export function rpeOffen(e: RpeEinheit, s: PerformanceSettings | null | undefined): RpeUnpassend | null {
  return e.rpeSource === "bestaetigt" ? null : rpeGegenPuls(e, s);
}

/** Das RPE, das in Trend und Lastpruefung zaehlt: null, solange die Bestaetigung aussteht. */
export function wirksamesRpe(e: RpeEinheit, s: PerformanceSettings | null | undefined): number | null {
  return rpeOffen(e, s) ? null : (e.rpe ?? null);
}

/**
 * Welche Herkunft bekommt eine Zahl, die der Athlet jetzt nennt?
 *
 * Stand an der Einheit schon eine unpassende, unbestaetigte Zahl, ist er danach gefragt worden
 * (nach dem Tipp, im Chat oder in der Nachricht nach dem Training). Nennt er wieder eine, die nicht
 * zum Puls passt, ist das seine Bestaetigung: ein zweites Mal wird nicht gefragt.
 */
export function neueRpeQuelle(
  vorher: RpeEinheit,
  wert: number,
  weg: Exclude<RpeQuelle, "bestaetigt">,
  s: PerformanceSettings | null | undefined,
): RpeQuelle {
  if (weg !== "chat" && weg !== "knopf") return weg;
  const unpassend = rpeGegenPuls({ ...vorher, rpe: wert, rpeSource: null }, s);
  return unpassend && (rpeOffen(vorher, s) || vorher.rpeSource === "bestaetigt") ? "bestaetigt" : weg;
}

/** Die eine Rueckfrage nach einem Tipp auf der Skala. Neutral: sie bezweifelt nicht, sie fragt nach. */
export function rpeRueckfrage(u: RpeUnpassend): string {
  return u.richtung === "hoch"
    ? `${u.rpe} heisst am Limit, dein Puls lag im Schnitt bei ${u.avgHr}, also im lockeren Bereich. Stimmt die Zahl? Tipp sie nochmals an, oder die, die besser passt.`
    : `${u.rpe} heisst sehr locker, dein Puls lag im Schnitt bei ${u.avgHr}, also nahe an deiner Schwelle. Stimmt die Zahl? Tipp sie nochmals an, oder die, die besser passt.`;
}

/** Derselbe Befund fuer das Modell: warum die Zahl noch nichts heisst. */
export function rpeUnpassendText(u: RpeUnpassend): string {
  return u.richtung === "hoch"
    ? `passt nicht zum Puls (Ø ${u.avgHr}, Grundlagenbereich)`
    : `passt nicht zum Puls (Ø ${u.avgHr}, nahe der Schwelle)`;
}

/**
 * Das RPE einer Einheit im Coach-Kontext, mit Herkunft. Eine unbestaetigte Zahl steht dort, aber
 * mit dem Zusatz, dass sie nichts begruendet: sonst wird aus einem Fehlgriff «hoechste Anstrengung».
 */
export function rpeImKontext(e: RpeEinheit, s: PerformanceSettings | null | undefined): string {
  if (e.rpe == null) return "";
  const offen = rpeOffen(e, s);
  if (offen) return `RPE ${e.rpe}/10 UNBESTÄTIGT, ${rpeUnpassendText(offen)}: nichts daraus ableiten, nicht nochmals danach fragen`;
  const herkunft = e.rpeSource === "uhr" ? " auf seiner Uhr eingegeben" : vonIhmGenannt(e.rpeSource) ? " laut ihm" : "";
  return `RPE ${e.rpe}/10${herkunft}`;
}

/** Fuer das Modell, wenn der Athlet die Zahl im Chat genannt hat: einmal neutral nachfragen. */
export function rpeNachfragen(u: RpeUnpassend): string {
  return (
    `RPE ${u.rpe} ${rpeUnpassendText(u)} und zählt erst, wenn er die Zahl bestätigt. ` +
    `Frag EINMAL und neutral, ob sie stimmt (1 = sehr locker, 10 = am Limit), und trag seine Antwort mit rate ein. Kein Zweifel im Ton, und leite bis dahin nichts aus der Zahl ab.`
  );
}
