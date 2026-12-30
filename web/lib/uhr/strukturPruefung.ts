// Stimmt die Uhr-Struktur mit dem Plan ueberein — als GANZE Einheit?
//
// ── DER ANLASS (Produktion, nur lesend gemessen am 07.11.2026) ─────────────
// Fynn: "in letzter zeit war es oft nicht richtig auf der uhr". 93 Uhr-
// Strukturen seit dem 15.09., und die falschen hatten eines gemeinsam: die
// Einheit stand nicht als Ganzes auf der Uhr.
//
//   - Erich, Long Run 108 Min mit Kadenz-Bloecken: auf der Uhr 4x(5+3) =
//     32 Min. Einlaufen und der ganze Rest des Long Runs fehlten.
//   - Erich, Peloton 60 Min: zweimal 60 Min hintereinander, 120 Min.
//   - Noe, Ronnestad 3 Serien a 13x 30/15: auf der Uhr 3x(30+15) und 3 Min
//     rollen, 5 Min statt 60, ohne Einrollen.
//   - Alain, 6x800 m: ohne die 15 Min Einlaufen und ohne Auslaufen.
//   - Fynn, "Grundlage 40 Min, danach Antritte": die Antritte ZUERST.
//   - Fynn, Schwellen-Mikrointervalle: 8x3 Min vor UND nach dem Einlaufen.
//   - Zwei Einheiten mit dem Aufwaermen in einem Wiederholungsblock (30 Min
//     Einrollen statt 10), eine Kraft-Einheit als 5x [1.5 Min + 7 Min warmup].
//
// ── WARUM ES DURCHRUTSCHTE ─────────────────────────────────────────────────
// lib/uhrStrukturTreue.ts zaehlt nur, ob die im Text genannte WIEDERHOLUNGS-
// ZAHL vorkommt, mit Absicht die kleinste ("3 Serien a 13x" → 3). Dauern und
// Reihenfolge prueft sie ausdruecklich nicht, mit der Begruendung, das gehe nur
// ueber ein zweites Sprachverstaendnis. Fuer die Dauer stimmt das nicht: jede
// Planzeile traegt sie als ZAHL (planned_workouts.duration_min, bei allen 93
// gesetzt). Und ein Aufwaermen in einem Wiederholungsblock oder ein Workout,
// das mit Antritten beginnt, ist ohne jeden Text falsch.
//
// ── WAS HIER GILT ──────────────────────────────────────────────────────────
// Ein Befund mit `schwer` ist ein FEHLER, keine Vermutung: an den 93 echten
// Strukturen gemessen trafen die Fehler genau die 16 falschen und keine
// richtige (tests/uhrStrukturPruefung, die Faelle sind abgeschrieben). Nur die
// Dauer kennt eine Grauzone (siehe die Baender unten) — dort ist es eine
// Vermutung wie die Wiederholungszahl und die Kraft-Namen in
// lib/uhrStrukturTreue.ts, mit deren bisherigem Verhalten.
//
// REINE FUNKTIONEN: keine Datenbank, kein Netz. Was unveraendert bleibt, bleibt
// dieselbe Objektreferenz.

import type { WatchPlan, WatchSingleStep, WatchSport, WatchStep } from "@/db/schema";
import { schreibeWiederholungenAus, type Schwellen } from "./abbildung";
import { KRAFT_FAMILIE } from "./garminKraft";
import { abschnitte, istKoppel, sportDesSchritts } from "./koppel";
import { bereinigeZiele, OHNE_STEUERGROESSE } from "./zielPlausibilitaet";
import { uhrTestOhneZiel } from "./testZiel";
import { belastungsAbschnitte, gefalteteSchritte, strukturHinweisOderNull } from "../uhrStrukturTreue";
import { gegenprobe, istKraftSchritt, nurLocker, type Gegenprobe } from "./gegenprobe";

/**
 * Ausdauer: die Uhr fuehrt durch Zeit oder Strecke und ein Ziel. Hier gehoert
 * ein Aufwaermen an den Anfang und ein Hauptteil in die Mitte — bei Kraft,
 * Yoga oder einem Zirkel ist beides keine feste Form.
 */
export const AUSDAUER: ReadonlySet<WatchSport> = new Set<WatchSport>([
  "running",
  "cycling",
  "swimming",
  "walking",
  "hiking",
  "rowing",
  "elliptical",
]);

// ── NORMALISIEREN ───────────────────────────────────────────────────────────

/** Ab hier ist ein Schritt der Hauptteil seines Teils, wenn der sonst keinen hat (gekoppelte Einheit). */
const HAUPTTEIL_AB_MIN = 20;

