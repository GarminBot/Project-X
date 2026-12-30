// Der EINE Ort, an dem entschieden wird, ob eine ungefragte Nachricht rausgeht.
//
// WARUM ZENTRAL: Vorher gab es dieselbe Fälligkeitslogik zweimal — einmal im
// Cron, einmal hier für den Nachhol-Lauf. Zwei Kopien derselben Regeln, die
// unabhängig voneinander laufen konnten. Ergebnis live: zwei Alarm-Nachrichten
// über denselben Schlafwert, abgeschickt in DERSELBEN Sekunde (05:04:15). Der
// Cron ruft jetzt genau diese Funktion auf, für jeden Athleten einzeln.
//
// DREI SCHUTZSCHICHTEN gegen doppelte oder verfrühte Nachrichten:
//  1. Aufwach-Prüfung (lib/engines/wake.ts) — nie vor der Wunschzeit, und der
//     Schlafwert muss fertig geschrieben sein.
//  2. Atomare Reservierung in der Datenbank (repo.claimNotification) — wirkt
//     über Serverless-Invocations hinweg, im Gegensatz zu einem Set im
//     Prozessspeicher.
//  3. Decision Engine — entscheidet, ob es überhaupt etwas zu sagen gibt.

import { fristVorschau, mitSpur, spurAbschluss } from "./llm/kontext";
import { MORGENGRUSS_FRIST_NOETIG_MS } from "./cronBudget";
import { after } from "next/server";
import { publicAppUrl } from "./appUrl";
import { internerAuthHeader, internesGeheimnis } from "./internalAuth";
import { sendMorningBriefing, type BriefingResult } from "./briefing";
import { nimmTokenSpur } from "./coach";
import { KEIN_KANAL, zustellen, zustellwege } from "./deliver";
import { dispatchWatchSync } from "./plan";
import { checkHealthAlerts } from "./healthAlert";
import { checkNutritionSufficiency } from "./nutrition";
import { darfScreeningRaus, pruefeScreeningAngebote, waehleAngebot } from "./screeningAngebote";
import { testSperreAusRegel } from "./festeRegeln";
import { RUHE_AB_STUNDE, RUHE_BIS_STUNDE } from "./scheduleTool";
import { leseGeschlecht } from "./geschlecht";
import { pruefeAufwachen } from "./engines/wake";
import { istBestaetigt, schlafNorm } from "./engines/schlafGuete";
import { aktivitaetAmMorgen, nachtTraegt } from "./nachtLage";
import { nachreichenFaellig, nachreichText } from "./nachtNachreichen";
import { MANUAL_SOURCE } from "./sourcePriority";
import { APPLE_HEALTH_QUELLE } from "./syncAnstoss";
import { pruefeSyncAnstoss } from "./syncAnstossLauf";
import { ladeErholung } from "./erholungLaden";
import { erholungText } from "./readiness";
import { pruefeKorrektur, nachKorrektur } from "./schlafKorrektur";
import { nochTraining } from "./tagesStand";
import { coachQuelle, mitQuelle } from "./coachQuelle";
import { ladeEngineSettings } from "./engines/settings";
import { loadAthleteState, type AthleteState } from "./engines/state";
import {
  claimNotification,
  confirmNotification,
  getAthleteProfile,
  getGarminAutoPush,
  getHealthMetricForDate,
  hatKuerzlichSchlafGemeldet,
  hasPendingWatchWorkouts,
  markNutritionCheckSent,
  recordProactiveRun,
  getProactiveRun,
  merkeRedsBeobachtung,
  releaseNotification,
  updateAthleteProfile,
} from "./repo";
import { hatNachzubesserndeUhrEinheiten, ohneGarminVerbindung, raeumeWatchWaisen } from "./garminWorkouts";
import { pruefeGeburtstagsgruss } from "./geburtstagsgruss";
import { pruefeBewertungsfrage } from "./bewertungFrage";
import { currentTimeIn, shiftIsoDate, todayIsoIn, todayIsoZurich, zeitzoneOderZurich } from "./time";
import { modellRuht, probezeitFuer } from "./probezeit";
import { datumText } from "./abo";
import { SCHLAF_TRACKING_TAGE } from "./geburtstag";
import { abendHinweisErlaubt, essenHinweiseText } from "./essensvorschlag";
import { antwortZuerst } from "./antwortZuerst";

const NUTRITION_CHECK_HOUR = 18;

/**
 * Ab dieser Ortszeit geht kein Gesundheits-Alarm mehr raus.
 *
 * Der Alarm beurteilt die vergangene NACHT (Schlaf, Ruhepuls, HRV). Trifft er
 * abends ein, kann der Athlet daran nichts mehr aendern — er stoert nur noch.
 * Die Schranke ersetzt die frueher unbeabsichtigte Wirkung des geschlossenen
 * Morgenfensters, das den Alarm ab Mittag komplett verstummen liess.
 */
const ALARM_LETZTE_STUNDE = 20;

/**
 * Darf jetzt ein Gesundheits-Alarm raus?
 *
 * Bewusst eine REINE Funktion: die Entscheidung hat vier Eingaenge und war als
 * verschachtelte if-Kette im Hauptlauf weder les- noch pruefbar — genau dort
 * ist der Fehler unten jahrelang unbemerkt geblieben.
 *
 * DER FEHLER: die Bedingung lautete `if (!wake.bereit) → wartet`. `bereit` ist
 * aber aus ZWEI Gruenden false — "noch zu frueh" (Nacht vorlaeufig, noch nicht
 * lange genug wach) UND "Morgenfenster ist zu". Letzteres gilt ab Mittag fuer
 * den REST DES TAGES. Zusammen mit der zweiten Bedingung (kein Alarm, wenn
 * heute schon ein Morgengruss rausging, und der meldet den ganzen Tag
 * "schon-gesendet") konnte der Alarm fuer jeden Athleten mit aktivem
 * Morgengruss strukturell NIE feuern. Der Kommentar behauptete dagegen, er
 * bleibe "fuer die Tage, an denen ein Wert erst im Lauf des Tages kippt" —
 * dieser Fall war unerreichbar.
 *
 * JETZT: zu frueh blockt weiterhin (ein Alarm, der jemanden weckt, ist keiner).
 * Ein geschlossenes Fenster blockt nicht mehr — dann entscheidet allein, ob
 * heute schon ein Morgengruss ueber dieselbe Nacht rausging, plus eine
 * Abendgrenze.
 */
export function darfAlarmRaus(p: {
  wachBereit: boolean;
  fensterZu: boolean;
  briefing: ProactiveOutcome["briefing"];
  stunde: number;
}): "wartet" | "uebersprungen" | "pruefen" {
  if (!p.wachBereit && !p.fensterZu) return "wartet";
  // Kommt der Morgengruss noch, ist er die Nachricht ueber diese Nacht (R-141): zweimal, am 02.11. und
  // am 16.12.2026, ging der Alarm Sekunden davor raus, mit denselben Zahlen.
  if (p.briefing === "wartet") return "wartet";
  if (p.stunde >= ALARM_LETZTE_STUNDE) return "uebersprungen";
  // Kein Alarm direkt nach dem Morgengruss: beide beurteilen dieselbe Nacht aus
  // denselben Zahlen, und der Morgengruss hat die Ueberlastungs-Pruefung als
  // Pflichtblick im Prompt. "schon-gesendet" MUSS mit hinein — es gilt fuer
  // jeden weiteren Tick desselben Tages, waehrend "gesendet" nur denselben Lauf
  // meint. Ohne das kamen Briefing 07:10 und Alarm 07:20 ueber dieselbe Nacht.
  if (p.briefing === "gesendet" || p.briefing === "schon-gesendet") return "uebersprungen";
  return "pruefen";
}
// Spätestens nach dieser Zeit ohne Hintergrund-Lauf holt ein Seitenaufruf den
// Sync selbst nach. Vom Nutzer gefordert: "mindestens alle 60 Minuten".
// Anspruch des Nutzers: die Daten sollen NIE aelter als 30 Minuten sein,
// solange Garmin nur per Abruf geht (kein Webhook auf der inoffiziellen
// Anbindung). 25 Minuten Schwelle heisst: JEDER Beruehrungspunkt (Dashboard,
// /coach, Telegram-Nachricht, WHOOP-Event) heilt eine Luecke, BEVOR sie die
// 30 Minuten reisst. Vorher lag die Schwelle bei 60 Minuten — der live
// gemeldete Fall (46 Minuten alt, App geoeffnet, trotzdem kein Sync) fiel
// genau in dieses Loch.
const MAX_SYNC_GAP_MS = 25 * 60 * 1000;

