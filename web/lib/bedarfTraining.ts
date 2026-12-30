// Das Training EINES Tages, so wie es in den Energiebedarf eingeht — eine
// Aufloesung fuer den gerechneten Bedarf, den Klartext an das Modell und den
// Fingerabdruck, an dem die Neuberechnung haengt (lib/nutritionStore.ts).
//
// ── ZWEI FEHLER, DIE HIER AUFGELOEST WERDEN ────────────────────────────────
//
// 1. DIESELBE EINHEIT ZWEIMAL. tdeeFuerHeute nahm die rohen Zeilen des Tages.
//    Laedt Garmin zu Strava hoch, liegt jede Einheit zweimal in der Tabelle —
//    mit derselben Kalorienzahl, weil Strava sie aus Garmins Datei liest.
//    Coach-Kontext (lib/coach.ts) und Data Engine (lib/engines/state.ts)
//    fuehren seit Langem zusammen, der Bedarf nicht. Nachgerechnet mit den
//    echten Funktionen an Fynns Konto (29.09.2026): an 13 von 30 Tagen lag der
//    Bedarf 128-850 kcal zu hoch, am Longrun-Tag 4'079 statt 3'229 kcal, am
//    30.08. um 2'011 kcal. Betroffen waren fuenf Konten.
//
// 2. DER PLAN FIEL NACH DER ERSTEN EINHEIT GANZ WEG. "Steht fuer heute schon
//    eine Aktivitaet, gilt der Plan als erledigt" — am Doppeltag (Lauf mittags,
//    Fussballtraining abends) fehlte das Abendtraining, sobald der Lauf
//    synchronisiert war. Welche geplante Einheit erledigt ist, entscheidet
//    jetzt dieselbe Zuordnung wie der Soll-Ist-Abgleich auf dem Dashboard
//    (comparePlanToActual: Sportart zuerst, am Doppeltag die Startzeit). Fuer
//    heute heisst "ausgefallen" dort nur "steht noch aus".
//
// Rein und ohne Datenbank: der Aufrufer laedt, hier wird nur entschieden.

import { groupLikelyDuplicateActivities, mergeDuplicateActivities, type LoggedActivity } from "./analyticsShaping";
import { istGolf } from "./lastfrei";
import { dauerAusText } from "./nutritionRules";
import { comparePlanToActual, REST_TITLE, stundeAus } from "./plan";
import type { PlanDay } from "./planner";
import { nurDrumherum } from "./renntagAufzeichnung";
import { DEFAULT_SOURCE_PRIORITY, MANUAL_SOURCE, mitManuell, sortiereNachQuelle } from "./sourcePriority";
import { geschaetzteSchritte, kcalOhneGrundumsatz, type TdeeEinheit } from "./tdee";

/** Was eine Aktivitaetszeile hier mitbringen muss — getActivities liefert es. */
export type BedarfAktivitaet = LoggedActivity & {
  calories?: number | null;
  startedAt?: string | null;
};

/** Was eine geplante Einheit hier mitbringen muss — ladePlanSicht liefert es. */
export type BedarfPlanEinheit = Pick<PlanDay, "date" | "day" | "title" | "detail"> &
  Partial<Pick<PlanDay, "slot" | "durationMin" | "watchSport" | "sessionTyp">>;

export type TrainingFuerBedarf<A extends BedarfAktivitaet = BedarfAktivitaet> = {
  /** Absolviert — EINE Zeile je realer Einheit, zusammengefuehrt wie im Coach-Kontext. */
  erledigt: A[];
  /** Alle geplanten Einheiten des Tages ohne Ruhetage. */
  geplant: BedarfPlanEinheit[];
  /** Davon noch nicht absolviert. */
  offen: BedarfPlanEinheit[];
  /** Die Eingabe fuer berechneTdee: erledigte plus offene Einheiten mit Dauer. */
  einheiten: TdeeEinheit[];
  /** Offene Einheiten ohne erkennbare Dauer — fallen aus der Rechnung und muessen genannt werden. */
  ohneDauer: string[];
};

