// Schritt 10 der Einrichtung — Abschluss und Willkommensnachricht (E2).
//
// Der Abschluss setzt ZWEI Felder in EINEM Update: coachIntroCompleted (das
// Gate-Flag, das alle Leser seit jeher kennen) und setup_completed_at (der
// Anker der Probezeit und die Grenze, ab der die Rueckmeldung nach dem
// Training gilt). Zwei getrennte Updates haetten einen Zustand, in dem das
// eine gesetzt ist und das andere nicht — und genau in dem Moment koennte ein
// Cron-Tick planen oder eine Nachricht schicken.
//
// Die Willkommensnachricht ist der ERSTE Text, den der Athlet von seinem Coach
// liest. Sie entsteht aus einem in Code gebauten Faktenblock: nur was darin
// steht, darf das Modell nennen — nichts fragen, nichts erfinden. Scheitert
// der Aufruf, steht ein fester Satz; die Einrichtung ist trotzdem
// abgeschlossen. Genau einmal reserviert (sent_notifications, Art
// "willkommen"): ein zweiter Klick, ein offener Tab, ein Neuladen schicken
// sie nicht nochmal.

import { COACH_PROACTIVE_MAX_TOKENS, coachSystemBlocks, kappeAmSatzende, merkeTokenSpur } from "./coach";
import { nameFuerStil, stilFuer, stilSuffix } from "./coachStil";
import { zustellen, zustellwege } from "./deliver";
import { LEVELS, SPORTS } from "./framework";
import { schluesselVorhanden } from "./llm/aufruf";
import { routeFuerAthlet } from "./llm/modellWahl";
import { strukturierterAufruf } from "./llm/strukturiert";
import { leseVerbrauch } from "./pricing";
import {
  addCoachMessage,
  claimNotification,
  confirmNotification,
  getActivities,
  getAthleteProfile,
  getCoachMessages,
  getMemoryEntries,
  getRaces,
  getUserName,
  releaseNotification,
} from "./repo";
import { verbindungsStatusFuer, verbundeneQuellen } from "./verbindungsStatus";
import { QUELLE_ONBOARDING } from "./einrichtenGesundheit";
import { vorname as vornameAus } from "./vorname";
import { berechneTrainingsRealitaet } from "./trainingsRealitaet";
import { LAST_ZEILEN } from "./trainingLoad";
import { antwortZuerst } from "./antwortZuerst";
import { durchsVorliebenTor } from "./gespraechsStand";
import { jungerVerlauf, renderProaktivVerlauf, PROAKTIV_VERLAUF_LADEN } from "./proaktivVerlauf";

export const WILLKOMMEN_ART = "willkommen";
export const WILLKOMMEN_SCHLUESSEL = "einmal";
/** Inline vor dem Sprung aufs Dashboard — laenger wartet niemand auf einen Knopf. */
export const WILLKOMMEN_FRIST_MS = 20_000;

export function willkommenRueckfall(coachName: string): string {
  return `Willkommen! Ich bin ${coachName}, dein Coach. Dein Plan entsteht gerade — in ein paar Minuten findest du ihn unter «Plan». Morgen früh melde ich mich mit deinem ersten Morgengruss.`;
}

export type Fakten = {
  vorname: string;
  coachName: string;
  sport: string;
  zweitsportarten: string[];
  level: string;
  trainingsjahre: number | null;
  ziel: string;
  wettkaempfe: { name: string; date: string; priority: string }[];
  /** null = Wochenstunden nie gefragt, 0 = "der Coach bestimmt". */
  wochenstunden: number | null;
  skelettWortlaut: string | null;
  geraete: string[];
  morgengruss: { aktiv: boolean; zeit: string };
  telegram: boolean;
  /** Zahl der Gedaechtnis-Eintraege aus Schritt 8. */
  gemerkt: number;
  /** Ein mitgebrachter Plan liegt im Gedaechtnis. */
  fremdplan: boolean;
  /**
   * Was der Erst-Sync gefunden hat — die Begruendung fuers Athletenprofil.
   *
   * Der Sync startet, sobald ein Geraet verbunden ist (dispatchProactiveCheck
   * in app/einrichten/page.tsx) und laeuft parallel zu den restlichen
   * Schritten. Bis hierher ist er meist durch: der Athlet sieht am Ende, was
   * sein Coach ueber ihn WEISS, statt nur, was er ihm erzaehlt hat.
   * null = kein Geraet verbunden oder noch nichts angekommen.
   */
  datenlage: { einheiten: number; minutenProWoche: number; laengsteMin: number } | null;
};