// Minutengenau: "07:30" heisst 07:30, nicht 07:00 (frueher zaehlte nur die
// Stunde — eine halbe Wunschzeit ging stillschweigend verloren).
function zeitAus(value: string | null | undefined): { stunde: number; minute: number } | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  const [h, m] = raw.split(":");
  const stunde = Number(h);
  const minute = Number(m ?? "0");
  if (!Number.isFinite(stunde) || stunde < 0 || stunde > 23) return null;
  return { stunde, minute: Number.isFinite(minute) && minute >= 0 && minute <= 59 ? minute : 0 };
}

/** Grund-Text, wenn ein Konto die Einrichtung (/einrichten) noch nicht abgeschlossen hat. */
export const EINRICHTUNG_LAEUFT = "Einrichtung noch nicht abgeschlossen — keine Nachrichten, bis der Athlet fertig ist.";

/**
 * Der Status des Morgengrusses aus dem Ergebnis des Versands.
 *
 * "ausgesetzt" ist KEIN Fehler (27.10.2026): Probezeit abgelaufen oder eine
 * Notbremse. Der Morgenlauf zaehlt nur "fehler" (app/api/cron/morning-briefing)
 * — vorher meldete jedes abgelaufene Konto mit Messenger jeden Morgen einen.
 */
export function briefingStatusAus(result: BriefingResult): ProactiveOutcome["briefing"] {
  if (result.ok) return result.sent ? "gesendet" : "schon-gesendet";
  return "ausgesetzt" in result && result.ausgesetzt ? "ausgesetzt" : "fehler";
}

export type ProactiveOutcome = {
  synced: boolean;
  briefing: "gesendet" | "wartet" | "verpasst" | "schon-gesendet" | "aus" | "ausgesetzt" | "fehler";
  briefingGrund: string;
  alarm: "gesendet" | "kein-alarm" | "wartet" | "schon-gesendet" | "uebersprungen";
  // "fehler" MUSS es geben: der catch im Ernaehrungs-Zweig setzte nur den
  // Grund, der Status blieb auf "nicht-faellig" stehen. Ein Fehlschlag war
  // damit von "heute nichts zu sagen" nicht unterscheidbar — weder auf /admin
  // noch fuer die Totalausfall-Meldung.
  ernaehrung: "gesendet" | "nicht-faellig" | "schon-gesendet" | "fehler";
  /** Warum kein Ernaehrungs-Hinweis kam — im Klartext, sichtbar auf /admin. */
  ernaehrungGrund?: string;
  /** Wie viele vom Coach eingeplante Nachrichten dieser Lauf zugestellt hat. */
  geplant?: number;
  /**
   * Wie viele faellige Nachfragen zu einer Einheit entfallen sind, weil die
   * Einheit inzwischen da ist (lib/einheitNachfrage.ts). Nur gesetzt, wenn > 0.
   */
  geplantEntfallen?: number;
  /** Schlaf-Korrektur: nur gesetzt, wenn ueberhaupt eine faellig war. */
  korrektur?: "gesendet" | "schon-gesendet" | "fehler";
  /** Warum keine Korrektur kam — im Klartext, sichtbar auf /admin. */
  korrekturGrund?: string;
  /** Die Nacht traf nach einem Bericht ohne sie ein und wurde nachgereicht (R-143). */
  nachgereicht?: "gesendet" | "fehler";
  /** KI-Zweitmeinung zur Belastung (lib/zweitmeinung.ts): Status dieses Laufs. */
  zweitmeinung?: string;
  /** Screening-Angebot (RF-09 LEAF-Q, RF-10 Eisen): was dieser Lauf getan hat. */
  screening?: string;
  /** Geburtstagsgruss (lib/geburtstagsgruss.ts): nur am Geburtstag gesetzt, "status (grund)". */
  geburtstag?: string;
  /** Bewertungsfrage nach zwei Wochen (lib/bewertungFrage.ts): nur gesetzt, solange sie ansteht, "status (grund)". */
  bewertung?: string;
  /** Sync-Anstoss (lib/syncAnstoss.ts): nur gesetzt, wenn die Nacht nur ueber die Sync-App kommen kann und fehlt. */
  syncAnstoss?: string;
};

/**
 * Ging heute ein Schlaf-Alarm raus?
 *
 * Nur fuer den Wortlaut der Korrektur: wurde wegen des Teil-Scans "sehr wenig
 * Schlaf" gemeldet, muss die Korrektur das ausdruecklich zuruecknehmen — sonst
 * bleibt beim Athleten der Alarm haengen und die Korrektur wirkt wie eine
 * beilaeufige Zahlenkosmetik.
 */
async function hatHeuteSchlafAlarm(userId: string, todayIso: string): Promise<boolean> {
  try {
    const { wurdeGesendet } = await import("./repo");
    return await wurdeGesendet(userId, "alert", `schlaf-${todayIso}`);
  } catch {
    return false;
  }
}

/**
 * Prüft für EINEN Athleten, ob etwas fällig ist, und schickt es.
 * Wirft nie — ein Fehler hier darf keinen Seitenaufruf kaputt machen.
 */
/**
 * @param budgetEndetUm Ende des Zeitbudgets der AUFRUFENDEN Invocation
 *   (ms seit Epoche). Ohne diese Angabe kennt fristMs die Uhr der Invocation
 *   nicht und gibt jedem Modellaufruf seine volle Basisfrist — im
 *   schlimmsten Fall 38 Sekunden fuer den Plan-Rueckfall, mitten in einem
 *   Cron-Lauf, der nach einem Sync von 17-24 Sekunden ohnehin schon die
 *   Haelfte seiner 60 Sekunden verbraucht hat. Ergebnis waere der harte
 *   Vercel-Abbruch, der jedes catch und finally umgeht.
 *
 *   Die drei Cron-Routen kennen ihr startedAt und maxDuration bereits; sie
 *   geben es jetzt weiter. Wird es weggelassen (Webhook, App-Beruehrung),
 *   gilt das bisherige Verhalten.
 */
export async function runDueProactiveWork(userId: string, budgetEndetUm?: number): Promise<ProactiveOutcome> {
  // Eigene Spur mit eigenem Budget: dieser Lauf kann ueber after() in
  // derselben Invocation wie eine Chat-Nachricht starten und wuerde sonst
  // deren Budget aufbrauchen, obwohl er gar nicht zu ihr gehoert.
  return mitSpur({ quelle: "hintergrund", userId, ...(budgetEndetUm ? { budgetMs: budgetEndetUm - Date.now() } : {}) }, async () => {
    try {
      return await proaktiveArbeit(userId);
    } finally {
      spurAbschluss();
    }
  });
}

