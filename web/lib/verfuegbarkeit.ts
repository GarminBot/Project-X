// Die Verfuegbarkeit je Fahrtag als Struktur (Fynns Delta vom 14.11.2026, «äussere Bedingungen»,
// Register R-111). Ob ein Fahrtag stattfinden kann, haengt an Strecke, Wetter, Motorrad und
// Transport, und das weiss nur der Athlet. Er sagt es auf die Rueckfrage zwei Tage vorher
// (lib/fahrtagPlanB.ts; die Antwort «Klappt» oder «Klappt nicht» nimmt lib/fahrtagAntwort.ts ohne
// Modell an) oder im Chat (update_athlete_settings, fahrtagVerfuegbarkeit).
//
// Gespeichert in athlete_profiles.verfuegbarkeit, je Datum ein Eintrag. Eine Absage wirkt auf
// vier Wegen, alle aus dieser Datei:
//   - der Neuaufbau bekommt den Auftrag, an dem Tag keinen Fahrtag zu planen (verfuegbarkeitAuftrag),
//   - ein Fahrtag an einem abgesagten Tag zaehlt im Zweitversuch (fahrtagTrotzAbsage),
//   - /plan sagt es dem Athleten, und das Edit-Werkzeug meldet es in derselben Antwort,
//   - ein fester MX-Termin des Wochenskeletts faellt an dem Datum aus (mxFixAusfall), sonst
//     erzwaenge ihn die Normalisierung bei jedem Neuaufbau wieder.
// Die Planpflege holt einen gescheiterten Neuaufbau nach (planRefreshNeed, verfuegbarkeitGeaendertAm).
// Vergangene Tage fallen beim naechsten Schreiben weg.

import type { TrainingSkeleton, VerfuegbarkeitEintrag, Wochentag } from "@/db/schema";
import { istFahrtagTitel } from "./rennserie";
import { mitAusfall, normalisiereSkelett } from "./skeleton";
import { shiftIsoDate, weekdayShortZurich } from "./time";

export const VERFUEGBARKEIT_MAX = 20;
export const VERFUEGBARKEIT_GRUND_MAX = 120;
/** So weit voraus nimmt die Struktur einen Tag an. */
export const VERFUEGBARKEIT_HORIZONT_TAGE = 90;
/** Der Grund am Ausfall eines festen MX-Termins — daran erkennt eine Zusage ihn wieder. */
export const FAHRTAG_AUSFALL_GRUND = "Fahrtag abgesagt";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

/** Aus der Datenbank oder dem Werkzeug: nur gueltige Eintraege, je Datum der juengste. */
export function normalisiereVerfuegbarkeit(roh: unknown): VerfuegbarkeitEintrag[] {
  if (!Array.isArray(roh)) return [];
  const jeDatum = new Map<string, VerfuegbarkeitEintrag>();
  for (const x of roh) {
    if (!x || typeof x !== "object") continue;
    const e = x as Partial<VerfuegbarkeitEintrag>;
    if (typeof e.datum !== "string" || !ISO.test(e.datum) || typeof e.moeglich !== "boolean") continue;
    const eintrag: VerfuegbarkeitEintrag = {
      datum: e.datum,
      sport: typeof e.sport === "string" && e.sport ? e.sport : "mx",
      moeglich: e.moeglich,
      grund: typeof e.grund === "string" && e.grund.trim() ? e.grund.trim().slice(0, VERFUEGBARKEIT_GRUND_MAX) : null,
      am: typeof e.am === "string" ? e.am : new Date(0).toISOString(),
      quelle: e.quelle === "chat" ? "chat" : "frage",
    };
    const alt = jeDatum.get(eintrag.datum);
    if (!alt || alt.am <= eintrag.am) jeDatum.set(eintrag.datum, eintrag);
  }
  return [...jeDatum.values()].sort((a, b) => a.datum.localeCompare(b.datum));
}

/** Setzt Eintraege (je Datum ersetzt), laesst vergangene Tage und zu ferne weg, hoechstens VERFUEGBARKEIT_MAX. */
export function setzeVerfuegbarkeit(liste: unknown, neu: readonly VerfuegbarkeitEintrag[], heute: string): VerfuegbarkeitEintrag[] {
  const bis = shiftIsoDate(heute, VERFUEGBARKEIT_HORIZONT_TAGE);
  const alt = normalisiereVerfuegbarkeit(liste).filter((e) => !neu.some((n) => n.datum === e.datum));
  return normalisiereVerfuegbarkeit([...alt, ...neu])
    .filter((e) => e.datum >= heute && e.datum <= bis)
    .slice(0, VERFUEGBARKEIT_MAX);
}

export function verfuegbarkeitAm(liste: unknown, datum: string): VerfuegbarkeitEintrag | null {
  return normalisiereVerfuegbarkeit(liste).find((e) => e.datum === datum) ?? null;
}

/** Die abgesagten Fahrtage ab `von` (bis `bis`, wenn gesetzt). */
export function abgesagteFahrtage(liste: unknown, von: string, bis?: string): VerfuegbarkeitEintrag[] {
  return normalisiereVerfuegbarkeit(liste).filter((e) => !e.moeglich && e.datum >= von && (bis == null || e.datum <= bis));
}

/** Wann zuletzt ein noch kommender Fahrtag abgesagt wurde — der Ausloeser der Planpflege. */
export function verfuegbarkeitGeaendertAm(liste: unknown, heute: string): Date | null {
  const zeiten = abgesagteFahrtage(liste, heute)
    .map((e) => Date.parse(e.am))
    .filter((t) => Number.isFinite(t) && t > 0);
  return zeiten.length > 0 ? new Date(Math.max(...zeiten)) : null;
}

