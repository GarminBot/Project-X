/**
 * Zeitbudget einer Cron-Invocation.
 *
 * DAS PROBLEM:
 *
 * Vercel beendet eine Function bei `maxDuration` HART. Das ist kein Fehler, den
 * man fangen kann — kein `catch`, kein `finally`, kein `await` laeuft danach
 * noch. Genau daran ist in diesem Projekt die Plan-Neuerstellung schon dreimal
 * spurlos gescheitert (Sessions 20, 31, 40).
 *
 * Die Pruefung in den Cron-Routen lautete sinngemaess "ist das Budget schon
 * aufgebraucht?" — und liess damit einen Athleten bei 49.9 Sekunden noch
 * STARTEN, obwohl seine Verarbeitung gemessen 13 bis 20 Sekunden dauert. Folge:
 * mitten im Sync abgeschnitten, `markConnectionSynced` nie erreicht, gar keine
 * Antwort an den Aufrufer, und alle noch nicht bearbeiteten Athleten fielen in
 * diesem Tick ersatzlos aus.
 *
 * Mit drei Konten faellt das nicht auf (3 x ~15 s = 45 s; der vierte Durchgang
 * ist der erste, der die Grenze reisst). Beim Test mit zehn Personen waere es
 * der Normalfall.
 *
 * DIE SPANNUNG, die dabei aufgeht:
 *
 * Wer den schlimmsten Fall reserviert, ist sicher — aber langsam. Bei 50 s
 * Budget und 25 s Reserve starten nur noch Durchgaenge innerhalb der ersten
 * 25 s, also zwei statt drei Athleten pro Tick. Fuer zehn Tester waere das
 * SCHLECHTER als der kaputte Zustand vorher.
 *
 * DIE LOESUNG: die Reserve wird gemessen, nicht geraten. Der erste Durchgang
 * eines Laufs benutzt einen vorsichtigen Startwert; danach zaehlt, wie lange
 * die Durchgaenge in DIESEM Lauf tatsaechlich gedauert haben. Ist ein Athlet in
 * 8 Sekunden fertig, reicht die Reserve fuer viele weitere; braucht einer 28
 * Sekunden, wird der naechste korrekt zurueckgestellt.
 *
 * Gerechnet wird mit dem MAXIMUM der bisherigen Durchgaenge, nicht dem Mittel
 * oder dem letzten: ein Athlet ohne verbundene Geraete ist in unter einer
 * Sekunde fertig und wuerde eine Schaetzung sonst so weit druecken, dass der
 * naechste, langsame mitten in der Arbeit abgeschnitten wird.
 *
 * Das setzt voraus, dass die Reihenfolge rotiert — sonst verhungern immer
 * dieselben. Die Cron-Abfragen sortieren dafuer nach dem Zeitpunkt der letzten
 * Bearbeitung (aeltester zuerst), ein gerade bearbeiteter Athlet rutscht damit
 * ans Ende.
 */

/** Sicherheitszuschlag auf die gemessene Dauer. */
const ZUSCHLAG = 1.4;
/** Unter diese Reserve wird nie gegangen, egal wie schnell es gerade lief. */
const MINDEST_RESERVE_MS = 4_000;

export type Zeitbudget = {
  /** VOR jedem Durchgang fragen: reicht die Zeit fuer einen KOMPLETTEN weiteren? */
  reichtNoch: () => boolean;
  /** Einen Durchgang messen. Gibt das Ergebnis der Arbeit unveraendert zurueck. */
  miss: <T>(arbeit: () => Promise<T>) => Promise<T>;
  /** Bisher verbrauchte Zeit in Millisekunden (fuer Protokoll und Diagnose). */
  verbrauchtMs: () => number;
  /** Aktuell angesetzte Reserve — nur fuer die Diagnose-Ausgabe. */
  reserveMs: () => number;
};

/**
 * @param gesamtMs     Sicherheitsabstand zum `maxDuration` der Route (nicht
 *                     maxDuration selbst — es muss Zeit bleiben, um die Antwort
 *                     zu bauen und zu senden).
 * @param startBedarfMs Vorsichtiger Wert fuer den ERSTEN Durchgang, solange
 *                     noch nichts gemessen wurde.
 */
export function starteZeitbudget(gesamtMs: number, startBedarfMs: number): Zeitbudget {
  const start = Date.now();
  let maxGemessen = 0;
  let gemessen = false;

  const reserve = () =>
    gemessen ? Math.max(maxGemessen * ZUSCHLAG, MINDEST_RESERVE_MS) : startBedarfMs;

  return {
    reichtNoch: () => Date.now() - start <= gesamtMs - reserve(),
    reserveMs: () => Math.round(reserve()),
    verbrauchtMs: () => Date.now() - start,
    miss: async <T>(arbeit: () => Promise<T>): Promise<T> => {
      const t0 = Date.now();
      try {
        return await arbeit();
      } finally {
        // Auch ein FEHLGESCHLAGENER Durchgang hat Zeit gekostet — sonst
        // unterschaetzt die Reserve genau dann, wenn es ohnehin klemmt.
        maxGemessen = Math.max(maxGemessen, Date.now() - t0);
        gemessen = true;
      }
    },
  };
}

/**
 * Startwerte fuer den ersten Durchgang, nach Art der Arbeit.
 *
 * An echten Produktionslaeufen gemessen, nicht geraten: ein voller
 * Provider-Sync brauchte 11 Sekunden (Garmin, `last_synced_at` 13:31:21 ->
 * 13:31:32), der anschliessende proaktive Lauf ohne Modellaufruf 2.3 Sekunden.
 * Ein Lauf MIT Modellaufruf (Morgennachricht) wurde mit bis zu 28 Sekunden
 * beobachtet. Aufgerundet — und nur fuer den ersten Durchgang massgeblich,
 * danach zaehlt die Messung.
 */
export const BEDARF_SYNC_MS = 25_000;
export const BEDARF_MODELLNACHRICHT_MS = 32_000;
