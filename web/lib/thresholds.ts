// Leistungsschwellen (LTHR, Schwellenpace, FTP) automatisch bestimmen.
//
// WARUM: Auf /analytics standen fünf leere Eingabefelder, die der Athlet von
// Hand füllen sollte. Die wenigsten kennen ihre LTHR auswendig, und ohne diese
// Werte rechnet die halbe App mit Ersatzannahmen: die Trainingslast fällt auf
// einen pauschalen Intensitätsfaktor zurück (lib/trainingLoad.ts), die
// Zonen-Anzeige zeigt %-Bereiche ohne Bezug, und Uhr-Workouts bekommen keine
// Pulsziele. Vom Nutzer so gefordert: die Werte sollen von der verbundenen App
// kommen, der Athlet soll sie nur noch ANPASSEN können — und es soll immer
// etwas drinstehen.
//
// Zwei Quellen, in dieser Reihenfolge:
//  1. Garmin selbst (`/userprofile-service/userprofile/user-settings`). Das ist
//     die Wahrheit — dort steht, was der Athlet auf der Uhr eingestellt hat.
//     Der Pfad ist NICHT vom SDK abgedeckt und deshalb tolerant behandelt:
//     schlägt er fehl oder liefert unerwartete Felder, gilt einfach Quelle 2.
//  2. Schätzung aus den eigenen Aktivitäten. Kein Ratespiel, sondern die
//     üblichen Feld-Näherungen (siehe Kommentare an den Funktionen).
//
// Alles, was von hier kommt, ist als Schätzung gekennzeichnet und wird NIE
// über einen Wert geschrieben, den der Athlet selbst gesetzt hat.

import type { PerformanceSettings } from "@/db/schema";
import { classifySport } from "./trainingLoad";
// Eine Schreibweise fuer dieselbe Zahl: formatPace ist seit Session 10 die
// gemeinsame Pace-Formatierung (davor lag sie viermal im Code und eine
// Kopie rechnete "5:98/km"). Kein Zyklus — analyticsShaping importiert
// thresholds nicht.
import { formatPace } from "./analyticsShaping";
import { STARTWERTE } from "./startwerte";

export type ThresholdSource = "garmin" | "geschaetzt";

export type ThresholdEstimate = {
  lthrRun?: number;
  lthrRide?: number;
  thresholdPaceMinPerKm?: number;
  ftpWatts?: number;
  source: ThresholdSource;
  // Kurze, ehrliche Herleitung für die Anzeige unter dem Formular.
  begruendung: string[];
};

type ActivityForEstimate = {
  date: string;
  type: string;
  durationMin: number;
  distanceKm: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
};

// Einheiten unter dieser Dauer taugen nicht als Schwellen-Indiz: ein
// 8-Minuten-Einlaufen mit hohem Puls sagt nichts über die Dauerleistung.
const MIN_MINUTES = 20;

/**
 * LTHR aus dem höchsten Ø-Puls einer längeren Einheit.
 *
 * Feld-Näherung: Der Ø-Puls einer harten Einheit von mindestens 20 Minuten
 * liegt nahe an der Schwelle. Weil ein Ø über die ganze Einheit auch lockere
 * Abschnitte enthält, wird der Bestwert leicht nach oben korrigiert (Faktor
 * 1.02) — konservativ, damit die Zonen eher zu tief als zu hoch liegen.
 * Deutlich besser als der pauschale Ersatzfaktor, den es sonst gibt.
 */
function schaetzeLthr(activities: ActivityForEstimate[], bucket: "run" | "ride"): number | undefined {
  const kandidaten = activities
    .filter((a) => classifySport(a.type) === bucket && a.durationMin >= MIN_MINUTES && a.avgHr != null)
    .map((a) => a.avgHr as number);
  if (kandidaten.length < 3) return undefined; // zu dünn für eine Aussage
  const best = Math.max(...kandidaten);
  return Math.round(best * 1.02);
}

