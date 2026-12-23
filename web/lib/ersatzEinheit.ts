// Die Einheit, die an die Stelle einer gesperrten tritt: locker statt hart, leichte Kraft statt schwerer.
//
// Rein, ohne Datenbank. Bis zum 23.12.2026 standen beide im Netz des Wochenvertrags
// (lib/wochenvertragNetz.ts); seither brauchen sie auch die Krankheits-Sperre und die
// Baustein-Sperre, die ohne Datenbank pruefbar bleiben sollen.

import type { KraftVerstoss } from "./kraftAbstand";
import type { NormalisierbarerTag } from "./planNormalize";
import { sportFamilie, watchSportHinweis } from "./sportFamilie";

/**
 * Die lockere Einheit an Stelle einer harten, die zu dicht an einem harten Tag lag.
 *
 * Der Text steht im Plan des Athleten: seine Worte, Umlaute, keine Regelnummer. Die
 * Dauer bleibt (eine lange Einheit mit Tempoblöcken bleibt die lange Einheit der
 * Woche, nur ohne die Blöcke), Slot und Startzeit ebenso.
 */
export function lockerStattHart<T extends NormalisierbarerTag>(z: T): T {
  const familie = sportFamilie(z.title, watchSportHinweis(z.watchSport));
  const titel =
    familie === "lauf" ? "Lockerer Dauerlauf" : familie === "rad" ? "Lockere Ausfahrt" : familie === "schwimmen" ? "Lockeres Schwimmen" : familie === "ski" ? "Lockere Langlauf-Einheit" : "Lockere Einheit";
  return {
    ...z,
    title: titel,
    // Nur die Ausfuehrung (lib/nurAusfuehrung.ts): warum die harte Einheit weicht, steht
    // nicht in der Beschreibung — sie wuerde nach der naechsten Verschiebung nicht mehr stimmen.
    detail: `Locker im Grundlagenbereich, gleichmässig und ohne Tempoanteile.`,
    sessionTyp: "z1z2",
    arbeitMin: null,
  };
}

/** Der Titel der leichten Krafteinheit — "leicht" darin sagt dem Code die Stufe. */
export const LEICHTE_KRAFT_TITEL = "Kraft leicht: Beine moderat, Rumpf und Stabilität";

/** So lange dauert die leichte Krafteinheit hoechstens, die an Stelle einer schweren tritt. */
export const LEICHTE_KRAFT_MAX_MIN = 40;

/**
 * Die leichte Krafteinheit an Stelle einer schweren, die zu dicht vor einer harten
 * Einheit, am Folgetag einer schweren oder zu oft in der Woche lag.
 *
 * Sie bleibt eine Krafteinheit (Typ "kraft") MIT Beinarbeit, nur moderat: sonst haette
 * eine Woche mit ihrer einzigen schweren Einheit danach Rumpf und Mobilitaet, und der
 * Wochenvertrag zaehlte sie trotzdem als Kraft (Pruefer-Befund 16.11.2026). Die Regel
 * meint schwere Lasten ab 80 %; zehn bis zwoelf Wiederholungen mit Reserve gehoeren
 * nicht dazu. Ihr Titel nennt sie leicht: daran liest der Code die Stufe
 * (lib/kraftAbstand.ts). Der Text steht im Plan des Athleten: seine Worte, Umlaute,
 * keine Regelnummer.
 */
export function leichteKraftStatt<T extends NormalisierbarerTag>(z: T, v: Pick<KraftVerstoss, "art">): T {
  // Die Nordic Hamstring Curls (Verletzungsschutz der Sprint- und Pivot-Sportarten) sind keine schwere
  // Beinkraft und bleiben, wo sie standen — ausser am Tag vor einer harten Einheit: dort braeuchte der
  // Muskelkater der Oberschenkelrueckseite die frischen Beine (Entscheid 16.11.2026). /plan sagt dann,
  // dass sie in der Woche fehlen.
  const nordic = v.art !== "vorReiz" && /nordic|hamstring/i.test(`${z.title} ${z.detail ?? ""}`);
  return {
    ...z,
    title: LEICHTE_KRAFT_TITEL,
    detail:
      `Moderate Kraft statt schwerer Lasten, ohne Sprünge: Kniebeuge oder Beinpresse und Ausfallschritte, 2–3 Sätze zu 10–12 Wiederholungen mit mittlerem Gewicht (drei Wiederholungen bleiben übrig), ` +
      `dazu Rumpf (Unterarmstütz, Seitstütz, Dead Bug) und Mobilität für Hüfte und Sprunggelenk.` +
      (nordic ? ` Dazu die Nordic Hamstring Curls wie geplant.` : ""),
    sessionTyp: "kraft",
    durationMin: typeof z.durationMin === "number" ? Math.min(z.durationMin, LEICHTE_KRAFT_MAX_MIN) : z.durationMin,
    arbeitMin: null,
  };
}
