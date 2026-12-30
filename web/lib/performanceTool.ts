// Gibt dem Coach ein Werkzeug, die Leistungsschwellen des Athleten
// (FTP, LTHR pro Sportart, Schwellenpace — siehe /analytics "Performance
// thresholds") direkt anzupassen, wenn er aus den Daten oder dem Gespräch
// erkennt, dass sich die Form verändert hat (z.B. steigende Fitness/CTL bei
// gleichbleibendem Puls, ein neuer Schwellentest, spürbar leichteres
// Tempo). Analog zu lib/planTool.ts (update_training_plan) — von
// app/api/coach/route.ts und lib/chatbot.ts gemeinsam genutzt.

import type Anthropic from "@anthropic-ai/sdk";
import type { Geraet, PerformanceSettings, Pulsmessung, SchwelleOffen, ZoneCeilings } from "@/db/schema";
import { addMemoryEntry, aendereLeistungsschwellen, getActivities, getAthleteProfile, getCoachMessages, hatLaufMitLeistung } from "./repo";
import {
  SCHWELLEN_GRENZEN,
  schwelleIstPlausibel,
  type SchwellenFeld,
  schwelleAusTest,
  TEST_PROTOKOLLE,
  type TestProtokoll,
  paceAusText,
  protokollWechselAus,
  protokollWiderspruch,
} from "./thresholds";
// Die Rueckmeldung nennt die Pace so, wie der Coach sie dem Athleten sagt —
// "Schwellenpace → 4.53min/km" waere genau die Schreibweise, die den Fehler
// erzeugt hat.
import { formatPace } from "./analyticsShaping";
import { testVerlaufNeu } from "./fortschrittspfad";
import { antwortAufTest } from "./ziellage";
import { zielzusatz } from "./ziellageLaden";
import { geraetText, MESSGROESSEN, mitGeraet, VERSATZ_MAX_PROZENT } from "./messbar";
import { pulsmessungZeile } from "./pulsPruefung";
import { FELD_NAME, ohneOffene, offeneSchwellen, pruefeNeueSchwelle, schwellenText } from "./schwellenPruefung";
import { zurichDayKey } from "./time";

/** Sportarten, in denen ein Laufleistungsmesser (Stryd) ohne Beleg plausibel ist — Riegel unten. */
const LAUF_MIT_STRYD = new Set(["laufsport", "triathlon", "hyrox"]);