const ANBIETER: Record<string, string> = {
  // Der Coach bekommt von Strava nichts (lib/stravaGrenze.ts) — ohne den Zusatz
  // verspraeche die erste Nachricht, dass er die Einheiten liest.
  strava: "Strava (nur zum Ansehen fuer ihn, du bekommst davon keine Daten)",
  garmin: "Garmin",
  whoop: "WHOOP",
  oura: "Oura",
  polar: "Polar",
  suunto: "Suunto",
  wahoo: "Wahoo",
  zwift: "Zwift",
  mywhoosh: "MyWhoosh",
  apple_health: "Apple Health",
  health_connect: "Health Connect",
  google_health: "Google Health",
  google_calendar: "Google Kalender",
  microsoft_calendar: "Outlook Kalender",
  apple_calendar: "iCloud Kalender",
};

const datumDe = (iso: string) => iso.split("-").reverse().join(".");

/**
 * Der Faktenblock — alles, was das Modell nennen darf. In Code gebaut, damit
 * die Nachricht nichts behauptet, was nicht in der Datenbank steht.
 */
export function baueFaktenblock(f: Fakten): string {
  const sport = SPORTS.find((s) => s.id === f.sport)?.label ?? f.sport;
  const zweit = f.zweitsportarten.map((id) => SPORTS.find((s) => s.id === id)?.label ?? id);
  const level = LEVELS.find((l) => l.id === f.level)?.label ?? f.level;
  const zeilen = [
    `- Vorname: ${f.vorname || "unbekannt (dann ohne Namen anreden)"}`,
    `- Dein Name als Coach: ${f.coachName}`,
    `- Hauptsportart: ${sport}${zweit.length > 0 ? `, daneben ${zweit.join(", ")}` : ""}`,
    `- Level: ${level}${f.trainingsjahre != null ? ` (${f.trainingsjahre} Jahre regelmaessiges Training)` : ""}`,
    `- Ziel: ${f.ziel || "noch kein Ziel in Worten"}`,
    f.wettkaempfe.length > 0
      ? `- Wettkaempfe: ${f.wettkaempfe.map((w) => `${w.name} am ${datumDe(w.date)} (Prio ${w.priority})`).join("; ")}`
      : "- Wettkaempfe: keine eingetragen",
    f.wochenstunden == null
      ? "- Wochenstunden: nicht angegeben"
      : f.wochenstunden === 0
        ? "- Wochenstunden: offen — du bestimmst den Umfang"
        : `- Wochenstunden: etwa ${f.wochenstunden} Stunden`,
    f.skelettWortlaut ? `- Feste Tage: ${f.skelettWortlaut}` : "- Feste Tage: keine",
    f.geraete.length > 0 ? `- Verbunden: ${f.geraete.map((g) => ANBIETER[g] ?? g).join(", ")}` : "- Verbunden: noch kein Geraet",
    // Nur wenn wirklich etwas angekommen ist. Ohne Daten steht hier NICHTS —
    // eine Zeile "0 Einheiten" laedt dazu ein, daraus eine Vorgeschichte zu
    // basteln ("nach deiner Pause"), und genau das soll nicht passieren.
    f.datenlage
      ? `- Aus den verbundenen Geraeten gelesen: ${f.datenlage.einheiten} Einheiten der letzten 8 Wochen, im Schnitt ${f.datenlage.minutenProWoche} Min pro Woche, laengste ${f.datenlage.laengsteMin} Min`
      : "- Aus den Geraeten gelesen: noch nichts (kein Geraet verbunden oder die Daten sind noch unterwegs)",
    f.morgengruss.aktiv
      ? `- Morgengruss: ja${f.morgengruss.zeit ? `, fruehestens ab ${f.morgengruss.zeit} Uhr` : ", sobald er wach ist"}`
      : "- Morgengruss: nein",
    `- Telegram: ${f.telegram ? "verknuepft — du schreibst ihm auch dort" : "nicht verknuepft — ihr schreibt euch in der App"}`,
    f.gemerkt > 0 ? `- Gemerkt aus der Einrichtung: ${f.gemerkt} Eintraege (Gesundheit, Vorlieben, Alltag)` : "- Gemerkt aus der Einrichtung: nichts Zusaetzliches",
    f.fremdplan ? "- Mitgebrachter Plan: liegt vor — du fuehrst ihn weiter, Aenderungen nur schrittweise" : "- Mitgebrachter Plan: keiner",
    "- Was als Naechstes passiert: sein Trainingsplan entsteht in den naechsten Minuten (Seite Trainingsplan); verbundene Geraete werden automatisch gelesen; er kann dir jederzeit hier schreiben.",
  ];
  return zeilen.join("\n");
}

