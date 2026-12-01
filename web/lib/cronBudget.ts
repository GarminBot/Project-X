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
/**
 * Was nach dem letzten Durchgang noch passiert: JSON bauen und senden. Mehr
 * nicht — deshalb reicht hier wenig.
 */
const ANTWORT_RESERVE_MS = 3_000;

export type Zeitbudget = {
  /** VOR jedem Durchgang fragen: reicht die Zeit fuer einen KOMPLETTEN weiteren? */
  reichtNoch: () => boolean;
  /** Einen Durchgang messen. Gibt das Ergebnis der Arbeit unveraendert zurueck. */
  miss: <T>(arbeit: () => Promise<T>) => Promise<T>;
  /** Bisher verbrauchte Zeit in Millisekunden (fuer Protokoll und Diagnose). */
  verbrauchtMs: () => number;
  /** Aktuell angesetzte Reserve — nur fuer die Diagnose-Ausgabe. */
  reserveMs: () => number;
  /**
   * Wann Vercel diese Invocation hart abschneidet (ms seit Epoche).
   *
   * Fuer alles, was WAEHREND eines Durchgangs eine eigene Frist braucht — vor
   * allem Modellaufrufe. Ohne diese Uhr gibt fristMs jedem Aufruf seine volle
   * Basisfrist, und die kann laenger sein als das, was von der Invocation noch
   * uebrig ist.
   *
   * Bewusst hier und nicht als zweite Zeitrechnung in jeder Route: sonst
   * koennen die beiden auseinanderlaufen.
   */
  endetUm: () => number;
};

/**
 * @param gesamtMs     Sicherheitsabstand zum `maxDuration` der Route (nicht
 *                     maxDuration selbst — es muss Zeit bleiben, um die Antwort
 *                     zu bauen und zu senden).
 * @param startBedarfMs Vorsichtiger Wert fuer den ERSTEN Durchgang, solange
 *                     noch nichts gemessen wurde.
 */
