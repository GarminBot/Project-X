// Coach-Werkzeug: Wettkämpfe anlegen, ändern, löschen.
//
// WARUM DAS FEHLTE: Der Saisonkalender (A-B-C-Wettkämpfe) ist im Framework
// tief verankert — Tapering, Formaufbau und die Priorisierung ganzer Blöcke
// hängen daran (computeTaper/nextRace in lib/framework.ts). Nur konnte ein
// Wettkampf bis jetzt NIRGENDS eingetragen werden: addRace war toter Code,
// es gab kein Formular und kein Werkzeug. Damit lief die gesamte Tapering-
// Logik seit jeher ins Leere, und der Coach-Kontext meldete dauerhaft "Keine
// Wettkämpfe im Kalender" — auch bei einem Athleten, der auf einen Marathon
// hintrainiert und es im Gespräch erwähnt hat.
//
// Erwähnt der Athlet also einen Termin, soll der Coach ihn hier eintragen,
// statt ihn nur zur Kenntnis zu nehmen.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { SPORTS, type RacePriority, type Sport } from "./framework";
import { istVorbereitungstyp, type Vorbereitungstyp } from "./mx";
import { entferneRennstrecke, sendeRennstrecke } from "./garminStrecke";
import { addRace, deleteRace, getAthleteProfile, getRaces, getRennserien, setRaceCancelled, setRaceDaten, setRaceEckdaten, updateRace } from "./repo";
import { rennserieFehler, renntageDerSerie } from "./rennserie";
import type { RennSegment, WettkampfDaten } from "@/db/schema";
import { diagnose, fmtZeit, pruefeZeitbudget, segmentDiagnostikFuer } from "./rennDiagnostik";
import { deferPlanRegeneration } from "./plan";
import { pruefeAdresse } from "./fremdAbruf";
import { streckensucheAngebracht } from "./streckenSuche";
import { eckdatenGeaendert, planeNachStreckeNeu, stosseStreckensucheAn, sucheUndSpeichere } from "./streckenSucheAblauf";
import { todayIsoIn, zeitzoneOderZurich } from "./time";
import { PFLICHTTERMIN_KIND } from "./pflichttermin";
import { renntagAthlet, startzeitOffen, UHR_WAHLEN } from "./renntag";
import { hatRenntagAngabe, setzeRenntag, zieheZielpaceNach, type RenntagEingabe } from "./renntagAblauf";
import { rennzeit, rennzeitFakt } from "./rennzeit";
import { rennantwort } from "./ziellage";
import { zielzusatz } from "./ziellageLaden";

export type RaceToolInput = {
  action: "add" | "update" | "delete" | "cancel" | "reinstate" | "clear_course" | "strecke_suchen" | "strecke_auf_uhr" | "resultat" | "zeitbudget" | "taktik" | "renntag";
  id?: string;
  /** strecke_suchen: die Seite, die der Athlet genannt hat. */
  url?: string;
  /** update: Eckdaten, wie der Athlet sie genannt hat. */
  eckdaten?: { distanzKm?: number; hmAuf?: number; hmAb?: number; hoechsterPunktM?: number };
  name?: string;
  date?: string;
  priority?: RacePriority;
  sport?: Sport;
  note?: string;
  kind?: "wettkampf" | "trainingslager" | "rennserie" | "pflichttermin";
  endDate?: string;
  /** 16.3. Leerstring loescht den Block wieder. */
  vorbereitung?: Vorbereitungstyp | "";
  /** Nur bei cancel: warum der Termin ausfaellt ("Platz gesperrt"). */
  grund?: string;
  /** resultat: Gesamtzeit in Sekunden. */
  gesamtSek?: number;
  /** resultat: die Segmente (16.5.1). Leere Liste loescht das Resultat. */
  segmente?: RennSegment[];
  /** zeitbudget: Zielzeit in Sekunden (16.5.1 Punkt 3). */
  zielSek?: number;
  stretchSek?: number;
  komponenten?: { name: string; deltaSek: number; massnahme: string }[];
  /** taktik: die vorab fixierten Entscheidungen (16.5.5). Leere Liste loescht sie. */
  punkte?: { art: "pacing" | "satzplan" | "technik" | "transition" | "sonstiges"; text: string }[];
} & RenntagEingabe;