/**
 * Was ohne Abwaegung zu beheben ist, behebt der Code — bevor geprueft wird und
 * bevor etwas auf ein Geraet geht.
 *
 *   - Ein Wiederholungsblock mit EINEM Durchgang ist kein Block. Auf der Uhr
 *     steht sonst "Wiederholen 1x" um einen Long Run (gemessen: 33 von 93
 *     Strukturen trugen solche Bloecke).
 *   - `reps` gibt es nur bei Kraft, HIIT und Cardio, und nur als positive
 *     ganze Zahl. Laeufe trugen "reps 1", eine Kraft-Einheit "reps 0" an
 *     Aufwaermen und Pausen.
 *   - Ausdauer-Schritte zeigen auf der Uhr `description`. Das Modell schrieb
 *     den Text teils in `hinweis` (ein Kraft-Feld) — dann stand auf der Uhr
 *     nur "Interval 5:00" statt "Kadenzblock 170-180 Schritte/min".
 *   - Eine Ausdauer-Einheit aus EINEM Schritt, der als Aufwaermen markiert
 *     ist ("warmup 45 Min"), ist ein Lauf: auf der Uhr stand 45 Min lang
 *     "Aufwärmen".
 *   - Ein einzelnes "Aufwärmen" NACH der ersten Belastung ist ein lockerer
 *     Abschnitt (Trab nach den Steigerungen) und heisst auf der Uhr Erholung.
 *     Als Fehler gewertet haette er eine sonst richtige Struktur verworfen
 *     (gemessen: Testkonto, 13.10.). Wo er Teil eines echten Fehlers war
 *     (Fynn, 14.10.: der Hauptsatz doppelt), schlagen Dauer und Beginn an.
 *   - Ein Wiederholungsblock mit ZWEI Sportarten ("3x 5 Min Rad, 5 Min Lauf")
 *     wird ausgeschrieben: auf der Uhr ist jeder Teil ein eigener Abschnitt,
 *     und den kann ein Block nicht ueberspannen (lib/uhr/koppel.ts).
 *   - In einer gekoppelten Einheit ist der laengste Schritt eines Ausdauerteils
 *     ohne Belastung ab zwanzig Minuten dessen Hauptteil: „45 Min locker laufen,
 *     danach Griffkraft“ kam als 40 Min Einlaufen und 5 Min Auslaufen (Probe
 *     23.12.2026). Zehn Minuten Einrollen vor dem Krafttraining bleiben es.
 *
 * In einer gekoppelten Einheit gilt jede dieser Regeln fuer die Sportart des
 * Schritts: der Kraftteil behaelt seine Wiederholungen, und das Einfahren nach
 * dem Krafttraining bleibt ein Aufwaermen.
 */
export function normalisiereSchritte(plan: WatchPlan): WatchPlan {
  let geaendert = false;

  const einzeln = (s: WatchSingleStep): WatchSingleStep => {
    const kraft = KRAFT_FAMILIE.has(s.sport ?? plan.sport);
    const ausdauer = AUSDAUER.has(s.sport ?? plan.sport);
    let neu = s;
    const mitKopie = () => (neu === s ? { ...s } : neu);
    if (s.reps !== undefined && (!kraft || !(Number.isInteger(s.reps) && s.reps > 0))) {
      neu = mitKopie();
      delete neu.reps;
    }
    if (ausdauer && !s.description?.trim() && s.hinweis?.trim()) {
      neu = mitKopie();
      neu.description = s.hinweis.trim().slice(0, 100);
    }
    if (neu !== s) geaendert = true;
    return neu;
  };

  let steps: WatchStep[] = [];
  for (const st of plan.steps ?? []) {
    if (st.kind === "repeat") {
      const kinder = (st.steps ?? []).map(einzeln);
      if (st.iterations === 1) {
        steps.push(...kinder);
        geaendert = true;
      } else if (new Set(kinder.map((k) => k.sport ?? plan.sport)).size > 1) {
        steps.push(...schreibeWiederholungenAus([{ ...st, steps: kinder }]));
        geaendert = true;
      } else {
        steps.push(kinder.every((k, i) => k === st.steps[i]) ? st : { ...st, steps: kinder });
      }
    } else {
      steps.push(einzeln(st));
    }
  }

  if (AUSDAUER.has(plan.sport) && steps.length === 1 && steps[0].kind === "single" && steps[0].stepType !== "interval") {
    steps = [{ ...steps[0], stepType: "interval" }];
    geaendert = true;
  }

  // Nur bei Ausdauer: dort ist ein spaeteres "Aufwärmen" ein lockerer
  // Abschnitt. Bei Kraft heisst es, dass eine Uebung vor dem Aufwaermen steht
  // (Probe 07.11.: "2x leichte Kniebeugen", dann "5 Min Aufwärmen") — das
  // meldet strukturBefunde als Vermutung, statt es umzubenennen.
  let belastungGesehen = false;
  let teil: WatchSport | null = null;
  steps = steps.map((st) => {
    const sport = sportDesSchritts(st, plan.sport);
    if (sport !== teil) {
      teil = sport;
      belastungGesehen = false;
    }
    if (!AUSDAUER.has(sport)) return st;
    if (st.kind === "repeat") {
      if ((st.steps ?? []).some((k) => k.stepType === "interval")) belastungGesehen = true;
      return st;
    }
    if (st.stepType === "interval") belastungGesehen = true;
    else if (st.stepType === "warmup" && belastungGesehen) {
      geaendert = true;
      return { ...st, stepType: "recovery" };
    }
    return st;
  });

  const teile = abschnitte({ sport: plan.sport, steps });
  if (teile.length > 1) {
    for (const t of teile) {
      if (!AUSDAUER.has(t.sport) || t.steps.some((st) => (st.kind === "repeat" ? (st.steps ?? []) : [st]).some((s) => s.stepType === "interval"))) continue;
      const dauer = (st: WatchStep) => (st.kind === "single" ? geschaetzteMinuten({ sport: t.sport, steps: [st] }) : 0);
      const laengster = t.steps.reduce((a, b) => (dauer(b) > dauer(a) ? b : a));
      if (laengster.kind !== "single" || dauer(laengster) < HAUPTTEIL_AB_MIN) continue;
      steps = steps.map((st) => (st === laengster ? { ...laengster, stepType: "interval" } : st));
      geaendert = true;
    }
  }

  return geaendert ? { ...plan, steps } : plan;
}