function zahlAusDetail(detail: unknown, feld: "kalorien" | "trittfrequenz"): number | null {
  if (detail == null || typeof detail !== "object") return null;
  const wert = (detail as Record<string, unknown>)[feld];
  return typeof wert === "number" && Number.isFinite(wert) ? wert : null;
}

/** Die gemessene Kalorienzahl einer Zeile: die Spalte zuerst, das Garmin-jsonb als Rueckfall (siehe lib/tdee.ts). */
function gemesseneKcal(a: BedarfAktivitaet): number | null {
  const kcal = a.calories ?? zahlAusDetail(a.garminDetail, "kalorien");
  return kcal != null && kcal > 0 ? kcal : null;
}

function istRuhe(u: BedarfPlanEinheit): boolean {
  // Dieselbe Regel wie das Dashboard (app/page.tsx, REST_TITLE aus lib/plan.ts).
  return u.durationMin === 0 || REST_TITLE.test(u.title);
}

export function trainingFuerBedarf<A extends BedarfAktivitaet>(p: {
  datum: string;
  aktivitaeten: A[];
  plan: BedarfPlanEinheit[];
  /** Die Quellen-Reihenfolge des Athleten (profile.sourcePriority). */
  quellenReihenfolge?: string[] | null;
}): TrainingFuerBedarf<A> {
  const reihenfolge = p.quellenReihenfolge ?? undefined;
  const amTag = p.aktivitaeten.filter((a) => a.date === p.datum && a.durationMin > 0);

  // ── Absolviert: eine Einheit je Training, nicht je Quelle ────────────────
  //
  // Je Gruppe zusammengefuehrt, damit zu jeder Einheit bekannt bleibt, welche
  // Quellen sie geliefert haben. Eine Gruppe ergibt beim erneuten Gruppieren
  // wieder genau eine Gruppe (dieselben Zeilen, dieselbe Reihenfolge) — es ist
  // also dieselbe Zusammenfuehrung wie im Coach-Kontext, nur Gruppe fuer Gruppe.
  const gruppen = groupLikelyDuplicateActivities(amTag);
  const erledigt: A[] = [];
  const einheiten: TdeeEinheit[] = [];
  const kette = mitManuell(reihenfolge ?? DEFAULT_SOURCE_PRIORITY);
  for (const g of gruppen) {
    const einheit = mergeDuplicateActivities(g.activities, reihenfolge)[0];
    if (!einheit) continue;
    erledigt.push(einheit);
    // Die Kalorien aus DERSELBEN Zeile wie ihre Quelle: ob der Grundumsatz
    // schon draussen ist, haengt an der Quelle (Apple meldet aktive, Garmin
    // und Strava Gesamtkalorien) — die Zahl der einen mit der Regel der
    // anderen zu lesen, waere der naechste stille Fehler.
    const mitKcal = sortiereNachQuelle(g.activities, (a) => a.source, kette).find((a) => gemesseneKcal(a) != null);
    // Im Tageszaehler der Uhr steckt die Einheit nur, wenn ein Geraet sie
    // aufgezeichnet hat. Von Hand Nachgetragenes lief meist ohne Uhr.
    const vomGeraet = g.activities.some((a) => a.source !== MANUAL_SOURCE);
    einheiten.push({
      titel: einheit.title,
      minuten: einheit.durationMin,
      typ: einheit.type,
      paceMinProKm: einheit.avgPaceMinPerKm,
      distanzKm: einheit.distanceKm,
      gemesseneKcal: mitKcal ? gemesseneKcal(mitKcal) : null,
      kcalOhneGrundumsatz: mitKcal ? kcalOhneGrundumsatz(mitKcal.source) : false,
      schritteImZaehler: vomGeraet
        ? geschaetzteSchritte({
            titel: einheit.title,
            typ: einheit.type,
            minuten: einheit.durationMin,
            kadenz: zahlAusDetail(einheit.garminDetail, "trittfrequenz"),
          })
        : 0,
    });
  }

  // ── Geplant, und davon noch offen ────────────────────────────────────────
  const geplant = p.plan.filter((u) => u.date === p.datum && !istRuhe(u));
  const planFuerAbgleich = geplant.map((u) => ({
    date: u.date,
    day: u.day,
    title: u.title,
    slot: u.slot ?? null,
    outcome: null,
    watchSport: u.watchSport ?? null,
    sessionTyp: u.sessionTyp ?? null,
  }));
  const zumAbgleich = (a: A) => ({
    date: a.date,
    title: a.title,
    distanceKm: a.distanceKm,
    durationMin: a.durationMin,
    startZeit: a.startedAt ?? null,
    type: a.type,
  });
  const sollIst = geplant.length > 0 ? comparePlanToActual(planFuerAbgleich, erledigt.map(zumAbgleich)) : [];
  // "teilweise" heisst: zwei gleichartige Einheiten, weniger Aufzeichnungen,
  // und ohne Startzeit unklar welche. Als erledigt gezaehlt wie in
  // getHeuteErledigt — im Zweifel lieber etwas weniger Bedarf als eine
  // Einheit doppelt.
  let offen = geplant.filter((_, i) => sollIst[i]?.outcome === "ausgefallen");

  // ERSATZ STATT ZUSATZ. Eine Radfahrt statt des geplanten Laufs erfuellt den
  // Lauf nicht (andere Sportart) — ohne diese Regel zaehlten beide, und genau
  // das war vorher ausgeschlossen, weil der Plan ganz wegfiel. Eine Aktivitaet,
  // die KEINE geplante Einheit erfuellt, ersetzt deshalb eine offene: die in
  // derselben Tageshaelfte, sonst eine ohne Tageshaelfte. Eine offene Einheit
  // mit ANDERER Tageshaelfte bleibt stehen — die Radfahrt am Morgen streicht
  // das Fussballtraining am Abend nicht.
  if (offen.length > 0) {
    for (const a of erledigt) {
      // Das Einlaufen ersetzt das Rennen nicht, es gehoert dazu (R-155). Und eine Runde Golf
      // ersetzt keine Einheit (R-161): der Lauf am Abend steht noch an.
      if (istGolf(a) || geplant.some((u) => nurDrumherum(u, a))) continue;
      const urteil = comparePlanToActual(planFuerAbgleich, [zumAbgleich(a)]);
      if (urteil.some((u) => u.outcome === "gemacht" || u.outcome === "teilweise")) continue;
      const stunde = stundeAus(a.startedAt ?? null);
      const haelfte = stunde == null ? null : stunde < 12 ? "am" : "pm";
      let idx = haelfte == null ? -1 : offen.findIndex((u) => u.slot === haelfte);
      if (idx < 0) idx = offen.findIndex((u) => !u.slot || u.slot === "ganztags");
      if (idx >= 0) offen = offen.filter((_, i) => i !== idx);
      if (offen.length === 0) break;
    }
  }

  const ohneDauer: string[] = [];
  for (const u of offen) {
    // Der gespeicherte Wert zuerst — er ist die Angabe des Plans, nicht eine
    // Rueckuebersetzung aus dessen Prosa. dauerAusText bleibt der Rueckfall
    // und ist bewusst streng ("6x800m" waere sonst 800 Minuten).
    const minuten = u.durationMin ?? dauerAusText(u.title, u.detail);
    if (minuten) einheiten.push({ titel: u.title, minuten, typ: u.watchSport ?? null });
    else ohneDauer.push(u.title);
  }

  return { erledigt, geplant, offen, einheiten, ohneDauer };
}

/** Die offenen Einheiten als ein Satz — im Stil von einheitenText (lib/planner.ts). */
export function offenText(offen: BedarfPlanEinheit[]): string | null {
  if (offen.length === 0) return null;
  if (offen.length === 1) return `${offen[0].title} — ${offen[0].detail}`;
  return offen
    .map((u) => `${u.slot === "am" ? "morgens" : u.slot === "pm" ? "abends" : "zusätzlich"}: ${u.title} — ${u.detail}`)
    .join(" | ");
}
