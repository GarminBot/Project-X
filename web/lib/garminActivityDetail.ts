// Garmins Detailansicht EINER Einheit — Stufe 2 der Katalog-Einbindung.
//
// WARUM ES DIESE DATEI GIBT: Der Sync speichert pro Einheit nur Titel, Typ,
// Distanz, Dauer und (fuer die 5 neuesten) den Durchschnittspuls. Alles, was
// eine Einheit sportlich beurteilbar macht — Maximalpuls, Kalorien,
// Hoehenmeter, Trittfrequenz, Trainingseffekt, Zeit je Herzfrequenzzone,
// die einzelnen Runden, das Wetter, die Kraftsaetze — liegt hinter sechs
// weiteren Endpunkten und wurde bisher entweder gar nicht oder nur live im
// Gespraech geholt (lib/liveGarminTool.ts). Live heisst: nach dem Gespraech
// wieder weg, und jede Frage kostet erneut Anfragen.
//
// DER KERNGEDANKE, der das Rate-Limit-Problem loest: Diese Werte aendern sich
// nach dem Training NIE WIEDER. Also genau EINMAL beim ersten Erfassen holen,
// in activities.garminDetail ablegen, danach nie erneut abrufen. Damit kostet
// eine Einheit einmalig 4-6 Anfragen statt bei jeder Frage neu — und
// Auswertungen ueber Wochen (Intervall-Soll-Ist, Kraft-Progression) werden
// ueberhaupt erst moeglich.
//
// NICHT dabei: eine 80/20-Kontrolle. Hier stand sie frueher an erster
// Stelle, aber die Zonenminuten tragen sie nicht — sie liegen nur je
// Zonennummer vor, und eine Aufteilung INNERHALB der Zone, die die Schwelle
// ueberspannt, ist daraus nicht rekonstruierbar.
//
// RATE-LIMIT, die harte Grenze dieses Projekts: Garmins Schnittstelle ist
// inoffiziell, ihr Anti-Bot-System hat hier schon nach zwei schnellen
// Versuchen zugeschlagen (Session 9). Deshalb: sequenziell, nie parallel,
// hoechstens eine Handvoll Einheiten pro Durchlauf, und ein
// GarminRateLimitError bricht SOFORT alles ab.
//
// TOLERANT GELESEN statt per Schema validiert — dieselbe Lehre wie bei
// Schlaf und HRV (Session 16): ein strenges Zod-Schema liess damals auch die
// Tage scheitern, an denen echte Daten vorlagen. Hier fuehrt ein fehlendes
// oder unerwartet benanntes Feld zu "kein Wert", nie zu einem Fehler.

import { GarminRateLimitError } from "garmin-connect-sdk";
import type {
  GarminActivityDetail,
  GarminKraftSatz,
  GarminRunde,
  GarminRundeMehr,
  GarminWetter,
  GarminZonenMinuten,
} from "@/db/schema";
import { formatTempo } from "./analyticsShaping";
import { frequenzText } from "./einheitDetail";
import { dauerText, rundenMass, rundeWerteText, schrittMittel, schrittText } from "./einheitWerte";
import { hoehenText } from "./hoehenmeter";
import { classifySport } from "./trainingLoad";
import { baueRoute, leereRoute, type Route } from "./route";
import { garminRawGetAny, restoreGarminSession } from "./garminConnect";
import { getActivitiesOhneDetail, getActivitiesOhneRoute, setActivityGarminDetail, setActivityRoute } from "./repo";
import { STARTWERTE } from "./startwerte";
import { fahrenheitZuCelsius, temperaturDerEinheit, type GespeichertesWetter } from "./wetterPlausibel";

// Wie viele noch unbearbeitete Einheiten ein Durchlauf hoechstens abarbeitet.
// Bei 4-6 Anfragen pro Einheit sind das im schlimmsten Fall 18 Anfragen — das
// ist die Obergrenze, die wir Garmins inoffizieller Schnittstelle pro Sync
// zumuten. Im Normalbetrieb faellt hoechstens eine neue Einheit pro Tag an,
// der Durchlauf ist also meistens leer.
const MAX_EINHEITEN_PRO_LAUF = 3;

/**
 * Wie oft ein Detailabruf wiederholt wird, bevor die Einheit endgueltig als
 * erledigt gilt.
 *
 * DER FEHLER, DEN DAS BEHEBT: Frueher wurde JEDER Durchlauf als erledigt
 * vermerkt, auch wenn ausnahmslos alle 4-6 Abfragen fehlgeschlagen waren.
 * Die Begruendung dafuer ("sonst blockiert eine kaputte Einheit dauerhaft das
 * Kontingent") stimmt fuer "Garmin hat dazu nichts" — aber nicht fuer "die
 * Verbindung war in dieser Sekunde weg". Ein einzelner Netzwerkaussetzer
 * loeschte die Details einer Einheit damit endgueltig und lautlos: es gab
 * keinen Weg zurueck, weil die Auswahl auf `garminDetailAt IS NULL` filtert.
 *
 * Jetzt: ein Durchlauf, bei dem NICHTS geantwortet hat, zaehlt nur einen
 * Versuch hoch (Zeitstempel bleibt leer, die Einheit kommt wieder). Erst nach
 * dem dritten vergeblichen Versuch wird sie abgeschlossen — damit bleibt der
 * Schutz gegen die dauerhaft kaputte Einheit erhalten, kostet aber hoechstens
 * zwei zusaetzliche Anlaeufe.
 */
const MAX_DETAIL_VERSUCHE = 3;

// Deckelt die Groesse der jsonb-Spalte. Dieselbe Grenze wie lib/corosFit.ts:
// ein 30/15-Training mit drei Serien hat 82 Runden.
const MAX_RUNDEN = 200;

type Obj = Record<string, unknown>;
const istObj = (v: unknown): v is Obj => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/**
 * Ersten lesbaren Zahlenwert unter mehreren moeglichen Feldnamen finden, auch
 * eine Ebene tiefer. Garmin benennt dasselbe je nach Endpunkt anders und
 * verschachtelt es unterschiedlich tief (summaryDTO, activityTypeDTO, ...).
 */
function zahl(quelle: unknown, keys: string[], tiefe = 3): number | null {
  if (!istObj(quelle) || tiefe < 0) return null;
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim()) {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  for (const v of Object.values(quelle)) {
    if (istObj(v)) {
      const treffer = zahl(v, keys, tiefe - 1);
      if (treffer != null) return treffer;
    }
  }
  return null;
}