// ── DAUER ───────────────────────────────────────────────────────────────────

/**
 * Wie lange die Schrittfolge auf der Uhr dauert, in Minuten — Strecken
 * geschaetzt: mit dem Pace-Ziel des Schritts, sonst mit der Schwellenpace oder
 * einer Vorgabe je Sportart. Fuer die Pruefung reicht das grob; eine Strecke
 * ist selten mehr als ein paar Minuten einer Einheit.
 */
export function geschaetzteMinuten(plan: WatchPlan, schwellen?: Schwellen | null): number {
  const minProKm = (s: WatchSingleStep): number => {
    if (s.target?.type === "pace" && s.target.min > 0 && s.target.max > 0) return (s.target.min + s.target.max) / 2;
    const belastung = s.stepType === "interval";
    switch (s.sport ?? plan.sport) {
      case "running": {
        const schwelle = schwellen?.thresholdPaceMinPerKm ?? 5;
        return belastung ? schwelle : schwelle * 1.35;
      }
      case "walking":
        return 10;
      case "hiking":
        return 12;
      case "cycling":
        return belastung ? 2 : 2.4;
      case "swimming":
        return belastung ? 18 : 22;
      case "rowing":
        return 4.2;
      default:
        return 6;
    }
  };
  const schritt = (s: WatchSingleStep): number => {
    if (typeof s.durationMinutes === "number" && s.durationMinutes > 0) return s.durationMinutes;
    if (typeof s.distanceMeters === "number" && s.distanceMeters > 0) return (s.distanceMeters / 1000) * minProKm(s);
    return 0;
  };
  let summe = 0;
  for (const st of plan.steps ?? []) {
    if (st.kind === "repeat") summe += Math.max(1, st.iterations ?? 1) * (st.steps ?? []).reduce((a, k) => a + schritt(k), 0);
    else summe += schritt(st);
  }
  return summe;
}

/**
 * Wie weit die Uhr von der geplanten Dauer abweichen darf — in ZWEI Stufen.
 *
 * Gemessen an den 93 Strukturen: korrekt abgebildete Ausdauer-Einheiten lagen
 * zwischen 76 und 119 % der geplanten Dauer, die falschen bei 5-55 % und
 * 148-200 %. Kraft schaetzt die Satzdauer und die Pausen selbst und lag
 * korrekt zwischen 68 und 143 %, falsch bei 42 %.
 *
 * Dazwischen liegt eine Grauzone, und die hat einen echten Grund: der Plantext
 * zaehlt manchmal selbst weniger auf als die Planzeile (Noe, 05.11.: 15 + 2x15
 * + 3 + 10 = 58 Min Text, 80 Min Planzeile). Eine Uhr, die dem Text folgt, ist
 * dann nicht falsch. In der Probe mit echten Modellen am 07.11. lag genau so
 * ein Entwurf bei 72.5 % — haette die Grauzone als FEHLER gezaehlt, waere aus
 * einer richtigen Struktur der Ersatz-Block geworden.
 *
 *   - ausserhalb des weiten Bands: FEHLER (neu bauen, sonst Ersatz);
 *   - ausserhalb des engen Bands: VERMUTUNG (ein Korrekturversuch mit der
 *     Zahl, und der Hinweis auf /plan — nie der Ersatz).
 */
const DAUER_FEHLER_AUSDAUER: [number, number] = [0.6, 1.6];
const DAUER_VERMUTUNG_AUSDAUER: [number, number] = [0.75, 1.35];
const DAUER_FEHLER_SONST: [number, number] = [0.45, 2.2];
const DAUER_VERMUTUNG_SONST: [number, number] = [0.6, 1.8];
/** Unter so vielen Minuten Unterschied ist es keine Aussage, nur Rundung. */
const DAUER_MINDESTABSTAND_MIN = 8;

// ── BEFUNDE ─────────────────────────────────────────────────────────────────

export type StrukturBefundArt = "dauer" | "rahmen" | "beginn" | "hauptteil" | "reihenfolge" | "gefaltet" | "gegenprobe";
/**
 * `schwer`: sicher falsch — neu bauen, und gelingt das nicht, geht der Ersatz
 * auf die Uhr. Sonst eine Vermutung: ein Korrekturversuch, ein Hinweis, aber
 * die Struktur bleibt.
 */
export type StrukturBefund = {
  art: StrukturBefundArt;
  text: string;
  schwer: boolean;
  /** Nur bei "dauer": jede Zahl aus dem Text steht in den Schritten, die geplante Dauer widerspricht also dem Text. */
  textTreu?: true;
};

/** Nur die sicheren Fehler. */
export function schwereBefunde(befunde: StrukturBefund[]): StrukturBefund[] {
  return befunde.filter((b) => b.schwer);
}

/**
 * "10 Min einlaufen", "Einrollen", "einschwingen", "Aufwärmen", "anlaufen",
 * "aufrollen", "Warm-up" — der Plan verlangt ein Aufwaermen.
 */
const AUFWAERM_WORT =
  /(?<![a-zäöüß])(?:ein(?:lauf|roll|schwing|fahr|trab|schwimm|turn|locker)|ein- (?:und|oder) aus[a-z]|aufw(?:ä|ae)rm|auf(?:roll|trab)|anlaufen|antraben|warm[- ]?up)/i;

