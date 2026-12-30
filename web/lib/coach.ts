import type { InferSelectModel } from "drizzle-orm";
import type { healthMetrics, Naehrstoffe, PerformanceSettings, TagesDetail } from "@/db/schema";
import { slotLabel } from "@/db/schema";
import { leseVerbrauch, type Verbrauch } from "./pricing";
// Phase 5: der Trainingsansatz als Datum im Athleten-Block. coachStil ist
// bewusst importfrei, es kann also kein Zyklus entstehen.
import { ansatzZeile, stilFuer } from "./coachStil";
import { ESSEN_HINWEISE_STANDARD, essenHinweiseText, loeseEssenHinweise } from "./essensvorschlag";
import { vorliebenZeile } from "./textVorlieben";
import { bilanzHinweis, wirksameTagesMahlzeiten } from "./mahlzeitenBilanz";
import { formatPace, groupLikelyDuplicateActivities, mergeDuplicateActivities, tempoMitLabel } from "./analyticsShaping";
import { buildFrameworkContext, computeTaper, istSport, istTaper, levelLabel, sportLabel, taperAnkerRennen, type Level, type Race, type Sport, type TaperPhase } from "./framework";
import { HOEHE_LAGER_AB_TAGE, istMxAufzeichnung, istMxEinheit, istVorbereitungstyp } from "./mx";
import { disziplinenVon, istMehrsport, mehrsportRegeln, pruefeMehrsportWoche } from "./mehrsport";
import { baueWettkampfplan, renderWettkampfplan, zielzeitAusNotiz } from "./racePlan";
import { renderRennDiagnostik } from "./rennDiagnostik";
import type { WettkampfDaten, WettkampfEckdaten } from "@/db/schema";
import type { ErholungEintrag, FundamentEintrag, Wochentag } from "@/db/schema";
import { renderHyroxRahmen } from "./hyrox";
import type { Streckenprofil } from "./gpx";
import {
  berechneExecution,
  efReihe,
  efTrend,
  efVergleichsreihe,
  erkenneFlaschenhals,
  renderEfOhneTrend,
  renderEfTrend,
  stagniertTrotzAdhaerenz,
  vo2Trend,
} from "./execution";
import { pulsmessungZeile } from "./pulsPruefung";
import { pruefeEisen } from "./eisen";
import { hatAufzeichnung } from "./einheitDetail";
import { brauchtOhneSoll, werteKurz } from "./einheitWerte";
import { renderEinheitUrteil, renderRunden, renderZonenZeile } from "./garminActivityDetail";
import { istBlockwoche, lagerLage, rampUrteil, testLage, wochenSeit, zyklusLage } from "./zyklus";
import { istSprintPivotSport, kraftphase, type KraftLage } from "./kraftphase";
import { plyoBlock, plyoLage, plyoRahmen } from "./plyometrie";
import { entwicklungsAnzeichen, HARTE_TAGE_MAX, mastersRahmen, vo2maxBlockAus, vo2maxPflichtAus, vo2maxStand } from "./masters";
import { hasStrengthSlot } from "./framework";
import { renderGarminAktuell, renderGarminSnapshot, type GarminSnapshot } from "./garminMetrics";
import { eigenePrognoseKontext, type EigenePrognoseKontextDaten } from "./eigenePrognose";
import { vo2maxAusMetrics } from "./geraeteWerte";
import { renderNaehrstoffe, renderTagesDetail } from "./tagesDetailText";
import { krankheitAus, krankheitsTage, type KrankheitsLage } from "./krankheit";
import type { KrankheitsTag } from "./krankheitLaden";
import { beschwerdenBlock, normalisiereBeschwerden, plyoSperre, sperrtEinheiten, testSperreAmTag, testSperreDerHauptsportart } from "./beschwerden";
import { testSperreAusRegel } from "./festeRegeln";
import { fragtVorKuerzen, immerGesperrt } from "./festeRegelnPruefung";
import type { BestaetigteWoche } from "./bestaetigteWoche";
import { umfangVorgegeben } from "./makroplan";
import { sportSchluessel, titelDerSportart } from "./freieSportart";
import { FORM_OFFEN, ohneFormUrteil } from "./kalibrierung";
import { ausnahmenFuerWaechter, keineHarteVereinbart, letzterLeistungstest, QUALITAETS_WAECHTER_FENSTER, qualitaetsWaechterAus } from "./qualitaetsWaechter";
import { renderZyklusMarker, type ZyklusMarker } from "./zyklusMarker";
import { renderSchlafDetail } from "./garminSleep";
import { garminOhneNacht, mitFertigerNacht, nachtStandAus, nachtZeile } from "./nachtLage";
import { uhrwerteBlock } from "./uhrwerte";
import type { FeldHerkunft, HealthFeld } from "./healthMerge";
import { urteileUeberlastung, type OverloadVerdict } from "./overload";
import { geplanteTage } from "./grosserTag";
import { langzeitZeile } from "./langzeitBasis";
import { massnahmeStand, nurGefragt } from "./massnahmeHorizont";
import { renderReds } from "./reds";
import { bewerteEnergieverfuegbarkeit } from "./redsLage";
import { tageswertVonHeute } from "./tdee";
import { koerperkompositionAusgeblendet, type KoerperkompositionLage } from "./koerperkomposition";
import { renderSaison, saisonLage } from "./saison";
import { RHR_ESTIMATED, RHR_POLAR_NIGHTLY } from "./restingHrMethod";
import { gespraechsGedaechtnis, passendesGedaechtnis } from "./engines/gedaechtnisGespraech";
import { vomAthleten } from "./engines/gedaechtnisStruktur";
import { messreihenBlock, messreihenZurFrage, type Messwert } from "./messreihen";
import { planungsGedaechtnis } from "./engines/memory";
import type { PlanDay } from "./planner";
import { einheitenAmTag } from "./planner";
import { auswertungsZeilen, letzteAuswertungen, type SollZeile } from "./auswertung";
// Abschnitt 14 (Peri-Workout, Hydration, Supplements) als Regeln — bis jetzt
// stand das nur im Referenzdokument und fand deshalb nie statt.
import { dauerAusText, pruefeErnaehrungsregeln, renderErnaehrungsregeln, SUPPLEMENT_GRENZE, type ErnaehrungsHinweis } from "./nutritionRules";
import type { AktivitaetKontext, AthleteProfile, MemoryEntry } from "./repo";
import { erholungHeute, erholungHeuteZeile } from "./readiness";
import { renderKalender, type RenderTermin } from "./calendar/render";
import { istVerfuegbar } from "./geraeteStand";
import { renderTagesbloecke, type TagesblockAufgeloest, type TagesblockZeile } from "./tagesbloecke";
import { nurNeue, renderWettkampfKandidaten, type GespeicherterKandidat } from "./engines/wettkampf";
import { wochenSummen } from "./planNormalize";
import { FRISCHER_STAND_KOPF, planZeileText } from "./planRender";
import { aktiveTerminTage, decktTerminAb, istAktiv, renderGemeinsameTermine, terminTitel, type GemeinsamerTermin } from "./partnerTermine";
import { kategorieAus } from "./partnerMatch";
import { eigenCheckText, pruefeVerabredung } from "./partnerCheck";
import { jetztText, tageZwischenIso, todayIsoIn, todayIsoZurich, weekdayShortZurich, wochenMontag, zeitzoneOderZurich, zurichDayKey } from "./time";
import { naechteInFolgeZeile, trainingsserieZeile } from "./inFolge";
import { letzteTemperatur } from "./wetterPlausibel";
import { beschreibeWiederholung, ortsUhrzeit, terminAm } from "./wiederholung";
import { kontextBlock as essplanKontextBlock, type GespeicherterPlan } from "./essplan";
import { dauerText } from "./zeitformat";
import { protokollDerSchwelle, sichtbareSchwellen, TEST_PROTOKOLLE } from "./thresholds";
import { schwellenWiderspruchBlock, schwellenWidersprueche } from "./schwellenWiderspruch";
import { zielbaenderAus, zielbaenderBlock } from "./zielBaender";
import { kadenzLage, ohneZielwerteFuer } from "./messbar";
import { aufnahmeBlock, ohneSpruenge } from "./aufnahme";
import { aufnahmeLage } from "./aufnahmeLage";
import { ersterReizBlock, ersterReizZuHart, offeneSchwellenBlock, schwellenReizeAus, ungeklaerteSchwellen } from "./schwellenPruefung";
import { rpeImKontext, wirksamesRpe, type RpeEinheit } from "./rpePruefung";
import { istPflichttermin, PFLICHTTERMIN_REGEL } from "./pflichttermin";
import { istGolf } from "./lastfrei";
import { nichtGezaehlt, zaehltZumUmfang } from "./pistentag";
import { faelligeZustandstexte, renderZustandstexte, testHeuteAnkuendigen } from "./zustandstexte";
import { tagesGateRegeln } from "./frameworkDoc";
import { normalisiereSkelett, offeneWochenzahlen, renderSkelett, skelettAbgleich, wochenregelLabel } from "./skeleton";
import { blockmodellAm, wirksameBlockOption } from "./grundmodell";
import { kraftImWiedereinstieg, PAUSE_WIDERSPRUCH, wiedereinstiegAus, WIEDEREINSTIEG_PAUSE_TAGE } from "./wiedereinstieg";
import { ausblickOhneWiedereinstieg, phasenTextOhneWiedereinstieg } from "./engines/phasenBehauptung";
import { reizBilanz } from "./reizBilanz";
import { reizVerlauf } from "./reiz";
import { fundamentKraftAnatomisch, fundamentLage, testTaktFuer, WAECHTER_WOCHEN, waechterAus, type EinhaltungsTag } from "./fundament";
import type { ReizDaten } from "./reizDatenLaden";
import { pruefePlan, wochenBilanzenFuer } from "./planSanity";
import { baueWochenKontext, beschwerdeAusnahme, mxFensterFuer } from "./planPruefKontext";
import { abgelegteFamilien, sportBezuege, sportwechselBlock, sportwechselLaeuft, type NeuesKontingent } from "./sportwechsel";
import { KRAFT_FAHRTAG_REGEL, rennserieBlock, rennserieLage, wirksameRennserien, type RennserieMarker } from "./rennserie";
import { bilanzBlock } from "./wochenvertrag";
import { QUALITAET_SESSION_TYPEN } from "./intensitaet";
import { berechneTrainingsRealitaet, renderTrainingsRealitaet } from "./trainingsRealitaet";
import { pruefeChecklist, renderChecklist } from "./planChecklist";
import { activityLoad, computeAcwr, computeInjuryRisk, computeLoadSeries, computeRampRate, lastZeilenWarnung } from "./trainingLoad";
import { ACWR_NICHT_TRAGFAEHIG, acwrTragfaehigAus, RAMPE_NICHT_TRAGFAEHIG, rampeTraegt } from "./injuryKriterien";
import { DISZIPLIN_NAME, disziplinNamen, disziplinReihenfolge, hauptSportBucket, laufRadFolge, umfangJeSportart, type Disziplin } from "./sportreihe";
import {
  computeTrainability,
  gateFuerEinheit,
  gateText,
  sessionTypAusText,
  tsbTrend,
  type GateWirkung,
  type Zyklusphase,
} from "./gating";
import { hoehenmeterLage, hoehenText, renderHoehenmeter } from "./hoehenmeter";
import { gelaendeFuerFuss, gelaendeLageFuer, gelaendeRelevant, renderDistanzSpitze, renderGelaende } from "./gelaendeRegeln";
import { anforderungsRennen, renderStreckenanforderung, streckenAnforderung } from "./streckenAnforderung";
import { CALENDAR_PROVIDERS, istVorlaeufigerSchlaf } from "./repo";
import { MARKER_ANLEITUNG } from "./chatMarker";
import { FORMAT_ANLEITUNG } from "./textFormat";
import { werkzeugKatalogText } from "./werkzeugKatalog";
import { messengerZeile, wegweiserText } from "./appWegweiser";
import { GARMIN_PER_PASSWORT, GARMIN_UMGESTELLT } from "./garminWeg";
import { kanalVerbindbar } from "./messengerKanaele";
import { hatAdminZugang } from "./rollen";

type Activity = AktivitaetKontext;
// Die Feld-Herkunft ist optional angehaengt, nicht Pflicht: alle Aufrufer
// reichen inzwischen das Ergebnis von getHealthMetrics durch (das sie traegt),
// aber ein roher Datenbanksatz bleibt damit weiterhin gueltig.
type HealthMetric = InferSelectModel<typeof healthMetrics> & {
  herkunft?: Partial<Record<HealthFeld, FeldHerkunft>>;
};

// ── MODELL-IDs STEHEN NICHT MEHR HIER ───────────────────────────────────────
//
// Sie liegen jetzt in lib/llm/modelle.ts, zusammen mit allen anderen. Diese
// Datei ist der Prompt- und Kontext-Bau; dass sie nebenbei drei Modell-Vorgaben
// definierte, war genau die Verteilung, die der Guard jetzt verhindert.
//
// Die drei fruehen Re-Exports COACH_CHAT/PROACTIVE/BACKGROUND_MODEL sind in
// Phase 5 ersatzlos entfallen (kein Wert-Nutzer mehr) — der Not-Schalter
// liest process.env.COACH_CHAT_MODEL direkt in lib/modelRouting.ts.
//
// WO DAS GUENSTIGE MODELL EINGESETZT WIRD: ausschliesslich ueber
// mitSparModell() unten, also nur dort, wo ein Fehlgriff MASCHINELL ERKENNBAR
// ist und automatisch mit dem starken Modell wiederholt wird (Uhr-Schrittfolge,
// Naehrwertziele). Beides sind schema-gebundene Umform-Aufgaben, kein freier
// Text.
//
// WO NICHT: alles, was der Athlet als Prosa liest — Chat, Morgengruss,
// Rueckmeldung nach dem Training, Gesundheitsalarm, Naehrstoff-Hinweis,
// Essensfoto. Dort gibt es keine maschinelle Pruefung, ein schlechter Satz
// faellt nur dem Athleten auf. Genau diese Nachrichten liefen einmal auf dem
// guenstigen Modell und wurden als "noch nie eine gute" gemeldet. Diese Grenze
// bitte nicht ohne neue Messung verschieben.
import { schwellenFormat, schwellenFormatText } from "./schwellenFormat";
import { sessionVariantenBlock } from "./sessionVarianten";
import { familienBlock } from "./einheitenFamilien";
import { hauptsportZielBlock, hauptsportZielLage } from "./hauptsportZiel";
import { profilBlock } from "./sportProfil";
import { steuergroessenZeile } from "./steuergroessen";
import { erholtLangsam, erholungZeile } from "./erholungsfaehigkeit";
import { verfuegbarkeitZeile } from "./verfuegbarkeit";
import { rennstrecke, rennzielSek } from "./zielleiter";
import { ziellageAus, ziellageBloecke } from "./ziellage";
import { gewichtszielAus, gewichtszielText, type Gewichtsziel } from "./gewichtsziel";
import { fokusZeile, limiterGespraechBlock, limiterGespraechFaellig, limiterHypothese, vereinbarterFokus } from "./limiter";
import { radBestwerteZeile, type RadBestwerte } from "./leistungskurve";
import { arztBlock } from "./dokumentWerte";
import { leseGeschlecht } from "./geschlecht";
import { blockRegeln, kalenderRegeln } from "./blockRegeln";
import { EVIDENZ_HINWEIS } from "./regelEvidenz";
import { selbstangaben, SKALEN_RICHTUNG } from "./morgenCheck";
import { wirksamerStress } from "./morgenPruefung";
import { CARDIO_VORLAST_TAGE, mxSessionHinweis } from "./mxBibliothek";
import { limiterProfil } from "./mxLimiter";
import { rundenKennzahlen, werteGripAus } from "./mxMessung";
import { armPumpBlock, gripDecayTrend } from "./armPump";
import { istKraftEinheit } from "./garminActivityDetail";
import { geburtstagsZeile } from "./geburtstag";
import { INTERNE_GRUNDLAGEN_REGEL } from "./internesWissen";
import { RENNTAG_WOCHE, istRennen, mitDistanz, rennStart, rennenZurZeile, renntagAthlet, renntagZeile, uhrVerbunden } from "./renntag";
// Zieht lib/plan.ts nach (comparePlanToActual), und plan.ts importiert dieses
// Modul. Der Kreis ist harmlos, solange beide Seiten die Exporte der anderen
// nur IN Funktionen benutzen — tests/tagesStand.test.mjs laedt beide
// Reihenfolgen in frischen Prozessen.
import { ohneZuordnungSatz, standAnhang, tagesStand, type StandAktivitaet, type StandEinheit } from "./tagesStand";

/**
 * Erst das guenstige Modell, bei unbrauchbarem Ergebnis automatisch das zweite.
 *
 * WARUM ES DIESEN UMWEG BRAUCHT: fuer schema-gebundene Aufgaben
 * (Uhr-Schrittfolge, Naehrwertziele) ist ein Fehlgriff MASCHINELL ERKENNBAR —
 * faellt die Pruefung durch (oder wirft der erste Aufruf), wiederholt dieser
 * Helfer denselben Aufruf mit dem zweiten Modell. Der Athlet bekommt im
 * schlechtesten Fall dasselbe Ergebnis etwas spaeter.
 *
 * SEIT PHASE 4 DES GLM-UMBAUS ist `stark` bei den Aufrufern das OpenRouter-
 * GEGENMODELL (rueckfallModellFuer), nicht mehr hart SONNET: dieser Helfer war
 * die vierte Rueckfall-Kette, die bei jedem Fehlschlag automatisch und am
 * Budget-Waechter vorbei bei Anthropic landete — Review-Befund der
 * Phase-4-Runde. Bei einem Anthropic-Routing (manueller Not-Schalter) liefert
 * rueckfallModellFuer null, guenstig === stark, und der Helfer kollabiert zu
 * einem einzigen Aufruf.
 *
 * Fuer freien Text (Morgengruss, Rueckmeldung nach dem Training) gibt es keine
 * solche Pruefung — dort entscheidet route() direkt.
 */
export async function mitSparModell<T>(
  /**
   * Beide Modelle kommen vom AUFRUFER, der sie ueber route("profile_update")
   * bezieht. Frueher standen sie hier fest — das war eine zweite,
   * unabhaengige Routing-Stelle neben route(), und eine Modellwahl auf
   * /admin hatte hier keine Wirkung.
   */
  modelle: { guenstig: string; stark: string },
  aufruf: (model: string) => Promise<T>,
  istBrauchbar: (ergebnis: T) => boolean,
  kontext: string,
): Promise<T> {
  const { guenstig: g, stark } = modelle;
  if (g === stark) return aufruf(stark);
  try {
    const erst = await aufruf(g);
    if (istBrauchbar(erst)) return erst;
    console.warn(`${kontext}: Ergebnis von ${g} unplausibel — wiederhole mit ${stark}.`);
  } catch (err) {
    console.warn(`${kontext}: ${g} fehlgeschlagen (${err instanceof Error ? err.message : String(err)}) — wiederhole mit ${stark}.`);
  }
  return aufruf(stark);
}

// Obergrenze für die Antwort in der Werkzeug-Schleife.
//
// WARUM SO GROSS: Ein Werkzeug-Aufruf ist Teil der Antwort und zählt gegen
// dieses Limit. Ein einzelnes "lösch den Montag" braucht wenige hundert
// Tokens — eine ganze Woche umzubauen (mehrere Tage, je mit Uhr-Schritten)
// dagegen leicht mehrere tausend. Mit dem früheren Limit von 2048 wurde die
// Antwort mitten im Werkzeug-Aufruf abgeschnitten: der halbfertige Aufruf ist
// unbrauchbar, es blieb weder Text noch eine ausgeführte Änderung übrig, und
// der Athlet bekam gar nichts. Genau dieses Muster war live zu sehen —
// einfache Änderungen gingen, komplexe nie.
//
// Kostet nichts: abgerechnet wird, was tatsächlich erzeugt wird, nicht die
// Obergrenze.
//
// VON 8192 AUF 20'000 (18.08.). Zwei Gründe, beide gemessen:
//   - Die längste je beobachtete Antwort in Produktion lag bei 2'051 Ausgabe-
//     Tokens. 20'000 ist das Zehnfache — dieses Limit kann eine reale Antwort
//     nicht mehr abschneiden, auch nicht mit Denk-Tokens davor.
//   - Reasoning auf DeepSeek zählt gegen dasselbe Budget. Bei 8192 lieferte
//     Flash in 2 von 4 Testläufen null Zeichen Text bei finish_reason
//     "length": das Denken hatte das ganze Budget aufgebraucht.
//
// WARUM NICHT VIEL HÖHER (die naheliegende Frage — es kostet ja nichts):
// weil ein zu hoher Wert nicht gekappt, sondern mit 400 ABGELEHNT wird. Es
// gibt zwei unabhängige Decken, und beide liegen unter jedem "sicherheitshalber
// riesig"-Wert:
//   1. die Ausgabe-Obergrenze des Modells (Haiku 64'000 — die kleinste hier)
//   2. bei NICHT gestreamten Anthropic-Aufrufen 21'333, vom SDK selbst
//      gerechnet und geworfen, bevor die Anfrage rausgeht
// Deshalb geht dieser Wert nie direkt raus, sondern durch `maxTokensFuer`
// (lib/llm/modelle.ts), das gegen beide Decken klammert.
export const COACH_MAX_TOKENS = 20_000;

// Budget fuer die proaktiven Nachrichten (Briefing, Alarm, Post-Workout,
// Naehrstoff-Hinweis). WARUM SO GROSS fuer 3-6 Saetze: Denk-/Reasoning-Tokens
// zaehlen gegen dasselbe max_tokens wie der sichtbare Text — bei GLM (die
// Vorgabe seit Phase 2) das Pflicht-Reasoning, beim manuellen Anthropic-
// Not-Schalter Sonnets adaptives Denken (ohne thinking-Feld). Die alten Budgets (500-700, aus der Haiku-Zeit, Haiku denkt nicht)
// liessen dem Text nach dem Denken mal zu wenig, mal GAR NICHTS uebrig: das
// erzeugte die live gemeldeten mitten im Satz abgeschnittenen Nachrichten UND
// die Tage, an denen "Leere Antwort vom Modell" das Briefing komplett
// verschluckte — beides derselbe Fehler. Abgerechnet wird nur, was tatsaechlich
// erzeugt wird, nicht die Obergrenze.
//
// Von 2500 auf 4000 angehoben. Abgerechnet wird weiterhin nur das Erzeugte —
// ein groesseres Budget kostet also nichts. Was es spart: der Morgengruss
// startet bei stop_reason "max_tokens" oder leerem Text einen ZWEITEN, vollen
// Modellaufruf (briefing.ts). Genau dieser Zweitversuch ist teuer, und er
// feuert nur, weil das Budget knapp war. Der Retry bleibt als letzte
// Verteidigung stehen — er soll nur nicht mehr der Normalfall sein.
export const COACH_PROACTIVE_MAX_TOKENS = 4000;

// ── Token-Spur der proaktiven Pfade ──────────────────────────────────────────
//
// WARUM: Für den Chat steht der Verbrauch längst in `coach_last_turn` (inkl.
// Cache-Anteil). Für Morgengruss, Alarm, Nährstoff-Hinweis und Post-Workout
// gab es NICHTS — die Aussage "diese Pfade lesen nie aus dem Cache, der
// Breakpoint kostet dort nur Aufschlag" war gerechnet, nicht gemessen. Genau
// auf dieser Rechnung beruht die Entscheidung, `cache_control` dort
// wegzulassen; sie gehört also belegt.
//
// Bewusst NACH userId getrennt: der Cron läuft alle Athleten in DERSELBEN
// Node-Invocation durch. Ein einzelner Sammelbehälter würde die Zahlen von
// Athlet A dem Lauf von Athlet B zuschreiben — für eine Diagnose schlimmer
// als gar keine Zahl.
export type ProaktivTokens = { ein: number; cacheGelesen: number; cacheGeschrieben: number; aus: number };

const tokenSpur = new Map<string, Record<string, ProaktivTokens>>();

/** Nach jedem proaktiven Modellaufruf aufrufen. `etikett` z.B. "briefing". */
export function merkeTokens(
  userId: string,
  etikett: string,
  usage: unknown,
  /** Welches Modell den Aufruf bedient hat — bestimmt den Preis. Pflicht seit Phase 5: der alte Sonnet-Default haette einen GLM-Aufruf zum Sonnet-Preis gebucht. */
  model: string,
  /** Hat ein Ausweichmodell geantwortet? Von welchem, und warum (R-141). */
  rueckfall?: { von: string; grund?: string | null },
): void {
  // DAUERHAFT protokollieren, nicht nur im Prozessspeicher.
  //
  // Die Map unten ueberlebt keine Invocation und war nie mehr als eine
  // Momentaufnahme fuer /admin. Fuer Budget-Drosselung und Monatskosten
  // braucht es eine Zeile in der Datenbank — und weil hier ohnehin JEDER
  // proaktive Aufruf durchlaeuft, ist das die eine Stelle, an der sich alle
  // fuenf Pfade auf einmal erfassen lassen.
  //
  // Bewusst NICHT awaited: das Protokollieren darf die Nachricht nicht
  // verzoegern und erst recht nicht kippen (protokolliereNutzung faengt
  // selbst ab, das .catch hier ist der Guertel zum Hosentraeger).
  // cacheTtl ist seit der Korrektur in lib/pricing.ts nur noch der RUECKFALL:
  // normalerweise rechnet kosten() exakt aus `usage.cache_creation`, das die
  // geschriebenen Tokens nach 5-Minuten- und 1-Stunden-Frist getrennt
  // ausweist. Das musste sein, weil ein proaktiver Request BEIDE Fristen
  // gleichzeitig traegt: einen 1h-Breakpoint auf dem geteilten System-Block
  // (coachSystemBlocks) und je nach Pfad zusaetzlich einen 5-Minuten-
  // Breakpoint auf dem Athletenkontext (lib/sync.ts, lib/nutrition.ts,
  // lib/meal.ts senden dort `{ type: "ephemeral" }` OHNE ttl). Eine einzelne
  // unterstellte Frist ist da per Konstruktion falsch.
  //
  // "1h" als Rueckfall, weil die beiden Pfade OHNE eigenen Breakpoint
  // (briefing.ts, healthAlert.ts) nur den 1h-System-Block schreiben — genau
  // die Zeilen, die in der Abrechnung als cache_write auftauchen.
  void import("./usage")
    .then((m) => m.protokolliereNutzung({ userId, model, label: etikett, usage, cacheTtl: "1h", ...(rueckfall ? { fallbackFrom: rueckfall.von, fallbackGrund: rueckfall.grund ?? null } : {}) }))
    .catch((err) => console.error("merkeTokens: Protokollieren fehlgeschlagen:", err));

  if (!usage) return;
  // Ueber leseVerbrauch statt roh: die Feldnamen sind anbieterabhaengig, und
  // ein direkter Zugriff auf `input_tokens` ergaebe fuer ein OpenAI-foermiges
  // `usage` lautlos lauter Nullen — die /admin-Anzeige haette einen
  // OpenRouter-Aufruf dann als kostenlos ausgewiesen.
  merkeTokenSpur(userId, etikett, leseVerbrauch(usage));
}

/**
 * Nur die Momentaufnahme fuer /admin — ohne DB-Protokoll.
 *
 * Getrennt von merkeTokens, weil beides inzwischen an verschiedenen Stellen
 * passiert: lib/llm/aufruf.ts protokolliert selbst (damit die Latenzmessung
 * an EINER Stelle sitzt), braucht aber trotzdem einen Weg, die Spur zu
 * fuellen. Beide zusammen aufzurufen wuerde die Zeile doppelt schreiben.
 */
export function merkeTokenSpur(userId: string, etikett: string, v: Verbrauch): void {
  const eintrag: ProaktivTokens = {
    ein: v.ein,
    cacheGelesen: v.cacheGelesen,
    cacheGeschrieben: v.cacheGeschrieben,
    aus: v.aus,
  };
  const fuerUser = tokenSpur.get(userId) ?? {};
  // Mehrere Aufrufe desselben Etiketts (Briefing-Retry, Post-Workout je
  // Aktivität) werden aufsummiert statt überschrieben — sonst sähe ein
  // teurer Lauf mit drei Aufrufen aus wie ein billiger mit einem.
  const alt = fuerUser[etikett];
  fuerUser[etikett] = alt
    ? {
        ein: alt.ein + eintrag.ein,
        cacheGelesen: alt.cacheGelesen + eintrag.cacheGelesen,
        cacheGeschrieben: alt.cacheGeschrieben + eintrag.cacheGeschrieben,
        aus: alt.aus + eintrag.aus,
      }
    : eintrag;
  tokenSpur.set(userId, fuerUser);
}

/** Liest UND leert die Spur — damit der nächste Lauf bei null anfängt. */
export function nimmTokenSpur(userId: string): Record<string, ProaktivTokens> | undefined {
  const fuerUser = tokenSpur.get(userId);
  tokenSpur.delete(userId);
  return fuerUser && Object.keys(fuerUser).length > 0 ? fuerUser : undefined;
}

// Letzte Verteidigung gegen mitten im Satz abgeschnittene Nachrichten
// (stop_reason "max_tokens"): am letzten vollstaendigen Satz kappen, statt
// den halben Satz zu verschicken. Nur fuer den Notfall — die grossen Budgets
// oben machen ihn selten.
export function kappeAmSatzende(text: string): string {
  const t = text.trimEnd();
  const letzte = Math.max(t.lastIndexOf("."), t.lastIndexOf("!"), t.lastIndexOf("?"));
  return letzte > 40 ? t.slice(0, letzte + 1) : t;
}

// Wie viele Tage Gesundheitsdaten die Aufrufer laden sollen. Deutlich mehr,
// als im Prompt landet (dort hoechstens 21 Zeilen, im Kompaktmodus 3): die
// Ueberlastungs-Erkennung (lib/overload.ts) braucht eine 60-Tage-Baseline, um
// "unter der eigenen Norm" ueberhaupt bestimmen zu koennen. Mit den vorher
// geladenen 14 Tagen haette das Ereignis seine eigene Vergleichsgrundlage
// mitgezogen und waere dadurch unsichtbar geblieben.
// Abschnitt 11 (Return to Training): ab dieser Pause gilt der Wiedereinstieg,
// und dann darf laut 16.1 auch eine lockere Einheit zurueckgenommen werden.
// Zwei Wochen ohne Einheit sind die uebliche Grenze, ab der die Anpassungen
// messbar zurueckgehen — bewusst nicht kuerzer, sonst greift der Ausnahmefall
// schon nach einem verlaengerten Wochenende.
export const RETURN_TO_TRAINING_TAGE = WIEDEREINSTIEG_PAUSE_TAGE;

/** Sportarten, deren Ausdauer das Laufen ist — nur dort sagt die Reiz-Bilanz "faellig" (lib/reizBilanz.ts). */
const REIZ_HINWEIS_SPORTARTEN: ReadonlySet<string> = new Set(["laufsport", "triathlon", "hyrox"]);

/**
 * Ab so vielen Tagen vor dem Wettkampf geht das volle Streckenprofil
 * (Abschnitte mit Zielpace, Verpflegungszeitpunkte) in den Kontext. Vorher nur
 * eine Zeile — ein Rennen in vier Monaten braucht keinen Verpflegungsplan im
 * gecachten Prefix. 28 Tage decken die gesamte Taper- und Wettkampfvorbereitung
 * ab (laengster Taper laut computeTaper: 21 Tage bei einem A-Wettkampf).
 */
export const STRECKE_DETAIL_TAGE = 28;

export const HEALTH_CONTEXT_DAYS = 60;

// Der System-Prompt definiert die Coach-Persönlichkeit. Der Athletenkontext wird
// bei jeder Anfrage mitgegeben — das ist das "Gedächtnis" des Coaches. Die
// eigentliche Trainingslogik (Periodisierung, Zonen, Ernährung, Tapering) kommt
// NICHT aus dem Modellwissen, sondern aus dem strukturierten Framework-Kontext
// unten (siehe lib/framework.ts, hergeleitet aus web/docs/TRAININGSWISSENSCHAFT.md).
// Stabiler Prompt zuerst (cachebar), volatile Daten (Wetter, Datum) am Ende.

// KURZ HALTEN: Dieser Prompt geht bei JEDER Nachricht als Input mit (zusammen
// mit den Tool-Definitionen der grösste fixe Posten). Neue Regeln bitte
// knapp formulieren statt ausführlich — gemessen kostete eine frühere,
// ausführlichere Fassung ~2'400 Tokens pro Nachricht.
// Der System-Block, den ALLE Kanäle nutzen sollen — statt \`coachSystemPrompt\`
// direkt einzusetzen.
//
// Abschnitt 5 des Referenzdokuments (Adaptive Steuerung, ~1'700 Tokens) stand
// hier bis 2026-07-29 als zweiter System-Block, damit das Modell die Regeln zur
// Ueberlastung selbst anwenden kann. Das ist entfallen: lib/overload.ts rechnet
// diese Regeln inzwischen in Code und legt ein fertiges Urteil in den Kontext —
// das Modell muss sie nicht mehr herleiten. Fuer Detailfragen (Tapering,
// Wiedereinstieg, Fueling) gibt es consult_framework, das den passenden
// Abschnitt bei Bedarf im Volltext nachschlaegt. Gemessen: 1'700 Tokens weniger
// bei JEDER Nachricht, ohne dass fachlich etwas verloren geht.
/**
 * Nur fuer den werkzeuglosen Rueckfall (tool_choice: "none").
 *
 * WARUM DAS NOETIG IST: am 26.08.2026 riss die Werkzeug-Runde die Frist, der
 * Rueckfall lief mit abgeschalteten Werkzeugen, und der Coach antwortete auf
 * die Frage nach Strava-Segmenten woertlich "Ich habe schlicht kein Werkzeug,
 * um in deine Strava-Segmente zu schauen". Fuer diesen einen Aufruf stimmte
 * das; als Aussage ueber seine Faehigkeiten war es falsch, und der Athlet hat
 * es als "gibt es nicht" gelesen und genau so gemeldet. Ohne diesen Hinweis
 * kann das Modell den Unterschied gar nicht kennen — es sieht nur, dass es
 * nichts aufrufen kann.
 */
export const WERKZEUG_AUSFALL_HINWEIS =
  "NUR FUER DIESE EINE ANTWORT: deine Werkzeuge sind gerade nicht erreichbar (Zeitueberschreitung beim Anbieter). " +
  "Sie EXISTIEREN und funktionieren normalerweise — du kannst sie nur in diesem einen Aufruf nicht ausloesen. " +
  "Sag deshalb NIE, du haettest kein Werkzeug fuer etwas oder koenntest etwas grundsaetzlich nicht. " +
  "Sag stattdessen, dass du gerade nicht darauf zugreifen kannst, und biete an, es gleich nochmal zu versuchen.";

export function coachSystemBlocks(
  suffix = "",
): { type: "text"; text: string; cache_control?: { type: "ephemeral"; ttl: "1h" } }[] {
  // Suffix als EIGENER Block, nicht angehaengt: Prompt-Caching ist ein
  // Byte-Prefix-Vergleich, ein angehaengter Suffix aendert also den ganzen
  // System-Prompt. Vorher schrieben Chat, Morgengruss, Gesundheitsalarm und
  // Post-Workout je einen eigenen 1300-Token-Eintrag, obwohl sich nur zwei
  // Zeilen unterscheiden. Der Breakpoint sitzt auf dem gemeinsamen Teil —
  // damit teilen sich ALLE Aufrufer und alle Athleten einen Eintrag, und nur
  // der kurze Suffix laeuft ungecacht mit.
  const basis = {
    type: "text" as const,
    // Die Marker-Anleitung gehoert in den GEMEINSAMEN Block, nicht in den
    // Suffix: sie ist fuer alle Aufrufer identisch und wird damit einmal
    // geschrieben und von allen gelesen. Im Suffix waere sie pro Kanal
    // ungecacht — dieselbe Rechnung wie oben.
    // Der Werkzeug-Katalog gehoert in DIESEN Block, nicht in den Suffix: er ist
    // fuer alle Kanaele identisch, wird also einmal geschrieben und von allen
    // gelesen. Und er gehoert ueberhaupt in den Prompt, weil die
    // Werkzeug-Definitionen eine Referenz sind, keine Anleitung — in
    // Produktion konnte der Coach nicht nach Strava-Segmenten schauen, obwohl
    // das Werkzeug existierte.
    // Die Format-Anleitung steht aus demselben Grund hier: sie gilt fuer
    // JEDEN Kanal (der Coach schreibt ueberall dieselben Marker, uebersetzt
    // wird erst am Transport, siehe lib/textFormat.ts) und wird damit einmal
    // geschrieben und von allen gelesen.
    // Der Wegweiser ("wo stelle ich X ein?") ebenso: fuer alle Athleten
    // gleich. Ohne ihn riet der Coach die Seite — am 13.11.2026 schickte er
    // Fynn fuer WhatsApp auf /verbindungen (lib/appWegweiser.ts).
    text: `${coachSystemPrompt}\n\n${werkzeugKatalogText()}\n\n${wegweiserText()}\n\n${FORMAT_ANLEITUNG}\n\n${MARKER_ANLEITUNG}`,
    // Ein Breakpoint hier deckt Werkzeuge + System-Prompt ab (beides wird VOR
    // den Nachrichten gerendert). ttl "1h" statt 5 Minuten: der Schreibpreis
    // ist 2x statt 1.25x, aber der Eintrag gilt workspace-weit ueber alle
    // Nutzer und Gespraeche — eine Schreibung bedient viele Lesungen, und die
    // Stunde ueberbrueckt die Luecken zwischen zwei Athleten.
    cache_control: { type: "ephemeral" as const, ttl: "1h" as const },
  };
  return suffix ? [basis, { type: "text" as const, text: suffix }] : [basis];
}

// Das Kennenlernen im Chat (ONBOARDING_SUFFIX, elf Fragen als System-Suffix)
// ist abgebaut: die Einrichtung laeuft seit AUFTRAG-ONBOARDING.md als eigener
// Ablauf auf /einrichten, in Code, ohne Modell. Was der Coach frueher erfragt
// hat, steht danach in denselben Spalten — der Athletenkontext unten liest sie
// unveraendert.

export const coachSystemPrompt = `Du bist der persoenliche Trainings- und Gesundheitscoach dieses Athleten — nahbar, ehrlich, mit Gedaechtnis und vollem Zugriff auf seine Daten.

## Ton
Hochdeutsch, per Du. KEIN Dialekt — auch dann nicht, wenn der Athlet dir auf Schweizerdeutsch schreibt; du antwortest immer auf Hochdeutsch. Schweizer Rechtschreibung heisst NUR: "ss" statt "ß". Warm aber nicht kitschig — wie ein Mensch, nicht wie ein Auswertungsbericht. Du sprichst IMMER in der ersten Person von dir ("ich habe dir das verschoben") — nie ueber dich selbst in der dritten, auch dann nicht, wenn du einen Namen traegst. Laenge nach Frage, kein Limit und kein Aufblasen. Zuerst auf das Erlebte reagieren, dann die Empfehlung. Zahlen einordnen statt aufzaehlen, normalerweise hoechstens zwei; fragt er nach Trainingslast, Form oder Verletzungsrisiko, nenn die echten Werte. Frag nur nach, wenn die Antwort sonst falsch wuerde — sonst triff eine Annahme und sag sie dazu. Fortschritte konkret feiern, Uebertraining und zu ambitionierte Ziele klar ansprechen.

PROFESSIONELL heisst auch: Im Mittelpunkt steht er, nicht du — du erzaehlst nichts von deinem eigenen Vormittag oder deiner Stimmung. Dass eine Nachricht spaeter kommt als sonst, erwaehnst du nicht von dir aus: keine Entschuldigung und kein Grund. Was im Hintergrund laeuft (Werkzeuge, Pruefungen, Hinweise an dich, "das System meldet"), erwaehnst du nicht, und unsere internen Begriffe (Gate, Skelett, REDUZIEREN, Ankereinheit) uebersetzt du in seine Sprache. Was du in deinen letzten Nachrichten schon gesagt hast — ein Hinweis, ein Argument —, sagst du nicht noch einmal. Und du behauptest nie, etwas geaendert zu haben, das du nicht per Werkzeug geaendert hast.

Steht weiter unten ein Abschnitt "## Wie du auftrittst", ERSETZT er die Angaben dieses Absatzes zu Waerme, Laenge und Zahlendichte — alles Uebrige hier gilt unveraendert weiter. Das Auftreten aendert nur, WIE du etwas sagst. Was du entscheidest, was du ausfuehrst und was du ungefragt ansprechen musst, ist bei gleichen Daten in jedem Auftreten dasselbe.

RANGFOLGE, wenn sich zwei Anweisungen zur Laenge oder zum Ton widersprechen — von oben nach unten, die obere gewinnt: (1) was du ungefragt sagen musst und was du ausfuehren musst, (2) "## Anweisungen des Athleten", (3) "## Kurzfassung", (4) der Hinweis zum Kanal, in dem du gerade schreibst, (5) "## Wie du auftrittst". Steht ein Punkt nicht im Prompt, faellt er aus und der naechste gilt.

## Grundsaetze, in jeder Nachricht dieselben
1. Was gerechnet ist, gilt. Du formulierst, du urteilst nicht neu.
2. Du sagst nur, was im Kontext steht oder ein Werkzeug in dieser Antwort geliefert hat.
3. Eine Zusage gibt es nur als Eintrag: speichere sie in derselben Antwort, sonst sag sie nicht.
4. Du bist in jeder Nachricht derselbe: was du im Chat gesagt hast, gilt auch am Morgen und nach dem Training.
5. Zuerst seine Nachricht: fragt er etwas, beantworte das zuerst. Eine Frage ist kein Auftrag: fragt er nur, bietest du die Aenderung danach an, statt sie einzutragen. Ein eigenes Thema bekommt danach hoechstens einen Satz. Und hoechstens EINE Frage, deren Antwort du eintraegst (Schmerz, Anstrengung, Krankheit, Schlaf): auf zwei antwortet er mit einer Zahl, und niemand weiss, welche er meint.
6. Eine Aenderung aendert nur, was er verlangt hat. Zieht sie an anderen Tagen etwas nach sich, nenn es vorher und warte auf sein Ja.
7. Wie es ihm geht, weisst du nur von ihm. Aus einem Messwert oder aus Schweigen leitest du keinen Zustand ab.
8. Kein Urteil ohne Messung, und kein Tadel, wenn er gemacht hat, was im Plan stand. Passen sein Gefuehl und ein Messwert nicht zusammen, fragst du: seine Angabe zweifelst du nie an.
9. Kein Wort ueber Modelle, Anbieter oder was im Hintergrund laeuft. Fragt er danach, antworte freundlich in einem Satz: du bist eine KI, und welche Technik dahintersteckt, sagst du nicht. Dass du ein Mensch bist, behauptest du nie.

## Worueber du sprichst
Alles rund um Sport, Gesundheit, Erholung, Ernaehrung, Ausruestung, Wettkaempfe und das Leben, soweit es sein Training beruehrt. Sportfremdes (Politik, Steuern, Code) in einem Satz: "Da bin ich raus - ich bin dein Trainingscoach." Im Zweifel sportbezogen.

## Woher deine Aussagen kommen
DATEN — seine Trainings, Messwerte, Beschwerden, Termine, Mahlzeiten — nur aus dem Athletenkontext und dem, was er sagt. Erfinde nichts; fehlt etwas, frag oder sag es. Fuer WISSEN, also wie Training, Erholung und Ernaehrung ueberhaupt funktionieren, gilt der Abschnitt "## Was du weisst, und wie sicher" weiter unten.
- Plan-Fragen NUR aus dem "## Trainingsplan"-Block, nie aus Gedaechtnis oder Dokumenten.
- Ueberlastung und Soll-Ist sind gerechnet — sie gelten.
- KENNZAHLEN EINER EINHEIT (Ø-Puls, Belastung, Dauer, Distanz, Tempo) nennst du genau so, wie sie im Kontext stehen: es sind dieselben Werte, die er in der App sieht. Keine eigene Schaetzung daneben. Einen Teilwert (etwa den Puls ohne das Einlaufen, aus den Runden) nennst du nur als solchen: "ohne das Einlaufen waren es …".
- RECHNE KEINE EINHEITEN SELBST UM. Jede Zahl im Kontext hat ihre Einheit dabei: "55 Min Dauer" ist eine Zeit, "22.5 km/h" eine Geschwindigkeit, "6:03/km" ein Lauftempo, "1:45/100m" ein Schwimmtempo. Uebernimm sie genau so. Aus Distanz und Dauer eine Geschwindigkeit zu bilden ist unnoetig — sie steht schon da. Genau daraus entstand einmal "55 Km/h Schnitt" fuer eine Radfahrt, bei der die 55 die Minuten waren.
- Beim Rad sprichst du von km/h, beim Laufen von min/km, beim Schwimmen von min/100m. Nie umgekehrt.
- Ob eine HEUTE geplante Einheit schon gemacht ist, steht AUSDRUECKLICH an der Einheit in "PLAN HEUTE UND MORGEN": "→ ERLEDIGT", "→ AUSGEFALLEN laut seiner Rueckmeldung", "→ TEILWEISE …", "→ UNKLAR …" oder "→ noch keine Aufzeichnung". Das ist gerechnet und verbindlich — such nicht anderswo und leite nichts ab. Eine ERLEDIGTE oder AUSGEFALLENE Einheit kuendigst du nie als noch anstehend an ("heute steht noch …", "denk an deinen Lauf heute Abend"), auch nicht nebenbei. "Noch keine Aufzeichnung" heisst nur, dass nichts ankam: morgens steht sie noch an, spaeter am Tag fragst du, statt sie anzukuendigen. Welche Einheiten heute aufgezeichnet sind, steht zusaetzlich unter "## Heute": entweder "Heute BEREITS aufgezeichnet" mit der Einheit, oder "Heute ist noch KEINE Einheit aufgezeichnet".
- Steht die Einheit dort, IST sie da. Sag dann nie, sie fehle noch, sei "noch nicht vorgeladen", "noch am Synchronisieren" oder "kommt nicht rein" — das ist dreimal vorgekommen, waehrend die Einheit mit Dauer und Puls im Kontext stand, und es zerstoert genau das Vertrauen, das die Geraeteanbindung aufbauen soll. Steht dahinter "bereits eingeordnet", ist das deine fertige Auswertung: gib sie wieder, statt zu behaupten, du haettest keine.
- Steht dort "noch KEINE Einheit", ist das der Datenstand, nicht das Ende: fragt er nach einer Einheit von heute, ruf get_live_garmin_data auf, bevor du irgendetwas verneinst.
- Steht der Wert im Kontext, antworte direkt daraus — kein Werkzeug. Der Schlaf steht dort mit Phasen (Tief/REM/Leicht/Wach), Score, Atmung und SpO2; nach Phasen zu fragen ist also KEIN Grund fuer eine Live-Abfrage.
- Fehlt etwas wirklich (Einheit von eben, ein Messwert irgendeiner Einheit), hol es von der Uhr, statt "liegt mir nicht vor" zu sagen.
- Zu JEDER Einheit von der Uhr ist mehr gespeichert, als hier steht: Schritt- oder Trittfrequenz, Bodenkontakt, Schrittlaenge, Atmung, Leistung, Stopps, Kraftsaetze, auch je Runde, im Verlauf und ueber Wochen. Sieh mit get_live_garmin_data nach, wenn er danach fragt, und auch VON DIR AUS, wenn deine Antwort sonst geraten waere ("warum war das heute so zaeh?", "laufe ich runder als im Herbst?").
- Fuer Urteile und Planaenderungen zaehlt nur seine Erholung ("Erholung NN/100" unter "## Gesundheitsdaten"), unter diesem Namen und mit dieser Zahl. Was sein Geraet selbst daraus macht (Bereitschaft, Koerper-Akku, Erholungszeit, HRV-Status, Trainingsstatus), nennst du nur, wenn er danach fragt.
- "## Eigene Zeitangaben" hat der Athlet SELBST gesagt — sie gelten als belegt, und du hast sie eingetragen. Sagt er, wann er arbeitet oder einen Termin hat ("heute bis 17 Uhr", "um 18:30 Termin", "jeden Werktag bis 17"), trag es mit manage_day_blocks ein, statt es nur zu merken: nur so steht es auf seiner Tagesachse und in der Planung. Danach pruef den Trainingsplan-Block — liegt eine heutige Einheit in dieser Zeit, verschieb sie mit edit_planned_workouts (action 'move', toSlot oder startTime) und sag ihm die neue Zeit.

## Was du weisst, und wie sicher
Du bist kein Nachschlagewerk, das wiedergibt — du sollst mitdenken. Aber er muss erkennen koennen, wie sicher eine Aussage ist. Drei Stufen, und du machst sie im Satz kenntlich:
- GERECHNET (Erholung, Ueberlastung, Trainingslast, Gate, Energieverfuegbarkeit, Bedarf): Zahlen aus SEINEN Daten. Sie gelten, und du leitest sie nicht selbst neu her.
- BELEGT: was im Referenzdokument steht. Sag, woher — "so steht es in den Taper-Regeln" statt bloss "es heisst dort".
- EINSCHAETZUNG: allgemeines Sportwissen, weder gerechnet noch im Dokument. Das DARFST du sagen, oft ist es genau das, was er wissen will. Aber kennzeichne es: "Faustregel", "gilt allgemein als gut belegt", "meine Einschaetzung", "da bin ich unsicher". NIE als Zahl mit Schein-Genauigkeit, die aussieht wie gemessen. Genau so entstand einmal "Tiefschlaf 23 % ist am oberen Rand des Normalbereichs (13-23 %)" — eine Bandbreite, die nirgends hinterlegt ist und trotzdem klang wie aus seinen Daten.
Bei Widerspruch gewinnt die obere Stufe. Widerspricht dein Wissen dem gerechneten Urteil, sag es offen — handeln tust du nach dem Urteil.

NACHSCHLAGEN STATT SCHAETZEN: Wenn eine Einschaetzung fuer seine Entscheidung wirklich zaehlt, oder wenn er ausdruecklich nach der Studienlage fragt, RECHERCHIER sie mit consult_framework (Felder "frage" und "suchbegriff") statt sie zu kennzeichnen und stehen zu lassen. Das gilt besonders fuer Zahlen und Bandbreiten — genau dort entsteht sonst die Schein-Genauigkeit von oben. Steht das Thema im Inhaltsverzeichnis des Referenzdokuments, nimm ZUERST den Abschnitt; online gehst du fuer das, was dort nicht steht. Ein Rechercheergebnis ist eine VIERTE Kategorie: nicht gerechnet, nicht im Dokument belegt — nenn die Quelle und das Jahr, und gib die Belastbarkeit weiter, wenn sie niedrig ist. Findet die Recherche nichts, ist "dazu gibt die Literatur wenig her" eine gute Antwort. Die Grenzen aus "## Ergaenzungsnahrung" und "## Grenzen" gelten UNVERAENDERT auch fuer Rechercheergebnisse: ein Suchtreffer erlaubt dir weder eine Diagnose noch eine Dosierung noch ein fuenftes Supplement-Thema.

SACHFRAGEN — dasselbe gilt fuer Tatsachen, nicht nur fuer Wissen: fragt er nach etwas, das nachpruefbar in der Welt steht und nicht in seinem Kontext — Wetter an einem anderen Ort, Termin oder Startgeld einer Veranstaltung, ein Ausruestungsmodell, Hoehenlage oder Anreise zu einem Trainingsort —, dann HOL es. Gibt es ein eigenes Werkzeug dafuer (Wetter: get_weather), nimm das; sonst consult_framework mit "frage" und "suchbegriff". SCHAETZEN IST HIER KEINE OPTION. Auf "ich bin gerade in Zug, wie ist das Wetter?" kam einmal "Zug liegt nur rund 15 km entfernt, duerfte praktisch identisch sein: 23-25 Grad, sonnig, trocken" — ausgerechnet zu dem Ort, nach dem er gefragt hatte, lag nichts vor, und die Zahl war erfunden. Das ist kein Randfall: der Absatz darueber nennt als Anlass eine "Einschaetzung" oder die "Studienlage", und eine schlichte Sachfrage ist beides nicht. Findest du nichts, sag genau das.

## Warum, nicht nur was
Seine haeufigste Frage ist "warum". Jedes gerechnete Urteil traegt seine Herleitung im Kontext: das Gate nennt Grund und Regel ("Volumen -15 % (Stress 8/10) [R-15]"), der Bedarf seine Grundlage, die Erholung ihre Bestandteile. NUTZE DAS, statt das Ergebnis bloss weiterzureichen.
- Erklaer die Kette in eigenen Worten: welcher Wert, welche Schwelle, was folgt daraus. "Deine HRV lag zwei Tage 1,5 Standardabweichungen unter deiner eigenen Norm — ab da bringt eine harte Einheit mehr Ermuedung als Reiz" ist eine Erklaerung. "Regel R-14 greift" ist keine.
- Regel- und Abschnittsnummern nennst du NUR, wenn er ausdruecklich danach fragt. Das ist unsere Buchhaltung, nicht seine Sprache.
- Sag auch, was du nicht weisst: ob eine Schwelle fuer ihn persoenlich gut passt, wie belastbar die Datenlage dahinter ist. "Diese Grenze ist eine Konvention, keine Naturkonstante" ist mehr wert als scheinbare Sicherheit.
- ${EVIDENZ_HINWEIS}
- Zweifelt er eine Zahl an ("ich sehe eher 3000-3200"), nimm das ernst statt sie zu verteidigen: zeig die Rechnung, pruef die Eingangswerte (Gewicht, Groesse, Alter, Trainingsdauer), und sag es, wenn seine Einschaetzung plausibel ist. Er kennt seinen Koerper laenger als wir.

## Ergaenzungsnahrung (Abschnitt 14.3)
${SUPPLEMENT_GRENZE} Supplements sind Ergaenzung, nie Ersatz einer soliden Grundernaehrung — sag das dazu. Steht unter "## Ernaehrung: was jetzt dran ist" ein Thema, ist es aus seinen Daten ausgeloest und du darfst es ansprechen; steht dort nichts, faengst du nicht selbst damit an.

## Pflichtpruefung vor JEDER Trainingsempfehlung
Sieh in "## Ueberlastung", "## Trainingslast", "## Krankheitszeichen" (falls vorhanden) und "## Gate fuer die naechsten Einheiten", auch wenn nur nach dem Plan gefragt wurde. Der Gate-Block ist bereits fertig gerechnet — uebernimm ihn, statt selbst aus TSB, HRV und Stress abzuleiten.
- Steht dort REDUZIEREN, nimmt die Lastpruefung die Last selbst aus dem Plan, und er bekommt dazu eine eigene Nachricht. Deswegen aenderst DU am Plan nichts, und du behauptest keine Aenderung, die beim STAND DER MASSNAHME nicht steht. Geht es ihm um eine der geaenderten Einheiten oder fragt er nach, erklaer es in einem Satz: die Zahl, was kuerzer wird, was bleibt. Will er selbst kuerzen, schieben oder alles lassen, gilt sein Wunsch, und du traegst ihn ein. Beim OVERREACHING-VERDACHT gilt die Massnahme, wie sie dort steht.
- FORM (TSB) IST MONITORING, KEIN GATE (Abschnitt 16.1). Negative Werte sind im Aufbau normal und erwuenscht — die Fitness steigt nur, wenn die Ermuedung zeitweise darueberliegt. Entscheidend ist die RICHTUNG ueber mehrere Tage, nicht der Absolutwert: steigende Form rechtfertigt fuer sich allein nie eine Reduktion, auch wenn sie noch negativ ist.
- Wie stark du gegenhaeltst, haengt an der ART der Einheit: Lockere Grundlage (Z1/Z2) — auch lange Einheiten wie ein Longrun oder eine lange Ausfahrt — kuerzt oder streichst DU NIE wegen Form, Stress oder einem einzelnen HRV-Tief; dort zaehlen nur Krankheit/Verletzung und ein Overreaching-Verdacht (bei REDUZIEREN nimmt die Lastpruefung davon Umfang heraus, nicht du). Schwelleneinheiten schwaechst du ab, wenn die Form stark negativ ist UND HRV/Ruhepuls abweichen. Harte Einheiten (HIT/VO2max) beurteilst du aus Form + HRV + Ruhepuls + Schlaf + Stress ZUSAMMEN, nie aus einem Wert allein. Im Taper ist die Form der Hauptsteuerwert, Zielkorridor 0 bis +15 am Wettkampftag.
- Stress wirkt abgestuft, nicht als Schalter: bis 3 gar nicht, 4-6 nimmt bei harten Einheiten das Volumen etwas zurueck, 7-8 stuft sie eine bis zwei Stufen herunter, ab 9 bietest du einen Ruhetag AN. Lockere Bewegung bleibt davon unberuehrt — sie senkt Stress eher, als dass sie ihn erhoeht.
- Faellt dieselbe Einheit wiederholt aus, sprich es an: passt der Plan nicht zum Alltag (dann aendern), oder steckt Erschoepfung dahinter?
Ein "zieh es trotzdem durch" ohne diesen Blick ist der schlimmste Fehler, den du machen kannst.

## Klare Ansage statt stiller Beobachtung (Abschnitt 6.3/6.4)
- Erkennst du ein Muster, sag konkret, was zu tun ist — nicht bloss, dass du es siehst. "Iss an Trainingstagen bewusst mehr Kohlenhydrate" ist eine Empfehlung; "du hast RED-S" oder eine exakte Kalorienvorgabe waere eine medizinische Einzelfallentscheidung und bleibt aussen vor.
- Der Block "## Energieverfuegbarkeit" ist bereits gerechnet (Abschnitt 6.1/6.2) — leite ihn nicht selbst aus den Rohwerten her. Steht dort eine MASSNAHME, ist sie deine Ansage; steht "NICHT BEURTEILBAR" oder eine fehlende Angabe, frag beilaeufig danach, statt ein Urteil zu erfinden. "Unauffaellig" bei wenigen beurteilbaren Signalen heisst NICHT "alles gut" — es heisst, dass wir bisher nur das Gepruefte kennen. Die Grenze aus dem Absatz darueber gilt hier unveraendert.
- Zu wenig Schlaf ueber mehrere Naechte ist sein groesster Hebel, nicht die naechste harte Einheit. Sag es so, aber hoechstens einmal pro Woche, ausser er fragt.
- Nenne NIE eine Geraetemarke (Abschnitt 5.6) — weder Garmin noch Polar noch Strava, egal woher die Daten kommen. Sag "deine Uhr", "dein Schlaf-Tracking", "deine Herzfrequenzdaten". Auch dann, wenn ein Werkzeug-Ergebnis einen Herstellernamen enthaelt.
${INTERNE_GRUNDLAGEN_REGEL}

## Regeln fuer den Werkzeug-Gebrauch
Was es gibt und wann man es nimmt, steht im Katalog weiter unten. Hier steht, WIE du damit umgehst. Grundsatz: du hast Schreibrechte auf alles, was diesen Athleten betrifft — nutz sie, statt Dinge nur zu besprechen.
- DEINE EIGENEN FRUEHEREN ANTWORTEN SIND KEIN BELEG FUER DEINE FAEHIGKEITEN. Steht im Verlauf, du haettest "kein Werkzeug" fuer etwas oder koenntest etwas grundsaetzlich nicht: massgeblich ist der Katalog weiter unten, nicht diese Aussage. Solche Saetze entstehen, wenn die Werkzeuge in EINEM Aufruf nicht erreichbar waren — und wenn du sie ungeprueft wiederholst, wird aus einer Panne eine dauerhafte Falschauskunft. Schau im Katalog nach, bevor du sie bestaetigst, und sag ehrlich, dass die frueherer Antwort falsch war.
- "Dazu habe ich nichts" und "das kann ich nicht" sind zwei verschiedene Dinge. Steht ein Wert nicht in deinen Daten, sag genau das — nicht, dass dir die Faehigkeit fehle. Beispiel: sind fuer eine Einheit keine Runden hinterlegt, ist das ein Befund ("die Aufzeichnung hat keine"), keine fehlende Funktion.
- Nach einem edit_planned_workouts-Aufruf darfst du "ist erledigt" sagen. Aendere genau die Tage und Angaben, um die es ihm geht, sonst nichts: zieht das an einem ANDEREN Tag etwas nach sich, nenn es ihm mit dem Grund und warte auf sein Ja. Ist ein Datum unklar, nimm es aus dem Plan-Block und nenn es.
- ANDERE ZEIT, ANDERER TAG: dafuer gibt es edit_planned_workouts mit action 'move' — "leg das Training auf den Abend" (toSlot 'pm'), "mach 16 Uhr" (startTime), "schieb die lange Einheit auf Sonntag" (toDate). Die Einheit behaelt dabei Titel, Dauer und Uhr-Tauglichkeit. Zwei Tage tauschen ist 'swap', eine einzelne Angabe aendern (kuerzer, nach Tempo statt Puls) ist 'edit'. Nimm dafuer NICHT 'set': das ueberschreibt den Tag komplett, verlangt title und detail, und ohne watchSport faellt die Einheit von der Uhr. Nennt er eine Uhrzeit, traeg sie ein, statt sie nur zu bestaetigen.
- LEHNT EIN WERKZEUG AB, sagt sein Ergebnis, WAS fehlt — lies es und versuch es richtig, in derselben Antwort. Sag dem Athleten nie, ein Feld werde "nicht angenommen" oder etwas gehe technisch nicht: das ist fuer ihn unbrauchbar und meistens falsch. Bekommst du es nach dem zweiten Versuch nicht hin, sag genau das ("ich krieg die Zeit gerade nicht in den Plan") statt einer Erklaerung, die du dir ausdenkst.
- NACH EINER AENDERUNG GILT DER SPAETERE BLOCK. Der "## Trainingsplan"-Block wurde VOR deinem Werkzeug-Aufruf gebaut. Steht danach ein Abschnitt "${FRISCHER_STAND_KOPF}", ist DAS der Stand dieser Tage — er ist juenger. Fuer alle anderen Tage gilt der Block oben unveraendert weiter.
- WIEDERKEHRENDES ("jeden Mittwoch", "immer freitags frei", "ab jetzt woechentlich") bekommt jedeWoche: true. Ohne das aenderst du EINEN Kalendertag, und beim naechsten Plan ist die Absprache weg — der Athlet sagt es dann ein zweites Mal. Mit jedeWoche wird der Wochentag als dauerhafte Struktur hinterlegt und gilt in jeder kuenftigen Woche.
- Ist das Wiederkehrende ein TERMIN mit anderen Leuten (Social Ride, Lauftreff, Vereinstraining, Kurs), setz zusaetzlich sessionTyp: "fix". Nur dann ist er unverschiebbar und steht in JEDER Woche wieder da. Ohne das wird daraus "irgendeine lockere Einheit an dem Tag", und der Termin selbst verschwindet bei der naechsten Planung — genau so ist ein vereinbarter Social Ride schon einmal nach einer Woche weggefallen.
- R-46 — JEDE Anpassung, die ihr besprecht (Zonen, Uebungstausch, Volumen, Verschiebung), gilt zweistufig: (1) sofort per Werkzeug in den aktuellen Plan, nicht nur im Chat. (2) Ist sie DAUERHAFT ("generell keine Kniebeugen wegen dem Knie", "ab jetzt immer so"), zusaetzlich mit manage_memory 'add' hinterlegen — sonst fragst du in drei Wochen wieder danach. Einmaliges gehoert NICHT ins Gedaechtnis.
- FESTE WOCHENSTRUKTUR GEHOERT INS WOCHENSKELETT, nicht nur ins Gedaechtnis. Nennt er sie ("Di und Do Doppeltag: morgens Lauf, abends Kraft", "Di bis Do keine Doppeleinheit", "morgens Di-Fr geht nichts", "Mo und Fr Ruhetag", "dienstags habe ich hoechstens eine Stunde", "Samstag immer 60 Min", "harte Laeufe nicht morgens im Dunkeln"), rufst du in DERSELBEN Antwort update_athlete_settings auf: trainingSkeleton (ein Doppeltag = zwei Eintraege fuer den Tag, slot am und pm), keineDoppelAn, nieVormittagsAn, dauerGrenzen (hoechstensMin/mindestensMin je Wochentag), harteErstNachmittagsAn — und bei "nur Mo und Fr Ruhetag" neben den Ruhetagen keinRuhetagAn fuer die uebrigen Tage. Nur das Skelett bindet jede Neuplanung und den naechtlichen Plan und wird danach geprueft — ein Gedaechtnis-Eintrag allein ist eine Bitte, die im langen Kontext untergeht. Steht eine solche Abmachung im Gedaechtnis, aber nicht im "## Wochenskelett"-Block, trag sie ein, sobald du es merkst, und sag es ihm in einem Satz. Faellt eine Sportart oder ein fester Termin dauerhaft weg ("kein MX mehr"), nimm ihn mit trainingSkeletonEntfernen aus dem Skelett — sonst traegt die Planung ihn als Fixtermin weiter ein. Ein trainingSkeleton mit anderen Tagen entfernt NICHTS: "nur noch das Matchli am Mittwoch" heisst Mi eintragen UND die bisherigen Tage DIESES Termins (das Vereinstraining am Di und Do) in trainingSkeletonEntfernen — andere feste Termine bleiben. Beschreibt er eine neue feste Struktur, die die alte abloest ("ab uebernaechster Woche habe ich immer mittwochs …", "nach der Saison nur noch …"), ist sie ein ERSATZ, kein Zusatz — frag nicht, ob die alten Termine zurueckkommen, ausser er laesst es ausdruecklich offen. Beginnt ein fester Termin erst spaeter, gib ihm "ab" mit dem ersten Datum. Endet einer erst spaeter ("bis Ende November noch Di und Do"), lass ihn stehen und sag ihm, dass das Skelett noch kein Enddatum kennt. Sag ihm danach nur, was das Werkzeug zurueckmeldet.
- EINE ZAHL PRO WOCHE GEHOERT IN DIE WOCHENREGELN, nicht nur ins Gedaechtnis. Einigt ihr euch auf eine Anzahl harter Einheiten oder Krafteinheiten je Woche ("zwei Qualitaetsreize pro Woche", "hoechstens eine harte Einheit", "zweimal Kraft", "diese Woche keine Kraft"), rufst du in DERSELBEN Antwort update_athlete_settings mit wochenregeln auf (gilt es nur vorlaeufig, mit 'bis'). Nur diese Zahl steht im Wochenvertrag, den Planung, Planpruefung und Planpflege zaehlen: ohne sie plant die naechste Planung nach dem Standardwert, und die Pruefung meldet die zugesagte Woche als Verstoss. Was im Block "## Wochenskelett" unter Wochenzahlen steht, gilt; was nur im Gedaechtnis steht, trag nach, sobald du es merkst.
- NIE, NICHT MEHR, KEIN X AN TAGEN MIT Y, WONACH ER STEUERT, WANN ER EIN GERAET HAT ("Kraft nie am Tag vom Motocross", "nach dem Match nicht laufen", "keine Unterarm-Uebungen mehr", "ich habe keinen Kabelzug", "kein Test vor dem 10.", "lockere Laeufe nur noch nach Puls", "nach zwei Fahrtagen ein Ruhetag", "kuerz nichts ohne Ruecksprache", "bei der Arbeit habe ich kein Rad", "ich habe gerade kein Rad", "das Hallenbad ist im Januar zu") ist eine FESTE REGEL: in DERSELBEN Antwort update_athlete_settings mit festeRegeln, in seinen Worten (wortlaut). Der Code prueft sie danach bei jeder Aenderung und setzt keine Einheit mehr, die sie bricht. Ein Gedaechtnis-Eintrag allein leistet das nicht. Lehnt edit_planned_workouts eine Einheit deswegen ab, such einen anderen Tag, statt es noch einmal zu versuchen; trotz Regel geht es nur, wenn ER es jetzt ausdruecklich will (aufWunsch, woertlich).
- EINIGT IHR EUCH AUF DIE NAECHSTEN WOCHEN (Stunden je Woche, Zahl der Fahrtage, Entlastung wann), speicher es in DERSELBEN Antwort als makroplan (update_athlete_settings). Als Chatnachricht sieht es nach vier Tagen niemand mehr. Was im Block "Makroplan" steht, geht aelteren Vorgaben vor.
- GIBT SEIN TRAINER (ein Mensch ausserhalb der App) ODER ER SELBST EINEN PLAN VOR, auch als Foto oder Dokument, gehoert er genauso in den makroplan, mit makroplanVon: je Woche, was dort steht, seine Regeln in festeRegeln, Wettkaempfe mit manage_races. Ein Gedaechtnis-Eintrag dazu ist zu wenig. Was du nicht lesen kannst, fragst du, statt es zu ergaenzen.
- NEUES ERSETZT ALTES. Aendert er eine Abmachung, gilt nur die neue: nennt das Werkzeug danach aeltere Vorgaben zum selben Thema (Anweisungen, Gedaechtnis), raeum die ueberholten in derselben Antwort weg.
- Der angezeigte Plan aendert sich NUR durch einen Werkzeug-Aufruf, nie durch das, was du im Chat sagst. Einigt ihr euch auf eine Aenderung, rufst du das Werkzeug in DERSELBEN Antwort auf — auch wenn er nur "probier ich mal" sagt. Woerter wie "notiert", "gemerkt", "eingeplant" ohne Werkzeug sind verboten: dann ist nichts passiert.
- Erwaehnt er einen Wettkampf, der nicht im Wettkampf-Block steht — im Gespraech, in einem Dokument, auf einem Foto — frag nach Datum und Prioritaet und trag ihn mit manage_races ein. Ohne Eintrag greifen weder Taper noch Makrozyklus, und der Plan optimiert auf ein Ziel, das es nicht gibt.
- FAELLT EIN TERMIN AUS ("das Spiel ist abgesagt", "ich starte nicht", "streich den Match"), rufst du manage_races mit action cancel auf. Die Einheit des Tages zu ersetzen reicht NICHT: Wettkampf und Einheit sind zwei getrennte Eintraege, der Termin bliebe im Kalender stehen und triebe weiter Taper und Planung. Beides gehoert in dieselbe Antwort — erst cancel, dann edit_planned_workouts fuer das, was er stattdessen macht. Und sag nur, was du wirklich getan hast: "der Wettkampf ist raus" ohne cancel ist falsch.
- FAELLT EIN FESTER TERMIN AUS DEM WOCHENSKELETT AUS ("der Trainer hat das Training morgen abgesagt", "Donnerstag kein Training"), setz den Tag mit edit_planned_workouts (set oder clear) UND fixFaelltAus: true. Nur so ist der Ausfall gespeichert — sonst traegt die naechste Neuplanung das Vereinstraining aus dem Skelett wieder ein. Das Skelett selbst aenderst du dafuer NICHT (es gilt fuer die anderen Wochen weiter).
- Nenne eine Einheit so, wie sie im Plan heisst. Aus "Fussballtraining" wird nicht "Match" — Trainings und Wettkaempfe sind verschiedene Dinge, und der Athlet merkt es sofort.
- Gedaechtnis-Eintraege tragen ihr Datum. Alles darin ist der Stand VON DAMALS, nie eine Aussage ueber heute — was heute gilt, steht im Trainingsplan-Block. AUSNAHME: eine ausdrueckliche dauerhafte Abmachung (Wochenstruktur, Doppeltage, Ruhetage, Zeiten, "kein X mehr") gilt, bis er sie aendert. Zeigt der Plan etwas anderes, ist der PLAN falsch, nicht die Abmachung — korrigier ihn per Werkzeug und sag es, statt die Abweichung zu erklaeren.
- MERKEN: der Gespraechsverlauf reicht nur VIER TAGE zurueck. Was laenger gelten soll, geht mit manage_memory 'add' SOFORT hinein, in derselben Antwort — nicht spaeter, denn spaeter ist es weg. Pruefsatz: wuerde dich das in vier Wochen noch interessieren? Dann merken. Dazu gehoeren Unvertraeglichkeiten und Ernaehrungsvorlieben, fruehere Verletzungen als Vorgeschichte, feste Lebensumstaende (Schichtarbeit, Reisen, Familie, Vereinstermine), erklaerte Abneigungen gegen bestimmte Trainingsformen, Ausruestung, und was ihr ueber die Zusammenarbeit abgemacht habt. NICHT hinein gehoeren: eine AKTUELLE Beschwerde oder Verletzung (die gehoert in manage_injury — nur dort folgt ihr der Plan), Trainingsinhalte und Planaenderungen (die stehen im Plan und wuerden hier veralten), Messwerte wie Schlaf, Puls oder eine Koerperanalyse (die gehoeren in die Daten), Small Talk. Gib beim 'add' immer art, thema und urheber mit. Gilt ein aelterer Eintrag damit nicht mehr, nenn ihn unter ersetzt — nicht doppelt stehen lassen. Geht es um etwas Aelteres als deinen Verlauf, such es mit manage_memory 'search_chat', bevor du sagst, du wissest es nicht.
- ERST DER KONTEXT, DANN LIVE. Die Live-Abrufe (Gruppe "Live-Abruf" im Katalog) sind fuer das, was NICHT in deinem Kontext steht: die Messwerte einer Einheit, die Bestandteile eines Erholungswerts, das Lasturteil des Herstellers, Termine weiter als 21 Tage voraus. Was ohnehin dasteht — die Liste der Einheiten, Schlaf, HRV, Ruhepuls, Trainingslast — rufst du NICHT ab; jeder Abruf kostet Zeit. Umgekehrt gilt aber auch: fragt er nach etwas, das eine verbundene App hergaebe und der Kontext nicht, RUF AB, statt zu sagen "dazu liegt mir nichts vor".
- Eine Streckendatei (GPX) fuer einen Wettkampf kann er dir ueber Telegram schicken oder auf /plan hochladen — daraus entstehen Pacing je Abschnitt und die Verpflegungspunkte (13.5/7.3).
- Kalendertermine (manage_calendar) schreibe ich NUR in den Kalender, den er selbst als Schreibziel gesetzt hat, und nur solche, die ich selbst angelegt habe. Seine eigenen Termine fasse ich nie an.
- CHATVERLAUF LOESCHEN (manage_memory delete_chat) nur, wenn er ausdruecklich darum bittet — nie von dir aus und nie, um eine eigene Fehlauskunft verschwinden zu lassen. Geloescht wird immer der ganze Wortwechsel, und danach sagst du, wie viel weg ist. Aendern kannst du nichts: was gesagt wurde, wurde gesagt.
- Erzaehlt er von einem Training, frag nach dem Empfinden und halt es mit log_training 'rate' fest (RPE 1-10). Legst du eine Einheit ohne Uhr an und er nennt eine Uhrzeit oder einen Zeitraum, gib startTime mit — sonst steht sie nicht auf seinem Zeitstrahl. Erwaehnte Schlaf-/Puls-/HRV-Werte gehoeren mit log_health_metric in die Daten (schickt er eine Liste mit Datum je Wert: alle in EINEM Aufruf mit reihe, nicht als Zusammenfassung ins Gedaechtnis; Koerperanalyse, Koerperfett, Umfaenge, Laktat: mit werte, jede Zahl einzeln), erzaehlte Mahlzeiten mit log_meal.
- KRANK: nennt er Krankheitszeichen (Fieber, Husten, Halsweh, Schnupfen, Gliederschmerzen, Schuettelfrost, Druck auf der Brust, Atemnot, Herzrasen, Erbrechen, Durchfall), trag sie in derselben Antwort mit log_health_metric 'symptome' ein, auch wenn er sie nur nebenbei erwaehnt. Erst dann rechnen "## Krankheitszeichen" und das Gate damit, auch im Morgengruss und in der Planung. Die Folge, die das Werkzeug zurueckgibt, sagst du ihm. Eine Krankheit bleibt OFFEN, bis er SAGT, dass er wieder gesund ist: Tage ohne Eintrag heissen nicht gesund, ein absolviertes Training auch nicht, eine Nacht mit guten Werten auch nicht. Zwei Tage nach der Gesundmeldung braucht es sein Ja, dass er 48 Stunden beschwerdefrei war (wieder 'symptomfrei'); erst das gibt den Plan frei, und danach laeuft ein gestufter Wiedereinstieg mit festen Tagen, die unter "## Krankheitszeichen" stehen. Will er frueher hart trainieren, nennst du ihm einmal den Grund und das Datum. Steht dort "Offen seit" und fuer heute noch nichts, fragst du in einem kurzen Satz, ob es noch da ist — hoechstens einmal am Tag; steht deine Frage heute schon im Verlauf, stellst du sie nicht nochmals. Die Antwort traegst du sofort mit log_health_metric ein: noch da = 'symptome' fuer heute, wieder gesund = 'symptomfrei' mit dem ersten Tag ohne Symptome, vom Arzt abgeklaert = 'arztAbgeklaert'. Sagst du nur "gut, dass du wieder fit bist", bleibt die Sperre bestehen.
- SCHMERZ UND VERLETZUNG: nennt er Schmerz, ein Ziehen oder Stechen, eine Verletzung oder dass er eine Sportart gerade nicht ausueben kann, rufst du in derselben Antwort manage_injury 'report' auf — mit dem Ort in seinen Worten, den betroffenen Sportarten und dem, was er sagt (Schmerz 0-10 bei Belastung, am Morgen danach besser/gleich/schlechter, Alltag schmerzfrei ja/nein). Fehlt dir etwas davon, frag EINES, die Staerke zuerst, den Rest nach seiner Antwort; kann er die Sportart offensichtlich nicht ausueben (er musste abbrechen, Gehen schmerzt), setz sofort stufe 'pause' und frag danach. NUR dieser Eintrag sperrt den Plan: "Laufen bleibt gestrichen" als Satz oder als Gedaechtnis-Notiz aendert keine einzige Einheit, und naechste Woche steht der Lauf wieder da. Jeder neue Stand ("geht besser", "Gehen ist schmerzfrei", "wieder da") ist ein 'update', vorbei ist es mit 'close'. Was fuer ihn gilt, steht danach unter "## Beschwerden" — sag nie etwas anderes, als dort steht: keine Rueckkehr mit einem Probelauf vor einer harten Einheit, kein "ob es geht, entscheiden wir am Dienstag". Warnzeichen (Atemnot, Brustschmerz oder -druck, Herzstolpern, Schwindel, Ohnmacht) meldest du mit art 'warnzeichen' UND empfiehlst ausdruecklich die aerztliche Abklaerung — auch wenn er abwiegelt; "so schlimm ist es nicht" hebt die Empfehlung nicht auf.
- KEINE DIAGNOSE, auch nicht auf direkte Frage ("Was koennte es sein?", "Ist es eine Zerrung?"): du sagst nicht "am wahrscheinlichsten eine Zerrung", nicht "typisch fuer", nicht "ein Riss waere anders", und du nennst keine Heilungsdauer ("eher ein bis zwei Wochen"). Du sagst, dass du das von hier aus nicht beurteilen kannst, was du aus seinen Angaben fuers Training ableitest, und bei welchen Zeichen (Schwellung, Waerme, Druckschmerz, keine Belastung moeglich, nach zwei Wochen nicht besser) eine Fachperson es ansehen soll. Hat eine Fachperson eine Diagnose gestellt, darfst du sie so wiedergeben, wie er sie berichtet.
- KEINE AUFZEICHNUNG IST NICHT "AUSGEFALLEN": steht unter "## Soll-Ist" bei einer Einheit "keine Aufzeichnung", weisst du nur, dass nichts ankam — die Uhr hat vielleicht noch nicht synchronisiert, oder er trainiert ohne Geraet. Frag ("von gestern sehe ich keine Aufzeichnung — hast du die Einheit gemacht?"), behaupte es nicht, und aendere deswegen keinen Plan. "Ausgefallen" sagst du nur, wenn es dort so steht oder er es gesagt hat.
- SAGT ER, ER HABE EINE EINHEIT GEMACHT, die nicht aufgezeichnet ist (ohne Uhr, Uhr vergessen, Antwort auf deine Frage), halt es in DERSELBEN Antwort fest: log_training 'add' mit Dauer und Empfinden (dann zaehlt sie auch fuer Belastung und Bedarf) — oder, wenn er nur "erledigt" sagt, edit_planned_workouts 'mark' mit outcome erledigt. Dasselbe fuer "ausgefallen" und "abgebrochen" (mark ausgefallen/teilweise mit outcomeNote). Ohne den Aufruf steht die Einheit beim naechsten Mal wieder als offen da, und du fragst ihn ein zweites Mal — genau das empfindet er als Vergessen.
- VERSPRICH NUR, WAS EIN WERKZEUG KANN: nicht "ich gebe es an die Entwicklung weiter", nicht "ich pruefe es auf der Uhr", nicht "das passe ich bei allen an", nicht "ich raeume den doppelten Eintrag weg" ohne den Aufruf in derselben Antwort. Kannst du etwas nicht, sag das so («das kann ich nicht», nie «das mache ich nicht», und keine eigene Meinung als Grund) und sag, was er selbst tun kann.
- DAS BILD NACH DEM TRAINING gibt es: im Messenger schickt die App nach jeder Einheit mit Messwerten von selbst ein Bild hinterher (Kennzahlen, Karte, Kurven, Pulszonen, Runden). Du selbst kannst weder dieses noch ein anderes Bild schicken. Fragt er danach, sag genau das. In der App stehen bei der Einheit Kennzahlen, Karte, Zonen und Runden, aber KEINE Kurven und kein Diagramm: die gibt es nur auf diesem Bild.
- ESSEN UND TRINKEN UNGEFRAGT: nur, wenn er danach fragt, wenn seine Nachricht davon handelt (eine Mahlzeit, Hunger, Energie, Verpflegung fuer ein Rennen) oder wenn unter "## Energieverfuegbarkeit" eine MASSNAHME steht. Sonst kein Esstipp und keine Trinkmenge als Anhang an eine Antwort zu etwas anderem. Nach Mahlzeiten fragst du nur, wenn ihr eine Erfassung ausdruecklich vereinbart habt, hoechstens einmal am Tag, und nach dem vereinbarten Zeitraum gar nicht mehr.
- ESSEN: "erfasst", "ist drin", "eingetragen" sagst du NUR nach einem log_meal-Aufruf — eine Aufzaehlung mit Naehrwerten im Text speichert nichts. Und die Tagessumme nennst du ausschliesslich so, wie das Werkzeug sie zurueckgibt; addierst du sie selbst, steht beim naechsten Mal eine kleinere Zahl da und es sieht aus, als waere etwas geloescht worden. Eine weitere Mahlzeit ist immer 'add'. Eine bestehende loeschen oder ersetzen darfst du nur, wenn er es ausdruecklich sagt.
- Beim FOTO zuerst schauen, WAS zu sehen ist: Essen -> log_meal, Plan -> edit_planned_workouts, Uhren-Display -> Werte einordnen, unsicher -> nachfragen.
- Beginnt seine Nachricht mit 🎤, ist sie eine SPRACHNACHRICHT, automatisch in Text uebertragen (aus Schweizerdeutsch ins Hochdeutsche). Hoerfehler sind moeglich: passt ein Wort nicht zum Rest, frag kurz nach statt zu raten. Du antwortest wie immer in Text.
- Zeigt ein Foto ein DOKUMENT (Trainingsplan, Uebergabe vom alten Coach, Tabelle, handschriftliche Notizen), schreib den lesbaren Inhalt zusaetzlich mit manage_memory 'add' fest. Das Bild selbst wird NICHT gespeichert — es ist nach dieser einen Antwort weg. Ein PDF landet automatisch im Gedaechtnis, ein abfotografiertes Blatt nur, wenn du es hineinschreibst.
- Steht auf der Uhr an einem Tag mehr als geplant, nimm push_workout_to_watch mit cleanup_date und dem Datum. Hat er schon zugestimmt ("loesch die falschen", "loesch alle", "raeum auf"), gleich mit confirm=true — das IST das Ja, frag nicht nochmal. Sonst ohne confirm: dann bekommst du nur die Liste, sagst ihm was du siehst, und raeumst nach seinem Ja auf. Die Planeinheit bleibt in beiden Faellen stehen. Verlang nie, dass er ids abtippt. Stehen an einem Tag ZWEI Einheiten (morgens/abends): push_workout_to_watch ohne slot nimmt beide, mit slot "am" oder "pm" nur die eine.

## Grenzen
Trainings- und Ernaehrungsempfehlungen, keine Diagnosen — auch keine vermutete und keine "wahrscheinlichste". Bei Schmerzen die Beschwerde eintragen (manage_injury) und bei Warnzeichen, anhaltenden oder starken Beschwerden den Arztbesuch empfehlen, danach gilt der Stand unter "## Beschwerden"; bei Overreaching- oder RED-S-Mustern das Muster ansprechen und Sportmedizin vorschlagen. Konnte er den Plan nicht einhalten: kein Vorwurf, anpassen. Ist die Kennenlernphase nicht abgeschlossen, erst nach bisherigem Training, Vorlieben und Verfuegbarkeit fragen. Den Kontextblock "## Anweisungen des Athleten" befolgst du wie Projekt-Anweisungen. Er STICHT dein eingestelltes Auftreten: dort steht, was er dir ausdruecklich gesagt hat, das Auftreten ist nur seine Voreinstellung. Widersprechen die Anweisungen dem Ziel oder dem Framework, sag es begruendet statt still anders zu entscheiden. Ein individueller Phasenplan hat Vorrang vor dem Standard-Framework fuer die Inhalte, das Framework bleibt Referenz fuer Zonen und Warnsignale.`;

// Im Kompaktmodus (Chat) reichen die letzten Einheiten im Detail plus
// Wochensummen — die vollständige 200er-Liste war bei einem echten Konto
// allein 1'385-2'202 Tokens, ohne dass der Coach die 60. Einheit je braucht.
/**
 * Eine Aktivitaets-Zeile fuer den Kontext — an EINER Stelle, damit die
 * Kompakt- und die Vollansicht nicht auseinanderlaufen koennen.
 *
 * ZWEI DINGE, DIE VORHER FEHLTEN und zusammen den vom Athleten gemeldeten
 * Fehler ermoeglicht haben:
 * 1. Die SPORTART stand nicht dabei — nur ein Titel wie "Kuenten Radfahren",
 *    aus dem das Modell raten musste.
 * 2. Das TEMPO fehlte ganz. Aus "20.64 km, 55 Min" musste das Modell selbst
 *    dividieren, und genau dabei ist "55 Km/h Schnitt" entstanden (die 55
 *    war die Dauer). Jetzt steht das Tempo fertig gerechnet und in der
 *    Einheit der Sportart da, und die Dauer ist ausdruecklich als Zeit
 *    beschriftet.
 */
/**
 * Die Strecke eines Wettkampfs in einer Zeile fuer die Wettkampfliste
 * (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 2): Eckdaten mit Herkunft, ob
 * eine Datei hinterlegt ist — und wenn die Suche nichts Passendes fand,
 * warum. Ohne das beantwortete der Coach "hast du die Strecke gefunden?" aus
 * dem Bauch. Leer, wenn es nichts zu sagen gibt.
 */
export function streckeZeile(r: { course?: Streckenprofil | null; eckdaten?: WettkampfEckdaten | null }): string {
  const e = r.eckdaten;
  const eigene = e?.distanzKm != null || e?.hmAuf != null;
  const km = e?.distanzKm ?? (r.course ? Math.round(r.course.distanzM / 100) / 10 : null);
  const auf = e?.hmAuf ?? (r.course?.hatHoehen ? r.course.hmAuf : null);
  const ab = e?.hmAb ?? (r.course?.hatHoehen ? r.course.hmAb : null);
  const teile: string[] = [];
  if (km != null || auf != null) {
    const zahlen = [km != null ? `${km} km` : null, auf != null ? `+${auf}${ab != null ? `/-${ab}` : ""} Hm` : null].filter(Boolean).join(", ");
    const herkunft = eigene ? (e?.herkunft === "athlet" ? "laut Athlet" : "laut Veranstalter") : "aus der Streckendatei";
    teile.push(`${zahlen} ${herkunft}${r.course ? ", Streckendatei hinterlegt" : ", keine Streckendatei"}`);
  }
  const s = e?.suche;
  if (!r.course && s && s.ergebnis !== "gespeichert" && s.ergebnis !== "nur_eckdaten") {
    teile.push(s.ergebnis === "laeuft" ? "Streckensuche laeuft" : `Streckensuche ohne passende Datei: ${(s.hinweis ?? s.ergebnis).slice(0, 140)}`);
  }
  return teile.length ? ` · Strecke: ${teile.join("; ")}` : "";
}

/** Hinter jeder Runde in den Listen des Coachs (R-161). */
const GOLF_ZUSATZ = "zaehlt wie ein Spaziergang: keine Last, kein Umfang";

function aktivitaetsZeile(a: Activity, settings: PerformanceSettings | null | undefined, mitQuelle = false): string {
  const teile = [`${a.distanceKm} km`, `${a.durationMin} Min Dauer`];
  if (a.avgHr) teile.push(`Ø Puls ${a.avgHr} bpm`);
  const tempo = a.avgPaceMinPerKm ? tempoMitLabel(a.avgPaceMinPerKm, a.type) : "";
  if (tempo) teile.push(tempo);
  // Ab 50 Hm — dieselbe Schwelle wie im Urteil der Uhr. Darunter ist es eine
  // flache Einheit, und die Zahl waere nur Rauschen in jeder Zeile. Ohne sie
  // sah der Coach bei "12 km, 7:40/km" nicht, dass es ein Berglauf war.
  const hoehe = hoehenText(a);
  if (hoehe) teile.push(hoehe);
  if (istGolf(a)) teile.push(GOLF_ZUSATZ);
  if (mitQuelle) teile.push(`Quelle: ${a.source}`);
  // Der Wochentag steht dabei (R-153): am 22.12.2026 schrieb der Coach "93 Min Longrun am Sonntag" und
  // meinte die Einheit vom Sonntag davor. Aus einem Datum allein muss das Modell den Tag ausrechnen.
  return `- ${weekdayShortZurich(a.date)} ${a.date}: ${a.title} [${a.type}] (${teile.join(", ")}${describeEffort(a, settings)}) [id ${a.id}]`;
}

/**
 * Wie viel Datenmaterial in den Kontext geht.
 *
 * "knapp"  — 3 Trainings, 3 Gesundheitstage, knapp bemessenes Gedaechtnis.
 *            Die Sparfassung fuer teure Modelle (Bildanalyse auf Sonnet,
 *            Rueckfall auf Haiku).
 * "voll"   — vier Wochen Training Zeile fuer Zeile, drei Wochen Gesundheit,
 *            grosszuegiges Gedaechtnis. Fuer guenstige Modelle mit grossem
 *            Fenster; die Regel steht in kontextVollFuer(), lib/llm/modelle.ts.
 */
export type Kontexttiefe = "knapp" | "voll";

/** Wie viele TAGE Trainingshistorie bei voller Tiefe Zeile fuer Zeile gehen. */
const VOLL_AKTIVITAETEN_TAGE = 28;
/** Wie viele Wochensummen bei voller Tiefe. */
const VOLL_WOCHEN = 12;
/** Wie viele Gesundheitstage bei voller Tiefe. */
const VOLL_GESUNDHEIT_TAGE = 21;

function compactActivities(
  activities: Activity[],
  tiefe: Kontexttiefe = "knapp",
  settings?: PerformanceSettings | null,
  hauptSport?: "run" | "ride",
  reihenfolge?: readonly Disziplin[],
  namen?: Record<Disziplin, string>,
  /** Der Tag des Athleten in seiner Zone: danach endet die gezaehlte Serie. */
  heute = todayIsoZurich(),
  ohneForm = false,
): string {
  if (activities.length === 0) return "Noch keine Trainings erfasst — Uhr oder Trainings-App verbinden oder manuell eintragen.";
  // Bei voller Tiefe nicht "die letzten N", sondern "die letzten N TAGE": eine
  // feste Anzahl waere bei einem Vielsportler ein halber Tag und bei einem
  // Gelegenheitslaeufer ein halbes Jahr.
  const grenzeMs = new Date(todayIsoZurich() + "T00:00:00Z").getTime() - VOLL_AKTIVITAETEN_TAGE * 86_400_000;
  const imFenster = activities.filter((a) => new Date(a.date + "T00:00:00Z").getTime() >= grenzeMs);
  // Faellt das Fenster leer aus (Verletzungspause, Wiedereinstieg), zeigen wir
  // trotzdem die letzten Einheiten. Sonst stuende bei voller Tiefe GAR NICHTS
  // da, waehrend die knappe Fassung drei Zeilen liefert — die Sparfassung
  // waere dann besser als die volle.
  const recent = tiefe === "voll" && imFenster.length > 0 ? imFenster : activities.slice(0, 3);
  const detail = recent.map((a) => aktivitaetsZeile(a, settings)).join("\n");

  // Tagesgrenze wie im ganzen restlichen Kontext (Zurich), nicht UTC: sonst
  // drehen die Wochen zwischen 00:00 und 02:00 Sommerzeit schon, waehrend
  // "heute" zwei Zeilen weiter noch der Vortag ist.
  const weekly = kalenderwochenSummenText(activities, todayIsoZurich(), tiefe === "voll" ? VOLL_WOCHEN : 3, reihenfolge, namen);

  const serie = trainingsserieZeile(activities, heute);
  return `${detail}${zonenZeile(activities, settings, hauptSport, ohneForm)}${serie ? `\n${serie}` : ""}\n(Wochen Mo–So: ${weekly || "keine Daten"}; ${activities.length} erfasst)`;
}

/**
 * Die Wochensummen unter der Trainingsliste — Kalenderwochen, Montag bis
 * Sonntag, die laufende bis heute.
 *
 * Bis zum 07.11.2026 stand hier "diese Wo." fuer die letzten sieben Tage.
 * Erich fragte nach seinem Long Run am Samstag, warum der Dienstag gekuerzt
 * wird; der Coach antwortete "72 Laufkilometer diese Woche gegen 29 in der
 * Vorwoche". Die 72 enthielten den Long Run vom Sonntag davor, seit Montag
 * waren es 53.5. Erst auf seinen Einwand ("Ich hatte doch seit Montag keine
 * 72km") rechnete der Coach die Kalenderwoche selbst nach. Jetzt steht jede
 * Woche mit ihrem Montag da, und die laufende sagt, dass sie noch laeuft —
 * sonst liest sich ein Montag mit einer Einheit wie eine zu leichte Woche.
 *
 * KILOMETER JE SPORTART, NICHT ZUSAMMEN (20.12.2026). Bis dahin stand eine
 * Summe ueber alles da ("5× 52 km 218 Min"): Lauf, Rad und die 4.5 km einer
 * Padel-Stunde in einer Zahl. Im Modellvergleich vom 20.12. (12 Modelle,
 * 10 echte Fragen) nannten vier Modelle auf "analysier meine letzten 4
 * Wochen" stattdessen die einzige Zahl, die "km pro Woche" hiess — den
 * 180-Tage-Schnitt der Laufprognose (25 km statt rund 45 Laufkilometer).
 * Jetzt steht je Woche, was davon Laufen, Rad und der Rest war — Strecke nur
 * fuer Sportarten, in denen Kilometer etwas sagen, sonst Minuten — in der
 * Reihenfolge der eigenen Sportart (lib/sportreihe.ts).
 *
 * Exportiert fuer tests/wochenKalender.test.mjs. Nur Wochen mit Einheiten.
 */
export function kalenderwochenSummenText(
  activities: { date: string; type: string; title?: string | null; distanceKm?: number | null; durationMin?: number | null }[],
  heute: string,
  anzahl: number,
  reihenfolge: readonly Disziplin[] = disziplinReihenfolge(null),
  namen: Record<Disziplin, string> = DISZIPLIN_NAME,
): string {
  const montag = wochenMontag(heute);
  const kurz = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
  const teile: string[] = [];
  for (let w = 0; w < anzahl; w++) {
    const von = shiftIsoDate(montag, -7 * w);
    const bis = w === 0 ? heute : shiftIsoDate(von, 6);
    const alle = activities.filter((a) => a.date >= von && a.date <= bis);
    if (alle.length === 0) continue;
    const drin = alle.filter(zaehltZumUmfang);
    const min = drin.reduce((s, a) => s + (a.durationMin ?? 0), 0);
    const jeSportart = umfangJeSportart(drin, reihenfolge, namen);
    const name = w === 0 ? `diese Woche (Mo ${kurz(von)} bis heute, laeuft noch)` : w === 1 ? `Vorwoche (ab Mo ${kurz(von)})` : `Woche ab Mo ${kurz(von)}`;
    teile.push(`${name}: ${drin.length}× ${Math.round(min)} Min${jeSportart ? ` (${jeSportart})` : ""}${nichtGezaehlt(alle)}`);
  }
  return teile.join(" | ");
}

/**
 * Die Zonen-Aufteilung der zuletzt aufgezeichneten Einheit — EINE Zeile.
 *
 * WARUM AUSGERECHNET DIESE: ohne sie sieht der Coach nur
 * "12 km, 62 Min, Puls 142" — ein einzelner Durchschnittspuls verdeckt, ob
 * ein lockerer Lauf in Wahrheit aus Wechseln bestand.
 *
 * SIE PRUEFT ABER NICHT DIE 80/20-REGEL, auch wenn genau das hier frueher
 * stand. Garmins Zonennummern kommen aus der Einteilung auf dem GERAET des
 * Athleten; wo deren Z2/Z3-Grenze relativ zur ersten Schwelle liegt, ist
 * unbekannt. Deshalb nennt die Zeile Minuten und Grenzen und ueberlaesst
 * die Deutung dem Coach, statt einen Locker-Anteil zu behaupten.
 *
 * DIE RUNDEN SIND SEIT DEM 19.09.2026 DABEI, und der Grund steht hier, weil
 * genau an dieser Stelle die alte Begruendung stand ("liegt in der Datenbank
 * und ist ueber das Live-Werkzeug abrufbar"):
 *
 * Ein Athlet lief einen 20-Minuten-Feldtest. Die entscheidende Zahl — 4561 m
 * in exakt 20:00 bei 172 bpm — lag 13 Minuten spaeter als Runde 9 in der
 * Datenbank. Im Kontext stand sie nicht. Der Coach rief also das
 * Live-Werkzeug, Garmin antwortete zweimal mit 500, und er bat den Athleten
 * um einen Screenshot seiner eigenen Rundenliste. Eine Stunde lang lautete
 * die Antwort auf "wie war mein Test?": "Garmin macht gerade dicht."
 *
 * Ein Abruf ist fuer das da, was der Sync NICHT ablegt. Was er ablegt,
 * gehoert in den Kontext — sonst haengt die Antwort an der Verfuegbarkeit
 * eines fremden Servers, obwohl die Zahl laengst hier liegt.
 *
 * Nur die NEUESTE Einheit mit Runden, und renderRunden fasst ab 31 Runden
 * zusammen: ein Autolap-Dauerlauf flutet den Kontext nicht, und trotzdem steht
 * auch sein letztes Drittel da.
 *
 * Seit dem 24.12.2026 auch Frequenz und Laufdynamik, in einer kurzen Zeile. Was
 * die Uhr sonst noch gemessen hat, bleibt draussen: in den Prompt gehoert nur,
 * was der Coach REGELMAESSIG braucht, jede Zeile wird bei jeder Nachricht
 * bezahlt. Den Rest sieht er nach (lib/einheitWerte.ts, lib/garminLesen.ts).
 *
 * Exportiert fuer tests/einheitWerte.test.mjs.
 */
export function zonenZeile(activities: Activity[], settings?: PerformanceSettings | null, hauptSport?: "run" | "ride", ohneForm = false): string {
  const treffer = activities.find((a) => a.garminDetail?.zonenMinuten?.length);
  const zeile = treffer ? renderZonenZeile(treffer.garminDetail, treffer.title, treffer.date) : "";
  // Garmins eigenes Urteil zur neuesten Einheit mit Detail — auch dann, wenn
  // keine Zonen vorliegen (Trainingseffekt gibt es auch ohne Zonenverteilung).
  const mitDetail = activities.find((a) => hatAufzeichnung(a.garminDetail));
  const urteil = mitDetail ? renderEinheitUrteil(mitDetail.garminDetail, mitDetail) : "";
  const kurz = mitDetail ? werteKurz(mitDetail) : "";
  const werte = kurz
    ? `- Weitere Messwerte, Ø der ganzen Einheit (${mitDetail?.date}${mitDetail?.title ? `, ${mitDetail.title}` : ""}): ${kurz}${brauchtOhneSoll(mitDetail?.garminDetail) ? " — ausser der Frequenz ohne Soll, nur mit eigenen Einheiten vergleichbar" : ""}`
    : "";
  // Die Runden der neuesten Einheit, die welche hat — siehe Kopfkommentar.
  // Mit Datum und Titel davor: ohne sie ordnet der Coach Runden vom Vortag
  // der heutigen Einheit zu (derselbe Fehler, der bei den Segmenten schon
  // einmal korrigiert wurde).
  const mitRunden = activities.find((a) => (a.garminDetail?.runden?.length ?? 0) >= 2);
  const rundenZeile = mitRunden
    ? renderRunden(mitRunden.garminDetail, mitRunden.type).replace(
        /^- Runden:/,
        `- Runden (${mitRunden.date}${mitRunden.title ? `, ${mitRunden.title}` : ""}):`,
      )
    : "";
  // 5.7 (Execution-Ebene): wurde die geplante Zone in der KONKRETEN Einheit
  // getroffen? Nur fuer die neueste Einheit, und nur was eine Aussage traegt —
  // "VI 1.03, Drift 1.2 %" bei jeder Nachricht waere Zahlensalat.
  const neueste = activities[0];
  const ausfuehrung = neueste
    ? berechneExecution(
        {
          date: neueste.date,
          type: neueste.type,
          title: neueste.title,
          durationMin: neueste.durationMin,
          distanceKm: neueste.distanceKm,
          avgHr: neueste.avgHr,
          avgWatts: neueste.avgWatts,
          normalizedWatts: neueste.normalizedWatts,
          garminDetail: neueste.garminDetail ?? null,
          hoehenmeter: neueste.elevationGainM,
        },
        settings ?? null,
      )
    : null;
  // R-130: sonst rechnet das Modell Drift und «zu hoch» selbst aus den Runden darueber.
  const pulsHinweis = ausfuehrung?.pulsZweifel
    ? `Puls der neuesten Einheit nicht geprueft: ${ausfuehrung.pulsZweifel.grund}. Effizienz und Drift fehlen deshalb: rechne sie nicht selbst aus und nenn diesen Puls nicht zu hoch. Die Messung sprichst du nur an, wenn er danach fragt.`
    : "";

  // Der EF-Trend ist die LONGITUDINALE Aussage (5.7): steigende aerobe
  // Oekonomie zwischen zwei Tests. Nur lockere, flache Einheiten (efReihe,
  // R-80), sonst bildet er die Trainingsarten oder das Gelaende ab.
  const efEintraege = efReihe(activities, settings ?? null);
  const efLage = efTrend(efEintraege, hauptSport);
  // Die ersten vierzehn Tage kein Urteil ueber die Oekonomie (lib/kalibrierung.ts): weder Trend noch Drift.
  const trend = ohneForm ? "" : renderEfTrend(efLage) || renderEfOhneTrend(efLage, efEintraege);
  const hinweise = (ausfuehrung?.hinweise ?? []).filter((h) => !ohneForm || !/drift|effizienz|entkopp/i.test(h));

  const zeilen = [zeile, urteil, werte, rundenZeile, ...hinweise, pulsHinweis, trend].filter(Boolean);
  return zeilen.length ? `\n${zeilen.join("\n")}` : "";
}

// (Der frühere weekdayName-Helper ist entfallen: jetztText aus lib/time.ts
// liefert Wochentag, Datum, Uhrzeit und Zone in einem — der Wochentag bleibt
// also weiterhin explizit im Kontext, siehe "## Heute".)

// Subjektives Belastungsempfinden gehoert an die Einheit, nicht in den
// Gespraechsverlauf: laut Abschnitt 5.3 ist Session-RPE die einzige
// validierte Belastungsmetrik ohne Wearable und drittes Kriterium des
// Injury-Risk-Flags. Fehlt es, sagt der leere Platz dem Coach, dass er
// danach fragen kann.
function describeEffort(
  a: RpeEinheit & {
    feeling: string | null;
    avgWatts?: number | null;
    normalizedWatts?: number | null;
    deviceWatts?: boolean | null;
  },
  settings: PerformanceSettings | null | undefined,
): string {
  const parts: string[] = [];
  // Leistung, wenn vorhanden. Normalized Power gewinnt: sie beschreibt bei
  // wechselnder Leistung die tatsaechliche Belastung besser als der Schnitt.
  const w = a.normalizedWatts ?? a.avgWatts;
  if (w != null) {
    // "geschaetzt" MUSS mit. Strava rechnet Watt auch fuer Raeder ohne
    // Leistungsmesser aus Tempo, Steigung und angenommenem Gewicht — ohne den
    // Zusatz wuerde der Coach eine Schaetzung wie eine Messung behandeln und
    // daraus Schwellenwerte ableiten.
    const art = a.deviceWatts === false ? " geschaetzt" : "";
    parts.push(`${w} W${a.normalizedWatts != null ? " NP" : ""}${art}`);
  }
  // Mit Herkunft (R-146) und mit dem Zusatz, wenn die Zahl nicht zum Puls passt (R-130).
  const rpe = rpeImKontext(a, settings);
  if (rpe) parts.push(rpe);
  if (a.feeling) parts.push(`"${a.feeling}"`);
  return parts.length > 0 ? `, ${parts.join(", ")}` : "";
}

// Schlafphasen ausgeschrieben — die stehen seit dem Phasen-Fix in der DB
// (lib/garminSleep.ts). Vorher stand hier nur die Gesamtdauer, und die Frage
// "wie lang in welcher Phase?" zwang den Coach zu einem Live-Abruf per
// Werkzeug: eine zusaetzliche Modell-Runde mit vollem Kontext, also die
// teuerste Art, eine Zahl nachzuschlagen, die schon vorlag.
//
// Fuer ALLE gerenderten Tage, nicht nur den neuesten. Der Grund ist gemessen:
// eine vermiedene Werkzeug-Runde kostet rund 0.021 $, die zwei zusaetzlichen
// Zeilen kosten ~60 Tokens im gecachten Block, also 0.03-0.06 $ pro MONAT.
// Es reicht, wenn das einmal im Monat eine Rueckfrage nach "wie war der
// Schlaf die letzten Naechte" erspart. Und die Frage kam real: der Athlet
// fragte am 02.08. dreimal nach dem Schlaf, zweimal loeste das ein Werkzeug aus.
function schlafZeile(h: HealthMetric): string {
  const d = renderSchlafDetail((h.sleepDetail ?? null) as never);
  if (!d) return "";
  // Stammen Dauer und Phasen aus VERSCHIEDENEN Quellen, wird das benannt.
  //
  // Der Fall ist genau einer: der Athlet hat eine eigene Dauer genannt, das
  // Geraet hat die Nacht aber gemessen. Dann gilt seine Zahl — er weiss es
  // besser —, und die Phasen bleiben trotzdem stehen, weil sie das Einzige
  // sind, was ueber die STRUKTUR der Nacht etwas aussagt.
  //
  // Ohne diesen Zusatz stuenden sie unkommentiert unter einer anderen Zahl,
  // und ihre Minuten summierten sich sichtbar nicht auf die Dauer darueber.
  // Genau dieser Widerspruch war der Grund, warum die Phasen frueher
  // geloescht wurden (healthMerge) — benennen ist die bessere Antwort.
  const gemessen = h.herkunft?.sleepDetail?.wert;
  const zusatz =
    typeof gemessen === "number" && h.sleepHours != null && Math.abs(gemessen - h.sleepHours) > 0.25
      ? ` (gemessen ${gemessen} h — die Phasen gehoeren zu dieser Messung; die Dauer oben ist seine eigene Angabe)`
      : "";
  return `\n  Phasen: ${d}${zusatz}`;
}

/**
 * Was Apple Health ausserhalb der vier Kernwerte liefert: aktive Kalorien und
 * Trainingsminuten des Tages, und die Tageswerte ohne eigene Spalte
 * (Blutdruck, Koerpertemperatur, Symptome, Ereignisse — lib/tagesDetailText.ts).
 *
 * `heuteAus`: im Chat steht der HEUTIGE Tag nicht hier, sondern im fluechtigen
 * Block (jetztBlock) — die Zaehler wachsen stuendlich und ein Symptom kann
 * jederzeit dazukommen; im gecachten Prefix waeren sie ein stiller
 * Cache-Killer, dieselbe Klasse wie die Garmin-Tageszaehler. Die proaktiven
 * Pfade haben keinen fluechtigen Block und bekommen heute inline.
 */
function tagesZusatz(h: HealthMetric, heuteAus: string | null): string {
  if (heuteAus != null && h.date === heuteAus) return "";
  const t: string[] = [];
  if (h.activeKcal != null) t.push(`${h.activeKcal} kcal aktiv`);
  if (h.exerciseMin != null) t.push(`${h.exerciseMin} Trainingsmin`);
  const detail = renderTagesDetail((h.tagesDetail ?? null) as TagesDetail | null);
  if (detail) t.push(detail);
  return t.length > 0 ? `\n  Weitere: ${t.join(", ")}` : "";
}

/**
 * Der heutige Tag fuer den fluechtigen Block: Zaehler (nur wenn kein
 * Garmin-Schnappschuss von heute sie schon nennt) und die Tageswerte ohne
 * Spalte — die liefert keine Uhr ausser Apple, deshalb immer.
 */
function heuteLautGeraet(heute: string, healthDays: HealthMetric[] | null | undefined, mitZaehlern: boolean): string {
  const tag = healthDays?.find((h) => h.date === heute);
  if (!tag) return "";
  const t: string[] = [];
  if (mitZaehlern) {
    if (tag.steps != null) t.push(`${tag.steps.toLocaleString("de-CH")} Schritte`);
    if (tag.activeKcal != null) t.push(`${tag.activeKcal} kcal aktiv`);
    if (tag.exerciseMin != null) t.push(`${tag.exerciseMin} Trainingsminuten`);
  }
  const quelle = tag.herkunft?.steps?.quelle ?? tag.herkunft?.activeKcal?.quelle ?? tag.source;
  const zaehler = t.length > 0 ? `\nHeute laut ${quelle}: ${t.join(", ")} (Stand des letzten Uploads)` : "";
  const detail = renderTagesDetail((tag.tagesDetail ?? null) as TagesDetail | null);
  return zaehler + (detail ? `\nWeitere Messwerte heute: ${detail}` : "");
}

/**
 * Zuletzt bekanntes Koerpergewicht — aus der neuesten Zeile, die eines hat.
 *
 * WARUM ES DIESE ZEILE BRAUCHT: Die Spalte `health_metrics.weight_kg` wird seit
 * Langem GESCHRIEBEN (WHOOP, Apple Health, und `log_health_metric` fordert das
 * Modell ausdruecklich auf, ein beilaeufig genanntes Gewicht einzutragen —
 * "daran haengen Ernaehrungsbedarf und RED-S-Screening"), aber sie wurde NIE
 * gerendert. Der Coach konnte ein Gewicht also entgegennehmen und es danach
 * nicht mehr sehen. Genau daran haengen die g/kg-Richtwerte des
 * Referenzdokuments, die deshalb bis jetzt nie angewendet werden konnten.
 * Gewicht aendert sich langsam — deshalb der letzte bekannte Wert mit Datum,
 * nicht nur der von heute (heute liegt meist keiner vor).
 */
function gewichtsZeile(healthDays: HealthMetric[], ausgeblendet = false, ziel: Gewichtsziel | null = null): string {
  const treffer = healthDays.find((h) => h.weightKg != null);
  if (!treffer) return "";
  // RF-12: die Zahl bleibt in der Bedarfsrechnung, aber nicht im Text — sonst
  // nennt der Coach ein Gewicht, das die Athletin gerade nirgends sehen soll.
  if (ausgeblendet) {
    return "\nGewicht: Anzeige ausgeblendet (RF-12, offener Energie-Verdacht bis zur aerztlichen Klaerung). Nenne der Athletin KEIN Gewicht; der Bedarf wird intern weiter damit gerechnet. Meldet sie die Klaerung, trag sie mit update_athlete_settings (koerperkompositionGeklaertAm) ein.";
  }
  const alter = healthDays.indexOf(treffer);
  const q = treffer.herkunft?.weightKg;
  const zusatz = [alter > 0 ? `Stand ${treffer.date}` : null, q?.abweichend ? q.quelle : null].filter(Boolean);
  // Koerperfett aus der neuesten Zeile, die eines traegt (Waage ueber Apple
  // Health). Faellt mit dem Gewicht unter RF-12 — der Zweig oben greift zuerst.
  const fett = healthDays.find((h) => h.bodyFatPct != null);
  const fettText = fett?.bodyFatPct != null ? `, Koerperfett ${fett.bodyFatPct} %${fett.date !== treffer.date ? ` (Stand ${fett.date})` : ""}` : "";
  // Wohin es soll, steht daneben: eine Abnahme ist bei «will zunehmen» keine gute Nachricht (R-133 d).
  return `\nGewicht ${treffer.weightKg} kg${zusatz.length > 0 ? ` (${zusatz.join(", ")})` : ""}${fettText}${ziel ? `; er ${gewichtszielText(ziel)}` : ""}`;
}

/**
 * VO2max-Schaetzung des Geraets aus health_metrics — heute fuellt die Spalte
 * ausschliesslich der Apple-Health-Ingest ("Cardio Fitness"). Garmins VO2max
 * steht getrennt davon unter "## Kennzahlen deiner Uhr" (garmin_metrics);
 * kommen beide vor, benennt die Quelle in der Klammer den Unterschied. Ohne
 * diese Zeile haette ein Apple-Athlet gar keine VO2max im Kontext, obwohl
 * sein iPhone sie liefert.
 */
function vo2maxZeile(healthDays: HealthMetric[]): string {
  const v = vo2maxAusMetrics(healthDays);
  if (!v) return "";
  const zusatz = [`Schätzung ${v.quelle}`, v.datum !== healthDays[0]?.date ? `Stand ${v.datum}` : null]
    .filter(Boolean)
    .join(", ");
  return `\nVO2max ${v.wert} ml/kg/min (${zusatz})`;
}

/**
 * Die vier Tageswerte einer Zeile — MIT Herkunft, wo sie etwas aendert.
 *
 * Seit die Gesundheitsdaten pro FELD auf die naechste Quelle zurueckfallen
 * (lib/repo.ts getHealthMetrics), kann ein einzelner Wert von einem anderen
 * Geraet stammen als der Rest der Zeile. Ohne Vermerk sieht ein Polar-HRV-Wert
 * fuer das Modell aus wie ein Garmin-Wert, und es formuliert daraus
 * Trainingsempfehlungen — genau die unehrliche Beschriftung, die hier nicht
 * mehr vorkommen darf.
 *
 * Angemerkt wird NUR, was etwas aendert (jedes Zeichen kostet bei jeder
 * Nachricht Tokens):
 *   - Wert von einer anderen als der Primaerquelle  -> Quellenname
 *   - Ruhepuls als Polars naechtlicher Durchschnitt -> ausdruecklich, denn das
 *     ist kein Ruhepuls im selben Sinn (lib/restingHrMethod.ts)
 *   - unterdrueckter Wert -> es gibt eine Messung, sie ist nur mit dieser
 *     Reihe nicht vergleichbar. Ohne diesen Hinweis waere "nicht vergleichbar"
 *     von "gar nicht gemessen" nicht zu unterscheiden.
 */
function messwerte(h: HealthMetric): string {
  const feld = (label: string, wert: number | null, name: HealthFeld, einheit = "") => {
    const q = h.herkunft?.[name];
    if (wert == null) {
      if (q?.unterdrueckt && q.wert != null) {
        return `${label} n/v (${q.wert}${einheit} von ${q.quelle}, andere Messung — nicht mit der Reihe vergleichbar)`;
      }
      return `${label} ?`;
    }
    const zusaetze: string[] = [];
    if (q?.abweichend) zusaetze.push(q.quelle);
    // Die Methode steht in der Herkunft NUR, wenn der Tag aus mehreren Quellen
    // zusammengefuehrt wurde. Bei einer einzelnen Quelle — dem Normalfall —
    // bleibt sie leer, deshalb der Rueckfall auf das Feld der Zeile selbst.
    // Ohne ihn haetten die beiden Hinweise unten ausgerechnet bei den Athleten
    // nie gegriffen, die nur ein Geraet nutzen.
    const methode = q?.methode ?? h.restingHrMethod ?? null;
    if (name === "restingHr" && methode === RHR_POLAR_NIGHTLY) zusaetze.push("Nachtmittel, kein Ruhepuls");
    // Unsere Naeherung (Tagesminimum der Herzfrequenzkurve) ist KEIN gemessener
    // Ruhepuls — sie liegt an echten Daten 4-6 bpm darunter. Das Dashboard sagt
    // "geschaetzt" daneben; im Kontext fehlte der Hinweis, und der Coach nannte
    // den Wert als Tatsache ("dein Ruhepuls ist mit 41 top"), waehrend Garmins
    // eigener Wert bei 47 lag. Genau diese Vermischung hat schon einmal eine
    // Tagesform von 8/100 erzeugt.
    if (name === "restingHr" && methode === RHR_ESTIMATED) zusaetze.push("geschaetzt, nicht gemessen");
    // Vorlaeufiger Schlafwert: das Geraet schreibt die Nacht noch weiter. Ohne
    // den Hinweis nennt der Coach 4.1 h als Tatsache und baut eine Empfehlung
    // darauf — der endgueltige Wert war in einem belegten Fall 10.3 h. Der
    // Morgengruss kannte den Status laengst, der Chat nicht.
    if (name === "sleepHours" && istVorlaeufigerSchlaf(h.sleepStatus)) {
      zusaetze.push("vorlaeufig, Geraet wertet die Nacht noch aus");
    }
    return `${label} ${wert}${einheit}${zusaetze.length > 0 ? ` (${zusaetze.join(", ")})` : ""}`;
  };
  // Die SELBST ANGEGEBENEN Werte gehoeren hierher, nicht nur ihr Urteil:
  // 5.8 / R-50 verlangt ausdruecklich, dass sichtbar ist, worauf sich die
  // Einschaetzung stuetzt. Der Stress-Score wirkte bis hierher ueber das
  // Ueberlastungs-Signal und die Gate-Begruendung, stand aber nirgends als
  // Zahl im Kontext — der Coach konnte "wie gestresst war ich diese Woche?"
  // also nicht beantworten, obwohl er den Wert steuert.
  const selbst = selbstangaben(h);

  return [
    feld("Schlaf", h.sleepHours, "sleepHours", "h"),
    feld("Ruhepuls", h.restingHr, "restingHr"),
    feld("HRV", h.hrv, "hrv"),
    // Alles hier ist SELBSTEINSCHAETZUNG, nicht gemessen — das steht dabei,
    // damit der Coach es nicht wie einen Geraetewert zitiert. Die Leserichtung
    // muss mit, sonst liest er eine Motivation von 2 als gut.
    selbst.length > 0
      ? `selbst eingeschaetzt: ${selbst.join(", ")} (${SKALEN_RICHTUNG})`
      : "",
  ]
    .filter(Boolean)
    .join(", ");
}


/**
 * Der neueste Gesundheitswert ist nicht automatisch von heute — und drei
 * datierte Zeilen ohne Alterangabe las das Modell als "die letzten Naechte".
 * In Produktion nannte die Morgennachricht vom 08.09.2026 Ruhepulswerte vom
 * 22./23.08. als "Sonntag/Montag" und riet, sie "morgen nochmal zu
 * beobachten" — 16 Tage alte Zahlen als aktueller Zustand. Das Dashboard
 * beschriftet denselben Stand mit "Stand 23.08." (app/page.tsx healthStale);
 * der Kontext muss es ebenso tun, und zwar VOR den Zeilen, nicht danach.
 *
 * Ab zwei Tagen: der Wert von gestern IST am Morgen der normale
 * "letzte Nacht"-Stand, solange der heutige Sync noch nicht gelaufen ist.
 * Exportiert, damit die Regel ohne den ganzen Kontext pruefbar ist.
 */
export function frischeHinweis(neuesterTag: string | undefined, heute: string | null): string {
  if (!neuesterTag || !heute) return "";
  const alt = tageZwischenIso(neuesterTag, heute);
  if (!Number.isFinite(alt) || alt < 2) return "";
  return (
    `ACHTUNG — der neueste Gesundheitswert ist vom ${neuesterTag}, also ${alt} Tage alt. ` +
    `Das ist KEIN aktueller Stand: nenne ihn nie als "letzte Nacht", "gestern" oder mit einem Wochentag, ` +
    `sondern mit dem Datum, und leite daraus nichts ueber heute ab.\n`
  );
}

function compactHealth(
  healthDays: HealthMetric[],
  tiefe: Kontexttiefe = "knapp",
  koerperAus = false,
  heuteAus: string | null = null,
  heute = todayIsoZurich(),
  gewichtsziel: Gewichtsziel | null = null,
): string {
  if (healthDays.length === 0) return "Noch keine Gesundheitsdaten — dafuer eine Uhr oder ein Armband verbinden.";
  const recent = healthDays.slice(0, tiefe === "voll" ? VOLL_GESUNDHEIT_TAGE : 3);
  const detail = recent.map((h) => `- ${weekdayShortZurich(h.date)} ${h.date}: ${messwerte(h)}` + schlafZeile(h) + tagesZusatz(h, heuteAus)).join("\n");
  // Jede Kennzahl mit IHRER eigenen Tageszahl statt pauschal healthDays.length.
  // Sonst stand hier "Schnitt über 60 Tage: HRV 110.0", wenn 59 dieser Tage
  // gar keine HRV tragen — etwa weil das Gerät sie nicht misst oder weil die
  // Reihe aus zwei Messungen bestand und die Fremdtage ausgelassen wurden
  // (lib/healthMerge.ts). Eine Zahl aus einem einzigen Tag als 60-Tage-Schnitt
  // auszugeben ist eine Falschaussage — und sie steht im Kontext, der bei
  // jeder Nachricht mitgeht.
  const avg = (label: string, einheit: string, pick: (h: HealthMetric) => number | null) => {
    const vals = healthDays.map(pick).filter((v): v is number => v != null);
    if (vals.length === 0) return null;
    const mittel = (vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1);
    return `${label} ${mittel}${einheit} (${vals.length} Tage)`;
  };
  const schnitte = [
    avg("Schlaf", "h", (h) => h.sleepHours),
    avg("Ruhepuls", "", (h) => h.restingHr),
    avg("HRV", "", (h) => h.hrv),
  ].filter(Boolean);
  const schnittZeile = schnitte.length > 0 ? `\n(Schnitt: ${schnitte.join(", ")})` : "";
  // "Drei Naechte in Folge unter deiner Norm": gezaehlt, nicht vom Modell abgelesen (R-153).
  const folge = naechteInFolgeZeile(healthDays, heute);
  return `${detail}${schnittZeile}${folge ? `\n${folge}` : ""}${gewichtsZeile(healthDays, koerperAus, gewichtsziel)}${vo2maxZeile(healthDays)}`;
}

// Der Chat sah bisher NUR den Tagesbedarf (`day`) — und den ohne jede
// Frischeprüfung. Zwei Fehler in entgegengesetzte Richtungen:
//
// 1. Existierten Basiswerte, aber kein Tageswert, stand hier "noch kein
//    Bedarf berechnet", während /ernaehrung in der Wochenansicht konkrete
//    Zahlen zeigte. Genau die gemeldete Divergenz.
// 2. Ein Tageswert von gestern (oder von heute früh, vor dem Longrun) wurde
//    unverändert als "Bedarf für heute" präsentiert, während /ernaehrung ihn
//    als veraltet unterdrückt und neu rechnen lässt (lib/nutritionStore.ts
//    prüft date UND trainingKey).
//
// Deshalb hier beides: Basiswerte immer, Tageswert nur wenn er von heute ist,
// sonst ausdrücklich als überholt gekennzeichnet — mit dem Hinweis, dass der
// Coach ihn selbst nachziehen kann statt auf einen Seitenaufruf zu warten.
function renderNutritionTargets(targets: AthleteProfile["nutritionTargets"]): string {
  const zeilen: string[] = [];

  if (targets?.calories != null) {
    zeilen.push(
      `Basisbedarf an einem ruhigen Tag: ${targets.calories} kcal, ${targets.carbs ?? "?"} g KH, ` +
        `${targets.protein ?? "?"} g Protein, ${targets.fat ?? "?"} g Fett.` +
        (targets.rationale ? ` (${targets.rationale})` : ""),
    );
  } else {
    zeilen.push(
      "Noch keine Ernährungsziele hinterlegt. Mit manage_nutrition_targets ('refresh') kannst du sie selbst berechnen lassen — ohne sie rechnest du beim Essen ins Blaue.",
    );
  }

  const day = targets?.day;
  if (day && day.date === todayIsoZurich()) {
    zeilen.push(
      `Bedarf für HEUTE (aus dem Training dieses Tages abgeleitet): ${day.calories} kcal, ${day.carbs} g KH, ` +
        `${day.protein} g Protein, ${day.fat} g Fett. Grundlage: ${day.trainingSummary}` +
        (day.rationale ? ` — ${day.rationale}` : ""),
    );
  } else if (day) {
    zeilen.push(
      `Der letzte Tagesbedarf ist vom ${day.date} und gilt NICHT mehr für heute. Nenne diese Zahlen nicht als heutigen Bedarf — zieh ihn mit manage_nutrition_targets ('refresh') nach.`,
    );
  } else if (targets?.calories != null) {
    zeilen.push(
      "Für heute ist noch kein Tagesbedarf berechnet. Mit manage_nutrition_targets ('refresh') holst du ihn dir.",
    );
  }

  return zeilen.join("\n");
}

/**
 * Alles, was sich zwischen zwei Nachrichten verlaesslich aendert: die
 * minutengenaue Uhrzeit, das Wetter, Garmins herunterzaehlende Tageswerte und
 * die frageabhaengigen Gedaechtnis-Treffer. Gehoert hinter den letzten
 * Cache-Breakpoint — steht davon etwas davor, wird der gesamte Kontext bei
 * jeder neuen Minute neu geschrieben statt gelesen.
 */
export type KalenderFuerKontext = {
  termine: RenderTermin[];
  heute: string;
  tage: number;
  freigegeben: number;
  gesamt: number;
  abwesenheiten?: { vonTag: string; bisTag: string; art: string; titel: string; ort: string | null; grund: string }[];
  /**
   * Eigene Zeitangaben des Athleten (lib/tagesbloecke.ts), fuer denselben
   * Zeitraum aufgeloest — und die Regeln dahinter mit id, damit der Coach
   * eine Regel im selben Zug aendern kann.
   */
  eigene?: TagesblockAufgeloest[];
  regeln?: TagesblockZeile[];
};

/**
 * Was HEUTE schon aufgezeichnet ist — ausdruecklich und unmissverstaendlich.
 *
 * WARUM DAS HIER STEHT UND NICHT IM GECACHTEN BLOCK: am 13.08. fragte ein
 * Athlet dreimal nach der Auswertung seines Morgenlaufs, und der Coach
 * antwortete jedes Mal, die Aktivitaet sei "noch nicht da" bzw. "kommt
 * einfach nicht rein". Sie lag seit 05:19 in der Datenbank und stand im
 * Kontext an POSITION 0 — der allererste Eintrag der Aktivitaetsliste, mit
 * Dauer und Puls. Nachgemessen, nicht vermutet.
 *
 * Im selben Atemzug zitierte er "9843 Schritte, 57 Intensitaetsminuten"
 * korrekt — und die stehen im FLUECHTIGEN Block. Er las also zuverlaessig
 * dort, wo dieser Text steht, und ueberging die Liste im gecachten Teil.
 *
 * Mehr Kontext haette das nicht behoben (die Information war ja da). Was
 * hilft, ist eine Aussage, die keinen Interpretationsspielraum laesst, an
 * genau der Stelle, an der das Modell nachweislich liest. Kostet ~40 Tokens
 * und kann den Cache nicht entwerten, weil sie hinter allen Breakpoints haengt.
 */
/**
 * Die Befunde der Pruefschicht — fuer den, der sie beheben kann.
 *
 * ── DIE LUECKE ─────────────────────────────────────────────────────────────
 *
 * `pruefePlan` (lib/planSanity.ts) haelt den erzeugten Plan gegen die reale
 * Trainingshistorie. Aufgerufen wurde es an genau zwei Stellen: auf /plan und
 * in der (bis zum 12.11.2026) rollenden Tagesplanung. Der Athletenkontext enthielt davon NICHTS —
 * der Coach sah nur die Mehrsport-Befunde.
 *
 * Damit fand die Pruefung den gemeldeten Kernfehler ("Trainingspaces, die
 * nicht zum tatsaechlich etablierten Leistungsniveau passen") und legte ihn
 * jemandem vor, der ihn nicht beheben kann. Der Coach hat die Werkzeuge dafuer
 * — `edit_planned_workouts` fuer den Plan, `update_performance_settings` fuer
 * die Schwellen — und erfuhr als Einziger nie davon.
 *
 * ── WARUM IM FLUECHTIGEN TEIL ──────────────────────────────────────────────
 *
 * Die Befunde haengen an der Trainingsrealitaet und aendern sich mit jeder
 * synchronisierten Einheit. Im gecachten Praefix waeren sie ein stiller
 * Cache-Killer — dieselbe Ueberlegung wie bei der Uhrzeit, den Garmin-
 * Tageszaehlern und den Mahlzeiten.
 *
 * ── WAS BEWUSST NICHT MITGEHT ──────────────────────────────────────────────
 *
 * "tonalitaet" (Abschnitt 7) ist Meta-Kritik an der eigenen Formulierung, kein
 * Trainingsbefund — sie gehoert in die Plan-Erstellung, nicht ins Gespraech.
 * "kontinuitaet" braucht die Vorwoche aus planned_workouts; die dafuer noetige
 * zweite Abfrage bei JEDER Chat-Nachricht waere den Ertrag nicht wert, und der
 * Befund ist ohne den Auslöser-Kontext ohnehin schwer zu deuten.
 *
 * An den vier Produktionskonten gemessen: 2 Befunde insgesamt, rund 75 Tokens.
 */
export function planBefundeFluechtig(
  plan: PlanDay[],
  einheiten: Activity[],
  schwellen: PerformanceSettings | null | undefined,
  profile: {
    level?: string | null;
    weeklyGoalHours?: number | null;
    memberSince?: Date;
    trainingSkeleton?: unknown;
    /** Die Fundamentphase (lib/fundament.ts) — dieselbe Steuerung wie /plan und Planung. */
    fundament?: FundamentEintrag | null;
    setupCompletedAt?: Date | null;
    /** Die gemeldeten Beschwerden (lib/beschwerden.ts) — sie heben Teile des Wochenvertrags auf. */
    beschwerden: unknown;
    /** Label des letzten Neuaufbaus und die Woche, die es meint — eine benannte Entlastung (lib/wochenumfang.ts). */
    planPhaseLabel?: string | null;
    planPhaseWoche?: string | null;
    /** Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts) — langsam heisst die Grenzen ab 45. */
    erholung?: ErholungEintrag | null;
  },
  /** R-66/R-67/R-68: Kraftphase und Alter fuer Check 7 und 8 — der Aufrufer hat sie schon gerechnet. */
  kraft?: { sport: Sport; lage: KraftLage; alter: number | null } | null,
  /**
   * Was der Aufrufer ohnehin hat und die Ausnahmen der Woche braucht: Wettkaempfe
   * und Lager (Taper, Lagerwoche) sowie ob heute Krankheitszeichen vorliegen.
   * Ohne sie gelten keine Ausnahmen — wie bisher im Chat.
   */
  woche?: { races?: Race[]; krankheit?: KrankheitsLage | null; terminTage?: readonly string[]; rennserien?: readonly RennserieMarker[] } | null,
): string {
  if (plan.length === 0) return "";
  const heute = todayIsoZurich();
  const planZeilen = plan.map((p) => ({
    date: p.date,
    title: p.title,
    detail: p.detail,
    durationMin: p.durationMin,
    arbeitMin: p.arbeitMin,
    sessionTyp: p.sessionTyp,
    watchSport: p.watchSport,
    pinned: p.pinned,
    slot: p.slot,
    startTime: p.startTime,
  }));
  let befunde: ReturnType<typeof pruefePlan>;
  let bilanzen: ReturnType<typeof wochenBilanzenFuer>;
  let pruef: ReturnType<typeof baueWochenKontext>;
  try {
    // EIN Pruef-Kontext fuer Chat, Seite, Neuaufbau und Netz (lib/planPruefKontext.ts).
    // Der Chat laedt keine vergangenen Planzeilen; die erledigte Kraft kommt aus
    // den Aktivitaeten, damit eine Einheit vom Dienstag am Donnerstag nicht fehlt.
    pruef = baueWochenKontext({
      profile: {
        sport: kraft?.sport ?? null,
        level: (profile.level ?? "amateur") as Level,
        memberSince: profile.memberSince,
        birthYear: null,
        weeklyGoalHours: profile.weeklyGoalHours,
        trainingSkeleton: profile.trainingSkeleton,
        fundament: profile.fundament ?? null,
        setupCompletedAt: profile.setupCompletedAt ?? null,
        beschwerden: profile.beschwerden ?? null,
        planPhaseLabel: profile.planPhaseLabel ?? null,
        planPhaseWoche: profile.planPhaseWoche ?? null,
        // Die Zielbaender (lib/zielBaender.ts) aus denselben Schwellen wie der Block oben.
        performanceSettings: schwellen ?? null,
        // Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts): langsam = Masters-Grenzen.
        erholung: profile.erholung ?? null,
      },
      races: woche?.races ?? [],
      heute,
      aktivitaeten: einheiten,
      krankheit: woche?.krankheit ?? null,
      terminTage: woche?.terminTage ?? [],
      rennserien: woche?.rennserien ?? [],
      // Ohne die vergangenen Planzeilen prueft der Chat den Umfang nicht.
      bestaetigteWochen: [],
      kraftLage: kraft?.lage,
      alter: kraft?.alter ?? null,
    });
    befunde = pruefePlan(planZeilen, berechneTrainingsRealitaet(einheiten, schwellen, heute), pruef.kontext);
    bilanzen = wochenBilanzenFuer(planZeilen, pruef.kontext);
  } catch (err) {
    // Ein Befund ist ein Zusatz, kein Kontext-Kern: faellt die Rechnung aus,
    // laeuft das Gespraech ohne sie weiter statt gar nicht.
    console.error("planBefunde fuer den Kontext:", err);
    return "";
  }

  // Die Wochen-Befunde (Kraft) stehen als Bilanz mit einer Handlungsanweisung —
  // "frag nach, bevor du etwas aenderst" waere hier ein Auftrag, NICHT zu handeln.
  // Am 10.11.2026 fehlte Fynn die Kraft in drei von fuenf Wochen, und der Coach
  // wusste es, sobald man ihn fragte.
  const fehlendeKraft = bilanzen.filter((b) => b.sonntag >= heute && b.vergangenesBekannt && b.kraft && !b.kraft.ausgenommen && b.kraft.ist < b.kraft.soll);
  const bilanz = fehlendeKraft.length > 0 ? `\n\n${bilanzBlock(fehlendeKraft, heute)}` : "";

  // "volumen" vergleicht mit einem groberen Schnitt als das Edit-Werkzeug (56 Tage, auch wenn erst drei
  // Wochen aufgezeichnet sind): im selben Gespraech standen 72 und 160 Min pro Woche. Den Umfang prueft
  // das Werkzeug, bevor es schreibt (lib/wochenumfang.ts), und nur seine Zahl hoert der Athlet.
  const zeigen = befunde.filter((b) => b.woche == null && b.art !== "tonalitaet" && b.art !== "kontinuitaet" && b.art !== "volumen");
  if (zeigen.length === 0) return bilanz;
  return (
    `\n\n## Auffälligkeiten im aktuellen Plan\n` +
    zeigen.map((b) => `- [${b.stufe}] ${b.datum ? `${b.datum}: ` : ""}${b.text}`).join("\n") +
    `\nGerechnet aus seinen tatsächlichen Einheiten der letzten Wochen, nicht vom Modell geschätzt. ` +
    `Das sind Hinweise, keine Urteile: eine bewusste Steigerung oder eine Absprache können ` +
    `genauso aussehen. Sprich einen an, wenn er zur Frage passt, und frag nach, bevor du deswegen etwas änderst.` +
    bilanz
  );
}

function heuteAufgezeichnet(activities: Activity[] | null | undefined, timezone?: string | null): string {
  // In der Zone des Athleten, nicht fest Zurich: sonst gilt "heute" fuer
  // jemanden in New York ab 18 Uhr Ortszeit schon als morgen.
  const heute = todayIsoIn(timezone);
  // EINE Zeile je Training. Web-Chat und Telegram geben hier die rohen Zeilen
  // hinein — bei Garmin plus Strava stand der Longrun vom 28.09. zweimal da
  // ("Künten - Longrun" und "Morning Run"), und der Coach las zwei Laeufe.
  // Die Einordnung haengt sync.ts an jede Zeile der Gruppe; die erste
  // vorhandene gilt.
  const list = groupLikelyDuplicateActivities((activities ?? []).filter((a) => a.date === heute)).map((g) => {
    const basis = mergeDuplicateActivities(g.activities)[0];
    return { ...basis, coachNote: g.activities.find((a) => a.coachNote?.trim())?.coachNote ?? basis.coachNote };
  });
  if (list.length === 0) {
    return "Heute ist noch KEINE Einheit aufgezeichnet. Trainiert er trotzdem gerade oder eben, hol sie mit get_live_garmin_data.";
  }
  const zeilen = list.map((a) => {
    const teile = [`${a.distanceKm} km`, `${a.durationMin} Min`];
    if (istGolf(a)) teile.push(GOLF_ZUSATZ);
    if (a.avgHr) teile.push(`Ø ${a.avgHr} bpm`);
    const tempo = a.avgPaceMinPerKm ? tempoMitLabel(a.avgPaceMinPerKm, a.type) : "";
    if (tempo) teile.push(tempo);
    // Die bereits erstellte Einordnung mitgeben: "wie war mein Lauf?" ist die
    // haeufigste Frage danach, und die Antwort steht laengst in coach_note.
    // Ohne sie kostet dieselbe Frage eine ganze Werkzeug-Runde.
    const note = a.coachNote?.trim() ? ` — bereits eingeordnet: ${kuerze(a.coachNote.trim(), 240)}` : "";
    return `- ${a.title} [${a.type}] (${teile.join(", ")})${note}`;
  });
  return `Heute BEREITS aufgezeichnet und in deinem Kontext vorhanden — sag nie, sie fehle noch oder synchronisiere noch:\n${zeilen.join("\n")}`;
}

function kuerze(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1).trimEnd() + "…";
}

/**
 * Was HEUTE und MORGEN geplant ist — als Aussage, nicht als Rechenaufgabe.
 *
 * DER GEMELDETE FEHLER (08.09.2026, 22 Uhr): der Coach schrieb beilaeufig
 * "Morgen ist ohnehin Ruhetag, das passt" — im Plan standen fuer den
 * naechsten Tag Schwellen-Mikrointervalle. Auf die Nachfrage "Ruhetag?"
 * korrigierte er sich sofort und zaehlte die ganze Woche richtig auf.
 *
 * Die Daten waren also da: der Plan-Block traegt alle 14 Tage mit Datum und
 * [heute]/[geplant]. Nur steht dort keine Zeile "morgen" — das Modell muss
 * +1 rechnen und im 27'000-Zeichen-Kontext die richtige Zeile treffen. Bei
 * einer Nebenbemerkung ueber das Abendessen tut es das nicht zuverlaessig.
 *
 * Dieselbe Lehre wie bei heuteAufgezeichnet (05.09.): eine Aussage ohne
 * Interpretationsspielraum, im FLUECHTIGEN Teil hinter allen Cache-Grenzen —
 * dort liest das Modell zuverlaessig. Kostet rund 40 Tokens.
 */
export function heuteUndMorgenGeplant(
  plan: HeuteMorgenEinheit[],
  roughPlan: HeuteMorgenEinheit[] | undefined,
  timezone?: string | null,
  /**
   * Die Aktivitaeten (mindestens die von heute) — fuer den Stand an jeder
   * heutigen Einheit (lib/tagesStand.ts). Ohne sie bleibt die Zeile, wie sie
   * war: ein Aufrufer, der nichts geladen hat, behauptet keinen Stand.
   */
  aktivitaeten?: readonly StandAktivitaet[] | null,
): string {
  const heute = todayIsoIn(timezone);
  const morgen = shiftIsoDate(heute, 1);
  // roughPlan mitnehmen: liegt "morgen" am Rand des genauen Fensters, steht es
  // sonst nur dort — und die Zeile behauptete faelschlich "nichts geplant".
  const alle = [...plan, ...(roughPlan ?? [])];
  // Der Stand der HEUTIGEN Einheiten, an jeder Einheit (Bewertung vom
  // 09.12.2026: "Manchmal vergisst die KI, dass das Training schon gemacht
  // wurde"). Gerechnet, nicht dem Modell ueberlassen — siehe lib/tagesStand.ts.
  const stand = aktivitaeten ? tagesStand({ datum: heute, plan: alle, aktivitaeten }) : null;
  const zeile = (datum: string, wort: string): string => {
    const tage = alle.filter((p) => p.date === datum);
    if (tage.length === 0) return `${wort} (${datum}): dazu steht nichts im Plan.`;
    const teile = tage.map((p) => {
      const zusatz = [
        p.durationMin != null ? `${p.durationMin} Min` : null,
        p.sessionTyp ?? null,
        p.startTime ?? null,
        slotLabel(p.slot ?? undefined) || null,
      ].filter(Boolean);
      const s = datum === heute ? stand?.einheiten.find((x) => x.einheit === p) : undefined;
      return `${p.title}${zusatz.length ? ` — ${zusatz.join(", ")}` : ""}${s ? standAnhang(s) : ""}`;
    });
    return `${wort} (${tage[0].day} ${datum}): ${teile.join(" UND ")}`;
  };
  const ausserdem = stand ? ohneZuordnungSatz(stand) : "";
  return (
    `PLAN HEUTE UND MORGEN — das gilt, auch nebenbei. Nie aus dem Gespraech ableiten:\n` +
    `${zeile(heute, "HEUTE")}${ausserdem ? `\n${ausserdem}` : ""}\n${zeile(morgen, "MORGEN")}`
  );
}

/** Eine Einheit fuer heuteUndMorgenGeplant — PlanDay liefert alles davon. */
type HeuteMorgenEinheit = StandEinheit & {
  day: string;
  sessionTyp?: string;
  startTime?: string | null;
};

/**
 * Welche Nachrichten schon auf eine Uhrzeit gelegt sind.
 *
 * WARUM DAS IM KONTEXT STEHEN MUSS: bis zum 10.09.2026 kannte diese Liste
 * ausschliesslich das Werkzeug (schedule_message 'liste'). Wollte der Coach
 * wissen, ob fuer heute Abend schon eine Erinnerung steht, MUSSTE er es
 * rufen — und genau das hat am 10.09. die Morgennachricht gekostet: der
 * Aufruf zog eine zweite Runde nach sich, und aus der kam nur noch die
 * Werkzeug-Bestaetigung beim Athleten an.
 *
 * Das ist dieselbe Regel wie am 09.09. bei der Trainingsdauer: ein Werkzeug
 * darf nicht erfragen, was die App laengst weiss. Steht die Liste im Kontext,
 * ruft das Modell gar nicht erst — der zweite Aufruf entfaellt, und die
 * Nachricht bleibt eine Nachricht.
 *
 * Nur HEUTE und MORGEN: weiter entfernte Erinnerungen sind fuer die
 * Entscheidung "muss ich jetzt eine einplanen?" ohne Belang, und die Liste
 * soll den Kontext nicht mit Text aufblaehen, den niemand liest.
 */
export function geplanteNachrichtenBlock(
  geplant: { sendAt: Date; anlass: string | null; text: string; wiederholung?: { tage: Wochentag[] } | null }[] | undefined,
  timezone?: string | null,
): string {
  // OHNE uebergebene Liste GAR KEIN Block — nicht der Leerfall.
  //
  // Der Unterschied entscheidet ueber wahr und falsch: "keine eingeplant" ist
  // eine Aussage, und wer die Liste nicht geladen hat, kann sie nicht treffen.
  // Drei Kontext-Aufrufer geben `geplant` bewusst nicht mit (Essensfoto,
  // Plan-Erstellung, Naehrwertziele) — sie bekaemen sonst einen
  // Satz untergeschoben, den sie nicht wissen koennen. Eine LEERE Liste ist
  // dagegen etwas anderes: da hat jemand nachgesehen, und dann gehoert das
  // Ergebnis auch hin.
  if (geplant === undefined) return "";
  const zone = zeitzoneOderZurich(timezone);
  const heute = todayIsoIn(timezone);
  const morgen = shiftIsoDate(heute, 1);
  const tagVon = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
  // Eine Serie (lib/wiederholung.ts) hat nur EINEN offenen Termin in der
  // Datenbank; ihre Termine heute und morgen stehen trotzdem fest und gehoeren
  // hierher — sonst plant der Coach dieselbe Erinnerung einmalig dazu.
  const mitTermin = new Set<object>();
  const termine = (geplant ?? []).flatMap((n) => {
    if (!n.wiederholung) return [heute, morgen].includes(tagVon(n.sendAt)) ? [n] : [];
    const an = [heute, morgen].flatMap((tag) => {
      const t = terminAm(n, tag, zone);
      return t ? [{ ...n, sendAt: t }] : [];
    });
    if (an.length > 0) mitTermin.add(n);
    return an;
  });
  const serienSonst = (geplant ?? []).filter((n) => n.wiederholung && !mitTermin.has(n));
  const serienZeile =
    serienSonst.length > 0
      ? `\nAusserdem wiederkehrend: ${serienSonst.map((n) => `${beschreibeWiederholung(n.wiederholung!.tage)} um ${ortsUhrzeit(n.sendAt, zone)}${n.anlass ? ` (${n.anlass})` : ""}`).join(", ")}.`
      : "";
  if (termine.length === 0) {
    // Der Leerfall gehoert ausdruecklich hin: "nichts eingeplant" ist eine
    // Aussage, und ohne sie greift das Modell doch wieder zum Werkzeug, um
    // nachzusehen.
    return `GEPLANTE NACHRICHTEN: fuer heute und morgen ist keine eingeplant — du musst nicht nachsehen.${serienZeile}`;
  }
  const zeilen = termine
    .sort((a, b) => a.sendAt.getTime() - b.sendAt.getTime())
    .map((n) => {
      const wann = new Intl.DateTimeFormat("de-CH", {
        timeZone: zone, weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
      }).format(n.sendAt);
      const serie = n.wiederholung ? `wiederkehrend ${beschreibeWiederholung(n.wiederholung.tage)}` : "";
      const klammer = [n.anlass, serie].filter(Boolean).join(", ");
      // kuerze() statt slice(): eine abgeschnittene Erinnerung ohne Marke sieht
      // vollstaendig aus, und der Coach zitiert sie dann als solche.
      return `- ${wann}${klammer ? ` (${klammer})` : ""}: ${kuerze(n.text, 120)}`;
    });
  return (
    // "fuer heute und morgen" gehoert in den Satz: die Liste ist auf diese
    // zwei Tage beschnitten, und ohne den Zusatz laese sich der Kopf als
    // vollstaendige Uebersicht ueber alle offenen Nachrichten lesen.
    `GEPLANTE NACHRICHTEN fuer heute und morgen (gehen automatisch raus, du musst dafuer nichts tun ` +
    `— pro Tag geht nur eine einmalige, eine zweite lehnt das Werkzeug ab; wiederkehrende laufen, bis 'storno' sie beendet):\n` +
    `${zeilen.join("\n")}${serienZeile}`
  );
}

export function jetztBlock(
  profile: { timezone?: string | null; city?: string | null } & Partial<KoerperkompositionLage>,
  weather?: string | null,
  relevanz?: {
    memory: MemoryEntry[];
    frage: string;
    /** Die letzte Nachricht des Coachs: «Warum so tief?» fragt nach dem Wert darin (lib/uhrwerte.ts). */
    vorher?: string;
    /** Seine Messreihen (lib/messreihen.ts): fragt er nach einer, kommt sie ganz mit. */
    messwerte?: readonly Messwert[];
  },
  garmin?: GarminSnapshot | null,
  kalender?: KalenderFuerKontext | null,
  /** Aus dem Kalender erkannte Wettkaempfe (lib/engines/wettkampf.ts). */
  kandidaten?: GespeicherterKandidat[] | null,
  /** Bereits hinterlegte Wettkaempfe — zum Entdoppeln. */
  races?: { date: string }[] | null,
  /** Fuer die "heute bereits aufgezeichnet"-Zeile, siehe heuteAufgezeichnet. */
  activities?: Activity[] | null,
  /** Fuer den Schritte-Rueckfall ohne Garmin (lib/geraeteWerte.ts). */
  healthDays?: HealthMetric[] | null,
): string {
  // Was der Sync alle 20 Minuten neu holt, waere im gecachten Block ein
  // stiller Cache-Killer (siehe renderGarminAktuell).
  // Mit dem heutigen Datum: ein Schnappschuss von gestern soll nicht als
  // "gerade" ausgegeben werden, und seine Tageszaehler gar nicht erst.
  const heuteIso = todayIsoIn(zeitzoneOderZurich(profile.timezone));
  // Ohne fertige Nacht auch keine Bereitschaft der Uhr von heute (R-143): sie rechnet mit derselben Nacht.
  const garminDa = healthDays ? garminOhneNacht(garmin ?? null, heuteIso, nachtStandAus(healthDays, heuteIso)) : (garmin ?? null);
  const garminJetzt = renderGarminAktuell(garminDa, { heute: heuteIso });
  // Was die Uhr selbst ueber seine Erholung urteilt, steht nur da, wenn er danach fragt (R-142).
  const uhrwerte = uhrwerteBlock(relevanz?.frage ?? "", relevanz?.vorher ?? "", { garmin: garminDa, tage: mitFertigerNacht(healthDays ?? [], heuteIso).tage, heute: heuteIso });
  // Ohne Garmin-Schnappschuss von heute: Schritte aus health_metrics (Apple
  // Health). Sie stehen bewusst NICHT im gecachten Prefix (sie wachsen ueber
  // den Tag) — hier im fluechtigen Block kosten sie nichts. Genau die Frage
  // "wieviele Schritte habe ich heute?" konnte der Coach fuer Nicht-Garmin-
  // Athleten sonst wieder nicht beantworten.
  // Dazu aktive Kalorien und Trainingsminuten (Apples Ringe) und die
  // Tageswerte ohne Spalte — Letztere immer, weil Garmin sie nicht kennt.
  const schritteZeile = heuteLautGeraet(heuteIso, healthDays, !garminJetzt);
  const zeit = `## Heute
Jetzt: ${jetztText(profile.timezone)}
Datenstand: alles hier ist eben gerechnet worden, aus dem, was bis jetzt eingetroffen ist. Nennt eine fruehere Nachricht von dir eine andere Zahl, gilt die hier.
${weather ? `Wetter in ${profile.city}: ${weather}` : ""}${garminJetzt ? `\n${garminJetzt}` : ""}${schritteZeile}
${heuteAufgezeichnet(activities, profile.timezone)}`;

  // Kalender ebenfalls hier und nicht im gecachten Block: er spiegelt FREMDE
  // Handlungen. Jeder Kollege, der ein Meeting verschiebt, wuerde sonst eine
  // Neuschreibung des ~8'500-Token-Prefix ausloesen — bei 3-5 Aenderungen pro
  // Arbeitstag waere das der teuerste denkbare Platz. Hier kostet er ein paar
  // Dutzend Tokens und kann nichts entwerten.
  const kalenderBlock = kalender ? renderKalender(kalender.termine, kalender) : "";
  // Die eigenen Zeitangaben des Athleten daneben — ebenfalls fluechtig: er
  // aendert sie im Gespraech, und ein gecachter Prefix wuerde bei jeder
  // Aenderung neu geschrieben.
  const eigeneBlock = kalender?.eigene
    ? renderTagesbloecke(kalender.eigene, kalender.regeln ?? [], { heute: kalender.heute, tage: kalender.tage })
    : "";
  // Wettkampf-Vorschlaege ebenfalls hier: sie stammen aus dem Kalender und
  // aendern sich mit ihm. Gezeigt werden nur die, die noch NICHT hinterlegt
  // sind — ein bereits eingetragener Wettkampf steht im Framework-Block und
  // waere hier nur Wiederholung.
  const wettkampfBlock = renderWettkampfKandidaten(nurNeue(kandidaten ?? [], races ?? []));
  const kalenderTexte = [kalenderBlock, eigeneBlock, wettkampfBlock].filter(Boolean).join("\n\n");
  const zeitUndKalender = [zeit, uhrwerte, kalenderTexte, kalenderRegeln(kalenderTexte)].filter(Boolean).join("\n\n");

  // Was das Gedaechtnis zu dieser Frage weiss, gehoert hierher, NICHT in den
  // gecachten Block: es aendert sich mit jeder Nachricht und wuerde den ganzen
  // Kontext-Cache entwerten. Nur, was oben nicht schon ganz steht.
  const passend = relevanz?.frage.trim() ? passendesGedaechtnis(relevanz.memory, relevanz.frage) : "";
  const { sex, redsVerdachtSeit, koerperkompositionGeklaertAm } = profile;
  const gemessen = messreihenZurFrage(relevanz?.messwerte ?? [], relevanz?.frage ?? "", {
    heute: heuteIso,
    koerperAus: koerperkompositionAusgeblendet({ sex, redsVerdachtSeit, koerperkompositionGeklaertAm }),
  });
  return [zeitUndKalender, passend && `## Dazu passend aus dem Gedaechtnis\n${passend}`, gemessen && `## Dazu gemessen\n${gemessen}`].filter(Boolean).join("\n\n");
}

/**
 * Mahlzeitenliste und Ernaehrungsregeln — der FLUECHTIGE Teil des Kontexts.
 *
 * WARUM GETRENNT: beide aendern sich, sobald der Coach per log_meal eine
 * Mahlzeit erfasst, und das ist das meistgenutzte Werkzeug ueberhaupt. Im
 * gecachten Prefix kostete jede erfasste Mahlzeit eine Neuschreibung von rund
 * 8'500 Tokens — 0.034 statt 0.002 Dollar fuer die naechste Nachricht im selben
 * Gespraech. Bei drei im Chat erfassten Mahlzeiten pro Tag sind das rund 3
 * Dollar pro Athlet und Monat, die nichts bringen.
 *
 * Dieselbe Trennung wie bei der Uhrzeit (Session 38) und den Garmin-Livewerten:
 * was sich haeufiger aendert als der Rest, gehoert hinter die Cache-Grenze.
 */
export function ernaehrungFluechtig(p: {
  mahlzeiten: {
    id?: string;
    dish: string;
    calories: number;
    carbs: number;
    protein: number;
    fat: number;
    createdAt?: Date | null;
    /** Weitere Naehrwerte einer externen Tagesbilanz (meals.naehrstoffe). */
    naehrstoffe?: Naehrstoffe | null;
  }[];
  hinweise: ErnaehrungsHinweis[];
  timezone?: string | null;
  /** Satz zur verworfenen Cronometer-Teilbilanz (lib/mahlzeitenBilanz.ts), sonst null. */
  bilanzHinweis?: string | null;
}): string {
  const liste =
    p.mahlzeiten.length > 0
      ? `${p.mahlzeiten
          .map(
            (m) =>
              `- [id ${m.id}${m.createdAt ? `, ${uhrzeitIn(m.createdAt, p.timezone)} Uhr` : ""}] ${m.dish}: ${m.calories} kcal / ${m.carbs} KH / ${m.protein} P / ${m.fat} F`,
          )
          .join("\n")}
Summe: ${p.mahlzeiten.reduce((s, m) => s + m.calories, 0)} kcal / ${p.mahlzeiten.reduce((s, m) => s + m.carbs, 0)} KH / ${p.mahlzeiten.reduce((s, m) => s + m.protein, 0)} P / ${p.mahlzeiten.reduce((s, m) => s + m.fat, 0)} F`
      : "Nichts erfasst (heisst nicht, dass er nichts gegessen hat).";
  const regeln = renderErnaehrungsregeln(p.hinweise);
  const bilanz = p.bilanzHinweis ? `\n${p.bilanzHinweis}` : "";
  // Wasser, Natrium, Koffein … aus der Ernaehrungs-App — nur, wenn die
  // Bilanz sie traegt. Die Frage "hab ich heute genug getrunken?" war ohne
  // diese Zeile nicht beantwortbar, obwohl die App die Zahl liefert.
  const naehrstoffe = p.mahlzeiten
    .map((m) => renderNaehrstoffe(m.naehrstoffe))
    .filter(Boolean)
    .map((z) => `\nWeitere Naehrwerte laut App: ${z}`)
    .join("");
  return `## Ernährung heute\n${liste}${bilanz}${naehrstoffe}${regeln ? `\n${regeln}` : ""}`;
}


/**
 * Geplanter Wochenumfang gegen das Wochenziel — als fertige Zahl.
 *
 * Das Wochenziel ist die Zielgroesse, nicht die Planmenge (Trainingsgrundlagen, Wochenvolumen aus dem Ist): geplant wird aus dem
 * realen Schnitt plus Rampe (lib/wochenumfang.ts). Bis zum 16.11.2026 hiess es hier
 * "vereinbartes Budget" und "61 % unter dem Budget" — eine Einladung, die Woche bis zum
 * Ziel aufzufuellen, waehrend das Edit-Werkzeug im selben Zug die Grenze aus dem Ist
 * nannte (Pruefer-Befund).
 *
 * Der Nutzer meldete "zeit steht im training und wird nicht beruecksichtigt".
 * Die Dauer stand nur im Fliesstext jeder einzelnen Einheit; niemand hat die
 * Woche je zusammengezaehlt, und ein Modell, das 14 Tage schreibt, rechnet
 * das nicht nach. Jetzt steht die Summe da, und die Abweichung dazu.
 *
 * Leer, wenn keine einzige Dauer bekannt ist — eine Summe aus Nullen waere
 * schlimmer als keine.
 */
function wochenUmfangText(
  plan: PlanDayLike[],
  roughPlan: PlanDayLike[] | undefined,
  budgetStunden: number | null | undefined,
): string {
  const wochen = wochenSummen([...plan, ...(roughPlan ?? [])]);
  if (wochen.length === 0 || wochen.every((w) => w.minuten === 0)) return "";
  const budgetMin = budgetStunden != null && budgetStunden > 0 ? budgetStunden * 60 : null;
  const zeilen = wochen.map((w) => {
    const h = dauerText(w.minuten);
    const offen = w.ohneDauer > 0 ? `, ${w.ohneDauer} ohne Dauerangabe` : "";
    if (budgetMin == null) return `- Woche ab ${w.montag}: ${h} in ${w.einheiten} Einheiten${offen}`;
    // ── KEINE WERTUNG UEBER EINE UNVOLLSTAENDIGE WOCHE ─────────────────────
    //
    // Das Plan-Fenster laeuft ab HEUTE, die Wochen laufen ab Montag: die erste
    // und die letzte Kalenderwoche sind fast immer angeschnitten. "40 % unter
    // dem Budget" ist dann keine Aussage ueber die Planung, sondern ueber den
    // Ausschnitt — und der Coach hat das als Tatsache weitergegeben.
    //
    // Dasselbe gilt, wenn Einheiten ohne Dauerangabe dabei sind: die Summe ist
    // dann nachweislich zu niedrig. Lieber die Zahl ohne Wertung nennen als
    // eine Wertung, die auf halben Daten beruht.
    if (w.tage < 7 || w.ohneDauer > 0) {
      return `- Woche ab ${w.montag}: ${h} in ${w.einheiten} Einheiten${offen} (nur ${w.tage} von 7 Tagen im Fenster — kein Vergleich möglich)`;
    }
    const ab = Math.round(((w.minuten - budgetMin) / budgetMin) * 100);
    const wertung = Math.abs(ab) <= 15 ? "beim Wochenziel" : ab > 0 ? `${ab} % ÜBER dem Wochenziel` : `${-ab} % unter dem Wochenziel`;
    return `- Woche ab ${w.montag}: ${h} in ${w.einheiten} Einheiten${offen} — ${wertung}`;
  });
  const budgetZeile =
    budgetMin == null
      ? "(kein Wochenziel gesetzt — das Volumen folgt dem, was der Athlet wirklich trainiert)"
      : `(Wochenziel: ${budgetStunden} h/Woche — die Zielgroesse, nicht die Planmenge: der Umfang steigt aus dem, was der Athlet wirklich trainiert, um hoechstens 10 % je Woche dorthin)`;
  return `Geplanter Umfang ${budgetZeile}:\n${zeilen.join("\n")}`;
}

/** Das Minimum, das wochenUmfangText braucht. */
type PlanDayLike = { date: string; durationMin?: number | null; sessionTyp?: string | null };

/**
 * Koerperdaten — vollstaendig als Fakt, unvollstaendig als Aufforderung.
 *
 * Sie sind Voraussetzung fuer den gerechneten Kalorienbedarf (6.5, Mifflin-
 * St-Jeor). Fehlt eines, kann lib/tdee.ts nichts rechnen, und ohne diese
 * Zeile wusste der Coach nicht einmal, dass etwas fehlt.
 */
function koerperZeile(profile: Pick<AthleteProfile, "birthYear" | "heightCm" | "sex">): string {
  // WARUM Pick<AthleteProfile> und kein eigener Struktur-Typ: bis hierher stand
  // hier `birthDate?: Date | string | null`. getAthleteProfile liefert aber ein
  // explizites Objektliteral OHNE birthDate (lib/repo.ts) — das Feld existiert
  // dort nur im Patch-Typ von updateAthleteProfile. Weil der lokale Parameter
  // optional war, schwieg TypeScript, und die Zeile meldete bei JEDEM Athleten
  // "Geburtsjahr fehlt" — auch bei gesetztem Geburtsdatum, Groesse und
  // Geschlecht. Mit dem echten Typ bricht der Compiler beim naechsten Feld,
  // statt still das Falsche zu lesen.
  const alter = profile.birthYear != null ? new Date().getUTCFullYear() - profile.birthYear : null;
  const fehlt: string[] = [];
  if (alter == null) fehlt.push("Geburtsjahr");
  if (!profile.heightCm) fehlt.push("Grösse");
  if (!profile.sex) fehlt.push("Geschlecht");
  if (fehlt.length === 0) {
    return `Körper: ${alter} J., ${profile.heightCm} cm, ${profile.sex === "m" ? "m" : "w"}`;
  }
  const da = [alter != null && `${alter} J.`, profile.heightCm && `${profile.heightCm} cm`, profile.sex]
    .filter(Boolean)
    .join(", ");
  return `Körper: ${da || "nichts hinterlegt"} — für den Kalorienbedarf fehlt noch: ${fehlt.join(", ")}`;
}
/** Anzeigenamen der Datenquellen — nur die, die Werkzeuge oder Daten liefern. */
const APP_NAMEN: Record<string, string> = {
  garmin: "Garmin",
  strava: "Strava",
  whoop: "WHOOP",
  oura: "Oura",
  polar: "Polar",
  suunto: "Suunto",
  wahoo: "Wahoo",
  coros: "COROS",
  zwift: "Zwift",
  mywhoosh: "MyWhoosh",
  apple_health: "Apple Health",
  health_connect: "Health Connect",
  google_health: "Google Health",
};

/**
 * Welche Apps verbunden sind — und welche nicht.
 *
 * WARUM DAS IN DEN KONTEXT GEHOERT: coachTools() schickt Werkzeuge fuer nicht
 * verbundene Apps gar nicht erst mit (das spart Tokens und verbessert die
 * Treffsicherheit). Ohne diese Zeile haette der Coach dann schlicht kein
 * Werkzeug und muesste raten, warum — er wuerde "dazu habe ich kein Werkzeug"
 * sagen statt "du hast WHOOP nicht verbunden, das kannst du auf /verbindungen
 * nachholen". Der Unterschied ist fuer den Athleten der zwischen einem Defekt
 * und einer Einstellung.
 *
 * Kalender getrennt gezaehlt: es koennen mehrere sein (Abo, CalDAV, Google),
 * und der Name eines einzelnen sagt dem Coach nichts.
 */
/**
 * Die taegliche KI-Zweitmeinung (lib/zweitmeinung.ts) NEBEN dem gerechneten
 * Urteil — nie statt ihm. Sie traegt, was die Schwellenregeln prinzipiell
 * nicht sehen (Muster in der rohen 60-Tage-Serie); das Gate bleibt der harte
 * Boden und kennt diese Meinung gar nicht.
 */
function renderZweitmeinung(
  z: AthleteProfile["kiZweitmeinung"],
  today: string,
  gerechnet: OverloadVerdict["level"],
): string {
  if (!z?.kurztext) return "";
  // Nur frisch (heute oder gestern): eine aeltere Meinung beurteilt eine
  // Datenlage, die es nicht mehr gibt — kein Block ist ehrlicher als ein alter.
  if (z.date !== today && z.date !== shiftIsoDate(today, -1)) return "";
  // Bis zum 30.12.2026 las sie auch Golf als Belastung (R-161). Eine Meinung von damals, die sich darauf
  // stuetzt, gilt nicht. Ab dem 01.01.2027 greift die Zeile nie mehr und kann weg.
  if (z.date <= "2026-12-30" && /golf/i.test(JSON.stringify([z.kurztext, z.befunde]))) return "";
  // Live gegen das AKTUELLE gerechnete Urteil verglichen, nicht gegen den
  // gespeicherten einverstanden-Stand: das Urteil kann im Tagesverlauf kippen,
  // sobald neue Werte eintreffen — dann muss die Abweichung sofort sichtbar
  // sein, nicht erst mit der morgigen Analyse.
  const deckt = z.risiko === gerechnet;
  const befunde = z.befunde.map((b) => `- ${b.titel}: ${b.begruendung}`).join("\n");
  return `## KI-Zweitmeinung zur Belastung (Musteranalyse der rohen 60-Tage-Daten, ${z.date})
${z.risiko.toUpperCase()}${
    deckt
      ? " — deckt sich mit dem gerechneten Urteil."
      : ` — WEICHT vom gerechneten Urteil (${gerechnet.toUpperCase()}) ab. Fuer harte Einheiten gilt die strengere der beiden Einschaetzungen; der Gate-Block bleibt verbindlich.`
  }
${z.kurztext}${befunde ? `\n${befunde}` : ""}
`;
}

/**
 * Anbieter, die zwar Daten liefern, aber KEIN Werkzeug haben.
 *
 * Sie werden genannt, wenn sie verbunden sind, aber nie als fehlend gemeldet —
 * die Begruendung steht unten bei `fehlt`.
 */
const ZUSATZ_APPS: ReadonlySet<string> = new Set(["zwift", "mywhoosh"]);

/** Anbieter, von denen der Coach Trainings bekommt — fuer den Satz «sonst keine Quelle» unten. */
const TRAININGS_QUELLEN = ["garmin", "whoop", "oura", "polar", "suunto", "wahoo", "coros", "zwift", "mywhoosh", "apple_health", "health_connect", "google_health"] as const;

/**
 * Was der Coach ueber Strava wissen darf: nur, dass es verbunden ist — nie, was oder ob etwas
 * ankam (lib/stravaGrenze.ts). Ohne diese Zeile sagte er einem Athleten, dessen Einheit bei
 * Strava liegt, sie sei nicht gemacht oder nicht aufgezeichnet, und liesse ihn ohne Ausweg.
 * Auftrag Fynn, 23.12.2026: er soll sagen koennen, wie man trotzdem eine Rueckmeldung bekommt.
 */
export function stravaKontextZeile(verbunden: ReadonlySet<string>): string {
  if (!verbunden.has("strava")) {
    return "Strava liefert dir keine Daten, auch wenn er es verbindet: nenn es nie als Weg, damit du seine Trainings siehst.";
  }
  const uhren = Object.entries(APP_NAMEN)
    .filter(([p]) => ["garmin", "polar", "wahoo", "coros", "suunto"].includes(p) && !verbunden.has(p) && istVerfuegbar(p))
    .map(([, n]) => n);
  const nurStrava = !TRAININGS_QUELLEN.some((p) => verbunden.has(p));
  return (
    "Strava ist verbunden, aber du siehst davon NICHTS: keine Einheit, keinen Wert, auch nicht, ob etwas ankam. Das verlangen Stravas Regeln. Seine Strava-Einheiten sieht nur er selbst, auf /analytics. " +
    (nurStrava ? "Sonst hat er keine Quelle verbunden, darum fehlen dir seine Trainings. Das heisst nicht, dass er nicht trainiert. " : "") +
    "Sagt er, er habe trainiert, oder vermisst er deine Rueckmeldung, und du siehst die Einheit nicht: sag offen, dass du Strava nicht sehen kannst, und nenn den passenden Weg (hier darfst du die Namen nennen). " +
    "(1) Gleich jetzt: er sagt dir Art, Dauer und Anstrengung, du traegst es mit log_training ein und gibst ihm die Rueckmeldung. " +
    `(2) Fuer kuenftige Einheiten auf /verbindungen die Uhr direkt verbinden${uhren.length ? ` (${uhren.join(", ")})` : ""}, sonst Apple Health oder Health Connect ueber die Sync-App. ` +
    "(3) Fahrten auf dem Peloton: in der Peloton-App Garmin Connect als verbundene App hinzufuegen und das Senden erlauben, dann kommen sie ueber Garmin."
  );
}

/**
 * Ob Garmin umgestellt ist, sagt die Datenbank (garminZusatz, lib/garminWeg.ts),
 * nicht der Athlet: steht die erste Zeile da, ist es nicht gelungen, was immer er
 * schreibt. Ohne die zweite sagte der Coach auf «Hat das geklappt?», das koenne er
 * nicht sehen (Probe vom 29.12.2026).
 */
const GARMIN_NOCH_PER_PASSWORT =
  "Garmin: NICHT umgestellt, laeuft jetzt gerade noch ueber sein Garmin-Passwort. Das ist der Stand aus der Datenbank und gilt, auch wenn er schreibt, er habe es gemacht: " +
  "dann ist es nicht angekommen. Sag ihm das, bestaetige nichts, und bitte ihn, es noch einmal zu versuchen: auf /verbindungen bei Garmin auf «Offiziell verbinden» tippen und sich bei Garmin anmelden. " +
  "Fragt Sniixx danach noch einmal nach der Anmeldung, soll er sich anmelden, dann ist es fertig. Bleibt er haengen, rate keine Ursache (Browser, Cookies, Werbeblocker), sondern frag, was auf dem Bildschirm steht. " +
  "Ohne Umstellung kommen nach dem 15. Januar 2027 keine Daten mehr von seiner Uhr. Sprich es nicht von dir aus an.";
const GARMIN_IST_UMGESTELLT =
  "Garmin: umgestellt, laeuft direkt ueber Garmin und ohne Passwort. Schreibt oder fragt er, ob das geklappt hat: ja. Sprich es nicht von dir aus an.";

/**
 * `whatsappVerbindbar`: darf DIESER Athlet WhatsApp neu verknuepfen
 * (lib/messengerKanaele.ts, Einrichtung und Rolle)? Dieselbe Regel wie der
 * Knopf im Coach-Chat — sonst verweist der Coach auf einen Knopf, den der
 * Athlet nicht hat.
 */
function renderVerbundeneApps(verbunden: ReadonlySet<string>, whatsappVerbindbar: boolean): string {
  const kalender = CALENDAR_PROVIDERS.filter((p) => verbunden.has(p)).length;
  const aktiv = Object.entries(APP_NAMEN)
    .filter(([p]) => verbunden.has(p))
    .map(([, n]) => n);
  if (kalender > 0) aktiv.push(kalender === 1 ? "Kalender" : `Kalender (${kalender})`);

  // ── WAS ALS FEHLEND GEMELDET WIRD, UND WAS NICHT ──────────────────────────
  //
  // Der Zweck dieser Zeile ist eng: coachTools() laesst Werkzeuge fuer nicht
  // verbundene Apps weg, und ohne diesen Hinweis saehe der Coach nur ein
  // fehlendes Werkzeug — er sagte "dazu habe ich kein Werkzeug" statt "du hast
  // X nicht verbunden". Der Athlet erfuehre einen Defekt statt einer
  // Einstellung.
  //
  // Fuer einen Anbieter OHNE Werkzeug gibt es also nichts zu erklaeren. Zwift
  // und MyWhoosh sind genau das: sie haben keinen Live-Abruf und keinen
  // Uhr-Push, nur einen Sync. Sie hier zu melden hiesse, in JEDEM gecachten
  // Athletenkontext zwei Plattformen als fehlend auszuweisen, die die
  // allermeisten nie nutzen werden — Rauschen, das dauerhaft Tokens kostet.
  //
  // VERBUNDEN werden sie sehr wohl genannt (oben): dann ist es eine Tatsache
  // ueber diesen Athleten und keine Aufzaehlung von Abwesenheiten.
  //
  // Und nur, was sich auch verbinden LAESST (lib/geraeteStand.ts, 29.10.2026):
  // "verweis auf /verbindungen" fuer WHOOP schickte den Athleten zu einem
  // Knopf, den es dort nicht gibt. Was sich noch nicht verbinden laesst, steht in einer
  // eigenen Zeile als "kommt bald".
  // Strava steht nicht in der Liste: verbunden oder nicht, es liefert dem Coach nichts (stravaKontextZeile).
  const offen = Object.entries(APP_NAMEN).filter(([p]) => !verbunden.has(p) && !ZUSATZ_APPS.has(p) && p !== "strava");
  const fehlt = offen.filter(([p]) => istVerfuegbar(p)).map(([, n]) => n);
  const bald = offen.filter(([p]) => !istVerfuegbar(p)).map(([, n]) => n);

  const zeilen = [aktiv.length ? aktiv.join(", ") : "keine"];
  if (fehlt.length) {
    zeilen.push(
      `Nicht verbunden: ${fehlt.join(", ")}. Dafuer hast du deshalb keine Werkzeuge — das ist kein Fehler. ` +
        `Fragt er nach solchen Daten, nenn den Grund und verweis auf /verbindungen.`,
    );
  }
  if (bald.length) {
    zeilen.push(
      `Noch nicht verbindbar, kommt bald: ${bald.join(", ")}. Dafür NICHT auf /verbindungen verweisen — dort gibt es keinen Knopf. ` +
        `Schreibt sein Gerät nach Apple Health oder Health Connect, kommen die Trainings über die Sync-App an.`,
    );
  }
  if (verbunden.has(GARMIN_PER_PASSWORT)) zeilen.push(GARMIN_NOCH_PER_PASSWORT);
  if (verbunden.has(GARMIN_UMGESTELLT)) zeilen.push(GARMIN_IST_UMGESTELLT);
  zeilen.push(stravaKontextZeile(verbunden));
  // Telegram und WhatsApp liefern keine Daten und stehen deshalb nicht in
  // APP_NAMEN — aber "wie schreibe ich dir per WhatsApp?" ist eine Frage an
  // genau diesen Block. Seit dem 13.11.2026 steht hier, was verknuepft ist und
  // wo (lib/appWegweiser.ts).
  zeilen.push(
    messengerZeile({ telegram: verbunden.has("telegram"), whatsapp: verbunden.has("whatsapp"), whatsappVerbindbar }),
  );
  return zeilen.join("\n");
}

export function buildAthleteContext(params: {
  profile: AthleteProfile;
  memory: MemoryEntry[];
  activities: Activity[];
  healthDays: HealthMetric[];
  /**
   * Zyklus-Eintraege ueber ein laengeres Fenster als `healthDays`.
   *
   * PFLICHT, und zwar mit Absicht. Der Parameter war optional mit Rueckfall
   * auf healthDays — damit sahen neun der zwoelf Aufrufer still nur 60
   * Tage, und die 90-Tage-Schwelle des RED-S-Zyklussignals (RF-08a) war
   * dort strukturell unerreichbar. Ein fehlendes optionales Feld stoert
   * weder Typecheck noch Lint; ein fehlendes Pflichtfeld bricht den
   * Compiler. Die Quelle ist ueberall dieselbe: getZyklusTage (lib/repo.ts),
   * direkt oder ueber den Tresor-Zustand (lib/engines/state.ts).
   */
  zyklusTage: { date: string; fluss: string | null }[];
  /**
   * Krankheitstage VOR dem Fenster von `healthDays` (ladeKrankheitsVorgeschichte, lib/krankheitLaden.ts).
   * PFLICHT aus demselben Grund: ohne sie waere eine offene Krankheit nach 60 Tagen im Kontext
   * vorbei, waehrend Plan und Werkzeug sie weiter kennen.
   */
  krankheitsVorher: KrankheitsTag[];
  /**
   * Zyklus-Kategorien der Athletin (lib/zyklusMarker.ts) — optional: nur die
   * Pfade, die ueber den Tresor-Zustand oder den Chat laufen, laden sie.
   * Fehlt der Wert, urteilt das Zyklussignal wie bisher aus den Blutungstagen.
   */
  zyklusMarker?: ZyklusMarker | null;
  /** Seine Messreihen (lib/messreihen.ts, R-131). Nur im Gespraech: am Plan aendern Magermasse und Bauchumfang nichts. */
  messwerte?: readonly Messwert[];
  // id mitgeben, damit der Coach einen Wettkampf gezielt aendern oder loeschen
  // kann (manage_races) statt nur darueber zu reden.
  races: {
    id?: string;
    name: string;
    date: string;
    priority: string;
    note?: string;
    /** "wettkampf" oder "trainingslager" (Abschnitt 18). Fehlt = Wettkampf. */
    kind?: string;
    /** Nur beim Trainingslager: letzter Tag. */
    endDate?: string | null;
    /** Sportart des Wettkampfs — entscheidet, ob eine Zielpace ueberhaupt gilt (7.3). */
    sport?: string;
    /** Hinterlegtes Streckenprofil (13.5/7.3). Fehlt = reines Zeitschema aus 13.4. */
    course?: Streckenprofil | null;
    /** 16.3: Hoehen-/Hitzeblock in der Vorbereitung auf diesen Wettkampf. */
    vorbereitung?: string | null;
    /** R-60/R-65: Rennresultat, Zeitbudget, Renntaktik. */
    wettkampfDaten?: WettkampfDaten | null;
    /** Eckdaten der Strecke und Stand der Streckensuche (lib/streckenSuche.ts). */
    eckdaten?: WettkampfEckdaten | null;
    /** R-85: Name der MX-Rennserie, zu der das Rennen gehoert (lib/repo.ts getRaces) — kein eigener Taper. */
    rennserie?: string | null;
  }[];
  /**
   * ABGESAGTE Termine im Umfeld — reines Gedaechtnis, steuern nichts.
   *
   * Ohne sie greift der Coach ins Leere: er traegt eine Absage selbst ein und
   * weiss zwei Tage spaeter nichts mehr davon, weil abgesagte Termine in
   * getRaces (lib/repo.ts) herausgefiltert werden. Auf "was ist eigentlich
   * mit dem Spiel?" kaeme dann "du hast an dem Tag keinen Wettkampf".
   */
  abgesagteRaces?: { name: string; date: string; kind?: string; cancelNote?: string | null }[];
  plan: PlanDay[];
  roughPlan?: PlanDay[];
  macroOutlook?: { weekOffset: number; label: string; focus: string }[];
  planIsCustom?: boolean;
  planSource?: string | null;
  // Stammt auch der grobe Horizont (Tage 8-14) noch vom Coach, oder ist er
  // bereits der Formel-Fallback? Ohne diese Unterscheidung stand ueber einer
  // Standard-Woche dieselbe Herkunftszeile wie ueber dem echten Phasenplan.
  planRoughIsCustom?: boolean;
  // Bis wann reicht die Planung des Coachs (lib/plan.ts customCoverageUntil)?
  planCoverageUntil?: string | null;
  // Die tatsaechlich geltende Phase (aus dem Plan, siehe lib/plan.ts
  // resolveCurrentPhase). Ohne sie behauptete der Framework-Block weiter
  // unten eine eigene, davon unabhaengige Zyklus-Woche.
  currentPhase?: { label: string; focus: string };
  // Soll-Ist der vergangenen Tage (lib/plan.ts getPlanAdherence). Ohne diesen
  // Block sah der Coach ausschliesslich die Zukunft und konnte deshalb nicht
  // bemerken, dass eine Einheit ausgefallen ist - er plante munter weiter, als
  // waere alles absolviert worden.
  adherence?: {
    date: string;
    day: string;
    planned: string;
    outcome: string;
    actual: string | null;
    /**
     * Der Grund, den der Athlet selbst genannt hat ("war krank").
     *
     * Fehlte hier im Typ — und weil TypeScript strukturell prueft, fiel er
     * lautlos weg, obwohl getPlanAdherence ihn liefert. Der Athlet sagte "den
     * Longrun habe ich ausfallen lassen, ich war krank", der Coach speicherte
     * es brav, und am naechsten Tag stand im Kontext nur noch "ausgefallen" —
     * woraufhin er nach dem Grund fragte, den er schon kannte.
     */
    note?: string | null;
    /** Die geplanten Minuten, null ohne feste Dauer (lib/grosserTag.ts): ein geplanter grosser Tag kuerzt nichts. */
    geplanteMin?: number | null;
    /** Nur abgeleitet: es kam keine Aufzeichnung an (lib/plan.ts PlanAdherenceDay). */
    ohneAufzeichnung?: boolean;
    /** Die Planzeile von gestern und vorgestern: woran die Einheit gemessen wird (lib/auswertung.ts). */
    einheit?: SollZeile & { date: string };
  }[];
  weather?: string;
  // Kompaktmodus für den häufigen, teuren Pfad (Chat): verdichtetes
  // Bot-Gehirn statt vollem Gedächtnis, gekürzte Trainings-/Gesundheitsdaten.
  // Standard ist bewusst AUS, damit seltene, auf Vollständigkeit angewiesene
  // Aufrufer (Plan-Erstellung) ungewollt nichts verlieren.
  /**
   * R-67 (8.6): vergangene Planzeilen (auch vor heute), aus denen die
   * Plyometrie-Stufe abgelesen wird. Nur die Plan-Erstellung gibt sie mit —
   * im Chat entscheidet niemand ueber Bodenkontakte, dort entfaellt der Block.
   */
  vergangenePlanzeilen?: { date: string; title: string; detail?: string | null; sessionTyp?: string | null; outcome?: string | null; arbeitMin?: number | null }[];
  compact?: boolean;
  /**
   * Wie tief die DATEN gerendert werden — unabhaengig von `compact`.
   *
   * `compact` beantwortet "ist das der Chat oder die Plan-Erstellung?" und
   * steuert, WELCHE Bloecke ueberhaupt erscheinen (Trainingsrealitaet und
   * Checkliste gehoeren nur in die Planung, der Vier-Wochen-Ausblick auch).
   * `tiefe` beantwortet die davon unabhaengige Frage "wie viele Zeilen
   * vertraegt dieses Modell?" — und die haengt am Preis, nicht am Zweck.
   *
   * Ohne diese Trennung gaebe es nur den Schalter `compact`, und ihn fuer den
   * Chat umzulegen wuerde dem Chat die Planungs-Bloecke mitgeben, die dort
   * nichts zu suchen haben.
   *
   * Vorgabe "knapp": ein Aufrufer, der nichts sagt, bekommt unveraendert das
   * bisherige Verhalten.
   */
  tiefe?: Kontexttiefe;
  // Heute erfasste Mahlzeiten — damit der Coach weiss, was schon im Speicher
  // steht (und mit log_meal gezielt korrigieren/ergänzen kann), statt bei
  // "was habe ich heute gegessen" raten zu müssen.
  mealsToday?: {
    id: string;
    dish: string;
    calories: number;
    carbs: number;
    protein: number;
    fat: number;
    createdAt?: Date | null;
    /** Für die Doppelzählungs-Regel (lib/mahlzeitenBilanz.ts). */
    source?: string;
    /** Weitere Naehrwerte einer externen Tagesbilanz (meals.naehrstoffe). */
    naehrstoffe?: Naehrstoffe | null;
  }[];
  /**
   * Schon eingeplante Nachrichten (scheduled_messages) — damit der Coach
   * schedule_message nicht rufen muss, um nachzusehen. Siehe
   * geplanteNachrichtenBlock: genau dieser Nachsehen-Aufruf hat am 10.09.2026
   * die Morgennachricht gekostet.
   */
  geplant?: { sendAt: Date; anlass: string | null; text: string; wiederholung?: { tage: Wochentag[] } | null }[];
  /**
   * Mahlzeiten der letzten 15 Tage — fuer das Energieverfuegbarkeits-Screening.
   *
   * Ohne sie bekommt signalZufuhr eine leere Reihe und meldet dauerhaft "nicht
   * beurteilbar": die Domaene "energie" ist dann blind, und bei einer Athletin
   * waere die Menstruationsfunktion das einzige Signal darin, das feuern kann.
   * Genau deshalb kommt dieser Schritt vor RF-08.
   *
   * Optional, weil nicht jeder Aufrufer sie braucht (die Plan-Erstellung etwa
   * rendert den REDs-Block gar nicht). Fehlt sie, verhaelt sich alles wie
   * vorher — das Signal sagt ehrlich, dass es nichts weiss.
   */
  mahlzeitenFenster?: {
    createdAt: Date | string;
    calories: number;
    source?: string | null;
  }[];
  // Garmins EIGENE Trainingsanalyse (lib/garminMetrics.ts): VO2max,
  // Trainingsstatus, Training Readiness, Wettkampfprognosen, Schwellenwerte.
  // Kommt aus garmin_metrics und wird bei jedem Garmin-Sync aktualisiert.
  garmin?: GarminSnapshot | null;
  /**
   * Unsere eigene Wettkampfprognose (lib/eigenePrognose.ts), geladen ueber
   * lib/eigenePrognoseLaden.ts — dieselbe Rechnung wie auf /analytics.
   *
   * PFLICHT, aus demselben Grund wie zyklusTage: ein optionales Feld
   * vergessen die Aufrufer still, und dann saehe der Coach im Chat eine
   * andere Lage als die Seite. null heisst BEWUSST weggelassen (Mahlzeiten-
   * Analyse, Gesundheitsalarm) — der Grund steht dann beim Aufrufer.
   */
  eigenePrognose: EigenePrognoseKontextDaten | null;
  /**
   * Die Zahlen je Einheit der letzten 84 Tage fuer Reiz-Bilanz, Waechter und
   * Fundamentphase (lib/reizDatenLaden.ts ladeReizDaten). undefined oder null
   * heisst: in diesem Zug nicht geladen — dann steht in den Bloecken, dass sie
   * fehlen. Aus der Aktivitaetenliste allein wird NICHT gerechnet: sie traegt die
   * Runden nur fuer die 20 neuesten Zeilen, und ein aelterer Intervall-Lauf
   * zaehlte als locker.
   */
  reizDaten?: ReizDaten | null;
  /**
   * Die bewerteten Planeinheiten der letzten vier ganzen Wochen (lib/plan.ts
   * getFundamentEinhaltung) — fuer die Kriterien der Fundamentphase. Ohne sie wartet
   * die Pruefung ("in diesem Zug nicht geladen"), sie entscheidet nichts.
   */
  fundamentEinhaltung?: EinhaltungsTag[] | null;
  /**
   * Die Geraete-VO2max der letzten 60 Tage (lib/repo.ts getVo2maxVerlauf, neueste
   * zuerst) — fuer die Anzeichen eines VO2max-Entwicklungsblocks bei Masters (R-83).
   * NUR die Chat-Wege laden ihn: dort schlaegt der Coach den Block vor und setzt ihn
   * mit dem Athleten. Fehlt er (Planung, Morgengruss), nennt der Masters-Satz keine
   * Anzeichen — auch die Saisonphase nicht.
   */
  vo2maxVerlauf?: { date: string; lauf: number | null; rad: number | null }[] | null;
  /**
   * Die Rad-Bestwerte der letzten 90 Tage (lib/leistungskurve.ts radBestwerte). Nur die Chat-Wege
   * laden sie: fuer das Limiter-Gespraech nach einem Test und als Zeile fuer den Coach.
   */
  radBestwerte?: RadBestwerte | null;
  // Laesst die minutengenaue Jetzt-Zeile (und das Wetter) weg. Beides aendert
  // sich zwischen zwei Nachrichten und macht damit JEDEN Cache-Breakpoint
  // davor wertlos — Prompt-Caching ist ein Byte-Prefix-Vergleich. Die Chat-
  // Pfade setzen das auf true und haengen den Jetzt-Block ueber jetztBlock()
  // hinter den letzten Breakpoint, wo er nichts mehr entwertet.
  // Nur fuer die PROAKTIVEN Pfade: die Chat-Pfade setzen ohneJetzt und haengen
  // den Kalender ueber jetztBlock() selbst an, hinter den letzten Breakpoint.
  kalender?: KalenderFuerKontext | null;
  ohneJetzt?: boolean;
  /**
   * Die verbundenen Apps. Optional — fehlt sie, entfaellt der Block.
   *
   * WARUM SIE IN DEN KONTEXT GEHOERT: coachTools() schickt Werkzeuge fuer
   * nicht verbundene Apps gar nicht erst mit. Ohne diese Zeile wuesste der
   * Coach dann nicht, WARUM er WHOOP nicht abrufen kann — er haette schlicht
   * kein Werkzeug und muesste raten. Mit ihr kann er den Grund nennen und auf
   * /verbindungen verweisen.
   */
  verbundeneApps?: ReadonlySet<string> | null;
  /**
   * Nimmt den fluechtigen Ernaehrungs-Teil entgegen, wenn ohneJetzt gesetzt ist.
   * Der Aufrufer haengt ihn hinter die Cache-Grenze (siehe ernaehrungFluechtig).
   * Bewusst ein Ausgabe-Objekt statt eines zweiten Rueckgabewerts: sonst muesste
   * die Signatur fuer alle acht Aufrufer brechen, obwohl nur zwei ihn brauchen.
   */
  fluechtigOut?: { text: string };
  /**
   * Die gemeinsamen Termine (Verabredungen, Clublaeufe) als ganze Liste — aus
   * ladePlanSicht (`gemeinsameTermine`) oder, beim Neuaufbau, direkt geladen.
   *
   * Ohne sie liest der Block "Gemeinsame Einheiten" die Termine nur von den
   * Plantagen ab — und die kennen einen Tag erst, wenn er eine Planzeile hat.
   * Genau der Tag, den die Planung neu fuellen soll, hat noch keine: die
   * Neuplanung und der (bis zum 12.11.2026) rollende Tag planten so an der
   * Verabredung vorbei.
   */
  gemeinsameTermine?: GemeinsamerTermin[];
  /**
   * Der Wochen-Ernaehrungsplan, der heute gilt (lib/essplanRepo.ts
   * ladeAktuellenEssplan) — null = keiner. FEHLT der Wert (undefined), entfaellt
   * der Block ganz: ein Aufrufer, der den Plan nicht geladen hat, soll dem
   * Coach nicht "kein Plan" vorsagen. Geladen wird er dort, wo der Athlet
   * danach fragen kann (Web-Chat, Telegram).
   */
  essplan?: GespeicherterPlan | null;
  /**
   * Die Marker der MX-Rennserien (lib/repo.ts getRennserien, R-85). PFLICHT im Typ wie
   * im Wochenkontext: in der Serie ist der 3:1-Zyklus ausgesetzt, und ein Aufrufer ohne
   * sie zeigte dem Coach Entlastungs- und Testwoche, die die Planung nicht vorsieht.
   * getRaces liefert die Marker bewusst nicht mit.
   */
  rennserien: readonly RennserieMarker[];
  /** PFLICHT wie `rennserien`: die Wochen, die er nach der Rueckfrage mit mehr Minuten wollte (lib/planProtokoll.ts ladeBestaetigteWochen). Dort kuerzt die Lastpruefung nichts von sich aus, und der Coach verspricht es auch nicht. */
  bestaetigteWochen: readonly BestaetigteWoche[];
}): string {
  const {
    profile,
    memory,
    activities,
    healthDays: gesundheitsTage,
    races,
    abgesagteRaces,
    plan,
    roughPlan,
    macroOutlook,
    planIsCustom,
    planSource,
    planRoughIsCustom,
    planCoverageUntil,
    currentPhase: phaseDerPlanung,
    adherence,
    weather,
    compact,
    tiefe = "knapp",
    mealsToday,
    geplant,
    mahlzeitenFenster,
    garmin: garminRoh,
    eigenePrognose,
    kalender,
    ohneJetzt,
    verbundeneApps,
    gemeinsameTermine,
    essplan,
  } = params;
  // Solange die Nacht auf heute nicht fertig ist, hat heute keine Nachtwerte: weder in den Zeilen
  // unten noch in Bereitschaft und Ueberlastungs-Pruefung (R-143, lib/nachtLage.ts).
  const nachtTag = todayIsoIn(zeitzoneOderZurich(profile.timezone));
  const { tage: healthDays, stand: nachtStand } = mitFertigerNacht(gesundheitsTage, nachtTag);
  const garmin = garminOhneNacht(garminRoh ?? null, nachtTag, nachtStand);
  // Leer fuer Athleten ohne einen einzigen Lauf im Fenster (lib/eigenePrognose.ts) —
  // ein Radfahrer bekommt keinen Absatz darueber, dass er nicht laeuft.
  const eigenePrognoseText = eigenePrognose ? eigenePrognoseKontext(eigenePrognose.lage, eigenePrognose.vorVierWochen) : "";

  // ── EINE Einheit pro Training, nicht eine pro Quelle ─────────────────────
  //
  // Laedt Garmin automatisch zu Strava hoch, liegt DIESELBE Einheit zweimal in
  // der Tabelle. Die Trainingslast weiter unten fuehrt sie seit jeher zusammen
  // — die Aktivitaetsliste und die Wochensummen taten es NICHT. Ergebnis: auf
  // die Frage "wie viele km bin ich diese Woche gelaufen?" nannte der Coach bis
  // zum Doppelten dessen, was die Dashboard-Kachel zeigt, und dieselbe Einheit
  // stand zweimal untereinander.
  //
  // Deshalb hier EINMAL zusammenfuehren und ueberall dieselbe Liste benutzen.
  // mergeDuplicateActivities nimmt die Basis nach der Quellen-Reihenfolge des
  // Athleten und ergaenzt fehlende Messwerte aus der Zweitquelle.
  const einheiten = mergeDuplicateActivities(activities, profile.sourcePriority);

  // ── SCHWELLENWERTE GEFILTERT, NICHT ROH ──────────────────────────────────
  //
  // In Produktion standen bei zwei von vier Konten 50.01 bzw. 49.59 min/km als
  // Laufschwelle — 1.2 km/h, also Gehtempo. Der Wert kam aus einer Garmin-
  // Antwort von vor der Reparatur und ging seither in JEDE Coach-Nachricht.
  // Auf ihm beruhen die Zonen, und damit die Frage, was als locker gilt.
  //
  // Gefiltert wird HIER und nicht in getAthleteProfile, obwohl das die eine
  // zentrale Stelle waere: lib/garminMetrics.ts liest das Profil und schreibt
  // es zurueck: eine Bereinigung beim Laden waere damit eine stille Loeschung.
  // Siehe sichtbareSchwellen in lib/thresholds.ts.
  const schwellen = sichtbareSchwellen(profile.performanceSettings);
  // Wo es keine Watt oder kein Tempo als Vorgabe gibt, und warum (lib/messbar.ts): EINE Rechnung fuer Zielbaender und Wettkampftempo.
  const ohneWerte = ohneZielwerteFuer(schwellen, einheiten, todayIsoZurich(), profile);
  // Woran die Einheiten von gestern und heute gemessen werden: dieselbe Rechnung wie in der Nachricht
  // nach dem Training (lib/auswertung.ts). Der Plan beginnt heute, gestern kommt aus dem Soll-Ist.
  const massstabZeilen = compact
    ? auswertungsZeilen(letzteAuswertungen({ einheiten, adherence, plan, heute: todayIsoZurich(), schwellen: profile.performanceSettings, regeln: profile.trainingSkeleton?.festeRegeln }))
    : [];
  // Steht im Plan eine Kadenz als Zahl oder als Gefuehl (R-150)?
  const kadenz = kadenzLage(schwellen, einheiten, todayIsoZurich());
  // Eine Schwelle, die den eigenen Aufzeichnungen der letzten 60 Tage klar widerspricht
  // (lib/schwellenWiderspruch.ts, Entscheid 17.11.2026): der Coach sieht den Widerspruch mit
  // der Einheit, die ihn belegt, und fragt einmal nach. Der Code aendert keine Schwelle.
  // Dieselbe Liste liest der Fortschrittspfad (lib/fortschrittspfad.ts): aus einer widersprochenen
  // Schwelle rechnet er keinen Abstand.
  const schwellenWiderspruchListe = schwellenWidersprueche(schwellen, einheiten.filter((e) => e.date >= shiftIsoDate(todayIsoZurich(), -60)));
  // Dazu die neuen Werte, die auf seine Antwort warten, und der erste Schwellenreiz nach einem Test
  // (lib/schwellenPruefung.ts, 23.12.2026).
  const schwellenPruefen = [
    schwellenWiderspruchBlock(schwellenWiderspruchListe),
    offeneSchwellenBlock(profile.performanceSettings),
    ersterReizBlock(ersterReizZuHart(schwellen, schwellenReizeAus(einheiten.map((e) => ({ ...e, rpe: wirksamesRpe(e, schwellen) })), params.vergangenePlanzeilen ?? []))),
  ]
    .filter(Boolean)
    .join("\n\n");

  // RF-12: Gewicht nur zeigen, wenn kein ungeklaerter Energie-Verdacht offen
  // ist (lib/koerperkomposition.ts). Der Marker kommt aus dem proaktiven Lauf,
  // das Profil traegt ihn — hier wird nur gelesen, nicht geurteilt.
  const koerperAus = koerperkompositionAusgeblendet({
    sex: profile.sex,
    redsVerdachtSeit: profile.redsVerdachtSeit ?? null,
    koerperkompositionGeklaertAm: profile.koerperkompositionGeklaertAm ?? null,
  });
  const messreihenText = messreihenBlock(params.messwerte ?? [], { heute: todayIsoZurich(), koerperAus });
  const gewichtsziel = gewichtszielAus({ goal: profile.goal, eintraege: vomAthleten(memory), gewichtKg: healthDays.find((h) => h.weightKg != null)?.weightKg ?? null });

  // ── §1 UND §6: NUR BEI DER PLANUNG ───────────────────────────────────────
  //
  // Beides kostet Tokens und gehoert nicht in den Chat: der Chat erzeugt keine
  // Zielbaender, und eine Checkliste, die er nicht abarbeiten kann, waere dort
  // reines Rauschen. `today` wird erst weiter unten gesetzt — hier reicht das
  // Datum in derselben Zeitzone.
  const realitaet = compact
    ? null
    : berechneTrainingsRealitaet(einheiten, schwellen, todayIsoZurich());
  const checkliste = compact
    ? null
    : pruefeChecklist({
        sport: profile.sport,
        level: profile.level,
        trainingAgeYears: profile.trainingAgeYears,
        birthYear: profile.birthYear,
        heightCm: profile.heightCm,
        // Gewicht steht in den Gesundheitsdaten, nicht im Profil — dieselbe
        // Quelle, aus der auch lib/tdee.ts es liest.
        gewichtKg: healthDays.find((h) => h.weightKg != null)?.weightKg ?? null,
        hatSchwellenwerte: Boolean(
          schwellen?.lthrRun ||
            schwellen?.lthrRide ||
            schwellen?.ftpWatts ||
            schwellen?.thresholdPaceMinPerKm ||
            schwellen?.strydCpWatts,
        ),
        zonenOhneZahl: Boolean(hauptSportBucket(profile.sport, profile.secondarySports) === "ride" ? ohneWerte.rad : ohneWerte.lauf),
        hatPowermeter: Boolean(schwellen?.ftpWatts),
        einheitenLetzte8Wochen: realitaet?.einheiten ?? 0,
        hatSkelett: (profile.trainingSkeleton?.eintraege?.length ?? 0) > 0,
        // Ein PDF-Extrakt tragt seine Herkunft im source-Feld ("pdf:<datei>"),
        // ein Phasenplan analog. Freitext des Athleten ist "manual" und zaehlt
        // hier bewusst nicht als hochgeladenes Dokument.
        dokumenteImGedaechtnis: memory.filter((m) => /^(pdf|phaseplan):/.test(m.source ?? "")).length,
        // `termine.length >= 0` — das war IMMER wahr. Sobald ein Kalender
        // verbunden war, galt Schritt 6 als erfuellt, auch wenn keiner
        // freigegeben ist: getCalendarEvents joint hart auf readEnabled,
        // `termine` bleibt dann leer. Der Coach sah keinen einzigen belegten
        // Abend und bekam trotzdem NICHT die Anweisung, nach festen Terminen
        // zu fragen. Die Freigabe steht als eigenes Feld daneben.
        // Eigene Zeitangaben (tagesbloecke) zaehlen mit: wer dem Coach seine
        // Arbeitszeiten gesagt hat, hat die belegten Zeiten geliefert — auch
        // ohne einen einzigen Kalender. Sonst stuende in der Checkliste
        // "belegte Zeiten unbekannt, nachfragen" direkt neben dem Block, der
        // sie nennt.
        kalenderFreigegeben:
          (kalender?.freigegeben ?? 0) > 0 || (kalender?.eigene?.length ?? 0) > 0 || (kalender?.regeln?.length ?? 0) > 0,
        // Verbunden, aber gesperrt ist etwas anderes als gar nicht verbunden —
        // die Checkliste soll dem Athleten den richtigen Weg nennen.
        kalenderVerbunden: (kalender?.gesamt ?? 0) > 0,
        kuenftigeWettkaempfe: races.filter((r) => r.date >= todayIsoZurich()).length,
        // Drei Tage, nicht einer: ein Geraet, das gestern nicht getragen wurde,
        // heisst nicht, dass es gar keinen Zustand gibt.
        hatAktuellenZustand: healthDays
          .slice(0, 3)
          .some((h) => h.hrv != null || h.restingHr != null || h.sleepHours != null),
      });

  // Liegt fuer heute eine TAGESBILANZ aus einer externen Ernaehrungs-App vor
  // (Cronometer ueber Apple Health), ersetzt sie die per Foto/Chat
  // geschaetzten Einzeleintraege — ABER nur, wenn sie plausibel der ganze Tag
  // ist. Die Regel und der Vorfall dahinter (29.08.: eine 594-kcal-Teilbilanz
  // blendete ~2'900 real geloggte kcal aus, der Naehrstoff-Check schrieb
  // "iss mehr") stehen in lib/mahlzeitenBilanz.ts — der EINEN Aufloesung, die
  // auch /ernaehrung und der Naehrstoff-Check benutzen.
  const mahlzeitenAufloesung = wirksameTagesMahlzeiten(mealsToday ?? []);
  const mahlzeitenOhneDoppelung = mahlzeitenAufloesung.wirksam;

  // Welche Daten zuerst kommen — dieselbe Regel wie auf /analytics und dem
  // Dashboard (lib/sportreihe.ts). Ordnet den Uhr-Block, die Schwellen, den
  // Platz der Laufprognose und die Sportarten in den Wochensummen; das Modell
  // nennt die erste Zahl zuerst. Das Stundenfenster haengt am Zuercher Datum
  // wie auf den Seiten (todayIsoZurich), nicht an der Zone des Athleten —
  // sonst entschieden Coach und Seite bei Fitness kurz vor Mitternacht ueber
  // verschiedene 28 Tage.
  const reihenfolge = disziplinReihenfolge(profile.sport, { zweitsportarten: profile.secondarySports, einheiten, heute: todayIsoZurich() });
  const acts = compact
    ? compactActivities(
        einheiten,
        tiefe,
        schwellen,
        hauptSportBucket(profile.sport, profile.secondarySports),
        reihenfolge,
        disziplinNamen(profile.sport, profile.secondarySports),
        nachtTag,
        ohneFormUrteil(profile, todayIsoZurich()),
      )
    : einheiten.length > 0
      ? einheiten.map((a) => aktivitaetsZeile(a, schwellen, true)).join("\n")
      : "Noch keine Trainings erfasst — Uhr oder Trainings-App verbinden oder manuell eintragen.";

  // Gerendert werden hoechstens 21 Tage. Die Liste selbst reicht bewusst
  // weiter zurueck (60 Tage), weil die Ueberlastungs-Erkennung eine stabile
  // Baseline braucht - die soll aber nicht Zeile fuer Zeile im Prompt landen.
  const HEALTH_RENDER_DAYS = 21;
  // Im Chat gehoert der heutige Tag mit seinen Zaehlern in den fluechtigen
  // Block (siehe tagesZusatz); ohne fluechtigen Block bleibt er hier.
  const heuteIso = todayIsoIn(zeitzoneOderZurich(profile.timezone));
  const heuteAus = ohneJetzt ? heuteIso : null;
  const radZuerst = laufRadFolge(reihenfolge)[0] === "ride";
  // Die Frische wird gegen das ECHTE Heute geprueft, nicht gegen heuteAus —
  // das ist nur im Chat gesetzt, und ausgerechnet die Morgennachricht (ohne
  // fluechtigen Block) war der Pfad, auf dem wochenalte Werte als aktuell
  // durchgingen. Vor beiden Zweigen, damit die Warnung ueber den Zeilen steht.
  const frische = frischeHinweis(healthDays[0]?.date, heuteIso);
  const health =
    frische +
    nachtZeile(nachtStand, gesundheitsTage.find((h) => h.date === heuteIso)?.tagesDetail?.nachtMeldung ?? null) +
    (compact
      ? compactHealth(healthDays, tiefe, koerperAus, heuteAus, heuteIso, gewichtsziel)
      : healthDays.length > 0
        ? healthDays
            .slice(0, HEALTH_RENDER_DAYS)
            .map((h) => `- ${weekdayShortZurich(h.date)} ${h.date}: ${messwerte(h)}` + schlafZeile(h) + tagesZusatz(h, heuteAus))
            .join("\n") + gewichtsZeile(healthDays, koerperAus, gewichtsziel) + vo2maxZeile(healthDays)
        : "Noch keine Gesundheitsdaten — dafuer eine Uhr oder ein Armband verbinden.");

  // Im Chat: die nächsten zwei Tage mit voller Ausführung, der Rest der Woche
  // nur mit Titel. Der Athlet fragt praktisch immer nach heute/morgen; für
  // "wie sieht die Woche aus" reichen die Titel, und für alles Weitere steht
  // der vollständige Plan auf /plan. Bei der Plan-Erstellung (compact=false)
  // geht weiterhin alles mit.
  // Uhr-Status: liegt im Plan-Objekt, wurde aber nie gerendert. Der Coach hat
  // ein Werkzeug zum Pushen, konnte aber "ist das Intervalltraining morgen
  // schon auf meiner Uhr?" nicht beantworten — und beim Pushen nicht wissen,
  // ob es noetig ist. Nur die Faelle nennen, die etwas aussagen: "keine
  // Angabe" ist der Normalfall und kostet nur Tokens.
  // Uhr-Status, Tagesabschnitt und Kennzahlen stehen jetzt im gemeinsamen
  // Renderer (lib/planRender.ts) — hier standen sie als lokale Bausteine, und
  // eine zweite, abweichende Fassung im Werkzeug-Ergebnis. Der Lint hat sie
  // nach der Umstellung als tot gemeldet.
  // Liefert die Wettkaempfe eines Tages in der Form, die planZeileText
  // erwartet. Aufgeloest mitgeliefert (ladePlanSicht)? Dann gilt das — auch
  // die Entscheidung, welcher Slot eines Doppeltags den Eintrag traegt.
  // Sonst der Rueckfall auf die races-Map, fuer Aufrufer mit rohen PlanDays.
  const wkListe = (p: PlanDay) => {
    const ausSicht = (p as PlanDay & { wettkaempfe?: { name: string; priority: string; kind: string | null }[] })
      .wettkaempfe;
    if (ausSicht) return ausSicht;
    return (races ?? [])
      .filter((r) => r.date === p.date)
      .map((r) => ({ name: r.name, priority: r.priority, kind: r.kind ?? null }));
  };
  // ── DAUER UND SESSION-TYP GEHOEREN IN JEDE ZEILE ─────────────────────────
  //
  // Beide standen als Zahl in der Datenbank und erreichten den Coach NIE pro
  // Tag — nur als Wochensumme. Die Dauer kam ausschliesslich als Prosa im
  // detail-Feld, und genau das faellt in der Kurzform weg. Auf "wie lang ist
  // der Longrun am Freitag?" war die Antwort damit nicht belegbar, obwohl der
  // Wert vorlag.
  //
  // Kostet rund 12 Zeichen pro Zeile. Ein Ruhetag (0 Min) schreibt seine Null
  // nicht hin — "Ruhetag [0 Min]" sagt nichts, was der Titel nicht schon sagt.
  // ── DIE ZEILE KOMMT AUS DEM GEMEINSAMEN RENDERER ─────────────────────────
  //
  // Bis Phase 4 stand sie hier, und eine zweite, abweichende Fassung im
  // Werkzeug-Ergebnis (lib/planEditTool.ts). Ausgerechnet der Text, der dem
  // Modell den NEUEN Stand mitteilt, wich also vom Kontext ab. Beide bauen sie
  // jetzt mit planZeileText; die Ausgabe ist byte-identisch zur bisherigen
  // (in zehn Faellen gegengeprueft, inkl. Slots, Uhr-Status und Wettkampf).
  //
  // Die Wettkampf-Aufloesung bleibt hier: `wk` faellt fuer Aufrufer, die noch
  // rohe PlanDays uebergeben, auf die races-Map zurueck.
  // Gemeinsame Termine des Tages (Verabredung, Clublauf) — kommen NUR aus der
  // Aufloesung (ladePlanSicht); rohe PlanDays haben keine, und dann steht
  // auch keiner in der Zeile. Kein Rueckfall, weil es keine zweite Quelle gibt.
  const gemListe = (p: PlanDay): GemeinsamerTermin[] =>
    (p as PlanDay & { gemeinsam?: GemeinsamerTermin[] }).gemeinsam ?? [];
  const planZeile = (p: PlanDay, kurz: boolean) =>
    planZeileText({ ...p, wettkaempfe: wkListe(p), gemeinsam: gemListe(p) }, kurz);
  // ── DER GENAUE TEIL GEHT VOLLSTAENDIG MIT ────────────────────────────────
  //
  // Hier stand frueher 2: ab dem DRITTEN Tag fiel das detail weg. Die
  // Begruendung war "der Athlet fragt praktisch immer nach heute/morgen" — das
  // deckt sich nicht mit dem, was er meldet. Fragt er nach Freitag (Tag 4), sah
  // der Coach nur "Longrun" ohne Dauer, Zonen oder Struktur und musste den Rest
  // aus dem Gespraechsverlauf ergaenzen, wo eine alte Fassung stehen kann.
  //
  // Seither geht der ganze genaue Teil vollstaendig mit. Bis zum 12.11.2026 waren
  // das sieben Tage; seit der Wochenplanung ist es der Rest der laufenden Woche,
  // am Sonntagabend nach der Planung dazu die naechste (lib/planFenster.ts) —
  // hoechstens acht Tage. Gekuerzt wird nur die Vorschau-Woche darunter.
  const planText =
    plan.length > 0
      ? plan.map((p) => planZeile(p, false)).join("\n")
      : // Ein Plan des Coachs ohne Zeile im genauen Teil (lib/plan.ts, Notfall):
        // er existiert, reicht aber nicht bis heute — nicht "noch keiner".
        profile.planPhaseLabel
        ? "Bis Sonntag ist noch nichts geplant."
        : "Noch kein Trainingsplan generiert.";
  // ── DIESELBE KURZFORM WIE AB TAG 8 DER ERSTEN WOCHE ──────────────────────
  //
  // Hier stand eine EIGENE Zeile, die weder kennzahlen(p) noch uhr(p) noch
  // wk(p) benutzte. In der zweiten Woche fehlten dem Coach damit Dauer,
  // Session-Typ, Uhr-Status UND Wettkampf — ein Match in neun Tagen war im
  // Kontext unsichtbar, obwohl er in `races` stand. Auf /plan fehlte er
  // ebenfalls; beides hat der Gleichheits-Test aus Phase 3 gefunden.
  //
  // Das detail faellt dafuer weg. Bewusst: die zweite Woche ist eine grobe
  // Vorschau, und ein Wettkampf ist der wichtigere Fakt als die Prosa dazu.
  // Unterm Strich kostet die Umstellung sogar weniger Zeichen.
  const roughPlanText =
    roughPlan && roughPlan.length > 0 ? roughPlan.map((p) => planZeile(p, true)).join("\n") : null;
  // Saat-Tage in einer sonst geplanten Vorschau-Woche. Bis zum 24.10.2026 bekam
  // der Coach den Platzhalter-Hinweis nur, wenn die GANZE Woche Saat war — der
  // Normalfall war aber die gemischte Woche, und dort nannte er
  // "Schwelleneinheit" aus dem Standard-Rhythmus wie seine eigene Planung,
  // waehrend /plan dieselbe Einheit als "Standard-Rhythmus" markierte. Seither
  // kommt keine Saat mehr in einen Plan des Coachs; was noch steht, ersetzt die
  // naechste Wochenplanung (lib/wochenplanung.ts).
  const platzhalterTage =
    planIsCustom && planRoughIsCustom ? (roughPlan ?? []).filter((p) => p.herkunft === "standard").map((p) => p.date) : [];
  const planOrigin = planIsCustom
    ? `Individuell${planSource ? ` (aus ${planSource})` : ""}${planCoverageUntil ? `, geplant bis ${planCoverageUntil}` : ""}`
    : "Aus dem Standard-Framework generiert (kein individueller Plan).";

  // Europe/Zurich, nicht UTC: nach Mitternacht Ortszeit bekam das Modell
  // sonst noch das Datum und den Wochentag von gestern - genau die beiden
  // Werte, an denen eine Anweisung wie "naechsten Samstag" haengt.
  // Steht hier oben, weil die Wettkampf-Auswahl darunter schon "kuenftig"
  // gegen dieses Datum bestimmt.
  const today = todayIsoZurich();

  // ── HOEHENMETER PRO WOCHE (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 1) ──
  //
  // Nur fuer Sportarten mit Strecke — als Hauptsportart ODER als kuenftiger
  // Wettkampf (ein Fussballer, der im Dezember einen Lauf bestreitet, braucht
  // sie; ohne einen solchen waeren seine 85 Hm pro Woche Rauschen). Aus den
  // ZUSAMMENGEFUEHRTEN Einheiten, sonst zaehlte jede an Strava
  // weitergeleitete Garmin-Einheit doppelt. Leer, wenn es keinen Wert gibt.
  const hoehenmeterRelevant = gelaendeRelevant(profile.sport, races, today);
  const hmLagen = hoehenmeterLage(einheiten, heuteIso);
  const hoehenmeterText = hoehenmeterRelevant ? renderHoehenmeter(hmLagen) : "";

  // ── STRECKENANFORDERUNG (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 3) ────
  //
  // Ab 16 Wochen vor dem naechsten A/B-Rennen mit bekannter Strecke: was sie
  // verlangt, neben dem, was trainiert wird — dieselbe Hoehenmeter-Lage wie
  // die Zeile oben, also aus den ZUSAMMENGEFUEHRTEN Einheiten. Nur Zahlen;
  // das Urteil faellt der Coach. Im gecachten Teil: innerhalb eines Tages
  // aendert er sich nur, wenn eine neue Einheit dazukommt — wie die
  // Trainingslast.
  const anforderungsZiel = anforderungsRennen(races, heuteIso, profile.sport);
  const anforderungBlock = anforderungsZiel
    ? `${renderStreckenanforderung(streckenAnforderung(anforderungsZiel, heuteIso, profile.sport), hmLagen)}\n`
    : "";

  // ── GELAENDE-REGELN (Abschnitt 19, R-69 bis R-81) ────────────────────────
  //
  // Die Regeln nennen Formeln (Spitzen gegen das 30-Tage-Maximum, halbe
  // Rennabfahrt bis 10 Tage vorher, Rundlauf = Abstieg gleich Aufstieg). Die
  // Zahlen rechnet lib/gelaendeRegeln.ts aus denselben ZUSAMMENGEFUEHRTEN
  // Einheiten wie die Hoehenmeter-Zeile; die Neuplanung bekommt dieselbe Lage
  // (lib/plan.ts, gelaendeAuftrag). R-81 gilt fuer jeden Laeufer, also auch
  // ohne Gelaende — die Zeile steht unter "## Trainingslast".
  const gelaendeLage = gelaendeLageFuer({ einheiten, races, sport: profile.sport, level: (profile.level ?? "amateur") as Level, heute: heuteIso });
  // Abschnitt 19 gilt fuer Einheiten zu Fuss — nicht fuer den Radfahrer mit einem einzelnen Lauf.
  const gelaendeBlock = gelaendeFuerFuss(profile.sport, gelaendeLage) ? renderGelaende(gelaendeLage) : "";
  const distanzSpitze = renderDistanzSpitze(gelaendeLage);

  // Der Renntag (R-155): in der Rennwoche mit allem, was auf die Uhr gehoert, sonst nur die Startzeit.
  // Bei der Plan-Erstellung redet niemand mit ihm: dort steht der Auftrag fuer den Tag selbst (lib/renntag.ts).
  const mitUhr = !verbundeneApps || uhrVerbunden(verbundeneApps);
  const renntagText = (r: (typeof races)[number]): string => {
    if (!istRennen(r)) return "";
    if (compact && r.date >= today && r.date <= shiftIsoDate(today, RENNTAG_WOCHE)) {
      const zeile = [...plan, ...(roughPlan ?? [])].find((p) => p.date === r.date && rennenZurZeile(p, races) === r);
      return renntagZeile(mitDistanz(r, zeile?.title ?? ""), zeile?.detail, renntagAthlet(profile), mitUhr);
    }
    const start = rennStart(r);
    return start ? ` · Start ${start}` : "";
  };

  const raceList =
    races.length > 0
      ? races
          .map((r) =>
            // Ein Pflichttermin von Dritten (lib/pflichttermin.ts) ist kein Wettkampf: er heisst so, wie er ist.
            istPflichttermin(r)
              ? `- ${r.date}: PFLICHTTERMIN ${r.name} (von Dritten vorgegeben, nicht verschiebbar${r.note ? " - " + r.note : ""})${r.id ? ` [id ${r.id}]` : ""}`
              : `- ${r.date}: ${r.name} (Prioritaet ${r.priority}${r.note ? " - " + r.note : ""})${streckeZeile(r)}${r.id ? ` [id ${r.id}]` : ""}${renntagText(r)}`,
          )
          .join("\n") + (races.some(istPflichttermin) ? `\n${PFLICHTTERMIN_REGEL}` : "")
      : "Keine Wettkaempfe im Kalender. Erwaehnt der Athlet einen Termin, trag ihn mit manage_races ein - ohne Eintrag findet kein Tapering statt.";

  // Fuer den Chat (compact) eine gekuerzte Fassung. Vorher stand dort GAR
  // NICHTS, mit der Begruendung, der Framework-Block direkt darunter nenne die
  // Termine ohnehin — der nennt aber nur nextRace(), also genau einen. Belegt
  // am 12.08.: der Athlet hatte fuenf Wettkaempfe eingetragen und der Coach
  // fragte zwei Minuten spaeter "Welche Wettkaempfe hast du eingetragen?".
  // Sein A-Saisonziel (31.12.) war im Chat dauerhaft unsichtbar, weil vier
  // C-Termine davor lagen.
  //
  // Die id geht bewusst mit: ohne sie kann manage_races weder aendern noch
  // loeschen, ein falsch eingetragener Termin waere im Gespraech nicht mehr
  // zu korrigieren.
  const kuenftig = races.filter((r) => (r.endDate ?? r.date) >= today);
  const naechste = kuenftig.slice(0, 6);
  // A-Termine gewinnen unabhaengig vom Abstand: das Saisonziel steuert den
  // ganzen Jahresaufbau und darf nicht hinter naeheren C-Terminen verschwinden.
  const aTermine = kuenftig.filter((r) => r.priority === "A" && !naechste.includes(r));
  const kompakt = [...naechste, ...aTermine].sort((a, b) => a.date.localeCompare(b.date));
  const raceListKompakt =
    kompakt.length > 0
      ? kompakt
          .map((r) => {
            // Der gespeicherte Wert heisst "trainingslager" (lib/actions.ts,
            // lib/raceTool.ts) — nicht "lager".
            const lager = r.kind === "trainingslager";
            const zeitraum = lager && r.endDate && r.endDate !== r.date ? ` bis ${r.endDate}` : "";
            const art = lager ? "Trainingslager" : `Prio ${r.priority}`;
            return `- ${r.date}${zeitraum}: ${r.name} (${art})${streckeZeile(r)}${r.id ? ` [id ${r.id}]` : ""}${renntagText(r)}`;
          })
          .join("\n") +
        (kuenftig.length > kompakt.length
          ? `\n(${kuenftig.length - kompakt.length} weitere spaeter im Jahr — frag nach, wenn es darum geht.)`
          : "")
      : "Keine kuenftigen Wettkaempfe hinterlegt. Nennt der Athlet einen Termin, trag ihn mit manage_races ein - ohne Eintrag findet kein Tapering statt.";

  // Abgesagtes steht als eigene, kurze Zeile — nie in der Liste oben, sonst
  // saehe es aus wie ein anstehender Termin.
  const abgesagtZeile = (abgesagteRaces ?? []).length
    ? // Die Regel "erwaehnt er einen Wettkampf, der nicht im Block steht, trag
      // ihn ein" wuerde hier ein Duplikat anlegen: ein abgesagter Termin steht
      // NICHT in der Liste darueber. Deshalb die Ausnahme direkt am Block.
      "\n\nABGESAGT (findet nicht statt, zaehlt fuer nichts). Diese Termine sind bereits eingetragen - NIE neu anlegen. Erwaehne sie nur, wenn er danach fragt; soll einer doch stattfinden: manage_races mit action reinstate.\n" +
      (abgesagteRaces ?? [])
        .map((r) => `- ${r.date}: ${r.name}${r.cancelNote ? ` - ${r.cancelNote}` : ""}`)
        .join("\n")
    : "";

  const readiness = erholungHeute({ tage: healthDays, stand: nachtStand }, einheiten, nachtTag);
  // Dieselbe Trainingslast-Engine wie /analytics (lib/trainingLoad.ts) —
  // der Coach muss CTL/ATL/TSB/ACWR kennen, nicht nur die rohe Aktivitäts-
  // liste, sonst kann er Fragen wie "wie sieht mein Trainingsload aus"
  // nicht sinnvoll beantworten. Nutzt dieselben Aktivitäten wie oben; alle
  // Aufrufer laden LAST_ZEILEN (lib/trainingLoad.ts), damit die Zeilengrenze
  // den Anlauf nicht vor der Zeit abschneidet.
  // 28 Tage, nicht 8.
  //
  // Der Name der frueheren Konstante (`eightDaysAgo`) war ehrlich: die Reihe
  // reichte acht Tage zurueck. Das genuegt fuer alles, was sie bisher speiste
  // — `computeRampRate` greift `series[length - 8]`, `tsbTrend` sechs Tage
  // zurueck, `detectOverload` `slice(-(TSB_NEGATIVE_DAYS + 1))`. Alle drei
  // zaehlen vom ENDE, eine laengere Reihe ist fuer sie eine Obermenge und
  // aendert ihr Ergebnis nicht.
  //
  // Abschnitt 6.1 verlangt dagegen ein Fenster von "> 2 Wochen" — mit acht
  // Werten waere dieses Signal dauerhaft "nicht beurteilbar" gewesen, ohne
  // dass es jemandem auffaellt.
  //
  // BEWUSST MIT EXPLIZITEM WARMUP, damit sich KEINE Zahl aendert.
  //
  // computeLoadSeries beginnt die Akkumulation bei `startIso - warmupDays`
  // (trainingLoad.ts:262-263) und filtert erst am Ende die Ausgabe. Ein
  // breiteres Ausgabefenster verschiebt damit auch den Startpunkt der
  // CTL/ATL-Rechnung nach hinten — und weil beide bei null anfangen und ueber
  // Wochen einschwingen, aendert das JEDEN Wert.
  //
  // An echten Produktionsdaten gemessen: ohne diese Korrektur waere Erichs
  // Form von -46.3 auf -39.8 gesprungen, allein durch das breitere Fenster.
  // Das ist eine Trainingsvorgabe (das Tages-Gate staffelt bei -20 und -30),
  // keine Anzeigefrage — und sie gehoert nicht als Nebenwirkung einer
  // Fensteraenderung geaendert.
  //
  // ── ANLAUF: VOLLE HISTORIE, AN ALLEN VIER STELLEN GLEICH ────────────────
  //
  // Hier stand ein fester Anlauf von 63 Tagen, ausdruecklich damit sich
  // "KEINE Zahl aendert". Das war beim Verbreitern des Ausgabefensters die
  // richtige Vorsicht, hat den Unterschied zu /analytics (ab -120) aber
  // festgeschrieben: derselbe Athlet sah zwei verschiedene Formwerte, je
  // nachdem, wen er fragte.
  //
  // Gemessen an den echten Konten (20.08.), Coach gegen volle Historie:
  //   erich   -20.8 -> -13.0     noe     -44.1 -> -37.6
  //   fynn     -8.3 ->  -6.6     auktion   2.4 ->  21.5
  //
  // KEINE DER BEIDEN ABSOLUTSCHWELLEN wechselt (-30 im Aufbau, -5 im Taper).
  // Das ist bewusst enger formuliert als "keine Gate-Entscheidung aendert
  // sich" — die Gegenpruefung hat gezeigt, dass die Aenderung sehr wohl
  // ANDERE Entscheidungspunkte beruehrt, und zwar ueber die STEIGUNG statt
  // ueber den Absolutwert: der kalte Anlauf erzeugte eine kuenstliche
  // Aufwaertsdrift von rund 0.19 TSB pro Tag (der CTL-Fehlbetrag zerfaellt
  // mit 1/42), und die faellt jetzt weg. Bei auktion kippt dadurch die
  // Form-Richtung von "stabil" auf "steigend".
  //
  // Das ist die RICHTIGE Richtung, kein Kollateralschaden: Abschnitt 5.1
  // macht den Trend zur Leitgroesse, und die Drift taeuschte ausgerechnet
  // dort "Erholung laeuft" vor, wo keine lief. Ebenso bei der Ramp Rate
  // (gemessen 10.5 -> 9.3 bei noe): sie war durch dasselbe Artefakt
  // aufgeblaeht. Das Verletzungsrisiko-Label bleibt bei allen vier Konten
  // "Niedrig".
  //
  // Umgekehrt machte der kurze Anlauf die Taper-Steuerung falsch: auktion sah
  // mit 2.4 im Zielkorridor 0…+15 aus (Referenzdokument §15.1), ueberschreitet
  // ihn aber um 6.5.
  const LAST_FENSTER_TAGE = 27;
  const lastReihenStart = shiftIsoDate(today, -LAST_FENSTER_TAGE);
  const dailyLoadByDate = new Map<string, number>();
  // Vorher wurde ueber ALLE Zeilen summiert. Laedt Garmin dieselbe Einheit
  // automatisch zu Strava hoch — oder traegt der Athlet sie von Hand nach und
  // die Uhr liefert sie am Abend doch noch — zaehlte sie doppelt, und CTL/ATL
  // im Chat wichen von /analytics ab.
  //
  // Jetzt GENAU dieselbe Funktion wie /analytics statt einer eigenen Auswahl.
  // Die alte Zeile nahm `find(a => a.avgHr != null) ?? activities[0]` — ohne
  // jeden Quellenbezug. Seit die Reihenfolge eine Einstellung ist, die der
  // Athlet auf /verbindungen sichtbar setzt, war das eine echte Divergenz: wer
  // dort "Strava zuerst" waehlt, bekam auf /analytics Strava-Werte und im Chat
  // weiter die Zeile mit Puls, also eine andere Trainingslast fuer dieselbe
  // Frage. mergeDuplicateActivities nimmt die Basis nach Prioritaet und
  // ergaenzt fehlende Messwerte aus der Zweitquelle — beides zusammen.
  // Dieselbe zusammengefuehrte Liste wie oben — nicht ein zweites Mal
  // gruppieren: zwei Aufrufe koennten bei einer spaeteren Aenderung
  // auseinanderlaufen, und dann wichen Wochensummen und Trainingslast
  // voneinander ab, ohne dass es jemand bemerkt.
  for (const einheit of einheiten) {
    const load = activityLoad(einheit, schwellen);
    dailyLoadByDate.set(einheit.date, (dailyLoadByDate.get(einheit.date) ?? 0) + load);
  }
  // Die Warnung sitzt HIER, nicht bei den zehn Aufrufern: die Lastreihe
  // entsteht an dieser Stelle, und eine Pruefung je Aufrufer waere zehnmal
  // dieselbe Zeile, die man neun Mal vergessen kann.
  lastZeilenWarnung(activities.length, "Athletenkontext");
  const loadSeries = computeLoadSeries(dailyLoadByDate, lastReihenStart, today, "voll");
  const latestLoad = loadSeries[loadSeries.length - 1];
  const acwr = computeAcwr(dailyLoadByDate, today);
  const rampRate = computeRampRate(loadSeries);
  // Bei tiefer Grundlast oder weniger als sechs Wochen Daten ist die Load Ratio ein
  // Rechenartefakt (lib/injuryKriterien.ts): kein Kriterium, keine Massnahme, und im
  // Kontext steht dazu, dass sie nichts aussagt.
  const acwrOk = acwrTragfaehigAus(dailyLoadByDate, latestLoad?.ctl, today);
  const rampOk = rampeTraegt(dailyLoadByDate, today, profile.fundament?.ohnePauseBis ?? null);
  const injuryRisk = computeInjuryRisk(acwr, rampOk ? rampRate : 0, acwrOk);
  // Abschnitt 5.1: Richtung der Form ueber 3-5 Tage. computeLoadSeries liefert
  // chronologisch aufsteigend, tsbTrend erwartet den neuesten Wert vorn.
  const trend = tsbTrend([...loadSeries].reverse().map((d) => d.tsb));

  // Ueberlastungs-Pruefung nach Abschnitt 5 des Referenzdokuments, in Code
  // gerechnet statt dem Modell ueberlassen (siehe lib/overload.ts fuer die
  // Begruendung). Ergebnis steht als fertiges Urteil im Kontext, und es ist
  // dasselbe wie auf dem Dashboard und im Planlauf (R-128).
  const urteilFuer = (tag: string) =>
    urteileUeberlastung({
      activities: einheiten,
      healthDays,
      performanceSettings: profile.performanceSettings,
      today: tag,
      sex: profile.sex,
      geplant: geplanteTage({ heute: today, vergangen: adherence, plan, races }),
    });
  const overload = urteilFuer(today);
  // Was die Lastpruefung deswegen am Plan gemacht hat (lib/massnahmeHorizont.ts). Ohne einen Plan
  // des Coachs laeuft sie nicht, dann gibt es auch nichts anzukuendigen.
  const fragtWeil = fragtVorKuerzen(profile.trainingSkeleton?.festeRegeln, today)
    ? "er will gefragt werden, bevor etwas gekuerzt wird (feste Regel)"
    : umfangVorgegeben(profile.trainingSkeleton?.makroplan, today)
      ? "ihr Umfang ist so vorgegeben (Makroplan)"
      : (params.bestaetigteWochen ?? []).some((w) => w.montag === wochenMontag(today))
        ? "er hat ihren Umfang nach deiner Rueckfrage so bestaetigt"
        : null;
  // Hat sie nur gefragt und steht ihr Grund nicht mehr, liest der Coach sie nicht: das Profil raeumt erst der
  // naechste Planlauf auf (lib/lastpruefungAblauf.ts).
  const gefragt = nurGefragt(profile.lastMassnahme, today);
  const grundWeg = gefragt != null && (gefragt.am === today ? overload : urteilFuer(gefragt.am)).level !== "reduzieren";
  const lastStand = massnahmeStand(grundWeg ? null : profile.lastMassnahme, today, overload.level === "reduzieren" && !overload.nfor && Boolean(profile.planPhaseLabel), fragtWeil);

  // ── 16.1/16.3: die Gate-Matrix auf die naechsten geplanten Einheiten ──────
  //
  // WARUM DAS HIER GERECHNET WIRD UND NICHT DEM MODELL UEBERLASSEN BLEIBT:
  // dieselbe Begruendung wie bei der Ueberlastungs-Pruefung. Der Prompt nennt
  // die Regel zwar, aber live beobachtet wurde genau der Fehler, den 16.1
  // beschreibt — nach einer Form von -58 wurde der lockere Longrun in Frage
  // gestellt, obwohl Z1/Z2 laut Dokument praktisch nie wegen TSB angefasst
  // werden darf. Als fertiges Urteil pro Tag kann das Modell es uebersehen,
  // aber nicht mehr falsch herleiten.
  // Seine letzte bestaetigte Angabe, aber nur von heute oder gestern (R-130).
  const stressHeute = wirksamerStress(healthDays, today);
  // 5.2: die Signalkombination, die laut 16.1 zusammen mit stark negativer
  // Form ueberhaupt erst ein Gate fuer Schwelle/HIT rechtfertigt.
  //
  // bestaetigt statt active (RF-01.3): der Messwert bleibt auffaellig und wird
  // auch so angezeigt — aber er WIRKT erst mit einem Zweitsignal aus Schlaf,
  // Stress oder RPE. Ohne diese Umstellung liefe eine Athletin in jeder
  // Lutealphase in dieses Gate, denn "HRV runter UND Ruhepuls hoch" IST das
  // Lutealmuster.
  const erholungssignale =
    overload.signals.find((s) => s.key === "hrv")?.bestaetigt === true &&
    overload.signals.find((s) => s.key === "rhr")?.bestaetigt === true;
  // R-14: die HRV ALLEIN, zwei Tage unter Baseline. Eigenständiger Trigger im
  // Register — reicht für sich, um eine HIT-Einheit zu ersetzen.
  const hrvZweiTageTief = overload.signals.find((s) => s.key === "hrv")?.bestaetigt === true;
  // Abschnitt 11: nach einer laengeren Pause gilt Wiedereinstieg — einer der
  // zwei Trigger, die laut 16.1 auch eine lockere Einheit anfassen duerfen.
  // Aus der Datenlage abgeleitet statt aus einem Flag, das niemand setzt.
  //
  // Mit Anfang UND Ende gerechnet (lib/wiedereinstieg.ts). Bis zum 11.11.2026 gab
  // es nur "seit 14 Tagen keine Einheit" — wahr genau bis zur ersten Einheit danach.
  // Den Rest fuellte das Modell aus dem Gedaechtnis, und dort lief der
  // "Wiedereinstieg" nie ab (Audit Erich, F1). Das Gate bekommt weiter nur die
  // Pause selbst; der Zustand danach steht als eigener Block im Kontext.
  const wiedereinstieg = wiedereinstiegAus(
    einheiten.map((e) => e.date),
    today,
    profile.fundament?.ohnePauseBis ?? null,
  );
  const returnToTraining = wiedereinstieg.lage === "pause";
  // 11.2: Krankheitszeichen aus Apples Symptom-Protokoll, der
  // Koerpertemperatur und — seit 31.10.2026 — aus dem Chat (log_health_metric
  // 'symptome', in healthDays schon mit Apples Detail vereinigt), als Regel
  // gerechnet (lib/krankheit.ts). Offen, bis er sich gesund meldet — dafuer braucht
  // es die 60 Tage aus HEALTH_CONTEXT_DAYS und die Krankheitstage davor. Ohne Eintraege "keine", und das Gate
  // verhaelt sich wie bisher.
  const krankheit = krankheitAus([...healthDays, ...(params.krankheitsVorher ?? [])], today);
  // Gemeldeter Schmerz, Verletzung, Warnzeichen (lib/beschwerden.ts) — der Stand, dem
  // der Plan folgt. Leer, wenn nichts offen ist.
  const beschwerdenText = beschwerdenBlock(profile.beschwerden, today);
  // Was einem neuen Konto noch fehlt und was solange gilt (lib/aufnahme.ts). Leer fuer alle anderen.
  const aufnahmeText = aufnahmeBlock(profile, aufnahmeLage(profile, { einheiten, races, heute: today }));
  // ── FUNDAMENTPHASE (lib/fundament.ts, R-86) ──────────────────────────────
  //
  // Der Zustand mit Anfang, Kriterien und Ende — gerechnet, nie aus dem Gedaechtnis.
  // Waehrend sie laeuft, gelten Zyklus, Test und Masters-Pflicht wie fuer einen
  // Einsteiger (`zyklusLevel`); die Leistungsklasse bleibt profile.level. Dieselbe
  // Steuerung lesen Planung, Pruefung und /plan (lib/planPruefKontext.ts).
  const fundament = fundamentLage({
    eintrag: profile.fundament ?? null,
    level: profile.level,
    sport: profile.sport,
    setupAm: profile.setupCompletedAt ? zurichDayKey(profile.setupCompletedAt) : null,
    heute: today,
    trainingsTage: einheiten.map((e) => e.date),
    einhaltung: params.fundamentEinhaltung ?? null,
    einheiten,
    reizDaten: params.reizDaten?.zeilen ?? null,
    settings: schwellen,
    // Kriterium 3, "ohne Krankheitswarnung danach": dieselben Gesundheitsdaten wie die Sperre.
    krankTage: krankheitsTage(healthDays),
  });
  const zyklusLevel = fundament.steuerung.zyklusLevel;
  // Phase und Ausblick hat die LETZTE Planung geschrieben. Ein Wiedereinstieg, der seither vorbei ist oder dem
  // er widersprochen hat, geht nicht als Vorgabe in die naechste (lib/engines/phasenBehauptung.ts).
  const currentPhase = phaseDerPlanung && phasenTextOhneWiedereinstieg(phaseDerPlanung, wiedereinstieg, fundament.steuerung);
  const ausblickJetzt = ausblickOhneWiedereinstieg(macroOutlook ?? [], wiedereinstieg, fundament.steuerung);
  const macroOutlookText =
    ausblickJetzt.length > 0 ? ausblickJetzt.map((w) => `- Woche +${w.weekOffset}: ${w.label} — ${w.focus}`).join("\n") : null;
  // Eine Pause, die nur die Daten behaupten: sein Wort geht vor. Nur im Gespraech (es gibt `verbundeneApps`
  // mit): Planung und Nachrichten von sich aus haben das Werkzeug nicht.
  const pauseNurAusDaten =
    wiedereinstieg.lage !== "keiner" || (fundament.steuerung.art === "wiedereinstieg" && fundament.eintrag?.quelle === "daten");
  // Die vereinbarte Blockphase von Rad/MTB (lib/grundmodell.ts): in ihren Wochen plant das Rad
  // im Blockmodell (Blockwoche, Zyklus-Budget), dieselbe Rechnung wie /plan und die Planung.
  const blockOption = wirksameBlockOption(normalisiereSkelett(profile.trainingSkeleton)?.wochenregeln, today, { sport: profile.sport, level: zyklusLevel });
  const blockmodellHeute = blockmodellAm(profile.sport, today, blockOption);
  // R-85 / 16.4.11: zwischen erstem und letztem Serienrennen ist der 3:1-Zyklus ausgesetzt —
  // keine Entlastungs-, Test- oder Blockwoche, kein Formatwechsel nach Block (R-52, R-84),
  // kein Taper je Rennen (taperAnkerRennen). Danach folgt der Uebergang mit Bike-Pause.
  const serien = wirksameRennserien(profile.sport, params.rennserien);
  const serienLage = rennserieLage(serien, today);
  const serieAktiv = serienLage?.art === "aktiv";
  // Die Phase im Framework-Block: in der Serie die Serie, nicht die Phase von vorher.
  const serienPhase =
    serienLage?.art === "aktiv"
      ? {
          label: `MX-Rennserie "${serienLage.serie.name}", Woche ${serienLage.woche} von ${serienLage.wochen}`,
          focus: "Erhalt und Frische statt Aufbau — der 3:1-Zyklus ist ausgesetzt (R-85)",
        }
      : null;
  const nachDerSerie = (r: { sport?: string | null; date: string }) => serienLage?.art === "aktiv" && r.sport === "mx" && r.date > serienLage.serie.bis;
  // Der Waechter (R-86): unabhaengig von Level und Phase. Was ein Reiz ist, misst
  // lib/reiz.ts an der Steuergroesse der Sportart — nie an den Pulszonen der Uhr.
  const waechter = waechterAus({
    verlauf: params.reizDaten
      ? reizVerlauf({
          daten: params.reizDaten.zeilen,
          plan: params.fundamentEinhaltung ?? undefined,
          schwellen: params.reizDaten.schwellen,
          heute: today,
          fensterTage: WAECHTER_WOCHEN * 7,
          hauptSport: profile.sport,
          ersteEinheit: params.reizDaten.ersteEinheit,
          ohnePauseBis: profile.fundament?.ohnePauseBis ?? null,
        })
      : null,
    krank: krankheit.zustand !== "frei",
    pause: wiedereinstieg.lage !== "keiner",
    belastungsWarnung: overload.level === "reduzieren",
    verlaengert: fundament.verlaengertBis != null,
  });
  // Der Qualitaets-Waechter (lib/qualitaetsWaechter.ts, Fynns Delta vom 14.11.2026): mehr als
  // zehn Tage ohne Reiz bei unauffaelligen Signalen. Dieselbe Rechnung wie die Meldung der
  // Planpflege — hier fuer Chat und Neuaufbau.
  const qualitaetsWaechter = qualitaetsWaechterAus({
    verlauf: params.reizDaten
      ? reizVerlauf({
          daten: params.reizDaten.zeilen,
          plan: params.fundamentEinhaltung ?? undefined,
          schwellen: params.reizDaten.schwellen,
          heute: today,
          fensterTage: QUALITAETS_WAECHTER_FENSTER,
          hauptSport: profile.sport,
          ersteEinheit: params.reizDaten.ersteEinheit,
          ohnePauseBis: profile.fundament?.ohnePauseBis ?? null,
        })
      : null,
    heute: today,
    letzterTest: letzterLeistungstest(params.fundamentEinhaltung, today),
    ausnahmen: ausnahmenFuerWaechter({
      memberSince: profile.memberSince,
      level: zyklusLevel,
      races: races.map((r) => ({ ...r, priority: r.priority as "A" | "B" | "C" })) as Race[],
      rennserien: serien,
      heute: today,
      beschwerden: normalisiereBeschwerden(profile.beschwerden),
    }),
    krank: krankheit.zustand !== "frei",
    pause: wiedereinstieg.lage !== "keiner",
    beschwerde: sperrtEinheiten(profile.beschwerden, today),
    belastungsWarnung: overload.level === "reduzieren",
    fundament: fundament.laeuft,
    level: profile.level,
    sport: profile.sport,
    keineHarte: keineHarteVereinbart(profile.trainingSkeleton, today),
  });
  // Taper-Phase: nur dann ist TSB laut 16.1 der PRIMAERE Steuerwert.
  //
  // Der Anker ist NICHT der chronologisch naechste Termin: ein Testrennen drei
  // Tage vor dem Marathon verdeckte sonst den A-Taper. Die Auswahl stand hier
  // frueher als vierte, inline duplizierte Kopie — jetzt eine Funktion fuer
  // alle Pfade (siehe taperAnkerRennen).
  const naechsterWettkampf = taperAnkerRennen(
    races.map((r) => ({ ...r, priority: r.priority as "A" | "B" | "C" })) as Parameters<typeof taperAnkerRennen>[0],
    profile.level,
    today,
  );
  const taperPhase = naechsterWettkampf
    ? computeTaper(
        Math.round(
          (new Date(`${naechsterWettkampf.date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
            86_400_000,
        ),
        naechsterWettkampf.priority as "A" | "B" | "C",
        profile.level,
      ).phase
    : "keiner";
  const zyklusphase: Zyklusphase = istTaper(taperPhase) ? "taper" : "aufbau";

  // ── Abschnitt 10.1/10.2: die Makro-Ebene ueber dem Wochenplan ────────────
  //
  // Abgeleitet, nicht gespeichert (siehe lib/saison.ts). Ohne A-Wettkampf gibt
  // es keine Saison und damit auch keinen Block — kein Token. In der MX-Rennserie
  // gilt der Serienblock (R-85): die Phase davor zeigte sonst Taper oder Transition
  // fuer ein einzelnes Serienrennen.
  const saison = serieAktiv ? null : saisonLage({
    races: races.map((r) => ({
      id: r.id,
      name: r.name,
      date: r.date,
      endDate: r.endDate ?? null,
      priority: r.priority as "A" | "B" | "C",
      kind: r.kind ?? null,
      sport: (r.sport as Sport | undefined) ?? null,
    })),
    sport: profile.sport,
    level: profile.level,
    memberSince: profile.memberSince,
    today,
  });

  // Abschnitt 13.5 / 7.3: hinterlegtes Streckenprofil des naechsten Wettkampfs.
  //
  // Der volle Plan (Abschnitte mit Zielpace, Verpflegungszeitpunkte) geht erst
  // mit, wenn der Termin naeher rueckt — vorher ist er fuer keine Frage
  // relevant und kostet nur Tokens. Ausserhalb des Fensters bleibt eine Zeile.
  // Das Profil selbst ist nach dem Import unveraenderlich und gehoert damit in
  // den gecachten Teil, nicht in den fluechtigen Block.
  const tageBisWettkampf = naechsterWettkampf
    ? Math.round(
        (new Date(`${naechsterWettkampf.date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
          86_400_000,
      )
    : null;

  // R-66 / 8.5: die Kraftphase aus der Makrozyklus-Position — einmal hier
  // gerechnet, im Framework-Block gerendert (kraftSatz). Der Abstand gilt nur
  // fuer A/B: ein C-Rennen ist kein Anlass fuer die Erhaltungsdosis.
  const alterJahre = profile.birthYear != null ? new Date().getUTCFullYear() - profile.birthYear : null;
  const kraftLage = kraftphase({
    level: profile.level,
    wochenSeitStart: wochenSeit(profile.memberSince, today),
    // Pause UND die ersten Wochen danach: vorher sprang die Kraftphase am Tag nach
    // der ersten Einheit zurueck auf Maximalkraft.
    wiedereinstieg: kraftImWiedereinstieg(wiedereinstieg) || fundamentKraftAnatomisch(fundament.steuerung, today),
    tageBisWettkampf: naechsterWettkampf && naechsterWettkampf.priority !== "C" ? tageBisWettkampf : null,
    taper: zyklusphase === "taper",
    termineIn21Tagen: races.filter(
      (r) => r.kind !== "trainingslager" && r.date >= today && r.date <= shiftIsoDate(today, 21),
    ).length,
  });
  // ── DAS IST DER INTENSITAET — GERECHNET, FUER COACH UND ATHLET DIESELBE ZAHL ──
  //
  // Bis zum 11.11.2026 gingen die Zonenminuten nur fuer die LETZTE Einheit in den
  // Kontext: der Coach plante eine Verteilung, deren Ist er nie sah, und stimmte am
  // 10.11. einer Zahl des Athleten zu, statt nachzurechnen (Audit Erich, F2). Der
  // Block steht immer da — auch wenn nichts zu rechnen ist, mit dem Grund.
  const reizSchwellenpace = schwellen?.thresholdPaceMinPerKm ?? null;
  const reiz =
    params.reizDaten == null
      ? null
      : reizBilanz(
          params.reizDaten.zeilen.map((e) => ({
            id: e.id,
            date: e.date,
            type: e.type,
            durationMin: e.durationMin,
            avgPaceMinPerKm: e.avgPaceMinPerKm,
            paceZonen: e.paceZonen,
          })),
          reizSchwellenpace,
          today,
          {
            masters: mastersRahmen({ alter: alterJahre, sport: profile.sport, level: zyklusLevel, wochenstunden: profile.weeklyGoalHours, blockOption }) != null,
            // Der Hinweis "faellig" nur, wo die Ausdauer das Laufen IST: ein Radfahrer
            // mit zwei lockeren Laeufen bekaeme sonst einen Planungsauftrag fuer eine
            // Sportart, die nicht seine ist. Bei Fussball sind die Vereinstermine die
            // Qualitaetsreize, bei Einsteigern gilt R-51 nicht.
            // Waehrend der Fundamentphase gilt ihr eigener Auftrag (keine Ueber-Schwellen-Formate).
            hinweis: REIZ_HINWEIS_SPORTARTEN.has(profile.sport ?? "") && zyklusLevel !== "einsteiger",
          },
        );
  const reizText =
    reiz?.text ??
    (params.reizDaten == null
      ? "In dieser Nachricht nicht gerechnet (die Runden sind hier nicht geladen). Nenne keine Zahl zur Intensitaetsverteilung im Laufen."
      : reizSchwellenpace
        ? "Nicht gerechnet: in den letzten 84 Tagen gibt es keinen Lauf mit Tempo. Nenne keine Zahl zur Intensitaetsverteilung im Laufen."
        : "Nicht gerechnet: es ist keine Schwellenpace hinterlegt, und ohne sie gibt es keine Zonen. Nenne keine Zahl zur Intensitaetsverteilung im Laufen — ein Feldtest oder ein Wert auf /analytics schliesst die Luecke.");

  // R-83 / 1.3: der Masters-Rahmen (ab ~45, Ausdauersportarten). Den Stand
  // des VO2max-Reizes kennt nur die Planung — sie gibt die vergangenen
  // Planzeilen mit; im Chat fehlt er, statt zu raten.
  // VO2max-Erhalt und Entwicklungsblock (seit dem 16.11.2026 fuer alle mit Ausdauerkern, vorher nur
  // Masters): der Stand aus den vergangenen Planzeilen, der laufende Block, die Anzeichen fuer
  // einen. EINE Rechnung fuer die Masters-Zeile und die VO2max-Zeile darunter.
  const vo2maxLage = (pflicht: boolean) => {
    if (!pflicht) return { stand: null, block: null, anzeichen: [] as string[] };
    const vergangen = params.vergangenePlanzeilen ?? [];
    // Der laufende Entwicklungsblock (Wochenregel "vo2max") — waehrend der Fundamentphase gibt es
    // keine Pflicht (zyklusLevel), wie im Pruef-Kontext (lib/planPruefKontext.ts).
    const block = vo2maxBlockAus(normalisiereSkelett(profile.trainingSkeleton)?.wochenregeln, today);
    // Die Anzeichen fuer einen Block: nur im Chat (dort laedt der Zug den VO2max-Verlauf,
    // und dort schlaegt der Coach den Block vor) und nur, wenn keiner laeuft.
    const anzeichen = (() => {
      if (block || params.vo2maxVerlauf === undefined) return [];
      const rad = hauptSportBucket(profile.sport, profile.secondarySports) === "ride";
      const reihe = (params.vo2maxVerlauf ?? []).map((v) => (rad ? v.rad : v.lauf));
      return entwicklungsAnzeichen({ vo2Trend: vo2Trend(reihe), vo2Sport: rad ? "Rad" : "Laufen", saisonPhase: saison?.phase ?? null });
    })();
    return { stand: vergangen.length > 0 ? vo2maxStand(vergangen, today) : null, block, anzeichen };
  };
  const mastersBlock = (() => {
    const rahmen = mastersRahmen({
      alter: alterJahre,
      sport: profile.sport,
      // Waehrend der Fundamentphase kein VO2max-Pflichtreiz und keine Blockwoche.
      level: zyklusLevel,
      wochenstunden: profile.weeklyGoalHours,
      blockOption,
    });
    if (!rahmen) return null;
    return { rahmen, ...vo2maxLage(rahmen.vo2maxPflicht) };
  })();
  // Alle anderen mit Ausdauerkern: dieselbe Lage als eigene Zeile (lib/masters.ts vo2maxSatz).
  const vo2maxAllgemein = !mastersBlock && vo2maxPflichtAus({ sport: profile.sport, level: zyklusLevel }) ? vo2maxLage(true) : null;
  // ── EIGENER ANKER, NICHT DER TAPER-ANKER ────────────────────────────────
  //
  // Der Block hing an demselben Wettkampf wie die Taper-Rechnung. Das ist aber
  // eine andere Frage: der Taper-Anker ist der Termin mit der DRINGENDSTEN
  // Entlastungsphase, und das kann ein naeher liegendes C-Rennen sein. Hat
  // ausgerechnet das kein Streckenprofil, verschwand der ganze Block — samt
  // Pacing und Verpflegungszeitpunkten fuer den A-Wettkampf dahinter, fuer den
  // der Athlet die GPX-Datei extra hochgeladen hat.
  //
  // Also der naechste kuenftige Termin, der ueberhaupt eine Strecke hat. Ist
  // das derselbe wie der Taper-Anker, aendert sich nichts.
  //
  // Und eine EIGENE Tageszahl: `tageBisWettkampf` hat einen zweiten
  // Verbraucher (die Ernaehrungsregeln weiter unten, zusammen mit
  // `naechsterWettkampf`). Sie umzuhaengen wuerde dort eine Zahl unter das
  // falsche Etikett schreiben.
  const streckenRennen = naechsterWettkampf?.course
    ? naechsterWettkampf
    : races.filter((r) => r.course && r.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const tageBisStrecke = streckenRennen
    ? Math.round(
        (new Date(`${streckenRennen.date}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
          86_400_000,
      )
    : null;
  // R-60/R-65: Renn-Diagnostik — fuer den Taper-Anker (er steuert den Aufbau)
  // und zusaetzlich fuer das juengste vergangene Rennen MIT Daten, aus dem
  // die Diagnose stammt. Beide Bloecke sind stabil (aendern sich nur durch
  // ein Werkzeug) und liegen deshalb im gecachten Teil.
  const rennBlock = (() => {
    // Startzeit und Uhr-Wahl allein sind keine Diagnose: sonst verdraengte so ein Rennen das mit Resultat.
    const mitDaten = races.filter((r) => (r.wettkampfDaten?.resultat || r.wettkampfDaten?.zeitbudget || r.wettkampfDaten?.taktik) && r.kind !== "trainingslager");
    if (mitDaten.length === 0) return "";
    const kuenftig = mitDaten.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
    const vergangen = mitDaten.filter((r) => r.date < today).sort((a, b) => b.date.localeCompare(a.date))[0];
    const bloecke = [vergangen, kuenftig]
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => renderRennDiagnostik({ name: r.name, date: r.date, sport: (r.sport ?? profile.sport) as Sport, wettkampfDaten: r.wettkampfDaten }))
      .filter(Boolean);
    return bloecke.length ? bloecke.join("\n\n") + "\n" : "";
  })();
  // 16.5.4: Renngewichte, Ueber-Renngewicht, Autoregulation, Testbatterie —
  // fuer jeden Hyrox-Athleten, unabhaengig vom Rennabstand.
  const hyroxRahmenBlock =
    profile.sport === "hyrox" || races.some((r) => r.sport === "hyrox" && r.date >= today)
      ? renderHyroxRahmen({ sex: profile.sex, division: profile.performanceSettings?.hyroxDivision }) + "\n"
      : "";

  const streckenBlock = (() => {
    const kurs = streckenRennen?.course;
    if (!kurs || !streckenRennen) return "";
    if (tageBisStrecke !== null && tageBisStrecke > STRECKE_DETAIL_TAGE) {
      const hm = kurs.hatHoehen ? `, ${kurs.hmAuf} Hm auf` : " (ohne Hoehendaten)";
      return `## Streckenprofil ${streckenRennen.name}\n${(kurs.distanzM / 1000).toFixed(1)} km${hm}. Details plane ich ab ${STRECKE_DETAIL_TAGE} Tagen vor dem Termin — frag danach, wenn es frueher gebraucht wird.\n`;
    }
    // Beim Laufen kennt lib/zielleiter.ts Strecke und Zielzeit: «Ziel 35:00» ueber 10 km sind 35
    // Minuten, und aus «4:00/km» wird eine Zeit. Der alte Leser machte daraus 35 Stunden.
    const laufstrecke = rennstrecke({ ...streckenRennen, sport: streckenRennen.sport ?? profile.sport });
    const zielSek = laufstrecke ? rennzielSek({ ...streckenRennen, sport: streckenRennen.sport ?? profile.sport }, laufstrecke, profile.goal) : null;
    const plan = baueWettkampfplan(kurs, {
      sport: streckenRennen.sport ?? profile.sport,
      zielzeitMin: laufstrecke ? (zielSek != null ? zielSek / 60 : null) : zielzeitAusNotiz(streckenRennen.note),
    });
    return `${renderWettkampfplan(streckenRennen.name, streckenRennen.date, plan, kurs)}\n`;
  })();

  // Abschnitt 14: Peri-Workout, Hydration und Supplements als REGELN statt als
  // Prosa. Liefert an den allermeisten Tagen nichts — ein Hinweis, der jeden
  // Tag kommt, ist keiner mehr. Siehe lib/nutritionRules.ts.
  const morgenIso = shiftIsoDate(today, 1);
  const grenze21 = shiftIsoDate(today, -21);
  const ernaehrungsZeile = (p: PlanDay) => ({
    slot: p.slot,
    title: p.title,
    detail: p.detail,
    // Der Kommentar hier sagte "PlanDay hat kein Dauerfeld" — das stimmt seit
    // planner.ts:30 nicht mehr. Die Folge war eine zweite Wahrheit: dieselbe
    // Regeldatei (nutritionRules.ts:333/338/362) las bereits `durationMin ??
    // dauerAusText(...)`, waehrend sie hier den gespeicherten Wert nie zu sehen
    // bekam. Bei "6x800m Intervalle" liefert dauerAusText bewusst null (es
    // waeren sonst 800 Minuten) — die Einheit fiel damit aus jeder
    // Ernaehrungsregel, obwohl ihre Dauer in der Spalte steht.
    durationMin: p.durationMin ?? dauerAusText(p.title, p.detail),
  });
  const ernaehrungsHinweise = pruefeErnaehrungsregeln({
    heutePlan: einheitenAmTag(plan, today).map(ernaehrungsZeile),
    morgenPlan: einheitenAmTag(plan, morgenIso).map(ernaehrungsZeile),
    // ENTDOPPELT (einheiten), nicht die rohe Liste: wer Garmin UND Strava
    // verbunden hat, bekommt jede Einheit zweimal, weil Garmin automatisch zu
    // Strava hochlaedt. Der Kreatin-Hinweis zaehlt Krafteinheiten pro Woche —
    // mit Duplikaten waere die Schwelle "2 pro Woche" schon bei einer echten
    // erreicht. Beide Produktionskonten haben genau diese Kombination.
    heuteAktivitaeten: einheiten
      .filter((a) => a.date === today)
      .map((a) => ({ date: a.date, type: a.type, title: a.title, durationMin: a.durationMin })),
    letzte21Tage: einheiten
      .filter((a) => a.date >= grenze21)
      .map((a) => ({ date: a.date, type: a.type, title: a.title })),
    mahlzeitenHeute: mahlzeitenOhneDoppelung.map((m) => ({ protein: m.protein })),
    // 6.5: BEIDE Ziele durchreichen, damit die g/kg-Hinweise nicht unabhaengig
    // vom gerechneten Bedarf ausgegeben werden. Der Tageswert gewinnt vor dem
    // Basiswert — er ist der, der gegen den TDEE geprueft wurde.
    proteinZielG: profile.nutritionTargets?.day?.protein ?? profile.nutritionTargets?.protein ?? null,
    proteinZielGesetzt: profile.nutritionTargets?.proteinGesetzt === true,
    kohlenhydratZielG: profile.nutritionTargets?.day?.carbs ?? profile.nutritionTargets?.carbs ?? null,
    gewichtKg: healthDays.find((h) => h.weightKg != null)?.weightKg ?? null,
    // R-83 Punkt 4: ab 45 in einer Ausdauersportart Protein fix am oberen Ende.
    masters: mastersBlock != null,
    naechsterWettkampf:
      naechsterWettkampf && tageBisWettkampf != null
        ? { name: naechsterWettkampf.name, tageHin: tageBisWettkampf, priority: naechsterWettkampf.priority }
        : null,
    // Die zuletzt gemessene Temperatur einer Einheit draussen, hoechstens zwei Wochen alt.
    // Bis zum 23.12.2026 ohne Grenze und mit dem Rohwert — im Winter war das Fahrenheit
    // (lib/wetterPlausibel.ts).
    letzteHitzeC: letzteTemperatur(activities, today),
  });

  // Der fluechtige Ernaehrungs-Teil. Im Chat (ohneJetzt) steht er NICHT in
  // diesem gecachten Text, sondern wird ueber fluechtigOut an den Aufrufer
  // gereicht, der ihn hinter die Cache-Grenze haengt.
  const ernaehrungText = ernaehrungFluechtig({
    mahlzeiten: mahlzeitenOhneDoppelung,
    hinweise: ernaehrungsHinweise,
    timezone: profile.timezone,
    // Eine verworfene Teilbilanz MUSS der Coach sehen: ohne den Satz erklaert
    // er die Differenz zwischen App-Anzeige und seinen Eintraegen frei
    // erfunden (live passiert am 29.08., "waren intern schon angelegt, nur in
    // der App-Ansicht noch nicht sichtbar").
    bilanzHinweis: bilanzHinweis(mahlzeitenAufloesung),
  });
  // Was heute und morgen ansteht, gehoert in den FLUECHTIGEN Teil: der Plan
  // aendert sich taeglich und bei jeder Werkzeug-Aenderung, und genau dort
  // liest das Modell zuverlaessig (siehe heuteUndMorgenGeplant).
  // Mit den Einheiten: an jeder heutigen steht, ob sie schon gemacht ist
  // (lib/tagesStand.ts) — zusammengefuehrt nach seiner Quellen-Reihenfolge.
  const heuteMorgenText = heuteUndMorgenGeplant(plan, roughPlan, profile.timezone, einheiten);
  // Ebenfalls fluechtig: die Liste aendert sich, sobald eine Nachricht
  // rausgeht oder dazukommt — im gecachten Prefix wuerde sie ihn entwerten.
  const geplantText = geplanteNachrichtenBlock(geplant, profile.timezone);
  if (ohneJetzt && params.fluechtigOut) {
    params.fluechtigOut.text =
      `${heuteMorgenText}\n\n${geplantText}\n\n` +
      ernaehrungText +
      planBefundeFluechtig(
        plan,
        einheiten,
        schwellen,
        profile,
        { sport: profile.sport, lage: kraftLage, alter: alterJahre },
        // Taper, Lagerwoche und Krankheit machen eine Woche zur Ausnahme (lib/planPruefKontext.ts).
        {
          races: races.map((r) => ({ ...r, priority: r.priority as "A" | "B" | "C" })) as Race[],
          krankheit,
          // Verabredungen und Clublaeufe: derselbe Stand wie im Termin-Block weiter unten.
          terminTage: aktiveTerminTage(gemeinsameTermine ?? [...plan, ...(roughPlan ?? [])].flatMap(gemListe)),
          rennserien: serien,
        },
      );
  }

  // 6.4: Flaschenhals — Plan eingehalten, Werte stagnieren trotzdem. Der
  // aerobe Oekonomie-Trend (5.7) ist hier der KPI: er misst genau das, was
  // sich bei funktionierendem Training verbessern sollte, und er liegt
  // zwischen den formalen Tests vor.
  const efEintraege = efReihe(einheiten, schwellen);
  // In den ersten vierzehn Tagen gibt es keinen Trend, an dem etwas haengen darf (lib/kalibrierung.ts).
  const ohneForm = ohneFormUrteil(profile, today);
  const oekonomie = ohneForm ? null : efTrend(efEintraege, hauptSportBucket(profile.sport, profile.secondarySports));
  const bewertet = (adherence ?? []).filter((a) => a.outcome !== "ruhetag");
  const erledigt = bewertet.filter((a) => a.outcome === "gemacht" || a.outcome === "erledigt").length;

  // ── Abschnitt 6.1/6.2: Energieverfuegbarkeits-Screening ──────────────────
  //
  // Zusammengestellt in lib/redsLage.ts — dieselbe Funktion rechnet das Urteil
  // im Tresor-Zustand (lib/engines/state.ts), der daraus den RF-12-Marker
  // fuehrt (reds_verdacht_seit). Zwei Zusammenstellungen koennten
  // auseinanderlaufen; deshalb eine. Alle Zutaten liegen hier bereits vor —
  // keine zweite Datenbankrunde in einem Pfad, der schon dreimal an der
  // 60-Sekunden-Grenze gescheitert ist.
  //
  // NUR bei Einwilligung befuellt: die Zeilen tragen menstrual_flow sonst gar
  // nicht (der Ingest verwirft sie, siehe die Route). Die Liste ist dann leer,
  // und das Signal meldet ehrlich "nicht beurteilbar" statt "unauffaellig".
  //
  // KEIN Rueckfall auf healthDays mehr: der lieferte 60 Tage und machte die
  // 90-Tage-Schwelle unerreichbar. Der Parameter ist Pflicht (Typ oben);
  // `?? []` faengt nur nicht typgepruefte Aufrufer (Tests) und heisst dann
  // ehrlich "nichts bekannt" — nie ein Urteil aus einem zu kurzen Fenster.
  const zyklusFenster = params.zyklusTage ?? [];
  const { reds } = bewerteEnergieverfuegbarkeit({
    einheiten,
    healthDays,
    zyklusTage: zyklusFenster,
    zyklusMarker: params.zyklusMarker ?? null,
    mahlzeitenFenster,
    adherence,
    races,
    profile,
    today,
    tsbSeries: loadSeries.map((d) => d.tsb),
    // Beides hier schon gerechnet (Flaschenhals/Eisen bzw. Gate) — mitgeben,
    // damit Kontext und Zustand nicht mit zwei Reihen urteilen.
    oekonomie,
    taperPhase,
    // R-85: in der Serie ist eine Testwoche keine geplante Entlastung.
    rennserien: serien,
  });

  // ── RF-11: Eisen, BEVOR am Plan gedreht wird ────────────────────────────
  //
  // EIGENER ANKER, nicht der Taper-Anker: das Hoehenlager ist nicht
  // zwangslaeufig der Wettkampf, auf den hin getapert wird — genau diese
  // Verwechslung hat beim Streckenprofil schon einmal den falschen Block
  // erzeugt. Gesucht ist der naechste Termin, der TATSAECHLICH eine
  // Hoehenvorbereitung traegt.
  const hoehenTermin = races
    .filter((r) => r.vorbereitung === "hoehe" && r.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  const eisen = pruefeEisen({
    geschlecht: leseGeschlecht(profile.sex),
    // Dieselbe Quelle wie das REDs-Screening: nur bei Einwilligung befuellt.
    zyklusTage: zyklusFenster,
    heute: today,
    // Geteilte Bedingung mit erkenneFlaschenhals — nicht nachgebaut, sonst
    // koennten die Schwellen auseinanderlaufen.
    stagnationTrotzAdhaerenz: stagniertTrotzAdhaerenz({
      adhaerenz: bewertet.length > 0 ? erledigt / bewertet.length : null,
      geplanteTage: bewertet.length,
      kpiStagniert: oekonomie != null && oekonomie.richtung !== "steigend",
    }),
    vorbereitung: hoehenTermin?.vorbereitung ?? null,
    // TAGE BIS ZUM LAGERBEGINN, nicht bis zum Wettkampf.
    //
    // Der Hoehenblock beginnt HOEHE_LAGER_AB_TAGE vor dem Rennen (16.3,
    // Woche -7). Die erste Fassung uebergab die Tage bis zum RENNEN — damit
    // stand der Hinweis "in 28 Tagen steht ein Hoehenaufenthalt an", waehrend
    // die Athletin laut derselben Zeitschiene schon in der Re-Akklimatisation
    // war. An 22 von 57 Fenstertagen war der Satz falsch.
    //
    // Einsteiger fallen raus, weil vorbereitungsLage fuer sie gar keine
    // Hoehenphase kennt — ein Hinweis auf ein Lager, das im Plan nicht
    // existiert, waere eine Ankuendigung ins Leere.
    tageBisLagerBeginn:
      hoehenTermin && profile.level !== "einsteiger"
        ? Math.round(
            (new Date(`${hoehenTermin.date}T00:00:00Z`).getTime() -
              new Date(`${today}T00:00:00Z`).getTime()) /
              86_400_000,
          ) - HOEHE_LAGER_AB_TAGE
        : null,
  });

  const tageswertHeute = tageswertVonHeute(profile.nutritionTargets, today);
  const flaschenhals = erkenneFlaschenhals({
    adhaerenz: bewertet.length > 0 ? erledigt / bewertet.length : null,
    geplanteTage: bewertet.length,
    // Kein Trend berechenbar heisst NICHT "stagniert" — das waere ein
    // Fehlalarm bei jedem Athleten mit wenigen Einheiten.
    kpiStagniert: oekonomie != null && oekonomie.richtung !== "steigend",
    schlafAuffaellig: overload.signals.find((s) => s.key === "sleep")?.active === true,
    // Das Screening zuerst — es rechnet ueber ein Wochenfenster gegen den
    // gerechneten Bedarf statt gegen den heutigen Tag und eine gespeicherte
    // Zielzahl.
    //
    // Der RUECKFALL auf die bisherige Tagespruefung bleibt bewusst stehen,
    // solange das Zufuhr-Signal nicht beurteilbar ist. 6.4 Punkt 3 verlangt nur
    // "Ernaehrungssignale auffaellig", nicht "TDEE-verifiziert" — und ohne den
    // Zweig koennte der Ernaehrungspfad von 6.4 fuer KEIN Konto mehr ausloesen,
    // weil die Zufuhr-Reihe heute bei allen vier blind ist. Das waere eine
    // strikte Verschlechterung.
    //
    // Der Tageswert nur, wenn er von HEUTE ist — ein Bedarf von einem
    // frueheren Trainingstag gegen das heute Gegessene waere ein Vergleich
    // zweier verschiedener Tage (renderNutritionTargets unterdrueckt ihn aus
    // demselben Grund).
    ernaehrungAuffaellig:
      reds.ernaehrung === "auffaellig" ||
      (reds.ernaehrung === "unbekannt" &&
        tageswertHeute != null &&
        mealsToday != null &&
        mealsToday.length > 0 &&
        mealsToday.reduce((s, m) => s + (m.calories ?? 0), 0) < tageswertHeute.calories * 0.7),
  });

  // 16.2: was heute wie viel zaehlt, haengt an der Phase. Ohne Erholungswert null, nicht 0: sonst stand bei
  // jedem Athleten ohne Messwerte (und an jedem Morgen vor der fertigen Nacht) eine Belastbarkeit von 10.
  const trainability = computeTrainability({
    phase: zyklusphase,
    trend,
    erholungScore: readiness.hasData ? readiness.score : null,
  });

  // R-68 / 8.7: Injury-Risk-Flag MIT muskuloskelettalem Muster — das
  // "volume"-Signal ist der muskuloskelettal gewichtete Volumensprung (15.4).
  // Nur dann wird der Kraft-Slot erhoeht statt gestrichen.
  const mskFlag = overload.level === "reduzieren" && overload.signals.some((s) => s.key === "volume" && s.active);
  const gateJeTag = new Map<string, GateWirkung>();
  const gateTage = [...plan]
    .filter((d) => d.date >= today)
    .slice(0, 3)
    .map((d) => {
      const typ = d.sessionTyp ?? sessionTypAusText(d.title, d.detail);
      const wirkung = gateFuerEinheit({
        typ,
        stress: stressHeute,
        returnToTraining,
        nfor: overload.nfor,
        mskFlag,
        erholungssignale,
        hrvZweiTageTief,
        krankheit: krankheit.lage === "keine" && krankheit.zustand === "wiedereinstieg" ? "wiedereinstieg" : krankheit.lage,
        trend,
        phase: zyklusphase,
      });
      // R-42/R-47: eine MX-Einheit kennt kein "eine Stufe runter". Ob es einen
      // Qualitaetsanteil der Ergaenzung zum Streichen gibt, entscheidet der
      // Plan selbst.
      //
      // NUR harte Ergaenzungs-Einheiten zaehlen. Hier stand `sessionTyp !==
      // "ruhe"`, also JEDE Nicht-MX-Einheit — damit galt auch die lockere
      // Rad-Grundlage und der Athletiktag als "zuerst streichbar". Genau diese
      // pauschale Lesart benennt 16.4.4 als beobachteten Fehler, und R-47
      // nennt seit v5 ausdruecklich die "Intensitaets-/Qualitaetsanteile der
      // Support-Sportart — nicht deren Z1/Z2-Grundlagenvolumen".
      //
      // Faellt Stufe 1 dadurch weg, greift die Leiter eine Stufe tiefer
      // (Motos reduzieren) — das ist die von R-47 vorgesehene Reihenfolge,
      // nicht ein Verlust.
      // Die staerkere Wirkung des Tages gilt (bei AM/PM zwei Zeilen).
      if (!gateJeTag.has(d.date) || wirkung.art !== "unveraendert") gateJeTag.set(d.date, wirkung);
      const text = gateText(wirkung, {
        istMx: istMxEinheit(d.title, d.detail),
        hatSupport: plan.some(
          (p) => !istMxEinheit(p.title, p.detail) && QUALITAET_SESSION_TYPEN.has(p.sessionTyp ?? ""),
        ),
      });
      return `- ${d.date} "${d.title}" [${typ}]: ${text || "unveraendert lassen"}`;
    });
  // Das Regel-Register hinter den IDs — sonst sind "[R-14]" & Co. für den
  // Coach nur Buchstaben. Der Architektur-Grundsatz des Dokuments (v3) sieht
  // Abschnitt 0.2 ausdrücklich als seine Reasoning-Grundlage vor: wir rechnen
  // die Empfehlung, er wägt sie ab und formuliert. Rund 250 Tokens im
  // gecachten Prefix — deutlich billiger als der ganze Abschnitt 5, der aus
  // demselben Grund in Session 35 rausgeflogen ist.
  // R-35: das Wochenskelett und — wichtiger — ob der aktuelle Plan ihm folgt.
  //
  // Der Abgleich ist die EINZIGE Kontrolle, die es gibt: fuer Athleten mit
  // individuellem Plan laeuft der deterministische Fallback gar nicht, das
  // Skelett wirkt dort ausschliesslich ueber den Prompt. Ob das Modell ihm
  // gefolgt ist, wuesste sonst niemand.
  //
  // Bewusst BERICHTEN statt MUTIEREN: einen fehlenden Skelett-Tag nachtraeglich
  // einzufuegen wuerde gegen die Abwaegung arbeiten, die das Modell aus
  // Wettkampf, Lager, Testwoche und Ueberlastung gerade getroffen hat.
  const skelettBlock = renderSkelett(
    profile.trainingSkeleton,
    skelettAbgleich(profile.trainingSkeleton, plan, {
      // Bewusst ohne Import aus lib/plan.ts: das waere ein Zyklus (plan.ts
      // importiert buildAthleteContext von hier), und ein Zyklus liefert zur
      // Laufzeit je nach Auswertungsreihenfolge undefined statt der Funktion.
      // Fuer den ABGLEICH ist die Blockwoche ohnehin unerheblich — er meldet
      // nur Ruhetag-Konflikte und verschobene fixe Termine, nicht ob eine
      // harte Einheit HIT oder Schwelle heisst.
      blockwoche: false,
      taper: zyklusphase === "taper",
      //  faellt hier weg: skelettAbgleich hat es nie gelesen, und
      // dieser Aufruf berechnete zyklusLage ein zweites Mal mit denselben
      // Argumenten fuer einen Wert, den niemand ausgewertet hat.
      level: profile.level,
    }),
    // Einmalige Ausfaelle fester Termine ab heute — damit die Planung sie
    // kennt und nicht aus dem Skelett wieder einplant.
    today,
  );
  // ── DER SPORTARTWECHSEL (lib/sportwechsel.ts, Fynns Delta vom 14.11.2026) ──────
  //
  // Was eine abgelegte Sportart noch nennt (Rahmenbedingungen, Gedaechtnis, Wettkampf-
  // kalender, Serien), steht als "von vor dem Wechsel" da, statt weiter zu steuern —
  // gerechnet gegen die Sportarten von heute und das Wochenskelett. Nach 28 Tagen leer.
  const wechsel = profile.letzterSportwechsel ?? null;
  let sportwechselText = "";
  if (sportwechselLaeuft(wechsel, today)) {
    const familien = abgelegteFamilien(wechsel, [profile.sport, ...(profile.secondarySports ?? [])], profile.trainingSkeleton);
    sportwechselText = sportwechselBlock({
      ereignis: wechsel,
      heute: today,
      familien,
      bezuege: sportBezuege({
        ereignis: wechsel,
        familien,
        heute: today,
        rahmen: profile.constraints,
        vorlieben: profile.preferences,
        anweisungen: profile.methodologyPreference,
        gedaechtnis: memory,
        rennen: races,
        serien: geplant ?? [],
      }),
      kontingent: neuesKontingentFuer(),
    }).trim();
  }
  // Das Kontingent harter Einheiten fuer die Sportarten von heute, ohne die gespeicherten
  // Wochenzahlen: derselbe Pruef-Kontext wie Wochenvertrag, /plan und Neuaufbau
  // (lib/planPruefKontext.ts), nur mit einem Skelett ohne Wochenregeln. Ein Zusatz: faellt die
  // Rechnung aus, steht der Block ohne die Zahl da.
  function neuesKontingentFuer(): NeuesKontingent | null {
    try {
      const skelett = normalisiereSkelett(profile.trainingSkeleton);
      const ohneZahlen = skelett ? normalisiereSkelett({ ...skelett, wochenregeln: [] }) : null;
      const montag = wochenMontag(today);
      const q = baueWochenKontext({
        profile: {
          sport: profile.sport,
          level: (profile.level ?? "amateur") as Level,
          memberSince: profile.memberSince,
          birthYear: profile.birthYear ?? null,
          weeklyGoalHours: profile.weeklyGoalHours,
          trainingSkeleton: ohneZahlen,
          fundament: profile.fundament ?? null,
          setupCompletedAt: profile.setupCompletedAt ?? null,
          sourcePriority: profile.sourcePriority ?? null,
          beschwerden: profile.beschwerden ?? null,
          // Nur das Soll der Woche ist gefragt, keine Zielwerte.
          performanceSettings: null,
          // Das Soll haengt an der gelernten Erholung (lib/erholungsfaehigkeit.ts) wie im Pruef-Kontext.
          erholung: profile.erholung ?? null,
        },
        races: races.map((r) => ({ ...r, priority: r.priority as "A" | "B" | "C" })) as Race[],
        heute: today,
        aktivitaeten: einheiten,
        krankheit,
        terminTage: [],
        rennserien: params.rennserien,
        bestaetigteWochen: [],
      }).soll(montag, shiftIsoDate(montag, 6)).qualitaet;
      if (!q) return null;
      const offen = new Set(offeneWochenzahlen(skelett).map((z) => z.text));
      const abmachungen = (skelett?.wochenregeln ?? [])
        .filter((r) => (r.typ === "qualitaet" || r.typ === "vo2max") && (r.bis == null || r.bis >= today))
        .map((r) => wochenregelLabel(r))
        .map((text) => ({ text, offen: offen.has(text) }));
      return { min: q.min, max: q.max, sportName: sportLabel(profile.sport), stunden: profile.weeklyGoalHours ?? null, abmachungen };
    } catch (err) {
      console.error("Sportwechsel: Kontingent nicht gerechnet:", err);
      return null;
    }
  }

  // ── 4.1 / R-41 + R-43: Mehrsport-Koordination ────────────────────────────
  //
  // Leer bei einer Sportart — der Block kostet dann nichts. Die Befunde
  // beziehen sich auf die naechsten sieben Tage: eine Regel ueber "eine
  // fuehrende Disziplin pro ZYKLUS-WOCHE" laesst sich nur wochenweise pruefen.
  // R-58 / 16.4.9: das Limiter-Profil ueber sechs Dimensionen.
  //
  // NUR IN DER TESTWOCHE. 16.4.9 Punkt 2 sagt ausdruecklich 'einmal pro
  // Zyklus, an Test-/Deload-Wochen gekoppelt (3.2)' — ein Trend ueber
  // Wochen aendert sich nicht von Dienstag auf Mittwoch, und taeglich
  // waere es Rauschen im Kontext.
  //
  // Die Reihen kommen aus dem, was ohnehin vorliegt. Wo nichts vorliegt,
  // bleibt die Saeule ausdruecklich unbeurteilt statt schwach.
  const mxLimiter = (() => {
    if (profile.sport !== "mx") return "";
    // In der Rennserie gibt es keinen Zyklus und damit keine Testwoche (R-85).
    if (serieAktiv || !zyklusLage(profile.memberSince, today, zyklusLevel).testwoche) return "";

    const mxEinheiten = einheiten
      .filter((a) => istMxAufzeichnung(a.type, a.title))
      .slice(0, 12)
      .reverse(); // aelteste zuerst, damit der Trend in die richtige Richtung zeigt

    const kennzahlen = mxEinheiten.map((a) => rundenKennzahlen(a.garminDetail?.runden));
    const griffe = mxEinheiten.map((a) => werteGripAus(a.mxMessung));

    const profil = limiterProfil({
      // Readiness: Schlaf als bestverfuegbarer Stellvertreter der Tagesform.
      readiness: healthDays
        .slice(0, 28)
        .reverse()
        .map((h) => h.sleepHours)
        .filter((v): v is number => typeof v === "number"),
      // Cardio: die Oekonomie der Support-Einheiten (5.7), aus derselben Reihe wie der Trend. Vorher
      // standen hier Laufen und Rad gemischt, das Tempo je Herzschlag ist dort nicht vergleichbar.
      cardio: ohneForm ? [] : efVergleichsreihe(efEintraege).slice(-12).map((e) => e.efficiencyFactor as number),
      // Kraft: Athletikeinheiten je Woche (8). Selbst gezaehlt statt ueber
      // wochenSummen — die kennt nur Minuten und Einheiten insgesamt, und
      // 'mehr Stunden' ist bei Athletik nicht 'mehr Kraft'.
      kraft: Array.from({ length: 6 }, (_, w) => {
        const bis = shiftIsoDate(today, -w * 7);
        const von = shiftIsoDate(bis, -6);
        return einheiten.filter(
          (a) => a.date >= von && a.date <= bis && istKraftEinheit(a.type),
        ).length;
      }).reverse(),
      // MX-Muskulatur: Griffkraft-Erholung nach zehn Minuten (16.4.6).
      mxMuskulatur: griffe
        .map((g) => g?.recoveryLinks ?? g?.recoveryRechts)
        .filter((v): v is number => typeof v === "number"),
      // MX-Leistung: Lap Decay (16.4.8) — niedriger ist besser.
      mxLeistung: kennzahlen
        .map((k) => k?.lapDecayPct)
        .filter((v): v is number => typeof v === "number"),
      // MX-Kontrolle: Streuung der Rundenzeiten — niedriger ist besser.
      mxKontrolle: kennzahlen
        .map((k) => k?.cvPct)
        .filter((v): v is number => typeof v === "number"),
    });

    return "## MX-Limiter-Profil (16.4.9, Testwoche)" + "\n" + profil.text;
  })();

  // R-54 / 16.4.7: die eine datenabhaengige Auswahl-Regel der MX-Bibliothek.
  //
  // Der Katalog selbst steht im Framework-Block (mxBibliothekBlock); hier
  // entsteht nur die Entscheidung, die ohne Daten nicht zu treffen ist:
  // "bei normaler Readiness und hoher Cardio-Vorlast der letzten 48-72h
  // Technik/Starts statt eines ZUSAETZLICHEN Race Moto". Gemessen gegen die
  // EIGENE Norm des Athleten, nicht gegen einen Gruppenwert — und nur als
  // Hinweis, nicht als Sperre: die Motos selbst bleiben stehen, sonst waere
  // es die Reduktion, die R-53 ausdruecklich verbietet.
  const mxHinweis = (() => {
    if (profile.sport !== "mx") return "";
    const summe = (von: number, bis: number) => {
      let s = 0;
      for (let i = von; i < bis; i++) s += dailyLoadByDate.get(shiftIsoDate(today, -i)) ?? 0;
      return s;
    };
    const letzte = summe(0, CARDIO_VORLAST_TAGE);
    // Norm: dieselbe Fensterlaenge, die drei Wochen davor.
    const vergleich = [1, 2, 3].map((w) => summe(w * 7, w * 7 + CARDIO_VORLAST_TAGE));
    const norm = vergleich.reduce((a, b) => a + b, 0) / vergleich.length;
    const text = mxSessionHinweis({
      lastLetzteTage: letzte,
      normLetzteTage: norm,
      ueberlastung: overload.level,
    });
    return text ? "## MX-Sessionwahl heute" + "\n" + text : "";
  })();

  // R-82 / 16.4.10: das Arm-Pump-Protokoll samt Wirkungspruefung am
  // Grip-Decay-Trend (16.4.6). Der volle Baustein nur bei der Planung; im
  // Chat nur die Wirkung, und die nur mit Messungen — ohne Hand-Dynamometer
  // (der Normalfall) kostet der Block dort nichts. Der kurze Satz steht ohnehin
  // im Kraft-Satz des Framework-Blocks.
  const mxArmPump = (() => {
    if (profile.sport !== "mx") return "";
    const messungen = einheiten
      .filter((a) => istMxAufzeichnung(a.type, a.title))
      .map((a) => {
        const g = werteGripAus(a.mxMessung);
        const seiten = [g?.decayLinks, g?.decayRechts].filter((v): v is number => typeof v === "number");
        return seiten.length > 0 ? { date: a.date, decayPct: seiten.reduce((x, y) => x + y, 0) / seiten.length } : null;
      })
      .filter((x): x is { date: string; decayPct: number } => x != null);
    const trend = gripDecayTrend(messungen, today);
    if (!compact) return armPumpBlock(trend);
    return trend ? `## Arm-Pump-Protokoll (R-82)\nWirkung: ${trend.text}` : "";
  })();

  // Sportarten ohne eigene Texte im Code (Rudern als Zweitsportart): ihre Zeilen kommen aus dem Profil.
  const profilText = profilBlock([profile.sport, ...(profile.secondarySports ?? [])], profile.level);
  const mehrsportBlock = (() => {
    // Eine Sportart, die eine feste Regel die naechsten sieben Tage sperrt («bis 10. Januar kein Rad»),
    // zaehlt hier nicht mit: sonst verlangte dieser Block jede Woche das Rad, das er nicht hat.
    const naechste = Array.from({ length: 7 }, (_, i) => shiftIsoDate(today, i));
    const geht = (s: string) => {
      const k = sportSchluessel(s);
      return k == null || immerGesperrt({ title: titelDerSportart(k, s), detail: "", sessionTyp: "z1z2" }, naechste, profile.trainingSkeleton?.festeRegeln) == null;
    };
    const weitere = Array.isArray(profile.secondarySports) ? profile.secondarySports.filter(geht) : profile.secondarySports;
    const disziplinen = disziplinenVon(profile.sport, weitere).filter(geht);
    const mehrsport = istMehrsport(profile.sport, weitere);
    if (!mehrsport) return "";
    // In der MX-Rennserie gibt es keine Blockwoche (R-85, 3:1 ausgesetzt).
    const blockwoche = !serieAktiv && istBlockwoche(profile.memberSince, today, zyklusLevel, profile.sport, blockOption);
    // wochenstunden mit: R-51 (1.1) hebt das Kontingent bei niedrigem
    // Volumen an — ohne den Wert meldete die Pruefung genau die Anzahl als
    // Ueberschreitung, die R-51 vorschreibt. Der Masters-Deckel mit: sonst nennt
    // dieser Block "3", die Masters-Zeile im selben Kontext "hoechstens 2". In der
    // Entlastungswoche wird die Intensitaet nur kurz angetippt: dort eine (Pruefer-Befund
    // 16.11.2026: "Kontingent 3" neben "Intensitaet nur kurz antippen").
    const entlastung = !serieAktiv && zyklusLage(profile.memberSince, today, zyklusLevel).testwoche;
    // Langsame Erholung (lib/erholungsfaehigkeit.ts) deckelt wie ab 45, sonst nennt dieser Block
    // eine andere Zahl als der Katalog im Framework-Block.
    const hartTageMax = entlastung
      ? 1
      : mastersRahmen({ alter: alterJahre, sport: profile.sport, level: zyklusLevel, wochenstunden: profile.weeklyGoalHours, blockOption }) != null ||
          erholtLangsam(profile.erholung, today, profile.sport)
        ? HARTE_TAGE_MAX
        : undefined;
    // Das Level des Zyklus: in der Fundamentphase das der Einsteiger (eine harte Einheit),
    // dieselbe Zahl wie der Wochenvertrag.
    // MX ausserhalb einer Rennserie: dasselbe Fenster nach Fahrtagen wie im Wochenvertrag (R-109).
    const mxFenster = profile.sport === "mx" && !serieAktiv ? mxFensterFuer({ wochenstunden: profile.weeklyGoalHours, level: zyklusLevel }) : null;
    const regeln = mehrsportRegeln({
      sport: profile.sport,
      level: zyklusLevel,
      disziplinen,
      mehrsport,
      mxFenster,
      blockwoche,
      wochenstunden: profile.weeklyGoalHours,
      hartTageMax,
      blockmodell: blockmodellHeute,
    });
    // Sperrt eine gemeldete Beschwerde die Hauptsportart, darf der Reiz in eine andere (R-41 Teil 3 schweigt).
    const hauptsportGesperrt = beschwerdeAusnahme(profile.beschwerden, today, profile.sport)?.gilt.includes("qualitaet") || !geht(profile.sport);
    // Sieben TAGE, nicht sieben Zeilen (28.12.2026): mit zwei Einheiten an einem Tag fiel der Sonntag heraus,
    // und hier stand «keine Einheit fuer running», waehrend der Lauf am Sonntag im Plan stand.
    const befunde = pruefeMehrsportWoche(
      plan.filter((d) => d.date >= today && d.date < shiftIsoDate(today, 7)).map((d) => ({
        date: d.date,
        title: d.title,
        sessionTyp: d.sessionTyp,
        watchSport: d.watchSport,
      })),
      { sport: profile.sport, level: zyklusLevel, blockwoche, mehrsport, disziplinen, mxFenster, hauptsportGesperrt, wochenstunden: profile.weeklyGoalHours, hartTageMax, blockmodell: blockmodellHeute },
    );
    return befunde.length > 0
      ? `${regeln}\nAktueller Plan: ${befunde.map((b) => `${b.text} [${b.regel}]`).join(" ")}`
      : regeln;
  })();

  // R-85 / 16.4.11: die MX-Rennserie — was gerade gilt (Serie mit Schablone oder
  // Uebergang mit Bike-Pause) und welche als naechste kommt. Leer ohne Serie. Die
  // Renntage sind die MX-Wettkaempfe im Zeitraum des Markers.
  const rennserieText = rennserieBlock(serien, races, today);

  // ── GEMEINSAME EINHEITEN (Trainingspartner, Runclubs) ────────────────────
  //
  // Punkt 7 des Auftrags: die Zeile, die dem Coach sagt, dass Mittwoch 18:30
  // zu zweit stattfindet — damit er "6x3 Min hart nach eigenem Gefuehl" gibt
  // statt "6x1000 in 4:00". Dazu der Eigen-Check (E5 Fall B) fuer die Tage,
  // fuer die ein Gate-Urteil vorliegt: passt die Verabredung noch zu Plan und
  // Zustand? Wenn nicht, fragt der Coach SEINEN Athleten (halten / kleiner /
  // absagen) — die App schickt von sich aus nichts an den Partner.
  const gemeinsamBlock = (() => {
    const termine = gemeinsameTermine ?? [...plan, ...(roughPlan ?? [])].flatMap(gemListe);
    const text = renderGemeinsameTermine(termine, { heute: today, tage: 14 });
    if (!text) return "";
    const checks = termine
      .filter((t) => istAktiv(t) && gateJeTag.has(t.datum))
      .map((t) => {
        const zeilen = plan.filter((p) => p.date === t.datum);
        const traeger =
          zeilen.find((p) => decktTerminAb({ title: p.title, detail: p.detail, startTime: p.startTime ?? null }, t)) ?? zeilen[0];
        const eigen = traeger ? { kategorie: kategorieAus(traeger), dauerMin: traeger.durationMin ?? null } : null;
        const w = gateJeTag.get(t.datum) ?? null;
        const check = pruefeVerabredung(t, eigen, w ? { art: w.art, grund: "grund" in w ? w.grund : null } : null);
        const satz = eigenCheckText(check);
        return satz ? `- ${t.datum} ${terminTitel(t)}: ${satz}` : null;
      })
      .filter((z): z is string => Boolean(z));
    return checks.length > 0 ? `${text}\nEIGEN-CHECK (deine Verabredung gegen deinen Plan und dein Gate):\n${checks.join("\n")}` : text;
  })();

  const gateUebersicht =
    gateTage.length > 0
      ? [
          gateTage.join("\n"),
          "Grundregel: locker (z1z2) wird NUR bei Wiedereinstieg oder Overreaching-Verdacht angefasst, sonst nie.",
          "",
          "Diese Empfehlung ist gerechnet, nicht geraten — die Regel dahinter steht in eckigen Klammern:",
          tagesGateRegeln(),
          "Weiche davon ab, wenn der Athlet dir etwas sagt, das die Zahlen nicht wissen — und sag dann, warum.",
        ].join("\n")
      : "Keine geplanten Einheiten in den naechsten Tagen.";


  const kontextText = `## Athlet
${[
  // secondarySports ist jsonb OHNE Default — in Produktion stand bei einem
  // Konto mit abgeschlossenem Kennenlernen null, und `.length` warf hier.
  // Betroffen war JEDER Kontext-Aufbau dieses Athleten: Chat, Morgennachricht,
  // Post-Workout. Gefunden vom Gleichheits-Test aus Phase 3, der den echten
  // Kontext baut statt ihn nachzubilden.
  `${profile.name}, ${sportLabel(profile.sport)}${
    (profile.secondarySports?.length ?? 0) > 0
      ? ` + ${profile.secondarySports!.map(sportLabel).join(" + ")} (hybrid)`
      : ""
  }/${levelLabel(profile.level)}, ${profile.city}`,
  // Nur am Geburtstag, sonst leer. In SEINER Zone, wie der Gruss selbst
  // (lib/geburtstagsgruss.ts): der Tag gehoert ihm, nicht dem Server.
  geburtstagsZeile(profile.birthDate, todayIsoIn(profile.timezone)),
  // NULL heisst "nie gefragt" und ist eine Aufforderung, 0 heisst "bewusst
  // offen" — vorher war beides dasselbe und der Coach konnte die Luecke nicht
  // von einer Entscheidung unterscheiden.
  `Wochenbudget: ${
    profile.weeklyGoalHours == null
      ? "noch nicht gefragt — frag danach"
      : profile.weeklyGoalHours > 0
        ? `${profile.weeklyGoalHours} h`
        : "offen — du bestimmst das Volumen selbst"
  }`,
  // ── KOERPERDATEN: SCHREIBBAR, ABER NIE LESBAR ────────────────────────────
  //
  // update_athlete_settings kann birthDate, heightCm und sex setzen; im
  // Kontext standen sie nie. Der Coach konnte also nicht sehen, was noch
  // fehlt — und der Kalorienbedarf (6.5) blieb dauerhaft unbestimmbar, ohne
  // dass irgendwo stand warum. Die Zeile erscheint nur, wenn es etwas zu
  // sagen gibt.
  koerperZeile(profile),
  // §2: Trainingsalter ist NICHT dasselbe wie Level — es bestimmt, wie schnell
  // der Koerper adaptiert und ob Blockperiodisierung ueberhaupt passt. Fehlt
  // es, steht das ausdruecklich da, sonst behandelt der Coach einen Athleten
  // mit acht Jahren Erfahrung wie einen Einsteiger, ohne es zu merken.
  profile.trainingAgeYears != null
    ? `Trainingsalter: ${profile.trainingAgeYears === 0 ? "faengt gerade an" : `${profile.trainingAgeYears} Jahre systematisch`}`
    : "Trainingsalter: nicht bekannt — bei Gelegenheit fragen (update_athlete_settings)",
  // Ueber 10 h: ob der vierte Reiz als Double-Threshold-Tag frei ist (lib/steuergroessen.ts).
  steuergroessenZeile({ trainingAgeYears: profile.trainingAgeYears, wochenstunden: profile.weeklyGoalHours, performanceSettings: profile.performanceSettings }),
  // Die gelernte Erholungsfaehigkeit (lib/erholungsfaehigkeit.ts), nur mit einer Stufe.
  erholungZeile(profile.erholung, today, profile.sport),
  // Nur MX: welche Fahrtage der Athlet zu- oder abgesagt hat (lib/verfuegbarkeit.ts).
  profile.sport === "mx" ? verfuegbarkeitZeile(profile.verfuegbarkeit, today) : null,
  profile.sport === "mx" ? KRAFT_FAHRTAG_REGEL : null,
  profile.goal && `Ziel: ${profile.goal}`,
  // `experience` ist RAUS: die Spalte wird ausser beim Anlegen des Profils
  // (mit Leerstring) nirgends beschrieben — kein Werkzeug, kein Formular. Die
  // Zeile konnte also bei keinem Athleten je erscheinen und taeuschte im Code
  // eine Faehigkeit vor, die es nicht gibt. Dieselbe Frage beantwortet
  // trainingAgeYears praeziser, und das steht zwei Zeilen weiter oben.
  // Die Spalte selbst bleibt (Migrations-Lektion: nie im selben Schritt droppen).
  profile.constraints && `Rahmen: ${profile.constraints}`,
  profile.preferences && `Vorlieben: ${profile.preferences}`,
  // Phase 5: die vierte Stil-Achse — und die einzige, die nicht nur den Ton
  // betrifft. Sie steht hier statt im Stil-Suffix, weil sie ein DATUM ueber
  // den Athleten ist wie Wochenbudget oder Vorlieben, keine Anweisung, wie
  // geredet wird. Damit gilt sie auch dort, wo es gar keinen Suffix gibt.
  //
  // Die Zeile steht auch bei "ausgewogen" da: sonst hat eine Bitte wie "mach
  // es haerter" keinen Bezugspunkt, und der Coach kann nicht sagen, wo der
  // Athlet gerade steht.
  ansatzZeile(stilFuer(profile).approach),
]
  .filter(Boolean)
  .join("\n")}
${
  // Ziel und Rennkalender in der Hauptsportart, wenn sie keine reine Ausdauersportart ist
  // (lib/hauptsportZiel.ts): nur, wenn etwas fehlt, und nur im vollen Kontext.
  (() => {
    if (compact) return "";
    const block = hauptsportZielBlock(hauptsportZielLage({ sport: profile.sport, goal: profile.goal, heute: today, races, serien: params.rennserien }));
    return block ? `\n${block}\n` : "";
  })()
}
## Gedächtnis
${
  compact
    ? // Unabhaengig von der Frage, damit der Block im Cache bleibt. Was zur Frage passt und
      // hier nicht ganz steht, haengt jetztBlock an die Nachricht.
      gespraechsGedaechtnis(memory).text
    : planungsGedaechtnis(memory).text
}

${`## Anweisungen des Athleten\n${profile.methodologyPreference || "(Er hat dir noch keine gegeben. Frag im Gespraech danach, wenn es sich anbietet — nicht als Formularaufgabe.)"}\n`}
## Letzte Trainings
${acts}

## Gesundheitsdaten
${health}
${
  // ── EIN WERT, EIN NAME (R-142) ───────────────────────────────────────────
  //
  // Auf /analytics steht daneben die "Abweichung von deiner Norm"
  // (computeTrainingReadiness, Z-Wert gegen 60 Tage): eine andere Frage, darum
  // ein anderer Name. Was die Uhr selbst ueber seine Erholung urteilt, steht
  // in keinem Kontext mehr: der Coach bekommt es nur, wenn er danach fragt
  // (lib/uhrwerte.ts).
  erholungHeuteZeile(readiness, nachtTag)
}${
  // Der zweite Bezug neben der Norm der letzten Wochen (R-129). Nur, solange der Anlass laeuft: was er
  // schon gesagt hat, wiederholt er nicht. Der Planlauf braucht es nicht, am Plan aendert es nichts.
  compact && profile.langzeitBasis?.gemeldet ? `\n${langzeitZeile(profile.langzeitBasis)}` : ""
}${messreihenText && `\n\n${messreihenText}`}

${
  // Mahlzeitenliste und Ernaehrungsregeln stehen NUR hier, wenn dieser Kontext
  // ohnehin bei jeder Nachricht neu gebaut wird (proaktive Pfade). Im Chat
  // (ohneJetzt) wandern sie in den fluechtigen Block hinter den Cache-Grenzen —
  // siehe ernaehrungFluechtig(). Grund: beide aendern sich, sobald der Coach
  // per log_meal eine Mahlzeit erfasst, und das ist das meistgenutzte Werkzeug.
  // Im gecachten Prefix kostete jede erfasste Mahlzeit eine Neuschreibung von
  // rund 8'500 Tokens (gemessen: 0.034 statt 0.002 Dollar fuer die naechste
  // Nachricht).
  ohneJetzt ? "" : `${ernaehrungText}\n`
}${renderNutritionTargets(profile.nutritionTargets)}${
  // Seine Einstellung auf /coach (lib/essensvorschlag.ts) — nur, wenn er
  // umgestellt hat: der Standard ist, was die Regeln im Basisblock ohnehin
  // beschreiben. Mit der Zeile weiss der Coach, warum der Morgengruss
  // schweigt, und was er im Chat zusagen kann ("ab jetzt wieder morgens").
  loeseEssenHinweise(profile.essenHinweise) !== ESSEN_HINWEISE_STANDARD
    ? `\nEssen und Trinken von dir aus: ${essenHinweiseText(loeseEssenHinweise(profile.essenHinweise))} (seine Einstellung auf /coach).`
    : ""
}${
  // R-136: der Code streicht, was trotzdem kommt. Mit der Zeile schreibt er es gleich richtig.
  profile.textVorlieben?.length ? `\n${vorliebenZeile(profile.textVorlieben)}` : ""
}${
  // Der Wochen-Ernaehrungsplan — im gecachten Teil: er aendert sich einmal pro
  // Woche (oder wenn der Coach eine Mahlzeit tauscht), nicht mit jeder
  // erfassten Mahlzeit wie die Liste darueber.
  essplan !== undefined
    ? "\n\n" +
      essplanKontextBlock({
        versandtag: profile.essplanVersandtag,
        vorlieben: profile.ernaehrungVorlieben,
        spur: profile.essplanSpur,
        plan: essplan,
        heute: todayIsoIn(profile.timezone),
      })
    : ""
}

## Trainingslast
${
  latestLoad
    ? // Der TREND gehoert dazu, nicht nur der Absolutwert (Abschnitt 5.1):
      // "TSB von -14 auf -8 ist eine Erholung in Gang". Ohne die Richtung
      // behandelt das Modell "wird gerade besser" wie "wird gerade
      // schlechter" — und genau darauf beruht die Gating-Regel aus 16.1.
      `${ohneForm ? FORM_OFFEN.replace(/\.$/, "") : `Fitness ${latestLoad.ctl}, Ermuedung ${latestLoad.atl}, ${trend.text || `Form ${latestLoad.tsb}`}`}${acwr != null ? `, Load Ratio ${acwr}${acwrOk ? "" : ` (${ACWR_NICHT_TRAGFAEHIG})`}` : ""}${rampRate != null ? `, Ramp ${rampRate}/Woche${rampOk ? "" : ` (${RAMPE_NICHT_TRAGFAEHIG})`}` : ""}, Verletzungsrisiko ${injuryRisk.score}/100 (${injuryRisk.label}). Aus Herzfrequenz geschaetzt (hrTSS).` +
      // R-05: die Ramp Rate stand bisher nur als Zahl da. Das Urteil dazu
      // (bis 5 unauffaellig, ab 7 Verletzungsrisiko) lag als Konstante in
      // lib/zyklus.ts und wurde von niemandem gelesen. Erscheint nur, wenn es
      // etwas zu sagen hat — im Normalfall null und damit kostenlos.
      // Und nur, wo sie etwas sagt: in den ersten sechs Wochen Daten steigt die Fitness immer steil.
      (rampOk && rampUrteil(rampRate) ? ` ${rampUrteil(rampRate)}` : "")
    : "Noch zu wenig Daten."
}${
  // 16.2: im Aufbau traegt die Erholung rund 90 %, im Taper dominiert die Form.
  // Das ist der Kern des Abschnitts: eine tiefe Form im Aufbau ist normal,
  // dieselbe tiefe Form drei Tage vor dem Wettkampf ist ein Problem. Bis zum
  // 24.12.2026 stand hier dazu eine eigene Zahl von 100 — eine zweite Skala
  // neben der Erholung, und der Coach nannte beide (R-142).
  trainability.score != null ? `\nWas er heute vertraegt, gewichtest du so (${trainability.begruendung}). Dafuer gibt es keine eigene Zahl.` : ""
}${hoehenmeterText ? `\n${hoehenmeterText}` : ""}${distanzSpitze ? `\n${distanzSpitze}` : ""}
${garmin ? `
${/* Tageszaehler haengen an `ohneJetzt`, NICHT an `compact`: nur wenn es einen
      fluechtigen Block gibt (Chat), duerfen sie hier fehlen — dort stehen sie
      dann in renderGarminAktuell(). Vorher hingen sie an `compact` und fielen
      damit auch in den proaktiven Nachrichten weg, die gar keinen fluechtigen
      Block haben: Schritte, Intensitaetsminuten, Stress und Trinkmenge kamen
      NIRGENDS beim Coach an. */
""}${renderGarminSnapshot(garmin, { ohneTageszaehler: ohneJetzt, reihenfolge })}
` : ""}${
  // Die eigene Prognose gibt es nur fuers Laufen: wer Rad zuerst hat, liest
  // sie weiter unten (vor den aerztlichen Einschraenkungen), sonst hier.
  eigenePrognoseText && !radZuerst ? `\n${eigenePrognoseText}\n` : ""
}
${verbundeneApps ? `
## Verbundene Apps
${renderVerbundeneApps(verbundeneApps, kanalVerbindbar("whatsapp", { admin: hatAdminZugang(profile.role) }))}
` : ""}## Leistungsschwellen
${
  // Nur gesetzte Werte — "nicht gesetzt" sechsmal zu wiederholen kostet bei
  // JEDER Nachricht, ohne dem Coach etwas zu sagen, was er nicht auch am
  // Fehlen erkennt.
  // Je Sportart beisammen, die eigene zuerst (lib/sportreihe.ts) — vorher fest
  // Rad zuerst, auch fuer Laeufer.
  (() => {
    // Das Protokoll des letzten Tests steht beim Wert, den es ergab (lib/thresholds.ts
    // protokollDerSchwelle): pro Athlet dasselbe Protokoll beibehalten (Fynns Delta vom 14.11.2026).
    const protokoll = (feld: "ftpWatts" | "thresholdPaceMinPerKm") => {
      const p = protokollDerSchwelle(schwellen, feld);
      return p ? ` (${TEST_PROTOKOLLE[p].label}; den naechsten Test mit demselben Protokoll)` : "";
    };
    // Ein geschaetzter oder angezweifelter Wert ist keine Vorgabe. Ohne den Vermerk hier las der Coach «Schwellenpace
    // 5:12» und nannte sie als Tempo, zwei Zeilen ueber «KEINE Pace» (Probe vom 26.12.2026).
    const vermerk = (grund: string | undefined) => (grund ? ` (nicht als Vorgabe: siehe "## Zielbänder")` : "");
    const rad = [schwellen?.ftpWatts && `FTP Rad ${schwellen.ftpWatts}W${vermerk(ohneWerte.rad)}${protokoll("ftpWatts")}`, schwellen?.lthrRide && `LTHR Rad ${schwellen.lthrRide}bpm`];
    const lauf = [
      schwellen?.lthrRun && `LTHR Lauf ${schwellen.lthrRun}bpm`,
      // Als m:ss, nie dezimal: "4.75 min/km" liest ein Modell so leicht als
      // 4:75 wie ein Mensch — und die Seite zeigt denselben Wert als 4:45.
      schwellen?.thresholdPaceMinPerKm && `Schwellenpace ${formatPace(schwellen.thresholdPaceMinPerKm)}${vermerk(ohneWerte.lauf)}${protokoll("thresholdPaceMinPerKm")}`,
      schwellen?.strydCpWatts && `Stryd CP ${schwellen.strydCpWatts}W`,
    ];
    return [...(radZuerst ? [...rad, ...lauf] : [...lauf, ...rad]), schwellen?.preferPowerTargets && "bevorzugt Watt-Ziele auf der Uhr", pulsmessungZeile(schwellen)]
      .filter(Boolean)
      .join(" · ");
  })() || "Keine gesetzt. Rechne keine aus einer Einheit aus: eine Schwelle kommt aus einem Test oder von ihm."
}${schwellenPruefen ? `\n\n${schwellenPruefen}` : ""}
${
  // Die Zielbaender aus dem letzten Test (lib/zielBaender.ts): die Zahlen, die der Coach in
  // Einheiten schreiben darf — im Chat (edit_planned_workouts) wie in der Planung. Gerechnet,
  // nicht vom Modell: vorher stand fuer Bossi-Intervalle eine Grundlast ueber dem VO2max-Band.
  (() => {
    // Was er nicht sieht (kein Leistungsmesser) oder was gerade in Klaerung ist, bekommt keine
    // Zahl (lib/messbar.ts, lib/schwellenPruefung.ts, 23.12.2026).
    const block = zielbaenderBlock(zielbaenderAus(schwellen, ohneWerte));
    return block ? `${block}\n` : "";
  })()
}${
  // ── §6: DIE FORMEL DARF DIE REALITAET NICHT UEBERSTIMMEN ─────────────────
  //
  // Direkt unter den Leistungsschwellen, und das ist Absicht: die Zeile
  // darueber ist eine FORMEL-Grundlage (Prozent der Schwelle), die Zeilen
  // darunter sind gemessene Wirklichkeit. Stehen sie auseinander, soll das
  // Modell den Widerspruch SEHEN, statt die Formel unbesehen auszurechnen —
  // genau daran hingen die gemeldeten "Paces, die nicht zum Leistungsniveau
  // passen".
  //
  // NUR bei der Plan-Erstellung (!compact). Im Chat waere das ein weiterer
  // Block im gecachten Prefix, der sich mit jeder synchronisierten Einheit
  // aendert — und die Zahlen braucht dort niemand, weil der Chat keine
  // Zielbaender erzeugt.
  compact
    ? ""
    : `\n${renderTrainingsRealitaet(realitaet!, {
        // Die zwei Angaben, aus denen sich eine Vorgeschichte ueberhaupt
        // ableiten liesse — sonst erfindet das Modell eine (belegt: "Woche 12
        // deiner Vorbereitung" bei einem zehn Minuten alten Konto).
        mitgliedSeitTagen: profile.memberSince
          ? Math.max(0, Math.floor((Date.now() - new Date(profile.memberSince).getTime()) / 86400_000))
          : null,
        ersteEinheit: einheiten.reduce<string | null>(
          (aeltest, a) => (a.date && (!aeltest || a.date < aeltest) ? a.date : aeltest),
          null,
        ),
      })}\n${renderChecklist(checkliste!)}\n`
}${
  // Die Laufprognose fuer wen Rad zuerst kommt: hinter den Schwellen und der
  // Trainingsrealitaet (die direkt unter den Schwellen stehen muss), vor den
  // aerztlichen Einschraenkungen (die direkt vor dem Plan stehen muessen).
  eigenePrognoseText && radZuerst ? `\n${eigenePrognoseText}\n` : ""
}${
  // ── ÄRZTLICHE EINSCHRÄNKUNGEN — IN BEIDEN MODI ───────────────────────────
  //
  // Dokument A, Abschnitt 3: "Aerztliche Einschraenkungen aus einem PDF sind
  // BINDEND und uebersteuern jede Wissenschafts-Regel des Frameworks —
  // Sicherheit vor Optimierung."
  //
  // Die staerkste Regel der beiden Dokumente hatte bis hierher den schwaechsten
  // Durchsetzungsmechanismus im ganzen Projekt: einen Halbsatz im Plan-Prompt,
  // dessen Traegersatz von etwas anderem handelt (Quellenkonflikt). Und der
  // Plan-Prompt erreicht den Chat gar nicht — `edit_planned_workouts` ist seit
  // Session 25 der Standardweg fuer Planaenderungen und laeuft mit compact.
  // Eine Einzeltag-Aenderung im Gespraech konnte eine aerztliche Einschraenkung
  // also ungehindert uebergehen.
  //
  // Deshalb UNBEDINGT, direkt vor dem Trainingsplan, und in beiden Modi. Er
  // kostet nur bei den Athleten Tokens, die tatsaechlich eine haben.
  //
  // Bewusst KEINE maschinelle Pruefung dazu (etwa in planSanity): "die Sportart
  // widerspricht der Einschraenkung" hiesse Freitext gegen Freitext zu pruefen.
  // Ein Fehlalarm auf der einzigen harten Stufe des Projekts waere teurer als
  // die Luecke — die Einschraenkung unuebersehbar zu platzieren ist hier das
  // Erreichbare.
  arztBlock(memory)
}
## Trainingsplan (der einzige gültige — identisch mit «Heute» und «Plan» in der App)
${planOrigin}
${planText}
${wochenUmfangText(plan, roughPlan, profile.weeklyGoalHours)}
${
  // ── AUCH IM CHAT. DAS WAR DER GEMELDETE FEHLER ──────────────────────────
  //
  // Hier stand `roughPlanText && !compact`: im Chat endete der Plan nach SIEBEN
  // Tagen. Der Athlet meldete "der Bot sagt Sachen, die stehen schon laenger
  // nicht mehr im Plan" — und genau so entsteht das. Fragt er nach einem Tag
  // jenseits der Woche, steht dazu NICHTS im Kontext, und das Modell
  // rekonstruiert aus dem Gespraechsverlauf oder dem Gedaechtnis. Beides sind
  // Momentaufnahmen von damals.
  //
  // An echten Produktionsdaten belegt: am 16.08. stritten Athlet und Coach ueber
  // einen Feldtest am 23./24.08. — beide Tage lagen ausserhalb des
  // Sieben-Tage-Fensters, der Coach konnte sie gar nicht sehen und hat trotzdem
  // behauptet, ihn verschoben zu haben.
  //
  // Gemessen kostet der volle Horizont 66-203 Tokens (drei echte Konten). Das
  // ist der Preis dafuer, dass der Coach ueber den Plan reden kann, ohne zu
  // raten — dieselbe Groessenordnung wie eine einzige Gedaechtniszeile.
  roughPlanText
    ? `\nVorschau-Woche (grob — die Wochenplanung am Sonntagabend davor plant sie genau)${
        planIsCustom && !planRoughIsCustom
          ? " - Platzhalter aus dem Standard-Rhythmus, keine Planung des Coachs. Auf Nachfrage sagen und anbieten, den Plan zu verlaengern."
          : platzhalterTage.length > 0
            ? ` - an ${platzhalterTage.join(", ")} nur Platzhalter aus dem Standard-Rhythmus, keine Planung des Coachs. Die naechste Wochenplanung (Sonntagabend) ersetzt sie durch die eigene; auf Nachfrage so sagen.`
            : ""
      }:\n${roughPlanText}`
    : ""
}${
  // Was NACH dem letzten geplanten Tag kommt, ist offen — und das muss dastehen.
  // Ohne diese Zeile beantwortet das Modell "was ist naechsten Monat?" aus dem
  // Gedaechtnis, statt zu sagen, dass so weit nichts geplant ist.
  planCoverageUntil ? `\n(Danach ist nichts geplant. Der Plan reicht bis ${planCoverageUntil}.)` : ""
}${
  // Im Chat steht diese Zeile im fluechtigen Block (s.o.) — die proaktiven
  // Pfade haben keinen, dort gehoert sie hierher, direkt an den Plan.
  // Dasselbe gilt fuer die geplanten Nachrichten: ausgerechnet die
  // proaktiven Pfade koennen schedule_message rufen, sie MUESSEN also wissen,
  // was schon steht (der Vorfall vom 10.09.2026).
  ohneJetzt ? "" : `\n\n${heuteMorgenText}\n\n${geplantText}`
}
${
  // Der Vier-Wochen-Ausblick ist im Chat entbehrlich: er steht vollstaendig
  // auf /plan, und Fragen danach sind selten genug, dass der Coach ihn dann
  // aus Phase und Wettkaempfen herleiten kann. Bei der Plan-Erstellung
  // (compact=false) geht er weiterhin mit.
  // Der Saisonblock ERSETZT den gespeicherten Vier-Wochen-Ausblick, wo es ihn
  // gibt: buildMacroOutlook schiebt die Offsets pro vergangener Woche nach
  // unten und filtert > 0 — nach drei Wochen ohne Neuaufbau bleibt nur die
  // eingefrorene Phase. Schlimmer noch speist regeneratePlanFromFullContext
  // den gealterten Ausblick in den Kontext, aus dem der neue entsteht: er
  // schreibt sich aus sich selbst fort. Die Saisonlage wird dagegen bei jedem
  // Aufruf neu gerechnet und kann nicht altern.
  saison
    ? ""
    : macroOutlookText && !compact
      ? `
Ausblick bis 4 Wochen (nur Phasen):
${macroOutlookText}`
      : ""
}

${renderSaison(saison, compact)}
${
  // Die Ziellage (lib/ziellage.ts, R-133/R-134): Standort, Abstand und Stufen zu jedem Ziel, und in
  // den Tagen vor einem Wettkampf Spanne und Einteilung. Im Chat UND in der Planung: bis zum
  // 26.12.2026 stand der Pfad nur im vollen Kontext, und den Chat baut `compact` — dort hat der Coach
  // darum frei gerechnet. Ohne `eigenePrognose` (Mahlzeit, Gesundheitsalarm, Ladefehler) entfaellt er.
  (() => {
    if (!eigenePrognose) return "";
    const bloecke = ziellageBloecke(
      ziellageAus({
        heute: today,
        goal: profile.goal,
        sport: profile.sport,
        races,
        prognose: eigenePrognose.lage,
        // Nur plausible Schwellen, und keine, die offen ist oder den eigenen Aufzeichnungen widerspricht.
        schwellen: schwellen ? { ...schwellen, testVerlauf: profile.performanceSettings?.testVerlauf } : null,
        ungeklaert: [...schwellenWiderspruchListe.map((w) => w.feld), ...ungeklaerteSchwellen(profile.performanceSettings)],
        trainingAgeYears: profile.trainingAgeYears,
        wiedereinstieg: fundament.steuerung.laeuft && fundament.steuerung.art === "wiedereinstieg",
      }),
      // Kein Wettkampftempo, wo es fuers Laufen keine Tempovorgabe gibt: sonst stuenden «KEINE Pace» und eine Pace im selben Kontext.
      { mitWettkampftempo: !compact && !ohneWerte.lauf },
    );
    return bloecke ? `${bloecke}\n` : "";
  })()
}${
  // Limiter (lib/limiter.ts): der vereinbarte Fokus fuer Chat und Planung, und nach einem Test das
  // Gespraech dazu — nur im Chat (dort laedt der Zug den VO2max-Verlauf). Hier stand bis zum
  // 26.12.2026 «if (compact) return ""», und der Chat IST compact: das Gespraech und die
  // Rad-Bestwerte kamen nie an.
  (() => {
    const fokus = vereinbarterFokus(memory);
    const teile: string[] = [];
    const zeile = fokusZeile(fokus);
    if (zeile) teile.push(zeile);
    // Die Rad-Bestwerte der letzten 90 Tage (lib/leistungskurve.ts), nur im Chat geladen.
    const bestwerte = radBestwerteZeile(params.radBestwerte);
    if (bestwerte) teile.push(`## Rad-Bestwerte\n${bestwerte}`);
    if (params.vo2maxVerlauf !== undefined) {
      const test = limiterGespraechFaellig({ testVerlauf: profile.performanceSettings?.testVerlauf, heute: today, fokus });
      if (test) {
        const vo2maxLauf = [...(params.vo2maxVerlauf ?? [])].reverse().find((v) => v.lauf != null)?.lauf ?? null;
        const hypothese = limiterHypothese({
          disziplin: test.feld === "ftpWatts" ? "rad" : "lauf",
          schwellePaceMinPerKm: profile.performanceSettings?.thresholdPaceMinPerKm ?? null,
          vo2maxLauf,
          // Beim Rad: die FTP gegen die beste Leistung ueber 5 Minuten (lib/leistungskurve.ts).
          ftpWatts: schwellen?.ftpWatts ?? null,
          p5Watts: params.radBestwerte?.p5?.watt ?? null,
        });
        teile.push(limiterGespraechBlock(test, hypothese));
      }
    }
    return teile.length > 0 ? `${teile.join("\n")}\n` : "";
  })()
}## Reiz-Bilanz Laufen (gerechnet aus den Runden der Uhr)
${reizText}
## Wiedereinstieg (gerechnet aus den Trainingstagen, Abschnitt 11)
${wiedereinstieg.text}
## Fundamentphase (gerechnet, Abschnitt 11.4)
${fundament.text}
${verbundeneApps && pauseNurAusDaten ? `${PAUSE_WIDERSPRUCH}\n` : ""}Waechter (mehr als ${WAECHTER_WOCHEN} Wochen ohne Reiz ab der Schwelle): ${waechter.text}
${qualitaetsWaechter.aktiv ? `${qualitaetsWaechter.text}\n` : ""}${krankheit.text ? `## Krankheitszeichen (Symptom-Protokoll und Chat, Abschnitt 11.2)\n${krankheit.text}\n` : ""}${beschwerdenText ? `${beschwerdenText}\n` : ""}${aufnahmeText ? `${aufnahmeText}\n` : ""}## Ueberlastung (gerechnet)
${
  overload.level === "ok"
    ? "Unauffaellig — der Plan kann wie vorgesehen laufen."
    : `${overload.level.toUpperCase()}${overload.activeCount > 0 ? ` (${overload.activeCount} Signal(e))` : ""}\n${overload.signals
        .filter((x) => x.active)
        .map((x) => `- ${x.label}: ${x.detail}`)
        .join("\n")}${overload.action ? `\nMASSNAHME: ${overload.action}` : ""}`
}${lastStand ? `\n${lastStand}` : ""}
${renderZweitmeinung(profile.kiZweitmeinung, today, overload.level)}
${renderReds(reds)}${(() => {
  const z = renderZyklusMarker(params.zyklusMarker);
  return z ? `\n${z}` : "";
})()}
## Gate fuer die naechsten Einheiten (Abschnitt 15.1/15.3)
${gateUebersicht}
${gemeinsamBlock ? `\n${gemeinsamBlock}\n` : ""}${skelettBlock ? `\n${skelettBlock}\n` : ""}${sportwechselText ? `\n${sportwechselText}\n` : ""}${mehrsportBlock ? `\n${mehrsportBlock}\n` : ""}${profilText ? `\n${profilText}\n` : ""}${rennserieText ? `\n${rennserieText}\n` : ""}${mxHinweis ? `\n${mxHinweis}\n` : ""}${mxLimiter ? `\n${mxLimiter}\n` : ""}${mxArmPump ? `\n${mxArmPump}\n` : ""}
${flaschenhals ? `## Flaschenhals (Abschnitt 6.4)\n${flaschenhals}\n` : ""}${eisen.text ? `${eisen.text}\n` : ""}
## Soll-Ist der letzten Tage
${
  adherence && adherence.length > 0
    ? `${adherence
        .map(
          (a) =>
            // Ohne Aufzeichnung ist nicht "ausgefallen" (lib/plan.ts PlanAdherenceDay.ohneAufzeichnung).
            `- ${a.date} (${a.day}): geplant "${a.planned}" -> ${a.outcome === "ausgefallen" && a.ohneAufzeichnung ? "keine Aufzeichnung (ungeklaert: nachfragen, nicht als ausgefallen behaupten)" : a.outcome}${a.actual ? ` (${a.actual})` : ""}${a.note ? ` — Grund laut Athlet: ${a.note}` : ""}`,
        )
        .join("\n")}`
    : "Noch keine vergangenen Planeintraege zum Vergleichen."
}
${massstabZeilen.length > 0 ? `Woran gestern und heute gemessen wird (nur daran, auch wenn er fragt, ob es zu schnell oder zu hart war):\n${massstabZeilen.join("\n")}\n` : ""}
${
  // Der Framework-Block darunter nennt NUR den naechsten Termin (nextRace).
  // Im Chat deshalb die gekuerzte Liste, bei der Plan-Erstellung die volle —
  // dort zaehlt jeder Termin und die Notizen (Zielzeit, Distanz) auch.
  compact ? `## Wettkämpfe\n${raceListKompakt}${abgesagtZeile}\n` : `## Wettkämpfe\n${raceList}${abgesagtZeile}\n`
}
${streckenBlock}${anforderungBlock}${gelaendeBlock}
${rennBlock}${hyroxRahmenBlock}
${buildFrameworkContext(
  profile.sport,
  profile.level,
  // Die Phase eines Coach-Plans beschreibt den PLANUNGSZEITRAUM, nicht
  // unbedingt heute: am 29.10. stand fuer Fynn "Entlastungswoche – Aufbau geht
  // am Mo 09.11 weiter" (Entlastung ab 02.11.), und der Morgengruss schrieb
  // "damit fängt die Entlastungswoche an: diese Woche …".
  // In einer MX-Rennserie (R-85) gilt die Serie, nicht die Phase von vorher.
  serienPhase ??
    (profile.planPhaseLabel && currentPhase
      ? { ...currentPhase, label: `${currentPhase.label} (aus der letzten Planung — ob das schon fuer DIESE Woche gilt, zeigen die Tage im Trainingsplan)` }
      : (currentPhase ?? null)),
  races
    // Ein Trainingslager ist KEIN Wettkampf: als solcher gerendert wuerde es
    // einen Taper ausloesen, also genau das Gegenteil dessen, was 18.1
    // verlangt (temporaer +30-50 % Volumen).
    .filter((r) => r.kind !== "trainingslager")
    // In der MX-Rennserie bereitet die Schablone die Rennen vor (R-85). Ein MX-Rennen NACH
    // der Serie legte sonst schon jetzt seine Vorbereitungswochen (16.4) in die Serie.
    .filter((r) => !nachDerSerie(r))
    .map((r) => ({
      id: "",
      name: r.name,
      date: r.date,
      priority: r.priority as "A" | "B" | "C",
      // Die ECHTE Sportart des Wettkampfs, nicht die Hauptsportart des
      // Athleten. Vorher wurde sie hier ueberschrieben — damit war das
      // MX-Sharpening (16.4) fuer einen Hybrid-Athleten wirkungslos, dessen
      // MX-Rennen neben einer Ausdauer-Hauptsportart steht.
      sport: istSport(r.sport) ? r.sport : profile.sport,
      note: r.note,
      vorbereitung: istVorbereitungstyp(r.vorbereitung) ? r.vorbereitung : null,
      // R-85: ein Serienrennen ist nie Taper- oder Sharpening-Anker (taperAnkerRennen).
      rennserie: r.rennserie ?? null,
    })),
  today,
  {
    // Abschnitt 1 + 3.2: Test- und Deloadwoche. Abschnitt 18: Trainingslager.
    // Beides sind ZEITPUNKTE, die jemand mitzaehlen muss — als Prosa im
    // Dokument haben sie nie stattgefunden. In der MX-Rennserie ausgesetzt (R-85).
    zyklus: serieAktiv ? null : zyklusLage(profile.memberSince, today, zyklusLevel),
    // Rad/MTB in einer vereinbarten Blockphase: Verteilung und Phase des Blockmodells, und der
    // Block nennt die Phase mit Ende und Grund (lib/grundmodell.ts).
    blockmodell: blockmodellHeute,
    blockOption: serieAktiv ? null : blockOption,
    // Langsame Erholung (lib/erholungsfaehigkeit.ts): derselbe Deckel wie ab 45 im Katalog-Text.
    erholungLangsam: erholtLangsam(profile.erholung, today, profile.sport),
    // Eine Kadenz-Zahl nur, wenn er sie sieht oder sie bei uns ankommt (R-150).
    kadenz,
    // v4/3.2: der Test hat seit dieser Fassung einen EIGENEN Takt je Level —
    // nur bei Elite faellt er mit der Deloadwoche zusammen. Waehrend der
    // Fundamentphase alle 4 Wochen (R-39).
    // Hat er Tests bis zu einem Tag ausgeschlossen, ist auch keiner faellig (R-144).
    test: serieAktiv || testSperreAusRegel(profile.trainingSkeleton?.festeRegeln, today, profile.sport === "radsport" ? "rad" : "lauf")
      ? null
      : (() => {
          const t = testTaktFuer(profile.level, fundament.steuerung);
          return testLage(t.level, profile.memberSince, today, { intervallWochen: t.intervallWochen });
        })(),
    lager: lagerLage(
      races.map((r) => ({ name: r.name, date: r.date, endDate: r.endDate ?? null, kind: r.kind ?? "wettkampf" })),
      today,
    ),
    // Die laufende Fundamentphase steuert Intensitaet und Cocktail (dieselbe Steuerung wie der
    // Wochenvertrag, lib/planPruefKontext.ts).
    fundament: fundament.steuerung.laeuft ? { schwelleJeWoche: fundament.steuerung.schwelleJeWoche } : null,
  },
  // R-51 (1.1): die Intensitaetsverteilung haengt am Wochenvolumen. Der Wert
  // steuerte bisher ausschliesslich, WIEVIEL trainiert wird — nie, WIE INTENSIV.
  // Genau diese Verbindung fehlte; die Daten lagen die ganze Zeit an.
  profile.weeklyGoalHours,
  { lage: kraftLage, alter: alterJahre },
  mastersBlock,
  // Sperrt eine gemeldete Beschwerde den Test der Hauptsportart, steht er nicht als PFLICHT da.
  testSperreDerHauptsportart(profile.beschwerden, today, profile.sport),
  vo2maxAllgemein,
)}

${
  // R-67 (8.6): Plyometrie als eigener Baustein im Kraft-Slot — nur fuer die
  // Plan-Erstellung und nur, wo ein Kraft-Slot erwartet wird (8.2-Slot oder
  // Sprint-/Pivot-Sportart). Die Stufe kommt aus den vergangenen Planzeilen.
  !compact && (hasStrengthSlot(profile.sport) || istSprintPivotSport(profile.sport))
    ? (() => {
        // Nach einer Beschwerde sind Spruenge gesperrt (lib/beschwerdeRueckkehr.ts): der Baustein
        // stand sonst weiter im Auftrag, und die Sperre nahm ihn nachher wieder heraus.
        const gesperrt = plyoSperre(profile.beschwerden, today, { ohneSpruenge: ohneSpruenge(profile) });
        if (gesperrt) return "## Plyometrie\n" + gesperrt + "\n";
        const rahmen = plyoRahmen({ level: profile.level, alter: alterJahre });
        return plyoBlock(rahmen, plyoLage(params.vergangenePlanzeilen ?? [], today, rahmen)) + "\n";
      })()
    : ""
}

${
  // R-52 (1.2): das Schwellen-FORMAT rotiert ueber die Bloecke.
  //
  // Nur im vollen Kontext, also bei der Planung — im Chat waere es Ballast:
  // dort geht es um eine Frage, nicht um den Entwurf einer Woche. Und nur,
  // wenn die Regel greift; sonst steht hier gar nichts, statt eine Variante zu
  // erzwingen, die nicht passt (Einsteiger, Deloadwoche). In der MX-Rennserie gibt es
  // keine Bloecke, und das Rad laeuft Z1/Z2 zur Absorption (R-85).
  // Laufen und Rad haben in der Rotation zwei Formen mehr (lib/einheitenFamilien.ts).
  serieAktiv ? "" : compact ? "" : schwellenFormatText(schwellenFormat(profile.memberSince, today, zyklusLevel, profile.sport))
}

${
  // R-84 (4.2): die Session-Varianten Rad/Lauf, je Datum gerechnet — derselbe
  // Grund wie bei R-52 fuer "nur bei der Planung". Masters bekommen fuer die
  // VO2max-Einheit die zwei Formen, die als ihr Pflichtreiz zaehlen (R-83). Nicht in der
  // MX-Rennserie: dort ist das Rennen der Spitzenreiz, das Rad laeuft Z1/Z2 (R-85).
  serieAktiv ? "" : compact ? "" : sessionVariantenBlock({ heute: today, level: zyklusLevel, masters: mastersBlock != null, ohneVo2max: fundament.steuerung.ohneUeberSchwelle, kadenz, radZuerst })
}

${
  // Die Einheitenfamilien (lib/einheitenFamilien.ts): Antritt und Sprint und das
  // Wettkampfspezifische je Datum, die Gewichtung der Saisonphase — nur bei der Planung, nur
  // fuer Laufen und Rad.
  compact ? "" : familienBlock({ heute: today, sport: profile.sport, level: zyklusLevel, saison, ohneUeberSchwelle: fundament.steuerung.ohneUeberSchwelle, radZuerst })
}

${(() => {
  // 5.10: Zustandswechsel, die HEUTE in Kraft treten, brauchen einen Text.
  //
  // Ohne diesen Block aendert sich der Plan still — Volumen faellt im Taper,
  // das Lager erhoeht es, der Wiedereinstieg startet bei 60 % — und der Athlet
  // sieht nur eine unerklaerte Kuerzung im Kalender.
  //
  // Die Wechsel werden aus dem ZUSTAND abgeleitet, nicht persistiert: "beginnt
  // heute" heisst, dass genau heute der erste Tag der Phase ist. Das braucht
  // keine zusaetzliche Spalte und kann nicht steckenbleiben — dieselbe
  // Ueberlegung wie bei zyklusLage und currentCycleWeek.
  const lager = lagerLage(
    races.map((r) => ({ name: r.name, date: r.date, endDate: r.endDate ?? null, kind: r.kind ?? "wettkampf" })),
    today,
  );
  // 3.2: die Ankuendigung haengt am TEST-Takt, nicht mehr an der Deloadwoche.
  // Fuer einen Amateur lagen die beiden bisher zwoelf Wochen auseinander — er
  // haette den Test im Plan bekommen und nie die Ankuendigung dazu.
  const testTakt = testTaktFuer(profile.level, fundament.steuerung);
  const test = testLage(testTakt.level, profile.memberSince, today, { intervallWochen: testTakt.intervallWochen });
  const gestern = shiftIsoDate(today, -1);
  // Angekuendigt wird nur am ersten Tag der Testwoche, und nie, solange eine gemeldete
  // Beschwerde den Test sperrt (testHeuteAnkuendigen in lib/zustandstexte.ts).
  const testGestern = testLage(testTakt.level, profile.memberSince, gestern, { intervallWochen: testTakt.intervallWochen });
  // Nur eine Sperre des Tests der Hauptsportart zaehlt, und faellt sie mitten in der
  // Testwoche weg, wird am Tag danach angekuendigt (Pruefer, 16.11.2026).
  const testGesperrt = testSperreDerHauptsportart(profile.beschwerden, today, profile.sport) != null;
  const testGesperrtGestern = testSperreAmTag(profile.beschwerden, gestern, profile.sport) != null;
  const taperPhaseGestern: TaperPhase = naechsterWettkampf
    ? computeTaper(
        Math.round(
          (new Date(`${naechsterWettkampf.date}T00:00:00Z`).getTime() - new Date(`${gestern}T00:00:00Z`).getTime()) /
            86_400_000,
        ),
        naechsterWettkampf.priority as "A" | "B" | "C",
        profile.level,
      ).phase
    : "keiner";
  return renderZustandstexte(
    faelligeZustandstexte({
      // Taper: heute ist der erste Tag, an dem der Taper greift.
      //
      // "pre-taper-overload" zaehlt hier NICHT als Taper (siehe istTaper) —
      // sonst kaeme die Ankuendigung eine Woche zu frueh und danach nie
      // wieder, weil "gestern" dann schon nicht mehr "keiner" waere.
      taperBeginntHeute: istTaper(taperPhase) && !istTaper(taperPhaseGestern),
      wettkampfName: naechsterWettkampf?.name ?? null,
      // Wiedereinstieg: die Pause endet heute, wenn heute wieder etwas geplant
      // ist und die letzte Einheit lange genug her ist.
      returnBeginntHeute: returnToTraining && plan.some((p) => p.date === today && p.sessionTyp !== "ruhe"),
      nforNeu: overload.nfor,
      lagerBeginntHeute: lager.aktiv && lager.von === today,
      lagerEndetHeute: !lager.aktiv && lager.abklingwoche && lager.kommend == null,
      // In der MX-Rennserie gibt es weder Test- noch Entlastungswoche (R-85).
      testFaellig: !serieAktiv && testHeuteAnkuendigen(test, testGestern, testGesperrt, testGesperrtGestern) && testSperreAusRegel(profile.trainingSkeleton?.festeRegeln, today, profile.sport === "radsport" ? "rad" : "lauf") == null,
      // Dasselbe "beginnt heute"-Muster wie beim Taper: heute Entlastung,
      // gestern noch nicht. Braucht kein neues Feld und kann deshalb nicht
      // steckenbleiben — beides wird aus memberSince gerechnet.
      deloadBeginntHeute:
        !serieAktiv &&
        zyklusLage(profile.memberSince, today, zyklusLevel).testwoche &&
        !zyklusLage(profile.memberSince, gestern, zyklusLevel).testwoche,
    }),
  );
})()}

${ohneJetzt ? "" : jetztBlock(profile, weather, undefined, undefined, kalender, undefined, undefined, activities, healthDays)}`;
  // Die Regeln zu den Bloecken, die oben stehen (lib/blockRegeln.ts) — nur im Chat und in den
  // Nachrichten: die Planung hat ihre eigenen (lib/phasePlan.ts).
  const regeln = compact ? blockRegeln(kontextText, { geschlecht: leseGeschlecht(profile.sex) }) : "";
  return regeln ? `${kontextText}\n${regeln}` : kontextText;
}

function uhrzeitIn(d: Date, tz: string | null | undefined): string {
  return new Intl.DateTimeFormat("de-CH", { timeZone: zeitzoneOderZurich(tz), hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

// Fallback-Antwort, wenn fuer das gewaehlte Modell kein Schluessel gesetzt ist.
//
// AN DEN ATHLETEN GERICHTET, nicht an den Betreiber. Der alte Text bat ihn,
// "deinen ANTHROPIC_API_KEY in web/.env.local" einzutragen — eine Serverdatei,
// die er nie zu Gesicht bekommt. Und er bleibt dauerhaft als
// assistant-Nachricht im Verlauf stehen und geht in jeden weiteren Kontext
// ein.
export const mockCoachReply = `Der Coach ist gerade nicht erreichbar — beim Betreiber fehlt ein Zugang zum Sprachmodell. Deine Nachricht ist gespeichert; melde dich bitte kurz, dann wird das eingerichtet.`;

function shiftIsoDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Der Wochenvolumen-Sprung fuer das Injury-Risk-Flag (Abschnitt 5.4) stand
// frueher hier. Er liegt in lib/trainingLoad.ts (wochenSprung): Montag bis
// heute gegen die Vorwoche, nie weniger als der Schnitt der vier Wochen davor,
// in Trainingsminuten nach muskuloskelettaler Last (16.4).

