// Behauptet die Antwort des Coachs einen LAUFENDEN Wiedereinstieg, den es
// gerechnet nicht gibt?
//
// ── DER ANLASS (Audit Erich, 10.11.2026, F1/F9) ─────────────────────────────
// Der Coach begruendete am 10.11. den einen Qualitaetsreiz pro Woche mit dem
// "Wiedereinstieg" — bei einem Athleten ohne eine einzige Pause von 14 Tagen seit
// Mai. Das Wort kam aus dem Gedaechtnis (Eintraege vom August), und nichts pruefte
// es gegen die Trainingstage. Dieselbe Familie wie die Skelett-Behauptung
// (lib/engines/skelettBehauptung.ts): was die Antwort ueber einen ZUSTAND sagt,
// den der Code rechnet, wird gegen die Rechnung gelesen — und bei Widerspruch
// fasst die Schleife einmal nach.
//
// ── WAS ALS BEHAUPTUNG ZAEHLT ───────────────────────────────────────────────
// Nur Saetze, die sagen, der Athlet SEI im Wiedereinstieg ("du bist noch im
// Wiedereinstieg", "wegen deines Wiedereinstiegs", "in der Wiedereinstiegsphase").
// Nicht: Verneinungen ("kein Wiedereinstieg"), Vergangenes ("war", "ist
// abgeschlossen"), Bedingungen ("nach einer Pause von 14 Tagen waere …") und was
// in Anfuehrungszeichen steht — das sind Worte des Athleten.
//
// Reine Textpruefung, keine Datenbank. Ob ein Wiedereinstieg laeuft, sagt
// lib/wiedereinstieg.ts; hier wird nur gelesen.
//
// ── SEIT DER FUNDAMENTPHASE (11.11.2026) ────────────────────────────────────
// Zwei Zustaende statt einem: der kurze Wiedereinstieg (lib/wiedereinstieg.ts) und
// die Fundamentphase (lib/fundament.ts) mit den Arten "einsteiger" und
// "wiedereinstieg". "Du bist im Wiedereinstieg" stimmt, wenn einer der beiden das
// sagt. Neu geprueft wird die Behauptung einer Fundament- oder Vorsichtsphase, die
// gerechnet nicht laeuft.

import { standOhneRegel, type Wiedereinstieg } from "../wiedereinstieg";

/**
 * Die Fundamentphase, so weit die Pruefung sie braucht (lib/fundament.ts
 * fundamentSteuerungAus). Seit dem 11.11.2026: "du bist im Wiedereinstieg" stimmt
 * auch, wenn eine Fundamentphase der Art "wiedereinstieg" laeuft.
 */
export type FundamentStand = { laeuft: boolean; art: "einsteiger" | "wiedereinstieg" | null };

export type PhasenWiderspruch = {
  art: "wiedereinstieg" | "fundament";
  /** Der Satz der Antwort, der den Zustand behauptet (gekuerzt). */
  zitat: string;
  /** Was gerechnet gilt, in einem Satz. */
  stand: string;
};

function normalisiere(s: string): string {
  return s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss");
}

/** Was in Anfuehrungszeichen steht, sind zitierte Worte — meist die des Athleten. */
function ohneZitate(s: string): string {
  return s
    .replace(/«[^»]*»/g, " ")
    .replace(/„[^“”"]*[“”"]/g, " ")
    .replace(/"[^"]*"/g, " ")
    .replace(/\[\[[^\]]*\]\]/g, " ");
}

const BEHAUPTUNG = [
  /\b(?:im|in der|in deiner|in einer|waehrend des|waehrend deines|wegen des|wegen deines|durch den|dein|deinem|deinen|deines|noch|aktuellen|laufenden)\s+wiedereinstieg/,
  /\bwiedereinstiegsphase\b/,
  /\b(?:du bist|bist du|du giltst als|giltst du als|als)\s+(?:ein\s+|eine\s+)?wiedereinsteiger/,
  /\bwiedereinstieg\b[^.!?]{0,40}\b(?:laeuft|dauert noch|gilt noch|noch nicht (?:vorbei|abgeschlossen|durch|beendet))/,
];