export const RACE_TOOL: Anthropic.Tool = {
  name: "manage_races",
  description:
    "Wettkampf/Rennen (steuert Tapering) ODER Trainingslager (steuert Volumen) ODER eine MX-Rennserie (setzt den 3:1-Aufbau aus) in den Saisonkalender eintragen, aendern, absagen, loeschen. " +
    "cancel = faellt aus (Spiel abgesagt, er startet nicht, 'streich den Match'): der Termin BLEIBT sichtbar und wird als abgesagt gekennzeichnet, " +
    "faellt aber sofort aus Tapering, Makrozyklus und Planung. Das ist der richtige Weg, wenn ein Termin nicht stattfindet — delete nur, wenn er gar nicht haette dastehen sollen. " +
    "Die Einheit des Tages zu ersetzen reicht NICHT: Wettkampf und Einheit sind zwei getrennte Eintraege. reinstate nimmt die Absage zurueck. " +
    "clear_course entfernt ein hinterlegtes Streckenprofil (GPX). " +
    "strecke_suchen holt die offizielle Strecke des Veranstalters selbst: sucht die Veranstalterseite, laedt die GPX-Datei, prueft sie gegen die offiziellen Zahlen (Distanz, Hoehenmeter) und hinterlegt sie samt Eckdaten — mit url die Seite, die der Athlet nennt. Bei A- und B-Rennen laeuft das nach dem Eintragen von selbst; auf Zuruf auch fuer C-Rennen und erneut. Nie Drittseiten, nie ungeprueft. " +
    "strecke_auf_uhr schickt die hinterlegte Strecke auf seine Garmin-Uhr, nur auf seinen Wunsch. " +
    "update mit eckdaten = Distanz/Hoehenmeter, die der Athlet nennt (\"das Rennen hat 31 km und 2200 Hm\"), statt sie in die Notiz zu schreiben. " +
    "resultat = Rennresultat mit Segmenten erfassen (Hyrox: 8 Laeufe, 8 Stationen, Roxzone; Triathlon: Swim/T1/Bike/T2/Run; Laufen: km-Splits; MX: Rundenzeiten), je mit Perzentil (Top-x % des Feldes, kleiner = besser) und Penalty — daraus rechnet die Engine Trainingsfokus und Erhaltungsdosis (R-60/R-65). " +
    "Nennt er nur seine offizielle Zeit: resultat mit id und gesamtSek, ohne segmente. " +
    "zeitbudget = Zielzeit als Summe von Komponenten-Zielen mit Massnahme, als Spanne (Ziel + Stretch); wird gegen das Resultat geprueft. " +
    "taktik = Renntaktik vorab fixieren (Pacing-Korridor, Satzplaene, Penalty-Regeln, Transition), danach nichts Neues in der Wettkampfwoche. " +
    "renntag = was am Renntag auf die Uhr kommt (uhr, zielPace) und wann er startet (startzeit). Ohne Wahl ist es nur das Einlaufen, das Rennen startet er selbst. Aendert den Plan nicht. " +
    "Suchwoerter: Startzeit, Startschuss, Einlaufen, Zielpace auf die Uhr, Renntag, absagen, abgesagt, faellt aus, findet nicht statt, gestrichen, verschoben, Absage, Match, Spiel, Turnier, Rennen, Wettkampf, Trainingslager, Rennserie, Meisterschaft, Saison, Resultat, Ergebnis, offizielle Zeit, Rangliste, Splits, Stationen, Perzentil, Zielzeit, Zeitbudget, Renntaktik, Pacing, Hyrox.",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["add", "update", "delete", "cancel", "reinstate", "clear_course", "strecke_suchen", "strecke_auf_uhr", "resultat", "zeitbudget", "taktik", "renntag"] },
      id: { type: "string", description: "Bei update, delete, cancel, reinstate, clear_course, strecke_suchen, strecke_auf_uhr und renntag: id aus dem Saisonkalender (steht im Wettkampf-Block)." },
      url: { type: "string", description: "Nur strecke_suchen: die Seite des Veranstalters, wenn der Athlet sie nennt." },
      eckdaten: {
        type: "object",
        description: "Nur update: Eckdaten, die der Athlet nennt. Nur angeben, was er genannt hat.",
        properties: {
          distanzKm: { type: "number" },
          hmAuf: { type: "number", description: "Hoehenmeter bergauf." },
          hmAb: { type: "number", description: "Hoehenmeter bergab." },
          hoechsterPunktM: { type: "number", description: "Hoechster Punkt der Strecke, m ue. M." },
        },
        additionalProperties: false,
      },
      name: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD." },
      priority: { type: "string", enum: ["A", "B", "C"], description: "A = Saisonhoehepunkt, B = wichtig, C = Trainingswettkampf." },
      sport: { type: "string", enum: SPORTS.map((s) => s.id), description: "Ohne Angabe die Hauptsportart." },
      note: { type: "string", description: "Distanz, Zielzeit («Zielzeit 30:00»), Ort. Ersetzt die alte Notiz: Was bleiben soll, wieder mitschreiben." },
      kind: {
        type: "string",
        enum: ["wettkampf", "trainingslager", "rennserie", "pflichttermin"],
        description:
          "Default wettkampf. trainingslager = Volumen steigt 30-50 %, danach Abklingwoche. Braucht endDate. " +
          "rennserie = MX-/SX-Rennserie (nur Hauptsportart Motocross, R-85): date = ERSTES, endDate = LETZTES Serienrennen. Zwischen beiden plant der Coach " +
          "im Rennserien-Mikrozyklus statt im 3:1-Aufbau, danach folgt die Bike-Pause. Die einzelnen Rennen bleiben eigene Wettkaempfe (kind wettkampf). " +
          "Aendern oder absagen laesst sich eine Serie nicht — loeschen (delete, id aus dem Block MX-Rennserie) und neu anlegen. " +
          "pflichttermin = ein Termin, den Dritte vorgeben und der nicht verschiebbar ist (Kader- oder Nationalteam-Testtag, Selektion, Pflichttraining, Termin mit Praesenzpflicht): name, date, note mit Inhalt und erwarteter Belastung. " +
          "Er zaehlt als harter Tag ohne Taper; die zwei Tage davor bleiben ohne harte Einheit. Ist unklar, ob ein Termin Pflicht ist, frag zuerst.",
      },
      endDate: { type: "string", description: "Trainingslager: letzter Tag. Rennserie: Datum des letzten Serienrennens." },
      grund: { type: "string", description: "Nur bei cancel: warum er ausfaellt, in seinen Worten (\"Platz gesperrt\")." },
      gesamtSek: { type: "number", description: "resultat: offizielle Gesamtzeit in Sekunden (42:41 sind 2561)." },
      segmente: {
        type: "array",
        description: "resultat: alle Segmente in Rennreihenfolge. Leere Liste ohne gesamtSek loescht das Resultat.",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "z. B. 'Run 3', 'Sled Push', 'Roxzone', 'Bike', 'km 5'." },
            sek: { type: "number", description: "Zeit des Segments in Sekunden." },
            perzentil: { type: "number", description: "Top-x % des Feldes aus der Ergebnisliste (22.5 = Top 22,5 %). Weglassen, wenn unbekannt." },
            penaltySek: { type: "number", description: "Kassierte Penalty in Sekunden an dieser Station." },
            technikregel: { type: "string", description: "Bei Penalty: die Regel fuer jede Trainingswiederholung ('Knie beruehrt den Boden, jedes Mal')." },
          },
          required: ["name", "sek"],
          additionalProperties: false,
        },
      },
      zielSek: { type: "number", description: "zeitbudget: Zielzeit in Sekunden." },
      stretchSek: { type: "number", description: "zeitbudget: das ehrgeizigere Ziel in Sekunden (kleiner als zielSek)." },
      komponenten: {
        type: "array",
        description: "zeitbudget: woher die Zeit kommt. deltaSek > 0 = schneller als im Resultat. Die Summe muss aufgehen: Resultat minus Summe = Ziel.",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            deltaSek: { type: "number" },
            massnahme: { type: "string", description: "Die Trainingsmassnahme dahinter ('Kniebeuge + Wall-Ball-Satzplan')." },
          },
          required: ["name", "deltaSek", "massnahme"],
          additionalProperties: false,
        },
      },
      punkte: {
        type: "array",
        description: "taktik: die vorab fixierten Entscheidungen. Leere Liste loescht sie.",
        items: {
          type: "object",
          properties: {
            art: { type: "string", enum: ["pacing", "satzplan", "technik", "transition", "sonstiges"] },
            text: { type: "string" },
          },
          required: ["art", "text"],
          additionalProperties: false,
        },
      },
      uhr: {
        type: "string",
        enum: [...UHR_WAHLEN],
        description:
          "renntag: einlaufen = nur das Einlaufen. zielpace = nur das Rennen mit seiner Zielpace, ohne das Einlaufen. ganz = Einlaufen und Rennen in einem Programm, also wenn er AUCH das Rennen will; beim HYROX alle Laeufe und Stationen als Liste. nichts = kein Programm. Nur auf seinen Wunsch aendern.",
      },
      zielPace: { type: "string", description: "renntag: seine Zielpace je km, \"4:00\" oder \"3:55-4:05\". Weglassen, wenn Zielzeit oder Pace schon am Rennen stehen." },
      startzeit: { type: "string", description: "renntag, add, update: Startzeit des Rennens in Ortszeit, HH:MM. Nur wenn er sie nennt. renntag nur mit einem Leerstring hier loescht sie." },
      vorbereitung: {
        type: "string",
        enum: ["hoehe", "hitze_kurz", "hitze_lang", ""],
        description:
          "Nur wenn er ausdruecklich einen Hoehen-/Hitzeblock fuer DIESEN Wettkampf plant (16.3). hitze_kurz = 2-3 Wochen vorher, hitze_lang = 4-6. Leerstring entfernt ihn. Nicht fuer Einsteiger.",
      },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