/**
 * Schwellenpace aus der schnellsten längeren Einheit.
 *
 * Die schnellste Ø-Pace über mindestens 20 Minuten entspricht in der Praxis
 * grob einem Tempolauf. Da ein reiner Bestwert auch ein Wettkampf sein kann,
 * wird um 3 % nach unten korrigiert (langsamer), damit daraus abgeleitete
 * Zielvorgaben nicht zu scharf werden.
 */
function schaetzeSchwellenpace(activities: ActivityForEstimate[]): number | undefined {
  const kandidaten = activities
    .filter(
      (a) =>
        classifySport(a.type) === "run" &&
        a.durationMin >= MIN_MINUTES &&
        a.avgPaceMinPerKm != null &&
        a.avgPaceMinPerKm > 2 &&
        a.avgPaceMinPerKm < 12,
    )
    .map((a) => a.avgPaceMinPerKm as number);
  if (kandidaten.length < 3) return undefined;
  const schnellste = Math.min(...kandidaten);
  return Math.round(schnellste * 1.03 * 100) / 100;
}

/** Nur die Felder, die Garmin selbst sicher liefert — alles andere bleibt leer. */
function ausGarminUserSettings(payload: Record<string, unknown> | null): Partial<ThresholdEstimate> | null {
  if (!payload) return null;
  const daten = (payload.userData ?? payload) as Record<string, unknown>;
  const zahl = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

  const lthr = zahl(daten.lactateThresholdHeartRate);
  // Garmin liefert die Schwellengeschwindigkeit in m/s; min/km = 1000 / (v * 60).
  const speed = zahl(daten.lactateThresholdSpeed);
  const ftp = zahl(daten.ftpAutoDetected) ?? zahl(daten.functionalThresholdPower);

  if (lthr === undefined && speed === undefined && ftp === undefined) return null;
  return {
    lthrRun: lthr,
    thresholdPaceMinPerKm: paceAusGeschwindigkeit(speed),
    ftpWatts: ftp ? Math.round(ftp) : undefined,
  };
}

/**
 * Bestimmt Schwellenwerte — erst bei Garmin fragen, sonst aus den eigenen
 * Trainings schätzen. `holeGarmin` wird injiziert, damit diese Datei testbar
 * bleibt und keine Garmin-Abhängigkeit mitschleppt.
 */
export async function bestimmeSchwellen(
  activities: ActivityForEstimate[],
  holeGarmin?: () => Promise<Record<string, unknown> | null>,
): Promise<ThresholdEstimate | null> {
  if (holeGarmin) {
    try {
      const ausGarmin = ausGarminUserSettings(await holeGarmin());
      if (ausGarmin) {
        const begruendung: string[] = [];
        if (ausGarmin.lthrRun) begruendung.push(`Schwellenpuls ${ausGarmin.lthrRun} bpm — direkt aus deinem Garmin-Profil.`);
        if (ausGarmin.thresholdPaceMinPerKm) begruendung.push(`Schwellenpace aus deinem Garmin-Profil.`);
        if (ausGarmin.ftpWatts) begruendung.push(`FTP ${ausGarmin.ftpWatts} W — aus deinem Garmin-Profil.`);
        return { ...ausGarmin, source: "garmin", begruendung };
      }
    } catch {
      // Der Pfad ist nicht Teil des SDK und darf jederzeit wegfallen — dann
      // gilt einfach die Schätzung unten.
    }
  }

  const lthrRun = schaetzeLthr(activities, "run");
  const lthrRide = schaetzeLthr(activities, "ride");
  const pace = schaetzeSchwellenpace(activities);
  if (lthrRun === undefined && lthrRide === undefined && pace === undefined) return null;

  const begruendung: string[] = [];
  if (lthrRun) begruendung.push(`Schwellenpuls Laufen ~${lthrRun} bpm, geschätzt aus deiner härtesten längeren Laufeinheit.`);
  if (lthrRide) begruendung.push(`Schwellenpuls Rad ~${lthrRide} bpm, geschätzt aus deiner härtesten längeren Ausfahrt.`);
  if (pace) begruendung.push(`Schwellenpace ~${pace} min/km, geschätzt aus deiner schnellsten Einheit ab 20 Minuten.`);
  begruendung.push("Schätzwerte aus deinen eigenen Trainings — überschreib sie, sobald du echte Testwerte hast.");
  return { lthrRun, lthrRide, thresholdPaceMinPerKm: pace, source: "geschaetzt", begruendung };
}

