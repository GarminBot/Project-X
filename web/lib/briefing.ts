// Morgen-Briefing: eigener, schlanker Generator statt des vollen
// Chat-Pfads (askCoach).
//
// WARUM EIGENER PFAD: Bisher rief der Cron askCoach() auf — also den
// kompletten Chat inklusive aller sechs Tools und Tool-Use-Schleife (bis zu
// drei Modellrunden). Zusammen mit einem vorgeschalteten Geräte-Sync PRO
// NUTZER lief das in einer einzigen 60-Sekunden-Function für ALLE Nutzer
// nacheinander. Live beobachtet: der erste Nutzer bekam sein Briefing, der
// zweite nicht — dessen Durchlauf wurde vom Vercel-Timeout hart abgebrochen,
// ohne Fehlermeldung (dieselbe Fehlerklasse wie bei der Plan-Regenerierung,
// siehe lib/plan.ts). Deshalb ein eigener, schlanker Pfad — auf dem Modell
// der proaktiv-Route (seit Phase 2 GLM; davor Sonnet, und "noch nie eine gute
// Morgen-Nachricht" war der Grund, dort nie am Modell zu sparen): das ist die
// eine Nachricht, die der Athlet jeden Tag ungefragt bekommt.
//
// "Ein Briefing braucht keine Tools" stand hier bis zum 30.08. — und stimmte
// nicht mehr, seit die Ueberlastungs-Pruefung im Kontext steht: der Morgengruss
// konnte REDUZIEREN feststellen und musste zusehen. Jetzt hat er die EINE
// Werkzeug-Runde aus lib/proaktivRunde.ts (edit_planned_workouts,
// schedule_message) — dieselbe wie die Nachricht nach dem Training, nicht die
// volle Chat-Schleife. (Bei REDUZIEREN kuerzt seit dem 25.12.2026 der Code,
// lib/lastpruefungAblauf.ts; der Gruss erklaert es nur.)

import { ACWR_NICHT_TRAGFAEHIG } from "./injuryKriterien";
import type { GarminSnapshot } from "./garminMetrics";
import { routeFuerAthlet } from "./llm/modellWahl";
import { darfProaktiv } from "./budget";
import { einheitenText } from "./planner";
import { standHeuteZeile } from "./tagesStand";
import { schluesselVorhanden } from "./llm/aufruf";
import { proaktiveWerkzeugRunde, PROAKTIV_WERKZEUG_HINWEIS } from "./proaktivRunde";
import { buildAthleteContext, COACH_PROACTIVE_MAX_TOKENS, coachSystemBlocks, HEALTH_CONTEXT_DAYS, kappeAmSatzende, merkeTokens } from "./coach";
import { zustellen, zustellwege } from "./deliver";
import { tdeeFuerHeute } from "./nutritionStore";
import { tageswertVonHeute } from "./tdee";
import { ladePlanSicht, getPlanAdherence } from "./plan";
import { loadAthleteState, type AthleteState } from "./engines/state";
import { ladeEngineSettings } from "./engines/settings";
import { entscheideTageslage } from "./engines/decision";
import {
  addCoachMessage,
  claimMorningBriefing,
  confirmMorningBriefingSent,
  claimNotification,
  confirmNotification,
  getActivities,
  getAthleteProfile,
  getCoachMessages,
  getHealthMetrics,
  getZyklusTage,
  getZyklusMarker,
  getMealsForDay,
  getMemoryEntries,
  getRaces,
  getRennserien,
  releaseMorningBriefing,
  getLatestGarminSnapshot,
  getOffeneNachrichten,
} from "./repo";
import { currentTimeIn, todayIsoZurich, todayRangeZurich, zeitzoneOderZurich } from "./time";
import { essenBesprochen, nachtBesprochen, nochNichtGenannt, ohneSchonGenanntes, vonHeute } from "./engines/besprochen";
import { krankheitGesperrt } from "./engines/frageTor";
import { fadenFuerSchreiber } from "./gespraechFuerSchreiber";
import { ladeEigenePrognoseKontext } from "./eigenePrognoseLaden";
import type { EigenePrognoseKontextDaten } from "./eigenePrognose";
import { getWeather, weatherToText } from "./weather";
import { ladeKalenderFuerKontext } from "./calendar/kontext";
import { istVorlaeufigerSchlaf } from "./repo";
import { LAST_ZEILEN } from "./trainingLoad";
import { schlafScoreAus } from "./garminSleep";
import { gleicheRhrMethode } from "./restingHrMethod";
import { FORMAT_KURZ } from "./textFormat";
import { stilFuer, stilSuffix, satzzahlFuer, type ReplyLength } from "./coachStil";
import { coachQuelle, mitQuelle } from "./coachQuelle";
import { essenImText, essensvorschlagHeute, ohneEssen } from "./essensvorschlag";
import { nachtStandAus, nachtTraegt, type NachtStand } from "./nachtLage";
import { berichtOhneNacht, nachtUrteilImText } from "./nachtImText";
import { SCHEDULE_TOOL } from "./scheduleTool";
import { hatVorlieben, verstoesseImText, vorliebenZeile } from "./essplan";
import { ladeMahlzeitenFenster, type MahlzeitenFenster } from "./mahlzeitenFenster";
import { vornameOderNull } from "./vorname";
import { sportBeispiele } from "./sportBeispiele";
import { jungerVerlauf, renderProaktivVerlauf, PROAKTIV_VERLAUF_HINWEIS, PROAKTIV_VERLAUF_LADEN, type VerlaufsZeile } from "./proaktivVerlauf";
import { krankheitAus, krankheitsNachfrage } from "./krankheit";
import { ladeKrankheitsVorgeschichte } from "./krankheitLaden";
import { cmjAbweichung, hatMorgenCheck, morgenCheckZeile } from "./morgenCheck";
import { rpeImKontext } from "./rpePruefung";
import { antwortZuerst } from "./antwortZuerst";
import { gemeinsameLage, letzteAuswertungen } from "./auswertung";
import { mergeDuplicateActivities } from "./analyticsShaping";
import { pruefeTadel } from "./engines/tadel";

// Der Morgengruss ist die einzige Nachricht, die der Athlet jeden Tag
// ungefragt bekommt — sie entscheidet, ob sich das Ganze nach einem Coach
// anfuehlt. Die frueheren Vorgaben ("maximal 5 Saetze, keine Rueckfrage",
// "gestriges Training einordnen") erzeugten genau das Gegenteil: eine
// Wiederholung dessen, was die Rueckmeldung nach dem Training am Vorabend
// schon gesagt hatte, ohne Anrede und ohne einen Grund zu antworten.
// Als Funktion statt Konstante (Review-Befund Phase 2): die Namens-Regel
// traegt den ECHTEN Vornamen des Athleten woertlich in der Anweisung — die
// erste Fassung hatte "Fynn" als hartkodiertes Beispiel, das unveraendert an
// JEDEN Athleten ging: fuer alle anderen war die Massnahme wirkungslos (sie
// mussten den Namen weiter aus dem Kontext uebernehmen — genau der Weg, auf
// dem der "Finn"-Wackler entstand), und im schlechtesten Fall haette das
// Modell den fremden Beispielnamen als Anrede aufgegriffen.
// `ausruestung` aus lib/sportBeispiele.ts: die Rueckfrage vor einer Reise nennt, was zur
// eigenen Sportart gehoert — vorher fragte sie auch eine Radfahrerin nach Laufschuhen.
// `mitEssen` aus lib/essensvorschlag.ts: ob heute ein Tag ist, an dem Essen
// etwas aendert. Bis zum 30.10. stand der Vorschlag in JEDER Morgennachricht.
// `ohneNacht` (R-143): die Nacht ist zum spaetesten Zeitpunkt noch nicht da. Dann sagt der Bericht
// das in einem Satz, urteilt nicht ueber die Erholung und aendert nichts am Plan. Der fertige Text
// wird darauf geprueft (lib/nachtImText.ts), und das Werkzeug fuer den Plan geht gar nicht mit.
type OhneNacht = { uhrFehlte: boolean };

const NACHT_PUNKT =
  '2. Die Nacht: JEDEN Rohwert nennen, der unter "Morgenzahlen" steht — Schlafdauer, Schlafscore, Ruhepuls und HRV, jeweils MIT der Abweichung von seiner Norm, wenn sie dort angegeben ist. Das ist R-50 (Abschnitt 5.8) und keine Stilfrage: der Athlet soll sehen, WORAUF sich deine Einschaetzung stuetzt, nicht nur das Ergebnis. Erst danach dein Urteil in einem Satz ("9.1 h, zwei ueber deiner Norm — das sieht gut aus"). Liegt ein Wert nicht vor, lass GENAU IHN weg; liegt gar nichts vor, lass den ganzen Punkt weg — erfinde nichts und erklaere auch nicht, dass Daten fehlen.';

// Ueber die Nacht schon geschrieben (R-141)? Dann entfaellt der Abschnitt. 19-mal nannte der Gruss sie
// kurz nach einem Gespraech darueber noch einmal vollstaendig («zur Vollständigkeit die Zahlen»).
const NACHT_GESAGT_PUNKT =
  "2. Die Nacht: darueber habt ihr heute schon geschrieben (siehe <letzte_wortwechsel>). Nenn die Werte nicht noch einmal und fass sie nicht zusammen. " +
  "Steht unter [zahlen] trotzdem ein Wert der Nacht, ist er seither dazugekommen: sag nur den, in einem Satz. Sonst lass den Punkt ganz weg.";