function text(quelle: unknown, keys: string[], tiefe = 3): string | null {
  if (!istObj(quelle) || tiefe < 0) return null;
  for (const k of keys) {
    const v = quelle[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  for (const v of Object.values(quelle)) {
    if (istObj(v)) {
      const treffer = text(v, keys, tiefe - 1);
      if (treffer != null) return treffer;
    }
  }
  return null;
}

const runde1 = (v: number | null): number | null => (v == null ? null : Math.round(v * 10) / 10);

/**
 * Garmins Aktivitaets-ID aus unserer externalId. Der Sync legt sie als
 * `garmin-<id>` ab (lib/garminConnect.ts) — ohne das Praefix waere sie nicht
 * von einer Strava-ID unterscheidbar.
 */
export function garminAktivitaetsId(externalId: string | null | undefined): string | null {
  if (!externalId) return null;
  const roh = externalId.startsWith("garmin-") ? externalId.slice("garmin-".length) : externalId;
  return /^\d+$/.test(roh) ? roh : null;
}

/** Krafteinheit? Nur dann lohnt der Abruf der Saetze (sonst leere Antwort). */
export function istKraftEinheit(typ: string | null | undefined): boolean {
  const t = (typ ?? "").toLowerCase();
  return t.includes("strength") || t.includes("kraft") || t.includes("gym") || t.includes("weight");
}

/** Rad-Einheit? Nur dann kann es ueberhaupt Leistungszonen (Watt) geben. */
export function istRadEinheit(typ: string | null | undefined): boolean {
  const t = (typ ?? "").toLowerCase();
  return t.includes("cycl") || t.includes("bik") || t.includes("rad") || t.includes("velo");
}

/**
 * Die Temperatur aus Garmins alter Wetter-Antwort, von Fahrenheit in °C.
 *
 * IMMER UMRECHNEN (23.12.2026). Bis dahin galt die Annahme, die Antwort komme in
 * der Einheit des Kontos, und umgerechnet wurde nur ueber einer Grenze (45, seit
 * dem 19.09.2026 40). Beides war falsch: dieser Endpunkt liefert auch
 * metrischen Konten Fahrenheit. Im Dezember liegen die Rohwerte unter der Grenze,
 * und in Produktion standen Einheiten bei −3 bis +4 °C mit «26 bis 39 °C».
 *
 * WARUM DER BELEG VOM 19.09. DAS NICHT WIDERLEGTE: damals schien ein genereller
 * Fehler ausgeschlossen, weil 38 von 40 gespeicherten Werten zwischen 9 und 31
 * lagen. Gespeichert war aber der Wert NACH dieser Funktion: ein Septembertag
 * mit 48 bis 88 °F lag ueber der Grenze und stand deshalb richtig umgerechnet da.
 * Falsch waren genau die zwei Zeilen, die nicht umgerechnet wurden (beide 45).
 *
 * Die alten Zeilen deutet lib/wetterPlausibel.ts beim Lesen. Der offizielle Weg
 * (lib/garminFit.ts) liest °C aus der Datei und geht nicht hier durch.
 */
export function celsius(fahrenheit: number | null): number | null {
  if (fahrenheit == null) return null;
  const c = fahrenheitZuCelsius(fahrenheit);
  return c < -60 || c > 60 ? null : c;
}

/**
 * Gewicht eines Kraftsatzes in Kilogramm.
 * Garmin speichert es in GRAMM (20 kg = 20000). Werte ueber 500 koennen also
 * keine Kilogramm sein und werden umgerechnet.
 */
function kraftGewichtKg(wert: number | null): number | null {
  if (wert == null || wert <= 0) return null;
  return wert > 500 ? Math.round((wert / 1000) * 10) / 10 : Math.round(wert * 10) / 10;
}

/**
 * Selbsteinschaetzung von der Uhr — als reine Funktion, damit sie ohne
 * Garmin-Sitzung testbar ist.
 *
 * Nach einer Einheit fragt die Uhr optional "Wie war die Anstrengung?"
 * (Skala 1-10) und "Wie fuehltest du dich?" (fuenf Smileys). Beides landet in
 * der Vollansicht, die wir ohnehin abrufen — wurde aber bis zum 30.08. nie
 * gelesen: RPE und Empfinden kamen ausschliesslich aus dem Chat
 * (log_training 'rate'). Dabei ist genau dieser Wert das dritte
 * Injury-Risk-Kriterium (Abschnitt 5.3) und speist den RPE-Trend in
 * lib/overload.ts.
 *
 * FELDNAMEN UND SKALEN, tolerant gelesen wie alles hier: `directWorkoutRpe`
 * kommt als 10-100 (angezeigte Skala x 10), `directWorkoutFeel` als
 * 0/25/50/75/100 fuer die fuenf Smileys. Ein Wert im Band 1-10 wird
 * unveraendert uebernommen (falls Garmin die Skala je direkt liefert).
 * Fehlt die Eingabe, bleiben beide null — der Normalfall, keine Diagnose
 * noetig.
 */
const GEFUEHL_LABELS: [number, string][] = [
  [88, "sehr stark"],
  [63, "stark"],
  [38, "normal"],
  [13, "schwach"],
  [0, "sehr schwach"],
];

export function leseSelbstEinschaetzung(uebersicht: unknown): { rpe: number | null; gefuehl: string | null } {
  if (!istObj(uebersicht)) return { rpe: null, gefuehl: null };
  const rpeRoh = zahl(uebersicht, ["directWorkoutRpe", "perceivedExertion"]);
  let rpe: number | null = null;
  if (rpeRoh != null) {
    // 0 heisst "keine Angabe"; ab 10 ist es Garmins x10-Skala (10–100). Was danach
    // nicht in 1-10 liegt, ist ein fremdes Feld — lieber kein Wert als ein falscher.
    //
    // AB 10, NICHT UEBER 10: Garmins Rohwert 10 heisst RPE 1. Bis zum 15.11.2026
    // teilte die Zeile erst ueber 10, und ein "1" auf der Uhr wurde RPE 10 — bei acht
    // lockeren Einheiten in der Produktion (Puls 95–142). Der Coach hielt es den
    // Athleten als Fehleingabe vor ("10/10 passt nicht zu einem lockeren Tritt").
    // Eine 1–9 kommt von Garmin nie; als schon unskalierter Wert bleibt sie stehen.
    const skaliert = rpeRoh >= 10 ? rpeRoh / 10 : rpeRoh;
    if (skaliert >= 1 && skaliert <= 10) rpe = Math.round(skaliert);
  }
  const feelRoh = zahl(uebersicht, ["directWorkoutFeel"]);
  let gefuehl: string | null = null;
  if (feelRoh != null && feelRoh >= 0 && feelRoh <= 100) {
    gefuehl = GEFUEHL_LABELS.find(([min]) => feelRoh >= min)?.[1] ?? null;
  }
  return { rpe, gefuehl };
}

/** Ergebnis eines Detailabrufs samt Diagnose, wie beim Tages-Schnappschuss. */
export type DetailErgebnis = {
  detail: GarminActivityDetail | null;
  /**
   * Der Durchschnittspuls aus DERSELBEN Antwort wie die Uebersicht.
   *
   * Er gehoert nicht ins Detail-jsonb, sondern in die Spalte activities.avgHr
   * — dort lesen ihn Trainingslast, Post-Workout-Auswahl und /analytics.
   *
   * WARUM ER HIER RAUSKOMMT: Der Sync hat ihn vorher ueber
   * `sdk.activities.get(id)` nachgeladen. Das ist derselbe Endpunkt
   * (/activity-service/activity/{id}), den diese Datei ohnehin abruft — bei
   * jeder neuen Einheit wurde er also ZWEIMAL im selben Sync geholt. Gegen
   * eine inoffizielle Schnittstelle mit hartem Rate-Limit ist das die
   * teuerste Art, nichts zu gewinnen.
   */
  avgHr: number | null;
  /**
   * Leistung aus DERSELBEN Uebersichts-Antwort — gleiche Begruendung wie beim
   * Puls: eigene Spalten statt jsonb, weil Trainingslast und /analytics
   * darueber aggregieren.
   *
   * Bei Garmin gibt es diese Werte NUR mit echtem Leistungsmesser; einen
   * Schaetzwert wie bei Strava kennt Garmin nicht. Deshalb bleibt
   * deviceWatts hier ohne Entsprechung — der Aufrufer setzt true, sobald ein
   * Wert da ist.
   */
  watt: { avg: number | null; norm: number | null; max: number | null };
  /**
   * Selbsteinschaetzung von der Uhr (RPE 1-10, Gefuehl) — aus DERSELBEN
   * Uebersichts-Antwort. Gehoert wie der Puls in die Spalten
   * activities.rpe/feeling (Ueberlastungs-Erkennung, Decision Engine,
   * Kontext), nicht ins Detail-jsonb.
   */
  selbst: { rpe: number | null; gefuehl: string | null };
  /** Die aufgezeichnete Strecke — null, wenn keine Spur vorliegt oder die Einheit keine Distanz hat. */
  route: Route | null;
  erfolgreich: string[];
  fehlgeschlagen: string[];
  leer: string[];
};

/**
 * Alle Detailwerte EINER Einheit holen. Sequenziell und einzeln gekapselt:
 * faellt eine Abfrage aus, fehlt genau dieser Teil, nie das ganze Detail.
 *
 * ANZAHL ANFRAGEN: 4 fest (Uebersicht, Zonen, Runden, Wetter) plus je eine
 * fuer Kraftsaetze (nur Kraft) und Leistungszonen (nur Rad mit bekannter FTP)
 * — also 4 bis 6.
 *
 * Ein GarminRateLimitError wird durchgereicht, damit der Aufrufer den
 * gesamten Durchlauf abbrechen kann statt weiter gegen die Wand zu laufen.
 */
export async function fetchGarminActivityDetail(
  userId: string,
  aktivitaetsId: string,
  opts: { typ?: string | null; ftpBekannt?: boolean; hatDistanz?: boolean } = {},
): Promise<DetailErgebnis> {
  const erfolgreich: string[] = [];
  const fehlgeschlagen: string[] = [];
  const leer: string[] = [];

  async function hole(name: string, pfad: string, query?: Record<string, string>): Promise<unknown> {
    try {
      const daten = await garminRawGetAny(userId, pfad, query);
      // `[]` und `{}` sind in JS truthy — ohne diese Pruefung meldete die
      // Diagnose "erfolgreich", waehrend nichts ankam (derselbe Fehler wie
      // frueher beim Tages-Schnappschuss).
      if (daten == null) return null;
      if (Array.isArray(daten) ? daten.length === 0 : istObj(daten) && Object.keys(daten).length === 0) {
        leer.push(name);
        return null;
      }
      erfolgreich.push(name);
      return daten;
    } catch (err) {
      if (err instanceof GarminRateLimitError) throw err;
      fehlgeschlagen.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  const detail: GarminActivityDetail = {};
  let avgHr: number | null = null;
  const watt: { avg: number | null; norm: number | null; max: number | null } = { avg: null, norm: null, max: null };
  let selbst: { rpe: number | null; gefuehl: string | null } = { rpe: null, gefuehl: null };

  // --- 1) Uebersicht: Maximalpuls, Kalorien, Hoehenmeter, Trittfrequenz, Trainingseffekt ---
  const uebersicht = await hole("Einheit-Uebersicht", `/activity-service/activity/${aktivitaetsId}`);
  if (uebersicht) {
    // Der DURCHSCHNITTSpuls stammt aus genau dieser Antwort — deshalb holt der
    // Sync ihn nicht mehr separat ueber das SDK (siehe Kommentar am Feld avgHr
    // in DetailErgebnis).
    const avg = zahl(uebersicht, ["averageHR", "averageHeartRate"]);
    if (avg != null && avg > 60 && avg < 260) avgHr = Math.round(avg);

    const max = zahl(uebersicht, ["maxHR", "maxHeartRate"]);
    if (max != null && max > 60 && max < 260) detail.maxHr = Math.round(max);

    const kcal = zahl(uebersicht, ["calories", "activeCalories"]);
    if (kcal != null && kcal > 0) detail.kalorien = Math.round(kcal);

    const hm = zahl(uebersicht, ["elevationGain", "totalElevationGain"]);
    if (hm != null && hm >= 0) detail.hoehenmeter = Math.round(hm);
    // Der Abstieg steht in derselben Uebersicht. Gebraucht fuer die Bergab-Last
    // (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 4); fehlt er, bleibt er leer.
    const hmAb = zahl(uebersicht, ["elevationLoss", "totalElevationLoss"]);
    if (hmAb != null && hmAb >= 0) detail.hoehenmeterAb = Math.round(hmAb);

    const kadenz = zahl(uebersicht, [
      "averageRunningCadenceInStepsPerMinute",
      "averageBikingCadenceInRevPerMinute",
      "averageSwimCadenceInStrokesPerMinute",
      // Vermutung, am 24.12.2026 ohne Zugang nicht pruefbar: die Uebersicht einer Einheit nennt sie wohl kuerzer als die Liste.
      "averageRunCadence",
      "averageBikeCadence",
      "averageCadence",
    ]);
    if (kadenz != null && kadenz > 0) detail.trittfrequenz = Math.round(kadenz);

    // Garmin nennt den aeroben Trainingseffekt je nach Version anders; beide
    // Werte liegen auf einer Skala von 0 bis 5.
    const aerob = zahl(uebersicht, ["aerobicTrainingEffect", "trainingEffect"]);
    if (aerob != null && aerob >= 0 && aerob <= 5.5) detail.trainingseffektAerob = runde1(aerob) ?? undefined;
    const anaerob = zahl(uebersicht, ["anaerobicTrainingEffect"]);
    if (anaerob != null && anaerob >= 0 && anaerob <= 5.5) detail.trainingseffektAnaerob = runde1(anaerob) ?? undefined;

    // Startzeit: LOKAL bevorzugt. activities.date hat nur Tagesaufloesung —
    // erst mit der Uhrzeit weiss der Coach, ob eine Einheit heute schon war
    // oder noch bevorsteht (Vorher/Nachher-Regel im System-Prompt).
    const start = text(uebersicht, ["startTimeLocal", "startTimeGMT"]);
    if (start) detail.startZeit = start;

    // Leistung aus derselben Antwort. Garmin nennt die Felder je nach Version
    // unterschiedlich, deshalb wie ueberall hier eine Kandidatenliste statt
    // eines festen Namens. Plausibilitaetsband gegen falsch getroffene Felder:
    // unter 1 W ist "kein Wert", ueber 2500 W kann kein Ausdauersportler.
    const w = (kandidaten: string[]) => {
      const v = zahl(uebersicht, kandidaten);
      return v != null && v > 0 && v < 2500 ? Math.round(v) : null;
    };
    watt.avg = w(["avgPower", "averagePower"]);
    watt.norm = w(["normPower", "normalizedPower"]);
    watt.max = w(["maxPower", "maximumPower"]);

    // Selbsteinschaetzung von der Uhr — siehe leseSelbstEinschaetzung.
    selbst = leseSelbstEinschaetzung(uebersicht);
  }

  // --- 2) Zeit je Herzfrequenzzone (Garmins Geraeteeinteilung) ---
  //
  // Hier stand frueher: 'macht die 80/20-Regel ueberhaupt pruefbar'. Das war
  // falsch. Garmin liefert Minuten je Zonennummer aus der Einteilung, die auf
  // dem GERAET des Athleten hinterlegt ist. Die 80/20-Regel meint dagegen
  // 'unterhalb der ersten Schwelle', und unser eigenes Zonenmodell rechnet in
  // Prozent der LTHR (components/analytics/klartext/ZonenHeute.tsx). Ob Garmins Grenze
  // zwischen Z2 und Z3 dort liegt, weiss niemand — deshalb gehen die Grenzen
  // jetzt mit, und die Zeile nennt sie statt eines abgeleiteten Prozentwerts.
  const zonen = await hole("Herzfrequenzzonen", `/activity-service/activity/${aktivitaetsId}/hrTimeInZones`);
  const zonenListe = leseZonen(zonen, "bpm");
  if (zonenListe.length) detail.zonenMinuten = zonenListe;

  // --- 3) Runden: der Soll-Ist-Abgleich einer Intervall-Einheit ---
  const splits = await hole("Runden", `/activity-service/activity/${aktivitaetsId}/splits`);
  const runden = leseRunden(splits);
  if (runden.length) detail.runden = runden;

  // --- 4) Wetter: erklaert hohen Puls bei normalem Tempo ---
  const wetter = await hole("Wetter", `/activity-service/activity/${aktivitaetsId}/weather`);
  const gelesen = leseWetter(wetter);
  if (gelesen) detail.wetter = gelesen;

  // --- 5) Kraftsaetze: NUR bei Kraft — sonst antwortet Garmin ohnehin leer ---
  if (istKraftEinheit(opts.typ)) {
    const saetze = await hole("Kraftsaetze", `/activity-service/activity/${aktivitaetsId}/exerciseSets`);
    const gelesenSaetze = leseKraftSaetze(saetze);
    if (gelesenSaetze.length) detail.kraftSaetze = gelesenSaetze;
  }

  // --- 6) Leistungszonen: NUR Rad UND nur wenn eine FTP bekannt ist ---
  // Ohne FTP hat Garmin keine Zonengrenzen, die Antwort waere leer — der
  // Abruf waere dann eine Anfrage ins Nichts.
  if (istRadEinheit(opts.typ) && opts.ftpBekannt) {
    const leistung = await hole("Leistungszonen", `/activity-service/activity/${aktivitaetsId}/powerTimeInZones`);
    const leistungsZonen = leseZonen(leistung, "watt");
    if (leistungsZonen.length) detail.leistungsZonenMinuten = leistungsZonen;
  }

  // --- 7) Die aufgezeichnete Strecke ---
  //
  // NUR BEI EINHEITEN MIT DISTANZ: Krafttraining, Rudergeraet und Schwimmen im
  // Becken haben keine Spur, der Abruf waere eine Anfrage ins Nichts gegen eine
  // inoffizielle Schnittstelle mit hartem Rate-Limit.
  //
  // maxChartSize=0, weil hier AUSDRUECKLICH nur die Spur geholt wird: die
  // Messreihen derselben Antwort (Puls, Watt, Trittfrequenz je Zeitscheibe)
  // brauchen eine eigene Normalisierung — Garmin liefert sie ohne festen
  // Zeitschritt, waehrend WorkoutVerlauf einen voraussetzt. Das ist ein eigener
  // Schritt; ihn hier halb mitzunehmen hiesse, eine Zeitreihe zu speichern,
  // deren Abstaende niemand geprueft hat.
  let route: Route | null = null;
  if (opts.hatDistanz) {
    const spur = await hole("Strecke", `/activity-service/activity/${aktivitaetsId}/details`, {
      maxChartSize: "0",
      maxPolylineSize: String(MAX_POLYLINE_PUNKTE),
    });
    route = leseGarminRoute(spur);
    if (spur && !route) {
      // Antwort da, aber keine Spur lesbar: die tatsaechlichen Schluessel ins
      // Log, statt still nichts zu speichern. Genau so ist beim Tages-
      // Schnappschuss ein falscher Feldname sichtbar geworden.
      const schluessel = istObj(spur) ? Object.keys(spur).join(", ") : typeof spur;
      console.warn(`[garmin] Strecke nicht lesbar fuer ${aktivitaetsId} — Antwort hatte: ${schluessel}`);
    }
  }

  const hatInhalt = Object.keys(detail).length > 0;
  return { detail: hatInhalt ? detail : null, route, avgHr, watt, selbst, erfolgreich, fehlgeschlagen, leer };
}

/**
 * Wie viele Streckenpunkte Garmin liefern soll.
 *
 * 4000 ist der Wert, den auch die Katalog-Probe auf /admin benutzt. Nach dem
 * Ausduennen auf 10-m-Raster (lib/route.ts) bleiben davon bei einer normalen
 * Laufrunde deutlich weniger uebrig — die Zahl ist die Obergrenze dessen, was
 * Garmin schickt, nicht dessen, was wir speichern.
 */
const MAX_POLYLINE_PUNKTE = 4000;

/**
 * Die Spur aus Garmins Detail-Antwort lesen — tolerant, wie alles hier.
 *
 * Garmin legt sie unter geoPolylineDTO.polyline als Liste von Punkten mit
 * lat/lon (dazu altitude, time, distance, die wir nicht brauchen). Die
 * Feldnamen stammen aus dem dokumentierten Katalog-Eintrag und aus dem, was
 * das Live-Werkzeug bereits von diesem Endpunkt liest — NICHT aus einer
 * eigenen Messung: der Produktions-Vault ist von der Entwicklungsumgebung aus
 * bewusst nicht zu oeffnen. Passt die Form nicht, bleibt die Route null und
 * der Aufrufer schreibt die tatsaechlichen Schluessel ins Log.
 */
export function leseGarminRoute(payload: unknown): Route | null {
  if (!istObj(payload)) return null;
  const dto = payload.geoPolylineDTO ?? payload.geoPolyline ?? null;
  const liste = istObj(dto) ? dto.polyline : null;
  if (!Array.isArray(liste)) return null;
  const punkte = liste.map((p) => {
    if (!istObj(p)) return null;
    // Garmin schreibt lat/lon; andere Schreibweisen kosten nichts und fangen
    // eine Umbenennung ab, ohne etwas zu erfinden.
    const lat = zahlAus(p.lat ?? p.latitude);
    const lon = zahlAus(p.lon ?? p.longitude ?? p.lng);
    return lat != null && lon != null ? { lat, lon } : null;
  });
  return baueRoute(punkte.filter((p) => p !== null), "garmin");
}

function zahlAus(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/**
 * Zonen-Antwort lesen — gleiche Form fuer Puls- und Leistungszonen.
 *
 * Die GRENZEN gehen mit, weil sie in derselben Antwort stehen — kein
 * zusaetzlicher Abruf noetig; das Live-Werkzeug liest zoneLowBoundary aus
 * demselben Endpunkt. Ohne sie sagt eine Zonennummer nur etwas ueber die
 * Einteilung des Geraets, nicht ueber die Schwelle des Athleten.
 *
 * @param einheit Pflicht, weil dieselbe Struktur Puls UND Watt traegt.
 */
function leseZonen(daten: unknown, einheit: "bpm" | "watt"): GarminZonenMinuten[] {
  const liste = Array.isArray(daten) ? daten : istObj(daten) && Array.isArray(daten.zones) ? daten.zones : [];

  // ERST alle Roheintraege sammeln, DANN filtern.
  //
  // Die Obergrenze einer Zone ist die Untergrenze der naechsten. Wuerde erst
  // gefiltert, erbte Z2 die Grenze der verworfenen Z3 — und die Zeile
  // behauptete einen Bereich, den es so nie gab.
  const roh: { zone: number; sek: number; von: number | null }[] = [];
  for (const eintrag of liste as unknown[]) {
    if (!istObj(eintrag)) continue;
    const nr = zahl(eintrag, ["zoneNumber", "zone", "zoneIndex"], 1);
    const sek = zahl(eintrag, ["secsInZone", "secondsInZone", "timeInZone"], 1);
    if (nr == null || sek == null) continue;
    roh.push({ zone: Math.round(nr), sek, von: zahl(eintrag, ["zoneLowBoundary", "lowBoundary"], 1) });
  }
  roh.sort((a, b) => a.zone - b.zone);

  const ergebnis: GarminZonenMinuten[] = [];
  for (const [i, r] of roh.entries()) {
    if (r.sek < 30) continue; // unter einer halben Minute ist Rauschen
    const bis = roh[i + 1]?.von ?? null;
    ergebnis.push({
      zone: r.zone,
      minuten: Math.round(r.sek / 60),
      ...(r.von != null ? { von: Math.round(r.von) } : {}),
      ...(bis != null ? { bis: Math.round(bis) } : {}),
      ...(r.von != null || bis != null ? { einheit } : {}),
    });
  }
  return ergebnis;
}

/** Runden-Antwort lesen (Garmin verpackt sie in lapDTOs). */
function leseRunden(daten: unknown): GarminRunde[] {
  const liste = istObj(daten) && Array.isArray(daten.lapDTOs)
    ? daten.lapDTOs
    : Array.isArray(daten)
      ? daten
      : [];
  const ergebnis: GarminRunde[] = [];
  for (const eintrag of (liste as unknown[]).slice(0, MAX_RUNDEN)) {
    if (!istObj(eintrag)) continue;
    const runde: GarminRunde = {};
    const meter = zahl(eintrag, ["distance"], 1);
    if (meter != null && meter > 0) runde.distanzM = Math.round(meter);
    const sek = zahl(eintrag, ["duration", "movingDuration", "elapsedDuration"], 1);
    if (sek != null && sek > 0) runde.sekunden = Math.round(sek);
    const puls = zahl(eintrag, ["averageHR", "averageHeartRate"], 1);
    if (puls != null && puls > 60 && puls < 260) runde.puls = Math.round(puls);
    // Garmin liefert die Geschwindigkeit in m/s. Pace nur dort ableiten, wo
    // min/km ueberhaupt aussagekraeftig ist — bei einer Radrunde mit 11 m/s
    // waere sie zwar rechenbar, aber niemand liest Radtempo in min/km.
    const speed = zahl(eintrag, ["averageSpeed", "averageMovingSpeed"], 1);
    if (speed != null && speed > 0.5 && speed < 8) {
      runde.paceMinProKm = Math.round((1000 / speed / 60) * 100) / 100;
    }
    if (Object.keys(runde).length) ergebnis.push(runde);
  }
  return ergebnis;
}

/**
 * Wetter-Antwort lesen. Gibt null zurueck, wenn nichts Verwertbares dabei ist.
 *
 * Die Marke `einheit: "C"` sagt den Lesern (lib/wetterPlausibel.ts), dass diese
 * Zeile sicher umgerechnet ist. Ohne sie saehe eine echte Hitze im Dezember
 * (Trainingslager) aus wie eine alte Fahrenheit-Zeile.
 */
export function leseWetter(daten: unknown): GarminWetter | null {
  if (!istObj(daten)) return null;
  const wetter: GespeichertesWetter = {};
  const temp = celsius(zahl(daten, ["temp", "temperature"], 2));
  if (temp != null) wetter.tempC = temp;
  const gefuehlt = celsius(zahl(daten, ["apparentTemp", "feelsLikeTemperature"], 2));
  if (gefuehlt != null) wetter.gefuehltC = gefuehlt;
  if (temp != null || gefuehlt != null) wetter.einheit = "C";
  const feuchte = zahl(daten, ["relativeHumidity", "humidity"], 2);
  if (feuchte != null && feuchte >= 0 && feuchte <= 100) wetter.feuchte = Math.round(feuchte);
  // Wind als LESBARER TEXT statt zwei Zahlen: Garmin liefert Geschwindigkeit
  // und Himmelsrichtung getrennt, der Coach braucht aber nur "18 km/h NW".
  const wind = zahl(daten, ["windSpeed"], 2);
  const richtung = text(daten, ["windDirectionCompassPoint"], 2);
  if (wind != null && wind >= 0) wetter.wind = `${Math.round(wind)} km/h${richtung ? ` ${richtung}` : ""}`;
  return Object.keys(wetter).length ? wetter : null;
}

/** Kraftsaetze lesen — nur echte Arbeitssaetze, keine Pausen. */
function leseKraftSaetze(daten: unknown): GarminKraftSatz[] {
  const liste = istObj(daten) && Array.isArray(daten.exerciseSets)
    ? daten.exerciseSets
    : Array.isArray(daten)
      ? daten
      : [];
  const ergebnis: GarminKraftSatz[] = [];
  for (const eintrag of liste as unknown[]) {
    if (!istObj(eintrag)) continue;
    // Garmin markiert Pausen als eigene "Saetze" vom Typ REST — die haben
    // keine Wiederholungen und wuerden die Liste nur aufblaehen.
    const setTyp = text(eintrag, ["setType"], 1)?.toUpperCase();
    if (setTyp === "REST") continue;
    const satz: GarminKraftSatz = {};
    // Der Uebungsname sitzt in einer Unterliste (exercises[0].category/name).
    const uebungen = Array.isArray(eintrag.exercises) ? eintrag.exercises : [];
    const name = text(uebungen[0], ["name", "category"], 2) ?? text(eintrag, ["exerciseName"], 1);
    if (name) satz.uebung = name.replace(/_/g, " ").toLowerCase();
    const wdh = zahl(eintrag, ["repetitionCount", "reps"], 1);
    if (wdh != null && wdh > 0) satz.wiederholungen = Math.round(wdh);
    const kg = kraftGewichtKg(zahl(eintrag, ["weight"], 1));
    if (kg != null) satz.gewichtKg = kg;
    const dauer = zahl(eintrag, ["duration"], 1);
    if (dauer != null && dauer > 0) satz.dauerSek = Math.round(dauer);
    // Ein Satz ohne Uebung UND ohne Wiederholungen sagt nichts aus.
    if (satz.uebung || satz.wiederholungen) ergebnis.push(satz);
  }
  return ergebnis;
}

/** Was ein Durchlauf ueber alle offenen Einheiten erledigt hat. */
export type DetailLaufErgebnis = {
  /** Wie viele Einheiten bearbeitet wurden (auch die ohne Ergebnis). */
  bearbeitet: number;
  /** Davon mit tatsaechlich gespeichertem Detail. */
  gespeichert: number;
  /** Nachgeholte Streckenspuren fuer bereits bearbeitete Einheiten. */
  routen: number;
  /** Abbruch wegen Garmins Rate-Limit — der Rest folgt beim naechsten Lauf. */
  rateLimit: boolean;
  fehler: string[];
};

/**
 * Bis zu N noch unbearbeitete Garmin-Einheiten nachtragen.
 *
 * Gedacht als Anhaengsel an den bestehenden Garmin-Sync. Steady State: es gibt
 * meistens nichts zu tun (der Rueckstand aus der Vergangenheit wird ueber
 * mehrere Durchlaeufe abgetragen, ein paar Einheiten pro Sync).
 *
 * ABSCHLUSS-REGEL (siehe MAX_DETAIL_VERSUCHE): Hat Garmin ueberhaupt
 * geantwortet — auch mit "dazu habe ich nichts" —, gilt die Einheit als
 * erledigt. Ist dagegen JEDE Abfrage fehlgeschlagen, wird nur ein Versuch
 * hochgezaehlt und die Einheit kommt wieder; endgueltig abgeschlossen wird sie
 * erst nach dem dritten vergeblichen Anlauf.
 */
export async function verarbeiteOffeneAktivitaeten(
  userId: string,
  opts: { limit?: number; ftpBekannt?: boolean; sessionBereit?: boolean } = {},
): Promise<DetailLaufErgebnis> {
  const ergebnis: DetailLaufErgebnis = { bearbeitet: 0, gespeichert: 0, routen: 0, rateLimit: false, fehler: [] };

  // Der Rohabruf braucht ein gueltiges Token. Wird die Funktion aus dem Sync
  // heraus aufgerufen, ist die Sitzung schon wiederhergestellt — dann spart
  // sessionBereit den doppelten Aufbau.
  if (!opts.sessionBereit) {
    const restored = await restoreGarminSession(userId);
    if ("error" in restored) {
      ergebnis.fehler.push(restored.error);
      return ergebnis;
    }
  }

  const offene = await getActivitiesOhneDetail(userId, opts.limit ?? MAX_EINHEITEN_PRO_LAUF);
  for (const aktivitaet of offene) {
    const externalId = aktivitaet.externalId;
    if (!externalId) continue; // kann nach dem Filter der Abfrage nicht auftreten
    const id = garminAktivitaetsId(externalId);
    if (!id) {
      // Ohne Garmin-ID gibt es nichts abzurufen — trotzdem als erledigt
      // vermerken, sonst steht die Zeile in jedem Durchlauf wieder vorne.
      await setActivityGarminDetail(userId, externalId, null);
      continue;
    }
    try {
      const { detail, route, avgHr, watt, selbst, erfolgreich, leer, fehlgeschlagen } = await fetchGarminActivityDetail(userId, id, {
        typ: aktivitaet.type,
        ftpBekannt: opts.ftpBekannt,
        // Ohne Distanz gibt es keine Spur — Kraft, Rudergeraet, Beckenschwimmen.
        hatDistanz: (aktivitaet.distanceKm ?? 0) > 0.3,
      });
      // Hat Garmin ueberhaupt geantwortet? "Leer" zaehlt dazu — das heisst
      // "zu dieser Einheit gibt es das nicht", also nichts, was ein zweiter
      // Versuch aendern wuerde.
      const geantwortet = erfolgreich.length > 0 || leer.length > 0;
      if (geantwortet) {
        await setActivityGarminDetail(userId, externalId, detail, { avgHr, watt, selbst, route });
        ergebnis.bearbeitet += 1;
        if (detail) ergebnis.gespeichert += 1;
      } else {
        // Kein einziger Abruf ist durchgekommen: sehr wahrscheinlich Netz oder
        // Token, nicht diese Einheit. Versuch hochzaehlen statt sie fuer immer
        // abzuschreiben.
        const versuche = (aktivitaet.garminDetail?.versuche ?? 0) + 1;
        const aufgeben = versuche >= MAX_DETAIL_VERSUCHE;
        await setActivityGarminDetail(userId, externalId, { versuche }, { erledigt: aufgeben });
        ergebnis.bearbeitet += 1;
        if (aufgeben) {
          ergebnis.fehler.push(`${aktivitaet.title}: nach ${versuche} Versuchen aufgegeben.`);
        }
      }
      if (fehlgeschlagen.length) ergebnis.fehler.push(`${aktivitaet.title}: ${fehlgeschlagen.join("; ")}`);
    } catch (err) {
      if (err instanceof GarminRateLimitError) {
        // SOFORT abbrechen und NICHTS vermerken: die Einheit soll beim
        // naechsten Durchlauf regulaer erneut drankommen. Ein Rate-Limit ist
        // kein Fehler dieser Einheit.
        ergebnis.rateLimit = true;
        ergebnis.fehler.push("Garmin-Rate-Limit erreicht — Rest folgt beim naechsten Durchlauf.");
        break;
      }
      ergebnis.fehler.push(`${aktivitaet.title}: ${err instanceof Error ? err.message : String(err)}`);
      // Kein Vermerk: ein unerwarteter Fehler (Netz, Token) soll die Einheit
      // nicht dauerhaft als "versucht" abstempeln.
    }
  }

  // --- Nachlauf: Strecken fuer Einheiten, die ihr Detail schon haben ---
  //
  // Als die Spur dazukam, trug jede bestehende Einheit bereits einen
  // garminDetailAt — die Schleife oben sieht sie deshalb nie wieder. Ohne
  // diesen Block bekaeme der gesamte Bestand nie eine Karte.
  //
  // EIN Abruf je Einheit, wenige je Durchlauf: der Bestand arbeitet sich damit
  // ueber Tage ab, statt Garmins inoffizielle Schnittstelle in einem Schwung
  // mit hunderten Anfragen zu treffen. Ein Rate-Limit bricht sofort ab.
  if (!ergebnis.rateLimit) {
    const ohneRoute = await getActivitiesOhneRoute(userId, ROUTEN_NACHLAUF_PRO_LAUF, ROUTEN_NACHLAUF_TAGE);
    for (const aktivitaet of ohneRoute) {
      const id = garminAktivitaetsId(aktivitaet.externalId);
      if (!id) continue;
      try {
        const spur = await garminRawGetAny(userId, `/activity-service/activity/${id}/details`, {
          maxChartSize: "0",
          maxPolylineSize: String(MAX_POLYLINE_PUNKTE),
        });
        const route = leseGarminRoute(spur);
        if (route) {
          await setActivityRoute(userId, aktivitaet.externalId!, route);
          ergebnis.routen += 1;
        } else {
          // Keine Spur (Indoor-Einheit, alte Aufzeichnung ohne GPS): eine
          // leere Route vermerken, sonst steht die Zeile in JEDEM Durchlauf
          // wieder vorne und verbraucht dauerhaft Anfragen.
          await setActivityRoute(userId, aktivitaet.externalId!, LEERE_ROUTE);
        }
      } catch (err) {
        if (err instanceof GarminRateLimitError) {
          ergebnis.rateLimit = true;
          break;
        }
        // Wie oben: kein Vermerk, damit ein Netzaussetzer die Einheit nicht
        // dauerhaft von der Karte ausschliesst.
        ergebnis.fehler.push(`Strecke ${aktivitaet.title}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  return ergebnis;
}

/**
 * Wie viele Strecken ein Durchlauf nachholt und wie weit zurueck.
 *
 * 5 je Lauf bei einem Cron-Takt von 10 Minuten ist schnell genug, um einen
 * Bestand von rund 300 Einheiten in gut zehn Stunden aufzuarbeiten, und
 * langsam genug, dass Garmins Anti-Bot-System keinen Schwung sieht. 120 Tage
 * decken die Saison ab, um die es beim Zurueckblaettern geht.
 */
const ROUTEN_NACHLAUF_PRO_LAUF = 5;
const ROUTEN_NACHLAUF_TAGE = 120;

/**
 * Der Vermerk "geprueft, keine Spur" — die Erklaerung steht bei leereRoute()
 * in lib/route.ts, weil der Strava-Nachlauf denselben Vermerk setzt.
 */
const LEERE_ROUTE: Route = leereRoute("garmin");

/**
 * Eine Zeile fuer den Coach-Kontext: die Zonen-Aufteilung der letzten Einheit.
 *
 * ── WAS SIE SAGT, UND WAS NICHT ─────────────────────────────────────────
 * Hier stand frueher, die Zeile mache die 80/20-Regel pruefbar, und sie gab
 * dafuer einen Prozentwert aus (Z1+Z2 = locker). Beides ist gestrichen.
 *
 * Garmins Zonennummern kommen aus der Einteilung auf dem GERAET des Athleten.
 * Wir speichern davon nur die Nummer und die Minuten — die Grenzen standen
 * nirgends. Ob Garmins Z2/Z3-Grenze mit der ersten Schwelle zusammenfaellt,
 * auf die sich die 80/20-Regel bezieht, ist damit unbekannt. Unser eigenes
 * Zonenmodell rechnet in Prozent der LTHR und kommt fast sicher woanders raus.
 *
 * Ein zu niedrig gemeldeter Locker-Anteil haette einen korrekt polarisiert
 * trainierenden Athleten aufgefordert, noch lockerer zu laufen. Deshalb
 * stehen jetzt die MINUTEN und die GRENZEN da — Fakten, aus denen der Coach
 * bei Bedarf selbst schliessen kann — und kein Urteil.
 *
 * Bewusst NUR diese eine Zeile aus dem ganzen Detail. Alles Uebrige gehoert
 * in die Datenbank, auf /analytics und ins Live-Werkzeug, nicht in einen
 * Prompt, der bei JEDER Nachricht bezahlt wird.
 */
export function renderZonenZeile(
  detail: GarminActivityDetail | null | undefined,
  titel?: string | null,
  datum?: string | null,
): string {
  const zonen = detail?.zonenMinuten;
  if (!zonen?.length) return "";
  const gesamt = zonen.reduce((s, z) => s + z.minuten, 0);
  if (gesamt < 5) return "";
  // Mit Grenzen, wo sie vorliegen: eine bpm-Angabe kann nicht als
  // physiologische Schwelle missverstanden werden, eine Zonennummer schon.
  // Altbestand ohne Grenzen rendert weiterhin nur die Minuten.
  const teile = zonen.map((z) => {
    const bereich =
      z.von != null && z.bis != null
        ? ` ${z.von}-${z.bis}`
        : z.von != null
          ? ` ab ${z.von}`
          : "";
    return `Z${z.zone}${bereich} ${z.minuten}`;
  });
  const einheit = zonen.find((z) => z.einheit)?.einheit;
  // Das DATUM gehoert dazu, nicht nur der Titel: gerendert wird die neueste
  // Einheit MIT Detail, und das muss nicht die neueste Einheit sein. Schlaegt
  // der Detailabruf der tatsaechlich letzten Einheit fehl, beschriebe die
  // Zeile sonst eine aeltere als "letzte" — acht Zeichen gegen eine falsche
  // Zuordnung sind ein guter Tausch.
  const kennung = [datum, titel].filter(Boolean).join(", ");
  // KEIN abgeleiteter Locker-Anteil mehr — siehe der Kommentar oben.
  const zusatz = einheit ? ` ${einheit} (Garmins Geraeteeinteilung)` : " Min (Garmins Geraeteeinteilung, nicht LIT/HIT nach Abschnitt 2)";
  return `- Garmin-Zonen${kennung ? ` (${kennung})` : ""}: ${teile.join(", ")}${zusatz}`;
}

/**
 * Garmins EIGENE Beurteilung der letzten Einheit, plus die zwei Zahlen, die
 * ein scheinbar schlechtes Tempo erklaeren.
 *
 * WARUM DAS DAZUGEHOERT: Der Trainingseffekt ist Garmins Urteil ueber genau
 * diese Einheit, gerechnet aus der Rohaufzeichnung der Uhr — dieselbe Klasse
 * wie der Trainingsstatus, den der System-Prompt bereits ueber unsere eigene
 * Schaetzung stellt. Er trennt ausserdem einen Intervall- von einem Dauerlauf
 * (anaerober Anteil), was aus Distanz und Dauer allein nicht hervorgeht.
 * Hoehenmeter und Hitze sind die haeufigsten Gruende, warum eine Einheit
 * langsamer war als geplant — ohne sie liest der Coach ein Formtief in etwas
 * hinein, das schlicht ein Berg bei 31 Grad war.
 *
 * Bewusst EINE Zeile und nur fuer die neueste Einheit: jede Zeile hier wird
 * bei jeder Nachricht bezahlt. Runden, Kalorien und Kraftsaetze bleiben
 * draussen — die holt das Live-Werkzeug auf Nachfrage.
 */
export function renderEinheitUrteil(
  detail: GarminActivityDetail | null | undefined,
  /** Datum, Typ und Titel, wo sie da sind: das Wetter gilt nicht unter Dach (lib/wetterPlausibel.ts). */
  einheit: { date?: string | null; type?: string | null; title?: string | null } = {},
): string {
  if (!detail) return "";
  const teile: string[] = [];
  const te = detail.trainingseffektAerob;
  const teAn = detail.trainingseffektAnaerob;
  // Garmins Skala ist 1.0-5.0; 0 heisst "nicht bewertet", nicht "keine Wirkung".
  if (te != null && te > 0) {
    teile.push(`Trainingseffekt aerob ${te.toFixed(1)}/5`);
    if (teAn != null && teAn > 0) teile.push(`anaerob ${teAn.toFixed(1)}/5`);
  }
  if (detail.maxHr != null) teile.push(`Max-Puls ${detail.maxHr} bpm`);
  const hoehe = hoehenText({ type: einheit.type ?? "", title: einheit.title, garminDetail: detail });
  if (hoehe) teile.push(hoehe);
  // Wetter nur, wenn es die Einheit wirklich beeinflusst hat.
  const t = temperaturDerEinheit({ ...einheit, garminDetail: detail });
  if (t != null && (t >= 25 || t <= 2)) teile.push(`${t}°C`);
  return teile.length ? `- Urteil der Uhr zur letzten Einheit: ${teile.join(", ")}` : "";
}

/**
 * Die Runden einer Einheit als EINE Prompt-Zeile — fuer die Bewertung nach
 * dem Training.
 *
 * Genau dafuer werden die Runden geholt ("der Soll-Ist-Abgleich einer
 * Intervall-Einheit", siehe fetchGarminActivityDetail), aber sie erreichten
 * bis zum 30.08. keinen einzigen Prompt: der Coach bewertete ein
 * Intervalltraining, ohne die Intervalle je zu sehen — ob die 6x800 getroffen
 * wurden, stand nur in der Datenbank.
 *
 * Tempo ueber formatTempo, weil die Einheit an der Sportart haengt (die
 * 55-km/h-Lehre: eine Rad-Pace in min/km liest niemand richtig). Eine
 * einzelne Runde traegt nichts (das ist die Gesamtzeit).
 *
 * Bis zum 24.12.2026 standen hier hoechstens 16 Runden und dahinter
 * "(+66 weitere)". Der Coach urteilte damit ueber ein Training mit 3x 13x 30/15
 * nach den ersten acht Wiederholungen ("zu schnell angezogen") und sah die
 * zweite und dritte Serie nicht. Bei einem Marathon endete sein Bild bei Kilometer 16.
 */
const RUNDEN_EINZELN = 30;
const RUNDENART = { aufwaermen: "Aufwärmen", belastung: "Belastung", pause: "Pause", cooldown: "Cool-down" } as const;
/** Wer ausdruecklich nach den Runden fragt, bekommt die ganze Liste, solange sie lesbar bleibt. */
export const RUNDEN_AUF_ANFRAGE = 100;

/** `mitAllem`: je Runde auch Laufdynamik, Atmung, Maximalwerte ... (rundenMehr, lib/einheitWerte.ts). */
export function renderRunden(detail: GarminActivityDetail | null | undefined, typ?: string | null, einzelnBis = RUNDEN_EINZELN, mitAllem = false): string {
  const runden = detail?.runden ?? [];
  if (runden.length < 2) return "";
  const mehr = (mitAllem && detail?.rundenMehr) || [];
  const gerafft = runden.length > einzelnBis ? rundenGerafft(runden, typ ?? "", mehr) : null;
  if (gerafft) return `- Runden: ${gerafft}`;
  const rest = runden.length > einzelnBis ? ` (+${runden.length - einzelnBis} weitere, hier nicht gezeigt)` : "";
  const zeile = (r: GarminRunde, i: number) => {
    const dazu = rundeWerteText(mehr[i], typ ?? "");
    return `${i + 1}. ${rundeText(r, typ ?? "")}${dazu ? ` (${dazu})` : ""}`;
  };
  return `- Runden: ${runden.slice(0, einzelnBis).map(zeile).join(" | ")}${rest}`;
}

const gemessen = (x: number | null | undefined): x is number => x != null && x > 0;

function rundeText(r: GarminRunde, typ: string): string {
  return [
    r.art ? RUNDENART[r.art] : "",
    // Ab ~950 m als Kilometer: "1.00 km" liest sich besser als "1003 m",
    // waehrend ein 400er-Intervall als "400 m" stehen bleibt.
    gemessen(r.distanzM) ? (r.distanzM >= 950 ? `${(r.distanzM / 1000).toFixed(2)} km` : `${Math.round(r.distanzM)} m`) : "",
    gemessen(r.sekunden) ? dauerText(r.sekunden) : "",
    gemessen(r.paceMinProKm) ? formatTempo(r.paceMinProKm, typ) : "",
    gemessen(r.watt) && classifySport(typ) === "ride" ? `${Math.round(r.watt)} W` : "",
    gemessen(r.puls) ? `${Math.round(r.puls)} bpm` : "",
    gemessen(r.frequenz) ? frequenzText(r.frequenz, typ) : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Der Schnitt mehrerer Runden, nach Zeit gewichtet. Eine Groesse zaehlt nur, wenn die meisten Runden sie tragen. */
function schnittText(runden: GarminRunde[], typ: string): string {
  const mittel = (wert: (r: GarminRunde) => number | undefined): number | undefined => {
    const paare = runden.flatMap((r) => {
      const w = wert(r);
      return gemessen(w) && gemessen(r.sekunden) ? [[w, r.sekunden]] : [];
    });
    if (paare.length * 2 <= runden.length) return undefined;
    return paare.reduce((s, [w, sek]) => s + w * sek, 0) / paare.reduce((s, [, sek]) => s + sek, 0);
  };
  const kmProMin = mittel((r) => (gemessen(r.paceMinProKm) ? 1 / r.paceMinProKm : undefined));
  return rundeText(
    { paceMinProKm: kmProMin && 1 / kmProMin, watt: mittel((r) => r.watt), puls: mittel((r) => r.puls), frequenz: mittel((r) => r.frequenz) },
    typ,
  );
}

/** Runden gleicher Dauer oder Strecke zusammen (39x 0:30, 38x 0:15), mit Verlauf. null, wenn kein Muster da ist. */
function rundenGerafft(alle: GarminRunde[], typ: string, mehr: GarminRundeMehr[] = []): string | null {
  // Von Hand gedrueckt oder per GPS gemessen sitzt keine Runde ganz genau.
  const gleich = (a: number | undefined, b: number | undefined, spiel: number) =>
    gemessen(a) && gemessen(b) && Math.abs(a - b) <= Math.max(spiel, a * 0.02);
  // Unter fuenf Sekunden war es ein doppelter Druck auf die Rundentaste.
  let offen = alle.map((r, i) => ({ r, nr: i + 1 })).filter(({ r }) => !gemessen(r.sekunden) || r.sekunden >= 5);
  const gruppen: { mass: number | null; text: (name: string) => string }[] = [];
  const mass = rundenMass(alle, typ);
  let zusammen = 0;
  while (gruppen.length < 4) {
    let beste: typeof offen = [];
    let feld: "sekunden" | "distanzM" = "sekunden";
    for (const { r } of offen) {
      const zeit = offen.filter((x) => gleich(r.sekunden, x.r.sekunden, 1));
      const weg = offen.filter((x) => gleich(r.distanzM, x.r.distanzM, 2));
      if (zeit.length > beste.length) [beste, feld] = [zeit, "sekunden"];
      if (weg.length > beste.length) [beste, feld] = [weg, "distanzM"];
    }
    if (beste.length < 3) break;
    const gruppe = beste.map((x) => x.r);
    const laenge = gruppe.map((r) => r[feld] ?? 0).sort((a, b) => a - b)[Math.floor(gruppe.length / 2)];
    const schnitt = schnittText(gruppe, typ);
    const art = gruppe.every((r) => r.art === gruppe[0].art) ? gruppe[0].art : undefined;
    const technik = (g: typeof beste) => schrittText(schrittMittel(g.map((x) => mehr[x.nr - 1])));
    const drittel = Math.round(gruppe.length / 3);
    const verlauf = [beste.slice(0, drittel), beste.slice(drittel, -drittel), beste.slice(-drittel)].map((g) =>
      [schnittText(g.map((x) => x.r), typ), technik(g)].filter(Boolean).join(", "),
    );
    const kopf = `${gruppe.length}x ${rundeText({ art, [feld]: laenge }, typ)}`;
    const rest =
      (schnitt ? `: Ø ${schnitt}${spanne(gruppe, typ)}` : "") +
      (technik(beste) ? `, ${technik(beste)}` : "") +
      (schnitt && gruppe.length >= 6 ? `, erstes bis letztes Drittel ${verlauf.join(" → ")}` : "");
    gruppen.push({ mass: art ? null : gruppe.reduce((s, r) => s + mass(r), 0) / gruppe.length, text: (name) => kopf + name + rest });
    zusammen += gruppe.length;
    offen = offen.filter((x) => !beste.includes(x));
  }
  if (zusammen * 2 < alle.length) return null;
  // Ohne Kennzeichnung der Uhr zaehlte das Modell die Pausen zu den schnellen Runden (Probe vom 24.12.2026).
  const schnellste = Math.max(0, ...gruppen.map((x) => x.mass ?? 0));
  const schnell = (m: number) => m * STARTWERTE.messen.wechselFaktor > schnellste;
  const beides = schnellste > 0 && gruppen.some((x) => x.mass != null && !schnell(x.mass));
  const teile = gruppen.map((x) => x.text(!beides || x.mass == null ? "" : schnell(x.mass) ? " (die schnellen)" : " (die langsamen dazwischen)"));
  const lange = new Set([...offen].sort((a, b) => (b.r.sekunden ?? 0) - (a.r.sekunden ?? 0)).slice(0, 6));
  if (offen.length) {
    const rest = offen.length > lange.size ? `; dazu ${offen.length - lange.size} kürzere` : "";
    teile.push(`einzeln: ${offen.filter((x) => lange.has(x)).map((x) => `Nr. ${x.nr} ${rundeText(x.r, typ)}`).join("; ")}${rest}`);
  }
  return `${alle.length}, gleich lange zusammengefasst: ${teile.join(" | ")}`;
}

/** Die schnellste und die langsamste Runde einer Gruppe, beim Rad mit Leistungsmesser die Watt. */
function spanne(runden: GarminRunde[], typ: string): string {
  for (const feld of ["watt", "paceMinProKm"] as const) {
    const werte = runden.map((r) => r[feld]).filter(gemessen);
    if (werte.length < 2) continue;
    const [von, bis] = [Math.min(...werte), Math.max(...werte)].map((w) => rundeText({ [feld]: w }, typ));
    if (von && von !== bis) return ` (${von} bis ${bis})`;
  }
  return "";
}
