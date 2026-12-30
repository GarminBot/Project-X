// Erzeugt die strukturierte Uhr-Form EINER Einheit — erst dann, wenn sie
// wirklich gebraucht wird (beim Push auf die Garmin-Uhr).
//
// WARUM AUSGELAGERT: Die Plan-Neuerstellung erzeugte diese Strukturen bisher
// für alle 14 Tage im Voraus, in demselben Modellaufruf. Gemessen machten sie
// 48-68 % des gesamten erzeugten JSON aus — der mit Abstand grösste Posten.
// Zusammen mit rund 36'000 Input-Tokens brauchte der Aufruf dadurch mehr als
// die 60 Sekunden, die Vercel einer Function zugesteht, und wurde mitten drin
// abgeschossen (live gemessen: 58,296 Sekunden, danach 499 "Client
// disconnected"). Der Athlet sah davon nichts ausser einer roten Meldung.
//
// Und der Aufwand war grösstenteils umsonst: gepusht wird immer nur eine
// einzelne Einheit, auf ausdrücklichen Wunsch. Für dreizehn andere Tage
// entstand eine vollständige Schrittstruktur, die nie jemand angesehen hat.
//
// NEBENEFFEKT, DER ETWAS BESSER MACHT: weil die Struktur jetzt bei Bedarf
// entsteht, ist JEDE Einheit pushbar — auch eine aus der zweiten Woche, die
// erst später ins Sieben-Tage-Fenster rutscht. Vorher hätte genau die keine
// Struktur mehr gehabt.
//
// MODELL UND REGELN BEWUSST UNVERÄNDERT: derselbe Modell-Tier wie bei der
// Planung und die Strukturregeln wortgleich aus lib/phasePlan.ts übernommen.
// Eine schwächere Variante hätte hier gespart, aber genau die Regression
// riskiert, die schon einmal gemeldet wurde ("es sollte genauer sein" — aus
// einer mehrschrittigen Einheit wurde ein einziger Block über die Gesamtdauer).

import type { VorgabeGroesse, WatchPlan, WatchSport, WatchStep } from "@/db/schema";
import { fremdeGroessen, fuehrtLautText, schritteOhneZiele, uhrGroessen } from "./fuehrendeVorgabe";
import { nenntKadenz, schritteOhneKadenz } from "./kadenz";
import { routeFuerAthlet } from "./llm/modellWahl";
import { rueckfallModellFuer } from "./llm/modelle";
import { schluesselVorhanden } from "./llm/aufruf";
import { strukturierterAufruf } from "./llm/strukturiert";
import { WATCH_STEPS_ARRAY_SCHEMA } from "./watchStepSchema";
import { pruefeKraftStruktur, pruefeStrukturTreue } from "./uhrStrukturTreue";
import { falscheZiele } from "./uhr/gegenprobeZiele";
import { bereinigeZiele, zielePlausibel } from "./uhr/zielPlausibilitaet";
import { ohnePaceBergauf } from "./uhr/bergaufZiel";
import { uhrTestOhneZiel } from "./uhr/testZiel";
import { istKoppel, KOPPEL_SPORTARTEN, koppelSportarten, leereRueckkehr, mitAusklang, mitSportarten, TEIL_NAME, teilName, type KoppelSportart } from "./uhr/koppel";
import {
  AUSDAUER,
  geschaetzteMinuten,
  normalisiereSchritte,
  nurDauerWiderspricht,
  schwereBefunde,
  strukturBefunde,
  uhrHinweis,
  vereinfachterPlan,
  vereinfachtHinweis,
  type StrukturBefund,
} from "./uhr/strukturPruefung";
import type { Schwellen, Verlust } from "./uhr/abbildung";
import { gespeicherterText } from "./ausgabeFilter";
import { bauePlan, type BauplanEingabe } from "./uhr/bauplan";
import { mitUmlauten } from "./umlaute";

// Ein einzelnes Workout ist klein (gemessen 90-280 Output-Tokens). Grosszügig
// gedeckelt, damit auch ein langer Kraft-Zirkel vollständig durchkommt.
// Seit dem 27.08. nur noch die UNTERGRENZE — das tatsaechliche Budget kommt
// aus dem Routing (siehe generateWatchSteps), damit ein Pflicht-Reasoning-
// Modell (GLM) Luft fuer seine Denk-Tokens hat.
const MAX_TOKENS = 2000;
// Deutlich unter dem 60-Sekunden-Deckel: hier laufen ggf. mehrere Workouts
// nacheinander, und danach kommen noch die Garmin-Requests.
const DEADLINE_MS = 20_000;