/**
 * 16.3-Vorbereitung pruefen. Gibt entweder den geprueften Wert (oder null zum
 * Loeschen) zurueck, oder einen Fehlertext fuer den Coach.
 *
 * DIE LEVEL-SCHRANKE STEHT HIER, nicht nur in der Werkzeug-Beschreibung: das
 * Dokument sagt "fuer Einsteiger ohne Mehrwert und nicht empfehlenswert", und
 * eine Regel, die nur als Prosa im Schema steht, ist eine Bitte. Fuer den
 * Einsteiger waere ein Hoehenlager ausserdem der teuerste denkbare Umweg.
 */
async function pruefeVorbereitung(
  userId: string,
  wert: string | undefined,
): Promise<{ ok: true; wert: Vorbereitungstyp | null | undefined } | { ok: false; text: string }> {
  if (wert === undefined) return { ok: true, wert: undefined }; // nicht angefasst
  if (wert === "") return { ok: true, wert: null }; // ausdruecklich entfernt
  if (!istVorbereitungstyp(wert)) {
    return { ok: false, text: `"${wert}" kenne ich nicht. Moeglich sind: hoehe, hitze_kurz, hitze_lang.` };
  }
  const profile = await getAthleteProfile(userId);
  if (profile.level === "einsteiger") {
    return {
      ok: false,
      text:
        "Einen Hoehen- oder Hitzeblock trage ich auf Einsteiger-Niveau nicht ein — laut Referenzdokument (16.3) " +
        "bringt das dort keinen Mehrwert. Die Grundlage kommt aus regelmaessigem Training, nicht aus der Hoehe.",
    };
  }
  return { ok: true, wert };
}

const SERIE_NICHT_ABSAGEN =
  "Eine Rennserie sagt man nicht ab: fällt sie ganz aus, lösche sie (delete); fällt ein einzelnes Rennen aus, sag dieses Rennen ab. Nichts geändert.";
const SERIE_NICHT_AENDERN =
  "Eine Rennserie ändere ich nicht direkt — lösche sie (delete) und trag sie mit den richtigen Daten neu ein (add, kind rennserie). Nichts geändert.";

/** Ist diese id der Marker einer MX-Rennserie (R-85)? getRaces liefert ihn bewusst nicht. */
async function istRennserie(userId: string, id: string): Promise<boolean> {
  return (await getRennserien(userId)).some((s) => s.id === id);
}