/**
 * Füllt NUR Lücken. Ein Wert, den der Athlet selbst eingetragen hat, wird nie
 * überschrieben — die Schätzung ist ein Startpunkt, keine Bevormundung.
 */
/**
 * Eine LAUF-Schwellenpace liegt zwischen 2:30 und 12:00 min/km.
 *
 * Warum das noetig ist, an echten Daten: Garmin lieferte fuer zwei Konten eine
 * Schwellengeschwindigkeit von rund 0.333 m/s. Umgerechnet sind das 50 min/km
 * — eine Gehgeschwindigkeit von 1.2 km/h, offensichtlich kein Schwellenwert.
 * Beide Werte standen in Produktion (50.01 und 49.59) und gingen als
 * "Schwellenpace 50.01 min/km" in JEDEN Coach-Kontext und in den Prompt fuer
 * die Uhr-Trainings.
 *
 * lib/garminMetrics.ts hatte diese Pruefung seit dem 09.08. — dieser zweite
 * Schreibpfad nicht. Deshalb steht sie jetzt HIER und wird von dort importiert:
 * zwei Pfade in dieselbe Spalte muessen dieselbe Pruefung haben, sonst ist der
 * ungeschuetzte der, der am Ende drinsteht.
 */
export const PACE_MIN_MIN_PRO_KM = 2.5;
export const PACE_MAX_MIN_PRO_KM = 12;

export function paceIstPlausibel(pace: number): boolean {
  return Number.isFinite(pace) && pace >= PACE_MIN_MIN_PRO_KM && pace <= PACE_MAX_MIN_PRO_KM;
}

/**
 * Grenzen, ausserhalb derer ein Wert KEIN Schwellenwert mehr sein kann.
 *
 * BEWUSST SEHR WEIT. Das sind keine Normwerte und keine Aussage darueber, was
 * ein Athlet koennen sollte — sie fangen ausschliesslich Unsinn ab: einen
 * Tippfehler (50 statt 5.0), eine Modell-Halluzination, oder eine Zahl in der
 * falschen Einheit. Ein echter Athlet faellt hier nirgends heraus:
 *
 * - Puls: ein Schwellenpuls unter 90 oder ueber 230 bpm existiert nicht; die
 *   hoechsten je gemessenen Maximalpulse liegen um 220.
 * - Watt: 700 W Dauerleistung liegt weit ueber jeder Elite-FTP, 40 W darunter.
 * - Pace: siehe paceIstPlausibel — 12 min/km ist Gehtempo, 2.5 min/km ist
 *   schneller als jeder Weltrekord ueber die Distanz.
 *
 * Es gibt VIER Schreibwege in dieses Feld (Garmin-Schnappschuss, Schaetzung
 * aus den eigenen Trainings, das Formular auf /analytics, das Coach-Werkzeug
 * update_performance_settings). Bis hierher pruefte nur die Haelfte davon —
 * ausgerechnet die zwei ungeprueften waren die, an denen ein MENSCH oder das
 * MODELL einen Wert setzt.
 */
export const SCHWELLEN_GRENZEN = {
  ftpWatts: [40, 700],
  lthrRide: [90, 230],
  lthrRun: [90, 230],
  strydCpWatts: [40, 700],
  thresholdPaceMinPerKm: [PACE_MIN_MIN_PRO_KM, PACE_MAX_MIN_PRO_KM],
} as const;

export type SchwellenFeld = keyof typeof SCHWELLEN_GRENZEN;