const KEINE_BEHAUPTUNG = [
  // Verneint.
  /\b(?:kein|keine|keinen|keinem|nicht|nie|ohne)\b[^.!?]{0,30}wiedereinst/,
  // Vergangen oder abgeschlossen — auch "noch nicht ... " ist oben eine Behauptung, deshalb hier ohne "noch nicht".
  // Auch der Konjunktiv: "Waerst du im Wiedereinstieg, wuerde ich 60 % ansetzen".
  /wiedereinst[^.!?]{0,60}\b(?:ist abgeschlossen|abgeschlossen ist|ist vorbei|vorbei ist|ist beendet|beendet ist|hinter dir|gewesen|war|warst|waere|waerst|waeren|wuerde|wuerdest|wuerden|haette|haettest)\b/,
  /\b(?:war|warst|waere|waerst|waeren|wuerde|wuerdest|wuerden|haette|haettest)\b[^.!?]{0,40}wiedereinst/,
  // "Der Wiedereinstieg laeuft nicht mehr" — verneint NACH dem Wort.
  /wiedereinst[^.!?]{0,60}\bnicht mehr\b/,
  // Eine Regel oder Bedingung, keine Aussage ueber heute.
  /\b(?:falls|wenn|sobald|sollte|haettest|nach einer (?:laengeren )?pause|nach (?:\d+|zwei|drei) (?:tagen|wochen) pause|gilt nur|gilt erst|beginnt erst)\b/,
];

/**
 * Der Satz, in dem die Antwort einen laufenden Wiedereinstieg des Athleten
 * behauptet — oder null.
 */
export function behauptetWiedereinstieg(antwort: string): string | null {
  if (!/wiedereinst/i.test(antwort)) return null;
  // Je TEILSATZ: "Das war Absicht: im Wiedereinstieg kommt zuerst der Umfang" ist eine
  // Behauptung ueber heute, auch wenn davor ein "war" steht.
  for (const roh of ohneZitate(antwort).split(/(?<=[.!?:;])\s+|\s+[—–]\s+|\n+/)) {
    const satz = normalisiere(roh);
    if (!satz.includes("wiedereinst")) continue;
    if (KEINE_BEHAUPTUNG.some((r) => r.test(satz))) continue;
    if (BEHAUPTUNG.some((r) => r.test(satz))) return roh.trim().slice(0, 200);
  }
  return null;
}

// ── DIE FUNDAMENTPHASE ALS BEHAUPTUNG (11.11.2026) ──────────────────────────
//
// Dieselbe Familie: "du bist in der Fundamentphase" stimmt nur, wenn sie gerechnet
// laeuft (lib/fundament.ts). Eng gefasst — nur Saetze, die den Athleten IN der Phase
// sehen ("in deiner Fundamentphase", "die Vorsichtsphase laeuft noch"), nie das Wort
// allein: "Fundament" ist im Training ein gewoehnliches Wort ("ein Fundament legen").
// Gemessen vor dem Scharfschalten an allen Antworten des Coachs in der Produktion
// (nur lesend; CLAUDE-HISTORIE.md, Eintrag vom 11.11.2026).
const FUNDAMENT_WORT = /(?:fundament|vorsichts)phase/;

const FUNDAMENT_BEHAUPTUNG = [
  /\b(?:im|in der|in deiner|in einer|waehrend der|waehrend deiner|wegen der|wegen deiner|deine|deiner|laufenden?)\s+(?:fundament|vorsichts)phase/,
  /\b(?:fundament|vorsichts)phase\b[^.!?]{0,40}\b(?:laeuft|dauert noch|gilt noch|noch nicht (?:vorbei|abgeschlossen|durch|beendet))/,
];

