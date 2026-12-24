// Prueft, ob die im Trainingstext genannte Struktur auch in der Uhr-Struktur
// steht — und zwar die WIEDERHOLUNGEN, nicht nur die Form.
//
// ── DER ANLASS ─────────────────────────────────────────────────────────────
// Am 19.09.2026 stand im Plan: "10 Min Z1 einlaufen, 28 Min Z2, darin 6
// Antritte à 50 m mit vollen Pausen, letzte 10 Min auslaufen". Auf der Uhr
// landeten drei Bloecke: warmup 10 Min, interval 28 Min, cooldown 10 Min. Die
// sechs Antritte fehlten vollstaendig. Der Coach hatte die Struktur im Chat
// korrekt beschrieben ("28 Min Z2, darin 6 Antritte à 50 m") — nur die Uhr
// zeigte etwas anderes, und gemeldet wurde es erst nach dem Lauf.
//
// ── WARUM ES NIEMAND GEMERKT HAT ───────────────────────────────────────────
// istBrauchbareSchritte (lib/watchStepGen.ts) prueft, was das Garmin-SDK
// spaeter prueft: genau eine Massangabe je Schritt, keine leeren
// Wiederholungsbloecke. Ein Workout aus warmup/interval/cooldown ist danach
// einwandfrei — es fehlt nur die halbe Einheit. Die Pruefung mass, ob Garmin
// die Schritte ANNIMMT, nicht ob die Einheit DRIN ist.
//
// Dieselbe Klasse wie die dokumentierten hohlen Waechter: die Diagnose misst
// das Falsche und bleibt deshalb gruen, waehrend das Gepruefte verschwindet.
//
// ── WAS HIER GEPRUEFT WIRD ─────────────────────────────────────────────────
// Nur eine einzige, eng gefasste Frage: nennt der Text eine WIEDERHOLUNGSZAHL
// ("6 Antritte", "5x6 Min", "3-4 Steigerungen"), und hat die Schrittfolge
// mindestens so viele Belastungsabschnitte?
//
// Bewusst NICHT geprueft werden Dauern, Distanzen, Zielbereiche oder die
// Reihenfolge. Die liessen sich nur ueber ein zweites Sprachverstaendnis
// beurteilen, und eine Pruefung, die selbst raet, ist schlechter als keine:
// sie wuerde gute Strukturen verwerfen und damit den Push kosten.
//
// KONSERVATIV IN BEIDE RICHTUNGEN:
//   - Bei einem Bereich ("3-4 Steigerungen") gilt die UNTERE Zahl. Wer vier
//     verlangt und drei bekommt, hat die Einheit; wer sechs verlangt und eine
//     bekommt, hat sie nicht.
//   - Bei "N x M" ist N die Wiederholungszahl (3x5 = drei Saetze à fuenf
//     Wiederholungen), nicht M.
//   - Nennt ein Text MEHRERE Zahlen, gilt die KLEINSTE. Das ist nicht die
//     strenge, sondern die richtige Wahl: gefragt ist "ist die Struktur
//     spurlos verschwunden?", und dafuer genuegt, dass EINE genannte
//     Wiederholung abgebildet ist. Die erste Fassung nahm die groesste und
//     erzeugte damit sofort einen Fehlalarm an echten Daten (23.09., Text:
//     "2x13 Min ... NICHT das 5x6-Min-Bakken-Schema der Vorwoche" — die 5
//     stand dort als Gegenbeispiel, die Struktur mit 2x war korrekt).
//   - Ein ausgeschriebener Block zaehlt genauso wie ein repeat-Block. Vier
//     einzelne Intervalle sind auf der Uhr dasselbe wie 4x — nur laenger
//     aufgeschrieben. Das zu verwerfen waere Formalismus ohne Gegenwert.

import type { WatchSingleStep, WatchStep } from "@/db/schema";

/** Woerter, nach denen eine vorangehende Zahl eine Wiederholungszahl IST. */
const WIEDERHOLUNGS_WORT =
  "Antritte?|Steigerungen|Sprints?|Intervalle|Wiederholungen|Reps|Saetze|Sätze|Runden|Serien|Durchgaenge|Durchgänge|Bergsprints?|Zirkel";