/** Der Auftrag am Kontextende des Neuaufbaus — leer ohne Absage im Fenster. */
export function verfuegbarkeitAuftrag(liste: unknown, von: string, bis: string): string {
  const ab = abgesagteFahrtage(liste, von, bis);
  if (ab.length === 0) return "";
  const tage = ab.map((e) => `${kurz(e.datum)}${e.grund ? ` (${e.grund})` : ""}`).join(", ");
  return (
    `\n\nFAHRTAG ABGESAGT (der Athlet hat gesagt, dass es nicht klappt): ${tage}. ` +
    "An diesen Tagen KEIN Fahrtag, kein MX im Titel. Der Reiz kommt als Ersatz mit gleichem Reizcharakter — Intervalle auf dem Rad oder dem Ruder- oder Ski-Ergometer mit Griff- und Haltearbeit — an diesem oder einem anderen Tag der Woche, mit dem Abstand zu den harten Tagen. " +
    "Technik laesst sich nicht ersetzen: sie kommt beim naechsten Fahrtag zuerst."
  );
}

export type FahrtagZeileKurz = { date: string; title: string; outcome?: string | null };

/** Ein Fahrtag an einem abgesagten Tag — fuer Zweitversuch, /plan und Edit-Werkzeug. */
export function fahrtagTrotzAbsage(zeilen: readonly FahrtagZeileKurz[], liste: unknown, ab: string): { datum: string; text: string; athletenText: string }[] {
  const abgesagt = new Map(abgesagteFahrtage(liste, ab).map((e) => [e.datum, e]));
  if (abgesagt.size === 0) return [];
  return zeilen
    .filter((z) => z.outcome !== "ausgefallen" && abgesagt.has(z.date) && istFahrtagTitel(z.title))
    .map((z) => {
      const e = abgesagt.get(z.date)!;
      return {
        datum: z.date,
        text:
          `${kurz(z.date)} «${z.title}»: der Athlet hat den Fahrtag abgesagt${e.grund ? ` (${e.grund})` : ""} — an diesem Tag kein Fahrtag; ` +
          "der Reiz kommt als Ersatz mit gleichem Reizcharakter (Rad- oder Ergometer-Intervalle mit Griffarbeit).",
        athletenText: `Am ${kurz(z.date)} steht noch «${z.title}» im Plan, obwohl du für diesen Tag abgesagt hast.`,
      };
    });
}

/** Die Zeile im Athletenblock (nur MX, nur kommende Tage). */
export function verfuegbarkeitZeile(liste: unknown, heute: string): string | null {
  const kommend = normalisiereVerfuegbarkeit(liste).filter((e) => e.datum >= heute);
  if (kommend.length === 0) return null;
  const teile = kommend.map((e) =>
    e.moeglich ? `${kurz(e.datum)} klappt` : `${kurz(e.datum)} abgesagt${e.grund ? ` (${e.grund})` : ""} — dort kein Fahrtag, der Reiz kommt als Plan B`,
  );
  return `Fahrtage, die der Athlet zu- oder abgesagt hat: ${teile.join("; ")}.`;
}

function mxFixAn(s: TrainingSkeleton, tag: Wochentag) {
  return s.eintraege.filter((e) => e.rolle === "fix" && e.tag === tag && (e.sport === "mx" || istFahrtagTitel(e.hinweis ?? "")));
}

/**
 * Faellt an diesem Datum ein fester MX-Termin des Skeletts aus? Dann das Skelett mit dem Ausfall
 * (gesetztAm bleibt: keine neue Vereinbarung), sonst null. Ein fester Termin einer anderen
 * Sportart am selben Tag bleibt: der Ausfall nennt den Tagesabschnitt des MX-Termins, wenn es
 * einen gibt.
 */
export function mxFixAusfall(s: TrainingSkeleton | null | undefined, datum: string): TrainingSkeleton | null {
  if (!s) return null;
  const tag = weekdayShortZurich(datum) as Wochentag;
  const mx = mxFixAn(s, tag);
  if (mx.length === 0) return null;
  const andereFix = s.eintraege.some((e) => e.rolle === "fix" && e.tag === tag && !mx.includes(e));
  const slot = mx.length === 1 && mx[0].slot ? mx[0].slot : undefined;
  // Ohne Tagesabschnitt traefe der Ausfall alle festen Termine des Tages.
  if (andereFix && !slot) return null;
  if ((s.ausfaelle ?? []).some((a) => a.datum === datum && (a.slot ?? "-") === (slot ?? "-"))) return null;
  return mitAusfall(s, { datum, tag, ...(slot ? { slot } : {}), grund: FAHRTAG_AUSFALL_GRUND });
}

/** Nimmt eine Absage zurueck: der Ausfall, den sie gesetzt hat, faellt weg. Sonst null. */
export function mxFixZurueck(s: TrainingSkeleton | null | undefined, datum: string): TrainingSkeleton | null {
  if (!s?.ausfaelle?.some((a) => a.datum === datum && a.grund === FAHRTAG_AUSFALL_GRUND)) return null;
  return normalisiereSkelett({ ...s, ausfaelle: s.ausfaelle.filter((a) => !(a.datum === datum && a.grund === FAHRTAG_AUSFALL_GRUND)) }) ?? null;
}