const KEINE_FUNDAMENT_BEHAUPTUNG = [
  // Verneint.
  /\b(?:kein|keine|keinen|keinem|nicht|nie|ohne)\b[^.!?]{0,30}(?:fundament|vorsichts)phase/,
  /(?:fundament|vorsichts)phase[^.!?]{0,60}\bnicht mehr\b/,
  // Vergangen, abgeschlossen oder im Konjunktiv.
  /(?:fundament|vorsichts)phase[^.!?]{0,60}\b(?:ist abgeschlossen|abgeschlossen ist|ist vorbei|vorbei ist|ist beendet|beendet ist|geschafft|hinter dir|endet|endete|enden|gewesen|war|warst|waere|waerst|wuerde|wuerdest|haette|haettest)\b/,
  /\b(?:war|warst|waere|waerst|waeren|wuerde|wuerdest|wuerden|haette|haettest)\b[^.!?]{0,40}(?:fundament|vorsichts)phase/,
  // Eine Regel oder Bedingung, keine Aussage ueber heute.
  /\b(?:falls|wenn|sobald|sollte|gilt nur|gilt erst|beginnt erst)\b/,
];

/**
 * Der Satz, in dem die Antwort eine laufende Fundament- oder Vorsichtsphase des
 * Athleten behauptet — oder null.
 */
export function behauptetFundamentphase(antwort: string): string | null {
  if (!/(?:fundament|vorsichts)phase/i.test(antwort)) return null;
  for (const roh of ohneZitate(antwort).split(/(?<=[.!?:;])\s+|\s+[—–]\s+|\n+/)) {
    const satz = normalisiere(roh);
    if (!FUNDAMENT_WORT.test(satz)) continue;
    if (KEINE_FUNDAMENT_BEHAUPTUNG.some((r) => r.test(satz))) continue;
    if (FUNDAMENT_BEHAUPTUNG.some((r) => r.test(satz))) return roh.trim().slice(0, 200);
  }
  return null;
}

/**
 * Widerspricht die Antwort dem gerechneten Stand?
 *   - "Wiedereinstieg": nur wenn weder der kurze laeuft noch eine Pause besteht noch
 *     eine Fundamentphase der Art "wiedereinstieg" laeuft — sonst stimmt die Aussage.
 *   - "Fundamentphase": nur wenn gerechnet keine laeuft. Ohne Stand (`f` null) wird
 *     dazu nichts behauptet.
 */
export function phasenWiderspruch(
  antwort: string,
  w: Pick<Wiedereinstieg, "lage" | "text" | "datenKurz">,
  f: FundamentStand | null = null,
): PhasenWiderspruch | null {
  // Reichen die Daten nicht weit genug zurueck, ist "keiner" keine Aussage — dann gilt,
  // was der Athlet sagt, und die Antwort darf es wiederholen.
  const langerWiedereinstieg = f?.laeuft === true && f.art === "wiedereinstieg";
  if (w.lage === "keiner" && !w.datenKurz && !langerWiedereinstieg) {
    const zitat = behauptetWiedereinstieg(antwort);
    if (zitat) return { art: "wiedereinstieg", zitat, stand: standOhneRegel(w) };
  }
  if (f && !f.laeuft) {
    const zitat = behauptetFundamentphase(antwort);
    if (zitat) return { art: "fundament", zitat, stand: "Es laeuft keine Fundamentphase (gerechnet im Block \"## Fundamentphase\")." };
  }
  return null;
}

