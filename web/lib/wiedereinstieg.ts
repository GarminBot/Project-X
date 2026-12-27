// Der Wiedereinstieg nach einer Trainingspause — gerechnet, mit Anfang und Ende.
//
// ── WARUM ES DAS GIBT ───────────────────────────────────────────────────────
// Audit vom 10.11.2026 (Erich): "Wiedereinstieg" war ein Wort im Gedaechtnis,
// kein Zustand. Gerechnet wurde nur `pauseTage >= 14` — wahr genau bis zur
// ersten Einheit nach der Pause, danach nichts mehr. Den Rest fuellte das Modell
// aus dem Gedaechtnis: ein Eintrag vom 10.08. ("Wiedereinstieg") und einer vom
// 18.08. ("naechste 8 Wochen") begruendeten am 10.11. noch, warum es nur einen
// Qualitaetsreiz pro Woche gab — bei einem Athleten ohne eine einzige Pause von
// 14 Tagen seit Mai. Das Wort stand dazu an drei Stellen im Code als angebotene
// Entschuldigung. Ein Zustand mit Ende gehoert nicht in ein Gedaechtnis ohne
// Verfall.
//
// ── WAS HIER STEHT ──────────────────────────────────────────────────────────
// Reine Rechnung aus den Trainingstagen, importfrei bis auf lib/time.ts und die
// Wochenzahl der Kraftphase. Die drei Zahlen kommen aus Abschnitt 11 der
// Trainingsgrundlagen, nicht aus dem Bauch:
//   - Pause:        ab 14 Tagen ohne Einheit ("ab ca. 2 Wochen Pause messbar")
//   - Intensitaet:  nach 14 Tagen wieder ("erst nach 1-2 Wochen")
//   - Ende:         nach 6 Wochen. Start bei rund 60 % des Umfangs vor der Pause,
//                   +10 % je Woche: 0.6 x 1.1^6 = 1.06 — in der sechsten Woche ist
//                   der Ausgangsumfang wieder erreicht.
// Eine neue Pause von 14 Tagen beginnt den Wiedereinstieg neu.
//
// Der Block steht IMMER im Kontext, auch wenn nichts laeuft: nur so hat der
// Coach eine feste Groesse, gegen die ein altes Etikett im Gedaechtnis verliert.
//
// ── WAS DIE DATEN NICHT WISSEN ──────────────────────────────────────────────
// Ein Konto mit drei Wochen Verlauf: ob die erste aufgezeichnete Einheit die
// erste nach zwei Jahren Pause war, steht nirgends. Dann heisst es "nicht zu
// rechnen" (`datenKurz`), und was der Athlet dazu sagt, gilt — sonst haette der
// Block seinem "Wiedereinsteiger nach zwei Jahren" widersprochen (Pruefer-Befund
// 11.11.2026). Gezaehlt wird jede aufgezeichnete Einheit, wie schon vorher beim
// Gate: wer taeglich spazieren geht und das aufzeichnet, hat fuer diese Rechnung
// keine Pause.

import { ANATOMISCH_WOCHEN } from "./kraftphase";
import { shiftIsoDate, weekdayShortZurich } from "./time";

/** Ab dieser Pause gilt der Wiedereinstieg (Abschnitt 11). */
export const WIEDEREINSTIEG_PAUSE_TAGE = 14;
/** So lange bleibt die Intensitaet draussen (11.3: "erst nach 1-2 Wochen"). */
export const OHNE_INTENSITAET_TAGE = 14;
/** Nach so vielen Wochen ist der Ausgangsumfang wieder erreicht (60 % Start, +10 % je Woche). */
export const WIEDEREINSTIEG_WOCHEN = 6;
/**
 * So weit muessen die Daten zurueckreichen, damit "keine Pause" eine Aussage ist: ein
 * Wiedereinstieg, der noch laufen koennte, begann hoechstens sechs Wochen zurueck —
 * und davor lagen mindestens 14 Tage Pause.
 */
export const DATEN_MIN_TAGE = WIEDEREINSTIEG_WOCHEN * 7 + WIEDEREINSTIEG_PAUSE_TAGE;