const ohneNachtPunkt = (o: OhneNacht) =>
  `2. Die Nacht fehlt: ${
    o.uhrFehlte
      ? "er hat gesagt, dass er die Uhr in der Nacht nicht getragen hat. Sag in genau EINEM Satz, dass du deshalb keine Werte von der Nacht hast."
      : "sie ist noch nicht uebertragen. Sag das in genau EINEM Satz, und dass du ihm die Werte nachreichst, sobald sie heute da sind."
  } Nenne keinen Wert zu Schlaf, Ruhepuls oder HRV, auch keinen von gestern, und urteile nicht ueber seine Erholung — weder gut noch schlecht, auch nicht vorsichtig.`;

const TAGESSTATUS_REGELN = `- Unter [zahlen] steht der "Tagesstatus" (GRUEN/GELB/ROT), im Kontext darunter der Block "Gate fuer die naechsten Einheiten" mit der Empfehlung fuer heute. Beides ist bereits fertig gerechnet. Aendert sich dadurch heute etwas, sag es in Alltagssprache (nie "Status GELB"): steht dort ein Downgrade, sprich es an und biete es an, statt es zu verordnen. Aendert sich nichts, schreibst du nichts davon: dass die Einheit bleibt, wie sie ist, braucht keine Begruendung.
- Pflichtblick in "## Ueberlastungs-Pruefung" und "## Trainingslast", BEVOR du die heutige Einheit empfiehlst. Faellt die Form seit mehreren Tagen bei GLEICHZEITIG abweichenden HRV-/Ruhepuls-Werten, empfiehlst du eine geplante HARTE Einheit nicht stur, sondern sprichst die Ermuedung an und bietest an, sie zu kuerzen oder zu verschieben.
- ${PROAKTIV_WERKZEUG_HINWEIS}`;

export const OHNE_NACHT_ZEILE =
  "Die Nacht von heute fehlt: nenne KEINE Werte zu Schlaf, Ruhepuls oder HRV, auch nicht die der Vortage aus dem Kontext, " +
  "und urteile nicht ueber seine Erholung. Sag in einem Satz, dass die Nacht fehlt (Punkt 2).";

const OHNE_NACHT_REGELN = `- Der Plan bleibt heute, wie er ist: nenn die Einheit, wie sie dort steht. Schlag keine Aenderung, Kuerzung oder Verschiebung vor, auch wenn im Kontext bei der Ueberlastungs-Pruefung oder beim Gate etwas anderes steht — das entscheidest du erst mit der Nacht. Ausnahme ist eine offene Krankheit oder Beschwerde: dort gilt, was im Kontext steht.`;

const briefingInstruction = (vorname: string | null, laenge: ReplyLength, ausruestung: string, mitEssen: boolean, ohneNacht: OhneNacht | null = null, nachtGesagt = false) => `Schreib ihm jetzt die Morgennachricht. Du schreibst als Erster, er hat dich nichts gefragt.

So baust du sie:
1. Kurzer Gruss mit seinem Vornamen${vorname ? ` — er heisst exakt »${vorname}«, uebernimm diese Schreibweise Buchstabe fuer Buchstabe, nie nach Gehoer` : " aus dem Athletenprofil — Buchstabe fuer Buchstabe so geschrieben, wie er dort steht, nie nach Gehoer"}. Passend zur UHRZEIT unten: ist es laengst nicht mehr Morgen, gruesse entsprechend und tu nicht so, als waere es frueh. Dass du dich spaeter meldest als sonst, erwaehnst du nicht: keine Entschuldigung und kein Grund.
${ohneNacht ? ohneNachtPunkt(ohneNacht) : nachtGesagt ? NACHT_GESAGT_PUNKT : NACHT_PUNKT}
3. Was heute ansteht, konkret aus dem Trainingsplan-Block: Name der Einheit, Dauer oder Distanz, Intensitaet/Zone. Nicht "eine lockere Einheit", sondern was wirklich dort steht. Ist heute Ruhetag, sag das klar und ohne Fuellsel.
4. Hoechstens EIN praktischer Hinweis, und nur, wenn er heute wirklich zaehlt: Wetter (nur wenn es die Einheit beeinflusst — Hitze, Regen, Kaelte), Uhrzeit-Empfehlung oder ein Erholungshinweis. Verpflegung nur, wenn unter [zahlen] eine Zeile "Ernaehrung heute" steht. Zaehlt heute nichts davon, lass den Punkt weg.
5. Ein kurzer Essensvorschlag fuer den Tag (5.11), NUR wenn unter [zahlen] eine Zeile "Ernaehrung heute" steht — sonst ganz weglassen, auch kein einzelner Satz zum Essen oder Trinken. Die Zeile steht nur an Tagen, an denen Essen etwas aendert (lange oder harte Einheit, Spiel, zwei Einheiten). Drei bis vier Zeilen, kein Ernaehrungsplan: je ein konkretes Beispiel fuer Fruehstueck, Mittag und Abend, passend zum Timing der heutigen Einheit. Ein Snack nur, wenn zwei Einheiten anstehen.
   - Portionen als HAND-MASS, nie in Gramm: 1 Faust Kohlenhydratquelle, 1 Handflaeche Proteinquelle, 1 Handvoll Gemuese, 1 Daumen Fett. Das kann er beim Kochen anwenden, ohne Waage.
   - Das Hand-Mass meint IMMER den fertigen Teller, nie das rohe Ausgangsgewicht. Reis und Pasta ziehen beim Kochen das Zwei- bis Dreifache an Wasser — "eine Faust Reis" heisst gekochter Reis.
   - Nenne Kategorien und Beispiele, keine Diaetvorschrift, und rechne ihm keine Gramm vor (6.3/14.3).
   - Steht in der Zeile "Was er isst", haelt sich JEDES Beispiel daran: ein Vegetarier bekommt weder Fleisch noch Fisch, eine Allergie ist tabu. Eine Abmachung zum Essen aus dem Gedaechtnis (z.B. keine Zwischenmahlzeiten) gilt hier genauso.
6. Steht unter [zahlen] "Morgen-Items heute noch nicht erfasst", frag NICHT selbst danach: unter deiner Nachricht erscheint eine Karte, auf der er Muedigkeit, Muskelkater, Stress und Motivation (je 1-5) antippt (R-59, Abschnitt 5.8) — eine Frage im Text staende doppelt da. Schreibt er die Zahlen trotzdem, trag alle mit log_health_metric ein (Feld morgenCheck) — den Stress gibst du dort ebenfalls als 1-5, die Umrechnung mache ich. Steht dort dagegen schon eine Zeile mit seinen Werten, nimm sie in deine Einschaetzung auf.
7. Eine kurze, echte Rueckfrage, WENN sie etwas bringt: wie sich die Beine anfuehlen, ob die geplante Zeit passt, wie ein Training gestern war, das noch keine Bewertung hat. Hat er gerade nichts zu beantworten, lass sie weg — eine Pflichtfrage jeden Morgen nervt. Steht die Karte mit den vier Zahlen darunter, reicht das als Rueckfrage: nicht beides. AUSNAHME: steht unter [zahlen] "Krankheit offen", ist die Frage danach heute Pflicht, auch neben der Karte, und dann die einzige im Text.

Regeln:
- Steht im "## Kalender"-Block unter "Erkannte Abwesenheiten" etwas, das INNERHALB DER NAECHSTEN DREI TAGE beginnt, sprich es genau EINMAL an — als Rueckfrage, nicht als Feststellung ("Ab Donnerstag bist du drei Tage unterwegs, oder? Soll ich die lange Einheit vorziehen?"). Frag mit, ob er ${ausruestung} dabei hat. Beginnt es spaeter oder steht dort nichts, erwaehne es gar nicht. Behaupte NIE, dass er verreist — die Erkennung kann sich irren, er weiss es besser als du.
${ohneNacht ? OHNE_NACHT_REGELN : TAGESSTATUS_REGELN}
- Eine lockere Grundlageneinheit — auch eine lange (Longrun, lange Ausfahrt) — nimmst du NIE allein wegen der Form zurueck (Abschnitt 16.1). Negative Form ist im Aufbau der Normalfall; entscheidend ist die Richtung ueber mehrere Tage, und die steht im Trainingslast-Block.
- ${PROAKTIV_VERLAUF_HINWEIS} Ein gestriges Training erwaehnst du nur, wenn es fuer HEUTE etwas aendert.
- Nenne NIE eine Geraetemarke (Abschnitt 5.6). Sag "deine Uhr", "dein Schlaf-Tracking", "deine Herzfrequenzdaten" — nie den Herstellernamen, egal woher die Daten stammen.
- Zahlen IMMER als Ziffern (8.4 h, 45 bpm) — nie ausgeschrieben, nie Ziffer fuer Ziffer verlesen.
- KEINE Zahlengrenze mehr fuer die Morgenzahlen. Hier stand "nenn hoechstens zwei Zahlen", und das machte R-50 unmoeglich: die Regel verlangt vier bis sechs Rohwerte (Schlafdauer, Score, Ruhepuls, HRV, je mit Abweichung). Die Zwei-Zahlen-Regel gilt weiterhin im CHAT (lib/coach.ts) — dort beantwortet der Coach eine Frage, hier legt er seine Datenbasis offen. Fuer alles AUSSERHALB der Morgenzahlen (Trainingslast, Plan, Ernaehrung) bleibt sie auch hier sinnvoll: ordne ein, statt aufzuzaehlen.
- ${FORMAT_KURZ} Keine Aufzaehlungszeichen — das laeuft im Messenger und liest sich als Fliesstext.
- Schreib wie ein Mensch, der ihn kennt — aber in korrektem Deutsch: richtige Gross- und Kleinschreibung ("Guten Morgen", nicht "guten morgen"), Hochdeutsch ohne Dialekt, Schweizer Rechtschreibung heisst nur "ss" statt "ß". Locker im Ton heisst nicht schlampig in der Form.
- ${mitEssen ? `${satzzahlFuer(laenge)} — der Essensvorschlag braucht Platz, der Rest bleibt knapp.` : `${satzzahlFuer(laenge, "morgengruss", false)} — heute ohne Essensvorschlag, also knapp.`}`;