/**
 * Testprotokolle aus Abschnitt 3.2 und ihre Korrekturfaktoren.
 *
 * WARUM DAS IN CODE GEHOERT UND NICHT IN DEN PROMPT: der Athlet meldet die
 * ROHZAHL seines Tests ("mein 20-Minuten-Test lag bei 260 Watt"). Wer daraus
 * die Schwelle macht, muss den Faktor anwenden — bisher tat es niemand,
 * weder Code noch Prompt, und 260 wurde als FTP gespeichert statt 247.
 *
 * Die Plausibilitaetsgrenze kann das prinzipiell nicht auffangen: beide Werte
 * liegen mitten im erlaubten Band 40-700. Der Fehler ist auch nicht
 * kosmetisch — die Schwelle bestimmt jede Zone, jedes Wattziel auf der Uhr
 * und die hrTSS-Rechnung der Trainingslast.
 *
 * Die Zahlen stammen aus dem Referenzdokument (3.2), nicht aus einer
 * Schaetzung:
 *   Rad, 20-min-Test:  95 % der Durchschnittsleistung (etablierter Faktor)
 *   Lauf, 20-min-Test: Tempo durch 0.95 (rund 5 % langsamer), Puls 98 %. Ein voll
 *                      gelaufener 20-min-Test ist etwa das 5-km-Renntempo; die fruehere
 *                      Regel (98 % auch auf das Tempo) setzte die Schwelle rund 8 bis
 *                      10 s/km zu schnell (Fynns Korrektur vom 22.12.2026)
 *   Lauf, 30-min-Test: KEIN Faktor — die Auswertung nimmt ohnehin nur die
 *                      letzten 20 Minuten, die nicht eingeschwungene
 *                      Anfangsphase faellt also schon durch das Protokoll weg
 *   Rampentest:        KEIN Faktor, das Format liefert die Schwelle direkt
 *   Laktat-Stufentest: KEIN Faktor, gemessen statt geschaetzt
 */
//
// `sport` sagt, WAS das Protokoll misst — siehe protokollWiderspruch. Rampe
// und Laktattest gibt es auf dem Rad und auf dem Laufband, sie bleiben offen.
//
// `faktor` gilt fuer Tempo und Leistung, `faktorPuls` fuer den Schwellenpuls, wo das Dokument
// beide trennt. Die Zahlen stehen in lib/startwerte.ts (testfaktoren).
type ProtokollEintrag = { faktor: number; faktorPuls?: number; label: string; sport: "rad" | "lauf" | null };
const T = STARTWERTE.testfaktoren;
export const TEST_PROTOKOLLE = {
  rampentest: { faktor: 1, label: "Rampentest", sport: null },
  // Fynns Delta vom 14.11.2026: 1-Min-Stufen, die FTP ist rund 75 % der letzten ganz gefahrenen
  // Minute. Fuer diesen Rohwert; nennt der Athlet die FTP, die die Plattform schon ausgerechnet
  // hat, gilt "rampentest" ohne Faktor.
  rampentest_letzte_minute: { faktor: T.radRampeLetzteMinute, label: "Rampentest mit 1-Min-Stufen (75 % der letzten ganz gefahrenen Minute)", sport: "rad" },
  laktat_stufentest: { faktor: 1, label: "Laktat-Stufentest", sport: null },
  "30min_lauf_letzte20": { faktor: 1, label: "30-min-Zeitfahren, letzte 20 Minuten gewertet", sport: "lauf" },
  "20min_rad": { faktor: T.rad20MinLeistung, label: "20-min-Test Rad", sport: "rad" },
  "20min_lauf": { faktor: T.lauf20MinTempo, faktorPuls: T.lauf20MinPuls, label: "20-min-Test Lauf", sport: "lauf" },
  unbekannt: { faktor: 1, label: "ohne Protokollangabe", sport: null },
} as const satisfies Record<string, ProtokollEintrag>;

export type TestProtokoll = keyof typeof TEST_PROTOKOLLE;

/**
 * Mit welchem Protokoll die Schwelle zuletzt getestet wurde — nur, solange sie den Wert traegt,
 * den dieser Test ergab. Ein von Hand getippter, aus Garmin oder Apple uebernommener Wert hat
 * kein Protokoll. Fynns Delta vom 14.11.2026: pro Athlet dasselbe Protokoll beibehalten.
 */