export type Wiedereinstieg = {
  /**
   * "pause"   seit mindestens 14 Tagen keine Einheit — mit der naechsten beginnt er
   * "laeuft"  die erste Einheit nach der Pause liegt hoechstens sechs Wochen zurueck
   * "keiner"  alles andere — siehe `datenKurz`
   */
  lage: "keiner" | "pause" | "laeuft";
  /**
   * Nur bei "keiner": die Daten reichen nicht weit genug zurueck, um eine Pause
   * auszuschliessen. Dann ist "keiner" keine Aussage, und niemand widerspricht damit
   * dem Athleten.
   */
  datenKurz: boolean;
  /** pause: Tag der letzten Einheit. laeuft: erste Einheit nach der Pause. keiner: null. */
  seit: string | null;
  /** Laenge der Pause in Tagen (pause: bis heute; laeuft: die Pause davor). */
  pauseTage: number | null;
  /** laeuft: 1 bis WIEDEREINSTIEG_WOCHEN. */
  woche: number | null;
  /** laeuft: letzter Tag des Wiedereinstiegs. */
  ende: string | null;
  /** Letzter Tag OHNE Intensitaet — null, wenn sie wieder dran ist oder nichts laeuft. */
  ohneIntensitaetBis: string | null;
  /** keiner: seit wann ohne Pause von 14 Tagen trainiert wird, soweit die Daten reichen. */
  durchgehendSeit: string | null;
  /** keiner: der juengste abgeschlossene Wiedereinstieg in den Daten. */
  letzter: { beginn: string; ende: string } | null;
  /** Der Block-Text fuer den Kontext des Coachs. */
  text: string;
};

const tageZwischen = (von: string, bis: string) =>
  Math.round((new Date(`${bis}T00:00:00Z`).getTime() - new Date(`${von}T00:00:00Z`).getTime()) / 86_400_000);