// Wortgleich aus lib/phasePlan.ts übernommen. Diese Regeln sind der eigentliche
// Wirkmechanismus, nicht das JSON-Schema: das Schema erzwingt nur die FORM
// (Zeit oder Distanz, gültige Schritttypen), nicht die inhaltliche Struktur.
export const WATCH_STRUCTURE_RULES =
  "- watchSteps muss ein ECHTES strukturiertes Workout sein, so wie es auf einer Sportuhr angezeigt würde. Nennt der Text eine Struktur wie \"45-50 Min locker, danach 6x100m Steigerungen mit vollständiger Erholung\", wird daraus exakt: ein warmup-Schritt (~45-50 Min, lockeres Ziel), ein repeat-Block (6x: interval-Schritt über 100m ohne enges Zeitziel + recovery-Schritt), optional cooldown falls genannt. Intervalle/Steigerungen/Sprints IMMER als eigene Schritte modellieren, nicht in die Gesamtdauer verrechnen; nur eine wirklich durchgehende Einheit ohne jede Struktur (Longrun, lockerer Dauerlauf) darf ein einzelner interval-Schritt über die Gesamtdauer sein.\n" +
  "- Kraft/Core/Cardio/HIIT/Yoga modellierst du als zeitbasierte Schritte MIT description je Übung, z.B. \"3x60s Plank, 60s Pause\" als repeat(3x: [interval 1 Min 'Plank', rest 1 Min 'Pause']) — die Uhr misst dann jede Halte- und Pausenzeit; reps-basierte Übungen als realistische Zeitschätzung mit der Wiederholungszahl in der description.\n" +
  // Gemessen am 21.09.2026 an den Kraft-Strukturen der Produktion: Saetze in
  // einen 12-Minuten-Schritt gefaltet ("Kniebeuge: 4 Saetze a 8-12 Wdh."),
  // Schritte ganz ohne Uebungsnamen, und Zielwerte wie "Puls 80-90" (die
  // "% 1RM" aus dem Text) oder "Watt 0-0". lib/uhrStrukturTreue.ts und
  // lib/uhr/zielPlausibilitaet.ts fangen das ab — die Regel hier soll es gar
  // nicht erst entstehen lassen.
  // Seit dem 23.09.2026 geht Kraft so auf die Garmin-Uhr, wie Garmin selbst
  // Kraft beschreibt (lib/uhr/garminKraft.ts): Uebung aus dem Katalog,
  // Wiederholungen statt Countdown. Dafuer braucht jeder Satz einen
  // erkennbaren Uebungsnamen und die Wiederholungszahl im Feld reps.
  "- KRAFT im Detail: JEDER SATZ ist ein eigener Schritt — pro Übung ein repeat-Block mit iterations = Anzahl Sätze, darin ein interval-Schritt und ein rest-Schritt (NIE recovery) für die Satzpause. Der interval-Schritt trägt: description = gängiger Übungsname zuerst (Kniebeuge, Kreuzheben, Ausfallschritt, Bulgarian Split Squat, Hip Thrust, Bankdrücken, Rudern, Klimmzug, Liegestütze, Plank, Dead Bug …), dann Zusätze; reps = Wiederholungen je Satz (bei '8-12' die 8); gewichtKg, wenn ein Gewicht genannt ist; durationMinutes = realistische Satzdauer. Halteübungen (Plank, Wandsitz, Hängen) ohne reps, mit durationMinutes. NIE mehrere Sätze in einen langen Schritt packen ('Kniebeuge: 4 Sätze, 12 Min' ist falsch). Kraft, Yoga und Pilates bekommen KEIN target.\n" +
  // 23.09.2026: der Athlet liest den Aufbau auf /plan (lib/uhr/aufbau.ts)
  // statt des ganzen Coach-Textes — "viel zu lange, und bei Krafttrainings
  // verstehe ich teils nicht, was ich machen muss". Dafuer braucht jede
  // Uebung einen sauberen Namen und einen knappen Hinweis getrennt von der
  // Uhr-Beschriftung.
  "- Bei Kraft/Core/HIIT/Yoga trägt jeder interval-Schritt zusätzlich: uebung = NUR der Übungsname, wie ihn ein Athlet sucht ('Kniebeuge', 'Bulgarian Split Squat', 'Pallof Press'), ohne Zahlen und ohne Zusätze; hinweis = der wichtigste Ausführungshinweis aus dem Text in höchstens 60 Zeichen ('kontrolliert absenken', '2 Wdh. in Reserve'), ohne Wiederholungen, Gewicht oder Dauer — die stehen in eigenen Feldern. 'pro Bein'/'pro Seite' gehört in die description, nicht in den hinweis.\n" +
  "- kurz: EIN Satz, höchstens 110 Zeichen, für den Athleten — worum es in der Einheit geht und wie sie sich anfühlen soll ('Maximalkraft Beine: schwer, aber sauber — zwei Wiederholungen in Reserve.'). Keine Zahlen aus dem Aufbau wiederholen, keine Quellen, keine Regel-Kennungen wie 'R-66'.\n" +
  "- Zielwerte sind IMMER absolute Werte in bpm, Watt oder min/km — nie Zonennummern (3-4), nie Anteile (0.6-0.7), nie Prozent (80-90 % 1RM) und nie 0. Passt kein Wert, dann KEIN target-Feld.\n" +
  // R-79 (19.11): am Berg sagt das Tempo nichts ueber die Anstrengung. Eine
  // feste Nachpruefung (lib/uhr/bergaufZiel.ts) nimmt ein Pace-Ziel bergauf
  // ohnehin weg — die Regel hier soll es gar nicht erst entstehen lassen.
  "- BERGAUF (Bergintervalle, Anstiege, Hügel): NIE ein pace-Ziel. Leistung (power), wenn Watt-Schwellen fürs Laufen bekannt sind und die Steigung höchstens 10 % ist; sonst heart_rate bei Intervallen ab 2-3 Min; sonst kein target. Die Anstrengung steht dann in der description ('Bergauf 4 Min, RPE 8–9'). Ausnahme nur das Laufband mit fester Steigung.\n" +
  // Der gemeldete Fehler vom 19.09.2026, woertlich: "10 Min Z1 einlaufen,
  // 28 Min Z2, DARIN 6 Antritte à 50 m mit vollen Pausen, letzte 10 Min
  // auslaufen" wurde zu warmup 10 / interval 28 / cooldown 10 — die sechs
  // Antritte fehlten ganz. Das Woertchen "darin" ist die Falle: es liest sich
  // wie eine Beschreibung des 28-Minuten-Blocks, meint aber eine Unterteilung.
  "- ACHTUNG bei \"darin\", \"eingestreut\", \"dazwischen\", \"mit\": das sind KEINE blossen Beschreibungen eines Blocks, sondern eine Unterteilung. \"28 Min Z2, darin 6 Antritte à 50 m mit vollen Pausen\" wird NICHT ein 28-Min-Schritt, sondern: Grundlagenanteil + repeat(6x: [interval 50 m 'Antritt' + recovery]) + Restanteil. Die Wiederholungszahl aus dem Text MUSS sich in den Schritten wiederfinden — wenn der Text 6 sagt, steht auf der Uhr 6x oder sechs Einzelschritte.\n" +
  "- Pro Schritt GENAU EINE Mass-Angabe: entweder durationMinutes (Zeit) ODER distanceMeters (Distanz), nie beides und nie keines von beidem. Eine Meterangabe ist distanceMeters (50 m Antritt = distanceMeters 50), Sekunden sind Dezimalminuten (20 Sek = 0.33, 30 Sek = 0.5) — NICHT auf eine ganze Minute aufrunden, das macht aus einer Steigerung ein Intervall.\n" +
  "- Zielwerte (target) pro Schritt nur setzen, wenn aus den Leistungsschwellen unten sinnvoll ableitbar — sonst weglassen (kein target-Feld). Wird dort \"Watt-Ziele bevorzugen\" genannt: bevorzuge type 'power' vor 'heart_rate'/'pace', wenn die passende Watt-Schwelle (FTP fürs Rad, Stryd-CP fürs Laufen) bekannt ist.\n" +
  // 2.1: das Kadenz-Zielband gehoert in die VORGABE ("Kadenz-Zielband als
  // Teil der Session-Vorgabe ausgeben"). NICHT als target: das SDK erlaubt
  // GENAU EIN Ziel je Schritt (WorkoutExecutableStepInput.target, Singular),
  // ein Kadenz-Ziel verdraengte also das Puls- oder Watt-Ziel — die primaere
  // Intensitaetssteuerung. Die description existiert auf beiden Schritt-Typen
  // und wird bereits durchgereicht; auf der Uhr steht dann "Z2 locker, 85-95
  // U/min" als Schrittname, das Puls-Ziel bleibt unangetastet.
  // Seit dem 24.12.2026 nur noch, wenn der Text sie nennt: dort steht eine Zahl nur, wenn sie bei ihm ankommt (R-150).
  "- KADENZ IN DER BESCHRIFTUNG: Nennt der Text der Einheit eine Kadenz als Zahl, haengst du bei den Schritten, fuer die sie gilt, das Kadenz-Zielband an die description (z.B. \"85-95 U/min\" am Rad, \"170-180 Schritte/min\" beim Laufen). Nennt er keine Zahl, schreibst du KEINE, auch wenn du eine uebliche kennst: sie wird bei ihm nicht aufgezeichnet. Sie ersetzt NIE ein target.\n" +
  // 07.11.2026, gemessen an 93 Strukturen der Produktion (lib/uhr/
  // strukturPruefung.ts): ein Long Run von 108 Min stand als 4x(5+3) = 32 Min
  // auf der Uhr, ein Peloton von 60 Min doppelt, drei Serien Ronnestad als
  // eine, Antritte vor statt nach der Grundlage, Aufwaermen in einem
  // Wiederholungsblock, "Kadenz 170-180" als Pulsziel, Rad-Watt in einem
  // Lauf. Die Pruefung faengt das ab — diese Regeln sollen es gar nicht erst
  // entstehen lassen.
  "- GANZE EINHEIT, RICHTIGE REIHENFOLGE: Die Schritte bilden die ganze Einheit ab, vom ersten bis zum letzten Meter, in der Reihenfolge, in der sie gelaufen oder gefahren wird: Aufwärmen zuerst, dann der Hauptteil; was 'danach', 'am Ende' oder 'zum Abschluss' kommt, steht hinten; der Ausklang zuletzt. Jeder Teil steht GENAU EINMAL da, nie doppelt. warmup nur am Anfang, cooldown nur am Ende, beide NIE in einem repeat-Block.\n" +
  "- DAUER: Die Summe aller Schritte (Wiederholungen mitgerechnet) ergibt die geplante Gesamtdauer (±10 %). Nennt der Text Blöcke INNERHALB einer langen Einheit ('Long Run mit 4×5 Min Kadenz-Blöcken, Rest gleichmässig Z2'), steht die übrige Grundlage als eigene Schritte davor und danach — die Blöcke allein sind nicht die Einheit. Nennt der Text selbst die Teildauern, gelten sie.\n" +
  // 20.11.2026: Noes "3 Saetze x 8x 40 s @ 300-320 W mit je 20 s locker" lag
  // als 3x [EIN Schritt "8x 40 s" ueber 6.4 Min] auf der Uhr — die Saetze als
  // Block, die Wiederholungen eines Satzes in einem Schritt. Das Schema kennt
  // nur eine Ebene Wiederholung; die Pruefung (lib/uhr/strukturPruefung.ts,
  // Befund "gefaltet") faengt es ab, diese Regel soll es verhindern.
  "- SÄTZE UND SERIEN (Sätze, Serien, Blöcke × Wiederholungen): '3 Serien à 13× 30 s hart / 15 s locker, 3 Min Rollen zwischen den Serien' oder '3 Sätze x 8x 40 s mit je 20 s locker, 4 Min zwischen den Sätzen' sind je Satz EIN repeat-Block mit ALLEN Wiederholungen des Satzes — drei repeat-Blöcke mit je 13 Durchgängen [interval 0.5 + recovery 0.25] bzw. je 8 Durchgängen [interval 0.67 + recovery 0.33], dazwischen je ein recovery-Schritt mit der Satzpause. NIE die Sätze zum repeat-Block machen und darin mehrere Wiederholungen in EINEN Schritt fassen: ein Schritt '8x 40 s' über 6 Min verlangt auf der Uhr 6 Min am Stück. Nie nur eine Serie und nie nur 3 Durchgänge.\n" +
  "- KADENZ (Schritte/min, U/min) ist nie ein target, auch kein Puls- oder Watt-Ziel. WATT beim Laufen nur aus der Lauf-Schwelle (Stryd-CP), beim Rad nur aus der FTP — Rad-Watt sind beim Laufen falsch und umgekehrt.";