async function proaktiveArbeit(userId: string): Promise<ProactiveOutcome> {
  // Fertige Plan-Batches abholen und anwenden. Braucht keinen eigenen
  // Zeitplan: dieser Lauf feuert ohnehin alle paar Minuten, und ein Athlet
  // ohne laufenden Batch kostet hier nur eine Profilabfrage.
  try {
    const { holePlanBatchErgebnis } = await import("./plan");
    const b = await holePlanBatchErgebnis(userId);
    if (b.status === "angewendet") console.log(`Plan-Batch fuer User ${userId} angewendet.`);
    else if (b.status === "fehler") console.warn(`Plan-Batch fuer User ${userId}: ${b.error}`);
  } catch (err) {
    console.error("Plan-Batch-Abholung fehlgeschlagen:", err);
  }

  // Zeitzone kommt aus dem Profil (Standard Europe/Zurich) — "heute" und die
  // Uhrzeit muessen fuer einen reisenden Athleten seine Ortszeit sein, sonst
  // stimmen Morgen-Faelligkeit und Nachtschutz nicht.
  let todayIso = todayIsoZurich();
  let aktuelleStunde = 12;
  let aktuelleMinute = 0;
  const out: ProactiveOutcome = {
    synced: false,
    briefing: "aus",
    briefingGrund: "",
    alarm: "kein-alarm",
    ernaehrung: "nicht-faellig",
  };

  let profile;
  try {
    profile = await getAthleteProfile(userId);
  } catch (err) {
    console.error(`Proaktiv-Lauf: Profil für ${userId} nicht ladbar:`, err);
    return out;
  }

  const zone = zeitzoneOderZurich(profile.timezone);
  todayIso = todayIsoIn(zone);
  ({ hour: aktuelleStunde, minute: aktuelleMinute } = currentTimeIn(zone));

  // ── Stunden-Garantie ─────────────────────────────────────────────────────
  // Läuft der externe Cron gerade nicht, holt der nächste Seitenaufruf den
  // Sync nach.
  try {
    const letzte = profile.lastBackgroundCheckAt ? new Date(profile.lastBackgroundCheckAt).getTime() : 0;
    if (Date.now() - letzte > MAX_SYNC_GAP_MS) {
      const { syncAllProviders } = await import("./sync");
      // OHNE force: die 4-Minuten-Drossel pro Verbindung soll greifen. Mit
      // force wurde bei jedem Tick der volle Garmin-Abruf erzwungen — inklusive
      // Schnappschuss, direkt vor dem Modellaufruf in derselben
      // 60-Sekunden-Invocation. Genau die Kombination, die den Abbruch
      // wahrscheinlich macht, den diese Datei gerade zu verhindern versucht.
      // Und Garmins inoffizielle API hat in diesem Projekt schon einmal mit
      // einer Sperre reagiert.
      await syncAllProviders(userId, { force: false });
      out.synced = true;
      // lastBackgroundCheckAt wird hier BEWUSST NICHT gesetzt.
      //
      // Die Spalte ist der einzige Gesundheits-Indikator auf /verbindungen
      // ("Läuft — zuletzt vor X Minuten"). Setzte der eigene Seitenaufruf sie
      // mit, konnte das Banner gar nicht rot werden: wer nachsieht, warum
      // nichts automatisch passiert, faerbt es im selben Moment gruen. Belegt
      // an allen drei Produktionskonten, waehrend der externe Cron ausfiel.
      //
      // Nur der externe Cron schreibt sie (app/api/cron/activity-check). Damit
      // misst sie, was sie behauptet zu messen. Fuer die Nachhol-Entscheidung
      // oben ist das unschaedlich: faellt der Cron aus, ist die Luecke dauerhaft
      // offen und jeder Besuch synct — dank Drossel ohne zusaetzliche Last.
      profile = await getAthleteProfile(userId); // frischer Stand für die Prüfungen unten
    }
  } catch (err) {
    console.error(`Nachhol-Sync für ${userId} fehlgeschlagen:`, err);
  }

  // ── Gemeldete Beschwerden: was gesperrt ist, steht nicht im Plan ─────────
  // Das Werkzeug manage_injury setzt die Sperre sofort durch, die Planpflege dreimal
  // am Tag. Dieser Lauf ist das Netz dazwischen — fuer einen Stand, der nicht ueber das
  // Werkzeug kam, und fuer eine Zeile, die ein anderer Schreibweg seither gelegt hat.
  // Ohne offene Sperre kostet es nichts (das Profil ist schon geladen), mit einer eine
  // Abfrage. Kein Modell, deshalb auch in der Abo-Pause. VOR dem Uhr-Netz: was ersetzt
  // wird, soll von der Uhr, bevor fuer denselben Tag etwas Neues hinaufgeht.
  try {
    const { hatSperre, setzeSperreDurch } = await import("./beschwerdenAblauf");
    // Ohne `heute`: die Sperre rechnet mit dem Zuercher Tag, wie das Werkzeug und die Planpflege.
    if (hatSperre(profile, todayIso)) await setzeSperreDurch(userId, { profil: profile });
  } catch (err) {
    console.error(`Beschwerden-Sperre fuer ${userId} fehlgeschlagen:`, err);
  }
  // Ebenso eine Krankheit und der Wiedereinstieg danach (lib/krankheitAblauf.ts): Symptome aus
  // Apple Health kommen ohne Werkzeug, und der Stopp wandert mit jedem Tag ohne Freigabe. Wirft nie.
  const { setzeKrankheitDurch } = await import("./krankheitAblauf");
  await setzeKrankheitDurch(userId);
  // Was sich an HEUTE geaendert hat, erfaehrt er heute (lib/planMeldungPflege.ts). Den Rest meldet der
  // Planlauf dreimal am Tag. Wirft nie, ohne offene Aenderung eine kleine Abfrage.
  const { pflegePlanMeldung } = await import("./planMeldungPflege");
  const planMeldung = await pflegePlanMeldung(userId, todayIsoZurich(), { nurWennHeute: true });
  if (planMeldung) console.log(`Proaktiv ${userId}: ${planMeldung}`);

  // ── Aufhol-Netz fuer die Uhr ─────────────────────────────────────────────
  // Bereitstehende Einheiten ("pending_approval") koennen liegenbleiben, wenn
  // ihr Ausloeser den Push nie angestossen hat (live belegt: 7 Einheiten bei
  // aktivem Auto-Push). Solange welche im 7-Tage-Fenster stehen und Auto-Push
  // an ist, wird hier nachgeschoben — konvergiert von selbst: nach dem Lauf
  // sind sie "pushed" oder "push_failed", beides triggert nicht erneut.
  // Die Abo-Pause (lib/aboPause.ts): derselbe zwischengespeicherte Anker wie
  // in darfProaktiv, also keine zusaetzliche Abfrage im Normalfall.
  const lage = await probezeitFuer(userId).catch(() => null);
  const pause = lage?.status === "pausiert" ? lage : null;
  // Ruht der Coach (Probezeit vorbei, Abo pausiert), legt dieser Lauf nichts
  // von selbst auf Uhr und Fern-Ziele (16.11.2026): der Weg auf die Uhr ruft
  // fuer die Schritte ein Modell, und ein Abo fuer KI-Apps umfasst nur die
  // Verbindung (Fynn: „sonst nichts“). Auf die Uhr kommt dann nur, was der
  // Athlet ausdruecklich schickt — der Knopf auf /plan, das Werkzeug seiner KI-App.
  // Dieselbe Regel wie coachRuhtFuer (lib/probezeit.ts, auch im Plan-Werkzeug), hier mit der schon geladenen Lage.
  const coachRuht = lage != null && modellRuht(lage);

  let ohneGarmin = false;
  try {
    // Ohne Garmin-Verbindung steht keine Einheit auf "push_failed" — eine
    // alte Markierung ("Garmin-Sitzung abgelaufen") verschwindet hier, VOR
    // dem Morgengruss unten, der sie sonst dem Athleten weitersagt.
    ohneGarmin = await ohneGarminVerbindung(userId);
    // ZUERST aufraeumen, dann pushen. Reihenfolge ist wichtig: liegt noch eine
    // Waise vom letzten Mal auf der Uhr, soll sie WEG sein, bevor fuer denselben
    // Tag etwas Neues entsteht — sonst stuenden kurzzeitig beide dort.
    const entfernt = await raeumeWatchWaisen(userId);
    const entfernteZiele = await (await import("./uhr/zieleLauf")).raeumeAlleZielWaisen(userId);
    if (entfernteZiele > 0) console.log(`Ziel-Aufraeumen fuer ${userId}: ${entfernteZiele} verwaiste Eintraege entfernt.`);
    if (entfernt > 0) console.log(`Uhr-Aufraeumen fuer ${userId}: ${entfernt} verwaiste Eintraege entfernt.`);
  } catch (err) {
    console.error(`Uhr-Aufraeumen fuer ${userId} fehlgeschlagen:`, err);
  }

  try {
    // Garmin nur mit Auto-Push (inoffizielle Anbindung, Default aus). Die
    // Fern-Ziele brauchen keinen zweiten Schalter — dort IST das Verbinden die
    // Freigabe; die Begruendung steht bei hatOffeneFernZiele.
    // Ruht der Coach (coachRuht oben), nichts auf die Uhr: der Plan ruht, und
    // der Weg auf die Uhr ruft fuer die Schritte ein Modell (uhr-schritte).
    // Faellig ist auch eine Einheit, die SCHON auf der Uhr liegt, aber eine
    // falsche Struktur traegt (seit dem 07.11.2026, lib/uhr/strukturPruefung.ts):
    // der Sammel-Push bessert sie ab morgen nach. Die Pruefung laeuft erst,
    // wenn sonst nichts ansteht — sie liest die Strukturen der Woche.
    const garminFaellig =
      !ohneGarmin &&
      !coachRuht &&
      (await getGarminAutoPush(userId)) &&
      ((await hasPendingWatchWorkouts(userId, todayIso)) || (await hatNachzubesserndeUhrEinheiten(userId, todayIso)));
    const zieleFaellig = !coachRuht && (await (await import("./uhr/zieleLauf")).hatOffeneFernZiele(userId));
    if (garminFaellig || zieleFaellig) {
      await dispatchWatchSync(userId);
    }
  } catch (err) {
    console.error(`Uhr-Aufhol-Netz fuer ${userId} fehlgeschlagen:`, err);
  }

  // ── Einrichtung laeuft: keine einzige Nachricht ─────────────────────────
  //
  // Bis hierher lief nur, was Daten holt (Sync, Plan-Batch, Uhr-Aufraeumen).
  // Ab hier entstehen Nachrichten — und die haben waehrend der Einrichtung
  // nichts verloren. Live belegt (17.08.): ein Athlet bekam waehrend der
  // Fragen vier Trainings-Rueckmeldungen und einen Morgengruss, und auf seine
  // Antwort "1971" kam eine davon zurueck. Der Morgengruss braucht ausserdem
  // ein Profil, das es noch gar nicht gibt (Charakter, Uhrzeit, Ziel).
  //
  // Die Rueckmeldung nach dem Training hat dieselbe Sperre in lib/sync.ts,
  // weil sie nicht durch diesen Lauf geht.
  if (!profile.coachIntroCompleted) {
    out.briefing = "aus";
    out.briefingGrund = EINRICHTUNG_LAEUFT;
    out.alarm = "uebersprungen";
    out.ernaehrung = "nicht-faellig";
    out.ernaehrungGrund = EINRICHTUNG_LAEUFT;
    await recordProactiveRun(userId, { at: new Date().toISOString(), ...out, tokens: nimmTokenSpur(userId) });
    return out;
  }

  // ── ABO PAUSIERT: KEINE NACHRICHT (lib/aboPause.ts, 03.11.2026) ────────
  //
  // Bis hierher lief, was Daten holt — das laeuft in der Pause weiter (Fynn:
  // "synchronisiert wird es noch"). Ab hier entstehen Nachrichten, und die
  // ruhen. Jede einzelne fragte darfProaktiv und bekaeme "ausgesetzt"; so
  // laedt der Lauf nicht erst den ganzen Zustand, um dann nichts zu sagen.
  // "ausgesetzt" ist ein Zustand, kein Fehler (wie die abgelaufene Probezeit).
  // Faellige eingeplante Nachrichten entfallen, Serien laufen weiter. Die
  // Erinnerung vor dem Ende kommt aus einem eigenen Durchgang
  // (lib/aboPauseErinnerung.ts) — diese Liste verlangt eine Geraeteverbindung.
  if (pause) {
    const grund = `Abo pausiert bis ${datumText(pause.bis)} — bis dahin keine Nachrichten.`;
    out.briefing = "ausgesetzt";
    out.briefingGrund = grund;
    out.alarm = "uebersprungen";
    out.ernaehrung = "nicht-faellig";
    out.ernaehrungGrund = grund;
    try {
      const geplant = await sendeGeplanteNachrichten(userId, { nurEntfallen: true });
      if (geplant.entfallen > 0) out.geplantEntfallen = geplant.entfallen;
    } catch (err) {
      console.error(`Geplante Nachrichten fuer ${userId} (Pause) fehlgeschlagen:`, err);
    }
    await recordProactiveRun(userId, { at: new Date().toISOString(), ...out, tokens: nimmTokenSpur(userId) });
    return out;
  }

  // Die Mails zum Ende des freien Zugangs laufen NICHT hier, sondern als
  // eigener Durchgang im Cron (lib/probezeitMail.ts, gerufen von
  // app/api/cron/activity-check). Zwei Gruende, beide zwingend:
  //
  //  1. DIESE Liste verlangt eine Geraeteverbindung
  //     (repo.getUserIdsForBackgroundWork). Ausgerechnet ein Athlet, der
  //     nichts verbunden hat, wuerde hier nie auftauchen — und er ist der,
  //     den man am ehesten per Mail erreichen muss.
  //  2. Alles ab hier haengt an `darfProaktiv`, und dort steht die
  //     Probezeit-Sperre an erster Stelle. Die Mail "dein Zugang ist zu Ende"
  //     waere von genau der Bedingung blockiert, die sie ausloest.

  // ── Tresor-Zustand: EINMAL laden, an alle weiterreichen ──────────────────
  // Vorher lud jeder der drei Prüfschritte seine eigenen Daten — dieselben
  // Abfragen dreimal, und schlimmer: die Alarmliste wurde zweimal unabhängig
  // gerechnet, sodass Anzeige und Versand auseinanderlaufen konnten. Scheitert
  // das Laden, laufen die Schritte wie bisher mit eigenen Abfragen weiter.
  let state: AthleteState | undefined;
  try {
    state = await loadAthleteState(userId, { profile });
  } catch (err) {
    console.error(`Tresor-Zustand für ${userId} nicht ladbar:`, err);
  }

  // RF-12: den Verdachtsweg BEOBACHTEN. Das Urteil entsteht in lib/redsLage.ts
  // (im Zustand oben); dieser Lauf ist die eine Stelle, die es fuer jeden
  // Athleten regelmaessig sieht — deshalb fuehrt er den Marker, an dem die
  // Gewichtsanzeige haengt. Best effort: ein Fehler hier darf keine Nachricht
  // verhindern.
  if (state) {
    try {
      await merkeRedsBeobachtung(userId, state.reds.level);
    } catch (err) {
      console.error(`RED-S-Marker für ${userId} nicht schreibbar:`, err);
    }
  }

  // ── Aufwach-Prüfung ──────────────────────────────────────────────────────
  // Gilt für BEIDE schlafbezogenen Nachrichten (Morgengruss und Alarm). Genau
  // hier fehlte die Schranke: der Alarm hatte gar keine Zeitprüfung und ging
  // um 05:04 raus, während der Athlet noch schlief.
  const [heutigerWert, schlafSignalMoeglich] = await Promise.all([
    getHealthMetricForDate(userId, todayIso),
    // Dieselbe Regel wie beim Geburtstagsgruss (SCHLAF_TRACKING_TAGE): kam eine
    // Woche lang kein Schlaf, wartet die Morgennachricht nicht mehr bis zur
    // Notbremse, sondern geht zur eingestellten Zeit.
    hatKuerzlichSchlafGemeldet(userId, shiftIsoDate(todayIso, -SCHLAF_TRACKING_TAGE)),
  ]);
  const cfg = state?.settings ?? (await ladeEngineSettings());
  const wunschZeit = zeitAus(profile.morningBriefingTime);
  const spaetestens = zeitAus(profile.morningBriefingLatest);
  const aktivitaetHeute = aktivitaetAmMorgen(state?.activities ?? [], todayIso, cfg.wakeNachtSchutzStunde);
  // Norm aus der eigenen Historie — nur fuer die Teil-Scan-Erkennung. Der
  // heutige Tag bleibt aussen vor: er ist ja der zu pruefende Wert.
  const norm = schlafNorm((state?.healthDays ?? []).filter((h) => h.date !== todayIso).map((h) => h.sleepHours));
  const wake = pruefeAufwachen({
    sleepHours: heutigerWert?.sleepHours ?? null,
    sleepStatus: heutigerWert?.sleepStatus ?? null,
    sleepEndAt: heutigerWert?.sleepEndAt ?? null,
    // Die Quellenkette setzt "Manuell" vorn: steht dort ein Wert, ist er der,
    // den der Athlet genannt hat — und der gilt.
    schlafVonHand: heutigerWert?.quellen.sleepHours === MANUAL_SOURCE,
    // Die Apple Watch schreibt die Nacht am Stueck nach dem Aufwachen — sie
    // waechst danach nicht mehr, die Stabilitaets-Wartezeit entfaellt.
    nachtAmStueck: heutigerWert?.quellen.sleepHours === APPLE_HEALTH_QUELLE,
    vorher: profile.wakeState,
    todayIso,
    aktuelleStunde,
    aktuelleMinute,
    wunschStunde: wunschZeit?.stunde ?? null,
    wunschMinute: wunschZeit?.minute ?? 0,
    schlafSignalMoeglich,
    geduldStunden: cfg.wakeGeduldStunden,
    stabilMinuten: cfg.wakeStabilMinuten,
    fruehestensStunde: cfg.wakeFruehestensStunde,
    wachMinuten: cfg.wakeWachMinuten,
    nachtSchutzStunde: cfg.wakeNachtSchutzStunde,
    minSchlafFruehstart: cfg.wakeMinSchlafFruehstart,
    fensterStunden: cfg.wakeFensterStunden,
    morgenEndeStunde: cfg.wakeMorgenEndeStunde,
    letzteChanceMinuten: cfg.wakeLetzteChanceMinuten,
    zeitzone: profile.timezone,
    schlafNormStunden: norm,
    spaetestensMin: spaetestens ? spaetestens.stunde * 60 + spaetestens.minute : null,
    aktivitaetHeute,
    ohneUhr: heutigerWert?.nachtMeldung?.art === "ohne_uhr",
  });
  // Die Aufwach-Pruefung sieht mehr als die Tageszeilen (waechst der Wert noch?). Haelt sie die
  // Nacht fuer unfertig, rechnet auch der Zustand ohne sie — sonst entstuende aus einem Teilwert
  // ein Warnhinweis (R-143). Nur laden, wenn in diesem Lauf etwas rausgehen kann.
  if (state && nachtTraegt(state.nacht) && !nachtTraegt(wake.nacht) && (wake.bereit || wake.fensterZu === true)) {
    try {
      state = await loadAthleteState(userId, { profile, nacht: wake.nacht });
    } catch (err) {
      console.error(`Tresor-Zustand ohne die Nacht für ${userId} nicht ladbar:`, err);
    }
  }
  if (wake.neuerZustand) {
    try {
      await updateAthleteProfile(userId, { wakeState: wake.neuerZustand });
    } catch (err) {
      console.error(`Aufwach-Zustand für ${userId} nicht speicherbar:`, err);
    }
  }
  out.briefingGrund = wake.grund;

  // ── Schlaf-Korrektur ─────────────────────────────────────────────────────
  //
  // Laeuft VOR dem Morgengruss und unabhaengig von ihm: ist heute schon eine
  // Nachricht raus und hat sich der Wert danach materiell geaendert, wird das
  // richtiggestellt. SOFORT beim Eintreffen des neuen Werts — im fremden
  // Programm, das der Athlet als Vorbild nannte, kam die Korrektur erst um
  // 16:50 und war damit wertlos.
  //
  // Ohne Modellaufruf: der Inhalt steht fest (alter Wert, neuer Wert,
  // Differenz), da gibt es nichts zu formulieren, nur eine Zahl
  // richtigzustellen.
  const korrekturLage = {
    gemeldet: profile.wakeState?.gemeldetStunden,
    aktuell: heutigerWert?.sleepHours,
    status: heutigerWert?.sleepStatus,
    briefingGesendet: profile.morningBriefingLastSentDate === todayIso,
    schonKorrigiert: profile.wakeState?.korrekturGesendet === true,
    alarmGesendet: await hatHeuteSchlafAlarm(userId, todayIso),
    noch: state ? nochTraining({ datum: todayIso, plan: state.plan, aktivitaeten: state.rawActivities }) : null,
  };
  const korrektur = pruefeKorrektur(korrekturLage);
  out.korrekturGrund = korrektur.grund;
  if (korrektur.faellig && korrektur.text) {
    const key = `schlaf-korrektur-${todayIso}`;
    if (await claimNotification(userId, "schlaf-korrektur", key)) {
      try {
        const wege = await zustellwege(userId);
        // Was der neue Wert fuer heute heisst, sagt nur seine eigene Erholung (R-142). Ohne sie bleibt es bei der Zahl.
        const e = await ladeErholung(userId, { zone: profile.timezone ?? null }).catch(() => null);
        const erholung = e?.erholung.datum === todayIso ? erholungText(e.erholung) : null;
        const text = mitQuelle(pruefeKorrektur({ ...korrekturLage, erholung }).text ?? korrektur.text, coachQuelle({ tage: [{ source: heutigerWert?.quellen.sleepHours ?? "", sleepHours: heutigerWert?.sleepHours }] }));
        await antwortZuerst(userId);
        const r = await zustellen(wege, text, "Schlaf-Korrektur");
        if (r.ok) {
          await confirmNotification(userId, "schlaf-korrektur", key);
          const basis = wake.neuerZustand ?? profile.wakeState;
          if (basis) await updateAthleteProfile(userId, { wakeState: nachKorrektur(basis) });
          const { addCoachMessage } = await import("./repo");
          await addCoachMessage(userId, "assistant", text).catch(() => {});
          out.korrektur = "gesendet";
        } else {
          await releaseNotification(userId, "schlaf-korrektur", key);
          out.korrektur = "fehler";
          out.korrekturGrund = r.fehler ?? "Zustellung fehlgeschlagen.";
        }
      } catch (err) {
        await releaseNotification(userId, "schlaf-korrektur", key).catch(() => {});
        out.korrektur = "fehler";
        console.error(`Schlaf-Korrektur für ${userId} fehlgeschlagen:`, err);
      }
    } else {
      out.korrektur = "schon-gesendet";
    }
  }

  // ── Die Nacht nachreichen (R-143, lib/nachtNachreichen.ts) ───────────────
  //
  // Ging der Bericht heute ohne die Nacht raus und ist sie jetzt da, bekommt er die Werte: einmal,
  // ohne Modellaufruf, ohne Urteil. Danach gibt es heute keine Schlaf-Korrektur mehr.
  if (
    nachreichenFaellig({
      zustand: profile.wakeState,
      heute: todayIso,
      berichtHeuteGesendet: profile.morningBriefingLastSentDate === todayIso,
      nacht: wake.nacht,
      sleepHours: heutigerWert?.sleepHours ?? null,
      vonHand: heutigerWert?.quellen.sleepHours === MANUAL_SOURCE,
      ruhig: istBestaetigt(heutigerWert?.sleepStatus) || heutigerWert?.quellen.sleepHours === APPLE_HEALTH_QUELLE || wake.neuerZustand == null,
      stunde: aktuelleStunde,
    })
  ) {
    const werte = nachreichText(
      heutigerWert ?? {},
      (state?.healthDays ?? []).filter((h) => h.date < todayIso).slice(0, 30),
      korrekturLage.noch,
    );
    const key = `nacht-nachreichen-${todayIso}`;
    if (werte && (await claimNotification(userId, "nacht-nachreichen", key))) {
      // Je Wert die Quelle, aus der er stammt: Schlaf und Ruhepuls koennen von zwei Geraeten kommen.
      const q = heutigerWert?.quellen;
      const text = mitQuelle(
        werte,
        coachQuelle({
          tage: [
            { source: q?.sleepHours ?? "", sleepHours: heutigerWert?.sleepHours },
            { source: q?.restingHr ?? "", restingHr: heutigerWert?.restingHr },
            { source: q?.hrv ?? "", hrv: heutigerWert?.hrv },
          ],
        }),
      );
      try {
        await antwortZuerst(userId);
        const r = await zustellen(await zustellwege(userId), text, "Nacht nachgereicht");
        if (r.ok) {
          await confirmNotification(userId, "nacht-nachreichen", key);
          const basis = wake.neuerZustand ?? profile.wakeState;
          if (basis) await updateAthleteProfile(userId, { wakeState: { ...nachKorrektur(basis), ohneNacht: false } });
          const { addCoachMessage } = await import("./repo");
          await addCoachMessage(userId, "assistant", text).catch(() => {});
          out.nachgereicht = "gesendet";
        } else {
          await releaseNotification(userId, "nacht-nachreichen", key);
          out.nachgereicht = "fehler";
        }
      } catch (err) {
        await releaseNotification(userId, "nacht-nachreichen", key).catch(() => {});
        out.nachgereicht = "fehler";
        console.error(`Nachreichen der Nacht für ${userId} fehlgeschlagen:`, err);
      }
    }
  }

  // ── KI-Zweitmeinung zur Belastung ────────────────────────────────────────
  // NACH der Aufwach-Pruefung: eine Analyse ueber eine halb geschriebene Nacht
  // waere dieselbe Fehlerklasse wie der 05:04-Alarm (AUTO_TENTATIVE). Und VOR
  // dem Morgengruss: der laedt sein Profil selbst frisch (lib/briefing.ts)
  // und traegt die eben gespeicherte Analyse damit im selben Lauf im Kontext.
  // `notwendig: false` im Aufruf sorgt dafuer, dass bei knappem Budget die
  // Zweitmeinung faellt, nie der Morgengruss.
  if (state && (wake.bereit || wake.fensterZu === true)) {
    try {
      const { pruefeZweitmeinung } = await import("./zweitmeinung");
      const z = await pruefeZweitmeinung(userId, state);
      out.zweitmeinung = z.grund ? `${z.status} (${z.grund})` : z.status;
    } catch (err) {
      out.zweitmeinung = "fehler";
      console.error(`KI-Zweitmeinung fuer ${userId} fehlgeschlagen:`, err);
    }
  }

  // ── Morgengruss ──────────────────────────────────────────────────────────
  if (!profile.morningBriefingEnabled) {
    out.briefing = "aus";
  } else if (profile.morningBriefingLastSentDate === todayIso) {
    out.briefing = "schon-gesendet";
  } else if (!wake.bereit) {
    // "wartet" heisst "kommt noch". Ist das Fenster zu, kommt heute garantiert
    // nichts mehr — das muss anders heissen, sonst sucht man auf /admin an der
    // falschen Stelle.
    out.briefing = wake.fensterZu ? "verpasst" : "wartet";
  } else if (fristVorschau() < MORGENGRUSS_FRIST_NOETIG_MS) {
    // Zu wenig Zeit in DIESER Invocation: der erste Aufruf bekaeme weniger,
    // als ein Gruss braucht, und braeche ab. Auf Vercels eigenem Takt
    // (activity-check-vercel, 60 s fuer alle Athleten nacheinander) war das
    // die Regel — 16-20 s, und ein Teil der Gruesse scheiterte (Vercel-Logs bis
    // 31.10.2026). Nicht anfangen kostet nichts: der naechste externe Takt
    // (120 s je Athlet) oder die Route morning-briefing (120 s) sendet ihn.
    out.briefing = "wartet";
    out.briefingGrund = "Zu wenig Zeit in diesem Lauf — der nächste übernimmt den Morgengruss.";
  } else {
    try {
      const result = await sendMorningBriefing(userId, todayIso, state, wake.vorbehalt, wake.nacht);
      out.briefing = briefingStatusAus(result);
      // Den Stand EINFRIEREN, mit dem die Nachricht rausging. Ohne das laesst
      // sich spaeter nicht feststellen, dass sich der Wert geaendert hat —
      // wakeState.sleepHours wird ja laufend fortgeschrieben.
      if (result.ok && result.sent) {
        const basis = wake.neuerZustand ?? profile.wakeState;
        if (basis) {
          try {
            await updateAthleteProfile(userId, {
              wakeState: {
                ...basis,
                // Ohne die Nacht wurde kein Wert gemeldet: dann gibt es nichts zu korrigieren,
                // sondern etwas nachzureichen.
                gemeldetStunden: nachtTraegt(wake.nacht) ? (heutigerWert?.sleepHours ?? null) : null,
                ohneNacht: !nachtTraegt(wake.nacht),
                gemeldetAm: new Date().toISOString(),
                korrekturGesendet: false,
              },
            });
          } catch (err) {
            console.error(`Gemeldeten Schlafwert für ${userId} nicht speicherbar:`, err);
          }
        }
      }
      if (result.ok && result.sent && result.kanal === "web") {
        // Ehrlich bleiben: es lief kein Messenger-Versand. Der Text steht im
        // Web-Chat — genau das soll auf /admin stehen, nicht bloss "gesendet".
        out.briefingGrund = "Kein Messenger — Nachricht steht nur im Web-Chat.";
      }
      if (!result.ok) {
        out.briefingGrund = result.error;
        // Ein Konto ohne Messenger UND ohne Web-Aktivität ist ein Ruhezustand,
        // kein Fehler — dafür kein console.error, das würde die Logs fluten.
        // Dasselbe gilt fuer eine abgelaufene Probezeit (out.briefing ist dann
        // "ausgesetzt").
        if (out.briefing === "fehler" && !result.error.startsWith(KEIN_KANAL)) {
          console.error(`Morgengruss für ${userId} fehlgeschlagen:`, result.error);
        }
      }
    } catch (err) {
      out.briefing = "fehler";
      console.error(`Morgengruss für ${userId} fehlgeschlagen:`, err);
    }
  }

  // ── Die Frage nach der Krankheit, wenn keine Morgennachricht sie stellt (lib/krankheitsFrage.ts) ──
  const { frageAnStelleDerMorgennachricht, pflegeKrankheitsFrage } = await import("./krankheitsFrage");
  if (frageAnStelleDerMorgennachricht(out.briefing, aktuelleStunde)) {
    const gefragt = await pflegeKrankheitsFrage(userId, todayIso);
    if (gefragt) console.log(`Krankheits-Nachfrage ${userId}: ${gefragt}`);
  }

  // ── Sync-Anstoss (lib/syncAnstoss.ts) ────────────────────────────────────
  //
  // Wartet die Morgennachricht auf eine Nacht, die nur die Sync-App bringen
  // kann, und ist er nachweislich wach: zur Morgenzeit EIN kurzer Anstoss,
  // die App zu oeffnen. Die volle Nachricht kommt, sobald die Nacht da ist.
  // In allen anderen Faellen null — ohne eine einzige Abfrage.
  try {
    const anstoss = await pruefeSyncAnstoss({
      userId,
      profile,
      heuteIso: todayIso,
      jetztMin: aktuelleStunde * 60 + aktuelleMinute,
      untergrenzeMin: wunschZeit ? wunschZeit.stunde * 60 + wunschZeit.minute : cfg.wakeFruehestensStunde * 60,
      schlafHeute: heutigerWert?.sleepHours ?? null,
      morgennachrichtBereit: wake.bereit,
      fensterZu: wake.fensterZu === true,
      schonEineNachricht: out.briefing === "gesendet" || out.korrektur === "gesendet" || out.nachgereicht === "gesendet",
    });
    if (anstoss) out.syncAnstoss = `${anstoss.status} (${anstoss.grund})`;
  } catch (err) {
    out.syncAnstoss = "fehler";
    console.error(`Sync-Anstoss für ${userId} fehlgeschlagen:`, err);
  }

  // ── Gesundheits-Alarm ────────────────────────────────────────────────────
  const alarmDarf = darfAlarmRaus({
    wachBereit: wake.bereit,
    fensterZu: wake.fensterZu === true,
    briefing: out.briefing,
    stunde: aktuelleStunde,
  });
  if (alarmDarf !== "pruefen") {
    out.alarm = alarmDarf;
  } else {
    try {
      const r = await checkHealthAlerts(userId, state);
      out.alarm = r.sent ? "gesendet" : r.grund === "kein-alarm" ? "kein-alarm" : "uebersprungen";
    } catch (err) {
      console.error(`Alarmprüfung für ${userId} fehlgeschlagen:`, err);
      out.alarm = "uebersprungen";
    }
  }

  // ── Geburtstagsgruss (lib/geburtstag.ts) ─────────────────────────────────
  //
  // NACH Morgengruss und Alarm: die zwei haben Vorrang im Zeitbudget, und ging
  // eine von ihnen in DIESEM Lauf raus, wartet der Gruss zehn Minuten — er
  // soll fuer sich allein ankommen, nicht als Anhang an Schlafzahlen. An jedem
  // anderen Tag gibt die Funktion sofort null zurueck, ohne Abfrage.
  const geburtstag = await pruefeGeburtstagsgruss({
    userId,
    profile,
    heuteIso: todayIso,
    jetztMin: aktuelleStunde * 60 + aktuelleMinute,
    heutigerWert: heutigerWert ?? null,
    morgenzeitMin: wunschZeit ? wunschZeit.stunde * 60 + wunschZeit.minute : null,
    gesundheitsTage: state?.healthDays ?? null,
    schlafNormStunden: norm,
    schonEineNachricht: out.briefing === "gesendet" || out.alarm === "gesendet" || out.korrektur === "gesendet",
  });
  if (geburtstag) out.geburtstag = `${geburtstag.status} (${geburtstag.grund})`;

  // ── Nährstoff-Hinweis am Abend ───────────────────────────────────────────
  //
  // Nur in der Stufe "Wenn es zaehlt" (Einstellung auf /coach, seit 01.11.):
  // er sagt, was heute noch fehlt — genau die Nachricht "durch den Tag", die
  // man abschalten koennen soll. Gefragt wird VOR der Reservierung, und er
  // kostet dann nichts.
  if (!abendHinweisErlaubt(profile.essenHinweise)) {
    out.ernaehrungGrund = `Ausgeschaltet — Essen von sich aus: ${essenHinweiseText(profile.essenHinweise)} (Einstellung auf /coach).`;
  } else if (aktuelleStunde >= NUTRITION_CHECK_HOUR) {
    const key = `nutrition-${todayIso}`;
    if (await claimNotification(userId, "nutrition", key)) {
      try {
        const r = await checkNutritionSufficiency(userId, state);
        if (r.gesendet) {
          // BESTAETIGEN, nicht nur markieren. Seit die Reservierung eine Frist
          // hat (repo.claimNotification), darf eine UNBESTAETIGTE Zeile nach
          // 10 Minuten uebernommen werden. Ohne diesen Aufruf wuerde der Check
          // ab 18:00 bis Mitternacht bei jedem Tick erneut laufen — rund 36
          // volle Sonnet-Aufrufe pro Athlet und Abend. `markNutritionCheckSent`
          // allein reicht NICHT: das Feld wird zwar geschrieben, aber von
          // niemandem gelesen (getProfilesDueForNutritionCheck hat keinen
          // Aufrufer), der einzige wirksame Tagesschutz ist die Zeile in
          // sent_notifications.
          await confirmNotification(userId, "nutrition", key);
          await markNutritionCheckSent(userId, todayIso);
          out.ernaehrung = "gesendet";
        } else if (r.bezahlt) {
          // Modellaufruf war draussen (z.B. "reicht heute") — Tag verbrauchen,
          // sonst zahlt jeder weitere Tick bis Mitternacht dasselbe erneut.
          // Auch hier bestaetigen: bezahlt ist bezahlt, ein zweiter Versuch
          // kostet dasselbe noch einmal.
          await confirmNotification(userId, "nutrition", key);
          await markNutritionCheckSent(userId, todayIso);
          out.ernaehrung = "nicht-faellig";
          out.ernaehrungGrund = r.grund;
        } else {
          // NICHTS gekostet und nichts gesendet (meist: um 18:00 war noch keine
          // Mahlzeit erfasst). Reservierung freigeben, damit ein spaeterer Tick
          // erneut schaut — vorher war der Tag hier verbraucht, und wer um
          // 19:30 ass und fotografierte, bekam NIE einen Hinweis.
          await releaseNotification(userId, "nutrition", key);
          out.ernaehrung = "nicht-faellig";
          out.ernaehrungGrund = r.grund;
        }
      } catch (err) {
        await releaseNotification(userId, "nutrition", key);
        out.ernaehrung = "fehler";
        out.ernaehrungGrund = err instanceof Error ? err.message : String(err);
        console.error(`Nährstoff-Check für ${userId} fehlgeschlagen:`, err);
      }
    } else {
      out.ernaehrung = "schon-gesendet";
    }
  } else {
    // Ohne diesen Zweig stand auf /admin "nicht-faellig" OHNE Grund — und das
    // sah identisch aus wie "geprüft, nichts zu sagen". An echten Daten war
    // genau das der Zustand: drei Athleten, dreimal "nicht-faellig (kein
    // Grund)", weil der letzte Lauf um 17:21 lag. Der Unterschied zwischen
    // "noch nicht dran" und "geprüft" muss ablesbar sein.
    out.ernaehrungGrund = `Erst ab ${NUTRITION_CHECK_HOUR} Uhr (Ortszeit) — jetzt ist es ${aktuelleStunde} Uhr.`;
  }

  // ── Screening-Angebote: LEAF-Q (RF-09) und Eisen (RF-10) ─────────────────
  //
  // Ganz zum Schluss und hoechstens EINES pro Lauf. Beides sind Angebote ohne
  // Dringlichkeit — sie duerfen nie mit einer Nachricht konkurrieren, die
  // etwas ueber heute sagt. Ging in diesem Lauf schon etwas raus, wartet das
  // Angebot auf den naechsten Tick; sein Turnus-Schluessel bleibt so lange
  // offen, es geht also nichts verloren.
  const darf = darfScreeningRaus({
    stunde: aktuelleStunde,
    ruheAbStunde: RUHE_AB_STUNDE,
    ruheBisStunde: RUHE_BIS_STUNDE,
    schonGesendet:
      out.briefing === "gesendet" ||
      out.alarm === "gesendet" ||
      out.korrektur === "gesendet" ||
      out.ernaehrung === "gesendet" ||
      geburtstag?.status === "gesendet" ||
      (out.syncAnstoss ?? "").startsWith("gesendet"),
    // Gesetzt heisst: heute ist sein Geburtstag — der Rueckgabewert ist nur
    // an diesem Tag nicht null.
    geburtstag: geburtstag != null,
  });
  if (!darf.erlaubt) {
    out.screening = darf.grund;
  } else {
    const faellig = pruefeScreeningAngebote({
      geschlecht: leseGeschlecht(profile.sex),
      introAbgeschlossen: profile.coachIntroCompleted === true,
      memberSince: profile.memberSince ?? null,
      heute: todayIso,
      level: (profile.level ?? "amateur") as Parameters<typeof pruefeScreeningAngebote>[0]["level"],
      sport: profile.sport ?? "",
      zweitsportarten: Array.isArray(profile.secondarySports) ? profile.secondarySports : [],
      // RF-16 gilt fuer ALLE RF-Regeln: das Check-in fragt ausdruecklich nach
      // dem Zyklus, also braucht es die Einwilligung. Das Geschlecht allein
      // reicht nicht — es ist seit der TDEE-Runde ein eigenes Feld fuer die
      // Kalorienrechnung und sagt nichts ueber eine Einwilligung.
      zyklusEinwilligung: profile.cycleConsentAt != null,
      testAusgeschlossen: testSperreAusRegel(profile.trainingSkeleton?.festeRegeln, todayIso, profile.sport === "radsport" ? "rad" : "lauf") != null,
    });
    // Hoechstens EINES pro Lauf — und zwar das erste, dessen Turnus-Schluessel
    // noch frei ist (siehe waehleAngebot; die Auswahl steht dort, damit sie
    // pruefbar ist).
    const a = await waehleAngebot(faellig, (kind, key) => claimNotification(userId, kind, key));
    if (!a) {
      out.screening = faellig.length === 0 ? "nichts faellig" : "schon-gesendet";
    } else {
      try {
        const wege = await zustellwege(userId);
        await antwortZuerst(userId);
        const r = await zustellen(wege, a.text, `Screening: ${a.art}`);
        if (r.ok) {
          await confirmNotification(userId, a.kind, a.dedupKey);
          const { addCoachMessage } = await import("./repo");
          await addCoachMessage(userId, "assistant", a.text).catch(() => {});
          out.screening = `gesendet (${a.art})`;
        } else {
          await releaseNotification(userId, a.kind, a.dedupKey);
          out.screening = `fehler: ${r.fehler ?? "Zustellung fehlgeschlagen"}`;
        }
      } catch (err) {
        await releaseNotification(userId, a.kind, a.dedupKey).catch(() => {});
        out.screening = "fehler";
        console.error(`Screening-Angebot für ${userId} fehlgeschlagen:`, err);
      }
    }
  }

  // ── Bewertungsfrage nach zwei Wochen (lib/bewertung.ts) ──────────────────
  //
  // Ganz zum Schluss, wie die Screening-Angebote: eine Frage in eigener Sache
  // darf nie mit einer Nachricht ueber heute konkurrieren. Ging in diesem Lauf
  // schon etwas raus, kommt sie im naechsten, fuer sich allein. Nur einmal je
  // Konto — die Zeile in `bewertungen` ist die Reservierung.
  const bewertung = await pruefeBewertungsfrage({
    userId,
    profile,
    jetztMin: aktuelleStunde * 60 + aktuelleMinute,
    geburtstag: geburtstag != null,
    schonEineNachricht:
      out.briefing === "gesendet" ||
      out.alarm === "gesendet" ||
      out.korrektur === "gesendet" ||
      out.ernaehrung === "gesendet" ||
      geburtstag?.status === "gesendet" ||
      (out.screening ?? "").startsWith("gesendet") ||
      (out.syncAnstoss ?? "").startsWith("gesendet"),
  });
  if (bewertung) out.bewertung = `${bewertung.status} (${bewertung.grund})`;

  // ── SPUR: was dieser Lauf getan hat ──────────────────────────────────────
  //
  // Ohne sie war ein Ausfall nur an einem WIDERSPRUCH in der Datenbank
  // erkennbar: morning_briefing_last_sent_date stand auf heute, aber in
  // sent_notifications fehlte die Zeile — genau so ist der reale Ausfall
  // (07.08., zwei von drei Konten) aufgefallen, und zwar erst, als der Athlet
  // sich beschwerte. Alles andere landete in console.error und damit in
  // Vercel-Logs, die niemand liest.
  //
  // Jetzt steht nach JEDEM Lauf im Klartext in der Datenbank, was passiert ist
  // und warum nicht gesendet wurde. Sichtbar auf /admin.
  // Token-Verbrauch der Modellaufrufe DIESES Laufs mitschreiben (leert die
  // Spur). Damit ist auf /admin ablesbar, ob die proaktiven Pfade je aus dem
  // Cache lesen — die Grundlage der Entscheidung, dort keinen Breakpoint zu
  // setzen. Beim Post-Workout, wo er BLEIBT, muss cacheGelesen > 0 stehen.
  // ── Vom Coach eingeplante Nachrichten (schedule_message) ────────────────
  //
  // Ganz am Ende, und bewusst OHNE Budget-Pruefung: hier faellt kein
  // Modellaufruf an, der Text steht laengst fest. Ein erreichtes Monatsbudget
  // darf eine Erinnerung, die der Athlet selbst bestellt hat, nicht
  // verschlucken — dasselbe Argument wie beim geschuetzten Gesundheitsalarm.
  try {
    const geplant = await sendeGeplanteNachrichten(userId);
    out.geplant = geplant.gesendet;
    if (geplant.entfallen > 0) out.geplantEntfallen = geplant.entfallen;
  } catch (err) {
    console.error(`Geplante Nachrichten fuer ${userId} fehlgeschlagen:`, err);
  }

  await recordProactiveRun(userId, { at: new Date().toISOString(), ...out, tokens: nimmTokenSpur(userId) });

  return out;
}