/** Eine Belastung, mit der eine Ausdauer-Einheit nie beginnt: ein Block oder ein kurzes Intervall. */
function istHarterBeginn(st: WatchStep, sport: WatchSport): boolean {
  // «4×(10 Min locker, 5 Min zügig), Ein- und Auslaufen inklusive»: der Block beginnt mit dem Lockeren.
  // «3×20 s, locker anlaufen» ist keines: das sind Steigerungen.
  if (st.kind === "repeat") {
    const erster = st.steps?.[0];
    const ruhig = erster?.stepType === "interval" && nurLocker(erster.description) && ((erster.durationMinutes ?? 0) >= 1 || (erster.distanceMeters ?? 0) >= 200);
    return (st.steps ?? []).some((k) => k.stepType === "interval") && !ruhig;
  }
  if (st.stepType !== "interval") return false;
  if (typeof st.durationMinutes === "number") return st.durationMinutes < 5;
  if (typeof st.distanceMeters === "number") {
    const grenze = sport === "cycling" ? 3000 : sport === "swimming" ? 200 : 1000;
    return st.distanceMeters < grenze;
  }
  return false;
}

const RAHMEN_WORT: Record<string, string> = { warmup: "Das Aufwärmen", cooldown: "Der Ausklang" };

/**
 * Text und geplante Dauer widersprechen sich: gilt der Text? Ja, wenn jeder Schritt mit seiner Zahl dort steht. 2 Serien
 * à 10×40/20 s sind 46 Minuten, auch wenn daneben noch 28 steht. Ist der Ablauf kuerzer als geplant oder kuerzer als eine
 * Gesamtdauer im Text, muss er dafuer mit dem Aufwaermen beginnen und mit dem Ausklang enden: sonst fehlt im Text
 * vielleicht nur ein Satz.
 */
export function giltDerText(probe: Gegenprobe, steps: WatchStep[], istMin: number, sollMin: number | null | undefined): boolean {
  if (!probe.ausgeschrieben || steps.length === 0) return false;
  const quote = sollMin ? istMin / sollMin : 1;
  const [erster, letzter] = [steps[0], steps[steps.length - 1]];
  const geschlossen = quote >= 0.5 && erster.kind === "single" && erster.stepType === "warmup" && letzter.kind === "single" && letzter.stepType === "cooldown";
  return geschlossen || (quote > 1 && !probe.nenntMehr);
}

// ── WIEDERHOLUNGEN IN EINEM SCHRITT (20.11.2026) ───────────────────────────
//
// Noe, 19.11., „HIT — VO2max-Kurzintervalle“: „3 Saetze x 8x 40 s @ 300-320 W
// mit je 20 s locker, 4 Min zwischen den Saetzen“. Auf der Uhr stand
// 3x [EIN Schritt „8x 40 s @ 300-320 W“ ueber 6.4 Min, 2.67 Min locker, 4 Min
// locker] — die Uhr verlangte dreimal 6:24 am Stueck bei 300-320 W statt 24
// Belastungen von 40 s. Das Schema kennt nur EINE Ebene Wiederholung; das
// Modell machte die Saetze zum Block und faltete die Wiederholungen eines
// Satzes in einen Schritt.
//
// Keine Pruefung schlug an: die Dauer lag bei 80 % (im Band), und die Treue
// (lib/uhrStrukturTreue.ts) nimmt mit Absicht die KLEINSTE genannte Zahl —
// „3 Saetze“, und drei Belastungen waren da. Noes Ronnestad vom 29.10. (3
// Serien a 13x 30/15 als eine Serie) war dieselbe Klasse und fiel nur an der
// Dauer auf. Mit dem Velo hat es nur insofern zu tun, als Saetze aus kurzen
// Wiederholungen (40/20, 30/15) vor allem in Rad-Einheiten vorkommen; die
// Erzeugung ist fuer Lauf und Rad dieselbe.
//
// Zwei Wege, ein Befund:
//   - Der PLANTEXT nennt Saetze und Wiederholungen nebeneinander („3 Saetze x
//     8x 40 s“, „3 Serien a 13x 30 s“, „3x8x40 s“): dann verlangt er Saetze
//     MAL Wiederholungen Belastungen, nicht die kleinere der beiden Zahlen.
//     Nur mit einer Dauer oder Strecke je Wiederholung — „2 Saetze zu je 10
//     Wiederholungen Lauf-ABC“ ist keine Belastung auf der Uhr.
//   - Der SCHRITTNAME nennt N Wiederholungen, und der Schritt laeuft seltener
//     (gefalteteSchritte, dieselbe Regel wie bei Kraft) — ausser ein anderer
//     Block traegt N Durchgaenge („Z2 zwischen den 9x 3 Min“).
// Ein FEHLER, keine Vermutung: die Uhr fordert eine Belastung am Stueck, die
// der Plan nie meint. Nur bei Ausdauer — bei Kraft sind gefaltete Saetze die
// Vermutung aus lib/uhrStrukturTreue.ts, und Wiederholungen eines Satzes
// zaehlt dort die Uhr.

/** Das Wort fuer die Saetze aus dem Plantext — in Mehr- und Einzahl („je Satz“). */
const SATZ_WOERTER: Record<string, [string, string]> = {
  saetze: ["Sätze", "Satz"],
  sätze: ["Sätze", "Satz"],
  serien: ["Serien", "Serie"],
  bloecke: ["Blöcke", "Block"],
  blöcke: ["Blöcke", "Block"],
  durchgaenge: ["Durchgänge", "Durchgang"],
  durchgänge: ["Durchgänge", "Durchgang"],
  runden: ["Runden", "Runde"],
  sets: ["Sets", "Set"],
};

