// Bringt einen gespeicherten Chatverlauf in eine Form, die die Messages-API
// sicher akzeptiert: streng abwechselnd user/assistant, beginnend mit user.
//
// WARUM DAS NÖTIG IST (live in Produktion beobachtet):
// Der gespeicherte Verlauf ist KEIN sauberer Dialog. Es landen dort auch
// Nachrichten, die ohne Gegenstück entstehen:
//   - proaktive Coach-Nachrichten (Post-Workout, Morgen-Briefing,
//     Nährstoff-Check) → mehrere assistant-Einträge hintereinander
//   - Nachrichten des Athleten, die NIE beantwortet wurden, weil der Aufruf
//     fehlschlug → mehrere user-Einträge hintereinander
//
// Der zweite Fall ist eine Falle, die sich selbst verstärkt: schlägt ein
// Aufruf einmal fehl, bleibt eine unbeantwortete Nachricht im Verlauf, und
// jeder weitere Versuch schickt eine noch schiefere Abfolge — der Chat
// bleibt dauerhaft kaputt, egal was der Athlet schreibt. Genau dieses Muster
// gab es in anderer Form schon einmal (eine leer gespeicherte Antwort, die
// jeden Folgeaufruf brach) und ist damals per Hand in der Datenbank
// bereinigt worden. Diesmal wird es strukturell verhindert.
//
// Zusammengelegt statt weggeworfen: aufeinanderfolgende Nachrichten
// derselben Rolle werden zu EINER zusammengefasst, es geht also kein Inhalt
// verloren.

import { ohneCodeMarker } from "./chatMarker";

export type StoredMessage = { role: "user" | "assistant"; content: string };

/**
 * Sicherheitsgrenze fuer den mitgeschickten Verlauf, in ZEICHEN.
 *
 * ── WARUM DAS FRUEHERE FENSTER WEG IST ─────────────────────────────────────
 * Bis hierher lief der Verlauf durch ein Fenster von sechs Athleten-Wortwechseln
 * (rund 2'000 Tokens), und was dabei herausfiel, wurde von einem ZWEITEN
 * Modellaufruf zu ein paar Stichpunkten verdichtet. Gemessen am aktivsten Konto:
 * ~10'400 Tokens Verlauf wurden auf ~1'700 Tokens Fenster plus ~176 Tokens
 * Paraphrase eingedampft — ein Verhaeltnis von 50:1, und zwar als Paraphrase,
 * nicht als Auszug: was das verdichtende Modell nicht hineinschrieb, war weg.
 *
 * Das war eine reine Kostenmassnahme aus der Zeit, als jeder Aufruf bei
 * Anthropic lag. Nachgerechnet an den echten Rechnungszeilen:
 *   voller 4-Tage-Verlauf statt Fenster+Verdichtung ≈ +8'700 Tokens
 *     · DeepSeek Flash ueber DeepInfra ($0.08/Mio.) → +$0.0007 pro Nachricht
 *     · bei 20 Nachrichten am Tag → rund 0.20 $ im Monat
 *   derselbe Aufschlag auf Haiku 4.5 waere ~5 $, auf Sonnet 5 ~10 $ im Monat.
 * Fuer 20 Rappen die Haelfte des Gespraechs wegzuwerfen, lohnt nicht.
 *
 * ── WAS DIESE GRENZE NOCH SOLL ─────────────────────────────────────────────
 * Die eigentliche Begrenzung macht schon die Abfrage (getCoachMessages: 4 Tage,
 * hoechstens 80 Zeilen); der beobachtete Maximalwert liegt bei 37'425 Zeichen.
 * Diese Grenze ist das zweite Netz darunter — sie greift nur, wenn jemand
 * aussergewoehnlich viel schreibt, und verhindert dann vor allem, dass ein
 * RUECKFALL auf Claude (Fehler oder Frist, siehe lib/llm/chatAufruf.ts) mit
 * einem riesigen Verlauf zum Anthropic-Preis abgerechnet wird.
 *
 * Geschnitten wird an einer Nachrichtengrenze, nie mitten im Text: ein halber
 * Satz im Verlauf ist schlechter als eine Nachricht weniger.
 */
export const VERLAUF_MAX_ZEICHEN = 60_000;

/**
 * Die juengsten Nachrichten, bis die Zeichengrenze erreicht ist.
 *
 * NEBENEFFEKT, DER IN DIESELBE RICHTUNG ZEIGT: das ist fuer das Prompt-Caching
 * sogar guenstiger als das alte Fenster. Ein Fenster ueber die letzten N
 * Wortwechsel verschiebt seinen Anfang bei jedem Zug, der Prefix aendert sich
 * also staendig. Hier wandert der Anfang erst, wenn eine Nachricht aus dem
 * 4-Tage-Fenster der Abfrage faellt — dazwischen wird nur hinten angehaengt,
 * und der Breakpoint auf der vorletzten Nachricht kann tatsaechlich treffen.
 */
export function begrenzeVerlauf<T extends StoredMessage>(
  history: T[],
  maxZeichen: number = VERLAUF_MAX_ZEICHEN,
): T[] {
  let summe = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    summe += history[i].content.length;
    if (summe > maxZeichen) {
      // Diese Nachricht passt nicht mehr — sie und alles davor faellt weg.
      // i + 1 statt i: lieber eine Nachricht zu wenig als eine angeschnittene.
      return history.slice(i + 1);
    }
  }
  return history;
}

export function toAlternatingMessages(history: StoredMessage[]): StoredMessage[] {
  // Ohne die Marker, die nur der Code setzt ([[rpe: …]], [[link: …]]) — das
  // Modell soll sie nicht nachahmen (lib/chatMarker.ts, ohneCodeMarker).
  const cleaned = history
    .map((m) => ({ ...m, content: ohneCodeMarker(m.content) }))
    .filter((m) => m.content.trim().length > 0);
  const merged: StoredMessage[] = [];

  for (const message of cleaned) {
    const last = merged[merged.length - 1];
    if (last && last.role === message.role) {
      last.content = `${last.content}\n\n${message.content}`;
      continue;
    }
    merged.push({ role: message.role, content: message.content });
  }

  // Die API verlangt, dass das Gespräch mit einer user-Nachricht beginnt.
  // Führende assistant-Einträge (z.B. eine proaktive Nachricht als ältester
  // Eintrag im Fenster) würden es sonst brechen.
  while (merged.length > 0 && merged[0].role === "assistant") {
    merged.shift();
  }

  return merged;
}