/**
 * Stellt alle faelligen geplanten Nachrichten zu.
 *
 * Die Reservierung passiert in EINEM bedingten UPDATE (repo.ts) — laufen Cron
 * und App-Kontakt gleichzeitig, bekommt jede Zeile genau einer. Bestaetigt
 * wird erst NACH der Zustellung; scheitert sie, wird die Reservierung sofort
 * zurueckgegeben, damit der naechste Lauf es erneut versucht, statt die volle
 * Frist abzuwarten.
 */
// Exportiert fuer tests/einheitNachfrage.test.mjs — der Lauf drumherum braucht
// Sync, Morgengruss und Budget, die Zustellung allein nicht.
export async function sendeGeplanteNachrichten(
  userId: string,
  opts: {
    /**
     * Abo pausiert (lib/aboPause.ts): faellige Nachrichten entfallen, statt
     * rauszugehen — "dann geht natürlich nichts mehr". Eine Serie laeuft mit
     * dem naechsten Termin weiter (entfalleNachricht legt ihn an), so steht
     * sie nach der Pause wieder da, ohne dass sich Termine aufstauen.
     */
    nurEntfallen?: boolean;
  } = {},
): Promise<{ gesendet: number; entfallen: number }> {
  const { reserviereFaelligeNachrichten, bestaetigeNachricht, gibNachrichtFrei, addCoachMessage, entfalleNachricht, kuerzeNachricht, stehtImVerlauf } = await import("./repo");
  const faellig = await reserviereFaelligeNachrichten(userId);
  if (faellig.length === 0) return { gesendet: 0, entfallen: 0 };
  if (opts.nurEntfallen) {
    let entfallen = 0;
    for (const n of faellig) {
      try {
        await entfalleNachricht(userId, n.id);
        entfallen++;
      } catch (err) {
        await gibNachrichtFrei(n.id).catch(() => {});
        console.error(`Geplante Nachricht ${n.id} liess sich in der Pause nicht streichen:`, err);
      }
    }
    return { gesendet: 0, entfallen };
  }

  // ── NACHFRAGEN ZU EINER EINHEIT, DIE INZWISCHEN DA IST ───────────────────
  //
  // "Wie war das Fussballtraining? RPE 1-10" ist ein Rueckfall fuer den Abend,
  // an dem nichts aufgezeichnet wird. Am 29.10.2026 ging sie 15 Minuten nach
  // der Rueckmeldung raus, die schon gefragt hatte — und nachdem Fynn "rpe 3"
  // geantwortet hatte. Was entfaellt, wird zurueckgenommen statt gesendet;
  // die Zeile bleibt als Spur stehen (canceledAt). Die Regel steht in
  // lib/einheitNachfrage.ts, damit sie ausfuehrbar geprueft ist.
  const { nachfrageErsetzbar, nachfrageErledigt } = await import("./einheitNachfrage");
  const { istUnzustellbar, istVerpasst } = await import("./wiederholung");
  const nachfragen = faellig.filter(nachfrageErsetzbar);
  let zone = "Europe/Zurich";
  let einheiten: (Awaited<ReturnType<typeof import("./repo").getEinheitenFuerNachfrage>>[number] & { besprochen: boolean })[] = [];
  if (nachfragen.length > 0) {
    try {
      const { getAthleteProfile, getEinheitenFuerNachfrage, getCoachAntwortZeitenSeit } = await import("./repo");
      zone = zeitzoneOderZurich((await getAthleteProfile(userId)).timezone);
      const tage = [...new Set(nachfragen.map((n) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(n.sendAt)))];
      const roh = await getEinheitenFuerNachfrage(userId, tage);
      // "Besprochen": schrieb der Coach ihm nach der Ankunft der Einheit? Nur
      // dann hat er zu der Einheit schon etwas gehoert (lib/einheitNachfrage.ts).
      const fruehste = roh.reduce<Date | null>((m, a) => (!m || a.createdAt < m ? a.createdAt : m), null);
      const antworten = fruehste ? await getCoachAntwortZeitenSeit(userId, fruehste) : [];
      einheiten = roh.map((a) => ({ ...a, besprochen: antworten.some((t) => t >= a.createdAt) }));
    } catch (err) {
      // Lieber einmal zu viel fragen als eine Nachfrage verschlucken.
      console.warn(`Geplante Nachrichten fuer ${userId}: Einheiten fuer den Abgleich nicht ladbar —`, err);
      einheiten = [];
    }
  }

  const { zustellen, zustellwege } = await import("./deliver");
  const { durchsFrageTor, durchsVorliebenTor } = await import("./gespraechsStand");
  const wege = await zustellwege(userId);
  let gesendet = 0;
  let entfallen = 0;
  for (const n of faellig) {
    try {
      // Steht der Text schon im Chat, ist das ein weiterer Versuch: Der vorige
      // kam bei keinem Messenger an und gab die Nachricht wieder frei. Er
      // schreibt nichts mehr in den Verlauf — wer den Bot blockiert hat, haette
      // dort sonst alle zehn Minuten denselben Text (24.12.2026).
      const stehtImChat = await stehtImVerlauf(userId, n.text, n.sendAt).catch(() => false);
      // Entfaellt nur DIESER Termin: eine Serie (lib/wiederholung.ts) geht mit
      // dem naechsten weiter. Ein Termin einer Serie, der mehr als zwei Stunden
      // zu spaet waere (Probezeit vorbei, Messenger blockiert), kommt nicht mehr
      // — "Zeit fuers Mittagessen" um halb drei hilft niemandem. Und was einen
      // Tag lang niemand annahm, wird nicht weiter versucht (istUnzustellbar).
      if (nachfrageErledigt(n, einheiten, zone) || istVerpasst(n) || istUnzustellbar(n, stehtImChat)) {
        await entfalleNachricht(userId, n.id);
        entfallen++;
        continue;
      }
      // Was sie fragt, kann seit dem Einplanen beantwortet sein (R-141, R-151): dann faellt die Frage weg,
      // und mit ihr die Nachricht, wenn sie sonst nichts sagt. Eine Serie hat er so bestellt.
      const offen = n.wiederholung || stehtImChat ? n.text : (await durchsFrageTor(userId, n.text, { nurNach: n.createdAt })).text;
      // Seine Textvorlieben gelten auch hier (R-136), nur die Menge in einer Serie hat er selbst bestellt.
      const text = stehtImChat ? offen : await durchsVorliebenTor(userId, offen, { bestellt: Boolean(n.wiederholung) });
      if (!text) {
        await entfalleNachricht(userId, n.id);
        entfallen++;
        continue;
      }
      // Ein zweiter Zustellversuch sucht den Text im Verlauf (oben): er muss der sein, der dort steht.
      if (text !== n.text) await kuerzeNachricht(userId, n.id, text);
      // Erst in den Verlauf, dann zustellen: bei kanal "web" laeuft gar kein
      // Messenger-Versand, und `zustellen` setzt voraus, dass der Text dann
      // schon im Chat steht. Ein Fehler hier darf den Versand nicht
      // verhindern — die Nachricht ist wichtiger als ihr Protokoll.
      await antwortZuerst(userId);
      if (!stehtImChat) {
        await addCoachMessage(userId, "assistant", text).catch((err) =>
          console.warn(`Geplante Nachricht ${n.id} nicht im Verlauf gespeichert:`, err),
        );
      }
      const r = await zustellen(wege, text, "geplant");
      if (!r.ok) {
        await gibNachrichtFrei(n.id);
        console.warn(`Geplante Nachricht ${n.id} nicht zustellbar: ${r.fehler ?? "unbekannt"}`);
        continue;
      }
      // Bei einer Serie legt der Beleg in derselben Transaktion den naechsten
      // Termin an — es gibt keinen Moment ohne offenen Termin.
      await bestaetigeNachricht(userId, n.id);
      gesendet++;
    } catch (err) {
      await gibNachrichtFrei(n.id).catch(() => {});
      console.error(`Geplante Nachricht ${n.id} fehlgeschlagen:`, err);
    }
  }
  return { gesendet, entfallen };
}