/** Dauer oder Strecke EINER Wiederholung: „40 s“, „3 Min“, „400 m“, „30''“, „40/20“. */
const WDH_MASS = String.raw`\(?\s*\d+(?:[.,]\d+)?\s*(?:s\b|sek|sec|min|m\b|km\b|["'’″′]|\/\s*\d)`;

/** „3 Saetze x 8x 40 s“, „3 Serien à 13× 30 s“, „3 Blöcke mit je 8 × 40/20“, „3 Sätze à 8 Wiederholungen à 40 s“. */
const RE_SAETZE_WORT = new RegExp(
  String.raw`(?<![\d,.:])(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s*(${Object.keys(SATZ_WOERTER).join("|")})\b` +
    String.raw`\s*(?:à|a(?=\s)|x|×|zu|mit|von|:)?\s*(?:je\s+)?(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s*` +
    String.raw`(?:[x×]|(?:Wiederholungen|Wdh\.?|Reps)\s*(?:à|a(?=\s)|zu|je|von|mit|:)?)\s*` +
    WDH_MASS,
  "gi",
);

/** „3x8x40 s“, „3 × (8 × 40 s / 20 s)“, „2x (4x3 Min)“. */
const RE_SAETZE_X = new RegExp(String.raw`(?<![\d,.:])(\d{1,2})\s*[x×]\s*\(?\s*(\d{1,2})\s*[x×]\s*` + WDH_MASS, "gi");

export type SaetzeMalWiederholungen = { saetze: number; wdh: number; mehrzahl: string; einzahl: string };

/**
 * Saetze mal Wiederholungen, wie sie der Plantext nebeneinander nennt — oder
 * null. Bei mehreren die kleinste Zahl Belastungen (dieselbe Vorsicht wie die
 * Treue: gefragt ist nur, ob die Wiederholungen spurlos zusammengefallen sind),
 * bei einem Bereich („3-4 Serien“) die untere Zahl.
 */
export function saetzeMalWiederholungen(text: string | null | undefined): SaetzeMalWiederholungen | null {
  if (!text) return null;
  let bester: SaetzeMalWiederholungen | null = null;
  const nimm = (saetze: number, wdh: number, wort: string | undefined) => {
    if (!(saetze >= 2 && wdh >= 2)) return;
    const [mehrzahl, einzahl] = SATZ_WOERTER[wort?.toLowerCase() ?? "saetze"] ?? SATZ_WOERTER.saetze;
    if (!bester || saetze * wdh < bester.saetze * bester.wdh) bester = { saetze, wdh, mehrzahl, einzahl };
  };
  for (const m of text.matchAll(RE_SAETZE_WORT)) nimm(Number(m[1]), Number(m[3]), m[2]);
  for (const m of text.matchAll(RE_SAETZE_X)) nimm(Number(m[1]), Number(m[2]), undefined);
  return bester;
}

/**
 * Der Befund „Wiederholungen in einem Schritt“ einer Ausdauer-Struktur — oder
 * null. `ausdauer`: in einer gekoppelten Einheit nur deren Ausdauerteil, ein
 * gefalteter Kraftsatz bleibt dort die Vermutung aus lib/uhrStrukturTreue.ts.
 */
function gefaltetBefund(steps: WatchStep[], detail: string | null | undefined, ausdauer: WatchStep[]): StrukturBefund | null {
  const vorhanden = belastungsAbschnitte(steps);
  const satz = saetzeMalWiederholungen(detail);
  if (satz && vorhanden < satz.saetze * satz.wdh) {
    return {
      art: "gefaltet",
      schwer: true,
      text:
        `Der Plan verlangt ${satz.saetze} ${satz.mehrzahl} × ${satz.wdh} Wiederholungen, auf der Uhr ` +
        (vorhanden === 1 ? "steht nur 1 Belastung" : `stehen nur ${vorhanden} Belastungen`) +
        ` — die Wiederholungen sind in einen Schritt zusammengefasst. Auf die Uhr gehört je ${satz.einzahl} ein Wiederholungsblock mit ${satz.wdh} Durchgängen (Belastung und Pause), dazwischen die Pause.`,
    };
  }
  // Ein anderer Block mit mindestens N Durchgaengen: dann nennt der Name dessen
  // Wiederholungen („Z2 zwischen den 9x 3 Min“), er fasst sie nicht zusammen.
  const groessterBlock = Math.max(0, ...steps.map((s) => (s.kind === "repeat" ? (s.iterations ?? 1) : 0)));
  const g = gefalteteSchritte(ausdauer).find((x) => x.n > groessterBlock);
  if (!g) return null;
  return {
    art: "gefaltet",
    schwer: true,
    text:
      `„${g.name.slice(0, 40)}“ fasst ${g.n} Wiederholungen in einen Schritt — auf der Uhr stünde ein Block am Stück statt ${g.n} Belastungen mit Pause. ` +
      `Jede Wiederholung gehört als eigener Schritt auf die Uhr: ein Wiederholungsblock mit ${g.n} Durchgängen (Belastung und Pause), bei mehreren Sätzen ein Block je Satz.`,
  };
}

/**
 * Was an der Struktur als GANZER Einheit nicht stimmt — gemessen, nicht
 * geraten. `schwer` heisst sicher falsch (siehe StrukturBefund).
 *
 * Erwartet eine normalisierte Struktur (normalisiereSchritte): ein Block mit
 * einem Durchgang zaehlt hier nicht mehr als Block.
 *
 * In einer gekoppelten Einheit (lib/uhr/koppel.ts) gilt die Reihenfolge je Teil:
 * das Einfahren nach dem Krafttraining steht richtig. Und die Dauer hat das
 * weite Band der Kraft, weil der Kraftteil seine Satzzeiten schaetzt.
 */