export function starteZeitbudget(
  gesamtMs: number,
  startBedarfMs: number,
  hartesLimitMs?: number,
  /**
   * Wann die Invocation begann (Date.now()-Zeit). Ohne Angabe: jetzt. Der
   * activity-check gibt den Anfang seines Laufs mit — sonst zaehlten die
   * Vorschritte davor (Mails, Erinnerungen, Essplan) nicht gegen maxDuration
   * (Pruefer-Befund 01.12.2026).
   */
  startMs?: number,
): Zeitbudget {
  const start = startMs ?? Date.now();
  let maxGemessen = 0;
  let gemessen = false;

  // ── WARUM WEITERHIN DAS MAXIMUM, OBWOHL ES PESSIMISTISCH IST ─────────────
  //
  // Der naheliegende Ausweg waere, statt des groessten den ZWEITgroessten
  // gemessenen Durchgang anzusetzen: dann bestimmt ein einzelner Ausreisser
  // nicht den Rest des Ticks. Genau das war der erste Entwurf hier — und ein
  // Test hat ihn widerlegt, bevor er ausgeliefert wurde.
  //
  // Die Folge, nachgemessen an der Dauerfolge 3 s / 21 s / 8 s / 30 s bei
  // einem 60-s-Limit: mit dem Zweitgroessten faellt die Reserve nach dem
  // 21-s-Ausreisser auf 4.2 s, der Lauf startet danach zweimal weiter und
  // endet bei 62 s — also im HARTEN Vercel-Abbruch, der jedes catch und
  // finally umgeht. Mit dem Maximum stoppt derselbe Lauf bei 32 s.
  //
  // Die beiden Fehlerrichtungen sind eben nicht gleich teuer: zu pessimistisch
  // kostet EINEN Athleten EINEN Tick (10 Minuten, in einem sechs Stunden
  // breiten Morgenfenster), zu optimistisch kostet den ganzen Rest des Laufs
  // ohne jede Spur. Solange das so steht, gewinnt das Maximum.
  //
  // ── UND EINE DECKELUNG? NEIN — ABER NICHT AUS DEM ZUERST GENANNTEN GRUND ─
  //
  // Ein Audit hat vorgeschlagen, die Reserve zusaetzlich gegen das Laufbudget
  // zu deckeln (etwa auf die Haelfte), weil ein einziger langsamer Durchgang
  // rechnerisch den Rest des Ticks beenden kann.
  //
  // Der Vorschlag bleibt abgelehnt: tests/cronBudget.test.mjs belegt, dass die
  // Deckelung genau die Starts wieder zulaesst, die der Absatz darueber
  // ausschliesst — Durchgaenge, die ins harte Vercel-Limit laufen.
  //
  // ABER die urspruengliche Gegenmessung war falsch und ist hier korrigiert:
  // gemessen wurden die 5-9 s eines BRIEFING-MODELLAUFRUFS, waehrend diese
  // Schranke gegen einen kompletten SCHLEIFENDURCHGANG rechnet — Sync plus
  // proaktiver Lauf plus bis zu zwei Post-Workout-Aufrufe. Das eigene Repo
  // sagt dazu 13-39 s (siehe den Absatz unten, lib/proactive.ts und
  // app/api/cron/morning-briefing/route.ts). Bei gleicher Durchgangsdauer D
  // passen 4 von 4 Athleten nur bis D <= ~13 s; ab ~17 s sind es 2 von 4.
  //
  // Es geht dabei nichts verloren — vertagte Athleten stehen beim naechsten
  // Tick VORN (aelteste zuerst, siehe getUserIdsForBackgroundWork), und die
  // Morgennachricht hat mehrere unabhaengige Ausloeser.
  //
  // ── BEIDE FOLGERUNGEN VON DAMALS SIND INZWISCHEN ERLEDIGT ────────────────
  //
  // Hier stand: es fehle die MESSBARKEIT (deferred/checked/dauerMs nur im
  // HTTP-Antwortkoerper, den der externe Cron verwirft), und der richtige
  // Hebel bei mehr Konten sei "erst Beobachtbarkeit und dann ggf. Fan-out".
  //
  // Beides ist am 25.08. gebaut worden: die Zahlen landen ueber merkeLauf in
  // system_pulse (lib/heartbeat.ts), und der Fan-out laeuft (lib/fanout.ts,
  // app/api/internal/athlete-tick). Gemessen wurde daraufhin genau der oben
  // gerechnete Fall: "angesehen=2 vertagt=2 dauer=41s" bei vier Athleten,
  // danach "angesehen=4 vertagt=0 dauer=30s bahnen=8".
  //
  // Der Absatz bleibt trotzdem stehen, weil die Rechnung darueber weiter gilt:
  // sie ist die Begruendung dafuer, warum die Reserve NICHT gedeckelt wird —
  // und der sequenzielle Weg ist seit dem Fan-out der Rueckweg (fanoutMax = 1),
  // nicht der Normalfall.
  const reserve = () =>
    gemessen ? Math.max(maxGemessen * ZUSCHLAG, MINDEST_RESERVE_MS) : startBedarfMs;

  return {
    // ── GEGEN DIE ECHTE GRENZE RECHNEN, NICHT GEGEN DEN GEKUERZTEN WERT ────
    //
    // `gesamtMs` liegt bewusst 10-15 s unter `maxDuration` — dieser Abstand
    // war aber doppelt gemoppelt: er sollte Platz fuer die Antwort lassen, und
    // die Reserve tut das ohnehin. Wer `hartesLimitMs` mitgibt, rechnet gegen
    // das echte Limit minus dem, was nach dem letzten Durchgang wirklich noch
    // passiert. Das hebt die Schwelle je Durchgang von gesamtMs/2.4 auf
    // (60_000-3_000)/2.4 = 23.75 s — ohne dass irgendein Modellaufruf eine
    // neue Frist bekaeme oder ein neuer Abbruchpfad entstuende.
    //
    // Die Garantie bleibt dieselbe, nur schaerfer: ein Durchgang endet
    // spaetestens bei `limit - ANTWORT_RESERVE_MS - 0.4*D`, solange die
    // 1.4-fache Schaetzung haelt.
    reichtNoch: () =>
      Date.now() - start + reserve() <= (hartesLimitMs ? hartesLimitMs - ANTWORT_RESERVE_MS : gesamtMs),
    reserveMs: () => Math.round(reserve()),
    endetUm: () => start + (hartesLimitMs ?? gesamtMs),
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

/**
 * So viel Zeit braucht der erste Aufruf eines Morgengrusses.
 *
 * Gemessen vom 25. bis 30.10.2026 (DeepSeek V4.1 Flash, Denken "high"): im
 * Schnitt 17 s, das obere Zehntel ueber 24 s, dazu Spielraum fuer den
 * Ausreisser. Bekommt der Aufruf weniger, bricht er ab — auf Vercels eigenem
 * Takt (activity-check-vercel, 60 s fuer alle Athleten nacheinander) bekam er
 * 16-20 s. Darunter faengt der Gruss deshalb gar nicht erst an
 * (lib/proactive.ts), und die Routen mit Morgengruss muessen mindestens so
 * viel hergeben (tests/tickFristMorgengruss.test.mjs).
 */
export const MORGENGRUSS_FRIST_NOETIG_MS = 35_000;