export type BriefingResult =
  | { ok: true; sent: boolean; kanal?: "messenger" | "web" }
  | { ok: false; error: string }
  /**
   * Bewusst nicht gesendet: Probezeit abgelaufen oder eine Notbremse
   * (darfProaktiv). Kein Fehler — wer sein Probeabo nicht verlaengert, loest
   * im Morgenlauf keine Fehlermeldung aus (27.10.2026).
   */
  | { ok: false; error: string; ausgesetzt: true };

// Erzeugt das Briefing und stellt es best-effort zu.
//
// REIHENFOLGE: Der Tag wird VOR dem Modellaufruf reserviert (claim) und bei
// einem Fehlschlag wieder freigegeben. Ein Zustellungsfehler DANACH darf
// dagegen nie einen erneuten, kostenpflichtigen Versuch ausloesen — genau das
// war die Ursache der Kostenexplosion in der neunzehnten Session.
// `state` durchreichen, wenn der Aufrufer den Tresor-Zustand schon geladen
// hat (lib/proactive.ts tut das) — sonst wird derselbe Zustand im selben Lauf
// ein zweites Mal berechnet.
/**
 * Die Rohwerte der Nacht — R-50 (Abschnitt 5.8).
 *
 * "Der Morgenbericht zeigt IMMER, wenn verfuegbar, die tatsaechlichen
 * Rohwerte, nicht nur die daraus abgeleitete Einschaetzung: HRV-Wert
 * (+ Abweichung von Baseline), Ruhepuls (+ Abweichung), Schlafdauer,
 * Schlafqualitaets-Score. Prinzip: Der Athlet sieht immer, worauf sich die
 * Einschaetzung des Coaches stuetzt - nicht nur das Ergebnis."
 *
 * ALS EIGENE FUNKTION, nicht inline: sonst ist die Regel nur ueber einen
 * kompletten Briefing-Lauf mit Datenbank und Modellaufruf pruefbar — und
 * genau deshalb war sie bisher nie getestet. Siehe tests/rohwerte.test.mjs.
 *
 * Die ABWEICHUNG steht ausdruecklich dabei, nicht nur Wert und Norm
 * nebeneinander: der Athlet soll nicht subtrahieren muessen, und das Modell
 * soll die Richtung nicht aus zwei Zahlen erschliessen.
 */
/**
 * Fehlt ein Wert der Nacht von heute, sagt eine Zeile unter den Morgenzahlen das
 * ausdruecklich — sonst nimmt das Modell die juengste Nacht aus dem Kontext und nennt
 * sie "die Nacht". Gefunden bei der Analyse aller Chats vom 15.11.2026 an drei Konten:
 * die Uhr hatte noch nicht synchronisiert, und der Gruss nannte Schlaf und Ruhepuls von
 * gestern als die von heute. Die Regel "erklaere nicht, dass Daten fehlen" bleibt: die
 * Zeile ist eine Anweisung an das Modell, kein Satz fuer den Athleten.
 */
export function fehlendeNachtwerteZeile(heute: { sleepHours?: number | null; restingHr?: number | null; hrv?: number | null } | undefined): string | null {
  const fehlt: string[] = [];
  if (heute?.sleepHours == null) fehlt.push("Schlaf");
  if (heute?.restingHr == null) fehlt.push("Ruhepuls");
  if (heute?.hrv == null) fehlt.push("HRV");
  if (fehlt.length === 0) return null;
  if (fehlt.length === 3) {
    return (
      "Die Nacht von heute ist noch nicht uebertragen: nenne KEINE Werte zu Schlaf, Ruhepuls oder HRV — auch nicht die der Vortage " +
      "aus dem Kontext, das waeren nicht die Werte dieser Nacht. Lass den Punkt «die Nacht» weg, ohne zu erklaeren, dass etwas fehlt."
    );
  }
  return `Fuer die Nacht von heute fehlt noch: ${fehlt.join(", ")}. Nenne dafuer keinen Wert eines Vortags aus dem Kontext — er waere nicht von dieser Nacht.`;
}