export function strukturBefunde(
  plan: WatchPlan,
  opts: { detail?: string | null; durationMin?: number | null; schwellen?: Schwellen | null },
): StrukturBefund[] {
  const befunde: StrukturBefund[] = [];
  const steps = plan.steps ?? [];
  if (steps.length === 0) return befunde;
  const teile = abschnitte(plan);
  const ausdauerTeile = teile.filter((t) => AUSDAUER.has(t.sport));
  /** Die ganze Einheit ist Ausdauer: dann gelten deren enge Grenzen fuer die Dauer. */
  const ausdauer = ausdauerTeile.length === teile.length;

  // Aufwaermen oder Ausklang in einem Wiederholungsblock: auf der Uhr kaemen
  // sie so oft wie der Block — 3x 10 Min Einrollen statt 10.
  for (const st of steps) {
    if (st.kind !== "repeat" || (st.iterations ?? 1) <= 1) continue;
    const rahmen = (st.steps ?? []).find((k) => k.stepType === "warmup" || k.stepType === "cooldown");
    if (rahmen) {
      befunde.push({
        art: "rahmen",
        text: `${RAHMEN_WORT[rahmen.stepType]} steht in einem Wiederholungsblock (${st.iterations}×) — auf der Uhr käme es ${st.iterations}-mal.`,
        schwer: true,
      });
      break;
    }
  }

  const flachVon = (liste: WatchStep[]) => liste.flatMap((st) => (st.kind === "repeat" ? (st.steps ?? []) : [st]));
  const hatBelastung = flachVon(steps).some((s) => s.stepType === "interval");

  // Kraft, Zirkel, Yoga: ein Aufwaermen NACH der ersten Uebung. Bei Ausdauer
  // hat normalisiereSchritte es schon zur Erholung gemacht; hier ist es eine
  // Vermutung — ein Korrekturversuch, kein Ersatz.
  const aufwaermenZuSpaet = teile.some((t) => {
    if (AUSDAUER.has(t.sport)) return false;
    const flach = flachVon(t.steps);
    const ersteLast = flach.findIndex((s) => s.stepType === "interval");
    return ersteLast >= 0 && flach.slice(ersteLast + 1).some((s) => s.stepType === "warmup");
  });
  if (aufwaermenZuSpaet) {
    befunde.push({ art: "reihenfolge", text: "Das Aufwärmen steht nach der ersten Übung — es gehört an den Anfang.", schwer: false });
  }

  if (ausdauerTeile.length > 0) {
    if (!hatBelastung) {
      befunde.push({ art: "hauptteil", text: "Die Schrittfolge hat keinen Hauptteil — nur Aufwärmen, Erholung oder Ausklang.", schwer: true });
    } else if (opts.detail && AUFWAERM_WORT.test(opts.detail) && teile[0] === ausdauerTeile[0] && istHarterBeginn(steps[0], teile[0].sport)) {
      // Nur, wenn der Plan ein Aufwaermen nennt: dann ist eine Uhr, die mit
      // Antritten oder dem Intervallblock beginnt, sicher falsch. Ohne das
      // Wort koennte der Text selbst so gemeint sein.
      befunde.push({
        art: "beginn",
        text: "Die Uhr beginnt direkt mit der Belastung — das Aufwärmen aus dem Plan fehlt oder steht an der falschen Stelle.",
        schwer: true,
      });
    }
    // Nie am Ersatz: sein einziger Schritt traegt den Titel, und der nennt oft
    // „3×8“ — er IST mit Absicht ein Block (vereinfachterPlan).
    if (hatBelastung && !plan.vereinfacht) {
      const gefaltet = gefaltetBefund(steps, opts.detail, ausdauerTeile.flatMap((t) => t.steps));
      if (gefaltet) befunde.push(gefaltet);
    }
  }

  // Die Gegenprobe (R-135, lib/uhr/gegenprobe.ts): jede Zahl aus dem Text steht in den Schritten, und jede
  // Belastung kommt aus dem Text. Bis zum 29.12.2026 zaehlte nur die Summe: Steigerungen als 100 m statt 20 s,
  // eine Gehpause von 30 s statt 2 Min und fehlende Surges gingen so auf die Uhr.
  const probe =
    (plan.sport === "other" || (ausdauer && hatBelastung)) && opts.detail && !plan.vereinfacht && !plan.nurRahmen && !plan.renntag
      ? gegenprobe(opts.detail, steps, { durationMin: opts.durationMin, gesamtMin: geschaetzteMinuten(plan, opts.schwellen), sport: plan.sport })
      : null;
  const soll = opts.durationMin;
  // Steht schon ein sicherer Fehler fest, sagt sie nichts Neues: das fehlende Einlaufen stuende sonst zweimal da.
  if (probe && !befunde.some((b) => b.schwer)) {
    const fehlt = [...new Set([...probe.fehlt, ...probe.offen])];
    if (fehlt.length > 0) befunde.push({ art: "gegenprobe", text: `Aus dem Plan ${fehlt.length === 1 ? "fehlt" : "fehlen"} auf der Uhr: ${fehlt.join(", ")}.`, schwer: !flachVon(steps).some(istKraftSchritt) });
    // Bis zum 30.12.2026 nur eine Vermutung: ein erfundener Block ging mit einem Hinweis auf die Uhr. An 760 richtigen
    // Einheiten meldet sie nichts, und ein ruhiger Teil, der nur auffuellt, zaehlt nicht dazu.
    if (probe.erfunden.length > 0) befunde.push({ art: "gegenprobe", text: `Auf der Uhr stünde eine Belastung von ${[...new Set(probe.erfunden)].join(", ")}, die der Plan nicht nennt.`, schwer: !flachVon(steps).some(istKraftSchritt) });
    if (probe.verschoben.length > 0) befunde.push({ art: "gegenprobe", text: `Auf der Uhr am falschen Platz: ${[...new Set(probe.verschoben)].join(", ")}. Der Plan sagt, wann im Ablauf es kommt.`, schwer: true });
  }

  if (typeof soll === "number" && soll > 0) {
    const ist = geschaetzteMinuten(plan, opts.schwellen);
    const quote = ist / soll;
    const ausserhalb = ([unten, oben]: [number, number]) => quote < unten || quote > oben;
    // Dann irrt die Dauer der Planzeile und nicht die Uhr: das ist nie ein Grund fuer den Ersatz.
    const textTreu = !!probe && giltDerText(probe, steps, ist, soll);
    if (Math.abs(ist - soll) >= DAUER_MINDESTABSTAND_MIN && ausserhalb(ausdauer ? DAUER_VERMUTUNG_AUSDAUER : DAUER_VERMUTUNG_SONST)) {
      befunde.push({
        art: "dauer",
        text: textTreu
          ? `Der beschriebene Ablauf dauert ${Math.round(ist)} Min, geplant sind ${soll} Min. Auf der Uhr steht der Ablauf.`
          : `Auf der Uhr ${ist < soll ? "stünden nur" : "stünden"} ${Math.round(ist)} Min, geplant sind ${soll} Min.`,
        schwer: !textTreu && ausserhalb(ausdauer ? DAUER_FEHLER_AUSDAUER : DAUER_FEHLER_SONST),
        ...(textTreu ? { textTreu: true as const } : {}),
      });
    }
  }
  // Was die Gegenprobe nur vermutet, zaehlt erst, wenn sonst nichts auffaellt.
  if (probe && befunde.length === 0) {
    // Eine Zahl ohne klare Rolle: im Ausdauertraining baut der Code nur, was er ganz versteht. An 355 echten Einheiten blieb
    // keine einzige Zahl offen, an falsch gelesenen schon (29.12.2026). Sonst ist sie meist Fliesstext und zaehlt erst,
    // wenn auch die Dauer nicht passt.
    const ist = geschaetzteMinuten(plan, opts.schwellen);
    const dauerPasst = typeof soll === "number" && soll > 0 && (Math.abs(ist - soll) <= 5 || Math.abs(ist / soll - 1) <= 0.15);
    if (probe.unklar.length > 0 && plan.quelle === "code" && (ausdauer || !dauerPasst)) befunde.push({ art: "gegenprobe", text: `Unklar ist, ob ${[...new Set(probe.unklar)].join(", ")} auf die Uhr gehört.`, schwer: false });
  }
  return befunde;
}