/**
 * "6 Antritte", "3-4 Steigerungen", "5 Runden" — Zahl VOR dem Wort.
 * Der Bindestrich deckt auch den Halbgeviertstrich ab, den das Modell haeufig
 * schreibt.
 */
const RE_ZAHL_WORT = new RegExp(String.raw`(\d{1,2})\s*(?:[-–]\s*(\d{1,2}))?\s*(?:${WIEDERHOLUNGS_WORT})\b`, "gi");

/**
 * "6x100m", "5×6 Min", "3-4x 30 Sek", "8-10 × 30/30".
 *
 * Das zweite Glied MUSS eine Zahl sein — sonst trifft das Muster auch
 * Fliesstext wie "x mal". Und vor dem x darf keine Ziffernfolge stehen, die
 * Teil einer groesseren Zahl ist.
 */
const RE_N_MAL_M = new RegExp(String.raw`(?<![\d,.:])(\d{1,2})\s*(?:[-–]\s*(\d{1,2}))?\s*[x×]\s*\d`, "gi");

/**
 * Die im Text geforderte Mindest-Anzahl an Belastungsabschnitten — oder 0,
 * wenn der Text gar keine Wiederholung nennt.
 *
 * FEHLALARME SIND DIE EIGENTLICHE GEFAHR. Ein Trainingstext steckt voller
 * Zahlen, die keine Wiederholungen sind: Paces ("6:30-6:50/km"), Herzfrequenz
 * ("140-148 bpm"), Uhrzeiten ("ab 19:45"), Dauern ("90 Min"), Prozente
 * ("60-80 %"). Keines dieser Muster endet auf ein Wiederholungswort oder auf
 * "x <Zahl>" — deshalb greift die Erkennung dort nicht. Gemessen gegen alle
 * 45 echten Uhr-Strukturen der Produktion, siehe tests/uhrStrukturTreue.
 */
export function geforderteWiederholungen(text: string): number {
  if (!text) return 0;
  const zahlen: number[] = [];
  for (const re of [RE_ZAHL_WORT, RE_N_MAL_M]) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      // Bei einem Bereich zaehlt die untere Zahl: sie ist das, was der Athlet
      // mindestens machen soll.
      const n = Number(m[1]);
      // Eine einzelne "Wiederholung" ist keine Struktur.
      if (Number.isFinite(n) && n >= 2) zahlen.push(n);
    }
  }
  return zahlen.length === 0 ? 0 : Math.min(...zahlen);
}

/**
 * Wie viele Belastungsabschnitte hat die Schrittfolge?
 *
 * Gezaehlt werden nur Schritte, die eine BELASTUNG sind (interval) — Warmup,
 * Cooldown, Erholung und Pausen sind der Rahmen, nicht die Wiederholung. Ein
 * repeat-Block zaehlt mit seinen Durchgaengen mal den Intervallen darin: 6x
 * [interval + recovery] sind sechs Belastungen, nicht eine.
 */
export function belastungsAbschnitte(steps: WatchStep[] | null | undefined): number {
  if (!Array.isArray(steps)) return 0;
  let n = 0;
  for (const s of steps) {
    if (s.kind === "repeat") {
      const drin = (s.steps ?? []).filter((x) => x.stepType === "interval").length;
      n += Math.max(1, s.iterations ?? 1) * Math.max(1, drin);
    } else if (s.stepType === "interval") {
      n += 1;
    }
  }
  return n;
}

export type StrukturTreue =
  | { treu: true; gefordert: number; vorhanden: number }
  | { treu: false; gefordert: number; vorhanden: number; hinweis: string };

/**
 * Stimmt die Schrittfolge mit der im Text genannten Struktur ueberein?
 *
 * "treu" heisst NICHT "inhaltlich richtig" — nur: die genannte Wiederholung
 * ist nicht spurlos verschwunden. Das ist genau der Fehler vom 19.09., und
 * mehr wird hier bewusst nicht behauptet.
 */
