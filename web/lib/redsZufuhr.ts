// Die Zufuhr-Reihe fuer das Energieverfuegbarkeits-Screening (Abschnitt 6.1).
//
// ── WOZU DIESES MODUL ──────────────────────────────────────────────────────
//
// lib/reds.ts rechnet vier Signale, eines davon ist "geloggte Zufuhr unter
// Bedarf". Es braucht dafuer pro Tag zwei Zahlen: was gegessen wurde und was
// an DIESEM Tag noetig gewesen waere. Beides existierte, war aber nirgends
// zusammengefuehrt — lib/coach.ts uebergab `tage: []` mit der Notiz, das sei
// ein eigener Schritt. Die Domaene "energie" war damit blind: das Signal
// konnte NIE beurteilbar werden.
//
// Das ist der Grund, warum dieser Schritt VOR den zyklusbasierten Signalen
// kommt (RF-08). Ohne ihn waere bei einer Athletin die Menstruationsfunktion
// das einzige Signal der Domaene, das ueberhaupt feuern kann — sie liefe also
// systematisch schneller in den REDs-Verdachtsweg als ein Mann, ohne dass die
// Energiezufuhr je geprueft wurde. Genau die Ueberanschuldigung, die
// lib/reds.ts an anderer Stelle ausdruecklich vermeiden will.
//
// ── WARUM EIN EIGENES MODUL ────────────────────────────────────────────────
//
// Rein und ohne Datenbank, damit es sich ohne laufenden Server pruefen laesst.
// buildAthleteContext ist ohnehin die groesste Funktion des Projekts; ein
// weiterer Inline-Block dort waere nur ueber einen kompletten Kontext-Aufbau
// testbar.

import { wirksameTagesMahlzeiten } from "./mahlzeitenBilanz";
import { berechneTdee, kcalOhneGrundumsatz, type FettfreieMasse, type TdeeEinheit } from "./tdee";
import { zurichDayKey } from "./time";
import type { RedsTag } from "./reds";

/** Das Minimum, das eine Mahlzeitenzeile hier mitbringen muss. */
export type ZufuhrMahlzeit = {
  createdAt: Date | string;
  calories: number;
  source?: string | null;
  /** Erkennt eine Tagesbilanz auch bei unbekanntem App-Namen (lib/mahlzeitenBilanz.ts). */
  dish?: string | null;
};

/** Das Minimum einer Trainingseinheit — dieselben Felder, die der TDEE liest. */
export type ZufuhrEinheit = {
  date: string;
  title?: string | null;
  type?: string | null;
  durationMin: number;
  distanceKm?: number | null;
  avgPaceMinPerKm?: number | null;
  /**
   * Gemessene Kalorien aus der Spalte activities.calories — quellen-agnostisch
   * (Strava ueber den Detailabruf, Garmin gespiegelt aus dem jsonb). Schlaegt
   * die MET-Schaetzung (siehe lib/tdee.ts) und hat Vorrang vor garminDetail.
   */
  kalorien?: number | null;
  /** Rueckfall fuer Zeilen von vor Migration 0091 — dort steht der Wert nur im jsonb. */
  garminDetail?: { kalorien?: number } | null;
  /** Quelle der Zeile — entscheidet, ob `kalorien` aktive oder Gesamtkalorien sind (lib/tdee.ts). */
  source?: string | null;
};

export type ZufuhrKoerper = {
  gewichtKg: number | null;
  groesseCm: number | null;
  geburtsjahr: number | null;
  geschlecht: string | null;
  /** Aus einer frischen Koerperfettmessung (lib/tdee.ts) — derselbe Grundumsatz wie auf /ernaehrung. */
  fettfreieMasse?: FettfreieMasse | null;
};

/**
 * Tagesschluessel in Europe/Zurich.
 *
 * Bewusst dieselbe Zonenwahl wie getMealsForDay und lib/nutritionStore.ts.
 * Die Zeitzone des Athleten waere richtiger, aber sie ist im ganzen Projekt
 * bisher nur fuer den Coach-Blick und die Morgennachricht umgesetzt (siehe
 * CLAUDE.md) — hier eine zweite Konvention einzufuehren hiesse, dass die
 * Tagessumme auf /ernaehrung und die im Screening auseinanderlaufen koennen.
 */
function tagVon(m: ZufuhrMahlzeit): string {
  return zurichDayKey(m.createdAt instanceof Date ? m.createdAt : new Date(m.createdAt));
}

/**
 * Baut die Reihe, die signalZufuhr erwartet — neueste zuerst.
 *
 * @param tage       ISO-Daten, neueste zuerst. Bestimmt Laenge und Reihenfolge.
 * @param mahlzeiten Alle Zeilen des Fensters, beliebige Reihenfolge.
 * @param einheiten  Absolvierte Einheiten des Fensters.
 * @param koerper    Fuer den Grundumsatz. Fehlt etwas, bleibt der Bedarf null.
 * @param schritteProTag Optional, praezisiert den Alltagsanteil.
 */