// ── DER EHRLICHE ERSATZ ─────────────────────────────────────────────────────

/**
 * Was auf die Uhr geht, wenn keine fehlerfreie Schrittfolge zustande kommt:
 * EIN Block ueber die geplante Dauer, beschriftet mit dem Titel.
 *
 * Grob, aber richtig. Die Alternative war bisher, die fehlerhafte Struktur
 * trotzdem zu pushen ("eine grobe Struktur ist besser als keine") — nur war
 * sie nicht grob, sondern falsch: ein Long Run, den die Uhr nach 32 Minuten
 * fuer beendet erklaert, oder Antritte ohne Einlaufen. Ohne geplante Dauer
 * gibt es keinen Ersatz (null).
 */
export function vereinfachterPlan(
  vorlage: Pick<WatchPlan, "sport" | "kurz" | "nachgebaut" | "quelle">,
  title: string,
  durationMin: number | null | undefined,
  grund: string,
): WatchPlan | null {
  if (!(typeof durationMin === "number" && durationMin > 0)) return null;
  const name = title.replace(/\s+/g, " ").trim().slice(0, 60) || "Training";
  return {
    sport: vorlage.sport,
    steps: [{ kind: "single", stepType: "interval", durationMinutes: durationMin, description: name }],
    ...(vorlage.kurz ? { kurz: vorlage.kurz } : {}),
    ...(vorlage.nachgebaut ? { nachgebaut: vorlage.nachgebaut } : {}),
    ...(vorlage.quelle ? { quelle: vorlage.quelle } : {}),
    vereinfacht: grund.slice(0, 300),
  };
}

/** Der Satz fuer den Athleten, wenn die Uhr den Ersatz traegt. */
export function vereinfachtHinweis(plan: WatchPlan): string {
  const dauer = plan.steps[0]?.kind === "single" ? plan.steps[0].durationMinutes : null;
  return (
    `Auf der Uhr steht diese Einheit vereinfacht als ein Block${dauer ? ` über ${Math.round(dauer)} Min` : ""} — ` +
    `die erzeugte Schrittfolge passte nicht zum Plan${plan.vereinfacht ? ` (${plan.vereinfacht.replace(/\.$/, "")})` : ""}. Den Aufbau findest du hier im Plan.`
  );
}

/**
 * Gehoeren die gespeicherten Schritte nicht zu dieser Zeile? Eine Rennzeile traegt nur, was lib/renntag.ts
 * gebaut hat, jede andere nichts davon. So faellt weg, was vor dem 26.12.2026 fuer ein Rennen entstand
 * (12 Min Einlaufen und 35 Min «Locker» fuer das Rennen selbst).
 */
