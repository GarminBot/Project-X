// Geraete-Kennzahlen QUELLEN-AGNOSTISCH aufloesen — die EINE Aufloesung fuer
// Coach-Kontext, Dashboard, /analytics und Ernaehrungsbedarf.
//
// WARUM ES DIESES MODUL BRAUCHT: "Die Datenbank ist das Zentrum" galt fuer
// Schritte und VO2max nur zur Haelfte. Gespeichert wurde quellen-neutral
// (health_metrics.steps/vo2max, seit Migration 0076 auch aus Apple Health),
// aber die ANZEIGEN hingen am Garmin-Schnappschuss: ohne Garmin blieb die
// Geraete-Karte leer und der Coach kannte keine Schritte, obwohl beides in
// der Datenbank stand. Genau die Fehlerklasse, die schon einmal gemeldet
// wurde ("der Bot kann meine Schritte nicht sehen") — nur diesmal fuer jeden
// Athleten ohne Garmin.
//
// REGEL: Garmins Schnappschuss gewinnt, wenn er von HEUTE ist (er wird alle
// 20 Minuten aktualisiert und ist damit frischer als ein Apple-Push vom
// Morgen). Sonst zaehlt die neueste health_metrics-Zeile mit Wert, und die
// Quelle steht IMMER dabei — ein Apple-Wert darf nie wie ein Garmin-Wert
// aussehen (dieselbe Ehrlichkeitsregel wie in lib/healthMerge.ts).

/** Strukturell statt als Import aus db/schema — testbar ohne Datenbank. */
export type GeraeteZeile = {
  date: string;
  source: string;
  steps: number | null;
  vo2max: number | null;
  herkunft?: Partial<Record<string, { quelle: string }>>;
};

export type GeraeteWert = { wert: number; quelle: string };

/**
 * Schritte des HEUTIGEN Tages. Ein gestriger Zaehler wuerde eine
 * Alltagsaktivitaet behaupten, die heute so nicht stattgefunden hat —
 * deshalb streng auf das Datum, fuer beide Quellen.
 */
export function schritteHeute(
  snapshot: { date?: string | null; steps?: number | null } | null | undefined,
  heute: string,
  healthDays?: GeraeteZeile[] | null,
): GeraeteWert | null {
  if (snapshot?.date === heute && snapshot.steps != null) {
    return { wert: snapshot.steps, quelle: "Garmin" };
  }
  const tag = healthDays?.find((h) => h.date === heute && h.steps != null);
  if (!tag || tag.steps == null) return null;
  return { wert: tag.steps, quelle: tag.herkunft?.steps?.quelle ?? tag.source };
}

export type Vo2Aktuell = GeraeteWert & { datum: string };

/**
 * Neueste VO2max-Schaetzung aus health_metrics (heute fuellt sie ausschliesslich
 * der Apple-Health-Ingest). Garmins VO2max lebt getrennt im Schnappschuss —
 * der Aufrufer entscheidet, ob er diese Zeile ZUSAETZLICH zeigt (nur wenn
 * Garmin selbst keine liefert) oder als einzige.
 */
export function vo2maxAusMetrics(healthDays?: GeraeteZeile[] | null): Vo2Aktuell | null {
  const tag = healthDays?.find((h) => h.vo2max != null);
  if (!tag || tag.vo2max == null) return null;
  return { wert: tag.vo2max, quelle: tag.herkunft?.vo2max?.quelle ?? tag.source, datum: tag.date };
}