export function pruefeStrukturTreue(detail: string, steps: WatchStep[] | null | undefined): StrukturTreue {
  const gefordert = geforderteWiederholungen(detail);
  const vorhanden = belastungsAbschnitte(steps);
  if (gefordert === 0 || vorhanden >= gefordert) return { treu: true, gefordert, vorhanden };
  return {
    treu: false,
    gefordert,
    vorhanden,
    hinweis:
      `Die Beschreibung nennt ${gefordert} Wiederholungen, auf der Uhr ` +
      (vorhanden === 1 ? "steht 1 Belastungsabschnitt" : `stehen ${vorhanden} Belastungsabschnitte`) +
      ` — die Intervalle liegen dort nicht als eigene Schritte vor.`,
  };
}

// ── KRAFT: NAMEN UND SAETZE ────────────────────────────────────────────────
//
// Die zweite Klasse von "steht auf der Uhr, aber unbrauchbar", gemessen an den
// Kraft-Strukturen der Produktion (21.09.2026):
//
//   - Schritte OHNE Uebungsnamen. Eine 40-Minuten-Einheit mit fuenf Uebungen
//     lag als "warmup 5 Min + 10x interval 0.5 Min" vor, kein einziger Schritt
//     benannt — auf der Uhr steht dann zehnmal "Interval". Eine andere hatte
//     acht Schritte, acht ohne Namen.
//   - SAETZE IN EINEN SCHRITT GEPACKT. "Kniebeuge: 4 Saetze a 8-12 Wdh.,
//     2-3 Min Pause" als EIN 12-Minuten-Schritt. Die Uhr zaehlt dann einen
//     einzigen Countdown, der Athlet weiss weder, wann der Satz endet, noch
//     wann die Pause. Genau das Gegenteil dessen, wofuer Kraft auf die Uhr
//     kam ("die Zeit, in welcher man planken muss, messen", 26.07.2026).
//
// Beides ist mechanisch pruefbar, ohne den Text zu verstehen — und beides
// laesst pruefeStrukturTreue durch, weil dort nur Wiederholungszahlen des
// TEXTES gegen Belastungsabschnitte gezaehlt werden.

/** Trainingsarten, bei denen ein Belastungsschritt ohne Namen auf der Uhr nur "Interval" heisst. */
export const NAMENSPFLICHT: ReadonlySet<string> = new Set(["strength", "yoga", "pilates", "hiit", "cardio"]);

/**
 * "3x 6 Wiederholungen", "4 Saetze", "2×6", "3-4 Sätze" IM SCHRITTNAMEN —
 * die Zahl VOR dem x oder dem Satz-Wort; bei einem Bereich die untere.
 * Kein Treffer bei "8-12 Wdh." (Wiederholungen sind keine Saetze) und bei
 * "1/3 Kniebeuge" (der Schraegstrich schliesst die Zaehlung "i/n" aus).
 */
const RE_SAETZE = new RegExp(
  String.raw`(?<![\d,.:/])(\d{1,2})\s*(?:[-–]\s*(\d{1,2}))?\s*(?:[x×]\s*\d|(?:Saetze|Sätze|Serien|Durchgaenge|Durchgänge|Runden)\b)`,
  "i",
);

export type KraftStruktur = { ok: true } | { ok: false; hinweis: string };

/** Ein Belastungsschritt, dessen Name `n` Durchgaenge nennt, der aber nur `laeuft`-mal laeuft. */
export type GefalteterSchritt = { name: string; n: number; laeuft: number };

/**
 * Welche Belastungsschritte fassen mehrere Durchgaenge in EINEN Schritt?
 *
 * "Gefaltet" heisst: der Name nennt N Saetze oder N Wiederholungen ("Kniebeuge
 * 4 Saetze", "8x 40 s @ 300-320 W"), aber der Schritt laeuft weniger als
 * N-mal — als Einzelschritt einmal, in einem Wiederholungsblock so oft wie
 * dessen Durchgaenge. Ein Modell, das die Durchgaenge selbst AUSSCHREIBT und
 * jeden gleich benennt ("Kniebeuge 3x5" dreimal hintereinander), faltet
 * nichts: dann steht derselbe Name N-mal da, und das zaehlt wie ein Block.
 *
 * Fuer Kraft (pruefeKraftStruktur, eine Vermutung) und fuer Ausdauer
 * (strukturBefunde in lib/uhr/strukturPruefung.ts, ein Fehler) — wie eine
 * Trainingsart den Befund wertet, entscheidet der Aufrufer.
 */