export const WILLKOMMEN_ANWEISUNG =
  "Schreib deine ERSTE Nachricht an diesen Athleten, direkt nach seiner Einrichtung. " +
  "Stell dich mit deinem Namen vor, sag in zwei bis fuenf Saetzen, was du dir gemerkt hast und was als Naechstes passiert. " +
  "REGELN: Nenne NUR, was im Faktenblock steht — nichts hinzuerfinden, keine Zahlen, die dort nicht stehen. " +
  "Stell KEINE Frage. Keine Aufzaehlung, keine Ueberschrift — ein kurzer, warmer Text. " +
  "Hochdeutsch, Schweizer Rechtschreibung (ss statt ß), Zahlen als Ziffern.";

export type WillkommenErgebnis = {
  text: string;
  /** true = vom Modell; false = der feste Rueckfalltext. */
  vomModell: boolean;
  zugestellt: "messenger" | "web" | "nein";
  /** "schon-gesendet": die Reservierung war vergeben — nichts passiert. */
  status: "gesendet" | "schon-gesendet";
};

/** Fakten aus der Datenbank sammeln — getrennt, damit die Zusammenfassung dieselben nutzen kann. */
export async function sammleFakten(userId: string, vornameRueckfall: string): Promise<Fakten> {
  const [profile, races, status, memory, dbName, einheiten] = await Promise.all([
    getAthleteProfile(userId),
    getRaces(userId),
    verbindungsStatusFuer(userId),
    getMemoryEntries(userId),
    // Der Name aus der Datenbank, nicht aus der Sitzung: die Sitzung traegt
    // den Namen vom Anmelden, und der kann seither auf /profil geaendert
    // worden sein. Erster Vorname reicht fuer die Anrede.
    getUserName(userId).catch(() => null),
    // Was der parallel laufende Erst-Sync bis hierher geliefert hat. Faellt er
    // aus, ist das kein Grund, den Abschluss scheitern zu lassen — dann steht
    // im Faktenblock eben "noch nichts".
    getActivities(userId, LAST_ZEILEN).catch(() => []),
  ]);
  const heute = new Date().toISOString().slice(0, 10);
  const vorname = vornameAus(dbName ?? vornameRueckfall);
  const realitaet = berechneTrainingsRealitaet(einheiten, profile.performanceSettings, heute);
  return {
    vorname,
    coachName: nameFuerStil(stilFuer(profile).style),
    sport: profile.sport,
    zweitsportarten: profile.secondarySports,
    level: profile.level,
    trainingsjahre: profile.trainingAgeYears,
    ziel: profile.goal,
    wettkaempfe: races
      .filter((r) => r.kind !== "trainingslager" && r.date >= heute)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 4)
      .map((r) => ({ name: r.name, date: r.date, priority: r.priority })),
    wochenstunden: profile.weeklyGoalHours,
    skelettWortlaut: profile.trainingSkeleton?.wortlaut ?? null,
    geraete: verbundeneQuellen(status),
    morgengruss: { aktiv: profile.morningBriefingEnabled, zeit: profile.morningBriefingTime },
    telegram: status.telegram?.verbunden ?? false,
    gemerkt: memory.filter((m) => m.source === QUELLE_ONBOARDING).length,
    fremdplan: memory.some((m) => /^(pdf|phaseplan|plan):/.test(m.source)),
    datenlage: realitaet.einheiten > 0
      ? { einheiten: realitaet.einheiten, minutenProWoche: realitaet.minutenProWoche, laengsteMin: realitaet.laengsteEinheitMin }
      : null,
  };
}

/**
 * Erzeugt, speichert und verschickt die Willkommensnachricht — genau einmal.
 * Wirft nie: der Abschluss darf an dieser Nachricht nicht scheitern.
 */