const STEPS_SCHEMA = {
  type: "object",
  properties: {
    steps: WATCH_STEPS_ARRAY_SCHEMA,
    kurz: { type: "string", description: "Ein Satz, max. 110 Zeichen: worum es in der Einheit geht. Keine Zahlen aus dem Aufbau." },
  },
  required: ["steps", "kurz"],
  additionalProperties: false,
} as const;

// ── KOPPELTRAINING (23.12.2026) ─────────────────────────────────────────────
// Rad und danach Lauf, oder Kraft und danach eine Ausfahrt: dort traegt jeder
// Schritt seine Sportart (lib/uhr/koppel.ts). Schema und Regel gehen NUR bei
// einer solchen Einheit mit, im Nutzerteil: der Systemteil bleibt fuer alle
// derselbe und damit im Zwischenspeicher, und jede andere Einheit bekommt Wort
// fuer Wort denselben Auftrag wie vorher.
const KOPPEL_SCHEMA = (() => {
  const mitSport = <T extends { properties: object; required: readonly string[] }>(s: T) => ({
    ...s,
    properties: { sport: { type: "string", enum: [...KOPPEL_SPORTARTEN], description: "Sportart, in der dieser Schritt ausgeführt wird." }, ...s.properties },
    required: ["sport", ...s.required],
  });
  const [zeit, strecke, block] = WATCH_STEPS_ARRAY_SCHEMA.items.anyOf;
  const einzeln = [mitSport(zeit), mitSport(strecke)];
  const blockMitSport = {
    ...block,
    properties: { ...block.properties, steps: { ...block.properties.steps, items: { anyOf: einzeln } } },
  };
  return {
    ...STEPS_SCHEMA,
    properties: { ...STEPS_SCHEMA.properties, steps: { ...WATCH_STEPS_ARRAY_SCHEMA, items: { anyOf: [...einzeln, blockMitSport] } } },
  };
})();

const undListe = (namen: string[]) => (namen.length > 1 ? `${namen.slice(0, -1).join(", ")} und ${namen[namen.length - 1]}` : (namen[0] ?? ""));

const AUSKLANG_WORT: Partial<Record<KoppelSportart, string>> = { swimming: "ausschwimmen", cycling: "ausrollen", running: "austraben" };

export function koppelRegel(arten: readonly KoppelSportart[]): string {
  const ausklang = arten.filter((a) => AUSKLANG_WORT[a]).map((a) => `${AUSKLANG_WORT[a]} = ${a}`);
  return (
    `GEKOPPELTE EINHEIT aus ${undListe(arten.map((a) => TEIL_NAME[a]))}. Hier gilt zusätzlich:\n` +
    `- Jeder Schritt trägt sport, auch die Pausen: ${arten.map((a) => `${a} = ${TEIL_NAME[a]}`).join(", ")}.\n` +
    "- Die Teile stehen in der Reihenfolge, in der trainiert wird. Sagt die Beschreibung 'erst Rad, dann Kraft', kommt das Rad zuerst, auch wenn der Titel mit Kraft beginnt. Jeder Teil steht am Stück, ausser die Beschreibung wechselt ausdrücklich ab.\n" +
    "- Ein repeat-Block enthält nur EINE Sportart. Wechseln die Sportarten in Runden ab, schreibst du jede Runde einzeln aus.\n" +
    `- Aufwärmen darf am Anfang und Ausklang am Ende JEDES Teils stehen, wenn die Beschreibung es so nennt. Beides trägt die Sportart dieses Teils (${ausklang.join(", ")}).\n` +
    "- Die Regeln für Kraft (jeder Satz ein Schritt, reps, uebung, kein target) gelten nur im Kraftteil, Zielwerte und Kadenz nur in den anderen Teilen.\n" +
    "- Die geplante Gesamtdauer gilt für alle Teile zusammen.\n\n"
  );
}

export type WatchStepGenResult =
  | ({ ok: true; steps: WatchStep[] } & Pick<WatchPlan, "kurz" | "quelle" | "nurRahmen">)
  | { ok: false; error: string };

/**
 * Was an einem Entwurf nicht stimmt — getrennt nach Gewicht.
 *
 * `fehler` ist sicher falsch (lib/uhr/strukturPruefung.ts: Dauer, Aufwaermen
 * im Block, Beginn mit der Belastung, kein Hauptteil). `vermutungen` sind die
 * bisherigen Haken (Wiederholungszahl, Kraft-Namen, Zielwerte): sie loesen
 * einen zweiten Versuch aus, aber keinen dritten.
 */
export type EntwurfBewertung = {
  form: boolean;
  fehler: string[];
  vermutungen: string[];
  /** Der einzige Befund ist die geplante Dauer, und jede Zahl aus dem Text steht in den Schritten: Text und Dauer widersprechen sich. */
  nurDauer?: true;
};
const SAUBER: EntwurfBewertung = { form: true, fehler: [], vermutungen: [] };
const istSauber = (b: EntwurfBewertung) => b.form && b.fehler.length === 0 && b.vermutungen.length === 0;

