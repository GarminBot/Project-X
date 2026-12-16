// Was das Widget der Sync-App zeigt (ios-sync/widgets/, seit 16.12.2026):
// die Einheiten der naechsten Tage und den naechsten Wettkampf.
//
// ── DERSELBE PLAN WIE UEBERALL ──────────────────────────────────────────────
//
// Der Plan kommt aus ladePlanSicht (der Aufrufer reicht die Sicht herein),
// der Text jeder Einheit aus einheitTeile in lib/planRender.ts — dieselben
// Fakten wie /woche im Messenger, nur in Teilen, weil das Widget sie selbst
// anordnet. Wettkaempfe kommen aus `races`, nie aus einer Kopie.
//
// Keine Begruendung, kein Aufbau, kein `detail`: auf ein Widget passen Titel,
// Zeit und Kennzahlen. Wer mehr will, tippt und landet in der App.
//
// ── DAS FORMAT IST EIN VERTRAG MIT DER APP ─────────────────────────────────
//
// ios-sync/src/widgetDaten.ts liest genau diese Form (Format "w1"), ohne
// Import ueber die Ordnergrenze — wie wire.ts beim Sync. Ein Feld umbenennen
// heisst: die App liest es nicht mehr, und gebaut wird sie nur alle paar
// Wochen. Neue Felder sind frei, alte bleiben.
//
// Rein: keine Datenbank, kein Netz — pruefbar in tests/widgetDaten.test.mjs.

import { einheitTeile, type EinheitTeile, type PlanNachrichtEingabe } from "./planRender";
import { shiftIsoDate, weekdayShortZurich } from "./time";

export const WIDGET_FORMAT = "w1";

/**
 * Wie viele Tage ab heute mitgehen. Die App legt fuer jeden Tag einen Eintrag
 * in die Zeitleiste des Widgets; laeuft die App eine Woche lang nicht (kein
 * Sync, kein Oeffnen), zeigt das Widget trotzdem jeden Tag den richtigen Tag.
 * Mehr als die Plansicht hat (genau bis Sonntag, dann die Vorschau-Woche),
 * gibt es nicht — leere Tage am Ende sagen "nichts geplant".
 */
export const WIDGET_TAGE = 10;

export type WidgetEinheit = EinheitTeile & {
  /** Session-Typ (z1z2, schwelle, hit, kraft, wettkampf, ruhe, fix) — fuer das Symbol. */
  typ: string | null;
  /** Sportart der Uhr-Struktur (running, cycling, strength …) — fuer das Symbol. */
  sport: string | null;
};

export type WidgetTag = {
  /** "2026-12-16" — Kalendertag in Zuerich, wie der ganze Plan. */
  datum: string;
  /** "Mi" */
  tag: string;
  einheiten: WidgetEinheit[];
};

export type WidgetRennen = {
  name: string;
  datum: string;
  /** "A", "B" oder "C" */
  prio: string;
  sport: string | null;
};

export type WidgetAntwort = {
  ok: true;
  format: typeof WIDGET_FORMAT;
  /** Der Tag, ab dem `tage` zaehlt. */
  heute: string;
  /** Wann der Server die Antwort gebaut hat (ISO). */
  erzeugtAm: string;
  tage: WidgetTag[];
  /** Der naechste Wettkampf ab heute — kein Trainingslager, kein Pflichttermin. */
  rennen: WidgetRennen | null;
};

type PlanTagEingabe = PlanNachrichtEingabe & { watchSport?: string | null };

type RennenEingabe = {
  name: string;
  date: string;
  priority: string;
  sport?: string | null;
  kind?: string | null;
  cancelledAt?: Date | null;
};

/** Was kein Wettkampf ist, obwohl es in `races` steht (Rennserien filtert getRaces schon). */
const KEIN_WETTKAMPF = new Set(["trainingslager", "pflichttermin", "rennserie"]);

/**
 * Der naechste Wettkampf ab heute. Am selben Tag gewinnt die hoehere
 * Prioritaet — ein A-Rennen steht vor dem Testlauf davor.
 */
export function naechstesRennen(races: RennenEingabe[], heute: string): WidgetRennen | null {
  const r = races
    .filter((x) => x.date >= heute && !x.cancelledAt && !KEIN_WETTKAMPF.has(x.kind ?? "wettkampf"))
    .sort((a, b) => a.date.localeCompare(b.date) || a.priority.localeCompare(b.priority))[0];
  return r ? { name: r.name, datum: r.date, prio: r.priority, sport: r.sport ?? null } : null;
}

export function widgetAntwortAus(e: {
  /** `sicht.tage` aus ladePlanSicht. */
  tage: PlanTagEingabe[];
  races: RennenEingabe[];
  heute: string;
  jetzt: Date;
}): WidgetAntwort {
  const tage: WidgetTag[] = [];
  for (let i = 0; i < WIDGET_TAGE; i++) {
    const datum = shiftIsoDate(e.heute, i);
    const einheiten = e.tage
      .filter((t) => t.date === datum)
      .map((t) => ({ ...einheitTeile(t), typ: t.sessionTyp ?? null, sport: t.watchSport ?? null }));
    tage.push({ datum, tag: weekdayShortZurich(datum), einheiten });
  }
  return {
    ok: true,
    format: WIDGET_FORMAT,
    heute: e.heute,
    erzeugtAm: e.jetzt.toISOString(),
    tage,
    rennen: naechstesRennen(e.races, e.heute),
  };
}