/**
 * Die Schwellen, deren neues Protokoll ein anderes ist als das, das den bisherigen Wert ergab —
 * je als Satz fuer die Rueckmeldung des Werkzeugs. Leer, wenn nichts wechselt oder einer der
 * beiden Tests ohne Protokoll war.
 */
export function protokollWechselAus(
  bisher: PerformanceSettings | null | undefined,
  neu: Pick<PerformanceSettings, "ftpProtokoll" | "paceProtokoll">,
): string[] {
  const out: string[] = [];
  const label = (p: string) => TEST_PROTOKOLLE[p as TestProtokoll]?.label ?? p;
  for (const [feld, n, name] of [
    ["ftpWatts", neu.ftpProtokoll, "FTP"],
    ["thresholdPaceMinPerKm", neu.paceProtokoll, "Schwellenpace"],
  ] as const) {
    const vorher = protokollDerSchwelle(bisher, feld);
    if (n && vorher && vorher !== n.protokoll) out.push(`${name}: vorher ${label(vorher)}, jetzt ${label(n.protokoll)}`);
  }
  return out;
}

export function protokollDerSchwelle(
  s: PerformanceSettings | null | undefined,
  feld: "ftpWatts" | "thresholdPaceMinPerKm",
): TestProtokoll | null {
  const p = feld === "ftpWatts" ? s?.ftpProtokoll : s?.paceProtokoll;
  const wert = s?.[feld];
  if (!p || typeof wert !== "number" || p.wert !== wert || p.protokoll === "unbekannt") return null;
  return Object.prototype.hasOwnProperty.call(TEST_PROTOKOLLE, p.protokoll) ? (p.protokoll as TestProtokoll) : null;
}

/** Zu welcher Sportart jedes Schwellenfeld gehoert. */
export const FELD_SPORT: Record<SchwellenFeld, "rad" | "lauf"> = {
  ftpWatts: "rad",
  lthrRide: "rad",
  strydCpWatts: "lauf",
  lthrRun: "lauf",
  thresholdPaceMinPerKm: "lauf",
};

/**
 * Passt das Testprotokoll zum Feld? null = ja, sonst der Satz, warum nicht.
 *
 * Der Vorfall (15.10.2026): ein Athlet, der praktisch nie laeuft, meldete nach
 * einem 20-Minuten-RAD-Test 223 W. Das Modell rief update_performance_settings
 * mit `strydCpWatts: 223` und `testProtokoll: "20min_rad"` — die
 * Rad-Umrechnung (95 %) griff, und 212 W standen als Lauf-Critical-Power da.
 * Seither galt er als Laeufer mit Laufleistungsmesser
 * (trainingsRealitaet.hardware.laufLeistung), und Lauf-Workouts auf der Uhr
 * haetten Watt-Ziele gegen 212 W bekommen. Die spaetere Korrektur ging in die
 * FTP, die 212 blieben liegen.
 *
 * Der Widerspruch stand im Aufruf selbst: ein Rad-Protokoll fuer ein
 * Lauf-Feld. Die Plausibilitaetsgrenze sieht ihn nicht (212 liegt mitten im
 * Band), die Werkzeugbeschreibung hatte ihn nicht verhindert — deshalb Code.
 * Offen bleiben Protokolle ohne Sportart (Rampe, Laktattest, keine Angabe):
 * dort entscheidet weiter das Feld, das das Modell waehlt.
 */
export function protokollWiderspruch(feld: SchwellenFeld, protokoll: TestProtokoll | undefined): string | null {
  const eintrag = protokoll ? TEST_PROTOKOLLE[protokoll] : undefined;
  const misst = eintrag?.sport ?? null;
  if (!eintrag || !misst || misst === FELD_SPORT[feld]) return null;
  const passend = (Object.keys(FELD_SPORT) as SchwellenFeld[]).filter((f) => FELD_SPORT[f] === misst);
  return `${feld} ist ein ${FELD_SPORT[feld] === "lauf" ? "Lauf" : "Rad"}wert, der ${eintrag.label} misst ${misst === "lauf" ? "Laufen" : "Rad"} — dafuer gibt es ${passend.join(", ")}`;
}