export function rohwerteZeilen(
  heute:
    | {
        sleepHours?: number | null;
        sleepStatus?: string | null;
        sleepDetail?: unknown;
        restingHr?: number | null;
        restingHrMethod?: string | null;
        hrv?: number | null;
      }
    | undefined,
  basis: { sleepHours?: number | null; restingHr?: number | null; restingHrMethod?: string | null; hrv?: number | null }[],
): string[] {
  // Erst ab fuenf Vergleichstagen ist eine "Norm" mehr als ein Zufallswert.
  const schnitt = (werte: (number | null | undefined)[]) => {
    const v = werte.filter((x): x is number => x != null);
    return v.length >= 5 ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const mitAbweichung = (wert: number, norm: number | null, einheit: string, stellen = 0) => {
    if (norm == null) return `${wert.toFixed(stellen)}${einheit}`;
    const d = wert - norm;
    // Unter einer halben Einheit ist die Abweichung Rauschen, kein Signal.
    const richtung =
      Math.abs(d) < 0.5
        ? "wie seine Norm"
        : `${d > 0 ? "+" : ""}${d.toFixed(stellen)} gegen seine Norm ${norm.toFixed(stellen)}${einheit}`;
    return `${wert.toFixed(stellen)}${einheit} (${richtung})`;
  };

  const zeilen: string[] = [];
  if (heute?.sleepHours != null) {
    zeilen.push(
      `Schlaf ${mitAbweichung(heute.sleepHours, schnitt(basis.map((h) => h.sleepHours)), " h", 1)}` +
        (istVorlaeufigerSchlaf(heute.sleepStatus ?? null)
          ? ` — die Uhr meldet den Wert noch als vorlaeufig (${heute.sleepStatus}), er kann sich noch nach oben korrigieren. Sag das dazu, statt ihn als endgueltig zu behandeln.`
          : ""),
    );
  }
  // Der Schlafscore liegt seit dem Schlafphasen-Ausbau in
  // health_metrics.sleep_detail, wurde hier aber nie gerendert — der Athlet
  // sah die DAUER der Nacht, nie ihre Bewertung.
  //
  // schlafScoreAus statt parseSchlafDetail: gespeichert wird das ERGEBNIS
  // des Parsers, nicht die rohe Antwort. parseSchlafDetail darauf ergibt
  // null — die Zeile waere stillschweigend nie erschienen.
  const score = schlafScoreAus(heute?.sleepDetail ?? null);
  if (score) {
    zeilen.push(`Schlafscore ${score.score}${score.label ? ` (${score.label})` : ""}`);
  }
  if (heute?.restingHr != null) {
    // ── NUR TAGE DERSELBEN MESSMETHODE ───────────────────────────────────
    //
    // Der Ruhepuls kommt je nach Lage aus zwei verschiedenen Quellen: Garmins
    // eigener, gerechneter Wert ("device") und unsere Naeherung ueber das
    // Tagesminimum der Herzfrequenzkurve ("estimated_min_hr"). Ihr
    // systematischer Unterschied liegt in diesem Projekt belegt bei 4-6 bpm.
    //
    // Ohne Filter erschiene dieser Methodenbruch als ABWEICHUNG DES ATHLETEN —
    // genau der Vorfall, bei dem die Trainingsbereitschaft auf 7 von 100 fiel,
    // waehrend der Ruhepuls in Wahrheit nie gestiegen war. Fuenf andere
    // Rechenstellen filtern deshalb (overload, analyticsReadiness, alerts,
    // readiness); der Morgengruss war die einzige Ausnahme — und ausgerechnet
    // er zeigt den Wert dem Athleten als Beleg fuer das Urteil (R-50).
    const gleicheMethode = basis.filter((h) => gleicheRhrMethode(h.restingHrMethod, heute.restingHrMethod));
    zeilen.push(`Ruhepuls ${mitAbweichung(heute.restingHr, schnitt(gleicheMethode.map((h) => h.restingHr)), " bpm")}`);
  }
  if (heute?.hrv != null) {
    zeilen.push(`HRV ${mitAbweichung(heute.hrv, schnitt(basis.map((h) => h.hrv)), " ms")}`);
  }
  return zeilen;
}

export async function sendMorningBriefing(
  userId: string,
  todayIso: string,
  vorhandenerState?: AthleteState,
  /**
   * Vorbehalt zum Schlafwert, wenn das Geraet die Nacht nicht bestaetigt hat.
   *
   * Geht als eigene, hervorgehobene Anweisung in den Prompt — NICHT als
   * Fussnote hinterher. Der Coach soll die Zahl gar nicht erst als Tatsache
   * behaupten: genau das war der gemeldete Schaden ("nur 4 h Schlaf", waehrend
   * es 10 waren).
   */
  schlafVorbehalt?: string,
  /** Der Stand der Nacht aus der Aufwach-Pruefung (lib/engines/wake.ts). Ohne Angabe aus den Tageszeilen. */
  nachtBefund?: NachtStand,
): Promise<BriefingResult> {
  // Vor dem Modellaufruf klaeren, ob ueberhaupt jemand die Nachricht bekommen
  // kann — ein verbundener Messenger ist nicht dasselbe wie ein konfigurierter.
  const wege = await zustellwege(userId);
  if (!wege.moeglich) return { ok: false, error: wege.grund ?? "Zustellung nicht möglich." };

  // Budget-Sperre VOR der Reservierung: eine Absage darf den Tag nicht
  // verbrennen. Dieselbe Reihenfolge wie bei der Zustellbarkeit oben — erst
  // klaeren, ob der Aufruf ueberhaupt stattfinden darf, dann reservieren.
  const entscheid = await darfProaktiv(userId, "briefing");
  if (!entscheid.erlaubt) {
    return { ok: false, error: entscheid.nachricht ?? "Monatsbudget erreicht.", ausgesetzt: true };
  }
  // fremdErlaubt: dieser Pfad laeuft ueber die Werkzeug-Runde (chatAufruf)
  // und kann deshalb auch ein Nicht-Anthropic-Modell ausfuehren.
  const routing = await routeFuerAthlet(userId, "proaktiv", entscheid.budget, { fremdErlaubt: true });
  // Die vier Gedaechtnis-Regler von /admin. Ohne Durchreichen greifen die
  // Funktionsvorgaben aus lib/engines/memory.ts, und der Betreiber verstellt
  // eine Einstellung, die dieser Pfad gar nicht liest.
  const cfg = await ladeEngineSettings();
  // Erst NACH der Modellwahl pruefbar, welcher Schluessel gebraucht wird — aber
  // noch VOR der Reservierung, sonst verbrennt eine Absage den Tag.
  if (!schluesselVorhanden(routing.model)) return { ok: false, error: `Kein Schluessel fuer ${routing.model} konfiguriert.` };

  const profile = vorhandenerState?.profile ?? (await getAthleteProfile(userId));
  if (!(await claimMorningBriefing(userId, todayIso))) {
    // Ein anderer Ausloeser war schneller — nicht doppelt schreiben.
    // sent:false ist wichtig: sonst meldet der Aufrufer "gesendet", obwohl
    // dieser Lauf gar nichts getan hat — genau die irrefuehrende Meldung,
    // die das Doppelnachrichten-Problem so lange verdeckt hat.
    return { ok: true, sent: false };
  }
  // ── AB HIER IST DER TAG RESERVIERT ───────────────────────────────────────
  //
  // Alles Folgende MUSS die Reservierung bei einem Fehler wieder freigeben.
  // Warum das eine eigene Absicherung braucht: dieser Block macht zehn
  // Datenbank- und Netzwerkaufrufe (Plan, Soll-Ist, Wetter, Gedaechtnis,
  // Garmin-Schnappschuss). Er lag ungeschuetzt zwischen dem Claim und dem
  // try/catch um den Modellaufruf — ein Wurf hier setzte das Datum, schickte
  // aber nichts, und weil das Datum stand, versuchte es bis zum naechsten Tag
  // niemand mehr.
  //
  // In Produktion belegt (07.08.): morning_briefing_last_sent_date stand bei
  // zwei von drei Konten auf HEUTE, waehrend es in sent_notifications keine
  // einzige 'morning'-Zeile fuer diesen Tag gab. Genau dieses Muster.
  let daten: {
    activities: Awaited<ReturnType<typeof getActivities>>;
    healthDays: Awaited<ReturnType<typeof getHealthMetrics>>;
    krankheitsVorher: Awaited<ReturnType<typeof ladeKrankheitsVorgeschichte>>;
    zyklusTage: Awaited<ReturnType<typeof getZyklusTage>>;
    zyklusMarker: Awaited<ReturnType<typeof getZyklusMarker>>;
    races: Awaited<ReturnType<typeof getRaces>>;
    /** Die Marker der MX-Rennserien (R-85) — getRaces liefert sie bewusst nicht. */
    rennserien: Awaited<ReturnType<typeof getRennserien>>;
    memory: Awaited<ReturnType<typeof getMemoryEntries>>;
    garmin: GarminSnapshot | null;
    eigenePrognose: EigenePrognoseKontextDaten | null;
    erweiterterPlan: Awaited<ReturnType<typeof ladePlanSicht>>;
    adherence: Awaited<ReturnType<typeof getPlanAdherence>>;
    mealsToday: MahlzeitenFenster["heute"];
    /** undefined = nicht geladen (dann rendert der Block nichts, statt "keine eingeplant" zu behaupten). */
    geplant: AthleteState["geplant"] | undefined;
    mahlzeitenFenster: MahlzeitenFenster["fenster"];
    weather: string;
    kalender: Awaited<ReturnType<typeof ladeKalenderFuerKontext>>;
    /** undefined = nicht nachgesehen (dann rendert der Block nichts). */
    /** Vier Tage, ungekuerzt: der Aufruf bekommt die letzten zehn Beitraege, das Nachsehen alles. */
    verlauf: VerlaufsZeile[];
  };
  try {
    // Liegt der Tresor-Zustand schon vor (der proaktive Lauf laedt ihn EINMAL
    // je Phase), kommt alles daraus. Dieser Pfad lud vorher trotz uebergebenem
    // Zustand Profil, Aktivitaeten, Gesundheit, Wettkaempfe, Gedaechtnis und
    // den Garmin-Schnappschuss ein zweites Mal. Nur das Zyklus-Fenster
    // (laenger als healthDays) bleibt eine eigene, kleine Abfrage — und das
    // Soll-Ist wird wie bisher aus der ROHEN Liste gerechnet.
    const s = vorhandenerState;
    // Laengeres Fenster fuer das RED-S-Zyklussignal (siehe getZyklusTage).
    const zyklusTage = await getZyklusTage(userId);
    const krankheitsVorher = s?.krankheitsVorher ?? (await ladeKrankheitsVorgeschichte(userId));
    const zyklusMarker = s?.zyklusMarker ?? (await getZyklusMarker(userId));
    const [activities, healthDays, races, memory, garmin] = s
      ? ([s.rawActivities, s.healthDays, s.races, s.memory, s.garmin] as const)
      : await (async () => {
          const [a, h, r, m, g] = await Promise.all([
            getActivities(userId, LAST_ZEILEN),
            getHealthMetrics(userId, HEALTH_CONTEXT_DAYS),
            getRaces(userId),
            getMemoryEntries(userId),
            getLatestGarminSnapshot(userId),
          ]);
          return [a, h, r, m, (g?.payload ?? null) as GarminSnapshot | null] as const;
        })();
    const erweiterterPlan = s ? s.sicht : await ladePlanSicht(userId, profile, races);
    const rennserien = s ? s.rennserien : await getRennserien(userId);
    const eigenePrognose = s ? s.eigenePrognose : await ladeEigenePrognoseKontext(userId, { heute: todayIsoZurich(), geburtsjahr: profile.birthYear ?? null });
    const adherence = await getPlanAdherence(userId, activities);
    // Ohne mealsToday behauptet der Kontext-Block "Heute noch nichts erfasst",
    // obwohl Mahlzeiten vorliegen — im Morgen-Briefing meist harmlos, aber es
    // soll nicht falsch dastehen.
    const { fenster: mahlzeitenFenster, heute: mealsToday } = s
      ? { fenster: s.mahlzeitenFenster, heute: s.mealsToday }
      : await ladeMahlzeitenFenster(userId);
    // Wetter ist der wackligste Aufruf hier (fremder Dienst, kein Vertrag mit
    // uns) und zugleich der entbehrlichste — er darf die Nachricht nie
    // verhindern.
    let weather = "";
    try {
      weather = weatherToText(await getWeather(profile.city));
    } catch (err) {
      console.warn(`Morgen-Briefing ${userId}: Wetter nicht abrufbar:`, err);
    }

    // Kalender — nur freigegebene, und nur wenn ueberhaupt einer verbunden ist
    // (sonst gibt die Funktion null zurueck und es entsteht kein Block).
    // Wie das Wetter ein fremder Dienst: darf die Nachricht nie verhindern.
    let kalender: Awaited<ReturnType<typeof ladeKalenderFuerKontext>> = null;
    try {
      kalender = await ladeKalenderFuerKontext(userId, profile.timezone);
    } catch (err) {
      console.warn(`Morgen-Briefing ${userId}: Kalender nicht abrufbar:`, err);
    }

    // Der juengste Gespraechsverlauf — BEIDE Rollen.
    //
    // Hier stand bis zum 16.09.2026 ein Filter auf die eigene Rolle: der
    // Morgengruss sah ausschliesslich seine EIGENEN letzten drei Nachrichten
    // (als Schutz gegen Wiederholung) und nie, was der Athlet geschrieben
    // hatte. Belegt an dem Tag: 13 Minuten nach einem Gespraech ueber sein
    // Match und seine schweren Beine begruesste er ihn wie beim ersten
    // Kontakt, nannte den erhoehten Ruhepuls raetselhaft und fragte erneut
    // nach dem Befinden. Begruendung und Fenster: lib/proaktivVerlauf.ts.
    const verlauf = vorhandenerState?.verlauf ?? (await getCoachMessages(userId, PROAKTIV_VERLAUF_LADEN.tage, PROAKTIV_VERLAUF_LADEN.zeilen));

    daten = {
      activities,
      healthDays,
      krankheitsVorher,
      zyklusTage,
      zyklusMarker,
      races,
      rennserien,
      memory,
      // Garmins eigene Trainingsanalyse (VO2max, Trainingsstatus, Readiness,
      // Prognosen) — als jsonb abgelegt, deshalb hier einmal typisiert.
      garmin,
      eigenePrognose,
      erweiterterPlan,
      adherence,
      mealsToday,
      // Aus dem Zustand, sonst frisch: der Morgengruss kann selbst eine
      // Nachricht einplanen und muss dafuer wissen, was schon steht.
      //
      // Mit .catch(): dieser Aufruf steht im try, dessen catch den ganzen
      // Morgengruss abbricht (releaseMorningBriefing weiter unten). Eine
      // Nebeninformation darf die Nachricht nicht kosten — faellt sie aus,
      // entfaellt der Block und der Coach fragt notfalls das Werkzeug, wie
      // vorher. Derselbe Umgang wie mit Wetter und Kalender darueber.
      geplant: s ? s.geplant : await getOffeneNachrichten(userId).catch(() => undefined),
      mahlzeitenFenster,
      weather,
      kalender,
      verlauf,
    };
  } catch (err) {
    await releaseMorningBriefing(userId);
    return {
      ok: false,
      error: `Daten für das Briefing nicht ladbar: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const { activities, healthDays, krankheitsVorher, zyklusTage, zyklusMarker, races, rennserien, memory, garmin, eigenePrognose, adherence, mealsToday, geplant, mahlzeitenFenster, weather, kalender, verlauf } = daten;
  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase, customCoverageUntil, gemeinsameTermine } =
    daten.erweiterterPlan;

  // ── DECISION ENGINE ──────────────────────────────────────────────────────
  // Die Befunde werden VOR dem Modellaufruf gerechnet (kostenlos) und als
  // fertige Zeilen mitgegeben. Das Modell muss weder Trainingslast noch
  // Überlastung noch Soll-Ist selbst herleiten — es schreibt nur noch die
  // Nachricht. Kürzerer Prompt, weniger Interpretationsspielraum, und die
  // fachliche Bewertung ist reproduzierbar statt von der Tagesform des
  // Modells abhängig.
  let befunde = "";
  // Fehlen die vier Morgen-Items heute, haengt unter der Nachricht die Karte
  // zum Antippen (unten, [[morgencheck: …]]) — gesetzt, wo die Zeile dazu entsteht.
  let morgenKarte = false;
  // Steht heute ein Essensvorschlag an? Gesetzt, wo die Zeile dazu entsteht.
  let essenHeute = false;
  /** Ueber diese Nacht habt ihr heute schon geschrieben (lib/engines/besprochen.ts). */
  let nachtGesagt = false;
  // Steht unter "## Energieverfuegbarkeit" eine MASSNAHME? Dann darf der Text
  // Essen nennen, auch ohne Vorschlag (lib/essensvorschlag.ts, Kopf).
  let energieWarnung = false;
  // Steht ein grosser Tag noch in der Last (R-128)? Der Satz dazu darf durch das Hinweis-Tor.
  let lastHinweis = false;
  // Fehlt die Nacht (R-143): kein Urteil ueber die Erholung, keine Planaenderung, ein Satz dazu.
  const nacht = nachtBefund ?? vorhandenerState?.nacht ?? nachtStandAus(healthDays, todayIso);
  const ohneNacht: OhneNacht | null = nachtTraegt(nacht)
    ? null
    : { uhrFehlte: healthDays.find((h) => h.date === todayIso)?.tagesDetail?.nachtMeldung?.art === "ohne_uhr" };
  try {
    const engineState = vorhandenerState ?? (await loadAthleteState(userId, { nacht }));
    const decisions = entscheideTageslage(engineState)
      .filter((d) => d.fakten.length > 0)
      // Die Ueberlastung stuetzt sich auf HRV und Ruhepuls: ohne die Nacht kein Befund von heute.
      .filter((d) => !ohneNacht || d.kind !== "ueberlastung");
    befunde = decisions.map((d) => `[${d.kind}]\n${d.fakten.map((f) => `- ${f}`).join("\n")}`).join("\n\n");

    // Harte Morgenzahlen, gerechnet statt hergeleitet. Vorbild ist die vom
    // Athleten geschickte Referenznachricht: "4.1h Schlaf nach Garmin — kurz,
    // aber AUTO_TENTATIVE. RHR heute bei 49, unveraendert zur Baseline."
    // Ohne diesen Block blieb die Morgennachricht allgemein ("gut geschlafen").
    const heute = engineState.healthDays.find((h) => h.date === engineState.today);
    const basis = engineState.healthDays.filter((h) => h.date !== engineState.today).slice(0, 30);
    const schnitt = (werte: (number | null)[]) => {
      const v = werte.filter((x): x is number => x != null);
      return v.length >= 5 ? v.reduce((a, b) => a + b, 0) / v.length : null;
    };
    const jetztIst = new Date();
    const zoneHier = zeitzoneOderZurich(profile.timezone);
    const heuteGeschrieben = vonHeute(verlauf, jetztIst, zoneHier);
    nachtGesagt = !ohneNacht && nachtBesprochen(heuteGeschrieben, heute, jetztIst);
    const rohwerte = ohneNacht ? [] : rohwerteZeilen(heute, basis);
    const zeilen: string[] = nachtGesagt ? nochNichtGenannt(rohwerte, heuteGeschrieben, jetztIst) : [...rohwerte];
    // Fehlt ein Wert dieser Nacht, sagt es eine Zeile ausdruecklich (fehlendeNachtwerteZeile).
    const fehlt = ohneNacht ? OHNE_NACHT_ZEILE : nachtGesagt ? null : fehlendeNachtwerteZeile(heute);
    if (fehlt) zeilen.push(fehlt);
    if (engineState.load) {
      zeilen.push(
        `Fitness ${engineState.load.ctl}, Ermuedung ${engineState.load.atl}, Form ${engineState.load.tsb}` +
          (engineState.acwr != null ? `, Load Ratio ${engineState.acwr}${engineState.acwrTragfaehig === false ? ` (${ACWR_NICHT_TRAGFAEHIG})` : ""}` : ""),
      );
    }
    // Die letzte Einheit als Vergleichspunkt — der Screenshot nennt genau das
    // ("nach dem groesseren Freitagslauf, 75 statt 28 TSS").
    const zuletzt = engineState.activities[0];
    if (zuletzt) {
      zeilen.push(
        `Zuletzt: ${zuletzt.title} am ${zuletzt.date} (${zuletzt.distanceKm} km, ${zuletzt.durationMin} Min` +
          (zuletzt.avgHr ? `, Ø Puls ${zuletzt.avgHr}` : "") +
          (zuletzt.rpe ? `, ${rpeImKontext(zuletzt, engineState.profile.performanceSettings)}` : "") +
          ")",
      );
    }
    // 8.4: bei zwei Einheiten nennt der Morgengruss beide — sonst erfaehrt der
    // Athlet von der Abendeinheit gar nichts.
    const heuteText = einheitenText(engineState.plan, engineState.today);
    if (heuteText) zeilen.push(`Heute laut Plan: ${heuteText}`);
    // Was davon schon gemacht ist (lib/tagesStand.ts): wer vor dem Morgengruss
    // trainiert oder die Einheit ohne Uhr gemeldet hat, liest sonst "heute
    // steht dein Lauf an" (Bewertung vom 09.12.2026: "Manchmal vergisst die
    // KI, dass das Training schon gemacht wurde").
    const standHeute = standHeuteZeile({ datum: engineState.today, plan: engineState.plan, aktivitaeten: engineState.activities });
    if (standHeute) zeilen.push(standHeute);

    // 5.8 / R-59: die vier subjektiven Kurz-Items.
    //
    // Die Zeile sagt ausdruecklich, OB heute schon etwas vorliegt — sonst
    // fragt der Coach jeden Morgen erneut, auch wenn der Athlet schon
    // geantwortet hat. Eine Pflichtfrage, die sich wiederholt, ist genau
    // die Benachrichtigungsmuedigkeit, die 5.12 vermeiden will.
    const heutigerCheck = engineState.healthDays.find((h) => h.date === todayIso)?.morgenCheck;
    morgenKarte = !hatMorgenCheck(heutigerCheck);
    zeilen.push(
      hatMorgenCheck(heutigerCheck)
        ? morgenCheckZeile(heutigerCheck)
        : "Morgen-Items heute noch nicht erfasst (Muedigkeit, Muskelkater, Stress, Motivation, je 1-5)",
    );

    // Eine offene Krankheit: einmal am Tag nachfragen, bis er sich gesund meldet
    // (lib/krankheit.ts). Hat er heute schon etwas gesagt, steht hier nichts.
    const krankFrage = krankheitsNachfrage(krankheitAus([...engineState.healthDays, ...engineState.krankheitsVorher], engineState.today), engineState.today);
    // Und nicht, wenn er in den letzten Stunden davon geschrieben hat oder heute schon gefragt wurde (R-151).
    if (krankFrage && !krankheitGesperrt({ zeilen: verlauf, einheiten: engineState.activities, beschwerden: profile.beschwerden, zone: zoneHier }, jetztIst)) zeilen.push(krankFrage);

    // Sprunghoehe gegen die EIGENE Norm (16.4.6) — ohne Schwelle, weil das
    // Dokument ausdruecklich "keine universelle X-Prozent-Grenze ohne eigene
    // Validierung" verlangt. Der Wert wird berichtet, damit der Coach ihn
    // einordnen kann; er loest von sich aus nichts aus.
    const cmj = cmjAbweichung(
      heutigerCheck?.cmjCm,
      engineState.healthDays.filter((h) => h.date !== todayIso).map((h) => h.morgenCheck?.cmjCm),
    );
    if (cmj) {
      zeilen.push(
        `Sprunghoehe ${heutigerCheck?.cmjCm} cm, ${cmj.abweichungPct > 0 ? "+" : ""}${cmj.abweichungPct}% gegenueber seiner Norm (${cmj.normCm} cm) — als Beobachtung nennen, nicht als Urteil`,
      );
    }

    // 5.8: AMPELSTATUS UND DOWNGRADE-HINWEIS, gerechnet statt hergeleitet.
    //
    // Das Dokument verlangt fuer die Morgennachricht ausdruecklich einen
    // "Kurzstatus (Ampel-Logik: gruen/gelb/rot)" plus "ggf. Downgrade-Hinweis
    // fuer die heutige Einheit". Beides stand bisher nirgends — das Modell
    // musste es aus Einzelwerten selbst ableiten, und genau dabei ist es
    // nachweislich in die 16.1-Falle gelaufen (lockere Einheit wegen der Form
    // in Frage gestellt).
    const ampel =
      engineState.overload.level === "reduzieren"
        ? "ROT"
        : engineState.overload.level === "beobachten"
          ? "GELB"
          : "GRUEN";
    // Ohne die Nacht keine Ampel: sie waere ein Urteil ueber die Erholung (R-143).
    if (!ohneNacht) zeilen.push(
      `Tagesstatus: ${ampel}` +
        (engineState.overload.level !== "ok" && engineState.overload.action
          ? ` — ${engineState.overload.action}`
          : ""),
    );
    // ── KEIN EIGENER GATE-BLOCK MEHR ──────────────────────────────────────
    //
    // Hier stand eine zweite Gate-Berechnung fuer die heutige Einheit — mit
    // ZWEI hart gesetzten Eingaben: `returnToTraining: false` und
    // `phase: "aufbau"`. Wiedereinstieg (Abschnitt 11) und Taper-Steuerung
    // (7.2) waren in der Morgennachricht damit per Konstruktion tot, waehrend
    // lib/coach.ts beide Werte ableitet.
    //
    // Repariert wurde das durch WEGLASSEN, nicht durch Nachziehen: der Block
    // "## Gate fuer die naechsten Einheiten" steht ohnehin unbedingt im
    // <athlete_context> DERSELBEN Anfrage (buildAthleteContext weiter unten)
    // und deckt ueber `filter(d => d.date >= today).slice(0, 3)` den heutigen
    // Tag mit ab — korrekt parametriert, mit MX-Kontext und mit Titel. Eine
    // dritte Rechenstelle waere die naechste Divergenz gewesen.

    // ── 5.11 / R-37: Grundlage fuer den Essensvorschlag ────────────────────
    //
    // 6.5 liefert die Zielspanne, 5.9 das Timing — aber nicht die Uebersetzung
    // in tatsaechliche Mahlzeiten. Genau da bricht die Umsetzung sonst ab:
    // "520 g Kohlenhydrate heute" ist fuer viele eine Blackbox.
    //
    // Der Bedarf wird hier GERECHNET (kein Modellaufruf, kein Aufpreis), die
    // Zielwerte kommen aus dem gespeicherten Profil. Fehlt beides, entfaellt
    // der Vorschlag stillschweigend — geraten wird nichts.
    //
    // Und nur an einem Tag, an dem Essen etwas aendert (lib/essensvorschlag.ts):
    // bis zum 30.10. stand der Vorschlag in jeder Morgennachricht jedes Kontos.
    // Seit dem 01.11. mit seiner Einstellung auf /coach: "Nur wenn ich frage"
    // heisst auch hier nichts. "Nur am Morgen" und "Wenn es zaehlt" lassen
    // den Morgengruss wie bisher entscheiden.
    const essen = essensvorschlagHeute(
      plan.filter((p) => p.date === engineState.today),
      races.some((r) => r.date === engineState.today && r.kind !== "trainingslager" && !r.cancelledAt),
      profile.essenHinweise,
    );
    // Eine Warnung bei zu wenig Energie darf Essen nennen, in jeder Stufe —
    // die Pruefung des fertigen Texts unten laesst sie stehen.
    energieWarnung = engineState.reds.level === "hinweis" || engineState.reds.level === "verdacht";
    lastHinweis = !ohneNacht && engineState.overload.grosserTag?.hinweis === true;
    // Ging es heute schon ums Essen, entfaellt der Vorschlag (R-141).
    if (essen.ja && !essenBesprochen(heuteGeschrieben, jetztIst)) {
      try {
        const tdee = await tdeeFuerHeute(userId);
        // Der Tageswert nur, wenn er von HEUTE ist. Hier stand
        // `day ?? Basiswert` ohne Datum — die Morgennachricht nannte damit die
        // Zielwerte irgendeines frueheren Tages als die von heute (in Fynns Konto
        // am 29.09. die vom 24.09.). Ein Basiswert ist der ruhige Tag und kein
        // Ziel fuer heute; ohne frischen Tageswert steht nur der gerechnete Bedarf.
        const ziel = tageswertVonHeute(profile.nutritionTargets, todayIsoZurich());
        const teile: string[] = [];
        if (tdee.kcal != null) teile.push(`Gerechneter Tagesbedarf: ${tdee.von}-${tdee.bis} kcal`);
        if (ziel?.calories) {
          teile.push(`Zielwerte: ${ziel.calories} kcal, ${ziel.carbs} g Kohlenhydrate, ${ziel.protein} g Protein, ${ziel.fat} g Fett`);
        }
        if (teile.length > 0) {
          // Was er isst, steht in DERSELBEN Zeile wie der Bedarf — der Vorschlag
          // kannte bis zum 30.10. weder Ernaehrungsform noch Allergien.
          if (hatVorlieben(profile.ernaehrungVorlieben)) teile.push(`Was er isst: ${vorliebenZeile(profile.ernaehrungVorlieben)}`);
          zeilen.push(`Ernaehrung heute (${essen.grund}) — ${teile.join(". ")}`);
          essenHeute = true;
        }
      } catch (err) {
        console.warn(`Essensvorschlag-Grundlage fuer ${userId} nicht ermittelbar:`, err);
      }
    }

    if (zeilen.length > 0) {
      befunde = `${befunde ? `${befunde}\n\n` : ""}[zahlen]\n${zeilen.map((z) => `- ${z}`).join("\n")}`;
    }
  } catch (err) {
    // Ohne Befunde schreibt das Modell die Nachricht wie bisher aus dem
    // Kontext — schlechter, aber kein Ausfall.
    console.error(`Decision Engine für Briefing ${userId} fehlgeschlagen:`, err);
  }

  let text = "";
  try {
    const zone = zeitzoneOderZurich(profile.timezone);
    const zeit = currentTimeIn(zone);
    // Der Verlauf in SEINER Ortszeit beschriftet: ob eine Nachricht vor 13
    // Minuten oder gestern Abend kam, aendert alles.
    const verlaufBlock = renderProaktivVerlauf(jungerVerlauf(verlauf), zone);
    // Kein Tadel fuer gestern, wo er die Vorgabe eingehalten hat (R-149): dieselbe Rechnung wie in der
    // Nachricht nach dem Training und im Kontext oben.
    const tadelLage = gemeinsameLage(
      letzteAuswertungen({
        einheiten: vorhandenerState?.activities ?? mergeDuplicateActivities(activities, profile.sourcePriority),
        adherence,
        plan,
        heute: todayIsoZurich(),
        schwellen: profile.performanceSettings,
        regeln: profile.trainingSkeleton?.festeRegeln,
      }),
    );
    const fadenBlock = fadenFuerSchreiber({ verlauf, einheiten: vorhandenerState?.activities ?? activities, tage: healthDays, profil: profile, geplant, plan }, { nachtwerte: nachtGesagt });
    // BEWUSST OHNE eigenen cache_control-Breakpoint auf dem Athletenkontext:
    // dieser Pfad macht pro Lauf GENAU EINEN Aufruf, und der nächste kommt
    // frühestens am nächsten Morgen — also lange nach Ablauf jeder Cache-Frist
    // (max. 1 h). Der Block würde jeden Tag mit Aufschlag geschrieben und NIE
    // gelesen. Ein Breakpoint lohnt nur, wo derselbe Präfix innerhalb der Frist
    // ein zweites Mal vorkommt (siehe lib/sync.ts: dort läuft eine Schleife).
    const frage = (zusatz: string) =>
      `<athlete_context>\n${buildAthleteContext({ rennserien, profile, memory, garmin, eigenePrognose, activities, healthDays, krankheitsVorher, zyklusTage, zyklusMarker, races, plan, roughPlan, macroOutlook, planIsCustom: isCustom, planSource: source, planRoughIsCustom: roughIsCustom, planCoverageUntil: customCoverageUntil, currentPhase, gemeinsameTermine, adherence, weather, compact: true, tiefe: routing.kontextVoll ? "voll" : "knapp", engineSettings: cfg, mealsToday, geplant, mahlzeitenFenster, kalender })}\n</athlete_context>\n\n` +
      // Uhrzeit explizit: der Kontext nennt nur das Datum. Beim ersten
      // scharfen Lauf ging die Nachricht um 19:21 raus (Nachholeffekt,
      // weil die Einstellung vorher aus war) — ohne die Uhrzeit hätte
      // das Modell weiter "Guten Morgen" geschrieben.
      `<jetzt>Es ist ${String(zeit.hour).padStart(2, "0")}:${String(zeit.minute).padStart(2, "0")} Uhr (${zone}).</jetzt>\n\n` +
      // Vorgekaute Befunde der Decision Engine. Das Modell muss
      // nichts mehr herleiten — es formuliert nur noch. Genau das ist
      // die neue Rollenverteilung: Regeln entscheiden, KI erklärt.
      (befunde ? `<bereits_geprueft>\n${befunde}\n</bereits_geprueft>\n\n` : "") +
      (verlaufBlock ? `${verlaufBlock}\n\n` : "") +
      (fadenBlock ? `${fadenBlock}\n\n` : "") +
      // VOR der Anweisung, nicht danach: der Vorbehalt soll die Zahl schon
      // beim Formulieren entwerten, nicht als Nachsatz angehaengt werden.
      (schlafVorbehalt && !ohneNacht ? `<achtung_schlafwert>\n${schlafVorbehalt}\n</achtung_schlafwert>\n\n` : "") +
      // Der ERSTE Wortteil von users.name — die Anrede ist der Vorname, und
      // ein voller "Vorname Nachname" in der Gruss-Regel laese sich als
      // Aufforderung, beide zu verwenden. Der Schnitt liegt in lib/vorname.ts,
      // damit Morgengruss, Willkommensnachricht und Dashboard dieselbe Anrede
      // benutzen.
      briefingInstruction(vornameOderNull(profile.name), stilFuer(profile).length, sportBeispiele(profile.sport).ausruestung, essenHeute, ohneNacht, nachtGesagt) +
      zusatz;

    // Seit dem 30.08. mit einer Werkzeug-Runde (lib/proaktivRunde.ts) statt
    // frageModell: der Morgengruss konnte eine Ueberlastung feststellen und
    // musste zusehen — dieselbe Luecke, die Session 30 fuer die Nachricht
    // nach dem Training geschlossen hat. Dazu schedule_message, damit der
    // Coach selbst eine spaetere Nachricht einplanen kann ("melde mich nach
    // dem Training um 17:00 nochmal").
    const aufruf = async (maxTokens: number, zusatz = "", tools?: []) => {
      const r = await proaktiveWerkzeugRunde({
        userId,
        label: "briefing",
        // Normalfall das geroutete Modell; ab 80 % Monatsbudget faellt das
        // Routing zurueck — eine einfachere Nachricht ist besser als keine.
        model: routing.model,
        // Sonnet 5 denkt ohne thinking-Feld adaptiv, und die Denk-Tokens
        // zählen gegen max_tokens — das alte Budget von 700 erzeugte deshalb
        // abgeschnittene ODER komplett leere Nachrichten (siehe
        // COACH_PROACTIVE_MAX_TOKENS in lib/coach.ts). Auf Haiku ist die Form
        // des thinking-Felds eine andere; das Routing liefert die richtige.
        maxTokens,
        thinking: routing.thinking,
        ...(routing.reasoning !== undefined ? { reasoning: routing.reasoning } : {}),
        // Kanal-Hinweis zuerst, dann das Auftreten — dieselbe Rangfolge wie in
        // den Chat-Pfaden, ausgeschrieben im Basisblock (RANGFOLGE in
        // lib/coach.ts). Die Satzzahl haengt schon oben in der Anweisung an
        // der Laenge; hier kommt der TON dazu, den der Morgengruss sonst als
        // einziger taeglicher Kanal nicht kennen wuerde.
        system: coachSystemBlocks(
          `\n- Dies ist eine proaktive Morgennachricht im Messenger. ${FORMAT_KURZ}` +
            stilSuffix(stilFuer(profile)),
        ),
        messages: [{ role: "user", content: frage(zusatz) }],
        // Ohne die Nacht geht das Werkzeug fuer den Plan gar nicht mit: der Plan bleibt, wie er ist.
        ...(tools ? { tools } : ohneNacht ? { tools: [SCHEDULE_TOOL] } : {}),
        pruefeDazu: (t) => pruefeTadel(t, tadelLage),
        lastHinweis,
      });
      // Anders als bei frageModell schreibt die Werkzeug-Runde KEINE
      // Kostenzeile selbst (chatAufruf bucht nur den Fehlversuch) — deshalb
      // hier merkeTokens (DB + /admin-Momentaufnahme) je Aufruf.
      for (const a of r.aufrufe) merkeTokens(userId, "briefing", a.usage, a.model, a.rueckfall);
      return r;
    };

    // Das geroutete Budget mit dem erprobten Wert als Untergrenze (dasselbe
    // Muster wie lib/meal.ts): bei GLM zaehlt das Pflicht-Reasoning gegen
    // dieselbe Grenze, und der Routing-Wert traegt die noetige Luft.
    const tokenBudget = Math.max(routing.maxTokens, COACH_PROACTIVE_MAX_TOKENS) + 1500;
    let antwort = await aufruf(tokenBudget);
    text = antwort.text;

    // Abgeschnitten oder leer trotz grossem Budget? EIN Versuch mit noch mehr
    // Raum und der expliziten Ansage, sich kurz zu fassen — nie stillschweigend
    // einen halben Satz verschicken. OHNE Werkzeuge, wenn im ersten Versuch
    // schon welche gelaufen sind: eine Planaenderung ist idempotent, aber ein
    // zweites schedule_message wuerde die Nachricht doppelt einplanen.
    if (antwort.stopReason === "max_tokens" || !text) {
      console.warn(
        `Morgen-Briefing ${userId}: stop_reason=${antwort.stopReason}, ${text.length} Zeichen — zweiter Versuch.`,
      );
      antwort = await aufruf(
        Math.max(routing.maxTokens, COACH_PROACTIVE_MAX_TOKENS) + 3000,
        // Die feste 5 UEBERSTIMMT hier bewusst die eingestellte Laenge, auch
        // "lang" (zehn bis vierzehn Saetze). Das ist kein vergessener Ort:
        // dieser zweite Versuch laeuft nur, wenn der erste ABGESCHNITTEN wurde
        // — dann ist eine vollstaendige kurze Nachricht besser als ein zweiter
        // halber Satz. Die Praeferenz gilt fuer den Normalfall, die Notbremse
        // fuer den Fehlerfall.
        //
        // Der Zusatz zu den Morgenzahlen ist dagegen Pflicht: R-50 verlangt
        // JEDEN vorliegenden Wert, und ohne ihn kuerzt das Modell beim zweiten
        // Versuch genau das weg, was die Nachricht traegt.
        //
        // "soweit sie vorliegen": fehlt die Nacht, verbietet fehlendeNachtwerteZeile die
        // Werte der Vortage. Bis zum Pruefer vom 16.11.2026 verlangte dieser Satz alle vier
        // trotzdem, und das Modell fand sie nur als die von gestern.
        ohneNacht
          ? "\n\nWICHTIG: Hoechstens 5 kurze Saetze. Der eine Satz, dass die Nacht fehlt, gehoert hinein, dazu die Morgenzahlen, die ohne Nacht dastehen; Werte der Nacht und ein Urteil ueber die Erholung nicht."
          : nachtGesagt
            ? "\n\nWICHTIG: Hoechstens 5 kurze Saetze. Die Werte der Nacht hat er heute schon gehoert, sie gehoeren nicht hinein."
          : "\n\nWICHTIG: Hoechstens 5 kurze Saetze — die Morgenzahlen von heute (Schlaf, Score, Ruhepuls, HRV), soweit sie vorliegen, " +
              "gehoeren trotzdem vollstaendig hinein. Einen Wert, der fuer heute fehlt, nennst du nicht, auch nicht den eines Vortags.",
        antwort.benutzteWerkzeuge.length > 0 ? [] : undefined,
      );
      text = antwort.text;
      if (antwort.stopReason === "max_tokens" && text) text = kappeAmSatzende(text);
    }

    // ── WAS ER NICHT ISST, STEHT NIE IM VORSCHLAG ──────────────────────────
    //
    // Gemeldet von der Session "Analyse aller Chats" (30.10.): Alain ist
    // Vegetarier, sein Essplan ist es auch, aber die Morgengruesse schlugen
    // Poulet, Rind und Lachs vor — auch nach seiner Korrektur am 22.10. ("Ich
    // wäre sonst vegetarisch."), bis zum 30.10. Dieselbe Pruefung wie beim
    // Essplan (verstoesse, lib/essplan.ts); bei einem harten Verstoss genau
    // EIN zweiter Versuch, ohne Werkzeuge (eine Planaenderung ist schon
    // gelaufen, und ein zweites schedule_message waere doppelt).
    const vorlieben = profile.ernaehrungVorlieben;
    if (text && essenHeute && hatVorlieben(vorlieben)) {
      const harte = verstoesseImText(text, vorlieben).filter((v) => v.art === "hart");
      if (harte.length > 0) {
        console.warn(`Morgen-Briefing ${userId}: Essensvorschlag gegen die Angaben (${harte.map((v) => v.wort).join(", ")}) — zweiter Versuch.`);
        const passt = (t: string) => Boolean(t) && verstoesseImText(t, vorlieben).every((v) => v.art !== "hart");
        antwort = await aufruf(
          tokenBudget,
          `\n\nWICHTIG: Ein Entwurf nannte ${[...new Set(harte.map((v) => v.wort))].join(", ")} — das isst er nicht (${vorliebenZeile(vorlieben)}). Jedes Beispiel im Essensvorschlag haelt sich daran.`,
          [],
        );
        if (passt(antwort.text)) {
          text = antwort.text;
        } else {
          // Auch der zweite Entwurf passt nicht: dann ohne Essensvorschlag.
          // Lieber keiner als einer mit dem, was er nicht isst — bei einer
          // Allergie ist das keine Stilfrage.
          antwort = await aufruf(
            tokenBudget,
            "\n\nWICHTIG: Lass den Essensvorschlag heute ganz weg und nenne kein Lebensmittel.",
            [],
          );
          if (passt(antwort.text)) text = antwort.text;
          else console.error(`Morgen-Briefing ${userId}: auch ohne Essensvorschlag ein Verstoss gegen die Angaben — erster Entwurf bleibt.`);
        }
      }
    }

    // ── OHNE VORSCHLAG HEISST OHNE ESSEN ───────────────────────────────────
    //
    // Am 31.10. stand bei Fynn ein Ruhetag, die Regel sagte "ohne Essen", und
    // der Gruss schrieb trotzdem "iss und trink ordentlich, damit die Speicher
    // fuer den 42-Minuten-Lauf morgen stehen". Seit es die Einstellung "Nur
    // wenn ich frage" gibt, waere das ein gebrochenes Versprechen. Deshalb:
    // EIN zweiter Versuch ohne Werkzeuge (wie oben), und haelt auch der sich
    // nicht daran, fallen die Saetze weg (ohneEssen). Scheitert der zweite
    // Aufruf, gilt der erste ohne die Saetze — eine Pruefung darf nie den
    // ganzen Morgengruss kosten.
    if (text && !essenHeute && !energieWarnung && essenImText(text).length > 0) {
      const gefunden = essenImText(text);
      console.warn(`Morgen-Briefing ${userId}: Essen ohne Vorschlag (${gefunden.length} Satz/Saetze) — zweiter Versuch.`);
      let zweiter = "";
      try {
        const r = await aufruf(
          tokenBudget,
          `\n\nWICHTIG: Heute kein Wort zu Essen und Trinken — kein Lebensmittel, keine Mahlzeit, keine Trinkmenge, kein "iss" und kein "trink". Ein Entwurf hatte: »${gefunden[0].slice(0, 160)}«. Den Satz lass weg, der Rest bleibt.`,
          [],
        );
        zweiter = r.text;
      } catch (err) {
        console.warn(`Morgen-Briefing ${userId}: zweiter Versuch ohne Essen gescheitert — erster Entwurf ohne die Saetze.`, err);
      }
      const basis = zweiter && essenImText(zweiter).length <= gefunden.length ? zweiter : text;
      text = essenImText(basis).length > 0 ? ohneEssen(basis) || basis : basis;
    }

    // ── OHNE NACHT KEIN URTEIL UEBER DIE ERHOLUNG (R-143) ──────────────────
    //
    // Als Letztes, weil jeder zweite Versuch oben wieder einen neuen Text bringt. Dasselbe Muster
    // wie beim Essen: EIN zweiter Versuch, dann fallen die Saetze weg. Fehlt nur der Satz, dass
    // die Nacht fehlt, setzt ihn der Code selbst ein — dafuer braucht es keinen Aufruf.
    if (text && ohneNacht) {
      const urteile = nachtUrteilImText(text);
      if (urteile.length > 0) {
        console.warn(`Morgen-Briefing ${userId}: Urteil ueber eine fehlende Nacht (${urteile.length} Satz/Saetze) — zweiter Versuch.`);
        try {
          const r = await aufruf(
            tokenBudget,
            `\n\nWICHTIG: Ein Entwurf urteilte ueber die Erholung oder nannte einen Wert der Nacht: »${urteile[0].slice(0, 160)}«. Die Nacht fehlt — lass das ganz weg, der Rest bleibt.`,
            [],
          );
          if (r.text && nachtUrteilImText(r.text).length < urteile.length) text = r.text;
        } catch (err) {
          console.warn(`Morgen-Briefing ${userId}: zweiter Versuch ohne Nacht-Urteil gescheitert — erster Entwurf ohne die Saetze.`, err);
        }
      }
      text = berichtOhneNacht(text, ohneNacht.uhrFehlte ? "ohne_uhr" : null);
    }
    // Zaehlt er trotzdem noch einmal auf, was er heute schon gesagt hat, fallen die Saetze weg (R-141).
    text = ohneSchonGenanntes(text, vonHeute(verlauf, new Date(), zone), new Date());
  } catch (err) {
    await releaseMorningBriefing(userId);
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler beim Briefing-Aufruf." };
  }
  if (!text) {
    await releaseMorningBriefing(userId);
    return { ok: false, error: "Leere Antwort vom Modell." };
  }

  // Woher die Nachtwerte stammen (lib/coachQuelle.ts) — schreibt der Code, der Coach nennt keine Marke.
  text = mitQuelle(text, coachQuelle({ einheiten: activities.slice(0, 5), tage: healthDays.slice(0, 7) }));

  // Die Karte fuer die vier Morgen-Items (26.09.2026, R-59): in Telegram eine
  // eigene kurze Nachricht mit Knoepfen, im Web-Chat eine Karte unter der
  // Nachricht (lib/chatMarker.ts, morgencheck). Vorher fragte der Coach die
  // vier Zahlen in einem Satz, und man musste sie abtippen — 57 Mal in 30
  // Tagen gefragt, an 6 Tagen beantwortet.
  if (morgenKarte) text = `${text}\n\n[[morgencheck: ${todayIso}]]`;

  await antwortZuerst(userId);
  try {
    await addCoachMessage(userId, "assistant", text);
  } catch (err) {
    console.error(`Morgen-Briefing: Speichern im Verlauf fehlgeschlagen für ${userId}:`, err);
  }
  // ── ZUSTELLUNG: den BILLIGEN Teil wiederholen, nie den teuren ────────────
  //
  // Vorher wurde ein Fehler hier nur geloggt, der Tag galt trotzdem als
  // erledigt, und es wurde sogar eine Erfolgszeile ins Protokoll geschrieben.
  // Bei einem blockierten Bot heisst das: nie wieder eine Morgennachricht, und
  // jede Anzeige behauptet das Gegenteil.
  //
  // Die naheliegende Gegenmassnahme — Reservierung freigeben, damit der
  // naechste Tick es erneut versucht — waere aber eine Kostenfalle: bei einem
  // DAUERHAFTEN Zustellproblem (Token fehlt, Bot blockiert) erzeugt jeder Tick
  // im 4-Stunden-Fenster einen neuen, bezahlten Modellaufruf. Genau die
  // Schleife, die dieses Projekt schon einmal teuer bezahlt hat.
  //
  // Deshalb: den billigen Teil hier sofort mehrfach versuchen (ein Netzwerk-
  // Aussetzer heilt damit im selben Lauf), und wenn er endgueltig scheitert,
  // den Tag TROTZDEM verbrauchen — aber ohne Erfolgszeile im Protokoll und mit
  // ehrlichem Fehler in der Rueckgabe. Der Text steht im Verlauf und ist im
  // Web-Chat sichtbar; der Fehlschlag steht im Klartext auf /admin.
  const zustellung = await zustellen(wege, text, `Morgen-Briefing ${userId}`);

  // Der Tag ist in JEDEM Fall verbraucht — der Modellaufruf ist bezahlt, ein
  // zweiter Versuch wuerde ihn erneut kosten.
  await confirmMorningBriefingSent(userId, todayIso);

  if (!zustellung.ok) {
    // KEINE Protokollzeile: sonst behauptet das Versandprotokoll einen Versand,
    // den es nie gab — und genau solche Zeilen wurden bei der Ursachensuche
    // schon einmal als Beweis herangezogen.
    return { ok: false, error: `Text erstellt, aber Zustellung fehlgeschlagen: ${zustellung.fehler}` };
  }

  try {
    await claimNotification(userId, "morning", todayIso);
    // Sofort bestaetigen: hier ist der Versand bereits erfolgt, die Zeile ist
    // also ein Beleg und keine Reservierung — und darf nie uebernommen werden.
    await confirmNotification(userId, "morning", todayIso);
  } catch {
    // nur Protokoll — nie ein Grund, den Erfolg zurückzunehmen
  }
  return { ok: true, sent: true, kanal: zustellung.kanal };
}