/** Je kleiner, desto besser: Form zuerst, dann Fehler, dann Vermutungen. */
function rang(b: EntwurfBewertung): [number, number, number] {
  return [b.form ? 0 : 1, b.fehler.length, b.vermutungen.length];
}
function mindestensSoGut(a: EntwurfBewertung, b: EntwurfBewertung): boolean {
  const [x, y] = [rang(a), rang(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return true;
}

/**
 * Bis zu drei Entwuerfe — und jeder weitere SIEHT, was am vorigen falsch war.
 *
 * Bis zum 07.11.2026 lief hier mitSparModell: das guenstige Modell, bei
 * Befund dasselbe Ziel blind noch einmal mit dem starken, und dessen Ergebnis
 * ging auf die Uhr, auch wenn es denselben Fehler hatte. Der zweite Versuch
 * wusste nicht, WAS falsch war — und so kamen Erichs 32 Min fuer einen 108-
 * Min-Long-Run zweimal zustande.
 *
 *   1. guenstiges Modell, ohne Vorgabe;
 *   2. starkes Modell, mit den Befunden des ersten Entwurfs;
 *   3. starkes Modell noch einmal, mit den Befunden des zweiten — nur, wenn
 *      der beste Entwurf noch einen FEHLER hat (eine Vermutung allein ist
 *      keinen dritten Aufruf wert) und die Zeit reicht.
 *
 * Zurueck kommt der BESTE Entwurf, nicht der letzte. Ob der gut genug fuer die
 * Uhr ist, entscheidet der Aufrufer (ensureWatchPlan).
 */
export async function mitNachbesserung(
  modelle: { guenstig: string; stark: string },
  aufruf: (model: string, korrektur: string[]) => Promise<WatchStepGenResult>,
  bewerte: (steps: WatchStep[]) => EntwurfBewertung,
  opts: { zeitReicht: () => boolean; kontext: string },
): Promise<WatchStepGenResult> {
  const reihe = modelle.guenstig === modelle.stark ? [modelle.stark, modelle.stark] : [modelle.guenstig, modelle.stark, modelle.stark];
  let bester: { r: Extract<WatchStepGenResult, { ok: true }>; b: EntwurfBewertung } | null = null;
  let korrektur: string[] = [];
  let letzterFehler: string | null = null;
  for (let i = 0; i < reihe.length; i++) {
    if (i > 0 && !opts.zeitReicht()) {
      console.warn(`${opts.kontext}: keine Zeit fuer Versuch ${i + 1} — nehme den besten bisherigen Entwurf.`);
      break;
    }
    // Der dritte Entwurf ist eine KORREKTUR: nur mit einem Entwurf, dessen
    // Fehler man nennen kann. Zwei Fehlschlaege (Netz, Frist) wiederholt er
    // nicht blind — das kostete nur Zeit, die dem naechsten Training fehlt.
    if (i >= 2 && (!bester || (bester.b.form && bester.b.fehler.length === 0))) break;
    let r: WatchStepGenResult;
    try {
      r = await aufruf(reihe[i], korrektur);
    } catch (err) {
      r = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
    if (!r.ok) {
      letzterFehler = r.error;
      console.warn(`${opts.kontext}: Versuch ${i + 1} mit ${reihe[i]} fehlgeschlagen (${r.error}).`);
      continue;
    }
    const b = bewerte(r.steps);
    if (!bester || mindestensSoGut(b, bester.b)) bester = { r, b };
    if (istSauber(b)) return r;
    korrektur = b.form
      ? [...b.fehler, ...b.vermutungen]
      : ["Jeder Schritt braucht genau eine Massangabe (durationMinutes ODER distanceMeters, grösser 0), jeder repeat-Block mindestens einen Schritt."];
    console.warn(`${opts.kontext}: Entwurf ${i + 1} von ${reihe[i]} mit Befund — ${korrektur.join(" | ")}`);
  }
  if (bester) return bester.r;
  return { ok: false, error: letzterFehler ?? "Es konnte keine Uhr-Struktur abgeleitet werden." };
}

type AusCode = Extract<WatchStepGenResult, { ok: true }>;

/**
 * Die Schrittfolge ohne Modell (R-135, 25.12.2026): der Code liest sie aus dem Plantext (lib/uhr/bauplan.ts).
 *
 * Bis dahin baute jede Schrittfolge ein Modell, und die Pruefung sah nur einen Teil seiner Fehler: Steigerungen
 * ueber 20 s wurden 50 m, Antritte bekamen Watt, die niemand verlangt hatte, und in einer Dehneinheit standen
 * Uebungen, die der Coach nie genannt hat. Reicht der Text nicht, steht der Grund dabei, und das Modell baut.
 * Eigene Befunde gelten wie die eines Modell-Entwurfs: dann nicht.
 *
 * `textTreu`: der Entwurf traegt jede Zahl aus dem Text, nur die geplante Dauer passt nicht dazu.
 */
export function schritteAusText(params: BauplanEingabe): AusCode | { ok: false; grund: string; textTreu?: AusCode } {
  try {
    const b = bauePlan(params);
    if (!b.ok) return b;
    const wertung = bewerteEntwurf({ ...params, nurRahmen: b.nurRahmen, quelle: "code" }, b.steps);
    const befunde = [...(wertung.form ? [] : ["Massangabe"]), ...wertung.fehler, ...wertung.vermutungen];
    const fertig: AusCode = { ...b, quelle: "code" };
    return befunde.length === 0 ? fertig : { ok: false, grund: befunde.join(" "), ...(wertung.nurDauer ? { textTreu: fertig } : {}) };
  } catch (err) {
    // Ein Text, den der Leser nicht vertraegt, darf die Uhr nicht stilllegen.
    return { ok: false, grund: err instanceof Error ? err.message : String(err) };
  }
}

/** Bei Motocross und Aehnlichem: der Coach darf nicht sagen, der Ablauf liege Schritt fuer Schritt auf der Uhr. */
export const NUR_RAHMEN = "Auf der Uhr steht nur der Rahmen dieser Einheit. Was darin zu tun ist, steht im Plan.";

export async function generateWatchSteps(params: {
  title: string;
  detail: string;
  sport: WatchSport;
  /** Kurzfassung der Leistungsschwellen, damit Zielbereiche real sind statt geraten. */
  thresholds: string;
  /**
   * Der Athlet, dessen Einheit das ist.
   *
   * WAR BIS ZUM 19.09.2026 NICHT DA, und das hatte zwei Folgen, die beide
   * nicht auffielen: `api_usage.user_id` ist NOT NULL, der Insert warf also
   * bei jedem einzelnen Aufruf — und protokolliereNutzung faengt das im catch
   * ab. In der gesamten Produktionshistorie steht deshalb KEINE einzige Zeile
   * mit dem Label "uhr-schritte", obwohl 45 Strukturen so entstanden sind.
   * Unsichtbar waren damit die Kosten UND der Budget-Waechter.
   */
  userId?: string;
  /**
   * Die Leistungsschwellen als Zahlen — fuer die Plausibilitaet der Zielwerte
   * (lib/uhr/zielPlausibilitaet.ts). `thresholds` ist derselbe Stand als Text
   * fuer das Modell; ohne die Zahlen gelten die absoluten Grenzen.
   */
  schwellen?: Schwellen | null;
  /**
   * Die geplante Dauer der Einheit (planned_workouts.duration_min).
   *
   * BIS ZUM 07.11.2026 BEKAM DAS MODELL SIE NICHT. Es sah nur Titel und Text,
   * und wo der Text keine Gesamtdauer nannte, riet es: Noes "Fahrtspiel im
   * Z2-Deckel" (80 Min geplant) lag mit 60 Min auf der Uhr. Mit ihr wird
   * ausserdem geprueft, ob die Schritte die ganze Einheit sind.
   */
  durationMin?: number | null;
  /** Minuten im Zielbereich und wonach er steuert: beides braucht nur der Code (schritteAusText). */
  arbeitMin?: number | null;
  fuehrt?: VorgabeGroesse | null;
  /**
   * Bis wann (Date.now()-Zeit) die Erzeugung fertig sein muss. Ein weiterer
   * Versuch beginnt nur, wenn danach noch eine volle Frist bleibt.
   */
  bisMs?: number;
}): Promise<WatchStepGenResult> {
  // Zuerst der Code (R-135). Erst wenn der Text dafuer nicht reicht, das Modell.
  const ausCode = schritteAusText(params);
  if (ausCode.ok) return ausCode;
  console.info(`generateWatchSteps("${params.title}"): das Modell baut die Schritte — ${ausCode.grund}`);
  // Text und geplante Dauer widersprechen sich (2 Serien à 10×40/20 s neben «28 Min»): einer von beiden irrt. Das
  // Modell liest als Zweites. Findet es einen Ablauf, der zu Text UND Dauer passt, gilt der, sonst gilt der Text.
  // Bis zum 29.12.2026 ging in diesem Fall nur ein Block ueber die geplante Dauer auf die Uhr.
  const textTreu = ausCode.textTreu;

  // Guenstiges Modell mit Netz: aus einem fertigen detail-Text eine
  // Schrittfolge machen ist Umformen nach festem Schema, kein Abwaegen. Ob es
  // geklappt hat, ist maschinell pruefbar (bewerteEntwurf unten). Faellt die
  // Pruefung durch, laeuft das starke Modell — seit dem 07.11.2026 MIT den
  // Befunden des ersten Entwurfs, und bei einem verbleibenden Fehler ein
  // drittes Mal (mitNachbesserung). Hier stand vorher, der Athlet sehe "also
  // nie eine schlechtere Struktur": das stimmte nicht, das Ergebnis des
  // starken Modells ging ungeprueft auf die Uhr. Was jetzt danach passiert,
  // entscheidet ensureWatchPlan.
  // Mit userId (seit 19.09.2026): die Modellwahl des Athleten greift, der
  // Aufruf geht auf sein Budget, und er steht in der Kostenuebersicht. Vorher
  // stand hier `undefined` mit der Begruendung, die Schrittfolge haenge am
  // Trainingstext und nicht an der Person — das stimmt fuer die AUFGABE, nicht
  // fuer die Abrechnung.
  const routing = await routeFuerAthlet(params.userId, "profile_update", undefined, { fremdErlaubt: true });
  // Am GEWAEHLTEN Modell statt pauschal ANTHROPIC_API_KEY (Review-Befund
  // Phase 4): der alte Kopf-Guard haette diesen Pfad still stillgelegt,
  // sobald der Anthropic-Schluessel faellt — obwohl er laengst auf GLM laeuft.
  if (!schluesselVorhanden(routing.model)) return textTreu ?? { ok: false, error: `Kein Schluessel fuer ${routing.model} konfiguriert.` };
  const bewerte = (steps: WatchStep[]): EntwurfBewertung =>
    textTreu && gleicherAblauf(normalisiereSchritte({ sport: params.sport, steps }), normalisiereSchritte({ sport: params.sport, steps: textTreu.steps }), { ohneZiele: true })
      ? SAUBER
      : bewerteEntwurf(params, steps);
  const vomModell = await mitNachbesserung(
    // stark = das OpenRouter-GEGENMODELL, nicht mehr SONNET (Review-Befund
    // Phase 4): die Rueckfall-Kette landete sonst bei jedem Fehlschlag
    // automatisch bei Anthropic — am Budget-Waechter vorbei. Bei einem
    // Anthropic-Routing (Not-Schalter) ist das Gegenmodell null, guenstig ===
    // stark, und es bleibt bei hoechstens zwei Aufrufen desselben Modells.
    { guenstig: routing.model, stark: rueckfallModellFuer(routing.model) ?? routing.model },
    // MAX_TOKENS bleibt als Untergrenze (Muster aus lib/meal.ts): faellt das
    // geroutete Budget je unter den erprobten Wert, gewinnt der erprobte.
    (model, korrektur) => generateWatchStepsMitModell({ ...params, korrektur }, model, Math.max(routing.maxTokens, MAX_TOKENS)),
    bewerte,
    {
      // Ein weiterer Versuch nur, wenn danach noch eine volle Frist bleibt.
      zeitReicht: () => params.bisMs == null || params.bisMs - Date.now() > DEADLINE_MS + 3_000,
      kontext: `generateWatchSteps("${params.title}")`,
    },
  );
  return entscheide(textTreu, vomModell, (steps) => bewerteEntwurf(params, steps));
}

/**
 * Der Entwurf des Codes gegen den des Modells, wenn Text und geplante Dauer sich widersprechen: das Modell gewinnt nur
 * mit einem Ablauf ohne jeden Befund, also einem, der auch zur Dauer passt.
 */
export function entscheide(textTreu: AusCode | undefined, vomModell: WatchStepGenResult, bewerte: (steps: WatchStep[]) => EntwurfBewertung): WatchStepGenResult {
  if (!textTreu) return vomModell;
  return vomModell.ok && istSauber(bewerte(vomModell.steps)) ? vomModell : textTreu;
}

/**
 * Fuenf Haken, nicht einer: die FORM (nimmt das SDK die Schritte an?), die
 * GANZE EINHEIT (Dauer, Aufwaermen, Rahmen — lib/uhr/strukturPruefung.ts, seit
 * dem 07.11.2026), die TREUE (steht die im Text genannte Wiederholung drin?),
 * bei Kraft die NAMEN und SAETZE und die ZIELE (Schlagzahlen statt Zonen-
 * nummern, Lauf-Watt statt Rad-Watt). Die Treue fehlte bis zum 19.09.2026,
 * Namen und Ziele bis zum 21.09.2026.
 *
 * Gewertet wird die NORMALISIERTE Struktur — dieselbe, die auf die Uhr geht
 * (ensureWatchPlan normalisiert auf jedem Rueckgabeweg).
 */
export function bewerteEntwurf(
  params: { title?: string; detail: string; sport: WatchSport; durationMin?: number | null; schwellen?: Schwellen | null; nurRahmen?: true; quelle?: "code" },
  steps: WatchStep[],
): EntwurfBewertung {
  if (!istBrauchbareSchritte(steps)) return { form: false, fehler: [], vermutungen: [] };
  const n = normalisiereSchritte({ sport: params.sport, steps, ...(params.nurRahmen ? { nurRahmen: true } : {}), ...(params.quelle ? { quelle: params.quelle } : {}) });
  const befunde = strukturBefunde(n, { detail: params.detail, durationMin: params.durationMin, schwellen: params.schwellen });
  const fehler = befunde.filter((b) => b.schwer).map((b) => b.text);
  // Eine Dauer in der Grauzone ist eine Vermutung: ein Korrekturversuch mit
  // der Zahl, aber nie der Ersatz (lib/uhr/strukturPruefung.ts).
  const vermutungen: string[] = befunde.filter((b) => !b.schwer).map((b) => b.text);
  const treue = pruefeStrukturTreue(params.detail, n.steps);
  if (!treue.treu && !params.nurRahmen) vermutungen.push(treue.hinweis);
  const kraft = pruefeKraftStruktur(params.sport, n.steps);
  if (!kraft.ok) vermutungen.push(kraft.hinweis);
  const gekoppelt = koppelSportarten(params.title, params.detail);
  if (gekoppelt && !istKoppel(n)) {
    vermutungen.push(`Die Einheit besteht aus ${undListe(gekoppelt.map((a) => TEIL_NAME[a]))}, alle Schritte tragen aber dieselbe Sportart. Jeder Teil braucht eigene Schritte mit seinem sport.`);
  }
  const zurueck = gekoppelt ? leereRueckkehr(n, params.detail) : null;
  if (zurueck) {
    const [alt, neu] = [teilName(zurueck.davor.sport), teilName(zurueck.teil.sport)];
    vermutungen.push(
      `Nach dem Teil ${alt} steht noch einmal ein Schritt als ${neu}, ohne dass dort trainiert wird. Gehört er zu ${alt}, trägt er sport = ${zurueck.davor.sport} und kein Ziel von ${neu}. Er bleibt nur, wenn die Beschreibung wirklich dorthin zurück wechselt.`,
    );
  }
  if (!zielePlausibel(params.sport, n.steps, params.schwellen)) {
    vermutungen.push(
      "Mindestens ein Zielwert ist kein plausibles Band in bpm, Watt oder min/km (Zonennummer, Prozent, Kadenz oder Rad-Watt beim Laufen?) — dann lieber kein target.",
    );
  }
  // Bleibt es dabei, verliert der Schritt sein Ziel (bereinigeZiele): lieber keines als ein falsches.
  const amFalschenSchritt = new Set(falscheZiele(params.detail, n.steps, params.schwellen).values());
  if (amFalschenSchritt.size) vermutungen.push(`Ein Zielwert sitzt am falschen Schritt. ${[...amFalschenSchritt].join(". ")}. Jeder Schritt trägt nur das Ziel, das die Beschreibung für ihn nennt, sonst keines.`);
  const nurDauer = fehler.length === 0 && vermutungen.length === 1 && befunde.some((b) => b.textTreu);
  return { form: true, fehler, vermutungen, ...(nurDauer ? { nurDauer } : {}) };
}

/**
 * Prueft, was der Push spaeter ohnehin prueft (lib/uhr/garminGemeinsam.ts): jeder
 * Schritt braucht GENAU EINE Massangabe, Wiederholungsbloecke duerfen nicht
 * leer sein. Ein Modell, das das verfehlt, hat die Aufgabe nicht verstanden —
 * dann lieber gleich das starke Modell, als spaeter einen Push-Fehler auf
 * /plan anzuzeigen.
 */
function istBrauchbareSchritte(steps: WatchStep[]): boolean {
  if (steps.length === 0) return false;
  const einzelnOk = (s: { durationMinutes?: number | null; distanceMeters?: number | null }) => {
    const zeit = typeof s.durationMinutes === "number" && s.durationMinutes > 0;
    const dist = typeof s.distanceMeters === "number" && s.distanceMeters > 0;
    return zeit !== dist; // genau eine Angabe, nicht beide und nicht keine
  };
  for (const s of steps) {
    if (s.kind === "repeat") {
      if (!Array.isArray(s.steps) || s.steps.length === 0) return false;
      if (!(typeof s.iterations === "number" && s.iterations > 0)) return false;
      if (!s.steps.every(einzelnOk)) return false;
    } else if (!einzelnOk(s)) return false;
  }
  return true;
}

async function generateWatchStepsMitModell(
  params: {
    title: string;
    detail: string;
    sport: WatchSport;
    thresholds: string;
    userId?: string;
    durationMin?: number | null;
    /** Befunde des vorigen Entwurfs (mitNachbesserung) — leer beim ersten. */
    korrektur?: string[];
  },
  model: string,
  // Aus dem Routing (Review-Befund 27.08.): die Anhebung der intern-Route auf
  // 4000 stand sonst nur in modelRouting.ts, waehrend hier fest MAX_TOKENS
  // rausgingen — bei GLM (Pflicht-Reasoning zaehlt gegen dieselbe Grenze)
  // haette das die Schrittfolge abschneiden koennen. mitSparModell ruft
  // diesen Callback fuer BEIDE Modelle auf; fuer das Gegenmodell ist der
  // hoehere Wert unschaedlich (abgerechnet wird, was entsteht).
  maxTokens: number,
): Promise<WatchStepGenResult> {
  const gekoppelt = koppelSportarten(params.title, params.detail);

  // Eigener Controller statt AbortSignal.timeout(), damit der Abbruch im catch
  // zweifelsfrei erkennbar ist — siehe dieselbe Stelle in lib/phasePlan.ts.
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), DEADLINE_MS);

  try {
    const response = await strukturierterAufruf({
        // Streaming wie bisher — bei knappem max_tokens harmlos, und es haelt
        // diesen Pfad byte-gleich zu vorher.
        stream: true,
        signal: controller.signal,
        label: "uhr-schritte",
        // Ohne diese Zeile wirft der Insert in api_usage (user_id NOT NULL)
        // und protokolliereNutzung schluckt ihn — der Aufruf kostet dann Geld
        // und existiert nirgends. Genau so war es bis zum 19.09.2026.
        userId: params.userId,
        model,
        maxTokens,
        // Ohne dieses Feld denkt Sonnet 5 adaptiv — und Denk-Tokens zaehlen
        // gegen max_tokens. Beim hier knappen Budget haette das die
        // Schrittfolge abschneiden koennen (stop_reason "max_tokens", danach
        // scheitert JSON.parse), noch bevor die Frist ueberhaupt greift.
        // Denken ist hier auch sachlich entbehrlich: aus einem fertigen
        // detail-Text eine Schrittfolge machen ist Umformen, kein Abwaegen.
        // Fuer GLM greift das Feld nicht (nur Anthropic liest thinking) —
        // dort gilt das Pflicht-Reasoning mit effort low, und genau dafuer
        // ist das geroutete maxTokens die Luft.
        thinking: { type: "disabled" },
        system: [
          {
            type: "text",
            text:
              "Du übersetzt eine geplante Trainingseinheit in die Schrittfolge eines Garmin-Workouts. Antworte ausschliesslich über das vorgegebene Schema.\n\n" +
              WATCH_STRUCTURE_RULES,
            // Für alle Athleten und alle Einheiten identisch — jeder weitere
            // Aufruf liest den Block nur noch, statt ihn neu zu bezahlen.
            cache_control: { type: "ephemeral" },
          },
        ],
        schema: gekoppelt ? KOPPEL_SCHEMA : STEPS_SCHEMA,
        inhalt: [
          {
            art: "text",
            text:
              `Trainingsart auf der Uhr: ${params.sport}\n` +
              `Titel: ${params.title}\n` +
              (typeof params.durationMin === "number" && params.durationMin > 0
                ? `Geplante Gesamtdauer: ${params.durationMin} Min\n`
                : "") +
              `Beschreibung: ${params.detail}\n\n` +
              (gekoppelt ? koppelRegel(gekoppelt) : "") +
              `Leistungsschwellen des Athleten:\n${params.thresholds}\n\n` +
              (params.korrektur && params.korrektur.length > 0
                ? "Ein erster Entwurf dieser Einheit hatte diese Fehler — vermeide sie:\n" +
                  params.korrektur.map((k) => `- ${k}`).join("\n") +
                  "\n\n"
                : "") +
              "Erzeuge die Schrittfolge.",
          },
        ],
    });

    const raw = response.text;
    if (!raw) return { ok: false, error: `Leere Antwort (stop_reason=${response.stopReason}).` };

    const parsed = JSON.parse(raw) as { steps?: WatchStep[]; kurz?: unknown };
    const steps = gekoppelt ? mitAusklang(mitSportarten(parsed.steps ?? [], params.sport), params.sport, params.detail) : (parsed.steps ?? []);
    if (steps.length === 0) return { ok: false, error: "Es konnte keine Uhr-Struktur abgeleitet werden." };
    // Der Einzeiler ist eine Zugabe fuer die Anzeige — fehlt er oder ist er
    // uebermaessig lang, wird die Struktur deshalb nicht verworfen.
    const kurz = typeof parsed.kurz === "string" && parsed.kurz.trim() ? parsed.kurz.trim().slice(0, 160) : undefined;
    return { ok: true, steps, ...(kurz ? { kurz } : {}) };
  } catch (err) {
    console.error(`generateWatchSteps fehlgeschlagen für "${params.title}":`, err);
    return {
      ok: false,
      error: controller.signal.aborted
        ? "Die Uhr-Struktur konnte nicht rechtzeitig erstellt werden — bitte nochmal versuchen."
        : // Nie der rohe Fehler: er kann Modell oder Anbieter nennen (R-137) und steht oben im Log.
          "Die Uhr-Struktur konnte gerade nicht erstellt werden — bitte nochmal versuchen.",
    };
  } finally {
    clearTimeout(deadline);
  }
}

/** Was der Athlet liest, geht durch denselben Filter wie Titel und Beschreibung im Plan: am 24.11.2026 stand ein JSON-Block im Hinweis. */
const fuerDieUhr = (t: string) => mitUmlauten(gespeicherterText(t));
function lesbar<S extends WatchStep>(s: S): S {
  const mit = { ...s, ...(s.description ? { description: fuerDieUhr(s.description) } : {}) };
  if (mit.kind === "repeat") return { ...mit, steps: mit.steps.map(lesbar) };
  return { ...mit, ...("hinweis" in mit && mit.hinweis ? { hinweis: fuerDieUhr(mit.hinweis) } : {}) };
}

type UhrOpts = { schwellen?: Schwellen | null; fuehrt?: VorgabeGroesse | null };

/**
 * Was wirklich auf die Uhr geht: normalisiert und ohne Zielwerte, die dort nicht hingehoeren. Jeder Weg rechnet
 * hier, die gespeicherte Struktur genauso wie die frisch erzeugte. Die 21 unplausiblen Ziele vom 21.09.2026 lagen
 * alle in GESPEICHERTEN Strukturen; nur die Erzeugung zu pruefen liesse sie fuer immer stehen.
 */
export function wieAufDerUhr(plan: WatchPlan, row: { title: string; detail: string }, opts?: UhrOpts): { plan: WatchPlan; verluste: Verlust[] } {
  const norm = normalisiereSchritte(plan);
  // R-79 zuerst: bergauf nie ein Pace-Ziel — auch fuer Strukturen, die vor
  // der Regel gespeichert wurden.
  const berg = ohnePaceBergauf(norm, row.title);
  // Ein Leistungstest traegt auch auf der Uhr keinen Zielwert (lib/uhr/testZiel.ts) —
  // den Text bereinigt das Netz, die Schritte baut ein Modell mit den Schwellen.
  // Hat er nichts festgelegt, gilt die Kennzeichnung im Text («Puls unter 135 zur Kontrolle», R-149):
  // im Hauptteil zeigt die Uhr die fuehrende Groesse. Traegt kein Schritt sie, bleibt, was da ist.
  const lautText = opts?.fuehrt ? null : fuehrtLautText(row.detail);
  const nurEine =
    (opts?.fuehrt
      ? schritteOhneZiele(berg.plan, fremdeGroessen(opts.fuehrt))
      : lautText && uhrGroessen(berg.plan).includes(lautText)
        ? schritteOhneZiele(berg.plan, fremdeGroessen(lautText), true)
        : null) ?? berg.plan;
  const test = uhrTestOhneZiel(nurEine, row.title);
  // Mit dem Plantext: ein Puls- oder Watt-Ziel, das genau die Kadenz aus dem
  // Text ist ("170-180 Schritte/min"), ist kein Ziel.
  const b = bereinigeZiele(test.plan, opts?.schwellen, { kadenzText: row.detail });
  // Nennt der Text keine Kadenz-Zahl, traegt auch kein Schritt eine (R-150).
  return { plan: nenntKadenz(row.detail) ? b.plan : schritteOhneKadenz(b.plan), verluste: [...berg.verluste, ...test.verluste, ...b.verluste] };
}

/** Der WatchPlan aus dem, was Code oder Modell geliefert hat. */
const alsWatchPlan = (generated: Extract<WatchStepGenResult, { ok: true }>, sport: WatchSport): WatchPlan => ({
  sport,
  steps: generated.steps.map(lesbar),
  ...(generated.kurz ? { kurz: fuerDieUhr(generated.kurz) } : {}),
  quelle: generated.quelle ?? "modell",
  ...(generated.nurRahmen ? { nurRahmen: true } : {}),
});

/** Derselbe Ablauf? Schrittarten, Dauern, Strecken, Durchgaenge und Zielwerte zaehlen, die Beschriftung nicht. */
export function gleicherAblauf(a: Pick<WatchPlan, "steps">, b: Pick<WatchPlan, "steps">, opts?: { ohneZiele?: boolean }): boolean {
  const nah = (x: number | null | undefined, y: number | null | undefined, spiel: number) => (x ?? null) === (y ?? null) || (x != null && y != null && Math.abs(x - y) <= spiel);
  const pause = (t: string) => (t === "rest" ? "recovery" : t);
  const gleich = (x: WatchStep | undefined, y: WatchStep | undefined): boolean => {
    if (!x || !y || x.kind !== y.kind) return false;
    if (x.kind === "repeat" || y.kind === "repeat") return x.kind === "repeat" && y.kind === "repeat" && x.iterations === y.iterations && x.steps.length === y.steps.length && x.steps.every((s, i) => gleich(s, y.steps[i]));
    const [z, w] = [x.target, y.target];
    const spiel = z?.type === "pace" ? 0.02 : 1.5;
    return (
      pause(x.stepType) === pause(y.stepType) && nah(x.durationMinutes, y.durationMinutes, 0.02) && nah(x.distanceMeters, y.distanceMeters, 0.5) &&
      (opts?.ohneZiele || ((z?.type ?? null) === (w?.type ?? null) && nah(z?.min, w?.min, spiel) && nah(z?.max, w?.max, spiel)))
    );
  };
  return a.steps.length === b.steps.length && a.steps.every((s, i) => gleich(s, b.steps[i]));
}

const GROESSE = { heart_rate: "puls", pace: "tempo", power: "watt" } as const;

/**
 * Traegt die gespeicherte Struktur einen Zielwert, den der Text anders vorgibt? Ein anderer Wert derselben Groesse,
 * oder eine Groesse, die im Text nur zur Kontrolle steht («5:50–6:00/km, Watt 260–280 zur Kontrolle»). Nennt der Text
 * beide gleichrangig, ist jede richtig, und ein fehlendes Ziel ist kein falsches.
 */
function zielWiderspricht(alt: WatchPlan, neu: WatchPlan, detail: string, fuehrt: VorgabeGroesse | null | undefined): boolean {
  const flach = (p: WatchPlan) => p.steps.flatMap((s) => (s.kind === "repeat" ? s.steps : [s]));
  const [da, soll] = [flach(alt), flach(neu)];
  if (da.length !== soll.length) return false;
  const vorne = fuehrt ?? fuehrtLautText(detail);
  const steht = (wert: number, pace: boolean) => {
    const sek = Math.round(wert * 60);
    const zahl = pace ? `${Math.floor(sek / 60)}:${String(sek % 60).padStart(2, "0")}` : String(Math.round(wert));
    return new RegExp(`(?<![\\d.,:])${zahl}(?![\\d:])`).test(detail);
  };
  return da.some((s, i) => {
    const [x, y] = [s.target, soll[i].target];
    // Dem Einrollen gibt der Text selten einen eigenen Wert: «Puls-Deckel 166» meint den Hauptteil.
    if (!x || !y) return false;
    if (x.type !== y.type) return GROESSE[y.type] === vorne;
    const pace = x.type === "pace";
    return (["min", "max"] as const).some((k) => Math.abs(x[k] - y[k]) > (pace ? 0.02 : 1.5) && steht(y[k], pace));
  });
}

/**
 * Widerspricht die gespeicherte Struktur dem heutigen Text, und kann der Code ihn lesen? Dann kommt der Ablauf aus
 * dem Text zurueck, sonst null.
 *
 * Eine gespeicherte Struktur galt bis zum 29.12.2026 als richtig, solange keine Pruefung anschlug: vier Laeufe
 * steuerten auf der Uhr nach Watt, im Text nach Tempo. Der Code liest denselben Text ohne Kosten nochmals. Anders
 * gebaut ist noch nicht falsch: Steigerungen ohne Laenge im Text duerfen 100 m sein, wo der Code 20 s nimmt. Ersetzt
 * wird bei einem Befund, einer Dauer daneben oder einem falschen Zielwert, und immer der eine Block ueber die ganze
 * Dauer. Kraft bleibt aussen vor: dort unterscheiden sich vor allem die Uebungsnamen.
 */
export function neuerAblauf(
  row: { title: string; detail: string; watchEligible: boolean; watchPlan: WatchPlan | null; watchSport?: WatchSport | null; durationMin?: number | null; arbeitMin?: number | null },
  opts?: UhrOpts,
): WatchPlan | null {
  const da = row.watchPlan;
  if (!row.watchEligible || !da?.steps?.length || da.renntag) return null;
  const sport = row.watchSport ?? da.sport;
  if (!AUSDAUER.has(sport) && sport !== "other") return null;
  const r = schritteAusText({ title: row.title, detail: row.detail, sport, durationMin: row.durationMin, arbeitMin: row.arbeitMin, schwellen: opts?.schwellen, fuehrt: opts?.fuehrt });
  // Liegt nur der eine Block ueber die ganze Dauer dort, ist auch ein Ablauf besser, dem die geplante Dauer widerspricht.
  const bau = r.ok ? r : da.vereinfacht ? r.textTreu : undefined;
  if (!bau) return null;
  const neu: WatchPlan = { ...alsWatchPlan(bau, sport), nachgebaut: new Date().toISOString().slice(0, 10) };
  const [jetzt, vorher] = [wieAufDerUhr(neu, row, opts).plan, wieAufDerUhr(da, row, opts).plan];
  if (gleicherAblauf(jetzt, vorher)) return null;
  const [istMin, sollMin] = [vorher, jetzt].map((p) => geschaetzteMinuten(p, opts?.schwellen));
  // Verglichen wird mit dem Ablauf aus dem Text, er trifft die geplante Dauer: fuenf Steigerungen mit laengeren
  // Pausen sind bei «4–5 Steigerungen» so richtig wie vier. Ohne geplante Dauer sagt die Laenge allein nichts: «4×3 Min
  // an der Schwelle» laesst das Einlaufen offen, und eine falsche Zahl findet die Gegenprobe.
  const dauerSteht = (row.durationMin ?? 0) > 0;
  const falsch =
    !!da.vereinfacht ||
    (dauerSteht && Math.abs(istMin - sollMin) > Math.max(5, 0.15 * sollMin)) ||
    strukturBefunde(vorher, { detail: row.detail, durationMin: row.durationMin, schwellen: opts?.schwellen }).length > 0 ||
    // Vor der Bereinigung: danach fehlt der falsche Wert nur noch, und der richtige kaeme nie auf die Uhr.
    falscheZiele(row.detail, normalisiereSchritte(da).steps, opts?.schwellen).size > 0 ||
    zielWiderspricht(vorher, jetzt, row.detail, opts?.fuehrt);
  return falsch ? neu : null;
}

// Liefert den fertigen WatchPlan einer Zeile: entweder den bereits
// gespeicherten, oder einen frisch erzeugten. Der Aufrufer speichert ihn
// danach (`erzeugt`), damit ein zweiter Push nichts mehr kostet.
//
// SEIT DEM 07.11.2026 GEHT NUR AUF DIE UHR, WAS ZUM PLAN PASST. Vorher stand
// hier: "Gepusht wird trotzdem: eine grobe Struktur auf der Uhr ist besser als
// keine." Gemessen war sie nicht grob, sondern falsch — ein Long Run, den die
// Uhr nach 32 von 108 Minuten fuer beendet erklaerte, Antritte vor dem
// Einlaufen, das Aufwaermen dreimal. Jetzt gilt:
//   - JEDE Struktur wird normalisiert und gegen die ganze Einheit geprueft
//     (lib/uhr/strukturPruefung.ts) — die gespeicherte wie die erzeugte;
//   - mit FEHLER wird neu erzeugt (mitNachbesserung: bis zu drei Entwuerfe,
//     jeder kennt die Befunde des vorigen);
//   - bleibt ein Fehler, geht der ehrliche Ersatz auf die Uhr: EIN Block ueber
//     die geplante Dauer, und /plan sagt es (vereinfachterPlan);
//   - eine VERMUTUNG allein (Wiederholungszahl, Kraft-Namen,
//     lib/uhrStrukturTreue.ts) bleibt wie bisher: die Struktur geht mit
//     Hinweis auf die Uhr — der Athlet muss es WISSEN, sonst laeuft er los und
//     merkt es auf der Strecke (19.09.2026).
export async function ensureWatchPlan(
  row: {
    title: string;
    detail: string;
    watchEligible: boolean;
    watchPlan: WatchPlan | null;
    watchSport?: WatchSport | null;
    /** Geplante Dauer — fuer die Erzeugung, die Pruefung und den Ersatz. */
    durationMin?: number | null;
    /** Minuten im Zielbereich (planned_workouts.arbeit_min): entscheidet bei «4–5×5 Min» die Zahl. */
    arbeitMin?: number | null;
  },
  thresholds: string,
  userId?: string,
  opts?: {
    /**
     * Eine gespeicherte Struktur mit Befund verwerfen und neu erzeugen.
     *
     * `true` fuer den bewussten Einzel-Push (Klick auf /plan, Coach-Werkzeug):
     * dort hat jemand gerade diese eine Einheit gemeint, und ein Aufruf von
     * ein paar hundert Tokens ist die richtige Antwort auf "bau sie nochmal".
     *
     * `"einmal"` fuer den Bulk-Push: er laeuft bei jeder Planaenderung ueber
     * bis zu sieben Einheiten, und eine Struktur, die die Modelle nicht besser
     * hinbekommen, darf nicht bei jedem Lauf neue Aufrufe kosten. Wurde sie
     * schon einmal nachgebaut und hat sie weiter einen FEHLER, geht ohne
     * Modellaufruf der Ersatz auf die Uhr.
     */
    neuBeiUnvollstaendig?: boolean | "einmal";
    /**
     * Die Leistungsschwellen als Zahlen — fuer die Plausibilitaet der
     * Zielwerte (lib/uhr/zielPlausibilitaet.ts) und die geschaetzte Dauer von
     * Strecken. `thresholds` ist derselbe Stand als Text fuer das Modell.
     */
    schwellen?: Schwellen | null;
    /** Bis wann (Date.now()-Zeit) die Erzeugung fertig sein muss. */
    bisMs?: number;
    /** Wonach er diese Einheit steuert, wenn er es festgelegt hat (lib/uhr/struktur.ts vorgabeFuer): andere Ziele fallen weg. */
    fuehrt?: VorgabeGroesse | null;
    /**
     * Wer die Schritte erzeugt — Vorgabe generateWatchSteps. Gesetzt nur von
     * Tests (tests/uhrNachbesserung.test.mjs): so laesst sich der Weg "das
     * Modell liefert, aber falsch" ohne Modellaufruf pruefen, und dass Dauer
     * und Frist beim Modell ankommen.
     */
    erzeugen?: typeof generateWatchSteps;
  },
): Promise<
  | { ok: true; watchPlan: WatchPlan; erzeugt: boolean; strukturHinweis?: string; verluste?: Verlust[] }
  | { ok: false; error: string }
> {
  // JEDER Rueckgabeweg laeuft durch Normalisierung und Zielwert-Bereinigung (wieAufDerUhr).
  const fertig = (plan: WatchPlan, erzeugt: boolean, strukturHinweis: string | undefined) => {
    const { plan: bereinigt, verluste } = wieAufDerUhr(plan, row, opts);
    if (verluste.length > 0) {
      console.warn(`ensureWatchPlan: Zielwerte bereinigt fuer "${row.title}" — ${verluste.map((v) => v.text).join(" | ")}`);
    }
    return {
      ok: true as const,
      watchPlan: bereinigt,
      erzeugt,
      ...(strukturHinweis ? { strukturHinweis } : {}),
      ...(verluste.length > 0 || plan.nurRahmen
        ? { verluste: [...verluste, ...(plan.nurRahmen ? [{ art: "struktur" as const, text: NUR_RAHMEN }] : [])] }
        : {}),
    };
  };
  // Nur die SICHEREN Fehler entscheiden ueber Neubau und Ersatz; die Grauzone
  // der Dauer steht im Hinweis (hinweisVon) wie jede andere Vermutung.
  const fehlerVon = (plan: WatchPlan): StrukturBefund[] =>
    plan.vereinfacht
      ? []
      : schwereBefunde(strukturBefunde(normalisiereSchritte(plan), { detail: row.detail, durationMin: row.durationMin, schwellen: opts?.schwellen }));
  const hinweisVon = (plan: WatchPlan): string | undefined =>
    uhrHinweis({ detail: row.detail, durationMin: row.durationMin, watchPlan: plan }, opts?.schwellen) ?? undefined;
  /** Der Ersatz, wenn eine Struktur einen FEHLER hat — null ohne geplante Dauer. */
  const mitErsatz = (plan: WatchPlan, fehler: StrukturBefund[], nachgebaut?: string) => {
    const ersatz = vereinfachterPlan(
      { ...plan, ...(nachgebaut ? { nachgebaut } : {}) },
      row.title,
      row.durationMin,
      fehler.map((f) => f.text).join(" "),
    );
    if (!ersatz) return null;
    console.warn(`ensureWatchPlan: "${row.title}" geht vereinfacht auf die Uhr — ${ersatz.vereinfacht}`);
    return fertig(ersatz, true, vereinfachtHinweis(ersatz));
  };

  // Die gespeicherte Struktur, falls es eine gibt — sie bleibt bis zuletzt der
  // Rueckfall, auch wenn wir gerade versuchen, sie zu ersetzen.
  // Schritte eines Renntags gehoeren nur zu einer Rennzeile, und die kommt nicht bis hierher (lib/uhr/struktur.ts).
  const gespeichert = row.watchPlan && row.watchPlan.steps?.length > 0 && !row.watchPlan.renntag ? row.watchPlan : null;
  const ausText = gespeichert ? neuerAblauf(row, opts) : null;
  if (ausText) {
    console.info(`ensureWatchPlan: die gespeicherte Struktur von "${row.title}" widerspricht dem Text, der Code hat sie neu gebaut.`);
    return fertig(ausText, true, hinweisVon(ausText));
  }
  if (gespeichert) {
    // Auch eine GESPEICHERTE Struktur wird geprueft: sie kann vor einer
    // Pruefung entstanden sein (die 45 vom 19.09., die 16 vom 07.11.).
    const fehler = fehlerVon(gespeichert);
    const hinweis = fehler.length > 0 ? fehler.map((f) => f.text).join(" ") : hinweisVon(gespeichert);
    // Der Text ist auf der Uhr, nur die geplante Dauer sagt etwas anderes: ein Neubau aenderte daran nichts.
    const nurDauer = nurDauerWiderspricht({ detail: row.detail, durationMin: row.durationMin, watchPlan: gespeichert }, opts?.schwellen);
    const darfNeu =
      opts?.neuBeiUnvollstaendig === true || (opts?.neuBeiUnvollstaendig === "einmal" && !gespeichert.nachgebaut);
    if (!hinweis || nurDauer || !row.watchEligible) {
      return fertig(gespeichert, false, hinweis);
    }
    if (!darfNeu) {
      if (fehler.length > 0) {
        const ersatz = mitErsatz(gespeichert, fehler);
        if (ersatz) return ersatz;
      }
      return fertig(gespeichert, false, hinweis);
    }
    console.warn(`ensureWatchPlan: gespeicherte Struktur fuer "${row.title}" mit Befund, erzeuge neu — ${hinweis}`);
  }
  if (!row.watchEligible) {
    return { ok: false, error: "Diese Einheit ist nicht für die Uhr vorgesehen (Ruhetag oder fester externer Termin)." };
  }

  const sport = row.watchSport ?? row.watchPlan?.sport ?? "other";
  const generated = await (opts?.erzeugen ?? generateWatchSteps)({
    title: row.title,
    detail: row.detail,
    sport,
    thresholds,
    userId,
    schwellen: opts?.schwellen,
    durationMin: row.durationMin,
    arbeitMin: row.arbeitMin,
    fuehrt: opts?.fuehrt,
    bisMs: opts?.bisMs,
  });
  // Hat diese Erzeugung eine gespeicherte Struktur ERSETZT, traegt die neue
  // den Tag — daran erkennt der Bulk-Push, dass sein einer Versuch verbraucht
  // ist (siehe WatchPlan.nachgebaut in db/schema.ts).
  const nachgebaut = gespeichert ? new Date().toISOString().slice(0, 10) : undefined;
  if (!generated.ok) {
    // EIN NETZFEHLER DARF DEN NORMALFALL NICHT VERSCHLECHTERN: lag schon eine
    // Struktur vor, bleibt es bei ihr — ausser sie ist FALSCH, dann geht der
    // Ersatz. Ohne gespeicherte Struktur ist es ein Fehlschlag wie bisher; der
    // naechste Lauf versucht es erneut.
    if (gespeichert) {
      const fehler = fehlerVon(gespeichert);
      if (fehler.length > 0) {
        const ersatz = mitErsatz(gespeichert, fehler, nachgebaut);
        if (ersatz) return ersatz;
      }
      console.warn(`ensureWatchPlan: Neuversuch fuer "${row.title}" fehlgeschlagen (${generated.error}) — behalte die gespeicherte Struktur.`);
      return fertig(gespeichert, false, hinweisVon(gespeichert));
    }
    return { ok: false, error: generated.error };
  }
  const neu: WatchPlan = { ...alsWatchPlan(generated, sport), ...(nachgebaut ? { nachgebaut } : {}) };
  const fehler = fehlerVon(neu);
  if (fehler.length > 0) {
    const ersatz = mitErsatz(neu, fehler);
    if (ersatz) return ersatz;
    console.warn(`ensureWatchPlan: Struktur fuer "${row.title}" mit Fehler und ohne geplante Dauer — ${fehler.map((f) => f.text).join(" | ")}`);
  }
  const hinweis = fehler.length > 0 ? fehler.map((f) => f.text).join(" ") : hinweisVon(neu);
  if (hinweis) {
    console.warn(`ensureWatchPlan: Struktur unvollstaendig fuer "${row.title}" — ${hinweis}`);
  }
  return fertig(neu, true, hinweis);
}