const kurz = (iso: string) => `${weekdayShortZurich(iso)} ${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

// Bewusst OHNE "nimm den Eintrag heraus": ueberholte Notizen laufen von selbst ab
// (lib/engines/episodisch.ts, Regel C) und tragen dann die Marke "[UEBERHOLT]". Ein
// Loeschauftrag ans Modell haette auch gueltige Eintraege getroffen — Vorgeschichte,
// eine Verletzung, "Marathon-Aufbauphase ab Januar" (Pruefer-Befund 11.11.2026).
const REGEL =
  "Ein Wiedereinstieg gilt NUR, wenn er hier als aktiv steht — gerechnet aus den Trainingstagen, nicht aus dem Gedaechtnis. " +
  "Behauptet ein Gedaechtnis-Eintrag einen LAUFENDEN Wiedereinstieg, und hier steht \"nicht aktiv\", ist diese Behauptung ueberholt: " +
  "begruende damit nichts und sag dem Athleten nicht, er sei im Wiedereinstieg. " +
  "Was ein Eintrag sonst sagt — Vorgeschichte, eine Verletzung, ein kuenftiger Termin — gilt weiter.";

/**
 * Steht im Chat neben jeder Pause, die nur die Daten behaupten (lib/coach.ts). Am 27.12.2026 widersprach
 * jemand «15 Wochen Pause», der Coach gab ihm recht, und 42 Minuten spaeter begann der Planlauf genau
 * damit die Fundamentphase. Festhalten konnte der Coach den Widerspruch nirgends.
 */
export const PAUSE_WIDERSPRUCH =
  "Diese Pause ist nur aus den Aufzeichnungen gerechnet. Sagt er, er habe in dieser Zeit trainiert, nur nicht aufgezeichnet, gilt sein Wort: " +
  "halte es in derselben Antwort fest (update_athlete_settings, fundament mit aktion 'keinePause' und grund in seinen Worten). Ohne das rechnet die Planung weiter mit der Pause.";

/**
 * Der letzte Tag mit Training vor einer Luecke: aufgezeichnet, oder der, bis zu dem er nach eigenen Worten
 * trainiert hat (`profile.fundament.ohnePauseBis`). EINE Antwort fuer den kurzen Wiedereinstieg, die lange
 * Pause (lib/fundament.ts langePauseAus) und die Woche ohne Training (lib/plan.ts planRefreshNeed).
 */
export const zuletztTrainiert = (aufgezeichnet: string, ohnePauseBis: string | null | undefined): string =>
  ohnePauseBis && ohnePauseBis > aufgezeichnet ? ohnePauseBis : aufgezeichnet;

/** Der Stand ohne die angehaengte Regel — fuer Stellen, die nur die Tatsache zitieren (Nachfassen). */
export const standOhneRegel = (w: Pick<Wiedereinstieg, "text">): string => w.text.replace(` ${REGEL}`, "");

/**
 * Der Stand des Wiedereinstiegs aus den Tagen, an denen trainiert wurde.
 *
 * `trainingsTage`: ISO-Daten aller aufgezeichneten Einheiten (Reihenfolge und
 * Doppelte egal). Die Aufrufer laden die letzten 500 Einheiten.
 *
 * `ohnePauseBis` (profile.fundament): bis dahin ist keine Luecke eine Pause, das hat er gesagt.
 * Pflicht, damit kein Aufrufer sie vergisst und einer der Pause weiter glaubt.
 */
export function wiedereinstiegAus(trainingsTage: readonly string[], heute: string, ohnePauseBis: string | null): Wiedereinstieg {
  const w = ausDenTagen(trainingsTage, heute, ohnePauseBis);
  if (!ohnePauseBis || w.lage !== "keiner") return w;
  const nurDaten = ausDenTagen(trainingsTage, heute, null);
  if (nurDaten.lage === "keiner") return w;
  return {
    ...w,
    // Sein Wort ist eine Aussage: wer trotzdem von der Pause spricht, dem widerspricht der Stand.
    datenKurz: false,
    text:
      `Nicht aktiv. In den Aufzeichnungen fehlen ${nurDaten.pauseTage} Tage, aber der Athlet hat gesagt, dass er in dieser Zeit trainiert hat, nur nicht aufgezeichnet. ` +
      `Das gilt: sprich nicht von einer Pause, und kuerze damit nichts. ${REGEL}`,
  };
}

function ausDenTagen(trainingsTage: readonly string[], heute: string, ohnePauseBis: string | null): Wiedereinstieg {
  const tage = [...new Set(trainingsTage.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= heute))].sort();
  const leer = { datenKurz: false, seit: null, pauseTage: null, woche: null, ende: null, ohneIntensitaetBis: null, durchgehendSeit: null, letzter: null };
  if (tage.length === 0) {
    return {
      lage: "keiner",
      ...leer,
      datenKurz: true,
      text: "Nicht zu rechnen: es gibt noch keine aufgezeichneten Einheiten. Ob eine Trainingspause vorausging, wissen die Daten nicht — was der Athlet dazu sagt, gilt.",
    };
  }

  const letzte = zuletztTrainiert(tage[tage.length - 1], ohnePauseBis);
  const offen = tageZwischen(letzte, heute);
  if (offen >= WIEDEREINSTIEG_PAUSE_TAGE) {
    return {
      lage: "pause",
      ...leer,
      seit: letzte,
      pauseTage: offen,
      // Beginnt er heute, ist die Intensitaet in 14 Tagen wieder dran.
      ohneIntensitaetBis: shiftIsoDate(heute, OHNE_INTENSITAET_TAGE - 1),
      text:
        `Trainingspause: die letzte Einheit war am ${kurz(letzte)} (${offen} Tage her). Mit der naechsten Einheit beginnt der Wiedereinstieg (Abschnitt 11.3): ` +
        `Start bei rund 60 % des Umfangs vor der Pause, +10 % je Woche, Intensitaet (Schwelle/HIT) erst nach zwei Wochen, Kraft mit leichten Lasten. Er dauert ${WIEDEREINSTIEG_WOCHEN} Wochen und endet dann von selbst.`,
    };
  }

  // Die juengste Pause von mindestens 14 Tagen zwischen zwei Einheiten.
  let beginn: string | null = null;
  let pause = 0;
  for (let i = tage.length - 1; i > 0; i--) {
    const luecke = tageZwischen(zuletztTrainiert(tage[i - 1], ohnePauseBis), tage[i]);
    if (luecke >= WIEDEREINSTIEG_PAUSE_TAGE) {
      beginn = tage[i];
      pause = luecke;
      break;
    }
  }

  if (beginn) {
    const ende = shiftIsoDate(beginn, WIEDEREINSTIEG_WOCHEN * 7 - 1);
    if (heute <= ende) {
      const woche = Math.floor(tageZwischen(beginn, heute) / 7) + 1;
      const letzterTagOhne = shiftIsoDate(beginn, OHNE_INTENSITAET_TAGE - 1);
      const ohne = heute <= letzterTagOhne ? letzterTagOhne : null;
      return {
        lage: "laeuft",
        ...leer,
        seit: beginn,
        pauseTage: pause,
        woche,
        ende,
        ohneIntensitaetBis: ohne,
        text:
          `AKTIV seit ${kurz(beginn)} (nach ${pause} Tagen Pause): Woche ${woche} von ${WIEDEREINSTIEG_WOCHEN}, er endet am ${kurz(ende)} von selbst. ` +
          `Umfang (Abschnitt 11.3): Start bei rund 60 % des Umfangs vor der Pause, +10 % je Woche. ` +
          (ohne
            ? `Intensitaet (Schwelle/HIT): noch nicht — wieder ab ${kurz(shiftIsoDate(ohne, 1))}. `
            : `Intensitaet (Schwelle/HIT): seit ${kurz(shiftIsoDate(letzterTagOhne, 1))} wieder dran — der Wiedereinstieg begruendet KEINEN Verzicht auf Qualitaet mehr, nur noch den Umfang. `) +
          `Nach dem ${kurz(ende)} gilt wieder der normale Zyklus; verlaengere ihn nicht aus dem Gedaechtnis.`,
      };
    }
    return {
      lage: "keiner",
      ...leer,
      durchgehendSeit: beginn,
      letzter: { beginn, ende },
      text: `Nicht aktiv. Der letzte Wiedereinstieg begann am ${kurz(beginn)} (nach ${pause} Tagen Pause) und ist seit dem ${kurz(ende)} abgeschlossen; seither gilt der normale Zyklus. ${REGEL}`,
    };
  }

  // Keine Pause in den Daten — aber reichen sie weit genug zurueck, um das zu sagen?
  const reichweite = tageZwischen(tage[0], heute);
  if (reichweite < DATEN_MIN_TAGE) {
    return {
      lage: "keiner",
      ...leer,
      datenKurz: true,
      durchgehendSeit: tage[0],
      text:
        `Nicht zu rechnen: die aufgezeichneten Einheiten reichen erst bis zum ${kurz(tage[0])} zurueck (${reichweite} Tage). ` +
        `Ob davor eine Trainingspause lag, wissen die Daten nicht — was der Athlet dazu sagt, gilt.`,
    };
  }

  return {
    lage: "keiner",
    ...leer,
    durchgehendSeit: tage[0],
    text: `Nicht aktiv. In den aufgezeichneten Einheiten (seit ${kurz(tage[0])} ${tage[0].slice(0, 4)}) gibt es keine Trainingspause von ${WIEDEREINSTIEG_PAUSE_TAGE} Tagen oder mehr. ${REGEL}`,
  };
}

/**
 * Gilt fuer die Kraft die anatomische Anpassung (leichte Lasten, Gewebe zuerst)?
 * In der Pause und in den ersten Wochen danach — so lange, wie die Kraftphase
 * "anatomisch" auch nach dem Kontostart dauert (lib/kraftphase.ts). Vorher galt
 * sie nur bis zur ersten Einheit: am Tag danach war "Wiedereinstieg" fuer den
 * Code vorbei, und die Kraftphase sprang zurueck auf Maximalkraft.
 */
export function kraftImWiedereinstieg(w: Pick<Wiedereinstieg, "lage" | "woche">): boolean {
  return w.lage === "pause" || (w.lage === "laeuft" && (w.woche ?? 99) <= ANATOMISCH_WOCHEN);
}