export async function sendeWillkommen(userId: string, vorname: string): Promise<WillkommenErgebnis> {
  if (!(await claimNotification(userId, WILLKOMMEN_ART, WILLKOMMEN_SCHLUESSEL))) {
    return { text: "", vomModell: false, zugestellt: "nein", status: "schon-gesendet" };
  }

  let fakten: Fakten;
  try {
    fakten = await sammleFakten(userId, vorname);
  } catch (err) {
    // Ohne Fakten keine Nachricht — Reservierung zurueck, damit ein zweiter
    // Klick sie noch bekommen kann.
    console.error(`Willkommensnachricht ${userId}: Fakten nicht ladbar:`, err);
    await releaseNotification(userId, WILLKOMMEN_ART, WILLKOMMEN_SCHLUESSEL).catch(() => {});
    return { text: "", vomModell: false, zugestellt: "nein", status: "schon-gesendet" };
  }

  let text = "";
  let vomModell = false;
  try {
    const profile = await getAthleteProfile(userId);
    const routing = await routeFuerAthlet(userId, "proaktiv-kurz", undefined, { fremdErlaubt: true });
    if (schluesselVorhanden(routing.model)) {
      // Hat er vor dem Abschluss schon geschrieben, kennt auch diese Nachricht das Gespraech (R-141).
      const vorher = jungerVerlauf(await getCoachMessages(userId, PROAKTIV_VERLAUF_LADEN.tage, PROAKTIV_VERLAUF_LADEN.zeilen).catch(() => []));
      const verlaufBlock = vorher.length > 0 ? `${renderProaktivVerlauf(vorher, profile.timezone)}\n\n` : "";
      const frist = new AbortController();
      const timer = setTimeout(() => frist.abort(), WILLKOMMEN_FRIST_MS);
      try {
        const antwort = await strukturierterAufruf({
          userId,
          label: WILLKOMMEN_ART,
          notwendig: true,
          herkunft: routing.grund,
          model: routing.model,
          maxTokens: Math.max(routing.maxTokens, COACH_PROACTIVE_MAX_TOKENS),
          thinking: routing.thinking,
          ...(routing.reasoning ? { reasoningEffort: routing.reasoning } : {}),
          // Dieselben System-Bloecke wie jeder andere Kanal, damit Ton und
          // Name stimmen — der Charakter hat der Athlet gerade eben gewaehlt.
          system: coachSystemBlocks(
            stilSuffix(stilFuer(profile)) +
              "\n- Dies ist deine erste Nachricht nach der Einrichtung. Sie steht im Chat und geht, falls verknuepft, per Messenger raus.",
          ),
          inhalt: [{ art: "text", text: `${verlaufBlock}## Faktenblock\n${baueFaktenblock(fakten)}\n\n${WILLKOMMEN_ANWEISUNG}` }],
          signal: frist.signal,
        });
        merkeTokenSpur(userId, WILLKOMMEN_ART, leseVerbrauch(antwort.usage));
        text = antwort.text.trim();
        if (antwort.stopReason === "max_tokens" && text) text = kappeAmSatzende(text);
        vomModell = text.length > 0;
      } finally {
        clearTimeout(timer);
      }
    } else {
      console.error(`Willkommensnachricht ${userId}: kein Schluessel fuer ${routing.model} — Rueckfalltext.`);
    }
  } catch (err) {
    console.error(`Willkommensnachricht ${userId}: Modellaufruf fehlgeschlagen — Rueckfalltext:`, err);
  }
  text = await durchsVorliebenTor(userId, text || willkommenRueckfall(fakten.coachName));

  // Persistieren, dann zustellen. Ein Fehler beim Speichern ist ein Fehler
  // beim Speichern — die Reservierung bleibt, ein zweiter Klick schickt nicht
  // nochmal.
  await antwortZuerst(userId);
  try {
    await addCoachMessage(userId, "assistant", text);
  } catch (err) {
    console.error(`Willkommensnachricht ${userId}: Speichern fehlgeschlagen:`, err);
  }

  let zugestellt: WillkommenErgebnis["zugestellt"] = "nein";
  try {
    const wege = await zustellwege(userId);
    if (wege.telegramChatId != null || wege.whatsappTo != null) {
      const z = await zustellen(wege, text, `Willkommen ${userId}`);
      zugestellt = z.ok ? "messenger" : "nein";
      if (!z.ok) console.error(`Willkommensnachricht ${userId}: Zustellung fehlgeschlagen — ${z.fehler}`);
    } else {
      zugestellt = "web";
    }
  } catch (err) {
    console.error(`Willkommensnachricht ${userId}: Zustellwege nicht bestimmbar:`, err);
  }

  await confirmNotification(userId, WILLKOMMEN_ART, WILLKOMMEN_SCHLUESSEL);
  return { text, vomModell, zugestellt, status: "gesendet" };
}