/**
 * Rohwert eines Tests in die Schwelle umrechnen.
 *
 * Gibt den Wert UND den angewandten Faktor zurueck, damit der Coach dem
 * Athleten sagen kann, was mit seiner Zahl passiert ist — eine stille
 * Korrektur waere schlimmer als gar keine: er meldet 260 und sieht 247, ohne
 * zu wissen warum.
 *
 * PACE IST DER SONDERFALL: eine Pace ist ein Kehrwert. Eine Leistung von
 * 95 % heisst LANGSAMER, also eine GROESSERE Zahl in min/km. Wer hier
 * multipliziert statt zu dividieren, macht den Athleten schneller, statt die
 * Schaetzung zu korrigieren.
 */
export function schwelleAusTest(
  feld: SchwellenFeld,
  rohwert: number,
  protokoll: TestProtokoll | undefined,
): { wert: number; faktor: number; label: string } {
  const p: ProtokollEintrag = TEST_PROTOKOLLE[protokoll ?? "unbekannt"] ?? TEST_PROTOKOLLE.unbekannt;
  const istPuls = feld === "lthrRun" || feld === "lthrRide";
  const faktor = istPuls ? (p.faktorPuls ?? p.faktor) : p.faktor;
  if (faktor === 1) return { wert: rohwert, faktor: 1, label: p.label };
  const istPace = feld === "thresholdPaceMinPerKm";
  const wert = istPace ? rohwert / faktor : rohwert * faktor;
  // Pace auf zwei Nachkommastellen, alles andere auf ganze Zahlen: ein FTP
  // von 246.99 W ist eine Scheingenauigkeit, 4.28 min/km nicht.
  return { wert: istPace ? Math.round(wert * 100) / 100 : Math.round(wert), faktor, label: p.label };
}

// ── PACE ALS "m:ss", NICHT ALS DEZIMALZAHL ──────────────────────────────────
//
// Am 19.09.2026 trug der Coach nach einem Feldtest "4:32/km" ein — im Feld
// stand danach 4.32, und das Feld ist Dezimalminuten. Gelesen wurde damit
// 4:19/km, also 13 Sekunden pro Kilometer zu schnell, und genau diese Zahl
// steuert ab dem naechsten Tag jede Schwelleneinheit und jedes Pace-Band auf
// der Uhr. Dieselbe Verwechslung liegt bei zwei weiteren Konten vor.
//
// Die Ursache ist nicht das Modell, sondern das Feld: "Minuten/km" liest sich
// wie die Schreibweise, in der jeder Laeufer denkt (4:32) — und in der steht
// die Zahl nach dem Komma fuer SEKUNDEN, nicht fuer Hundertstel Minuten. Eine
// schaerfere Beschreibung haette das nur verschoben; die Schreibweise selbst
// muss eindeutig werden.
//
// DESHALB WIRD EINE DEZIMALZAHL ABGELEHNT STATT GEDEUTET. "4.32" koennte
// 4:19 (Dezimalminuten) oder 4:32 (mm.ss) meinen, und beide sind plausible
// Laufpaces — es gibt keine Regel, die das sicher entscheidet. Raten hiesse,
// in der Haelfte der Faelle eine falsche Trainingsvorgabe zu speichern; die
// Rueckfrage kostet einen Satz.
const PACE_TEXT = /^(\d{1,2})[:.,](\d{2})$/;

export type PaceEingabe =
  | { ok: true; minProKm: number }
  | { ok: false; grund: string };

/**
 * Liest eine Schwellenpace aus der Schreibweise "m:ss".
 *
 * Nur der Doppelpunkt ist eindeutig. Punkt und Komma werden mitgelesen, aber
 * NUR mit genau zwei Nachkommastellen unter 60 — "4.32" ist dann als mm.ss
 * gemeint, wie es ein Mensch tippt. Alles andere (eine blosse Zahl, "272",
 * "4.5") wird abgelehnt, weil die Einheit nicht feststeht.
 */