export function baueZufuhrTage(p: {
  tage: string[];
  mahlzeiten: ZufuhrMahlzeit[];
  einheiten: ZufuhrEinheit[];
  koerper: ZufuhrKoerper;
  schritteProTag?: Map<string, number | null>;
  /** Gemessene aktive Kalorien je Tag (health_metrics.active_kcal) — ersetzt fuer abgeschlossene Tage beide Schaetzungen (lib/tdee.ts). */
  aktivKcalProTag?: Map<string, number | null>;
}): RedsTag[] {
  const proTag = new Map<string, ZufuhrMahlzeit[]>();
  for (const m of p.mahlzeiten) {
    const k = tagVon(m);
    const liste = proTag.get(k);
    if (liste) liste.push(m);
    else proTag.set(k, [m]);
  }

  const einheitenProTag = new Map<string, TdeeEinheit[]>();
  for (const a of p.einheiten) {
    if (!(a.durationMin > 0)) continue;
    const liste = einheitenProTag.get(a.date) ?? [];
    liste.push({
      titel: a.title ?? a.type ?? "Training",
      minuten: a.durationMin,
      typ: a.type ?? null,
      paceMinProKm: a.avgPaceMinPerKm ?? null,
      distanzKm: a.distanceKm ?? null,
      // Gemessen schlaegt geschaetzt — hier besonders wichtig, weil eine zu
      // hohe Bedarfszahl das RED-S-Screening in die falsche Richtung zieht.
      gemesseneKcal: a.kalorien ?? a.garminDetail?.kalorien ?? null,
      kcalOhneGrundumsatz: kcalOhneGrundumsatz(a.source),
    });
    einheitenProTag.set(a.date, liste);
  }

  return p.tage.map((datum) => {
    const desTages = proTag.get(datum) ?? [];
    // Dieselbe Aufloesung wie /ernaehrung und der Coach-Kontext: liegt eine
    // externe Tagesbilanz vor und ist sie plausibel vollstaendig, ersetzt sie
    // die Einzeleintraege. Sonst zaehlen die Einzeleintraege.
    const aufloesung = wirksameTagesMahlzeiten(desTages);
    const zufuhrKcal = desTages.length === 0 ? null : aufloesung.wirksam.reduce((s, m) => s + (m.calories ?? 0), 0);

    const tdee = berechneTdee({
      gewichtKg: p.koerper.gewichtKg,
      groesseCm: p.koerper.groesseCm,
      geburtsjahr: p.koerper.geburtsjahr,
      geschlecht: p.koerper.geschlecht,
      fettfreieMasse: p.koerper.fettfreieMasse ?? null,
      schritte: p.schritteProTag?.get(datum) ?? null,
      // Nur fuer abgeschlossene Tage: tage[0] ist der laufende, dessen Ring
      // ist zum Rechenzeitpunkt nie fertig gezaehlt.
      aktivKcalTag: datum === p.tage[0] ? null : (p.aktivKcalProTag?.get(datum) ?? null),
      einheiten: einheitenProTag.get(datum) ?? [],
    });
    // berechneTdee liefert bei fehlenden Koerperdaten eine Variante ohne kcal.
    const rechenbar = "kcal" in tdee && typeof tdee.kcal === "number";

    return {
      date: datum,
      zufuhrKcal,
      bedarfUntergrenzeKcal: rechenbar ? tdee.von : null,
      bedarfMitteKcal: rechenbar ? tdee.kcal : null,
      // Eine Cronometer-Zeile ist die Tagessumme zum Zeitpunkt des letzten
      // iPhone-Exports, nicht zum Tagesende.
      externeTagesbilanz: aufloesung.bilanzGilt,
      // BEWUSST NICHT GESETZT.
      //
      // Der Beleg dafuer laege in connections.meta.letzteEingaenge
      // (getAppleHealthSpur) — eine weitere Abfrage bei JEDER Chat-Nachricht,
      // fuer einen Fall, den heute kein Konto hat. Ohne den Beleg zaehlt
      // zaehleDefizit den Tag als UNVOLLSTAENDIG statt als Defizit, also in
      // die vorsichtige Richtung: ein Cronometer-Tag kann niemanden
      // beschuldigen, er faellt nur aus der Bewertung.
      //
      // Nachzuruesten, sobald ein Athlet Cronometer nutzt: den Zeitstempel
      // aus der Spur durchreichen und hier vergleichen.
      exportNachTagesende: undefined,
    };
  });
}
