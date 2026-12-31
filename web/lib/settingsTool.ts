// Gibt dem Coach Zugriff auf die restlichen Athleten-Einstellungen, die
// bisher NUR über Formulare (/profil, /verbindungen) änderbar waren —
// "Vault-Prinzip" konsequent zu Ende gedacht: die App ist nur die
// Schnittstelle auf die zentralen Daten, der Coach soll überall lesen UND
// schreiben können, nicht nur beim Trainingsplan (lib/planTool.ts) und den
// Leistungsschwellen (lib/performanceTool.ts). Analog zu diesen beiden — von
// app/api/coach/route.ts und lib/chatbot.ts gemeinsam über lib/coachTools.ts
// genutzt.

import type Anthropic from "@anthropic-ai/sdk";
import { shiftIsoDate, todayIsoZurich, weekdayShortZurich, wochenMontag, zeitzoneOderZurich, zurichDayKey } from "./time";
import { BLOCKPHASE_MAX_TAGE, BLOCKPHASE_MIN_TAGE, BLOCK_OPTION_SPORTARTEN, blockOptionAus } from "./grundmodell";
import { blockwochenDerPhase, zyklusLage } from "./zyklus";
import { fundamentAenderung, fundamentNachLevelwechsel, fundamentSteuerungAus, type FundamentWerkzeugEingabe } from "./fundament";
import { ENTWICKLUNG_WOCHEN, HARTE_TAGE_MAX, mastersRahmenAusProfil, vo2maxPflichtAus } from "./masters";
import { datumImJahr, pruefeGeburtsdatum } from "./geburtstag";
import { LEVELS, SPORTS, type Level, type Sport } from "./framework";
import { falte } from "./falte";
import { istWortSchluessel, sportSchluessel } from "./freieSportart";
import { zweitsportAus } from "./sportProfil";
import { addMemoryEntry, aendereAufnahme, getActivities, getAllCalendars, getAthleteProfile, getConnection, getMemoryEntries, getPlannedWorkouts, setCalendarAccess, setGarminAutoPush, updateAthleteProfile, updateUserName, vergleichswert } from "./repo";
import { istNeuesKonto, mitAntworten, sportImProfil, type AufnahmeAntworten } from "./aufnahme";
import { umfangFehltHinweis } from "./aufnahmeLage";
import { mergeDuplicateActivities } from "./analyticsShaping";
import { SOURCE_BY_PROVIDER, trenneVerbindung } from "./verbindungTrennen";
import { WOCHENTAGE, type AufnahmeEintrag, type FundamentEintrag, type SkelettAusschluss, type SkelettEintrag, type SkelettMakroWoche, type SkelettWochenregel, type StreichEintrag, type TextVorliebe, type TrainingSkeleton, type VerfuegbarkeitEintrag, type Wochentag } from "@/db/schema";
import { anweisungsRueckmeldung } from "./anweisungAenderung";
import { betriebeneFamilien, mergeSkelett, mitAusfall, normalisiereSkelett, nurRegelnUndMakroplan, offeneSportBezuege, offeneWochenzahlen, skelettEintragAus, wochenregelSportName, wochenregelText } from "./skeleton";
import { WOCHENREGEL_MAX } from "./wochenvertrag";
import { sportFamilie } from "./sportFamilie";
import { STARTWERTE } from "./startwerte";
import { istUhrzeit, normalisiereUhrzeit } from "./tagesbloecke";
import { aeltereVorgaben, EINHEIT_NAME, FOLGE_MAX, normalisiereRegeln, regelText, REGEL_EINHEITEN, REGEL_LAGEN, REGEL_VORGABEN } from "./festeRegeln";
import { makroWocheText, mergeMakroplan, normalisiereMakroplan } from "./makroplan";
import { gegenFenster, ohneWiderspruch, ueberSeinemSchnitt } from "./planVorgabe";
import { listeAusEingabe } from "./werkzeugListe";
import { mxFixAusfall, mxFixZurueck, setzeVerfuegbarkeit, verfuegbarkeitAm, VERFUEGBARKEIT_GRUND_MAX, VERFUEGBARKEIT_HORIZONT_TAGE } from "./verfuegbarkeit";
import { sperrHinweis } from "./engines/geraetFehlt";
import { skelettWiderspruch, skelettWiderspruchText } from "./engines/skelettBehauptung";
import { DEFAULT_SOURCE_PRIORITY, resolveSourceOrder } from "./sourcePriority";
import { deferPlanRegeneration, deferUmplanung, verwerfeVeralteteSaat } from "./plan";
import { laufendesGespraech } from "./planProtokoll";
import { regelGrund } from "./planAusloeser";
import { antwortAufZiel } from "./ziellage";
import { zielzusatz } from "./ziellageLaden";
import { COACH_STYLES, REPLY_LENGTHS, TRAINING_APPROACHES, istCoachStyle, istReplyLength, istTrainingApproach, laengeFuerStil, NAMEN_ZUORDNUNG } from "./coachStil";
import type { CoachStyle, ReplyLength, TrainingApproach } from "./coachStil";
import { ESSEN_HINWEISE, essenHinweiseText, istEssenHinweise, type EssenHinweise } from "./essensvorschlag";
import { istTextVorliebe, TEXT_VORLIEBE_NAME, TEXT_VORLIEBEN } from "./textVorlieben";

const SPORT_IDS = SPORTS.map((s) => s.id);
const LEVEL_IDS = LEVELS.map((l) => l.id);

/** Wie weit ein fester Termin mit spaeterem Beginn (`ab`) im Voraus stehen darf. */
const SPAETER_BEGINN_MAX_TAGE = 56;
/** Grund der Ausfaelle, die ein `ab` setzt — daran erkennt ein spaeterer Aufruf sie wieder. */
const BEGINN_GRUND = "beginnt erst am ";

/**
 * Die Dauer-Grenzen aus der Eingabe (dauerGrenzen), je Tag hoechstens und
 * mindestens als eigene Schranke. Ein Widerspruch (mindestens ueber
 * hoechstens) faellt ganz weg; Werte ausserhalb von 10-600 Min verwirft die
 * Normalisierung — die Rueckmeldung nennt nur, was danach wirklich steht.
 */
function dauerGrenzenAus(roh: unknown): SkelettAusschluss[] {
  const out: SkelettAusschluss[] = [];
  for (const g of listeAusEingabe<{ tag?: unknown; hoechstensMin?: unknown; mindestensMin?: unknown }>(roh)) {
    if (typeof g.tag !== "string" || !(WOCHENTAGE as readonly string[]).includes(g.tag)) continue;
    const tag = g.tag as Wochentag;
    const zahl = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));
    const hoechstens = zahl(g.hoechstensMin);
    const mindestens = zahl(g.mindestensMin);
    if (hoechstens != null && mindestens != null && mindestens > hoechstens) continue;
    if (hoechstens != null) out.push({ tag, was: "laenger", minuten: hoechstens });
    if (mindestens != null) out.push({ tag, was: "kuerzer", minuten: mindestens });
  }
  return out;
}

/**
 * Die Wochenzahlen aus der Eingabe (wochenregeln). Was nicht passt, wird EINZELN
 * abgelehnt und gemeldet, der Rest steht — wie bei einer Messreihe.
 *
 * Kraft kennt nur eine Untergrenze (der Wochenvertrag hat fuer sie kein Maximum);
 * ein "bis" in der Vergangenheit ist ein Versehen und wird nicht gespeichert.
 */
export function wochenregelnAusEingabe(
  roh: unknown,
  heute: string,
  /**
   * vo2maxErlaubt: darf ein VO2max-Entwicklungsblock gesetzt werden (VO2max-Pflicht)?
   * blockphase: darf eine Blockphase gesetzt werden (Rad/MTB als Hauptsportart, kein Einsteiger,
   * keine Fundamentphase), und ist die Woche ab einem Montag die Entlastungswoche des Zyklus?
   */
  opts: {
    vo2maxErlaubt?: boolean;
    blockphase?: { erlaubt: boolean; entlastungAm: (montag: string) => boolean };
    /** Alles, was er trainiert: eine Sportart ohne Kennung («Rudern», beim Triathlon «Schwimmen») zaehlt nur, wenn sie dazugehoert. */
    sportarten?: readonly string[];
  } = {},
): { regeln: SkelettWochenregel[]; abgelehnt: string[] } {
  const regeln: SkelettWochenregel[] = [];
  const abgelehnt: string[] = [];
  const zahl = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));
  const istTag = (b: string) => {
    const d = new Date(`${b}T00:00:00Z`);
    return /^\d{4}-\d{2}-\d{2}$/.test(b) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === b;
  };
  for (const r of listeAusEingabe<{ typ?: unknown; sport?: unknown; weich?: unknown; min?: unknown; max?: unknown; ab?: unknown; bis?: unknown; grund?: unknown }>(roh)) {
    // ── Der VO2max-Entwicklungsblock ─────────────────────────────────────
    // 3-6 Wochen, in denen die harten Tage VO2max-Formate sind. Fuer alle mit VO2max-Pflicht
    // (Masters und seit dem 16.11.2026 alle mit Ausdauerkern), immer mit Ende und Grund — eine
    // stille Dauerregel gibt es nicht.
    if (r.typ === "vo2max") {
      if (!opts.vo2maxErlaubt) {
        abgelehnt.push(
          "Wochenzahl VO2max: der Entwicklungsblock gilt nur in einer Ausdauersportart (Laufen, Rad, MTB, Triathlon, Langlauf; ab 45 auch Hyrox und Fitness), nicht fuer Einsteiger und nicht in der Fundamentphase — NICHT gespeichert.",
        );
        continue;
      }
      const min = zahl(r.min) ?? 1;
      const max = zahl(r.max) ?? HARTE_TAGE_MAX;
      if (min < 1 || max > HARTE_TAGE_MAX || max < min) {
        abgelehnt.push(`Wochenzahl VO2max: 1 bis ${HARTE_TAGE_MAX} je Woche (VO2max-Formate auf ein bis zwei der harten Tage), min nicht ueber max — NICHT gespeichert.`);
        continue;
      }
      const vonTag = shiftIsoDate(heute, ENTWICKLUNG_WOCHEN.min * 7 - 1);
      const bisTag = shiftIsoDate(heute, ENTWICKLUNG_WOCHEN.max * 7 - 1);
      const b = typeof r.bis === "string" ? r.bis.trim() : "";
      if (!istTag(b) || b < vonTag || b > bisTag) {
        abgelehnt.push(
          `Wochenzahl VO2max: der Entwicklungsblock dauert ${ENTWICKLUNG_WOCHEN.min} bis ${ENTWICKLUNG_WOCHEN.max} Wochen — "bis" zwischen ${vonTag} und ${bisTag} — NICHT gespeichert.`,
        );
        continue;
      }
      const grund = typeof r.grund === "string" ? r.grund.trim().slice(0, 120) : "";
      if (!grund) {
        abgelehnt.push("Wochenzahl VO2max: der Entwicklungsblock braucht einen Grund (z. B. fallender VO2max-Trend, Vorbereitungsphase) — NICHT gespeichert.");
        continue;
      }
      regeln.push({ typ: "vo2max", min, max, bis: b, grund });
      continue;
    }
    // ── Die Blockphase von Rad und MTB (lib/grundmodell.ts) ──────────────
    // Eine Option, die der Athlet vereinbart: 4 bis 12 Wochen, Beginn an einem Montag (ihre erste
    // Woche ist die Blockwoche), immer mit Ende und Grund. Sie beginnt nie mit der Entlastungswoche
    // des Zyklus — sonst haette eine Phase von vier Wochen keine Blockwoche.
    if (r.typ === "block") {
      if (!opts.blockphase?.erlaubt) {
        abgelehnt.push(
          "Blockphase: nur mit Rad oder MTB als Hauptsportart, nicht fuer Einsteiger und nicht in der Fundamentphase — NICHT gespeichert.",
        );
        continue;
      }
      const abRoh = typeof r.ab === "string" ? r.ab.trim() : "";
      if (abRoh && !istTag(abRoh)) {
        abgelehnt.push(`Blockphase: "ab" muss ein Datum YYYY-MM-DD sein ("${abRoh}") — NICHT gespeichert.`);
        continue;
      }
      if (abRoh && abRoh < heute) {
        abgelehnt.push(`Blockphase: "ab" ${abRoh} liegt in der Vergangenheit — NICHT gespeichert.`);
        continue;
      }
      // Der Beginn ist ein Montag: der genannte Tag, wenn er einer ist, sonst der naechste. Ohne
      // Angabe der naechste Montag (heute, wenn heute Montag ist) — eine angebrochene Woche wird
      // keine Blockwoche mehr.
      const basis = abRoh || heute;
      const ab = wochenMontag(basis) === basis ? basis : shiftIsoDate(wochenMontag(basis), 7);
      const vonTag = shiftIsoDate(ab, BLOCKPHASE_MIN_TAGE - 1);
      const bisTag = shiftIsoDate(ab, BLOCKPHASE_MAX_TAGE - 1);
      const b = typeof r.bis === "string" ? r.bis.trim() : "";
      if (!istTag(b) || b < vonTag || b > bisTag) {
        abgelehnt.push(
          `Blockphase: sie beginnt am Montag ${ab} und dauert ${BLOCKPHASE_MIN_TAGE / 7} bis ${BLOCKPHASE_MAX_TAGE / 7} Wochen — "bis" zwischen ${vonTag} und ${bisTag} — NICHT gespeichert.`,
        );
        continue;
      }
      const grund = typeof r.grund === "string" ? r.grund.trim().slice(0, 120) : "";
      if (!grund) {
        abgelehnt.push("Blockphase: sie braucht einen Grund (z. B. spezifische Vorbereitung auf ein Rennen, Saisonhoehepunkt) — NICHT gespeichert.");
        continue;
      }
      if (opts.blockphase.entlastungAm(ab)) {
        abgelehnt.push(
          `Blockphase: die Woche ab ${ab} ist die Entlastungswoche des Zyklus, und die erste Woche der Blockphase ist ihre Blockwoche. ` +
            `Frag ihn, ob sie eine Woche spaeter beginnen kann (ab ${shiftIsoDate(ab, 7)}) — NICHT gespeichert.`,
        );
        continue;
      }
      regeln.push({ typ: "block", ab, bis: b, grund });
      continue;
    }
    if (r.typ !== "kraft" && r.typ !== "qualitaet" && r.typ !== "sport") {
      abgelehnt.push(`Wochenzahl: typ muss "kraft", "qualitaet", "vo2max", "sport" oder "block" sein ("${String(r.typ)}") — NICHT gespeichert.`);
      continue;
    }
    // Eine vereinbarte Sportart ("Rad 1x pro Woche, wenn es drin liegt"): die Kennung ist
    // Pflicht, gezaehlt wird nur eine Untergrenze ab 1 — wie bei der Kraft.
    const genannt = r.typ === "sport" ? (zweitsportAus(r.sport) ?? "") : "";
    const schluessel = sportSchluessel(genannt);
    const seine = opts.sportarten ?? [];
    const sport = (SPORT_IDS as readonly string[]).includes(genannt)
      ? genannt
      : (seine.find((s) => falte(s) === falte(genannt)) ?? (schluessel && !istWortSchluessel(schluessel) && betriebeneFamilien(seine).has(schluessel) ? genannt : ""));
    if (r.typ === "sport" && !sport) {
      abgelehnt.push(
        `Wochenzahl Sportart: "sport" muss eine Sportart sein (${SPORT_IDS.join(", ")}) oder eine, die bei ihm als weitere Sportart eingetragen ist ("${String(r.sport)}"). ` +
          "Trainiert er sie neu, trag sie im selben Aufruf bei secondarySports ein — NICHT gespeichert.",
      );
      continue;
    }
    if (r.typ === "sport" && !schluessel) {
      abgelehnt.push(`Wochenzahl ${sport}: so heisst keine einzelne Einheit, gezaehlt wird die Disziplin (laufsport, radsport, Schwimmen) oder typ kraft oder qualitaet — NICHT gespeichert.`);
      continue;
    }
    const name = r.typ === "kraft" ? "Kraft" : r.typ === "sport" ? wochenregelSportName(sport) : "Qualitaet";
    const min = zahl(r.min);
    const max = r.typ === "qualitaet" ? zahl(r.max) : null;
    if (r.typ === "sport" && (min == null || min < 1)) {
      abgelehnt.push(`Wochenzahl ${name}: es fehlt min (mindestens 1 je Woche; eine Sportart ohne Zahl ist keine Abmachung — sonst wochenregelnAufheben) — NICHT gespeichert.`);
      continue;
    }
    if (min == null && max == null) {
      abgelehnt.push(
        r.typ === "kraft"
          ? "Wochenzahl Kraft: es fehlt min (Kraft kennt nur eine Untergrenze) — NICHT gespeichert."
          : "Wochenzahl Qualitaet: weder min noch max genannt — NICHT gespeichert.",
      );
      continue;
    }
    if ([min, max].some((n) => n != null && (n < 0 || n > WOCHENREGEL_MAX))) {
      abgelehnt.push(`Wochenzahl ${name}: nur 0 bis ${WOCHENREGEL_MAX} je Woche — NICHT gespeichert.`);
      continue;
    }
    if (min != null && max != null && max < min) {
      abgelehnt.push(`Wochenzahl ${name}: max (${max}) liegt unter min (${min}) — NICHT gespeichert.`);
      continue;
    }
    let bis: string | undefined;
    if (r.bis != null && r.bis !== "") {
      const b = String(r.bis).trim();
      if (!istTag(b)) {
        abgelehnt.push(`Wochenzahl ${name}: "bis" muss ein Datum YYYY-MM-DD sein ("${b}") — NICHT gespeichert.`);
        continue;
      }
      if (b < heute) {
        abgelehnt.push(`Wochenzahl ${name}: "bis" ${b} liegt in der Vergangenheit — NICHT gespeichert.`);
        continue;
      }
      bis = b;
    }
    // Der Beginn ("ab naechster Woche"): ohne ihn gilt die Zahl sofort, also auch fuer
    // die laufende Woche. Ein Beginn in der Vergangenheit sagt nichts und faellt weg.
    let ab: string | undefined;
    if (r.ab != null && r.ab !== "") {
      const a = String(r.ab).trim();
      if (!istTag(a)) {
        abgelehnt.push(`Wochenzahl ${name}: "ab" muss ein Datum YYYY-MM-DD sein ("${a}") — NICHT gespeichert.`);
        continue;
      }
      if (bis && a > bis) {
        abgelehnt.push(`Wochenzahl ${name}: "ab" ${a} liegt nach "bis" ${bis} — NICHT gespeichert.`);
        continue;
      }
      if (a > heute) ab = a;
    }
    const grund = typeof r.grund === "string" && r.grund.trim() ? r.grund.trim().slice(0, 120) : undefined;
    regeln.push({
      typ: r.typ,
      ...(r.typ === "sport" ? { sport } : {}),
      // "wenn es drin liegt" (Entscheid vom 17.11.2026): nur bei einer Sportart.
      ...(r.typ === "sport" && r.weich === true ? { weich: true as const } : {}),
      ...(min != null ? { min } : {}),
      ...(max != null ? { max } : {}),
      ...(ab ? { ab } : {}),
      ...(bis ? { bis } : {}),
      ...(grund ? { grund } : {}),
    });
  }
  return { regeln, abgelehnt };
}