export const PERFORMANCE_TOOL: Anthropic.Tool = {
  name: "update_performance_settings",
  description:
    "Leistungsschwellen aendern: FTP, LTHR, Schwellenpuls, Schwellenpace, Stryd-CP, Watt-Praeferenz fuer die Uhr.",
  input_schema: {
    type: "object",
    properties: {
      testProtokoll: {
        type: "string",
        enum: ["rampentest", "rampentest_letzte_minute", "laktat_stufentest", "30min_lauf_letzte20", "20min_rad", "20min_lauf", "unbekannt"],
        description:
          "Wie der Wert zustande kam. Melde den ROHWERT aus dem Test und das Protokoll — die Umrechnung auf die Schwelle passiert hier (Framework 3.2: 20-min-Test Rad 95 %, Lauf Tempo durch 0.95 und Puls 98 %; Laktattest und 30-min-Test mit Auswertung der letzten 20 Minuten brauchen keinen Faktor). Rechne NICHT selbst um, sonst wird der Faktor zweimal angewandt. Weisst du das Protokoll nicht, frag danach, bevor du speicherst. " +
          "Rampentest: meldet der Athlet die Leistung der letzten ganz gefahrenen Minute (1-Min-Stufen), nimm rampentest_letzte_minute — gespeichert werden 75 % davon. Nennt er die FTP, die die Plattform (Zwift o. ae.) schon ausgerechnet hat, nimm rampentest. " +
          "Pro Athlet dasselbe Protokoll wie beim letzten Test (steht bei den Leistungsschwellen); ein Wechsel wird gekennzeichnet.",
      },
      ftpWatts: { type: "number", description: "FTP in Watt fuers RAD — jeder Rad-Leistungstest gehoert hierher. ROHWERT aus dem Test, siehe testProtokoll." },
      lthrRide: { type: "number", description: "Neuer Schwellenpuls Rad (bpm), nur falls sich das ändert." },
      lthrRun: { type: "number", description: "Neuer Schwellenpuls Lauf (bpm), nur falls sich das ändert." },
      strydCpWatts: {
        type: "number",
        description:
          "NUR LAUFEN: Critical Power eines Laufleistungsmessers (Stryd o. ä.), nur falls sich das ändert. Nie eine Rad-FTP — die gehoert in ftpWatts. Ein Rad-Protokoll (20min_rad) wird hier abgelehnt; ohne Lauf-Protokoll nur, wenn der Athlet laeuft oder ein Lauf mit Watt aufgezeichnet ist.",
      },
      // ALS TEXT "m:ss", nicht als Zahl: eine Dezimalzahl ist hier mehrdeutig
      // (4.32 = 4:19 oder 4:32?) und hat am 19.09.2026 eine um 13 s/km zu
      // schnelle Schwelle erzeugt. Siehe paceAusText in lib/thresholds.ts.
      thresholdPaceMinPerKm: {
        type: "string",
        description:
          'Neue Schwellenpace Lauf als "m:ss" pro Kilometer, z.B. "4:32" — ROHWERT aus dem Test, siehe testProtokoll. Keine Dezimalzahl und keine Sekunden.',
      },
      preferPowerTargets: {
        type: "boolean",
        description: "Uhr-Workouts nach Watt statt Puls/Pace planen, wo eine Watt-Schwelle bekannt ist. Auf direkten Wunsch des Athleten änderbar, kein Testbeleg nötig.",
      },
      hyroxDivision: {
        type: "string",
        enum: ["open", "pro"],
        description: "Hyrox-Division (16.5.4) — bestimmt die Renngewichte im Kontext. Auf Angabe des Athleten setzen.",
      },
      // Eigene Zonen-Obergrenzen. Sie ueberstimmen die aus %LTHR abgeleiteten
      // und entscheiden damit, welche Einheit als locker gilt — waren aber
      // ausschliesslich ueber das Formular auf /analytics aenderbar. "Meine
      // Zone 2 geht bis 155, nicht bis 148" konnte der Coach nicht umsetzen.
      customZones: {
        type: "object",
        description:
          "Eigene Zonen-Obergrenzen in bpm; sie ueberstimmen die aus dem Schwellenpuls abgeleiteten. Nur die genannten Werte werden geaendert.",
        properties: {
          ride: {
            type: "object",
            properties: {
              z1Max: { type: "number" },
              z2Max: { type: "number" },
              z3Max: { type: "number" },
              z4Max: { type: "number" },
            },
            additionalProperties: false,
          },
          run: {
            type: "object",
            properties: {
              z1Max: { type: "number" },
              z2Max: { type: "number" },
              z3Max: { type: "number" },
              z4Max: { type: "number" },
            },
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
      // Seit dem 17.11.2026 (lib/schwellenWiderspruch.ts): der Hinweis «Schwellen pruefen»
      // kaeme sonst immer wieder, auch nachdem der Athlet «stehen lassen» gesagt hat.
      schwelleBestaetigt: {
        type: "array",
        items: { type: "string", enum: ["thresholdPaceMinPerKm", "lthrRun", "lthrRide", "ftpWatts", "strydCpWatts"] },
        description:
          "Nur auf seine Aussage: Felder, deren Wert der Athlet nach dem Hinweis «Schwellen pruefen» oder «Schwellen offen» ausdruecklich behalten will. Dann kommt der Hinweis nicht wieder, bis sich der Wert aendert.",
      },
      // R-126, 23.12.2026: ein neuer Wert, der nicht zum Vorwert passt, wartet auf seine Antwort.
      neuerWertBestaetigt: {
        type: "array",
        items: { type: "string", enum: ["ftpWatts", "lthrRide", "lthrRun", "strydCpWatts", "thresholdPaceMinPerKm"] },
        description:
          "Nur nach deiner Rueckfrage und seiner Antwort: Felder aus «Schwellen offen», deren NEUEN Wert der Athlet bestaetigt hat. Den Wert nicht noch einmal mitschicken, er ist gemerkt.",
      },
      // R-125, 23.12.2026: «die Rolle zeigt weniger» ist ein Versatz dieses Geraets, keine neue FTP.
      geraet: {
        type: "object",
        description:
          "Auf seine Aussage: was ein Geraet zeigt. Sagt er, ein Geraet zeige weniger oder mehr als sein Leistungsmesser ('auf der Rolle 20 Watt weniger'), gehoert das HIERHIN als versatzProzent, NIE als neue ftpWatts. Sagt er, er sehe keine Watt oder kein Tempo ('ich habe keinen Leistungsmesser'), setz misst ohne diese Groesse. Sagt er, sein Geraet zeige ihm die Tritt- oder Schrittfrequenz, setz misst: ['kadenz'] (was schon festgehalten ist, bleibt): erst dann steht im Plan eine Zahl dazu.",
        properties: {
          sport: { type: "string", enum: ["rad", "lauf"] },
          name: { type: "string", description: "Wie er das Geraet nennt, kurz (z.B. 'Rolle', 'Spinningbike')." },
          ort: { type: "string", enum: ["drinnen", "draussen"] },
          misst: {
            type: "array",
            items: { type: "string", enum: ["watt", "tempo", "puls_brustgurt", "puls_handgelenk", "kadenz", "nichts"] },
            description: "ALLES, was er an diesem Geraet sieht.",
          },
          versatzProzent: {
            type: "number",
            description: "Wie viel Prozent das Geraet weniger (negativ) oder mehr (positiv) zeigt als sein Leistungsmesser. Zeigt es bei gleicher Anstrengung 230 statt 250 W, sind das -8. 0 loescht den Versatz.",
          },
        },
        required: ["sport"],
        additionalProperties: false,
      },
      // R-130, 25.12.2026: aus einem ungeprueften Puls gibt es weder Oekonomie noch «zu hart» (lib/pulsPruefung.ts).
      pulsmessung: {
        type: "object",
        description:
          "Auf seine Aussage: womit er beim Sport den Puls misst. Gehoert HIERHIN und nie in geraet. Traegt er immer einen Brustgurt, zaehlen auch Einheiten, die keinen Sensor nennen.",
        properties: {
          sport: { type: "string", enum: ["lauf", "rad", "beide"] },
          womit: { type: "string", enum: ["brustgurt", "handgelenk"] },
          seit: { type: "string", description: "JJJJ-MM-TT, nur wenn der Gurt neu ist: ab dann zaehlt er." },
        },
        required: ["sport", "womit"],
        additionalProperties: false,
      },
      reasoning: {
        type: "string",
        description: "Konkrete Begründung (welcher Test, welcher Trend, welche Aussage) — KURZ, 1-2 Sätze. Wird als Gedächtnis-Eintrag gespeichert, sobald ein Wert übernommen wurde (ohne übernommenen Wert kein Eintrag), und bei Überlänge gekürzt.",
      },
    },
    required: ["reasoning"],
  },
};

export type PerformanceToolInput = {
  testProtokoll?: TestProtokoll;
  ftpWatts?: number;
  lthrRide?: number;
  lthrRun?: number;
  strydCpWatts?: number;
  /** Als "m:ss" (siehe PERFORMANCE_TOOL). Eine Zahl wird abgelehnt. */
  thresholdPaceMinPerKm?: string | number;
  preferPowerTargets?: boolean;
  hyroxDivision?: "open" | "pro";
  customZones?: { ride?: ZoneCeilings; run?: ZoneCeilings };
  schwelleBestaetigt?: string[];
  neuerWertBestaetigt?: string[];
  geraet?: { sport?: string; name?: string; ort?: string; misst?: string[]; versatzProzent?: number };
  pulsmessung?: { sport?: string; womit?: string; seit?: string };
  reasoning?: string;
};

/** Die Angabe zur Pulsmessung, geprueft; null ohne brauchbare Angabe. */
function lesePulsmessung(p: PerformanceToolInput["pulsmessung"]): NonNullable<PerformanceSettings["pulsmessung"]> | null {
  if (p?.womit !== "brustgurt" && p?.womit !== "handgelenk") return null;
  const seit = p.womit === "brustgurt" && /^\d{4}-\d{2}-\d{2}$/.test(p.seit ?? "") ? { seit: p.seit } : {};
  const angabe: Pulsmessung = { womit: p.womit, ...seit };
  return p.sport === "beide" ? { lauf: angabe, rad: angabe } : p.sport === "lauf" ? { lauf: angabe } : p.sport === "rad" ? { rad: angabe } : null;
}

/** Die Angabe zum Geraet, geprueft: nur bekannte Werte, sonst ein Grund fuer den Coach. */
function leseGeraet(g: NonNullable<PerformanceToolInput["geraet"]>): { geraet: Geraet } | { fehler: string } {
  if (g.sport !== "rad" && g.sport !== "lauf") return { fehler: "geraet braucht sport 'rad' oder 'lauf'" };
  const name = typeof g.name === "string" ? g.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  const misst = Array.isArray(g.misst) ? MESSGROESSEN.filter((m) => g.misst!.includes(m)) : [];
  const v = g.versatzProzent;
  if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > VERSATZ_MAX_PROZENT)) {
    return { fehler: `versatzProzent ${v} ist kein Versatz (hoechstens ±${VERSATZ_MAX_PROZENT} %) — frag nach beiden Zahlen bei gleicher Anstrengung` };
  }
  if (misst.length === 0 && v === undefined) return { fehler: "geraet braucht misst oder versatzProzent" };
  return {
    geraet: {
      sport: g.sport,
      ...(name ? { name } : {}),
      ...(g.ort === "drinnen" || g.ort === "draussen" ? { ort: g.ort } : {}),
      ...(misst.length > 0 ? { misst } : {}),
      ...(v !== undefined ? { versatzProzent: Math.round(v * 10) / 10 } : {}),
      seit: zurichDayKey(new Date()),
    },
  };
}

const BESTAETIGBAR = ["thresholdPaceMinPerKm", "lthrRun", "lthrRide", "ftpWatts", "strydCpWatts"] as const;
const SCHWELLEN_FELDER = ["ftpWatts", "lthrRide", "lthrRun", "strydCpWatts", "thresholdPaceMinPerKm"] as const satisfies readonly SchwellenFeld[];
const AENDERUNG_TEXT: Record<SchwellenFeld, (v: number) => string> = {
  ftpWatts: (v) => `FTP → ${v}W`,
  lthrRide: (v) => `LTHR Rad → ${v}bpm`,
  lthrRun: (v) => `LTHR Lauf → ${v}bpm`,
  strydCpWatts: (v) => `Stryd CP → ${v}W`,
  thresholdPaceMinPerKm: (v) => `Schwellenpace → ${formatPace(v)}`,
};

/** Wann der Athlet zuletzt geschrieben hat — eine Rueckfrage kann er nur danach beantworten. */
async function letzteAthletenNachricht(userId: string): Promise<number> {
  const verlauf = await getCoachMessages(userId, 14, 200).catch(() => []);
  return verlauf.reduce((m, n) => (n.role === "user" ? Math.max(m, new Date(n.createdAt).getTime()) : m), 0);
}

// Merged nur die mitgegebenen Felder in die bestehenden Einstellungen — kein
// Tool-Aufruf überschreibt versehentlich Felder, die er gar nicht meinte.
// customZones werden dabei eine Ebene tiefer gemergt (siehe unten).
export async function executePerformanceTool(userId: string, input: PerformanceToolInput): Promise<string> {
  // Der Gedaechtnis-Eintrag kommt erst NACH dem Speichern (unten) und nur,
  // wenn etwas gespeichert wurde. Vorher stand er hier am Anfang: auch ein
  // komplett abgelehnter Aufruf hinterliess "Anpassung der
  // Leistungsschwellen: … 212 W", und der Coach las das danach als Tatsache
  // im Kontext, waehrend die Einstellungen etwas anderes sagten.
  const reasoning = input.reasoning?.trim();

  const changed: string[] = [];
  const abgelehnt: string[] = [];
  // Testprotokoll und Feld passen nicht zusammen (protokollWiderspruch) —
  // eigene Liste, weil der Grund ein anderer ist als "unplausibel".
  const widersprueche: string[] = [];
  // Welche Felder NICHT uebernommen wurden, egal warum — fuer den
  // Gedaechtnis-Eintrag, damit er nichts behauptet, was nicht gilt.
  const nichtUebernommen: string[] = [];
  const patch: Partial<PerformanceSettings> = {};

  // ── UNSINN WIRD ABGELEHNT UND GEMELDET, NICHT GESPEICHERT ───────────────
  //
  // Dieser Weg und das Formular auf /analytics waren die zwei von vier
  // Schreibwegen OHNE Pruefung — ausgerechnet die zwei, an denen ein Mensch
  // oder das Modell eine Zahl setzt. In Produktion stand deswegen 50 min/km
  // als Laufschwelle. Ein abgelehnter Wert wird dem Coach zurueckgemeldet:
  // still zu verwerfen waere schlimmer als der falsche Wert selbst, weil er
  // dem Athleten dann bestaetigt, etwas geaendert zu haben, was nicht gilt.
  // ── ERST UMRECHNEN, DANN PRUEFEN (Framework 3.2) ──────────────────────
  //
  // Der Athlet meldet die ROHZAHL seines Tests. Wer daraus die Schwelle
  // macht, muss den Faktor anwenden — bisher tat es niemand, weder Code noch
  // Prompt: "260 Watt im 20-Minuten-Test" wurde als FTP 260 gespeichert statt
  // 247. Die Plausibilitaetsgrenze faengt das nicht, beide Werte liegen
  // mitten im Band 40-700.
  //
  // Die Umrechnung steht VOR der Pruefung: geprueft gehoert der Wert, der
  // tatsaechlich gespeichert wird.
  const umgerechnet: Partial<Record<SchwellenFeld, string>> = {};
  const setzeZahl = (feld: SchwellenFeld, roh: number | undefined) => {
    if (roh == null) return;
    // ZUERST: misst das Protokoll ueberhaupt diese Sportart? Ein Rad-Test im
    // Lauf-Feld (Vorfall 15.10.2026) wird gar nicht erst umgerechnet.
    const widerspruch = protokollWiderspruch(feld, input.testProtokoll);
    if (widerspruch) {
      widersprueche.push(widerspruch);
      nichtUebernommen.push(feld);
      return;
    }
    const k = schwelleAusTest(feld, roh, input.testProtokoll);
    if (!schwelleIstPlausibel(feld, k.wert)) {
      const [min, max] = SCHWELLEN_GRENZEN[feld];
      abgelehnt.push(`${feld}=${k.wert} (erlaubt ${min}–${max})`);
      nichtUebernommen.push(feld);
      return;
    }
    patch[feld] = k.wert;
    // Eine STILLE Korrektur waere schlimmer als gar keine: der Athlet meldet
    // 260 und sieht 247, ohne zu wissen warum. Der Coach bekommt den
    // Rechenweg zurueck und kann ihn nennen.
    if (k.faktor !== 1) {
      const rohText = feld === "thresholdPaceMinPerKm" ? `${formatPace(roh)} roh ÷` : `${roh} roh ×`;
      umgerechnet[feld] = `${feld}: ${rohText} ${k.faktor} (${k.label}) → ${feld === "thresholdPaceMinPerKm" ? formatPace(k.wert) : k.wert}`;
    }
  };

  // ── STRYD-CP OHNE LAUF-PROTOKOLL: NUR, WENN DER ATHLET LAEUFT ────────────
  //
  // protokollWiderspruch faengt den Vorfall nur, wenn das Modell das
  // Rad-Protokoll mitschickt. Derselbe Fehler mit "rampentest" (ein
  // Zwift-Rampentest) oder ganz ohne Protokoll ginge sonst weiter durch —
  // und machte einen Radfahrer zum Laeufer mit Laufleistungsmesser.
  // Zugelassen wird sie, wenn der Athlet laut Profil laeuft (Haupt- oder
  // Zweitsportart Laufsport, Triathlon oder Hyrox — dann ist ein Stryd
  // plausibel, auch vor dem ersten Lauf damit) oder ein Lauf mit Watt
  // aufgezeichnet ist. Bei einem Laeufer prueft das also NICHT, ob er
  // wirklich einen Stryd hat; es schliesst die Klasse aus dem Vorfall (ein
  // Nicht-Laeufer wird zum Laeufer mit Laufleistungsmesser). Sonst nachfragen;
  // eintragen kann der Athlet den Wert auf /analytics jederzeit selbst.
  let strydCpWatts = input.strydCpWatts;
  let strydOhneBeleg = false;
  if (strydCpWatts != null && (input.testProtokoll ? TEST_PROTOKOLLE[input.testProtokoll]?.sport : null) == null) {
    const profil = await getAthleteProfile(userId);
    // Bewusst eine eigene, enge Liste statt hauptSportBucket: der zeigt seit dem
    // 25.10.2026 auch Fussball und Langlauf aufs Laufen (Reihenfolge der
    // Daten). Fuer diesen Riegel waere das eine stille Aufweichung — ein
    // Stryd ist dort nicht plausibel genug, um ohne Lauf mit Watt durchzugehen.
    const laeuft = [profil.sport, ...(profil.secondarySports ?? [])].some((sp) => LAUF_MIT_STRYD.has(sp));
    if (!laeuft && !(await hatLaufMitLeistung(userId))) {
      strydOhneBeleg = true;
      nichtUebernommen.push("strydCpWatts");
      strydCpWatts = undefined;
    }
  }

  setzeZahl("ftpWatts", input.ftpWatts);
  setzeZahl("lthrRide", input.lthrRide);
  setzeZahl("lthrRun", input.lthrRun);
  setzeZahl("strydCpWatts", strydCpWatts);
  if (input.thresholdPaceMinPerKm != null) {
    const gelesen = paceAusText(input.thresholdPaceMinPerKm);
    if (!gelesen.ok) {
      abgelehnt.push(`thresholdPaceMinPerKm: ${gelesen.grund}`);
      nichtUebernommen.push("thresholdPaceMinPerKm");
    }
    // Der Testfaktor (20-min-Lauf: Tempo durch 0.95) greift danach wie bei jedem anderen
    // Feld — gemeldet wird der ROHWERT aus dem Test, gespeichert die Schwelle.
    else setzeZahl("thresholdPaceMinPerKm", gelesen.minProKm);
  }
  // Das Protokoll gehoert zum Wert, den es ergab (Fynns Delta vom 14.11.2026: pro Athlet dasselbe
  // Protokoll beibehalten, einen Wechsel kennzeichnen). Ohne Protokoll bleibt kein Eintrag: der
  // alte traegt den alten Wert und gilt damit nicht mehr (protokollDerSchwelle).
  const protokoll = input.testProtokoll && input.testProtokoll !== "unbekannt" ? input.testProtokoll : null;
  if (protokoll && typeof patch.ftpWatts === "number") patch.ftpProtokoll = { protokoll, wert: patch.ftpWatts };
  if (protokoll && typeof patch.thresholdPaceMinPerKm === "number") {
    patch.paceProtokoll = { protokoll, wert: patch.thresholdPaceMinPerKm, faktor: TEST_PROTOKOLLE[protokoll].faktor };
  }
  const protokollWechsel: string[] = [];
  if (input.customZones) {
    const zonenText = (sport: string, z: Record<string, number | undefined>) =>
      Object.entries(z)
        .filter(([, v]) => v != null)
        .map(([k, v]) => `${sport} ${k.replace("Max", "")} bis ${v}`);
    const z = [
      ...zonenText("Rad", input.customZones.ride ?? {}),
      ...zonenText("Lauf", input.customZones.run ?? {}),
    ];
    if (z.length > 0) changed.push(`Eigene Zonen: ${z.join(", ")}`);
  }
  if (input.preferPowerTargets != null) {
    patch.preferPowerTargets = input.preferPowerTargets;
    changed.push(`Watt-Ziele auf der Uhr bevorzugen → ${input.preferPowerTargets ? "ja" : "nein"}`);
  }
  if (input.hyroxDivision === "open" || input.hyroxDivision === "pro") {
    patch.hyroxDivision = input.hyroxDivision;
    changed.push(`Hyrox-Division → ${input.hyroxDivision}`);
  }
  const bestaetigt = (Array.isArray(input.schwelleBestaetigt) ? input.schwelleBestaetigt : []).filter((f): f is (typeof BESTAETIGBAR)[number] =>
    (BESTAETIGBAR as readonly string[]).includes(f),
  );
  if (bestaetigt.length > 0) changed.push(`Bestaetigt, der Hinweis «Schwellen pruefen» kommt nicht wieder, bis sich der Wert aendert: ${bestaetigt.join(", ")}`);

  // Das Geraet zeigt weniger: sein Versatz aendert sich, seine Schwelle bleibt. Kommt im selben Aufruf
  // eine neue Rad-FTP ohne Testprotokoll mit, ist sie genau diese Verwechslung und gilt nicht.
  let geraet: Geraet | null = null;
  const geraetAbgelehnt: string[] = [];
  if (input.geraet && typeof input.geraet === "object") {
    const g = leseGeraet(input.geraet);
    if ("fehler" in g) geraetAbgelehnt.push(g.fehler);
    else {
      geraet = g.geraet;
      changed.push(`Gerät: ${geraetText(geraet)}`);
      if (geraet.sport === "rad" && geraet.versatzProzent !== undefined && patch.ftpWatts != null && !patch.ftpProtokoll) {
        geraetAbgelehnt.push(`ftpWatts=${patch.ftpWatts} — der Versatz des Geraets aendert die FTP des Athleten nicht`);
        delete patch.ftpWatts;
      }
    }
  }
  const pulsmessung = lesePulsmessung(input.pulsmessung);
  if (pulsmessung) changed.push(`Pulsmessung: ${pulsmessungZeile({ pulsmessung })}`);
  // Wird IMMER angehaengt, wenn etwas abgelehnt wurde — auch wenn daneben
  // etwas gespeichert werden konnte. Der Coach soll den Athleten fragen statt
  // die Zahl zu raten; genau eine geratene Zahl hat den Fehler erzeugt.
  const ablehnung =
    (abgelehnt.length > 0
      ? ` NICHT uebernommen, weil ausserhalb des physiologisch Moeglichen: ${abgelehnt.join("; ")}. Sag dem Athleten, welcher Wert nicht gespeichert wurde, und frag nach dem richtigen — nicht schaetzen.`
      : "") + (geraetAbgelehnt.length > 0 ? ` NICHT uebernommen: ${geraetAbgelehnt.join("; ")}.` : "");
  // Ein Widerspruch zwischen Protokoll und Feld ist KEIN Tippfehler, sondern
  // meist die falsche Sportart — der Coach soll klaeren, was es fuer ein Test
  // war, und nicht einfach ein anderes Feld ausprobieren.
  const widerspruchText =
    widersprueche.length > 0
      ? ` NICHT uebernommen, weil Testprotokoll und Feld nicht zusammenpassen: ${widersprueche.join("; ")}. Ein Rad-Test gehoert nie in ein Lauf-Feld und umgekehrt — strydCpWatts ist NUR die Laufleistung mit einem Laufleistungsmesser. Sag dem Athleten, welcher Wert nicht gespeichert wurde, und klaer mit ihm, ob es ein Rad- oder ein Lauftest war.`
      : "";
  // EIGENER Text, nicht "Protokoll passt nicht": hier passt das Protokoll
  // (keines oder ein neutrales), es fehlt der Beleg fuer einen
  // Laufleistungsmesser. Unter dem allgemeinen Satz ("klaer, ob Rad- oder
  // Lauftest") versuchte das Modell sonst ein Lauf-Protokoll — und
  // "20min_lauf" haette 2 % abgezogen fuer einen Test, den es nie gab.
  const strydText = strydOhneBeleg
    ? " NICHT uebernommen: strydCpWatts — kein Laufleistungsmesser belegt (der Athlet laeuft laut Profil nicht, und kein Lauf mit Watt ist aufgezeichnet). Eine Rad-FTP gehoert in ftpWatts. Frag, ob er wirklich einen Stryd o. ae. hat; wenn ja, traegt er die CP auf /analytics selbst ein. Ruf das Werkzeug NICHT mit einem anderen Protokoll erneut auf."
    : "";

  const neueFelder = SCHWELLEN_FELDER.filter((f) => patch[f] != null);
  const neuBestaetigt = SCHWELLEN_FELDER.filter((f) => Array.isArray(input.neuerWertBestaetigt) && input.neuerWertBestaetigt.includes(f));
  if (changed.length === 0 && neueFelder.length === 0 && neuBestaetigt.length === 0) {
    return ablehnung || widersprueche.length > 0 || strydOhneBeleg
      ? `Nichts geaendert.${ablehnung}${widerspruchText}${strydText}`
      : "Keine konkreten Werte angegeben — nichts geändert.";
  }

  try {
    const heute = zurichDayKey(new Date());
    // Ausserhalb der Sperre geladen: die Aufzeichnungen fuer den Vergleich und seine letzte Nachricht.
    // Scheitert der Abruf, bleiben Vorwert und Richtung als Pruefung.
    const einheiten = neueFelder.length > 0 ? await getActivities(userId, 200).catch(() => []) : [];
    const geschrieben = neuBestaetigt.length > 0 ? await letzteAthletenNachricht(userId) : 0;
    /** Neue Werte, die nicht uebernommen sind, weil zuerst eine Rueckfrage dran ist. */
    const rueckfragen: string[] = [];
    const zuFrueh: string[] = [];
    // Lesen und Schreiben unter einer Zeilensperre (aendereLeistungsschwellen):
    // zwei Aufrufe in derselben Antwort laufen parallel, und ohne Sperre
    // schrieb der zweite den ersten wieder weg.
    const gespeichert = await aendereLeistungsschwellen(userId, (bisher) => {
      // ── ERST PRUEFEN, DANN UEBERNEHMEN (lib/schwellenPruefung.ts, 23.12.2026) ──
      //
      // Ein Wert, der zu weit vom Vorwert liegt, gegen die Richtung der Leistung geht oder den
      // Aufzeichnungen widerspricht, wartet auf die Antwort des Athleten. Der bisherige gilt weiter.
      const gleichzeitig = Object.fromEntries(neueFelder.map((f) => [f, patch[f]])) as Partial<Record<SchwellenFeld, number>>;
      const offen: Record<string, SchwelleOffen> = {};
      for (const feld of neueFelder) {
        const neu = patch[feld]!;
        const grund = pruefeNeueSchwelle({ feld, neu, bisher, gleichzeitig, einheiten, heute });
        if (!grund) {
          changed.push(AENDERUNG_TEXT[feld](neu));
          continue;
        }
        const schon = bisher?.__offen?.[feld];
        // Dieselbe Frage noch einmal: der Zeitpunkt bleibt, sonst koennte er sie nie beantworten.
        offen[feld] = { wert: neu, vorwert: bisher?.[feld] ?? null, seit: schon?.wert === neu ? schon.seit : new Date().toISOString(), quelle: "test", ...(protokoll ? { protokoll } : {}), grund };
        rueckfragen.push(`${FELD_NAME[feld]} ${schwellenText(feld, neu)}: ${grund}`);
        nichtUebernommen.push(feld);
        delete patch[feld];
        delete umgerechnet[feld];
        if (feld === "ftpWatts") delete patch.ftpProtokoll;
        if (feld === "thresholdPaceMinPerKm") delete patch.paceProtokoll;
      }
      // Was er nach der Rueckfrage bestaetigt hat. Vor seiner Antwort gilt nichts als bestaetigt.
      let testProtokoll: string | null = protokoll;
      const uebernommen: SchwellenFeld[] = [];
      for (const { feld, offen: o } of offeneSchwellen(bisher)) {
        if (!(neuBestaetigt as readonly string[]).includes(feld) || patch[feld] != null) continue;
        if (geschrieben <= Date.parse(o.seit)) {
          zuFrueh.push(FELD_NAME[feld]);
          continue;
        }
        patch[feld] = o.wert;
        uebernommen.push(feld);
        changed.push(`${AENDERUNG_TEXT[feld](o.wert)} (von ihm bestaetigt)`);
        const p = o.protokoll as TestProtokoll | undefined;
        if (p && feld === "ftpWatts") patch.ftpProtokoll = { protokoll: p, wert: o.wert };
        if (p && feld === "thresholdPaceMinPerKm") patch.paceProtokoll = { protokoll: p, wert: o.wert, faktor: TEST_PROTOKOLLE[p]?.faktor };
        if (p) testProtokoll = p;
        // Von Garmin oder Apple und bestaetigt: die Marke zieht mit, sonst gaelte der Wert als von
        // Hand gesetzt, und die Quelle duerfte ihn nie wieder nachziehen.
        if (o.quelle === "garmin") patch.__garmin = { ...(bisher?.__garmin ?? {}), ...(patch.__garmin ?? {}), [feld]: o.wert };
        if (o.quelle === "apple") patch.__apple = { ...(bisher?.__apple ?? {}), ...(patch.__apple ?? {}), [feld]: o.wert };
      }
      // Ein Wechsel des Protokolls gegenueber dem, das den bisherigen Wert ergab (lib/thresholds.ts).
      protokollWechsel.push(...protokollWechselAus(bisher, patch));
      let merged: PerformanceSettings = {
        ...bisher,
        ...patch,
        ...(geraet ? { geraete: mitGeraet(bisher?.geraete, geraet) } : {}),
        ...(pulsmessung ? { pulsmessung: { ...bisher?.pulsmessung, ...pulsmessung } } : {}),
      };
      // Geklaert ist, was jetzt gilt oder was er behalten will; der Rest wartet weiter.
      merged = ohneOffene(merged, [...SCHWELLEN_FELDER.filter((f) => patch[f] != null), ...bestaetigt]);
      if (Object.keys(offen).length > 0) merged.__offen = { ...(merged.__offen ?? {}), ...offen };
      // Der Verlauf der Tests (lib/fortschrittspfad.ts): ein Wert aus einem Test mit Protokoll kommt dazu.
      const verlauf = testVerlaufNeu(bisher?.testVerlauf, patch, testProtokoll, heute);
      if (verlauf) merged.testVerlauf = verlauf;
      // ── ZONEN VERSCHACHTELT MERGEN, NICHT ERSETZEN ──────────────────────
      //
      // Der flache Spread oben wuerde beim Setzen einer einzigen Rad-Zone die
      // gesamten Laufzonen loeschen — und der Athlet merkte es erst, wenn eine
      // Einheit plotzlich anders eingestuft wird. Deshalb Ebene fuer Ebene:
      // nur die genannten Obergrenzen aendern, alles andere bleibt.
      if (input.customZones) {
        const alt = bisher?.customZones ?? {};
        merged.customZones = {
          ...alt,
          ...(input.customZones.ride ? { ride: { ...alt.ride, ...input.customZones.ride } } : {}),
          ...(input.customZones.run ? { run: { ...alt.run, ...input.customZones.run } } : {}),
        };
      }
      // Der bestaetigte Wert ist der, der nach diesem Aufruf gilt (lib/schwellenWiderspruch.ts).
      // Auch der neue Wert, den er nach der Rueckfrage bestaetigt hat: er widerspricht den
      // Aufzeichnungen ja gerade, sonst haette niemand gefragt. Ohne die Marke kaeme die Frage wieder.
      for (const feld of [...bestaetigt, ...uebernommen]) {
        const wert = merged[feld];
        if (wert != null) merged.__bestaetigt = { ...(merged.__bestaetigt ?? {}), [feld]: wert };
      }
      return merged;
    });
    if (!gespeichert) return "Leistungsschwellen konnten nicht gespeichert werden: kein Athletenprofil gefunden.";
    // «Sperrt nichts still»: der Coach bekommt den Grund mit den Zahlen und den Auftrag zu fragen.
    const rueckfrageText =
      rueckfragen.length > 0
        ? ` NICHT uebernommen, zuerst nachfragen: ${rueckfragen.join("; ")}. Der bisherige Wert gilt weiter. Sag dem Athleten beide Zahlen und frag EINMAL, was dahinter steckt (voll gelaufen oder gefahren, Brustgurt oder Handgelenk, Strecke, Hitze, Krankheit). Bestaetigt er den neuen Wert, ruf das Werkzeug mit neuerWertBestaetigt auf; will er den alten behalten, mit schwelleBestaetigt. Bis dahin Vorgaben nach Anstrengung (RPE).`
        : "";
    const zuFruehText =
      zuFrueh.length > 0 ? ` NICHT uebernommen: ${zuFrueh.join(", ")} — der Athlet hat seit deiner Rueckfrage noch nicht geantwortet. Frag ihn und warte seine Antwort ab.` : "";
    if (changed.length === 0) {
      const grund = `${rueckfrageText}${zuFruehText}${ablehnung}${widerspruchText}${strydText}`;
      return `Nichts geaendert.${grund || " Zu diesen Feldern ist keine Frage offen."}`;
    }
    if (reasoning) {
      // Was abgelehnt wurde, steht dabei — sonst behauptet der Eintrag, den das
      // Modell vor der Pruefung formuliert hat, einen Wert, der nicht gilt.
      // VORN, nicht hinten: addMemoryEntry kuerzt lange Eintraege am Ende
      // (MAX_CHAT_ENTRY_CHARS), und genau der Vermerk waere dann weg.
      const nicht = nichtUebernommen.length > 0 ? ` (nicht übernommen: ${nichtUebernommen.join(", ")})` : "";
      // Eigener Fang: scheitert nur der Eintrag, sind die Schwellen trotzdem
      // gespeichert — die Antwort darf dann nicht "nicht gespeichert" sagen.
      try {
        await addMemoryEntry(userId, `Anpassung der Leistungsschwellen${nicht}: ${reasoning}`, "chat", undefined, { art: "verlauf", urheber: "coach" });
      } catch (err) {
        console.error(`executePerformanceTool: Gedaechtnis-Eintrag fehlgeschlagen für User ${userId}:`, err);
      }
    }
    // Der Rechenweg geht MIT zurueck, wenn ein Faktor gegriffen hat. Ohne das
    // meldet der Coach dem Athleten eine Zahl, die er nie genannt hat.
    const rechenwege = Object.values(umgerechnet);
    const umrechnung =
      rechenwege.length > 0
        ? ` Umgerechnet nach Testprotokoll (Framework 3.2): ${rechenwege.join("; ")}. Sag dem Athleten, dass du seinen Rohwert auf die Schwelle umgerechnet hast, und nenn beide Zahlen.`
        : "";
    // Ein Protokollwechsel macht zwei Tests nur bedingt vergleichbar — der Athlet soll es wissen.
    const wechselText =
      protokollWechsel.length > 0
        ? ` PROTOKOLLWECHSEL: ${protokollWechsel.join("; ")}. Die beiden Werte sind nur bedingt vergleichbar — sag es dem Athleten, und plane den naechsten Test wieder mit dem jetzigen Protokoll.`
        : "";
    // Ein ausgewerteter Test verschiebt den Standort zu seinem Ziel (R-134). Nur bei einem uebernommenen
    // Wert: solange eine Rueckfrage offen ist, gilt der alte.
    const zielText = rueckfragen.length === 0 && SCHWELLEN_FELDER.some((f) => patch[f] != null) ? await zielzusatz(userId, antwortAufTest) : "";
    return `Leistungsschwellen aktualisiert: ${changed.join(", ")}. Wirkt sich sofort auf Zonen und Trainingslast (/analytics) aus.${umrechnung}${wechselText}${rueckfrageText}${zuFruehText}${ablehnung}${widerspruchText}${strydText}${zielText}`;
  } catch (err) {
    console.error(`executePerformanceTool: fehlgeschlagen für User ${userId}:`, err);
    return `Leistungsschwellen konnten nicht gespeichert werden: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
  }
}