/**
 * Stösst den Nachhol-Lauf an, ohne die laufende Anfrage aufzuhalten.
 *
 * Der fetch geht bewusst an eine eigene Route: after() teilt sich das
 * Zeitbudget der auslösenden Anfrage, ein Modellaufruf hat darin nichts zu
 * suchen. Auf die Antwort wird nicht gewartet.
 */
/**
 * Mindestabstand zwischen zwei angestossenen Hintergrund-Laeufen desselben
 * Athleten.
 *
 * Der Anstoss haengt an JEDEM Lebenszeichen — jede Telegram-Nachricht, jeder
 * Besuch von /coach oder dem Dashboard. Bei einem lebhaften Gespraech feuerte
 * er dadurch zwanzigmal hintereinander, obwohl der Lauf selbst jedes Mal
 * feststellt, dass nichts faellig ist. Zehn Minuten sind der Takt, in dem auch
 * der externe Cron laeuft — haeufiger bringt nichts, was der nicht ohnehin
 * abdeckt.
 */
const DISPATCH_MINDESTABSTAND_MS = 10 * 60 * 1000;

export function dispatchProactiveCheck(userId: string): void {
  if (!internesGeheimnis()) return;
  after(async () => {
    try {
      // Drosselung INNERHALB von after(): die Abfrage kostet den
      // Nachrichtenpfad damit nichts. Gelesen wird das Protokoll, das der
      // Lauf selbst am Ende schreibt (recordProactiveRun) — kein neues Feld,
      // das auseinanderlaufen koennte.
      const letzter = await getProactiveRun(userId);
      const alter = letzter?.at ? Date.now() - new Date(letzter.at).getTime() : Infinity;
      if (alter < DISPATCH_MINDESTABSTAND_MS) {
        return;
      }
      await fetch(`${publicAppUrl()}/api/internal/proactive`, {
        method: "POST",
        headers: { "content-type": "application/json", ...internerAuthHeader() },
        body: JSON.stringify({ userId }),
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      // Erwartet: der Abbruch nach 5s. Die Arbeit läuft in der eigenen
      // Invocation weiter.
    }
  });
}