export function fremdeSchritte(row: { sessionTyp?: string | null; watchPlan?: WatchPlan | null }): boolean {
  if (!row.watchPlan?.steps?.length) return false;
  return row.sessionTyp === "wettkampf" ? !row.watchPlan.renntag : Boolean(row.watchPlan.renntag) && row.sessionTyp !== "fix";
}

/**
 * Der EINE Hinweis zur Uhr-Struktur einer Planzeile — fuer /plan, den Coach
 * und die Entscheidung, ob neu gebaut wird.
 *
 * Reihenfolge: der Ersatz, dann die Fehler hier, dann die Vermutungen aus
 * lib/uhrStrukturTreue.ts (Wiederholungen, Kraft-Namen). Eine leere
 * Schrittfolge ergibt null: da ist noch nichts erzeugt, also auch nichts
 * falsch.
 */
export function uhrHinweis(
  row: { detail: string; durationMin?: number | null; watchPlan: WatchPlan | null | undefined },
  schwellen?: Schwellen | null,
): string | null {
  const plan = row.watchPlan;
  // Am Renntag ist auf der Uhr mit Absicht weniger, als im Plan steht.
  if (!plan || !plan.steps || plan.steps.length === 0 || plan.renntag) return null;
  if (plan.vereinfacht) return vereinfachtHinweis(plan);
  const n = normalisiereSchritte(plan);
  const befunde = strukturBefunde(n, { detail: row.detail, durationMin: row.durationMin, schwellen });
  if (befunde.length > 0) return befunde.map((b) => b.text).join(" ");
  // Nur der Rahmen: dass die Wiederholungen aus dem Text fehlen, ist dort gewollt.
  return plan.nurRahmen ? null : strukturHinweisOderNull(row.detail, n.steps, n.sport);
}

/** Traegt die Uhr jede Zahl aus dem Text, und nur die geplante Dauer widerspricht? Dann hilft kein Neubau. */
export function nurDauerWiderspricht(row: { detail: string; durationMin?: number | null; watchPlan: WatchPlan | null | undefined }, schwellen?: Schwellen | null): boolean {
  if (!row.watchPlan?.steps?.length || row.watchPlan.vereinfacht || row.watchPlan.renntag) return false;
  const befunde = strukturBefunde(normalisiereSchritte(row.watchPlan), { detail: row.detail, durationMin: row.durationMin, schwellen });
  return befunde.length > 0 && befunde.every((b) => b.textTreu);
}

/**
 * Muss eine Einheit, die SCHON AUF DER UHR liegt, noch einmal hin?
 *
 * Ja, wenn ihre gespeicherte Struktur einen Fehler der ganzen Einheit hat
 * oder ein Zielwert, den die heutige Pruefung entfernt (Rad-Watt im Lauf,
 * Kadenz als Puls, seit dem 16.11.2026 jeder Zielwert im Hauptteil eines
 * Leistungstests, lib/uhr/testZiel.ts). Der Sammel-Push hat bis zum 07.11.2026 jede Zeile auf
 * "pushed" uebersprungen — eine falsche Struktur blieb auf der Uhr, bis der
 * Plan sich zufaellig aenderte. Erichs Long Run vom 12.11. (32 statt 88 Min)
 * und Fynns Lauf vom 13.11. (Rad-Watt) lagen so schon dort.
 *
 * KONVERGIERT: der Sammel-Push speichert nach der Nachbesserung genau das, was
 * er auf die Uhr schreibt — normalisiert, bereinigt, oder den Ersatz. Danach
 * ist hier nichts mehr zu finden. Nur wo es keinen Ersatz geben kann (ohne
 * geplante Dauer) und schon einmal nachgebaut wurde, bleibt es dabei, statt
 * bei jedem Lauf neu zu pushen.
 */
export function uhrNachbesserungNoetig(
  row: { title?: string | null; detail: string; durationMin?: number | null; sessionTyp?: string | null; watchPlan: WatchPlan | null | undefined },
  schwellen?: Schwellen | null,
): boolean {
  if (fremdeSchritte(row)) return true;
  const plan = row.watchPlan;
  if (!plan || !plan.steps || plan.steps.length === 0 || plan.vereinfacht || plan.renntag) return false;
  const n = normalisiereSchritte(plan);
  // Nur die sicheren Fehler: eine Vermutung (Dauer in der Grauzone) ersetzt
  // der Sammel-Push nicht — sie wuerde also nie verschwinden, und die Einheit
  // ginge bei jedem Lauf neu auf die Uhr.
  if (schwereBefunde(strukturBefunde(n, { detail: row.detail, durationMin: row.durationMin, schwellen })).length > 0) {
    const ersatzMoeglich = typeof row.durationMin === "number" && row.durationMin > 0;
    return ersatzMoeglich || !plan.nachgebaut;
  }
  // Ein Leistungstest mit Zielwert auf der Uhr, in jeder Sportart. Konvergiert: gespeichert
  // wird danach die bereinigte Struktur, und in der findet sich nichts mehr.
  if (row.title && uhrTestOhneZiel(n, row.title).verluste.length > 0) return true;
  if (OHNE_STEUERGROESSE.has(plan.sport) && !istKoppel(plan)) return false;
  return bereinigeZiele(n, schwellen, { kadenzText: row.detail }).verluste.some((v) => v.art === "ziel-entfaellt");
}