// Kalender fehlen hier bewusst: eine Kalender-Verbindung haelt mehrere
// einzeln freigebbare Kalender, und der Coach hat dafuer bereits den
// feineren Weg (wettkampfKalender mit lesen/titel). Eine ganze
// Kalender-Verbindung zu kappen ist eine Entscheidung fuer /verbindungen.
const TRENNBARE_PROVIDER = [
  "strava",
  "garmin",
  "whoop",
  "oura",
  "polar",
  "suunto",
  "wahoo",
  "coros",
  "zwift",
  "mywhoosh",
  "apple_health",
  "health_connect",
  "google_health",
  "telegram",
  "whatsapp",
] as const;

export const SETTINGS_TOOL: Anthropic.Tool = {
  name: "update_athlete_settings",
  description:
    "Einstellungen aendern: Sportart, Level, Saisonziel, Wohnort, Wochenziel, Rahmenbedingungen, Vorlieben, Anweisungen, Morgen-Briefing, Essenshinweise, Uhr-Auto-Push.",
  // ── SCHEMA BEWUSST KNAPP ─────────────────────────────────────────────────
  //
  // Dieses Werkzeug war mit 1'571 Tokens das mit Abstand groesste von 13 und
  // machte allein rund ein Viertel aller Werkzeug-Definitionen aus. Die
  // Definitionen gehen bei JEDER Nachricht mit; auf einem kalten Cache werden
  // sie zum doppelten Preis geschrieben.
  //
  // Beschreibungen stehen deshalb nur noch dort, wo der Feldname die Regel
  // NICHT schon traegt — also bei Einheiten (Stunden statt Kilometer),
  // Sonderwerten (0 = offen), Vorsichtsregeln (erst bestaetigen) und
  // Ersetzungssemantik. Selbsterklaerende Felder (goal, city, constraints,
  // preferences) brauchen keine.
  input_schema: {
    type: "object",
    properties: {
      sport: { type: "string", enum: SPORT_IDS, description: "Erst im Chat bestaetigen lassen." },
      level: { type: "string", enum: LEVEL_IDS, description: "Erst im Chat bestaetigen lassen." },
      goal: { type: "string", description: "Saisonziel." },
      name: { type: "string", description: "Anzeigename — nur wenn er ausdruecklich anders angesprochen werden will." },
      city: { type: "string", description: "Wohnort (fuer das Wetter)." },
      timezone: { type: "string", description: "IANA-Zone, z.B. Europe/Zurich. Setzen, wenn er verreist ist oder Uhrzeiten nicht stimmen." },
      wettkampfKalender: {
        type: "object",
        description:
          "Einstellungen eines verbundenen Kalenders. Ohne 'name' kommt die Liste aller Kalender mit ihrem Zustand zurueck. " +
          "lesen=true schaltet den Kalender ueberhaupt erst frei (ohne das siehst du KEINE Termine daraus). " +
          "titel=true zeigt dir zusaetzlich, WAS der Termin ist statt nur 'belegt'. " +
          "aktiv=true macht jeden Termin darin zu einem Wettkampf (fuer Vereins- oder Rennkalender-Abos).",
        properties: {
          name: { type: "string", description: "Teil des Kalendernamens." },
          // ── DIE ZWEI SCHALTER, DIE ALLES ENTSCHEIDEN ──────────────────────
          //
          // Sie waren ausschliesslich ueber das Formular auf /verbindungen
          // erreichbar. Beide stehen standardmaessig auf AUS — ein Athlet, der
          // seinen Kalender verbindet und dann fragt "warum siehst du meine
          // Termine nicht?", konnte im Chat nichts dagegen tun, und der Coach
          // konnte ihm nur sagen, er solle eine Seite aufsuchen. Genau so
          // entsteht das Gefuehl, dem Bot fehlten Funktionen.
          lesen: { type: "boolean" },
          titel: { type: "boolean" },
          aktiv: { type: "boolean" },
          prioritaet: { type: "string", enum: ["A", "B", "C"], description: "Vorgabe fuer alle Termine dieses Kalenders." },
        },
        additionalProperties: false,
      },
      birthYear: { type: "integer", description: "Vierstellig. Zusammen mit heightCm/sex Pflicht fuer den Kalorienbedarf (6.5). Nennt er das ganze Datum, birthDate nehmen." },
      birthDate: { type: "string", description: "Geburtsdatum JJJJ-MM-TT, setzt das Jahr mit. Nur, was er selbst nennt — nie ein Datum erraten." },
      heightCm: { type: "integer" },
      sex: { type: "string", enum: ["m", "w"], description: "Nie annehmen, immer fragen." },
      koerperkompositionGeklaertAm: {
        type: "string",
        description:
          "RF-12: Datum (YYYY-MM-DD oder 'heute') der aerztlichen Klaerung eines Energie-Verdachts — hebt die Ausblendung der Gewichtsanzeige auf. NUR setzen, wenn die Athletin die Klaerung ausdruecklich meldet; nie aus einem abklingenden Signal ableiten.",
      },
      trainingAgeYears: {
        type: "integer",
        description:
          "Jahre systematisches Training (nicht Level!). Bestimmt Adaptationsgeschwindigkeit und ob Blockperiodisierung passt. 0 = faengt gerade an.",
      },
      weeklyGoalHours: { type: "number", description: "Wochenbudget in STUNDEN. 0 = offen, der Coach bestimmt." },
      secondarySports: { type: "array", items: { type: "string" }, description: `Hybrid: ALLE weiteren Sportarten neben der Hauptsportart. Kennungen: ${SPORT_IDS.join(", ")}. Ist seine nicht dabei (Rudern, Tennis), nimm sein Wort dafuer. Leer = kein Hybrid.` },
      constraints: { type: "string", description: "Rahmenbedingungen, z.B. verfuegbare Tage." },
      preferences: { type: "string" },
      methodologyPreference: {
        type: "string",
        description:
          "Dauerhafte Anweisungen an dich (Methodik, Stil, feste Wuensche). ERSETZT den bisherigen Text vollstaendig — Vorhandenes mit uebernehmen.",
      },
      coachStyle: {
        type: "string",
        enum: [...COACH_STYLES],
        description:
          `Wie du auftrittst: director = direkt und knapp, partner = warm und ausgewogen, companion = ohne Druck. Nennt er einen NAMEN, ist das dasselbe (${NAMEN_ZUORDNUNG}). NUR setzen, wenn er es ausdruecklich sagt ('sei direkter', 'nimm den Druck raus') — NIE aus seinem Schreibstil ableiten. Wirkt ab der NAECHSTEN Nachricht: sag zu, statt zu behaupten, du schreibst schon anders.`,
      },
      replyLength: {
        type: "string",
        enum: [...REPLY_LENGTHS],
        description:
          "Wie ausfuehrlich du antwortest. Gilt fuer Chat UND die ungefragten Nachrichten. Dieselbe Regel: nur auf ausdrueckliche Bitte ('fass dich kuerzer', 'erklaer mehr'), nie weil er selbst kurz schreibt. Wirkt ab der naechsten Nachricht.",
      },
      essenHinweise: {
        type: "string",
        enum: [...ESSEN_HINWEISE],
        description:
          "Wann du Essen und Trinken VON DIR AUS ansprichst (Auswahl auf /coach): aus = nur wenn er fragt, morgens = nur im Morgengruss, zaehlt = morgens, nach dem Training, abends. Nur auf ausdrueckliche Bitte ('keine Essenstipps mehr'). Warnung bei zu wenig Energie, Essplan und abgemachte Erinnerungen bleiben.",
      },
      textVorlieben: {
        type: "array",
        items: { type: "string", enum: [...TEXT_VORLIEBEN] },
        description:
          "Was er in deinen Texten NICHT mehr lesen will, kommt zu den bisherigen dazu (Auswahl auf /coach): trinkmengen = keine ml, dl oder Liter beim Trinken, emojis = keine Emojis. Nur auf ausdrueckliche Bitte ('keine Milliliter mehr'). Der Code haelt es in Nachrichten, Plan und Essplan ein, ab dieser Antwort. Jeden anderen Wunsch an deine Texte merkst du mit manage_memory.",
      },
      textVorliebenAufheben: {
        type: "array",
        items: { type: "string", enum: [...TEXT_VORLIEBEN] },
        description: "Was davon er wieder lesen will ('Emojis sind doch in Ordnung').",
      },
      trainingApproach: {
        type: "string",
        enum: [...TRAINING_APPROACHES],
        description:
          "Wie hart er trainieren WILL: easy = im Zweifel vorsichtiger, balanced = Mitte, hard = im Zweifel anspruchsvoller, aggressiv = so viel Reiz wie die Werte hergeben. Verschiebt NUR die Position innerhalb dessen, was Framework und Daten zulassen — Gates, Deload, Taper und Warnsignale bleiben unveraendert; sag das dazu, wenn er auf aggressiv geht.",
      },
      trainingSkeleton: {
        type: "array",
        description:
          "R-35 Wochenskelett: welcher Wochentag welche ROLLE traegt. Nur genannte Tage angeben: nicht genannte Tage BLEIBEN stehen — was wegfaellt, gehoert in trainingSkeletonEntfernen.",
        items: {
          type: "object",
          properties: {
            tag: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
            slot: { type: "string", enum: ["am", "pm"], description: "Nur bei zwei Einheiten am Tag." },
            rolle: {
              type: "string",
              enum: ["schluessel", "grundlage", "athletik", "ruhe", "fix"],
              description:
                "schluessel = harte Einheit (Intensitaet bestimmt die Zykluswoche, NICHT hier), grundlage = locker, athletik = Kraft, ruhe = fester freier Tag, fix = externer Termin.",
            },
            sport: { type: "string", description: "Nur bei Hybrid." },
            hinweis: { type: "string", description: "Kurz, z.B. 'Vereinstraining 19:30'." },
            anker: {
              type: "boolean",
              description:
                "R-61 Ankereinheit: wird bei knapper Woche NIE gestrichen (hoechstens zwei je Skelett, nur schluessel/grundlage/athletik). false hebt die Markierung auf.",
            },
            freiwillig: {
              type: "boolean",
              description:
                "Nur bei rolle fix: true, wenn er nur nach Lust hingeht ('Matchli, wenn ich Lust habe', 'Lauftreff, wenn es passt'). Bleibt stehen, wenn du den Tag nur neu benennst; false macht ihn wieder verbindlich.",
            },
            ab: {
              type: "string",
              description:
                "Nur bei rolle fix: ab diesem Datum (YYYY-MM-DD) gilt der feste Termin ('ab uebernaechster Woche jeden Mittwoch Matchli').",
            },
          },
          required: ["tag", "rolle"],
          additionalProperties: false,
        },
      },
      streichreihenfolge: {
        type: "array",
        description:
          "R-61 Streichreihenfolge: in welcher Reihenfolge Einheiten bei knapper Woche fallen ('zuerst Fr pm, dann Mo'). ERSETZT die bisherige Reihenfolge vollstaendig.",
        items: {
          type: "object",
          properties: {
            tag: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
            slot: { type: "string", enum: ["am", "pm"] },
          },
          required: ["tag"],
          additionalProperties: false,
        },
      },
      streichreihenfolgeAufheben: { type: "boolean", description: "Streichreihenfolge ganz aufheben." },
      trainingSkeletonEntfernen: {
        type: "array",
        description:
          "Wochentage, die aus dem Skelett verschwinden — PFLICHT, sobald ein fester Termin dauerhaft wegfaellt ('kein Training mehr am Di und Do', 'nur noch das Matchli am Mittwoch').",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      trainingSkeletonAufheben: { type: "boolean", description: "Skelett ganz aufheben; feste Regeln und Makroplan bleiben." },
      keineIntensitaetAn: {
        type: "array",
        description:
          "R-35 Ausschlussregel: an diesen Wochentagen NIE eine harte Einheit ('freitags nie Schwelle'). Anders als eine Rolle legt das den Tag nicht fest — er bleibt frei gestaltbar, nur ohne Intensitaet.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      keineIntensitaetAufheben: {
        type: "array",
        description: "Diese Ausschlussregeln wieder aufheben.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      keineDoppelAn: {
        type: "array",
        description:
          "Feste Abmachung: an diesen Wochentagen hoechstens EINE Einheit, keine Doppeleinheit ('Di bis Do kann ich nur einmal'). Eine gekoppelte Einheit in EINEM Eintrag ('Kraft, danach Ride') bleibt erlaubt.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      keineDoppelAufheben: {
        type: "array",
        description: "Diese Tage duerfen wieder zwei Einheiten tragen.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      nieVormittagsAn: {
        type: "array",
        description:
          "Feste Abmachung: an diesen Wochentagen kein Training vor 12 Uhr ('morgens arbeite ich', 'Di-Fr morgens geht nichts'). Gilt fuer jede Einheit, auch Kraft.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      nieVormittagsAufheben: {
        type: "array",
        description: "An diesen Tagen ist vormittags wieder Training moeglich.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      keinRuhetagAn: {
        type: "array",
        description:
          "Feste Abmachung: an diesen Wochentagen KEIN Ruhetag ('nur Mo und Fr sind Ruhetage', 'ich will jeden Tag gehen ausser Di'). Trag die UEBRIGEN Tage ein — die Ruhetage selbst sind Rollen 'ruhe' im trainingSkeleton.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      keinRuhetagAufheben: {
        type: "array",
        description: "An diesen Tagen darf wieder ein Ruhetag liegen.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      harteErstNachmittagsAn: {
        type: "array",
        description:
          "Feste Abmachung: an diesen Wochentagen keine HARTE Einheit (Schwelle/HIT) vor 12 Uhr ('harte Laeufe nicht morgens im Dunkeln'). Lockere Einheiten und Kraft duerfen morgens bleiben — fuer 'gar nichts vormittags' gibt es nieVormittagsAn.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      harteErstNachmittagsAufheben: {
        type: "array",
        description: "An diesen Tagen duerfen harte Einheiten wieder morgens liegen.",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      dauerGrenzen: {
        type: "array",
        description:
          "Feste Abmachung ueber die Trainingszeit eines Wochentags, fuer alle Einheiten des Tages zusammen: hoechstensMin = mehr Zeit hat er an dem Tag nicht ('dienstags hoechstens 60 Min', 'Di nur 55-60 Min' -> 60), mindestensMin = so lang soll es mindestens sein ('der Samstags-Anker immer 60 Min', 'Gehen immer 45 Min' an den Gehtagen). Teil-Aenderung: nicht genannte Tage bleiben; ein neuer Wert ersetzt den alten.",
        items: {
          type: "object",
          properties: {
            tag: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
            hoechstensMin: { type: "integer", minimum: 10, maximum: 600 },
            mindestensMin: { type: "integer", minimum: 10, maximum: 600 },
          },
          required: ["tag"],
          additionalProperties: false,
        },
      },
      dauerGrenzenAufheben: {
        type: "array",
        description: "Die Dauer-Grenzen dieser Tage aufheben (hoechstens und mindestens).",
        items: { type: "string", enum: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] },
      },
      wochenregeln: {
        type: "array",
        description:
          "Feste Abmachung ueber eine ZAHL PRO KALENDERWOCHE (Montag bis Sonntag) — nicht ueber einen Wochentag. typ 'qualitaet' = harte Einheiten (Schwelle/HIT), typ 'kraft' = Krafteinheiten (nur min). " +
          "Beispiele: 'ich will zwei Qualitaetsreize pro Woche' -> {typ:'qualitaet', min:2, max:2}; 'hoechstens eine harte Einheit' -> {typ:'qualitaet', max:1}; 'zweimal Kraft pro Woche' -> {typ:'kraft', min:2}; " +
          "'diese Woche keine Kraft, das Knie' -> {typ:'kraft', min:0, bis:'<Sonntag dieser Woche>', grund:'Knie'}; 'ich mache grundsaetzlich kein Krafttraining' -> {typ:'kraft', min:0} (sag ihm vorher, was er damit aufgibt). " +
          "typ 'vo2max' ist der VO2max-ENTWICKLUNGSBLOCK (Ausdauersportart, kein Einsteiger; im Framework-Block die Zeile 'VO2max-Erhalt' bzw. die Masters-Zeile): 3-6 Wochen, in denen die harten Tage VO2max-Formate sind und die Schwelle nur auf Erhalt laeuft — nur, wenn der Athlet zugestimmt hat. " +
          "Beispiel: {typ:'vo2max', min:1, max:2, bis:'<in 4 Wochen>', grund:'VO2max faellt, Vorbereitung'}. " +
          "typ 'block' ist die BLOCKPHASE fuer Rad und MTB (nur mit Rad oder MTB als Hauptsportart, kein Einsteiger, keine Fundamentphase): 4 bis 12 Wochen im Blockmodell statt jede Woche Qualitaetsreize nach Wochenstunden — die erste Woche ist die Blockwoche mit dichten harten Tagen, danach drei Grundlagenwochen mit je einer harten Einheit, und so weiter. " +
          "Schlag sie nur in der spezifischen Vorbereitung oder vor dem Saisonhoehepunkt vor, und setz sie nur, wenn der Athlet zugestimmt hat. Beispiel: {typ:'block', ab:'<Montag>', bis:'<Sonntag in 8 Wochen>', grund:'Vorbereitung Rundfahrt'}. " +
          "NUR DIESES FELD HAELT EINE WOCHENZAHL: Planung, Planpruefung und Planpflege zaehlen genau sie. " +
          "typ 'sport' ist eine Abmachung ueber eine WEITERE SPORTART je Woche (nur min, mit sport): 'Rad einmal pro Woche, wenn es drin liegt' -> {typ:'sport', sport:'radsport', min:1, weich:true}; 'jede Woche Rad' (fest) -> ohne weich. Wuenscht er eine MISCHUNG zweier Sportarten ('eine schoene Durchmischung von Velo und Laufen'), frag nach der Zahl je Woche fuer die Zweitsportart und setz sie hier: ohne Zahl entscheidet jeder Neuaufbau die Mischung neu. " +
          "Je typ gilt eine Regel (bei 'sport' je Sportart eine), eine neue ersetzt die alte.",
        items: {
          type: "object",
          properties: {
            typ: { type: "string", enum: ["kraft", "qualitaet", "vo2max", "sport", "block"] },
            sport: { type: "string", description: `Nur bei typ sport: welche Sportart. Eine Kennung (${SPORT_IDS.join(", ")}) oder das Wort, das bei secondarySports steht (z.B. Rudern).` },
            weich: {
              type: "boolean",
              description:
                "Nur bei typ sport: true heisst «wenn es drin liegt» — eingeplant an einem freien Tag (ein Ruhetag bleibt, der Wochenumfang reicht) oder an Stelle einer kurzen lockeren Einheit, gleich lang; nie an einem festen Termin, nie an Stelle des Ankers, des langen Laufs oder einer harten Einheit.",
            },
            min: { type: "integer", minimum: 0, maximum: 5 },
            max: { type: "integer", minimum: 0, maximum: 5, description: "Bei typ qualitaet und vo2max." },
            ab: { type: "string", description: "YYYY-MM-DD, erster Tag der Gueltigkeit (bei 'ab naechster Woche' der Montag). Weglassen fuer sofort. Nicht bei typ vo2max." },
            bis: { type: "string", description: "YYYY-MM-DD, letzter Tag der Gueltigkeit. Weglassen fuer dauerhaft." },
            grund: { type: "string", description: "Kurz, in den Worten des Athleten." },
          },
          required: ["typ"],
          additionalProperties: false,
        },
      },
      festeRegeln: {
        type: "array",
        description:
          "Was NIE im Plan stehen soll. Ebenso jede Zusage von dir, die laenger gilt als heute ('kein Test vor dem 10.', 'lockere Laeufe nur noch nach Puls'). Sechs Arten: " +
          "'paar' = eine Einheit nie am selben Tag wie eine andere (lage selberTag), nie am Tag davor (tagDavor) oder danach (tagDanach). 'Kraft nie am MX-Tag' -> {art:'paar', einheit:'kraft', lage:'selberTag', bezug:'mx'}; 'am Tag nach dem Match nicht laufen' -> {art:'paar', einheit:'lauf', lage:'tagDanach', bezug:'fussball'}; 'vor dem Longrun nichts Hartes' -> {art:'paar', einheit:'hart', lage:'tagDavor', bezug:'lang'}. " +
          "'ohne' = diese Woerter kommen in keiner Einheit vor, mit in nur in dieser Art Einheit. 'keine Unterarm-Uebungen mehr' -> {art:'ohne', begriffe:['unterarm','griffkraft','handgelenk'], in:'kraft'}; 'keine Burpees' -> {art:'ohne', begriffe:['burpee']}. 'ich habe keinen Kabelzug' -> {art:'ohne', begriffe:['kabelzug','latzug','face pull'], in:'kraft'}. Nimm die Wortstaemme, wie sie in einer Uebungsliste stehen, ab 4 Buchstaben. 'kein Leistungstest vor dem 10. Januar' -> {art:'ohne', begriffe:['test'], bis:'<der Tag davor>'}: dann schlaegt auch die App keinen Test mehr vor. " +
          "'vorgabe' = wonach er eine Art Einheit steuert; Zielwerte in einer anderen Groesse stehen dann nicht mehr im Plan und nicht auf der Uhr, und die Auswertung misst nur daran. 'lockere Laeufe nur noch mit Pulsbereich' -> {art:'vorgabe', einheit:'lauf', nur:'locker', fuehrt:'puls'}; 'auf dem Rad nur nach Watt' -> {art:'vorgabe', einheit:'rad', fuehrt:'watt'}; 'lauf ich lieber nach Gefuehl' -> {art:'vorgabe', einheit:'lauf', fuehrt:'gefuehl'}. " +
          "'folge' = hoechstens so viele Tage hintereinander mit dieser Art, danach 'ruhe' heisst: der Tag darauf bleibt frei. 'nach zwei Fahrtagen ein Ruhetag' -> {art:'folge', einheit:'mx', hoechstens:2, danach:'ruhe'}; 'nie drei harte Tage am Stueck' -> {art:'folge', einheit:'hart', hoechstens:2}. " +
          "'rueckfrage' = nichts wird kuerzer, leichter oder gestrichen, ohne ihn vorher zu fragen. 'kuerz nichts ohne Ruecksprache' -> {art:'rueckfrage'}. " +
          "'fenster' = wann er das Geraet oder den Ort fuer eine Art Einheit hat. wann nennt ALLE Zeiten, in denen sie geht; [] = sie geht gar nicht. 'bei der Arbeit habe ich kein Rad, unter der Woche nur abends' -> {art:'fenster', einheit:'rad', wann:[{tage:['Mo','Di','Mi','Do','Fr'], abUhr:'17:00'},{tage:['Sa','So']}], ort:'kein Rad bei der Arbeit'}; 'auf die Rolle nur am Wochenende' -> {art:'fenster', einheit:'rad', mit:['rolle'], wann:[{tage:['Sa','So']}]}; 'das Hallenbad ist den Januar ueber zu' -> {art:'fenster', einheit:'schwimmen', wann:[], bis:'<31. Januar>'}; 'ich habe gerade kein Rad', 'bin bis Sonntag in den Ferien, ohne Rad' -> {art:'fenster', einheit:'rad', wann:[], bis:'<letzter Tag ohne Rad>'}. Sagt er nur 'abends', nimm 17:00 und sag ihm, womit du rechnest. " +
          "NICHT hierher: eine Zahl pro Woche (wochenregeln), was an einem Wochentag fuer JEDE Einheit gilt (trainingSkeleton, keineIntensitaetAn, nieVormittagsAn, dauerGrenzen), eine Beschwerde (manage_injury).",
        items: {
          type: "object",
          properties: {
            art: { type: "string", enum: ["paar", "ohne", "vorgabe", "folge", "rueckfrage", "fenster"] },
            einheit: { type: "string", enum: [...REGEL_EINHEITEN], description: "Bei paar: was nicht dort stehen soll. Bei vorgabe: welche Einheiten (lauf, rad, schwimmen, lang, hart, training). Bei folge: welche Tage gezaehlt werden (mx = Fahrtage). Bei fenster: wofuer er das Geraet oder den Ort braucht." },
            lage: { type: "string", enum: [...REGEL_LAGEN], description: "Bei paar." },
            bezug: { type: "string", enum: [...REGEL_EINHEITEN], description: "Bei paar: die andere Einheit." },
            begriffe: { type: "array", items: { type: "string" }, description: "Bei ohne: die Woerter." },
            in: { type: "string", enum: [...REGEL_EINHEITEN], description: "Bei ohne: nur in dieser Art Einheit. Weglassen fuer alle." },
            nur: { type: "string", enum: ["locker", "hart"], description: "Bei vorgabe: nur die lockeren oder nur die harten. Weglassen fuer beide." },
            fuehrt: { type: "string", enum: [...REGEL_VORGABEN], description: "Bei vorgabe: die eine Groesse, nach der er steuert." },
            hoechstens: { type: "integer", minimum: 1, maximum: FOLGE_MAX, description: "Bei folge: so viele Tage hintereinander." },
            danach: { type: "string", enum: ["ruhe", "locker"], description: "Bei folge: der Tag danach ist ein Ruhetag (ruhe) oder hoechstens locker (locker: 'Ruhetag oder lockerer Tag')." },
            wann: {
              type: "array",
              description: "Bei fenster: jede Zeit, in der es geht, auch die Tage ohne Einschraenkung. Ein Tag, der hier fehlt, ist gesperrt.",
              items: {
                type: "object",
                properties: {
                  tage: { type: "array", items: { type: "string", enum: [...WOCHENTAGE] }, description: "Weglassen fuer jeden Tag." },
                  abUhr: { type: "string", description: "HH:MM, frueheste Startzeit." },
                  bisUhr: { type: "string", description: "HH:MM, bis dann ist die Einheit fertig." },
                },
                additionalProperties: false,
              },
            },
            mit: { type: "array", items: { type: "string" }, description: "Bei fenster: gilt nur fuer Einheiten, die eines dieser Geraete nennen (['rolle'], ['laufband']), ab 4 Buchstaben." },
            ausser: { type: "array", items: { type: "string" }, description: "Bei fenster: gilt nicht fuer Einheiten, die eines dieser Geraete nennen ('Rad draussen nur am Wochenende, die Rolle geht immer' -> ['rolle'])." },
            ort: { type: "string", description: "Bei fenster: der Grund in wenigen Worten ('Rad steht zu Hause')." },
            wortlaut: { type: "string", description: "PFLICHT: was er gesagt hat, in seinen Worten." },
            ab: { type: "string", description: "YYYY-MM-DD, wenn sie erst spaeter beginnt." },
            bis: { type: "string", description: "YYYY-MM-DD, wenn sie befristet ist. Weglassen fuer dauerhaft." },
          },
          required: ["art", "wortlaut"],
          additionalProperties: false,
        },
      },
      festeRegelnAufheben: {
        type: "array",
        description: "Kennungen der festen Regeln, die der Athlet aufhebt (stehen im Wochenskelett in eckigen Klammern).",
        items: { type: "string" },
      },
      makroplan: {
        type: "array",
        description:
          "Was fuer die kommenden WOCHEN gilt: je Woche Stunden, Zahl der Fahrtage (Motocross), wichtigste Einheit, Zahl der Einheiten je Art und Schwerpunkt. Einigt ihr euch auf einen Verlauf ueber mehrere Wochen, oder geben er oder sein Trainer einen vor (makroplanVon), speicher ihn HIER in derselben Antwort: eine Chatnachricht sieht spaeter niemand mehr. Eine genannte Woche ersetzt die alte ganz, die uebrigen bleiben. Trag nur ein, was abgemacht ist oder dort steht — keine Zahl erfinden; was fehlt oder nicht zu lesen ist, fragst du.",
        items: {
          type: "object",
          properties: {
            woche: { type: "string", description: "YYYY-MM-DD, der Montag der Woche (ein anderer Tag der Woche geht auch)." },
            stunden: { type: "number", description: "Trainingsstunden der Woche." },
            fahrtage: { type: "integer", minimum: 0, maximum: 7, description: "Zahl der Motocross-Fahrtage." },
            anker: {
              type: "object",
              description: "Die wichtigste Einheit der Woche, wenn der Plan eine nennt ('Longrun 2 h am Sonntag').",
              properties: {
                art: { type: "string", enum: [...REGEL_EINHEITEN] },
                minuten: { type: "integer", minimum: 10, maximum: 900 },
                tag: { type: "string", enum: [...WOCHENTAGE] },
              },
              required: ["art"],
              additionalProperties: false,
            },
            anzahl: {
              type: "object",
              description: "Wie viele Einheiten je Art, nur was der Plan nennt ('zweimal Kraft, drei Laeufe' -> {kraft:2, lauf:3}; hart = harte Einheiten). Fahrtage stehen in fahrtage.",
              properties: Object.fromEntries(REGEL_EINHEITEN.filter((e) => e !== "mx" && e !== "beinkraft").map((e) => [e, { type: "integer", minimum: 0, maximum: 14 }])),
              additionalProperties: false,
            },
            schwerpunkt: { type: "string", description: "Nur wenn abgemacht, kurz: Entlastung, Grundlage, Taper …" },
            notiz: { type: "string", description: "Was sonst fuer diese Woche gilt (z.B. 'Fahrtage 31.12. und 1.1.')." },
          },
          required: ["woche"],
          additionalProperties: false,
        },
      },
      makroplanVon: {
        type: "string",
        enum: ["trainer", "athlet"],
        description:
          "Wer diese Wochen (und die festeRegeln im selben Aufruf) vorgibt. trainer: sein eigener Trainer, ein Mensch ausserhalb dieser App, auch wenn der Plan als Foto oder Dokument kommt; nie du selbst. athlet: er selbst nennt seine Wochen. Weglassen, wenn ihr sie zusammen ausgehandelt habt.",
      },
      makroplanEntfernen: {
        type: "array",
        description: "Wochen (YYYY-MM-DD), die aus dem Makroplan fallen.",
        items: { type: "string" },
      },
      wochenregelnAufheben: {
        type: "array",
        description: "Die vereinbarte Wochenzahl dieser Art aufheben — es gelten wieder die Standardwerte ('vo2max' beendet den Entwicklungsblock vor seinem Ende, 'sport' hebt jede vereinbarte Sportart auf, 'block' beendet die Blockphase).",
        items: { type: "string", enum: ["kraft", "qualitaet", "vo2max", "sport", "block"] },
      },
      fundament: {
        type: "object",
        description:
          "Die Fundamentphase (Block '## Fundamentphase (gerechnet)'): die Vorsichtsphase eines Einsteigers oder eines Wiedereinsteigers nach langer Pause. " +
          "NUR hier beginnen, verlaengern oder beenden — nie als Gedaechtnis-Notiz. " +
          "'beginnen': der Athlet sagt, er steige nach mindestens 12 Wochen Pause wieder ein (pauseWochen; darunter gilt der kurze Wiedereinstieg automatisch). " +
          "'verlaengern': nur mit grund UND bis (YYYY-MM-DD), hoechstens 12 Wochen; bei einem Neuling ist 'laeuft planmaessig' ein Grund. " +
          "'beenden': mit grund; beim Einsteiger wird das Level Amateur. Die Phase endet sonst ueber ihre Kriterien, nicht durch dich. " +
          "'keinePause': mit grund; er hat in der angeblichen Pause trainiert, nur nicht aufgezeichnet. Dann gelten weder Wiedereinstieg noch Fundamentphase, auch wenn noch keine laeuft.",
        properties: {
          aktion: { type: "string", enum: ["beginnen", "verlaengern", "beenden", "keinePause"] },
          pauseWochen: { type: "integer", minimum: 12, description: "Nur bei beginnen: die Pause in Wochen, wie der Athlet sie nennt." },
          bis: { type: "string", description: "Nur bei verlaengern: YYYY-MM-DD, bis wann." },
          grund: { type: "string", description: "Bei verlaengern, beenden und keinePause PFLICHT, kurz in den Worten des Athleten." },
        },
        required: ["aktion"],
        additionalProperties: false,
      },
      morningBriefingEnabled: { type: "boolean" },
      morningBriefingTime: { type: "string", description: "Fruehester Versand, HH:MM." },
      morningBriefingLatest: { type: "string", description: "Spaetester Versand, HH:MM — dann auch ohne die Nacht. Leer = Vorgabe." },
      garminAutoPush: { type: "boolean", description: "Neue Einheiten automatisch auf die Uhr, ohne Freigabe auf /plan." },
      indexFingerCm: { type: "number", description: "Zeigefingerlaenge — Referenzmass fuer Portionen auf Essensfotos." },
      // ── TRENNEN, ABER NIE VERBINDEN ──────────────────────────────────────
      //
      // Das Verbinden braucht einen OAuth-Weiterleitungsablauf oder ein
      // Passwort (Zwift, iCloud) und bleibt deshalb im Browser. Das Trennen hat
      // diesen Grund nicht — "trenn Strava, das doppelt meine Garmin-Einheiten"
      // war trotzdem nur ueber /verbindungen moeglich.
      verbindungTrennen: {
        type: "string",
        enum: TRENNBARE_PROVIDER,
        description:
          "Verbindung trennen. LOESCHT auch alle Aktivitaeten und Gesundheitswerte aus dieser Quelle — vorher ausdruecklich bestaetigen lassen, nicht rueckgaengig zu machen.",
      },
      sourcePriority: {
        type: "array",
        items: { type: "string", enum: DEFAULT_SOURCE_PRIORITY },
        description:
          "Datenquellen, wichtigste zuerst. Bei gleichem Wert gewinnt die vordere; fehlt dort einer, ergaenzt die naechste. Am besten die ganze Wunschliste angeben.",
      },
      fahrtagVerfuegbarkeit: {
        type: "array",
        description:
          "Nur Motocross: ob ein Fahrtag an einem Datum stattfinden kann ('am Samstag ist die Strecke zu', 'Motorrad bis Freitag in der Werkstatt'). Je Datum ein Eintrag. moeglich false legt den Fahrtag um (ein fester MX-Termin faellt an dem Datum aus, die Woche wird umgeplant), true nimmt eine Absage zurueck.",
        items: {
          type: "object",
          properties: {
            datum: { type: "string", description: "YYYY-MM-DD" },
            moeglich: { type: "boolean" },
            grund: { type: "string", description: "Woran es liegt, kurz (Strecke, Wetter, Motorrad, Transport)." },
          },
          required: ["datum", "moeglich"],
        },
      },
      aufnahme: {
        type: "object",
        description:
          "Was im Block '## Aufnahme (neues Konto)' noch fehlt, sobald er es sagt. Nur, was er gesagt hat. " +
          "Was genau schmerzte, gehoert in manage_injury, nie hierher.",
        properties: {
          rollen: { type: "object", additionalProperties: { type: "string", enum: ["ernsthaft", "ausgleich"] }, description: "Je Zweitsportart (Kennung wie in secondarySports): will er dort besser werden oder ist es Ausgleich." },
          trainer: { type: "boolean", description: "Hat er einen Trainer, dessen Vorgaben gelten?" },
          beschwerden: { type: "string", enum: ["nein", "ja"], description: "Beschwerden oder laenger krank in den letzten sechs Monaten." },
          springen: { type: "boolean", description: "Kann er heute ohne Schmerzen springen und schnell laufen?" },
          umfangMinuten: { type: "object", additionalProperties: { type: "integer" }, description: "Minuten pro Woche der letzten vier Wochen, je Sportart (Kennung)." },
        },
        additionalProperties: false,
      },
      reasoning: {
        type: "string",
        description: "Was er gesagt hat und was sich aendert, 1-2 Saetze. Wird als Gedaechtnis-Eintrag gespeichert.",
      },
    },
    required: ["reasoning"],
  },
};

export type SettingsToolInput = {
  sport?: string;
  level?: string;
  goal?: string;
  city?: string;
  timezone?: string;
  name?: string;
  birthYear?: number;
  birthDate?: string;
  heightCm?: number;
  sex?: string;
  koerperkompositionGeklaertAm?: string;
  trainingAgeYears?: number;
  weeklyGoalHours?: number;
  secondarySports?: string[];
  constraints?: string;
  preferences?: string;
  methodologyPreference?: string;
  coachStyle?: string;
  replyLength?: string;
  essenHinweise?: string;
  textVorlieben?: unknown;
  textVorliebenAufheben?: unknown;
  trainingApproach?: string;
  morningBriefingEnabled?: boolean;
  morningBriefingTime?: string;
  morningBriefingLatest?: string;
  trainingSkeleton?: unknown[];
  trainingSkeletonEntfernen?: string[];
  trainingSkeletonAufheben?: boolean;
  streichreihenfolge?: { tag: string; slot?: string }[];
  streichreihenfolgeAufheben?: boolean;
  keineIntensitaetAn?: string[];
  keineIntensitaetAufheben?: string[];
  keineDoppelAn?: string[];
  keineDoppelAufheben?: string[];
  nieVormittagsAn?: string[];
  nieVormittagsAufheben?: string[];
  keinRuhetagAn?: string[];
  keinRuhetagAufheben?: string[];
  harteErstNachmittagsAn?: string[];
  harteErstNachmittagsAufheben?: string[];
  dauerGrenzen?: { tag?: string; hoechstensMin?: number; mindestensMin?: number }[];
  dauerGrenzenAufheben?: string[];
  wochenregeln?: { typ?: string; sport?: string; min?: number; max?: number; ab?: string; bis?: string; grund?: string }[];
  wochenregelnAufheben?: string[];
  festeRegeln?: unknown[];
  festeRegelnAufheben?: string[];
  makroplan?: unknown[];
  makroplanVon?: string;
  makroplanEntfernen?: string[];
  fundament?: FundamentWerkzeugEingabe;
  garminAutoPush?: boolean;
  indexFingerCm?: number;
  sourcePriority?: string[];
  verbindungTrennen?: (typeof TRENNBARE_PROVIDER)[number];
  wettkampfKalender?: { name?: string; lesen?: boolean; titel?: boolean; aktiv?: boolean; prioritaet?: string };
  fahrtagVerfuegbarkeit?: { datum?: string; moeglich?: boolean; grund?: string }[];
  aufnahme?: AufnahmeAntworten;
  reasoning?: string;
};

export async function executeSettingsTool(userId: string, input: SettingsToolInput): Promise<string> {
  const reasoning = input.reasoning?.trim();
  if (reasoning) {
    await addMemoryEntry(userId, `Einstellungsänderung: ${reasoning}`, "chat", undefined, { art: "verlauf", urheber: "coach" });
  }

  const changed: string[] = [];
  /**
   * Werte, die das Modell geschickt hat und die NICHT uebernommen wurden.
   *
   * Getrennt von `changed`, damit die Rueckmeldung "abgelehnt" von "geaendert"
   * unterscheiden kann.
   */
  const abgelehnt: string[] = [];

  // Wettkampfkalender: eigener Zweig, weil er nicht auf athlete_profiles
  // schreibt, sondern auf eine Kalender-Zeile.
  if (input.wettkampfKalender) {
    const w = input.wettkampfKalender;
    const kalender = await getAllCalendars(userId);
    const suche = w.name?.trim().toLowerCase();
    const treffer = suche ? kalender.filter((k) => k.name.toLowerCase().includes(suche)) : [];
    if (treffer.length !== 1) {
      // Statt zu raten die Lage zeigen — bei null Treffern wie bei mehreren.
      const liste = kalender.length
        ? kalender
            .map(
              (k) =>
                `"${k.name}"${k.raceSource ? ` (Wettkampfkalender, Prio ${k.racePriority})` : ""}${k.readEnabled ? "" : " — gesperrt"}${k.readEnabled && !k.includeTitles ? " — ohne Titel" : ""}`,
            )
            .join(", ")
        : "keine Kalender verbunden";
      changed.push(
        treffer.length === 0
          ? `Kalender nicht eindeutig gefunden. Verbunden: ${liste}.`
          : `Mehrere Kalender passen auf "${w.name}": ${treffer.map((k) => `"${k.name}"`).join(", ")}. Bitte genauer benennen.`,
      );
    } else {
      const k = treffer[0];
      const r = await setCalendarAccess(userId, k.id, {
        ...(w.lesen != null ? { readEnabled: w.lesen } : {}),
        ...(w.titel != null ? { includeTitles: w.titel } : {}),
        ...(w.aktiv != null ? { raceSource: w.aktiv } : {}),
        ...(w.prioritaet ? { racePriority: w.prioritaet } : {}),
      });
      if (!r.ok) {
        changed.push(r.error);
      } else {
        // Jede gesetzte Einstellung einzeln bestaetigen — der Athlet soll
        // sehen, was tatsaechlich umgelegt wurde, nicht eine Sammelmeldung.
        const teile: string[] = [];
        if (w.lesen === true) teile.push("Termine werden jetzt gelesen");
        if (w.lesen === false) teile.push("gesperrt, die gespeicherten Termine sind gelöscht");
        if (w.titel === true) teile.push("Titel und Ort kommen mit");
        if (w.titel === false) teile.push("nur noch 'belegt', ohne Titel");
        if (w.aktiv === true)
          teile.push(`ist Wettkampfkalender${w.prioritaet ? `, Standard-Priorität ${w.prioritaet}` : ""} — die Termine werden beim nächsten Abruf übernommen`);
        if (w.aktiv === false) teile.push("ist kein Wettkampfkalender mehr (bereits übernommene Wettkämpfe bleiben)");
        if (w.aktiv == null && w.prioritaet) teile.push(`Standard-Priorität ${w.prioritaet}`);
        changed.push(
          teile.length > 0
            ? `"${k.name}": ${teile.join("; ")}.`
            : `"${k.name}": ${k.readEnabled ? "wird gelesen" : "gesperrt"}${k.readEnabled && !k.includeTitles ? ", ohne Titel" : ""}${k.raceSource ? `, Wettkampfkalender (Prio ${k.racePriority})` : ""}.`,
        );
      }
    }
  }
  // Sport/Level/Saisonziel/Wochenziel/Rahmenbedingungen/Vorlieben wirken
  // direkt auf den Trainingsinhalt — eine Änderung braucht danach eine
  // Neuplanung, damit der angezeigte Plan nicht von der neuen Einstellung
  // abweicht (dasselbe Prinzip wie update_training_plan).
  let needsReplan = false;
  // Nur ein Fahrtag ist abgesagt: das betrifft seine Woche, nicht den ganzen Plan (lib/plan.ts deferUmplanung).
  let fahrtagAbgesagt = false;
  const patch: Partial<{
    sport: Sport;
    level: Level;
    goal: string;
    city: string;
    timezone: string;
    birthYear: number | null;
    birthDate: string | null;
    heightCm: number | null;
    sex: string | null;
    trainingAgeYears: number | null;
    weeklyGoalHours: number | null;
    secondarySports: string[];
    constraints: string;
    preferences: string;
    methodologyPreference: string;
    coachStyle: CoachStyle;
    replyLength: ReplyLength;
    essenHinweise: EssenHinweise;
    textVorlieben: TextVorliebe[];
    trainingApproach: TrainingApproach;
    morningBriefingEnabled: boolean;
    morningBriefingTime: string;
    morningBriefingLatest: string | null;
    indexFingerCm: number | null;
    sourcePriority: string[] | null;
    trainingSkeleton: TrainingSkeleton | null;
    /** RF-12 (lib/koerperkomposition.ts). */
    koerperkompositionGeklaertAm: Date | null;
    /** Die Fundamentphase (lib/fundament.ts) — nur ueber fundamentAenderung oder den Levelwechsel. */
    fundament: FundamentEintrag | null;
    /** Die Verfuegbarkeit je Fahrtag (lib/verfuegbarkeit.ts), nur MX. */
    verfuegbarkeit: VerfuegbarkeitEintrag[] | null;
  }> = {};

  // ── EIN UNGUELTIGER WERT WIRD GEMELDET, NICHT VERSCHLUCKT ─────────────────
  //
  // Vorher hiess die Bedingung "wenn gesetzt UND gueltig, dann schreiben" —
  // ein ungueltiger Wert fiel also lautlos heraus: kein Eintrag in `changed`,
  // keine Fehlermeldung, und wenn es das einzige Feld war, antwortete das
  // Werkzeug sogar "Keine konkreten Einstellungen angegeben". Schickt das
  // Modell `level: "fortgeschritten"` (genau der Wert, vor dem der
  // Kennenlern-Prompt warnt), bleibt der Athlet stillschweigend auf
  // "einsteiger". Direkt daneben brechen `sex` und `heightCm` sauber ab.
  //
  // Bewusst NICHT deren `return`-Muster uebernommen: ein frueher Ausstieg
  // verwirft alles andere aus demselben Aufruf — ein abgelehntes Level soll
  // nicht das im selben Zug gesetzte Ziel mitreissen.
  if (input.sport != null) {
    if (SPORT_IDS.includes(input.sport as Sport)) {
      patch.sport = input.sport as Sport;
      changed.push(`Sportart → ${input.sport}`);
      needsReplan = true;
    } else {
      abgelehnt.push(
        `"${input.sport}" ist keine gültige Sportart — NICHT gespeichert. Erlaubt: ${SPORT_IDS.join(", ")}. Frag nach und setz sie erneut.`,
      );
    }
  }
  if (input.level != null) {
    if (LEVEL_IDS.includes(input.level as Level)) {
      patch.level = input.level as Level;
      changed.push(`Level → ${input.level}`);
      needsReplan = true;
    } else {
      abgelehnt.push(
        `"${input.level}" ist kein gültiges Level — NICHT gespeichert. Erlaubt: ${LEVEL_IDS.join(", ")}. Frag nach und setz es erneut.`,
      );
    }
  }
  // Ton, keine Trainingsentscheidung — deshalb KEIN needsReplan. Ein
  // Neuaufbau des Plans, weil jemand kuerzere Antworten will, waere ~0.12 $
  // fuer nichts.
  if (input.coachStyle != null) {
    if (istCoachStyle(input.coachStyle)) {
      patch.coachStyle = input.coachStyle;
      changed.push(`Auftreten → ${input.coachStyle}`);
      // VORBELEGUNG (Vorgabe des Betreibers): der Charakter bringt eine Laenge
      // mit. Aber nur, wenn er im selben Zug KEINE genannt hat — wer beides
      // sagt, meint beides. Die Bedingung steht hier und nicht in
      // laengeFuerStil, damit die Funktion rein bleibt und ohne Datenbank
      // pruefbar ist.
      //
      // Der Eintrag in `changed` ist Pflicht, nicht Kosmetik: das Werkzeug-
      // Ergebnis ist die einzige Stelle, an der der Coach erfaehrt, dass er
      // die Laenge mit umgestellt hat. Ohne ihn aendert er sie still — und
      // "jede Aenderung ist sichtbar" war eine ausdrueckliche Zusage.
      if (input.replyLength == null) {
        const mit = laengeFuerStil(input.coachStyle);
        patch.replyLength = mit;
        changed.push(`Antwortlaenge → ${mit} (kommt mit dem Auftreten; sag es ihm, er kann sie getrennt aendern)`);
      }
    } else {
      abgelehnt.push(
        `"${input.coachStyle}" kenne ich nicht — NICHT gespeichert. Moeglich: ${COACH_STYLES.join(", ")}.`,
      );
    }
  }
  if (input.replyLength != null) {
    if (istReplyLength(input.replyLength)) {
      patch.replyLength = input.replyLength;
      changed.push(`Antwortlaenge → ${input.replyLength}`);
    } else {
      abgelehnt.push(
        `"${input.replyLength}" kenne ich nicht — NICHT gespeichert. Moeglich: ${REPLY_LENGTHS.join(", ")}.`,
      );
    }
  }
  if (input.essenHinweise != null) {
    if (istEssenHinweise(input.essenHinweise)) {
      patch.essenHinweise = input.essenHinweise;
      // Der Satz sagt, was ab jetzt gilt, nicht nur die Kennung — er gibt ihn
      // dem Athleten weiter, und "zaehlt" waere fuer ihn kein Satz.
      changed.push(`Essen und Trinken von dir aus → ${essenHinweiseText(input.essenHinweise)} (wirkt ab der naechsten Nachricht)`);
    } else {
      abgelehnt.push(
        `"${input.essenHinweise}" kenne ich nicht — NICHT gespeichert. Moeglich: ${ESSEN_HINWEISE.join(", ")}.`,
      );
    }
  }
  // ── WAS ER IN KEINEM TEXT LESEN WILL (R-136) ─────────────────────────────
  const alsListe = (roh: unknown): string[] => (Array.isArray(roh) ? roh : roh == null ? [] : [roh]).map(String);
  const textDazu = alsListe(input.textVorlieben);
  const textWeg = alsListe(input.textVorliebenAufheben);
  if (textDazu.length + textWeg.length > 0) {
    const unbekannt = [...textDazu, ...textWeg].filter((v) => !istTextVorliebe(v));
    if (unbekannt.length > 0) {
      abgelehnt.push(`Textvorliebe "${unbekannt.join('", "')}" kenne ich nicht — NICHT gespeichert. Moeglich: ${TEXT_VORLIEBEN.join(", ")}. Einen anderen Wunsch an deine Texte merkst du mit manage_memory.`);
    }
    const bisher = (await getAthleteProfile(userId)).textVorlieben;
    const gilt = TEXT_VORLIEBEN.filter((v) => !textWeg.includes(v) && (bisher.includes(v) || textDazu.includes(v)));
    // Der Code liest «keine Milliliter mehr» schon vor diesem Zug mit (lib/laengenWunsch.ts): dann galt es bereits.
    for (const v of textDazu.filter(istTextVorliebe).filter((v) => gilt.includes(v))) changed.push(`Nicht mehr in deinen Texten: ${TEXT_VORLIEBE_NAME[v]}${bisher.includes(v) ? " (galt schon)" : ""}`);
    for (const v of textWeg.filter(istTextVorliebe)) changed.push(`Wieder erlaubt in deinen Texten: ${TEXT_VORLIEBE_NAME[v]}${bisher.includes(v) ? "" : " (war schon erlaubt)"}`);
    if (gilt.join() !== bisher.join()) patch.textVorlieben = gilt;
  }
  // ANDERS ALS DIE ZWEI DARUEBER: das hier beruehrt das Training. Ohne
  // Neuplanung bliebe die Umstellung bis zum naechsten Turnus unsichtbar, und
  // der Athlet haette den Regler umsonst bewegt.
  if (input.trainingApproach != null) {
    if (istTrainingApproach(input.trainingApproach)) {
      patch.trainingApproach = input.trainingApproach;
      changed.push(`Trainingsansatz → ${input.trainingApproach}`);
      needsReplan = true;
    } else {
      abgelehnt.push(
        `"${input.trainingApproach}" kenne ich nicht — NICHT gespeichert. Moeglich: ${TRAINING_APPROACHES.join(", ")}.`,
      );
    }
  }
  if (input.goal != null) {
    patch.goal = input.goal;
    changed.push("Saisonziel aktualisiert");
    needsReplan = true;
  }
  if (input.city != null) {
    patch.city = input.city;
    changed.push(`Wohnort → ${input.city}`);
  }
  if (input.name != null) {
    // Der Name liegt in `users`, nicht im Profil — deshalb ein eigener
    // Schreibweg. Grenzen gegen Unsinn und gegen einen Namen, der die
    // Anrede sprengt.
    const neuerName = input.name.trim();
    if (neuerName.length < 1 || neuerName.length > 60) {
      return `"${input.name}" nehme ich nicht als Namen — nichts geändert.`;
    }
    await updateUserName(userId, neuerName);
    changed.push(`Name → ${neuerName}`);
  }
  if (input.timezone != null) {
    const zone = zeitzoneOderZurich(input.timezone);
    if (zone !== input.timezone.trim()) {
      return `"${input.timezone}" ist keine gültige IANA-Zeitzone (z.B. Europe/Zurich, America/New_York) — nichts geändert.`;
    }
    patch.timezone = zone;
    changed.push(`Zeitzone → ${zone}`);
  }
  // Koerperdaten fuer den Grundumsatz (6.5). Plausibilitaetsgrenzen, damit ein
  // Tippfehler ("180" als Geburtsjahr) nicht in eine Kalorienrechnung laeuft.
  if (input.birthYear != null) {
    const jahr = new Date().getFullYear();
    if (input.birthYear < jahr - 100 || input.birthYear > jahr - 10) {
      return `${input.birthYear} ist als Geburtsjahr nicht plausibel — nichts geändert.`;
    }
    patch.birthYear = input.birthYear;
    changed.push(`Geburtsjahr → ${input.birthYear}`);
    // Jahr und Datum bleiben EINE Angabe (db/schema.ts: "Wer das Datum setzt,
    // setzt das Jahr mit" — hier die Gegenrichtung). Korrigiert er nur den
    // Jahrgang, bleibt sein Geburtstag, wo er war, und nur das Jahr wandert.
    if (input.birthDate == null) {
      const bisher = (await getAthleteProfile(userId).catch(() => null))?.birthDate ?? null;
      const neu = bisher ? datumImJahr(bisher, input.birthYear) : null;
      if (neu && neu !== bisher) patch.birthDate = neu;
    }
  }
  // Das ganze Datum (seit 29.09.2026): nur damit weiss der Coach, wann er
  // Geburtstag hat (lib/geburtstag.ts). Der Kommentar in lib/coach.ts
  // behauptete das schon lange — das Schema kannte bis dahin nur das Jahr.
  if (input.birthDate != null) {
    const datum = input.birthDate.trim();
    const g = pruefeGeburtsdatum(datum, todayIsoZurich());
    if (!g.ok) return `"${input.birthDate}": ${g.text.replace(/\.$/, "")} — nichts geändert.`;
    patch.birthDate = datum;
    patch.birthYear = Number(datum.slice(0, 4));
    changed.push(`Geburtsdatum → ${datum.split("-").reverse().join(".")}`);
  }
  if (input.heightCm != null) {
    if (input.heightCm < 100 || input.heightCm > 250) {
      return `${input.heightCm} cm ist als Körpergrösse nicht plausibel — nichts geändert.`;
    }
    patch.heightCm = input.heightCm;
    changed.push(`Körpergrösse → ${input.heightCm} cm`);
  }
  if (input.sex != null) {
    const s = input.sex.trim().toLowerCase();
    if (s !== "m" && s !== "w") return `"${input.sex}" muss "m" oder "w" sein — nichts geändert.`;
    patch.sex = s;
    changed.push(`Geschlecht → ${s === "m" ? "männlich" : "weiblich"} (nur für die Grundumsatz-Formel)`);
  }
  if (input.koerperkompositionGeklaertAm != null) {
    // RF-12: die Klaerung meldet die Athletin — ein Datum, kein Urteil. Mittag
    // UTC, damit ein am selben Tag gesetzter Marker (fruehmorgens) als davor
    // gilt und die Anzeige wieder erscheint.
    const roh = input.koerperkompositionGeklaertAm.trim().toLowerCase();
    const datum = roh === "heute" ? todayIsoZurich() : roh;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || Number.isNaN(Date.parse(`${datum}T12:00:00Z`))) {
      return `"${input.koerperkompositionGeklaertAm}" ist kein Datum (YYYY-MM-DD oder "heute") — nichts geändert.`;
    }
    patch.koerperkompositionGeklaertAm = new Date(`${datum}T12:00:00Z`);
    changed.push(`Energie-Verdacht ärztlich geklärt am ${datum} — die Gewichtsanzeige ist wieder sichtbar`);
  }
  if (input.trainingAgeYears != null) {
    // Obergrenze grosszuegig, aber nicht offen: 60 Jahre systematisches
    // Training gibt es, 200 ist ein Tippfehler. Negativ ist keine Angabe.
    if (input.trainingAgeYears < 0 || input.trainingAgeYears > 60) {
      return `${input.trainingAgeYears} Jahre Trainingsalter sind nicht plausibel — nichts geändert.`;
    }
    patch.trainingAgeYears = Math.round(input.trainingAgeYears);
    changed.push(
      input.trainingAgeYears === 0
        ? "Trainingsalter → fängt gerade an"
        : `Trainingsalter → ${Math.round(input.trainingAgeYears)} Jahre`,
    );
  }
  if (input.weeklyGoalHours != null) {
    // ── NULL UND 0 SIND ZWEI VERSCHIEDENE DINGE ────────────────────────────
    //
    // 0 wurde bisher als null gespeichert. Damit war "der Coach bestimmt das"
    // von "nie gefragt" nicht mehr unterscheidbar — und genau daran ist der
    // Vollstaendigkeits-Check unten zuerst gescheitert.
    //
    // NULL = die Frage wurde nie gestellt. 0 = ausdruecklich offen gelassen.
    patch.weeklyGoalHours = input.weeklyGoalHours > 0 ? input.weeklyGoalHours : 0;
    changed.push(
      input.weeklyGoalHours > 0 ? `Wochenbudget → ${input.weeklyGoalHours} h` : "Wochenbudget → bestimmt der Coach",
    );
    needsReplan = true;
  }
  if (input.secondarySports != null) {
    // Eine Sportart ohne eigenes Profil bleibt als Wort stehen und bekommt das allgemeine (lib/sportProfil.ts).
    // Bis zum 26.12.2026 fiel sie hier still weg, und der Coach plante, als gaebe es sie nicht.
    const gueltig = [...new Set(input.secondarySports.flatMap((sp) => zweitsportAus(sp) ?? []))];
    const unklar = input.secondarySports.filter((sp) => zweitsportAus(sp) === null);
    patch.secondarySports = gueltig;
    changed.push(
      (gueltig.length > 0 ? `Hybrid-Sportarten → ${gueltig.join(", ")}` : "Hybrid-Sportarten → keine") +
        (unklar.length > 0 ? ` (nicht gespeichert, weil keine Sportart: ${unklar.map((x) => `"${String(x).slice(0, 40)}"`).join(", ")})` : ""),
    );
    needsReplan = true;
  }
  if (input.constraints != null) {
    patch.constraints = input.constraints;
    changed.push("Rahmenbedingungen aktualisiert");
    needsReplan = true;
  }
  if (input.preferences != null) {
    patch.preferences = input.preferences;
    changed.push("Vorlieben aktualisiert");
    needsReplan = true;
  }
  // Die Anweisungen werden ERSETZT. Damit der Coach nicht still eine Abmachung abschwaecht
  // (Fynn, 07.11.2026: aus "eine Einheit pro Woche" wurde "0-1x optional"), nennt die
  // Rueckmeldung Vorher und Nachher (lib/anweisungAenderung.ts).
  let anweisungsHinweis = "";
  // Feste Regeln: nach dem Speichern raeumt der Code den Plan selbst auf (unten).
  let regelnGeaendert = false;
  let neueRegelTexte: string[] = [];
  let vorgabenHinweis = "";
  let fensterHinweis = "";
  /** Die eben gespeicherten Wochen, die sein Trainer oder er selbst vorgibt (lib/planVorgabe.ts). */
  let vorgegebeneWochen: SkelettMakroWoche[] = [];
  if (input.methodologyPreference != null) {
    const vorher = await getAthleteProfile(userId)
      .then((p) => p.methodologyPreference ?? "")
      .catch(() => null);
    patch.methodologyPreference = input.methodologyPreference;
    changed.push("Anweisungen an den Coach aktualisiert");
    needsReplan = true;
    if (vorher !== null) {
      anweisungsHinweis = anweisungsRueckmeldung(vorher, input.methodologyPreference, {
        wochenregelGesetzt: listeAusEingabe(input.wochenregeln).length > 0,
      });
    }
  }
  if (input.morningBriefingEnabled != null) {
    patch.morningBriefingEnabled = input.morningBriefingEnabled;
    changed.push(`Morgen-Briefing → ${input.morningBriefingEnabled ? "an" : "aus"}`);
  }
  if (input.morningBriefingTime != null) {
    patch.morningBriefingTime = input.morningBriefingTime;
    changed.push(`Morgen-Briefing-Zeit → ${input.morningBriefingTime}`);
  }
  if (input.morningBriefingLatest != null) {
    const zeit = input.morningBriefingLatest.trim();
    if (zeit && !istUhrzeit(zeit)) {
      abgelehnt.push(`"${zeit}" ist keine Uhrzeit (HH:MM) — der spaeteste Zeitpunkt der Morgennachricht ist NICHT gespeichert.`);
    } else {
      patch.morningBriefingLatest = zeit ? normalisiereUhrzeit(zeit) : null;
      changed.push(`Morgen-Briefing spätestens → ${zeit || `Vorgabe (${STARTWERTE.morgenbericht.spaetestens})`}`);
    }
  }
  // Plausibilitätsgrenze wie beim früheren Telegram-Dialog: ein Zeigefinger
  // ausserhalb dieser Spanne ist ein Tipp- oder Einheitenfehler.
  if (input.indexFingerCm != null && input.indexFingerCm > 0 && input.indexFingerCm <= 30) {
    patch.indexFingerCm = input.indexFingerCm;
    changed.push(`Zeigefinger-Referenzmass → ${input.indexFingerCm} cm`);
  }
  if (input.sourcePriority != null) {
    // Über resolveSourceOrder: unbekannte Namen fliegen raus, nicht genannte
    // Quellen hängen hinten an. So kann ein unvollständiger Werkzeug-Aufruf
    // keine Quelle aus der Liste kippen — sie würde sonst stillschweigend
    // unsichtbar, und der Athlet fände seine Daten nicht wieder.
    const neu = resolveSourceOrder(input.sourcePriority);
    patch.sourcePriority = neu;
    changed.push(`Quellen-Reihenfolge → ${neu.join(" vor ")}`);
  }

  // Eigener Zweig: schreibt nicht auf athlete_profiles, sondern löscht eine
  // Verbindung samt ihrer Daten. Bewusst NICHT stillschweigend erfolgreich,
  // wenn gar nichts verbunden war — sonst bestätigt der Coach eine Trennung,
  // die es nie gab, und der Athlet sucht den Fehler an der falschen Stelle.
  if (input.verbindungTrennen) {
    const p = input.verbindungTrennen;
    const vorhanden = await getConnection(userId, p);
    if (!vorhanden) {
      changed.push(`${p} war gar nicht verbunden — nichts geändert.`);
    } else {
      const { uhrReste } = await trenneVerbindung(userId, p);
      const quelle = SOURCE_BY_PROVIDER[p];
      changed.push(
        `${p} getrennt${quelle ? ` — die Aktivitäten und Gesundheitswerte aus dieser Quelle sind mitgelöscht` : ""}` +
          // Auch im Chat muss das gesagt werden: die App zeigt danach nichts
          // mehr auf der Uhr an, waehrend die Eintraege dort stehenbleiben.
          (uhrReste > 0
            ? `. WICHTIG: ${uhrReste} bereits übertragene Einheit(en) konnten nicht mehr von der Uhr entfernt werden — der Athlet muss sie in Garmin Connect von Hand löschen.`
            : ""),
      );
    }
  }

  // R-35: Skelett setzen, teilweise entfernen oder ganz aufheben.
  //
  // MERGE STATT ERSETZEN: eine Struktur wird im Gespräch über mehrere Züge
  // ausgehandelt ("Di und Do" … "ach ja, Sa ist der Longrun"). Ein voll
  // ersetzendes Feld würde beim zweiten Zug alles verlieren, was im ersten
  // vereinbart wurde — und das Modell müsste den kompletten Stand jedes Mal
  // fehlerfrei wiederholen.
  if (input.trainingSkeletonAufheben) {
    const bleibt = nurRegelnUndMakroplan((await getAthleteProfile(userId)).trainingSkeleton);
    patch.trainingSkeleton = bleibt;
    changed.push(bleibt ? "Wochenskelett aufgehoben (feste Regeln und Makroplan gelten weiter)" : "Wochenskelett aufgehoben");
    needsReplan = true;
  } else if (
    (Array.isArray(input.trainingSkeleton) && input.trainingSkeleton.length > 0) ||
    (Array.isArray(input.trainingSkeletonEntfernen) && input.trainingSkeletonEntfernen.length > 0) ||
    (Array.isArray(input.keineIntensitaetAn) && input.keineIntensitaetAn.length > 0) ||
    (Array.isArray(input.keineIntensitaetAufheben) && input.keineIntensitaetAufheben.length > 0) ||
    (Array.isArray(input.keineDoppelAn) && input.keineDoppelAn.length > 0) ||
    (Array.isArray(input.keineDoppelAufheben) && input.keineDoppelAufheben.length > 0) ||
    (Array.isArray(input.nieVormittagsAn) && input.nieVormittagsAn.length > 0) ||
    (Array.isArray(input.nieVormittagsAufheben) && input.nieVormittagsAufheben.length > 0) ||
    (Array.isArray(input.keinRuhetagAn) && input.keinRuhetagAn.length > 0) ||
    (Array.isArray(input.keinRuhetagAufheben) && input.keinRuhetagAufheben.length > 0) ||
    (Array.isArray(input.harteErstNachmittagsAn) && input.harteErstNachmittagsAn.length > 0) ||
    (Array.isArray(input.harteErstNachmittagsAufheben) && input.harteErstNachmittagsAufheben.length > 0) ||
    listeAusEingabe(input.dauerGrenzen).length > 0 ||
    (Array.isArray(input.dauerGrenzenAufheben) && input.dauerGrenzenAufheben.length > 0) ||
    listeAusEingabe(input.wochenregeln).length > 0 ||
    (Array.isArray(input.wochenregelnAufheben) && input.wochenregelnAufheben.length > 0) ||
    listeAusEingabe(input.festeRegeln).length > 0 ||
    (Array.isArray(input.festeRegelnAufheben) && input.festeRegelnAufheben.length > 0) ||
    listeAusEingabe(input.makroplan).length > 0 ||
    (Array.isArray(input.makroplanEntfernen) && input.makroplanEntfernen.length > 0) ||
    (Array.isArray(input.streichreihenfolge) && input.streichreihenfolge.length > 0) ||
    input.streichreihenfolgeAufheben === true
  ) {
    const profil = await getAthleteProfile(userId);
    // Jeder Eintrag einzeln geprueft, MIT seinem Slot: eine einzelne Haelfte
    // ("Di pm Kraft") ist erst nach dem Zusammenfuehren mit dem bestehenden
    // Dienstag ein Paar. Durch normalisiereSkelett vorab verlor sie den Slot
    // und ersetzte den ganzen Tag.
    //
    // ── "AB UEBERNAECHSTER WOCHE JEDEN MITTWOCH" ──────────────────────────
    //
    // Fynn, 29.10.2026: "ab übernächster woche habe ich immer mittwochs locker
    // mätchlen". Das Skelett kannte keinen Beginn: der Mittwoch galt sofort,
    // und die Neuplanung trug das Matchli auch am 04.11. ein — in der Woche,
    // in der er ausdruecklich gar kein Fussball hatte ("Der plan stimmt ja gar
    // nicht?"). Ein fester Termin mit `ab` bekommt deshalb fuer die Tage davor
    // je einen Ausfall, ueber denselben Weg wie "der Trainer hat abgesagt"
    // (mitAusfall). Nur fuer rolle fix: Ausfaelle gelten nur fuer feste
    // Termine (faelltAus in lib/skeleton.ts).
    const heute = todayIsoZurich();
    const spaeterBeginn: { tag: Wochentag; slot?: "am" | "pm"; ab: string }[] = [];
    const sofortOderSpaeter = (input.trainingSkeleton ?? []).filter((x) => {
      if (!x || typeof x !== "object") return true;
      const o = x as Record<string, unknown>;
      if (o.ab == null || o.ab === "") return true;
      const ab = String(o.ab).trim();
      const tag = String(o.tag);
      // Nicht nur die Form: "2026-02-31" passt aufs Muster, und "2026-13-01"
      // liesse toISOString() werfen.
      const alsDatum = new Date(`${ab}T00:00:00Z`);
      const gueltig = /^\d{4}-\d{2}-\d{2}$/.test(ab) && !Number.isNaN(alsDatum.getTime()) && alsDatum.toISOString().slice(0, 10) === ab;
      if (!gueltig) {
        abgelehnt.push(`${tag}: "ab" muss ein Datum YYYY-MM-DD sein ("${ab}") — dieser Eintrag ist NICHT gespeichert.`);
        return false;
      }
      if (ab <= heute) return true;
      if (o.rolle !== "fix") {
        abgelehnt.push(
          `${tag} ${String(o.rolle)} ab ${ab}: einen spaeteren Beginn kann das Skelett nur fuer feste Termine (rolle fix) vormerken — NICHT gespeichert. Trag den Tag ein, wenn er beginnt.`,
        );
        return false;
      }
      if (ab > shiftIsoDate(heute, SPAETER_BEGINN_MAX_TAGE)) {
        abgelehnt.push(`${tag} ab ${ab}: weiter als 8 Wochen im Voraus — NICHT gespeichert. Trag den Termin ein, wenn er naeher ist.`);
        return false;
      }
      if ((WOCHENTAGE as readonly string[]).includes(tag)) {
        spaeterBeginn.push({ tag: tag as Wochentag, ...(o.slot === "am" || o.slot === "pm" ? { slot: o.slot } : {}), ab });
      }
      return true;
    });
    const patchEintraege = sofortOderSpaeter.map(skelettEintragAus).filter((e): e is SkelettEintrag => e != null);
    const entfernen = (input.trainingSkeletonEntfernen ?? [])
      .filter((t): t is Wochentag => (WOCHENTAGE as readonly string[]).includes(t))
      .map((tag) => ({ tag }));
    const tage = (v: string[] | undefined) =>
      (v ?? []).filter((t): t is Wochentag => (WOCHENTAGE as readonly string[]).includes(t));
    // R-61: "anker: false" ueberlebt normalisiereSkelett nicht (nur true wird
    // gespeichert) — deshalb VOR der Normalisierung aus dem Roh-Input lesen.
    // Ein wegen "ab" abgelehnter Eintrag ("NICHT gespeichert") nimmt auch
    // keinen Anker weg.
    const ankerAufheben = sofortOderSpaeter
      .filter((x): x is { tag: Wochentag; slot?: "am" | "pm"; anker: false } => {
        if (!x || typeof x !== "object") return false;
        const o = x as Record<string, unknown>;
        return o.anker === false && (WOCHENTAGE as readonly string[]).includes(String(o.tag));
      })
      .map((x) => (x.slot === "am" || x.slot === "pm" ? { tag: x.tag, slot: x.slot } : { tag: x.tag }));
    // Dasselbe fuer "freiwillig: false" ("das Matchli ist ab jetzt fest"): nur true
    // ueberlebt die Normalisierung, und weglassen behaelt die Markierung (mergeSkelett).
    const freiwilligAufheben = sofortOderSpaeter
      .filter((x): x is { tag: Wochentag; slot?: "am" | "pm"; freiwillig: false } => {
        if (!x || typeof x !== "object") return false;
        const o = x as Record<string, unknown>;
        return o.freiwillig === false && (WOCHENTAGE as readonly string[]).includes(String(o.tag));
      })
      .map((x) => (x.slot === "am" || x.slot === "pm" ? { tag: x.tag, slot: x.slot } : { tag: x.tag }));
    const streich: StreichEintrag[] = (input.streichreihenfolge ?? [])
      .filter((x) => x && (WOCHENTAGE as readonly string[]).includes(x.tag))
      .map((x) => (x.slot === "am" || x.slot === "pm" ? { tag: x.tag as Wochentag, slot: x.slot } : { tag: x.tag as Wochentag }));
    // Wochenzahlen ("zwei Qualitaetsreize pro Woche", "diese Woche keine Kraft"): was
    // nicht passt, steht einzeln in der Rueckmeldung, der Rest wird gespeichert.
    // Der VO2max-Entwicklungsblock nur mit VO2max-Pflicht (Masters ueber ihren Rahmen, alle
    // anderen mit Ausdauerkern) — dieselbe Lage wie im Pruef-Kontext (lib/planPruefKontext.ts):
    // waehrend der Fundamentphase zaehlt das Level als Einsteiger, und der Wiedereinstieg kennt
    // nichts ueber der Schwelle.
    const steuerung = fundamentSteuerungAus({
      eintrag: profil.fundament ?? null,
      level: profil.level as Level,
      setupAm: profil.setupCompletedAt ? zurichDayKey(profil.setupCompletedAt) : null,
      heute,
    });
    const rahmenFuerBlock = mastersRahmenAusProfil({ birthYear: profil.birthYear, sport: profil.sport as Sport, level: steuerung.zyklusLevel, weeklyGoalHours: profil.weeklyGoalHours });
    const blockErlaubt =
      (rahmenFuerBlock ? rahmenFuerBlock.vo2maxPflicht : vo2maxPflichtAus({ sport: profil.sport, level: steuerung.zyklusLevel })) && !steuerung.ohneUeberSchwelle;
    // Die Blockphase von Rad/MTB (lib/grundmodell.ts wirksameBlockOption): dieselbe Lage wie
    // ueberall, wo sie gelesen wird — Rad oder MTB als Hauptsportart, kein Einsteiger, keine
    // Fundamentphase (dort zaehlt der Zyklus wie fuer Einsteiger).
    const wochenzahlen = wochenregelnAusEingabe(input.wochenregeln, heute, {
      vo2maxErlaubt: blockErlaubt,
      blockphase: {
        erlaubt: BLOCK_OPTION_SPORTARTEN.has(profil.sport ?? "") && steuerung.zyklusLevel !== "einsteiger",
        entlastungAm: (montag) => zyklusLage(profil.memberSince, montag, steuerung.zyklusLevel).testwoche,
      },
      sportarten: [patch.sport ?? profil.sport, ...(patch.secondarySports ?? profil.secondarySports ?? [])].filter((s): s is string => Boolean(s)),
    });
    abgelehnt.push(...wochenzahlen.abgelehnt);
    // Feste Regeln (lib/festeRegeln.ts) und der Makroplan (lib/makroplan.ts): jede Eingabe
    // einzeln, damit eine unlesbare die uebrigen nicht mitnimmt und in der Rueckmeldung steht.
    // Wer gibt vor (R-127)? Die Regeln aus dem Plan seines Trainers gelten so lange wie dessen Wochen.
    const makroVon = input.makroplanVon === "trainer" || input.makroplanVon === "athlet" ? input.makroplanVon : undefined;
    const makroWochen = listeAusEingabe<Record<string, unknown>>(input.makroplan)
      .map((w) => ({ ...w, von: makroVon }))
      .filter((w) => {
        if (normalisiereMakroplan({ am: heute, wochen: [w] })) return true;
        abgelehnt.push(
          `Makroplan ${JSON.stringify(w).slice(0, 120)}: es braucht 'woche' (YYYY-MM-DD) und mindestens eine Angabe (stunden bis 40, fahrtage 0 bis 7, anker, anzahl, schwerpunkt, notiz) — NICHT gespeichert.`,
        );
        return false;
      });
    const letzteWoche = makroVon === "trainer" ? normalisiereMakroplan({ am: heute, wochen: makroWochen })?.wochen.at(-1) : undefined;
    const regelnNeu = listeAusEingabe<Record<string, unknown>>(input.festeRegeln).flatMap((r) => {
      const [regel] = normalisiereRegeln([
        { ...r, bis: r.bis || (letzteWoche ? shiftIsoDate(letzteWoche.montag, 6) : undefined), am: heute, von: makroVon === "trainer" ? "trainer" : undefined, ausgesetzt: undefined },
      ]);
      if (regel && (regel.bis == null || regel.bis >= heute)) return [regel];
      abgelehnt.push(
        `feste Regel ${JSON.stringify(r).slice(0, 160)}: nicht lesbar — bei 'paar' braucht es einheit, lage und bezug (bei selberTag zwei verschiedene), bei 'ohne' Begriffe ab 4 Buchstaben, bei 'vorgabe' einheit (lauf, rad, schwimmen, lang, hart, training) und fuehrt, bei 'folge' einheit und hoechstens (1 bis ${FOLGE_MAX}), bei 'fenster' einheit und wann (Liste von Fenstern mit tage, abUhr oder bisUhr als HH:MM, abUhr vor bisUhr; [] heisst gar nicht), 'bis' nicht in der Vergangenheit — NICHT gespeichert.`,
      );
      return [];
    });
    const regelnBestand = profil.trainingSkeleton?.festeRegeln ?? [];
    const regelnWeg = (input.festeRegelnAufheben ?? []).filter((id) => regelnBestand.some((r) => r.id === id));
    for (const id of (input.festeRegelnAufheben ?? []).filter((x) => !regelnWeg.includes(x))) {
      abgelehnt.push(`festeRegelnAufheben "${id}": diese Kennung gibt es nicht. Vorhanden: ${regelnBestand.map((r) => r.id).join(", ") || "keine"}`);
    }
    const makroGenannt = makroWochen.length > 0 || (input.makroplanEntfernen ?? []).length > 0;
    let neu = mergeSkelett(profil.trainingSkeleton, patchEintraege, entfernen, {
      quelle: "chat",
      ...(regelnNeu.length > 0 ? { festeRegeln: regelnNeu } : {}),
      festeRegelnAufheben: regelnWeg,
      ...(makroGenannt ? { makroplan: mergeMakroplan(profil.trainingSkeleton?.makroplan, makroWochen, input.makroplanEntfernen ?? [], heute) } : {}),
      ...(wochenzahlen.regeln.length > 0 ? { wochenregeln: wochenzahlen.regeln } : {}),
      wochenregelnAufheben: (input.wochenregelnAufheben ?? []).filter(
        (t): t is SkelettWochenregel["typ"] => t === "kraft" || t === "qualitaet" || t === "vo2max" || t === "sport" || t === "block",
      ),
      ausschluesse: [
        ...tage(input.keineIntensitaetAn).map((tag) => ({ tag, was: "intensitaet" as const })),
        ...tage(input.keineDoppelAn).map((tag) => ({ tag, was: "doppel" as const })),
        ...tage(input.nieVormittagsAn).map((tag) => ({ tag, was: "vormittag" as const })),
        ...tage(input.keinRuhetagAn).map((tag) => ({ tag, was: "ruhetag" as const })),
        ...tage(input.harteErstNachmittagsAn).map((tag) => ({ tag, was: "intensitaetVormittag" as const })),
        ...dauerGrenzenAus(input.dauerGrenzen),
      ],
      ausschluesseEntfernen: [
        ...tage(input.keineIntensitaetAufheben).map((tag) => ({ tag, was: "intensitaet" as const })),
        ...tage(input.keineDoppelAufheben).map((tag) => ({ tag, was: "doppel" as const })),
        ...tage(input.nieVormittagsAufheben).map((tag) => ({ tag, was: "vormittag" as const })),
        ...tage(input.keinRuhetagAufheben).map((tag) => ({ tag, was: "ruhetag" as const })),
        ...tage(input.harteErstNachmittagsAufheben).map((tag) => ({ tag, was: "intensitaetVormittag" as const })),
        ...tage(input.dauerGrenzenAufheben).flatMap((tag) => [
          { tag, was: "laenger" as const },
          { tag, was: "kuerzer" as const },
        ]),
      ],
      ...(streich.length > 0 ? { streichreihenfolge: streich } : {}),
      streichreihenfolgeAufheben: input.streichreihenfolgeAufheben === true,
      ankerAufheben,
      freiwilligAufheben,
    });
    // Ein spaeterer Beginn, der sich aendert oder wegfaellt ("doch ab sofort",
    // "erst ab dem 18."), nimmt die alten "beginnt erst am"-Ausfaelle dieses
    // Tages mit — sonst blieben sie stehen, und kein Werkzeug koennte sie mehr
    // loeschen (Pruefer-Befund 30.10.2026). Vergangene bleiben als Spur.
    const genannt = new Set(patchEintraege.map((e) => e.tag));
    if (neu && genannt.size > 0) {
      const startJe = new Map(spaeterBeginn.map((s) => [s.tag, s.ab]));
      const ausfaelle = (neu.ausfaelle ?? []).filter((a) => {
        if (!genannt.has(a.tag) || !a.grund?.startsWith(BEGINN_GRUND) || a.datum < heute) return true;
        const ab = startJe.get(a.tag);
        return ab != null && a.datum < ab;
      });
      if (ausfaelle.length !== (neu.ausfaelle ?? []).length) neu = normalisiereSkelett({ ...neu, ausfaelle }) ?? neu;
    }
    // Die Tage vor dem Beginn als Ausfall (siehe oben).
    const vorBeginn: string[] = [];
    for (const s of spaeterBeginn) {
      for (let d = heute; d < s.ab && neu; d = shiftIsoDate(d, 1)) {
        if (weekdayShortZurich(d) !== s.tag) continue;
        neu = mitAusfall(neu, { datum: d, tag: s.tag, ...(s.slot ? { slot: s.slot } : {}), grund: `${BEGINN_GRUND}${s.ab}` });
        vorBeginn.push(`${s.tag} ${d}`);
      }
    }
    // Was im alten Wochenskelett dem vorgegebenen Plan widerspricht, faellt weg (R-127) — und steht in
    // der Rueckmeldung. Sonst trug die Planung weiter die Kraft vom Montag ein, wo der neue Plan Ruhe hat.
    let aufgeraeumt: string[] = [];
    const genannteMontage = new Set(normalisiereMakroplan({ am: heute, wochen: makroWochen })?.wochen.map((w) => w.montag));
    vorgegebeneWochen = makroVon ? (neu?.makroplan?.wochen ?? []).filter((w) => w.von === makroVon && genannteMontage.has(w.montag)) : [];
    if (neu && vorgegebeneWochen.length > 0) {
      const r = ohneWiderspruch(neu, vorgegebeneWochen, heute, patchEintraege);
      neu = r.skelett;
      aufgeraeumt = r.entfernt;
    }
    // NUR bei echter Änderung neu planen — sonst löst jeder Zug einer
    // Aushandlung eine eigene Neuplanung aus, und die Läufe überholen sich.
    // Die Ausschluesse zaehlen mit: "freitags nie Schwelle" ist genauso eine
    // Struktur-Aenderung wie ein gesetzter Tag. Die Ausfaelle seit dem
    // 30.10.2026 auch: ein "ab" aendert nur sie — und wer denselben Beginn
    // zweimal schickt, aendert nichts und loest keinen Neuaufbau aus.
    //
    // Eine feste Regel allein baut den Plan NICHT neu: der Code raeumt sie gleich nach dem
    // Speichern selbst durch (unten), und ein Neuaufbau folgt nur, wenn danach noch etwas
    // dagegen steht. gesetztAm bleibt dann das alte, sonst loest der Planlauf ihn nachts aus.
    const regelnGleich = JSON.stringify(neu?.festeRegeln ?? []) === JSON.stringify(regelnBestand);
    // Mit den Abweichungen: will er in einer Woche seines Trainers etwas anderes, folgt der Plan ihm.
    const wochenUndAbweichungen = (m: TrainingSkeleton["makroplan"] | null) => JSON.stringify([m?.wochen ?? [], m?.abweichungen ?? []]);
    const makroGleich = wochenUndAbweichungen(neu?.makroplan) === wochenUndAbweichungen(profil.trainingSkeleton?.makroplan);
    const uebrigesGleich =
      JSON.stringify([neu?.eintraege ?? null, neu?.ausschluesse ?? null, neu?.streichreihenfolge ?? null, neu?.ausfaelle ?? null, neu?.wochenregeln ?? null]) ===
      JSON.stringify([
        profil.trainingSkeleton?.eintraege ?? null,
        profil.trainingSkeleton?.ausschluesse ?? null,
        profil.trainingSkeleton?.streichreihenfolge ?? null,
        profil.trainingSkeleton?.ausfaelle ?? null,
        profil.trainingSkeleton?.wochenregeln ?? null,
      ]) && makroGleich;
    const gleich = uebrigesGleich && regelnGleich;
    regelnGeaendert = !regelnGleich && (neu?.festeRegeln?.length ?? 0) > 0;
    if (regelnGeaendert) neueRegelTexte = regelnNeu.map(regelText);
    if (!gleich) {
      if (uebrigesGleich && neu && profil.trainingSkeleton) neu = { ...neu, gesetztAm: profil.trainingSkeleton.gesetztAm };
      patch.trainingSkeleton = neu;
      // Aeltere Vorgaben zum selben Thema gehoeren JETZT auf den Tisch, solange er im Gespraech ist.
      if (regelnNeu.length > 0 || makroWochen.length > 0) {
        const notizen = await getMemoryEntries(userId).catch(() => []);
        const alt = aeltereVorgaben(
          [
            { woher: "Anweisungen", text: patch.methodologyPreference ?? profil.methodologyPreference ?? "" },
            { woher: "Wortlaut des Skeletts", text: profil.trainingSkeleton?.wortlaut ?? "" },
            ...notizen.map((m) => ({ woher: `Gedaechtnis ${m.id}`, text: m.content })),
          ],
          { regeln: regelnNeu, makroplan: makroWochen.length > 0 },
        );
        if (alt.length > 0) {
          vorgabenHinweis =
            `AELTERE VORGABEN zum selben Thema: ${alt.map((a) => `[${a.woher}] «${a.satz}»`).join(" ")} ` +
            "Widerspricht eine davon dem, was ihr gerade abgemacht habt, gilt das Neue: ersetz oder loesch die alte in DIESER Antwort (manage_memory, methodologyPreference). Bist du unsicher, frag ihn einmal.";
        }
      }
      const liste = neu
        ? neu.eintraege.map((e) => e.tag + (e.slot ? " " + e.slot : "") + " " + e.rolle + (e.anker ? " (Anker)" : e.freiwillig ? " (freiwillig)" : "")).join(", ")
        : "";
      // WAS NICHT ANGEFASST WURDE, ausdruecklich (29.10.2026): der Aufruf trug
      // nur den Mittwoch, Di und Do blieben stehen — und der Coach schrieb
      // "Di und Do sind raus". Die volle Liste stand zwar in dieser Rueckmeldung,
      // aber nichts darin sagte, dass zwei Tage gegen seine Absicht geblieben
      // waren.
      const unberuehrt =
        patchEintraege.length > 0
          ? (neu?.eintraege ?? []).filter(
              (e) =>
                !patchEintraege.some((p) => p.tag === e.tag) &&
                (profil.trainingSkeleton?.eintraege ?? []).some((a) => a.tag === e.tag && a.slot === e.slot),
            )
          : [];
      const bleibt = unberuehrt.length
        ? `unveraendert geblieben (nicht genannt): ${unberuehrt.map((e) => e.tag + (e.slot ? " " + e.slot : "") + " " + e.rolle).join(", ")} — was davon wegfaellt, gehoert in trainingSkeletonEntfernen`
        : "";
      const beginn = vorBeginn.length ? `Beginn spaeter, bis dahin als Ausfall eingetragen: ${vorBeginn.join(", ")}` : "";
      // Der Ausschluss MUSS in der Rueckmeldung stehen: sonst bestaetigt der
      // Coach "freitags nie Schwelle" mit einem Text, in dem der Freitag gar
      // nicht vorkommt — und niemand merkt, wenn er nicht angekommen ist.
      // Je Art eine Angabe — "Mi keine Doppeleinheit" darf in der Rueckmeldung
      // nicht als "keine harte Einheit an Mi" erscheinen.
      const tageMit = (was: string) => (neu?.ausschluesse ?? []).filter((a) => a.was === was).map((a) => a.tag);
      const dauer = (neu?.ausschluesse ?? []).filter((a) => a.was === "laenger" || a.was === "kuerzer");
      const aus = [
        tageMit("intensitaet").length ? "keine harte Einheit an " + tageMit("intensitaet").join(", ") : "",
        tageMit("doppel").length ? "hoechstens eine Einheit an " + tageMit("doppel").join(", ") : "",
        tageMit("vormittag").length ? "nie vormittags an " + tageMit("vormittag").join(", ") : "",
        tageMit("ruhetag").length ? "kein Ruhetag an " + tageMit("ruhetag").join(", ") : "",
        tageMit("intensitaetVormittag").length ? "harte Einheit erst ab 12 Uhr an " + tageMit("intensitaetVormittag").join(", ") : "",
        dauer.length
          ? "Trainingszeit " + dauer.map((a) => `${a.tag} ${a.was === "laenger" ? "hoechstens" : "mindestens"} ${a.minuten} Min`).join(", ")
          : "",
      ]
        .filter(Boolean)
        .join("; ");
      // R-61: die Streichreihenfolge gehoert in die Rueckmeldung — sonst
      // bestaetigt der Coach "zuerst Freitag" mit einem Text ohne Freitag.
      const reihe = neu?.streichreihenfolge?.length
        ? "Streichreihenfolge: " + neu.streichreihenfolge.map((r) => r.tag + (r.slot ? " " + r.slot : "")).join(" > ")
        : "";
      // Die Wochenzahl MUSS in der Rueckmeldung stehen, in Worten: sonst bestaetigt
      // der Coach "zwei Reize pro Woche" mit einem Text, in dem keine Zahl vorkommt.
      const zahlen = neu?.wochenregeln?.length ? "Wochenzahlen: " + neu.wochenregeln.map(wochenregelText).join(" | ") : "";
      // Die Blockphase: wann ihre Blockwochen liegen, damit er es dem Athleten sagen kann.
      const phase = blockOptionAus(neu?.wochenregeln, heute);
      const blockwochen = phase ? blockwochenDerPhase(profil.memberSince, steuerung.zyklusLevel, profil.sport, phase) : null;
      const block = blockwochen
        ? `Blockwochen der Phase: ${blockwochen.blockwochen.map((d) => `ab ${d}`).join(", ") || "keine"}` +
          (blockwochen.entlastung.length ? ` (statt Block Entlastungswoche des Zyklus: ab ${blockwochen.entlastung.join(", ab ")})` : "") +
          " — die anderen Wochen der Phase sind Grundlagenwochen mit einer harten Einheit"
        : "";
      const regelTeil = neu?.festeRegeln?.length ? "feste Regeln, bei jeder Aenderung geprueft: " + neu.festeRegeln.map((r) => `${regelText(r)} [${r.id}]`).join(" | ") : regelnWeg.length ? "keine feste Regel mehr" : "";
      const makroTeil = makroGenannt ? (neu?.makroplan ? "Makroplan: " + neu.makroplan.wochen.map((w) => makroWocheText(w, neu?.makroplan?.abweichungen)).join(" | ") : "Makroplan aufgehoben") : "";
      const weg = aufgeraeumt.length > 0 ? `AUS DEM ALTEN WOCHENSKELETT ENTFERNT, weil es dem vorgegebenen Plan widersprach: ${aufgeraeumt.join(", ")} — sag ihm das in einem Satz` : "";
      const teile = [liste, aus, zahlen, block, regelTeil, makroTeil, reihe, beginn, bleibt, weg].filter(Boolean).join("; ");
      changed.push(neu ? "Wochenskelett: " + (teile || "leer") : "Wochenskelett aufgehoben");
      if (!uebrigesGleich) needsReplan = true;
      fensterHinweis = regelnNeu
        .flatMap((r) => {
          if (r.art !== "fenster") return [];
          // Gar nicht mehr («hab kein Rad»): bis wann, und was mit seiner Wochenzahl ist.
          if (r.wann.length === 0) return sperrHinweis(r, (neu?.wochenregeln ?? []).filter((w) => w.typ === "sport" && sportFamilie(w.sport) === r.einheit).map(wochenregelText), heute);
          if (r.wann.some((w) => !w.tage)) return [];
          const zu = WOCHENTAGE.filter((t) => !r.wann.some((w) => w.tage!.includes(t)));
          return zu.length > 0 ? [`Damit ist ${EINHEIT_NAME[r.einheit]} an ${zu.join(", ")} gesperrt («${regelText(r)}»). Hat er das nicht so gesagt, setz die Regel gleich noch einmal, mit diesen Tagen in wann.`] : [];
        })
        .join(" ");
      const gesperrt = regelnNeu.some((r) => r.art === "fenster") || patchEintraege.length > 0 ? gegenFenster(neu) : [];
      if (gesperrt.length > 0) {
        fensterHinweis += `${fensterHinweis ? " " : ""}IM WOCHENSKELETT STEHT ES NOCH ANDERS: ${gesperrt.join(", ")}. Dort geht es nach seiner festen Regel nicht. Klaer mit ihm, was an diesen Tagen stehen soll, und setz sie mit trainingSkeleton neu.`;
      }
    }
  }
  // ── LOEST DAS WIRKLICH EINE NEUPLANUNG AUS? ──────────────────────────────
  //
  // `needsReplan` sagt bisher nur: dieses FELD ist planungsrelevant. Nicht:
  // sein Wert hat sich geaendert. Bestaetigt der Coach im Gespraech eine
  // bereits gespeicherte Vorliebe im selben Wortlaut, war das ein voller
  // Neuaufbau — 0.12 bis 0.19 USD fuer einen Plan, der identisch ausfaellt.
  //
  // Von zwoelf Stellen, die `needsReplan` setzen, vergleicht genau EINE mit
  // dem Bestand: das Wochenskelett. Und ihre Begruendung beschreibt exakt das
  // Problem, das fuer die uebrigen elf ungeloest blieb — "sonst loest jeder
  // Zug einer Aushandlung eine eigene Neuplanung aus, und die Laeufe
  // ueberholen sich".
  //
  // Geprueft wird hier statt an elf Stellen, und VOR dem Schreiben: danach
  // stuenden die neuen Werte in der Datenbank und jeder Vergleich waere wahr.
  // `updateAthleteProfile` fuehrt einen eigenen, engeren Vergleich fuer
  // `settingsChangedAt` — der bleibt unberuehrt, seine enge Bedeutung dort ist
  // Absicht.
  if (needsReplan) {
    const alt = (await getAthleteProfile(userId).catch(() => null)) as Record<string, unknown> | null;
    // Ohne lesbares Profil lieber einmal zu viel planen als einen echten
    // Sportartwechsel verschlucken.
    const echt =
      !alt ||
      NEUPLANUNG_FELDER.some((f) => f in patch && vergleichswert(patch[f]) !== vergleichswert(alt[f]));
    if (!echt) {
      needsReplan = false;
      changed.push("(keine planungsrelevante Änderung — der Plan bleibt, wie er ist)");
    }
  }

  // ── DIE FUNDAMENTPHASE (lib/fundament.ts, R-86) ─────────────────────────
  //
  // Beginn, Verlaengerung und Ende stehen strukturiert im Profil — gerechnet, nie als
  // Notiz. Die Regeln (Pause ab 12 Wochen, Verlaengerung nur mit Grund UND Datum,
  // hoechstens 12 Wochen) prueft fundamentAenderung; ein Levelwechsel traegt die
  // Phase mit (fundamentNachLevelwechsel). Eine ungefragte Nachricht hat dieses
  // Werkzeug gar nicht (lib/proaktivRunde.ts PROAKTIV_WERKZEUGE).
  if (input.fundament || patch.level !== undefined) {
    const profil = await getAthleteProfile(userId).catch(() => null);
    if (!profil) {
      if (input.fundament) abgelehnt.push("Fundamentphase: das Profil ist gerade nicht lesbar — nichts geaendert.");
    } else {
      const setupAm = profil.setupCompletedAt ? zurichDayKey(profil.setupCompletedAt) : null;
      // Zuerich wie jeder Leser der Phase (Planpflege, Kontext, Plan): mit dem Tag der Zone
      // des Athleten "begann" sie oestlich von Zuerich erst am naechsten Zuercher Tag.
      const heute = todayIsoZurich();
      const levelNeu = patch.level ?? (profil.level as Level);
      if (patch.level !== undefined && !input.fundament) {
        const mit = fundamentNachLevelwechsel({ eintrag: profil.fundament, alt: profil.level as Level, neu: patch.level, setupAm, heute });
        if (mit) {
          patch.fundament = mit;
          changed.push(mit.ende ? "Einsteiger-Fundament beendet (Levelwechsel)" : "Einsteiger-Fundament beginnt heute");
        }
      }
      if (input.fundament) {
        const r = fundamentAenderung({ eintrag: profil.fundament, level: levelNeu, setupAm, heute, eingabe: input.fundament });
        if (!r.ok) abgelehnt.push(r.text);
        else {
          patch.fundament = r.eintrag;
          if (r.level) patch.level = r.level;
          changed.push(r.text);
          needsReplan = true;
        }
      }
    }
  }

  // ── VERFUEGBARKEIT JE FAHRTAG (lib/verfuegbarkeit.ts) ─────────────────────
  //
  // Nur MX: was der Athlet im Chat ueber einen Fahrtag sagt («am Samstag ist die Strecke zu»),
  // als Struktur. Eine Absage legt den Fahrtag um — ein fester MX-Termin faellt an dem Datum aus,
  // und seine Woche wird umgeplant; eine Zusage nach einer Absage nimmt die Absage zurueck.
  const fahrtagEingabe = listeAusEingabe(input.fahrtagVerfuegbarkeit);
  if (fahrtagEingabe.length > 0) {
    const profil = await getAthleteProfile(userId);
    const heute = todayIsoZurich();
    if (profil.sport !== "mx") {
      abgelehnt.push("fahrtagVerfuegbarkeit gilt nur fuer Motocross als Hauptsportart");
    } else {
      const neu: VerfuegbarkeitEintrag[] = [];
      for (const roh of fahrtagEingabe) {
        const e = (roh ?? {}) as { datum?: unknown; moeglich?: unknown; grund?: unknown };
        const datum = typeof e.datum === "string" ? e.datum.trim() : "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(datum) || datum < heute || datum > shiftIsoDate(heute, VERFUEGBARKEIT_HORIZONT_TAGE) || typeof e.moeglich !== "boolean") {
          abgelehnt.push(`fahrtagVerfuegbarkeit ${datum || "ohne Datum"}: nur ein Datum ab heute (YYYY-MM-DD) mit moeglich true oder false`);
          continue;
        }
        const grund = typeof e.grund === "string" && e.grund.trim() ? e.grund.trim().slice(0, VERFUEGBARKEIT_GRUND_MAX) : null;
        neu.push({ datum, sport: "mx", moeglich: e.moeglich, grund, am: new Date().toISOString(), quelle: "chat" });
      }
      if (neu.length > 0) {
        patch.verfuegbarkeit = setzeVerfuegbarkeit(profil.verfuegbarkeit, neu, heute);
        let s: TrainingSkeleton | null = patch.trainingSkeleton !== undefined ? patch.trainingSkeleton : (profil.trainingSkeleton ?? null);
        let skelettNeu = false;
        for (const e of neu) {
          const n = e.moeglich ? mxFixZurueck(s, e.datum) : mxFixAusfall(s, e.datum);
          if (n) {
            s = n;
            skelettNeu = true;
          }
        }
        if (skelettNeu) patch.trainingSkeleton = s;
        for (const e of neu) {
          changed.push(`Fahrtag ${weekdayShortZurich(e.datum)} ${e.datum.slice(8, 10)}.${e.datum.slice(5, 7)}. → ${e.moeglich ? "klappt" : `abgesagt${e.grund ? ` (${e.grund})` : ""}`}`);
        }
        // Eine zurueckgenommene Absage laesst keine Spur, an der die Umplanung sie faende.
        if (neu.some((e) => e.moeglich && verfuegbarkeitAm(profil.verfuegbarkeit, e.datum)?.moeglich === false)) needsReplan = true;
        fahrtagAbgesagt = neu.some((e) => !e.moeglich);
      }
    }
  }

  // ── DIE AUFNAHME EINES NEUEN KONTOS (lib/aufnahme.ts) ─────────────────────
  //
  // Dieselbe Pruefung wie in der Einrichtung (mitAntworten). NACH dem Vergleich oben: diese Antworten
  // stehen nicht im Patch. Neu geplant wird nur, wenn sich an der Aufnahme wirklich etwas geaendert hat.
  // Eine Laenge, die er nennt, bestaetigt zugleich die Vorlieben.
  if (input.aufnahme != null || patch.replyLength !== undefined) {
    const profil = await getAthleteProfile(userId);
    const neuesKonto = istNeuesKonto(profil);
    const antworten: AufnahmeAntworten = { ...(typeof input.aufnahme === "object" ? input.aufnahme : {}), ...(neuesKonto && patch.replyLength !== undefined ? { vorliebenBestaetigt: true } : {}) };
    const sportarten = [patch.sport ?? profil.sport, ...(patch.secondarySports ?? profil.secondarySports)].filter((s): s is Sport => Boolean(s));
    if (input.aufnahme != null && !neuesKonto) abgelehnt.push("aufnahme gilt nur fuer neue Konten (Block '## Aufnahme'). Bei ihm steht alles in den uebrigen Feldern");
    else if (neuesKonto) {
      const vorher = profil.aufnahme ?? {};
      let gespeichert: AufnahmeEintrag | null = null;
      await aendereAufnahme(userId, (alt) => (gespeichert = mitAntworten(alt, antworten, sportarten, todayIsoZurich())));
      // Eine Sportart, die nicht im Profil steht, faellt nie still weg: sonst fragt er dasselbe noch einmal.
      const fremd = [...new Set([antworten.rollen, antworten.umfangMinuten].flatMap((x) => (x && typeof x === "object" ? Object.keys(x) : [])))].filter((s) => !sportImProfil(s, sportarten));
      if (fremd.length > 0) abgelehnt.push(`aufnahme: ${fremd.join(", ")} steht nicht in seinem Profil (dort: ${sportarten.join(", ")}). Zuerst mit secondarySports eintragen`);
      else if (input.aufnahme != null && gespeichert == null) abgelehnt.push(`aufnahme: nichts davon ist lesbar. Rollen nur fuer ${sportarten.slice(1).join(", ") || "eine Zweitsportart"}, Umfang in Minuten pro Woche`);
      if (gespeichert) {
        const neu = gespeichert as AufnahmeEintrag;
        const anders = (f: "rollen" | "trainer" | "beschwerden" | "umfang") => {
          const wert = (e: AufnahmeEintrag) => JSON.stringify({ ...(e[f] as object | undefined), am: null });
          return wert(vorher) !== wert(neu);
        };
        const was = [anders("rollen") && "Rolle der Zweitsportart", anders("trainer") && "Trainer", anders("beschwerden") && "Beschwerden der letzten sechs Monate", anders("umfang") && "Umfang der letzten vier Wochen"].filter(Boolean);
        if (was.length > 0) {
          changed.push(`Aufnahme: ${was.join(", ")} festgehalten`);
          needsReplan = true;
        } else if (input.aufnahme != null) changed.push("Aufnahme: stand schon so");
      }
    }
  }

  const vorDemSchreiben = new Date().toISOString();
  try {
    if (Object.keys(patch).length > 0) {
      const r = await updateAthleteProfile(userId, patch);
      // Wird eine Zweitsportart zur Hauptsportart, rueckt die bisherige nach (lib/sportwahl.ts,
      // 30.11.2026) — das muss der Coach wissen, sonst sagt er "Rad ist raus".
      if (r.getauscht) {
        const p = await getAthleteProfile(userId).catch(() => null);
        if (p) changed.push(`Hybrid-Sportarten → ${p.secondarySports.join(", ")} (die bisherige Hauptsportart bleibt als Zweitsportart; soll sie ganz weg, secondarySports ausdruecklich setzen)`);
      }
    }
    if (input.garminAutoPush != null) {
      if (await setGarminAutoPush(userId, input.garminAutoPush)) changed.push(`Watch-Auto-Push → ${input.garminAutoPush ? "an" : "aus"}`);
      else abgelehnt.push("Watch-Auto-Push: Garmin ist nicht verbunden — NICHT gespeichert. Zuerst unter Verbindungen mit Garmin verbinden.");
    }
  } catch (err) {
    console.error(`executeSettingsTool: fehlgeschlagen für User ${userId}:`, err);
    return `Einstellungen konnten nicht gespeichert werden: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }


  // Der Ablehnungs-Teil zuerst und ausdruecklich markiert: er ist eine
  // Handlungsaufforderung an das Modell, keine Randnotiz.
  const ablehnungText = abgelehnt.map((a) => `ABGELEHNT: ${a}`).join(" ");

  // ── DIE EIGENE BEGRUENDUNG GEGEN DAS ERGEBNIS ───────────────────────────
  //
  // 29.10.2026: "Di und Do fliegen aus dem Wochenskelett" stand in der
  // Begruendung, trainingSkeletonEntfernen fehlte — und beide blieben drin.
  // Gelesen wird der Stand NACH dem Schreiben (lib/engines/skelettBehauptung.ts).
  // Die Warnung geht im selben Zug zurueck, damit der Coach es noch in dieser
  // Antwort richtig stellt.
  // Fynns Delta vom 14.11.2026: hat ein Sportartwechsel im Skelett etwas entfernt oder offen gelassen
  // (lib/skeleton.ts skelettNachSportwechsel), sagt es die Rueckmeldung im selben Zug.
  // Sonst geschah es still: Fynns "Matchli (freiwillig)" blieb am 10.11.2026 nach dem
  // Wechsel ohne Fussball stehen und wurde jede Woche erzwungen, ohne dass jemand fragte.
  let sportwechselText = "";
  if ((patch.sport !== undefined || patch.secondarySports !== undefined) && !("trainingSkeleton" in patch)) {
    const s = await getAthleteProfile(userId)
      .then((p) => p.trainingSkeleton ?? null)
      .catch(() => null);
    if (s?.sportwechsel && s.sportwechsel.am >= vorDemSchreiben) {
      const teile: string[] = [];
      if (s.sportwechsel.entfernt.length > 0) teile.push(`aus dem Wochenskelett entfernt: ${s.sportwechsel.entfernt.join("; ")}`);
      const offen = offeneSportBezuege(s);
      if (offen.length > 0) {
        teile.push(
          `OFFEN: ${offen.map((o) => `${o.tag} "${o.termin}" nennt ${o.sportName}`).join("; ")} — frag ihn, ob der Termin bleibt (weg: trainingSkeletonEntfernen; bleibt: denselben Tag mit trainingSkeleton bestaetigen)`,
        );
      }
      const zahlen = offeneWochenzahlen(s);
      if (zahlen.length > 0) {
        teile.push(
          `OFFEN: ${zahlen.map((z) => `die Wochenzahl "${z.text}"`).join(" und ")} stammt von vor dem Wechsel — frag ihn, ob sie mit seinen Sportarten von heute bleibt (bleibt: dieselbe Wochenzahl mit wochenregeln bestaetigen; weg: wochenregelnAufheben)`,
        );
      }
      if (teile.length > 0) sportwechselText = `Sportartwechsel: ${teile.join(". ")}.`;
    }
  }

  let skelettWarnung = "";
  if (reasoning && /skelett/i.test(reasoning)) {
    const stand =
      "trainingSkeleton" in patch
        ? (patch.trainingSkeleton ?? null)
        : await getAthleteProfile(userId)
            .then((p) => p.trainingSkeleton ?? null)
            .catch(() => undefined);
    const w = stand === undefined ? null : skelettWiderspruch(reasoning, stand);
    if (w) skelettWarnung = `ACHTUNG: ${skelettWiderspruchText(w, "Deine Begruendung")}`;
  }

  if (changed.length === 0) {
    // Frueher stand hier auch dann "nichts angegeben", wenn sehr wohl etwas
    // angegeben (und verworfen) wurde — die Meldung widersprach sich selbst.
    const nichts = abgelehnt.length > 0 ? ablehnungText : "Keine konkreten Einstellungen angegeben — nichts geändert.";
    return skelettWarnung ? `${nichts} ${skelettWarnung}` : nichts;
  }

  // Genau die drei Felder, aus denen der deterministische Standardrhythmus
  // entsteht — nicht jedes planrelevante Feld. Ein geaendertes Saisonziel
  // aendert den Rhythmus nicht, eine geaenderte Sportart schon.
  if (patch.sport !== undefined || patch.level !== undefined || patch.trainingSkeleton !== undefined) {
    await verwerfeVeralteteSaat(userId);
  }

  // ── EINE NEUE FESTE REGEL GILT SOFORT ─────────────────────────────────────
  //
  // Der Code streicht oder entschaerft, was ohne Modell geht. Bleibt etwas uebrig (ein Lauf, eine
  // lange Einheit), baut die Planung neu — sonst waere ein voller Neuaufbau fuer eine Regel, die
  // im Plan gar nichts trifft, verschenkt.
  let regelHinweis = "";
  if (regelnGeaendert) {
    try {
      const { regelVerstoesseAn, setzeRegelnImPlanDurch } = await import("./festeRegelnNetz");
      const heute = todayIsoZurich();
      const gerichtet = await setzeRegelnImPlanDurch(userId, heute);
      const offen = await regelVerstoesseAn(userId, heute);
      if (offen.length > 0) needsReplan = true;
      regelHinweis = [
        gerichtet.length > 0 ? `Im Plan schon angepasst: ${gerichtet.join(" ")}` : "",
        offen.length > 0 ? `Noch gegen die Regel: ${offen.join(" ")}` : "",
        gerichtet.length === 0 && offen.length === 0 ? "Im jetzigen Plan steht nichts dagegen." : "",
      ].filter(Boolean).join(" ");
    } catch (err) {
      console.error(`executeSettingsTool: feste Regeln fuer ${userId} nicht im Plan durchgesetzt:`, err);
      needsReplan = true;
    }
  }

  // Verlangt der vorgegebene Plan deutlich mehr als bisher, liest er beide Zahlen einmal (R-127).
  let mehrAlsBisher = "";
  if (vorgegebeneWochen.length > 0 && patch.trainingSkeleton) {
    try {
      const [{ ladeBilanzen }, { umfangKontextAus }] = await Promise.all([import("./wochenvertragNetz"), import("./planSanity")]);
      const umfang = umfangKontextAus((await ladeBilanzen(userId, todayIsoZurich())).pruef.kontext);
      if (umfang) mehrAlsBisher = ueberSeinemSchnitt(vorgegebeneWochen, umfang);
    } catch (err) {
      console.error(`executeSettingsTool: Umfang des vorgegebenen Plans fuer ${userId} nicht verglichen:`, err);
    }
  }

  // Was im Gespraech abgemacht wurde, uebersteht den Neuaufbau (lib/planEditTool.ts
  // ABGEMACHT_TAGE). Der Coach muss es wissen: passt ein solcher Tag nicht mehr zur neuen
  // Einstellung, bleibt er sonst stehen, und niemand sagt es.
  let geschuetzt = "";
  if (needsReplan || fahrtagAbgesagt) {
    const heute = todayIsoZurich();
    const tage = (await getPlannedWorkouts(userId).catch(() => [])).filter((w) => w.pinned && w.date >= heute && w.sessionTyp !== "ruhe");
    if (tage.length > 0) {
      geschuetzt =
        `Vereinbarte Tage bleiben dabei stehen: ${tage.slice(0, 14).map((w) => `${w.date} "${w.title}"`).join(", ")}. ` +
        "Passt einer nicht mehr zu dem, was er gerade gesagt hat, aendere ihn jetzt mit edit_planned_workouts (set, move, clear oder unpin).";
    }
  }

  // Ein neues Konto ohne Umfang: der Neubau beginnt am unteren Ende. Das muss der Coach jetzt wissen, sonst
  // verspricht er einen Plan auf einem Umfang, den niemand kennt.
  let umfangFehlt = "";
  if (needsReplan) {
    try {
      const profil = await getAthleteProfile(userId);
      if (istNeuesKonto(profil)) {
        const einheiten = mergeDuplicateActivities(await getActivities(userId, 120), profil.sourcePriority);
        umfangFehlt = umfangFehltHinweis(profil, { einheiten, races: [], heute: todayIsoZurich() });
      }
    } catch (err) {
      console.error(`executeSettingsTool: Umfang der Aufnahme fuer ${userId} nicht geprueft:`, err);
    }
  }

  if (needsReplan) {
    // Aendert sich danach etwas, liest er in der Nachricht dazu die neue Regel als Grund.
    const gespraech = laufendesGespraech();
    if (gespraech) gespraech.grund = neueRegelTexte.length > 0 ? regelGrund(neueRegelTexte) : null;
    deferPlanRegeneration(userId, "vom Coach im Gespräch angepasst (Einstellungen)", true);
  } else if (fahrtagAbgesagt) {
    deferUmplanung(userId, "Fahrtag abgesagt (im Gespräch)", true);
  }

  // Ein neues Ziel: Standort, Abstand und Stufen gerechnet zurueck (R-134). Nur hier spricht der Coach
  // einen grossen Abstand von sich aus an.
  const zielText = patch.goal !== undefined ? await zielzusatz(userId, antwortAufZiel) : "";

  return (
    `Einstellungen aktualisiert: ${changed.join(", ")}.${
      needsReplan
        ? " Der Plan wird jetzt passend dazu neu gemacht."
        : fahrtagAbgesagt
          ? " Die Woche mit dem Fahrtag wird jetzt neu geplant."
          : ""
    }` +
    (ablehnungText ? ` ${ablehnungText}` : "") +
    (skelettWarnung ? ` ${skelettWarnung}` : "") +
    (sportwechselText ? ` ${sportwechselText}` : "") +
    (anweisungsHinweis ? ` ${anweisungsHinweis}` : "") +
    (regelHinweis ? ` ${regelHinweis}` : "") +
    (fensterHinweis ? ` ${fensterHinweis}` : "") +
    (vorgabenHinweis ? ` ${vorgabenHinweis}` : "") +
    (mehrAlsBisher ? ` ${mehrAlsBisher}` : "") +
    (umfangFehlt ? ` ${umfangFehlt}` : "") +
    zielText +
    (geschuetzt ? ` ${geschuetzt}` : "")
  );
}

/**
 * Felder, deren Aenderung eine Neuplanung rechtfertigt.
 *
 * Bewusst WEITER als PLAN_RELEVANT in lib/repo.ts: dort geht es um
 * `settingsChangedAt`, und dessen enge Bedeutung ist Absicht. Hier geht es um
 * die Frage, ob dieser Aufruf ueberhaupt etwas geaendert hat, das den Plan
 * betrifft — dazu zaehlen auch Rahmenbedingungen, Vorlieben, Anweisungen und
 * das Wochenskelett.
 *
 * Wer hier ein Feld ergaenzt, muss es auch dort setzen, wo `needsReplan`
 * gesetzt wird — sonst feuert es nie. Umgekehrt: ein Feld, das `needsReplan`
 * setzt und hier fehlt, feuert nie mehr.
 */
const NEUPLANUNG_FELDER = [
  "sport",
  "trainingApproach",
  "level",
  "goal",
  "weeklyGoalHours",
  "secondarySports",
  "constraints",
  "preferences",
  "methodologyPreference",
  "trainingSkeleton",
  "fundament",
] as const;