/**
 * Ein Phasen-Text des Neuaufbaus (Label, Fokus, Makro-Ausblick) ohne einen
 * Wiedereinstieg, den es gerechnet nicht gibt.
 *
 * Das Label schreibt das Modell frei, und es steht danach auf /plan und im Kontext
 * jedes Gespraechs: "Phase: Wiedereinstieg" laese der Coach am naechsten Tag als
 * Tatsache und begruendete den Plan damit — der Kreis, den der Audit vom
 * 10.11.2026 beschreibt, nur ueber das Label statt ueber das Gedaechtnis. Die
 * Chat-Pruefung (behauptetWiedereinstieg) sieht diesen Text nie.
 *
 * Im Label faellt das Wort weg ("Wiedereinstieg – Grundlagenaufbau" wird
 * "Grundlagenaufbau"; bleibt nichts, heisst die Phase "Aufbau"), im Fokus der Satz,
 * der es nennt. Laeuft einer, besteht eine Pause oder reichen die Daten nicht, bleibt
 * alles stehen.
 */
export function phasenTextOhneWiedereinstieg<T extends { label: string; focus: string }>(
  phase: T,
  w: Pick<Wiedereinstieg, "lage" | "datenKurz">,
  f: FundamentStand | null = null,
): T {
  if (w.lage !== "keiner" || w.datenKurz) return phase;
  // Eine laufende Fundamentphase der Art "wiedereinstieg" IST ein Wiedereinstieg.
  if (f?.laeuft && f.art === "wiedereinstieg") return phase;
  if (!/wiedereinst/i.test(phase.label + " " + phase.focus)) return phase;
  const label =
    phase.label
      .replace(/wiedereinst[a-zäöüß]*/gi, "")
      .replace(/\(\s*\)/g, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^[\s–—\-:·,/&+]+|[\s–—\-:·,/&+]+$/g, "")
      .replace(/^(?:nach|im|in der|und|mit)\s*$/i, "") || "Aufbau";
  const focus = phase.focus
    .split(/(?<=[.!?])\s+/)
    .filter((satz) => !/wiedereinst/i.test(satz))
    .join(" ")
    .trim();
  return { ...phase, label, focus };
}

/**
 * Der Vier-Wochen-Ausblick der LETZTEN Planung, solange seine Voraussetzung gilt.
 *
 * Beim Schreiben lief der Wiedereinstieg. Ist er seither vorbei, oder hat der Athlet der Pause
 * widersprochen, liest der naechste Neuaufbau sonst seine eigene alte Vorgabe als Tatsache: Am
 * 27.12.2026 stand "Umfang haelt an der Grenze von rund 180 Min" in der Anfrage, die den Plan von
 * genau dieser Grenze befreien sollte. Nennt eine Woche den Wiedereinstieg, den es nicht gibt, faellt
 * deshalb der GANZE Ausblick weg: Die Zahlen daneben haengen daran, ohne das Wort zu nennen.
 */
export function ausblickOhneWiedereinstieg<T extends { label: string; focus: string }>(
  ausblick: readonly T[],
  w: Pick<Wiedereinstieg, "lage" | "datenKurz">,
  f: FundamentStand | null = null,
): readonly T[] {
  return ausblick.some((woche) => phasenTextOhneWiedereinstieg(woche, w, f) !== woche) ? [] : ausblick;
}

/** Der Nachsatz fuer die Nachfass-Runde. */
export function phasenNachfassHinweis(p: PhasenWiderspruch): string {
  if (p.art === "fundament") {
    return (
      `Du schreibst: "${p.zitat}" — gerechnet gilt aber: ${p.stand} ` +
      `Eine Fundamentphase gilt nur, wenn der Block "## Fundamentphase" sie als AKTIV fuehrt, nie aus dem Gedaechtnis oder einem Phasen-Label. ` +
      `Schreib die Antwort ohne diese Begruendung neu.`
    );
  }
  return (
    `Du schreibst: "${p.zitat}" — gerechnet aus den Trainingstagen gilt aber: ${p.stand} ` +
    `Ein Wiedereinstieg gilt nur, wenn der Block "## Wiedereinstieg" ihn als aktiv fuehrt, nie aus dem Gedaechtnis. ` +
    `Schreib die Antwort ohne diese Begruendung neu: was fuer die Woche gilt, steht im Wochenvertrag, im Zyklus und in der Reiz-Bilanz.`
  );
}