export function paceAusText(eingabe: string | number | null | undefined): PaceEingabe {
  if (eingabe == null) return { ok: false, grund: "keine Angabe" };
  if (typeof eingabe === "number") {
    return {
      ok: false,
      grund: `"${eingabe}" ist mehrdeutig — als Dezimalminuten waere das ${formatPace(eingabe)}, als m:ss etwas anderes. Schreib die Pace als "m:ss", z.B. "4:32".`,
    };
  }
  const roh = eingabe.trim().replace(/\s*(min)?\s*\/?\s*km\s*$/i, "");
  const m = PACE_TEXT.exec(roh);
  if (!m) {
    return {
      ok: false,
      grund: `"${eingabe}" ist keine Pace in der Form "m:ss" (z.B. "4:32"). Sekunden oder eine Dezimalzahl werden nicht angenommen, weil die Einheit dann nicht feststeht.`,
    };
  }
  const min = Number(m[1]);
  const sek = Number(m[2]);
  if (sek > 59) {
    return { ok: false, grund: `"${eingabe}": ${sek} Sekunden gibt es nicht. Schreib die Pace als "m:ss", z.B. "4:32".` };
  }
  return { ok: true, minProKm: Math.round((min + sek / 60) * 1000) / 1000 };
}


/**
 * Die Schwellenpace aus dem Formular auf /analytics: "m:ss" lesen, pruefen,
 * und bei einer ABGELEHNTEN Eingabe den bisherigen Wert BEHALTEN.
 *
 * Das Formular ist der eine Schreibweg, an dem ein Mensch tippt. Zwei
 * Faelle sind zu unterscheiden, und sie duerfen nicht dasselbe bewirken:
 *   - leer            → der Athlet will den Wert loeschen; undefined.
 *   - unlesbar/unsinnig → ein Tippfehler; der gespeicherte Wert bleibt.
 * Vorher lieferte ein Zahlenfeld bei jedem Fehler undefined, und ein
 * verrutschtes Komma loeschte damit eine gueltige Schwelle — die dann beim
 * naechsten Sync aus den Trainings neu GESCHAETZT wurde, ohne dass jemand
 * es sah.
 */
export function schwellenpaceAusEingabe(roh: string | null | undefined, bisher: number | undefined): number | undefined {
  const text = (roh ?? "").trim();
  if (!text) return undefined;
  const gelesen = paceAusText(text);
  if (!gelesen.ok) {
    console.warn(`thresholds: Schwellenpace "${text}" nicht uebernommen — ${gelesen.grund}`);
    return bisher;
  }
  if (!schwelleIstPlausibel("thresholdPaceMinPerKm", gelesen.minProKm)) {
    console.warn(`thresholds: Schwellenpace ${gelesen.minProKm} liegt ausserhalb ${SCHWELLEN_GRENZEN.thresholdPaceMinPerKm.join("-")} — nicht uebernommen.`);
    return bisher;
  }
  return gelesen.minProKm;
}

/**
 * Woher ein Schwellenwert stammt — fuer die Beschriftung neben dem Wert.
 *
 * "von Garmin"/"von Apple Health" ist belegbar: der Sync merkt sich in
 * __garmin/__apple, welchen Wert er zuletzt geschrieben hat, und nur wenn
 * der gespeicherte Wert noch derselbe ist, stammt er von dort. Alles andere
 * hat entweder der Athlet getippt oder die Schaetzung aus den Trainings
 * gesetzt (ergaenzeSchwellen) — die beiden hinterlassen keine Marke, und ein
 * Text, der "selbst eingetragen" behauptet, waere bei jeder Schaetzung
 * falsch. Deshalb steht beides.
 */
export function schwellenHerkunft(s: PerformanceSettings | null | undefined, feld: SchwellenFeld): string | null {
  const wert = s?.[feld];
  if (wert == null) return null;
  if (s?.__garmin?.[feld] === wert) return "von Garmin";
  if (s?.__apple?.[feld] === wert) return "von Apple Health";
  return "selbst eingetragen oder geschätzt";
}