export async function executeRaceTool(userId: string, input: RaceToolInput): Promise<string> {
  // Startzeit oder Zielpace gleich mit update genannt: erst das Uebrige, dann der Renntag.
  if (input.action === "update" && hatRenntagAngabe(input)) {
    const { uhr, zielPace, startzeit, ...rest } = input;
    const sonstNichts = Object.entries(rest).every(([k, v]) => k === "action" || k === "id" || v == null || v === "");
    const davor = sonstNichts ? "" : `${await executeRaceTool(userId, rest)} `;
    return davor + (await setzeRenntag(userId, input.id, { uhr, zielPace, startzeit }));
  }

  // ── STRECKENPROFIL ENTFERNEN ─────────────────────────────────────────────
  //
  // Das HOCHLADEN bleibt bewusst im Browser: eine Marathon-GPX hat rund 40'000
  // Punkte und liegt an Vercels Grenze fuer Anfragekoerper. Das LOESCHEN hat
  // diesen Grund nicht — "das war die falsche Strecke, nimm es weg" ging
  // trotzdem nur ueber /plan, obwohl der komplette Fueling- und Pacing-Plan
  // (13.5/7.3) daran haengt.
  if (input.action === "clear_course") {
    if (!input.id) return "Zum Entfernen des Streckenprofils brauche ich die id des Wettkampfs aus dem Saisonkalender.";
    const { ok, hinweis } = await entferneRennstrecke(userId, input.id);
    if (!ok) return "Kein Wettkampf mit dieser id gefunden — nichts geändert.";
    revalidatePath("/plan");
    return `Streckenprofil entfernt. Fueling-Punkte und Abschnitts-Paces dazu fallen damit weg — ein neues GPX kannst du unter «Plan» hochladen oder mit strecke_suchen holen.${hinweis ? ` ${hinweis}` : ""}`;
  }

  // ── STRECKE SELBST HOLEN (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 2) ──
  //
  // Auf Zuruf: auch fuer C-Rennen, auch ein zweites Mal, und mit der Seite,
  // die der Athlet nennt. Die Suche laeuft hier IM Gespraech (10–30 s) —
  // der Athlet hat gefragt und wartet auf genau diese Antwort. Geprueft wird
  // trotzdem: eine Datei, die nicht zu den offiziellen Zahlen passt, wird
  // nicht hinterlegt, auch wenn er darum bittet.
  if (input.action === "strecke_suchen") {
    if (!input.id) return "Zum Suchen der Strecke brauche ich die id des Wettkampfs aus dem Saisonkalender.";
    if (input.url) {
      const g = pruefeAdresse(input.url.trim());
      if (!g.ok) return `Mit dieser Adresse kann ich nichts abrufen (${g.text}). Ich brauche einen https-Link zur Seite des Veranstalters.`;
    }
    const a = await sucheUndSpeichere(userId, input.id, { zuruf: true, url: input.url?.trim() || null });
    return a.text || "Die Streckensuche lieferte nichts.";
  }

  if (input.action === "strecke_auf_uhr") {
    if (!input.id) return "Zum Senden der Strecke brauche ich die id des Wettkampfs aus dem Saisonkalender.";
    const a = await sendeRennstrecke(userId, input.id);
    return a.ok ? a.text : `Senden fehlgeschlagen: ${a.text}`;
  }

  // ── ABSAGEN, NICHT LOESCHEN ──────────────────────────────────────────────
  //
  // Ein abgesagter Termin verschwindet NICHT: der Athlet will sehen, dass er
  // abgesagt wurde, und stuende er weiterhin im Wettkampfkalender, legte ihn
  // der naechste Abgleich ohnehin sofort wieder an. Die Wirkung kommt aus
  // getRaces (lib/repo.ts) — dort faellt er aus allem heraus, was plant.
  if (input.action === "cancel" || input.action === "reinstate") {
    const absagen = input.action === "cancel";
    if (!input.id) {
      return `Zum ${absagen ? "Absagen" : "Zurücknehmen"} brauche ich die id des Wettkampfs aus dem Saisonkalender.`;
    }
    if (await istRennserie(userId, input.id)) return SERIE_NICHT_ABSAGEN;
    // Mit Abgesagten lesen: sonst faende reinstate den Termin nie, den es
    // zuruecknehmen soll — und cancel meldete bei einem bereits abgesagten
    // "nicht gefunden" statt "war schon abgesagt".
    const bestand = (await getRaces(userId, { mitAbgesagten: true })).find((r) => r.id === input.id);
    if (!bestand) return "Kein Wettkampf mit dieser id gefunden — nichts geändert.";
    const lager = (bestand.kind ?? "wettkampf") === "trainingslager";
    const wort = lager ? "Das Trainingslager" : "Der Wettkampf";
    if (absagen && bestand.cancelledAt) return `${wort} "${bestand.name}" ist bereits als abgesagt eingetragen.`;
    if (!absagen && !bestand.cancelledAt) return `${wort} "${bestand.name}" ist gar nicht abgesagt — nichts geändert.`;

    const ok = await setRaceCancelled(userId, input.id, absagen, input.grund);
    if (!ok) return "Kein Wettkampf mit dieser id gefunden — nichts geändert.";
    revalidatePath("/plan");
    // Ein wegfallender oder zurueckkehrender Termin aendert die Blockplanung
    // genauso wie ein geloeschter — dieselbe Begruendung wie bei delete.
    deferPlanRegeneration(userId, absagen ? "Wettkampf abgesagt" : "Absage zurückgenommen", true);
    if (absagen) {
      return (
        `${wort} "${bestand.name}" am ${bestand.date} ist jetzt als abgesagt gekennzeichnet${input.grund?.trim() ? ` (${input.grund.trim()})` : ""}. ` +
        "Er steht weiterhin im Kalender, zählt aber nicht mehr für Tapering und Planung — der Plan wird im Hintergrund neu ausgerichtet. " +
        "Die für diesen Tag geplante Einheit bleibt stehen: sag mir, was du stattdessen machst, dann trage ich sie um."
      );
    }
    return `${wort} "${bestand.name}" am ${bestand.date} findet wieder statt. Tapering und Planung richten sich im Hintergrund wieder darauf aus.`;
  }

  if (input.action === "renntag") return setzeRenntag(userId, input.id, input);

  // ── RENN-DATEN (R-60/R-65) ───────────────────────────────────────────────
  if (input.action === "resultat" || input.action === "zeitbudget" || input.action === "taktik") {
    if (!input.id) return `Fuer ${input.action} brauche ich die id des Wettkampfs aus dem Saisonkalender.`;
    const bestand = (await getRaces(userId, { mitAbgesagten: true })).find((r) => r.id === input.id);
    if (!bestand) return "Kein Wettkampf mit dieser id gefunden.";
    const jetzt = new Date().toISOString();

    if (input.action === "resultat") {
      const segmente = (input.segmente ?? []).filter((s) => s && typeof s.name === "string" && Number.isFinite(s.sek) && s.sek > 0);
      const gesamt = Number.isFinite(input.gesamtSek) && (input.gesamtSek ?? 0) > 0 ? Math.round(input.gesamtSek!) : undefined;
      if (segmente.length === 0 && gesamt) {
        // Nur die offizielle Zeit (R-155). Am Plan aendert sie nichts, und schon erfasste Segmente bleiben.
        const daten = { ...bestand.wettkampfDaten, resultat: { gesamtSek: gesamt, segmente: bestand.wettkampfDaten?.resultat?.segmente ?? [], erfasstAm: jetzt } };
        if (!(await setRaceDaten(userId, input.id, { resultat: daten.resultat }))) return "Nichts geaendert.";
        revalidatePath("/plan");
        const zeit = rennzeit({ rennen: { ...bestand, wettkampfDaten: daten }, athlet: renntagAthlet(await getAthleteProfile(userId)), aufzeichnung: null });
        return `Gespeichert fuer ${bestand.name}, ab jetzt gilt sie statt der Uhr. ${zeit?.ziel ? rennzeitFakt(zeit) : `Offizielle Zeit: ${fmtZeit(gesamt)}.`} Am Plan aendert das nichts.`;
      }
      if (segmente.length === 0) {
        const ok = await setRaceDaten(userId, input.id, { resultat: null });
        return ok ? "Resultat entfernt." : "Nichts geaendert.";
      }
      const resultat: NonNullable<WettkampfDaten["resultat"]> = {
        ...(gesamt ? { gesamtSek: gesamt } : {}),
        segmente: segmente.map((s) => ({
          name: s.name.trim().slice(0, 40),
          sek: Math.round(s.sek),
          ...(typeof s.perzentil === "number" && s.perzentil >= 0 && s.perzentil <= 100 ? { perzentil: s.perzentil } : {}),
          ...(typeof s.penaltySek === "number" && s.penaltySek > 0 ? { penaltySek: Math.round(s.penaltySek) } : {}),
          ...(s.technikregel?.trim() ? { technikregel: s.technikregel.trim().slice(0, 160) } : {}),
        })),
        erfasstAm: jetzt,
      };
      await setRaceDaten(userId, input.id, { resultat });
      revalidatePath("/plan");
      const d = diagnose(resultat);
      const tabelle = segmentDiagnostikFuer(bestand.sport);
      deferPlanRegeneration(userId, "Rennresultat erfasst — Trainingsfokus neu gewichten", true);
      return (
        `Resultat fuer ${bestand.name} erfasst (${segmente.length} Segmente${gesamt ? `, ${fmtZeit(gesamt)}` : ""}). ` +
        (d.schwaechen.length ? `Trainingsfokus: ${d.schwaechen.map((s) => s.name).join(", ")}. ` : "") +
        (d.staerken.length ? `Erhaltungsdosis: ${d.staerken.map((s) => s.name).join(", ")}. ` : "") +
        (d.technikregeln.length ? `${d.technikregeln.length} Technikregel(n) aus Penalties. ` : "") +
        (d.rangliste.length === 0 ? "Ohne Perzentile keine Feld-Diagnose — nenn sie aus der Ergebnisliste, wenn er sie hat. " : "") +
        (tabelle ? "" : "Fuer diese Sportart gibt es laut 16.6 keine sauberen Segmente — die Zahlen stehen als Notiz, gesteuert wird ueber das interne Monitoring. ") +
        "Naechster Schritt: das Zeitbudget (zeitbudget) als Summe der Komponenten-Ziele mit Massnahme, als Spanne. Der Plan wird im Hintergrund neu gewichtet."
      );
    }

    if (input.action === "zeitbudget") {
      if (!Number.isFinite(input.zielSek) || (input.zielSek ?? 0) <= 0) return "zeitbudget braucht zielSek (Zielzeit in Sekunden).";
      const zb: NonNullable<WettkampfDaten["zeitbudget"]> = {
        zielSek: Math.round(input.zielSek!),
        ...(Number.isFinite(input.stretchSek) ? { stretchSek: Math.round(input.stretchSek!) } : {}),
        komponenten: (input.komponenten ?? [])
          .filter((k) => k && typeof k.name === "string" && Number.isFinite(k.deltaSek))
          .map((k) => ({ name: k.name.trim().slice(0, 40), deltaSek: Math.round(k.deltaSek), massnahme: (k.massnahme ?? "").trim().slice(0, 160) })),
        erfasstAm: jetzt,
      };
      const pruefung = pruefeZeitbudget(zb, bestand.wettkampfDaten?.resultat?.gesamtSek ?? null);
      if (!pruefung.ok) return "Zeitbudget nicht gespeichert: " + pruefung.fehler.join(" ");
      await setRaceDaten(userId, input.id, { zeitbudget: zb });
      revalidatePath("/plan");
      return `Zeitbudget fuer ${bestand.name} hinterlegt: ${fmtZeit(zb.zielSek)}${zb.stretchSek ? ` (Stretch ${fmtZeit(zb.stretchSek)})` : ""} aus ${zb.komponenten.length} Komponenten. Kommunizier es als Spanne, nie als Versprechen.`;
    }

    // taktik
    const punkte = (input.punkte ?? []).filter((p) => p && typeof p.text === "string" && p.text.trim());
    if (punkte.length === 0) {
      const ok = await setRaceDaten(userId, input.id, { taktik: null });
      return ok ? "Renntaktik entfernt." : "Nichts geaendert.";
    }
    await setRaceDaten(userId, input.id, {
      taktik: { punkte: punkte.map((p) => ({ art: p.art ?? "sonstiges", text: p.text.trim().slice(0, 200) })), fixiertAm: jetzt },
    });
    revalidatePath("/plan");
    return `Renntaktik fuer ${bestand.name} fixiert (${punkte.length} Punkte). Ab jetzt in jeder spezifischen Einheit ueben — und in der Wettkampfwoche nichts Neues.`;
  }

  if (input.action === "delete") {
    if (!input.id) return "Zum Löschen brauche ich die id des Wettkampfs aus dem Saisonkalender.";
    const serie = await istRennserie(userId, input.id);
    const ok = await deleteRace(userId, input.id);
    if (!ok) return "Kein Wettkampf mit dieser id gefunden — nichts gelöscht.";
    revalidatePath("/plan");
    // Ein wegfallender A-Wettkampf ändert die gesamte Blockplanung — eine wegfallende
    // Rennserie ebenso (R-85: der 3:1-Aufbau gilt wieder).
    deferPlanRegeneration(userId, serie ? "Rennserie entfernt" : "Wettkampf entfernt", true);
    return serie
      ? "Rennserie gelöscht. Ihre einzelnen Rennen bleiben als Wettkämpfe stehen; der Plan richtet sich im Hintergrund wieder nach dem 3:1-Aufbau."
      : "Wettkampf gelöscht. Der Plan wird im Hintergrund entsprechend neu ausgerichtet.";
  }

  if (input.action === "update") {
    if (!input.id) return "Zum Ändern brauche ich die id des Wettkampfs aus dem Saisonkalender.";
    if (await istRennserie(userId, input.id)) return SERIE_NICHT_AENDERN;
    if (input.kind === "rennserie") return "Eine Rennserie lege ich mit add an (date = erstes, endDate = letztes Rennen) — einen Wettkampf wandle ich nicht in eine Serie um.";
    if (input.date && !/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
      return `"${input.date}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.`;
    }
    if (input.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) {
      return `"${input.endDate}" ist kein gültiges Enddatum. Erwartet wird YYYY-MM-DD.`;
    }
    const vorb = await pruefeVorbereitung(userId, input.vorbereitung);
    if (!vorb.ok) return vorb.text;

    // kind und endDate waren hier bisher NICHT durchgereicht — ein falsch
    // eingetragenes Lager-Enddatum liess sich nur ueber Loeschen und neu
    // Anlegen korrigieren, und dabei ging das an den Wettkampf gehaengte
    // Streckenprofil (13.5) verloren.
    const bestand = (await getRaces(userId)).find((r) => r.id === input.id);
    if (!bestand) return "Kein Wettkampf mit dieser id gefunden — nichts geändert.";
    const neuesStart = input.date ?? bestand.date;
    const neuesEnde = input.endDate ?? bestand.endDate ?? null;
    if (neuesEnde && neuesEnde < neuesStart) {
      return "Das Enddatum läge vor dem Startdatum — bitte nochmal prüfen.";
    }
    const neuesKind = input.kind ?? bestand.kind ?? "wettkampf";
    if (neuesKind === "trainingslager" && !neuesEnde) {
      return "Ein Trainingslager braucht ein Enddatum (endDate, YYYY-MM-DD) — sonst hat die Volumenregel aus 18.1 keinen Zeitraum.";
    }

    // ── ECKDATEN, WIE DER ATHLET SIE NENNT ──────────────────────────────────
    //
    // Entscheid vom 23.09.2026: als Feld statt als Freitext in der Notiz —
    // "12.5 km, 550 Hm" stand dort, wo keine Rechnung es lesen konnte. Seine
    // Angabe gilt vor der des Veranstalters: er weiss, welche Variante er
    // laeuft. Der Suchvermerk bleibt stehen.
    let eckdatenText = "";
    let eckdatenNeu = false;
    if (input.eckdaten) {
      const plausibel = (v: number | undefined, max: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : null);
      const e = input.eckdaten;
      const neu = {
        distanzKm: plausibel(e.distanzKm, 1000),
        hmAuf: plausibel(e.hmAuf, 20000),
        hmAb: plausibel(e.hmAb, 20000),
        hoechsterPunktM: plausibel(e.hoechsterPunktM, 9000),
      };
      if (neu.distanzKm == null && neu.hmAuf == null && neu.hmAb == null && neu.hoechsterPunktM == null) {
        return "Die Eckdaten sind nicht plausibel (Distanz bis 1000 km, Hoehenmeter bis 20'000) — nichts geaendert.";
      }
      eckdatenNeu = eckdatenGeaendert(bestand.eckdaten, neu);
      await setRaceEckdaten(userId, input.id, {
        ...(bestand.eckdaten?.suche ? { suche: bestand.eckdaten.suche } : {}),
        ...neu,
        herkunft: "athlet",
        url: null,
        stand: new Date().toISOString(),
      });
      eckdatenText =
        " Eckdaten hinterlegt." +
        (!bestand.course && bestand.eckdaten?.suche?.ergebnis === "ungeprueft"
          ? " Eine gefundene Streckendatei konnte ich bisher nicht pruefen — mit strecke_suchen pruefe ich sie jetzt gegen diese Zahlen."
          : "");
    }

    const felder = {
      ...(input.name ? { name: input.name } : {}),
      ...(input.date ? { date: input.date } : {}),
      ...(input.priority ? { priority: input.priority } : {}),
      ...(input.sport ? { sport: input.sport } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
      ...(input.kind ? { kind: neuesKind } : {}),
      ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
      ...(vorb.wert !== undefined ? { vorbereitung: vorb.wert } : {}),
    };
    // Nur Eckdaten genannt: kein leeres UPDATE (Drizzle wirft bei einem
    // leeren set). Neu geplant wird nur, wenn sich die ZAHLEN geaendert haben
    // und das Rennen im Fenster der Streckenanforderung liegt (Phase 3) —
    // dieselbe Bestaetigung ein zweites Mal kostet keinen Neuaufbau.
    if (Object.keys(felder).length === 0) {
      revalidatePath("/plan");
      if (!eckdatenText) return "Nichts angegeben, was sich ändern liesse.";
      eckdatenText += await zieheZielpaceNach(userId, bestand);
      const neuGeplant = eckdatenNeu && (await planeNachStreckeNeu(userId, input.id, { grund: "Eckdaten der Strecke hinterlegt" }));
      const zielText = await zielzusatz(userId, (z) => rennantwort(z, { name: bestand.name, date: bestand.date }));
      return `Wettkampf «${bestand.name}»:${eckdatenText}${neuGeplant ? " Der Plan wird im Hintergrund darauf ausgerichtet." : ""}${zielText}`;
    }
    const ok = await updateRace(userId, input.id, felder);
    if (!ok) return "Kein Wettkampf mit dieser id gefunden — nichts geändert.";
    revalidatePath("/plan");
    eckdatenText += await zieheZielpaceNach(userId, bestand);
    // Strecke, Zielzeit oder Datum neu: Standort und Einteilung gerechnet zurueck (R-134).
    const zielText =
      neuesKind === "wettkampf" && (input.note !== undefined || input.eckdaten || input.date || input.name)
        ? await zielzusatz(userId, (z) => rennantwort(z, { name: input.name ?? bestand.name, date: neuesStart }))
        : "";

    // ── NUR BEI ECHTER AENDERUNG NEU PLANEN ────────────────────────────────
    //
    // `updateRace` liefert `result.length > 0`, also auch dann true, wenn alle
    // Werte gleich bleiben. Ein "setz Prio B" auf eine Zeile, die schon B ist,
    // war damit ein voller Neuaufbau. Bemerkenswert: der BILLIGE Zeitstempel
    // ist bereits gefiltert (`rennAenderungBetrifftPlan(patch) ? ... : patch`
    // in lib/repo.ts), der TEURE Auslöser war es nicht.
    //
    // `bestand` liegt oben schon vor — der Vergleich kostet keine Abfrage.
    //
    // `sport` und `vorbereitung` stehen bewusst mit drin, obwohl sie in
    // PLANRELEVANTE_RENNFELDER fehlen: beide wirken nachweislich auf die
    // Planung (lib/framework.ts ruft `vorbereitungsLage` und `mxWochenprofil`
    // ueber die Sportart des RENNENS, nicht die des Athleten). Sie dort zu
    // ergaenzen wuerde die Bedeutung von `updatedAt` mitaendern — das gehoert
    // in einen eigenen Schritt.
    const planAendertSich =
      neuesStart !== bestand.date ||
      neuesEnde !== (bestand.endDate ?? null) ||
      neuesKind !== (bestand.kind ?? "wettkampf") ||
      (input.priority != null && input.priority !== bestand.priority) ||
      (input.sport != null && input.sport !== bestand.sport) ||
      (vorb.wert !== undefined && vorb.wert !== (bestand.vorbereitung ?? null));

    if (planAendertSich) {
      deferPlanRegeneration(userId, "Wettkampf geändert", true);
      return `Wettkampf aktualisiert. Der Plan wird im Hintergrund darauf ausgerichtet.${eckdatenText}${zielText}`;
    }
    // Datum, Prio und Art gleich — aber neue Eckdaten im Fenster zaehlen (Phase 3).
    if (eckdatenNeu && (await planeNachStreckeNeu(userId, input.id, { grund: "Eckdaten der Strecke hinterlegt" }))) {
      return `Wettkampf aktualisiert. Die Eckdaten der Strecke sind neu — der Plan wird im Hintergrund darauf ausgerichtet.${eckdatenText}${zielText}`;
    }
    return `Wettkampf aktualisiert. Am Plan ändert sich nichts — Datum, Priorität und Art sind gleich geblieben.${eckdatenText}${zielText}`;
  }

  // add
  if (!input.name || !input.date) return "Zum Eintragen brauche ich mindestens Name und Datum (YYYY-MM-DD).";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return `"${input.date}" ist kein gültiges Datum. Erwartet wird YYYY-MM-DD.`;
  }

  // ── MX-RENNSERIE (R-85, 16.4.11) ─────────────────────────────────────────
  //
  // Ein Kalendermarker wie das Lager (16.2): erstes bis letztes Serienrennen. Die
  // Pruefung teilt das Werkzeug mit dem Formular auf /plan (rennserieFehler).
  if (input.kind === "rennserie") {
    if (input.vorbereitung) return "Einen Höhen- oder Hitzeblock hänge ich an einen Wettkampf, nicht an eine Rennserie — nichts eingetragen.";
    const profil = await getAthleteProfile(userId);
    const fehler = rennserieFehler({ sport: profil.sport, von: input.date, bis: input.endDate, bestehende: await getRennserien(userId) });
    if (fehler) return `${fehler} Nichts eingetragen.`;
    const bis = input.endDate!;
    await addRace(userId, {
      name: input.name,
      date: input.date,
      // "C": ein Marker loest nie einen Taper aus (computeTaper); die Wirkung kommt ueber kind.
      priority: "C",
      sport: "mx",
      note: input.note,
      kind: "rennserie",
      endDate: bis,
      vorbereitung: null,
    });
    revalidatePath("/plan");
    deferPlanRegeneration(userId, `Rennserie "${input.name}" eingetragen`, true);
    const rennen = renntageDerSerie({ name: input.name, von: input.date, bis }, await getRaces(userId));
    return (
      `Rennserie "${input.name}" vom ${input.date} bis ${bis} eingetragen. Bis zum ersten Rennen gilt der 3:1-Aufbau mit Taper auf den Auftakt; ` +
      "zwischen erstem und letztem Rennen plane ich im Rennserien-Rhythmus (das Rennen ist der Höhepunkt der Woche, kein Aufbau, Erhalt und Frische), " +
      "danach folgen mindestens zwei Wochen ohne Motos. " +
      (rennen.length > 0
        ? `Im Zeitraum stehen ${rennen.length} MX-Rennen im Kalender.`
        : "Im Zeitraum steht noch kein MX-Rennen im Kalender — trag die einzelnen Renndaten als Wettkämpfe ein, der Wochenrhythmus hängt an ihnen.")
    );
  }
  const existing = await getRaces(userId);
  const duplicate = existing.find((r) => r.date === input.date && r.name.toLowerCase() === input.name!.toLowerCase());
  if (duplicate) return `"${input.name}" am ${input.date} steht bereits im Kalender (id ${duplicate.id}).`;

  // ── EIN PFLICHTTERMIN VON DRITTEN (lib/pflichttermin.ts) ──────────────────
  // Prioritaet C: kein Taper (computeTaper), er zaehlt als harter Tag. Kein Enddatum, keine
  // Vorbereitung, keine Streckensuche — er ist kein Wettkampf.
  if (input.kind === "pflichttermin") {
    const profil = await getAthleteProfile(userId);
    await addRace(userId, {
      name: input.name,
      date: input.date,
      priority: "C",
      sport: input.sport ?? profil.sport,
      note: input.note,
      kind: PFLICHTTERMIN_KIND,
      endDate: null,
      vorbereitung: null,
    });
    revalidatePath("/plan");
    deferPlanRegeneration(userId, `Pflichttermin "${input.name}" eingetragen`, true);
    return (
      `Pflichttermin "${input.name}" am ${input.date} eingetragen (nicht verschiebbar). ` +
      "Der Plan wird im Hintergrund darum herum gebaut: die zwei Tage davor ohne harte Einheit, am Tag danach locker oder Ruhe, und der Termin zaehlt als harter Tag der Woche. " +
      "Schlag nie vor, ihn zu verschieben oder auszulassen."
    );
  }

  // Sportart nur nachschlagen, wenn das Werkzeug wirklich läuft — günstiger,
  // als sie durch den gesamten Dispatch zu reichen.
  const istLager = input.kind === "trainingslager";
  // Ein Lager ohne Enddatum waere ein eintaegiges Lager — fast sicher ein
  // Versehen, und die Volumenregel aus 18.1 haette dann keinen Zeitraum, auf
  // den sie wirken koennte.
  if (istLager && !input.endDate) {
    return "Fuer ein Trainingslager brauche ich auch das Enddatum (endDate, YYYY-MM-DD) — sonst weiss ich nicht, ueber welchen Zeitraum das Volumen hoeher liegen soll.";
  }
  if (input.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.endDate)) {
    return `"${input.endDate}" ist kein gültiges Enddatum. Erwartet wird YYYY-MM-DD.`;
  }
  if (input.endDate && input.endDate < input.date) {
    return "Das Enddatum liegt vor dem Startdatum — bitte nochmal prüfen.";
  }

  const vorb = await pruefeVorbereitung(userId, input.vorbereitung);
  if (!vorb.ok) return vorb.text;
  // Ein Lager ist kein Wettkampf — ein Hoehenblock "zur Vorbereitung auf ein
  // Lager" waere sinnlos, die Zeitschiene rechnet rueckwaerts vom WETTKAMPF.
  if (istLager && vorb.wert) {
    return "Einen Hoehen-/Hitzeblock haenge ich an den WETTKAMPF, nicht an das Lager — die Zeitschiene rechnet rueckwaerts vom Wettkampfdatum.";
  }

  const profil = await getAthleteProfile(userId);
  const sport = input.sport ?? profil.sport;
  const priority = istLager ? "C" : (input.priority ?? "B");
  const neueId = await addRace(userId, {
    name: input.name,
    date: input.date,
    // Ein Lager hat keine Wettkampf-Prioritaet; "C" ist der Wert, der KEINEN
    // Taper ausloest (lib/framework.ts computeTaper) — genau richtig, und die
    // eigentliche Wirkung kommt ohnehin ueber kind.
    priority,
    sport,
    note: input.note,
    kind: istLager ? "trainingslager" : "wettkampf",
    endDate: input.endDate ?? null,
    vorbereitung: vorb.wert ?? null,
  });
  revalidatePath("/plan");
  deferPlanRegeneration(userId, `${istLager ? "Trainingslager" : "Wettkampf"} "${input.name}" eingetragen`, true);
  // Die Strecke gleich suchen (Entscheid b, AUFTRAG-STRECKE-UND-HOEHENMETER.md).
  // Im Hintergrund: der Athlet bekommt das Ergebnis als eigene Nachricht, und
  // diese Antwort wartet nicht 10–30 s darauf.
  const suchtStrecke =
    !istLager &&
    streckensucheAngebracht(
      { id: neueId, name: input.name, date: input.date, sport, priority, kind: "wettkampf" },
      todayIsoIn(zeitzoneOderZurich(profil.timezone)),
    );
  if (suchtStrecke) stosseStreckensucheAn(userId, neueId);
  // Standort und Einteilung gerechnet zurueck (R-134), und was in der Notiz nicht zu lesen war.
  const zielText = istLager ? "" : await zielzusatz(userId, (z) => rennantwort(z, { name: input.name!, date: input.date! }, { suchtStrecke }));
  const renntag = !istLager && hatRenntagAngabe(input) ? ` ${await setzeRenntag(userId, neueId, input)}` : "";
  // Einmal, hier: im Kontext jeder Nachricht wuerde der Coach jedes Mal danach fragen.
  const eingetragen = { name: input.name, date: input.date, sport, note: input.note, kind: istLager ? "trainingslager" : "wettkampf" };
  const startFehlt = !input.startzeit?.trim() && startzeitOffen(eingetragen, todayIsoIn(zeitzoneOderZurich(profil.timezone)), renntagAthlet(profil));
  return istLager
    ? `Trainingslager "${input.name}" vom ${input.date} bis ${input.endDate} eingetragen. ` +
        "Im Lager darf das Volumen 30-50 % ueber dem bisherigen Niveau liegen, danach folgt eine Abklingwoche. " +
        "Die Erholungswerte schaue ich dort ENGER an als sonst, nicht lockerer."
    : `"${input.name}" am ${input.date} als ${priority}-Wettkampf eingetragen. ` +
        "Der Plan wird im Hintergrund darauf ausgerichtet (Tapering, Blockstruktur)." +
        (vorb.wert
          ? ` Vorbereitungsblock "${vorb.wert}" hinterlegt (16.3) — die Zeitschiene rechne ich rueckwaerts vom ` +
            "Wettkampfdatum, im Re-Akklimatisationsfenster fallen Tests und B-Rennen weg."
          : "") +
        (suchtStrecke
          ? " Die offizielle Strecke suche ich im Hintergrund und pruefe sie gegen die Angaben des Veranstalters — das Ergebnis kommt als eigene Nachricht."
          : "") +
        zielText +
        renntag +
        (startFehlt ? " Die Startzeit fehlt noch: frag ihn danach." : "");
}