export function gefalteteSchritte(steps: WatchStep[] | null | undefined): GefalteterSchritt[] {
  if (!Array.isArray(steps) || steps.length === 0) return [];
  // Wie oft derselbe Name unter den Einzelschritten vorkommt — fuer die
  // ausgeschriebene Form.
  const namenZaehler = new Map<string, number>();
  for (const s of steps) {
    if (s.kind === "single" && s.stepType === "interval" && s.description?.trim()) {
      const n = s.description.trim();
      namenZaehler.set(n, (namenZaehler.get(n) ?? 0) + 1);
    }
  }
  const gefaltet: GefalteterSchritt[] = [];
  const pruefe = (s: WatchSingleStep, durchgaenge: number) => {
    if (s.stepType !== "interval") return;
    const name = s.description?.trim() ?? "";
    if (!name) return;
    const m = name.match(RE_SAETZE);
    const n = m ? Number(m[1]) : 0;
    const laeuft = Math.max(durchgaenge, namenZaehler.get(name) ?? 0);
    if (n >= 2 && laeuft < n) gefaltet.push({ name, n, laeuft });
  };
  for (const s of steps) {
    if (s.kind === "repeat") for (const k of s.steps ?? []) pruefe(k, Math.max(1, s.iterations ?? 1));
    else pruefe(s, 1);
  }
  return gefaltet;
}

/**
 * Traegt jede Belastung einen Namen, und ist kein Satz-Block in einen Schritt
 * gefaltet (gefalteteSchritte)? Fuer Trainingsarten ausserhalb der
 * Namenspflicht immer ok. In einer gekoppelten Einheit (lib/uhr/koppel.ts)
 * zaehlt die Sportart des Schritts: geprueft wird nur der Kraftteil.
 */
export function pruefeKraftStruktur(sport: string | null | undefined, steps: WatchStep[] | null | undefined): KraftStruktur {
  if (!sport || !Array.isArray(steps)) return { ok: true };
  const pflicht = steps.filter((st) => NAMENSPFLICHT.has((st.kind === "repeat" ? st.steps?.[0]?.sport : st.sport) ?? sport));
  if (pflicht.length === 0) return { ok: true };
  let belastungen = 0;
  let ohneNamen = 0;
  const zaehle = (s: WatchSingleStep) => {
    if (s.stepType !== "interval") return;
    belastungen += 1;
    if (!s.description?.trim()) ohneNamen += 1;
  };
  for (const s of pflicht) {
    if (s.kind === "repeat") for (const k of s.steps ?? []) zaehle(k);
    else zaehle(s);
  }
  const gefaltet = gefalteteSchritte(pflicht).map((g) => g.name.slice(0, 40));
  const teile: string[] = [];
  if (ohneNamen > 0) {
    teile.push(
      (ohneNamen === belastungen
        ? "Kein Belastungsschritt trägt einen Übungsnamen"
        : `${ohneNamen} von ${belastungen} Belastungsschritten tragen keinen Übungsnamen`) +
        " — auf der Uhr stünde dort nur „Interval“.",
    );
  }
  if (gefaltet.length > 0) {
    teile.push(
      `„${gefaltet[0]}“ fasst mehrere Sätze in einen Schritt — jeder Satz gehört als eigener Schritt auf die Uhr (Wiederholungsblock mit Übung und Pause).`,
    );
  }
  return teile.length === 0 ? { ok: true } : { ok: false, hinweis: teile.join(" ") };
}

/**
 * Der Hinweis, oder null — fuer Aufrufer, die nur anzeigen wollen.
 *
 * Eine leere Schrittfolge ergibt null: da ist noch nichts erzeugt, also auch
 * nichts falsch. Die Struktur entsteht erst beim Push.
 *
 * Mit `sport` kommt die Kraft-Pruefung dazu (Namen und Saetze); ohne bleibt
 * es bei der Wiederholungs-Treue — fuer Aufrufer, die die Sportart nicht
 * kennen.
 */
export function strukturHinweisOderNull(detail: string, steps: WatchStep[] | null | undefined, sport?: string | null): string | null {
  if (!steps || steps.length === 0) return null;
  const t = pruefeStrukturTreue(detail, steps);
  if (!t.treu) return t.hinweis;
  const k = pruefeKraftStruktur(sport, steps);
  return k.ok ? null : k.hinweis;
}