export function schwelleIstPlausibel(feld: SchwellenFeld, wert: number | null | undefined): boolean {
  if (wert == null) return false;
  const [min, max] = SCHWELLEN_GRENZEN[feld];
  return Number.isFinite(wert) && wert >= min && wert <= max;
}

/** Die Felder, die ueberhaupt geprueft werden — als Liste zum Durchlaufen. */
const GEPRUEFTE_FELDER = Object.keys(SCHWELLEN_GRENZEN) as SchwellenFeld[];

/**
 * Dieselben Einstellungen, aber ohne die Werte, die kein Schwellenwert sein
 * koennen — fuer die ANZEIGE und fuer jeden Prompt.
 *
 * WARUM AUF DER LESESEITE UND NICHT BEIM LADEN DES PROFILS: `getAthleteProfile`
 * waere die eine zentrale Stelle, aber lib/garminMetrics.ts liest das Profil,
 * baut daraus ein neues Objekt und SCHREIBT es zurueck (uebernehmeSchwellenwerte).
 * Eine Bereinigung beim Laden wuerde damit stillschweigend zur Loeschung — und
 * waere eine Grenze je zu eng gesetzt, waere ein echter Wert unwiederbringlich
 * weg. Hier kann das nicht passieren: diese Funktion gibt eine Kopie zurueck
 * und ruehrt die Datenbank nicht an.
 *
 * Der Preis: jede neue Anzeige-Stelle muss sie aufrufen. Das ist der bewusst
 * gewaehlte Handel — eine vergessene Anzeige zeigt einen unsinnigen Wert, eine
 * vergessene Ausnahme beim Schreiben loescht einen richtigen.
 */
export function sichtbareSchwellen(
  s: PerformanceSettings | null | undefined,
): PerformanceSettings | null {
  if (!s) return null;
  let entfernt = false;
  const sauber: PerformanceSettings = { ...s };
  for (const feld of GEPRUEFTE_FELDER) {
    if (sauber[feld] == null) continue;
    if (schwelleIstPlausibel(feld, sauber[feld])) continue;
    console.warn(`thresholds: ${feld}=${sauber[feld]} liegt ausserhalb ${SCHWELLEN_GRENZEN[feld].join("-")} — wird nicht angezeigt.`);
    delete sauber[feld];
    entfernt = true;
  }
  return entfernt ? sauber : s;
}

/** Garmins Schwellengeschwindigkeit (m/s) in min/km — oder undefined, wenn unplausibel. */
export function paceAusGeschwindigkeit(speed: number | undefined): number | undefined {
  if (!speed) return undefined;
  const pace = Math.round((1000 / (speed * 60)) * 100) / 100;
  if (!paceIstPlausibel(pace)) {
    console.warn(`thresholds: Garmin-Schwellengeschwindigkeit ${speed} m/s ergibt ${pace} min/km — ausserhalb ${PACE_MIN_MIN_PRO_KM}-${PACE_MAX_MIN_PRO_KM}, verworfen.`);
    return undefined;
  }
  return pace;
}

export function ergaenzeSchwellen(
  vorhanden: PerformanceSettings | null,
  schaetzung: ThresholdEstimate | null,
): { settings: PerformanceSettings; veraendert: boolean } {
  const settings: PerformanceSettings = { ...(vorhanden ?? {}) };
  if (!schaetzung) return { settings, veraendert: false };

  let veraendert = false;
  const setze = <K extends keyof PerformanceSettings>(key: K, wert: PerformanceSettings[K] | undefined) => {
    if (wert === undefined) return;
    if (settings[key] != null) return;
    settings[key] = wert;
    veraendert = true;
  };
  setze("lthrRun", schaetzung.lthrRun);
  setze("lthrRide", schaetzung.lthrRide);
  setze("thresholdPaceMinPerKm", schaetzung.thresholdPaceMinPerKm);
  setze("ftpWatts", schaetzung.ftpWatts);
  return { settings, veraendert };
}
