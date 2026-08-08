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

export type StoredMessage = { role: "user" | "assistant"; content: string };

// Schneidet den Verlauf auf die letzten N Athleten-Nachrichten (plus alles,
// was danach kam) zu.
//
// Eine feste Zeilenzahl war hier das falsche Mass: proaktive Coach-Nachrichten
// zählen mit, obwohl der Athlet gar nichts geschrieben hat. Nach einem Tag mit
// Training, Morgen-Briefing und Nährstoff-Check bestand ein 12-Zeilen-Fenster
// fast nur noch aus diesen Nachrichten — vom eigentlichen Gespräch war nichts
// mehr übrig, und der Coach wirkte vergesslich.
// Wie viele FRÜHERE Wortwechsel des Athleten im Kontext bleiben. Bewusst
// zentral: der Wert stand vorher zweimal getrennt im Code (Konstante im
// Web-Pfad, nacktes Literal im Messenger-Pfad), und die beiden Kanäle wären
// beim nächsten Ändern auseinandergelaufen.
export const COACH_USER_TURNS = 6;

// Obergrenze des GESTUFTEN Fensters (siehe sliceByUserTurns).
export const COACH_USER_TURNS_MAX = 12;

export function sliceByUserTurns<T extends StoredMessage>(history: T[], userTurns: number): T[] {
  let seen = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role !== "user") continue;
    seen++;
    if (seen >= userTurns) return history.slice(i);
  }
  return history;
}

/**
 * Dasselbe Fenster, aber es RUTSCHT NICHT bei jedem Turn — es springt in Stufen.
 *
 * WARUM: Prompt-Caching ist ein Byte-Prefix-Vergleich. Ein gleitendes Fenster
 * schneidet bei JEDEM Turn den aeltesten Wortwechsel weg, sobald es voll ist —
 * damit aendert sich die erste Nachricht im Kontext jedes Mal, und der
 * Breakpoint auf dem Verlauf kann zwischen zwei Anfragen NIE gelesen werden.
 * Er wird nur geschrieben (mit Aufschlag) und nie abgeholt.
 *
 * Gestuft heisst: es wird erst geschnitten, wenn das Fenster `max` ueberschreitet,
 * und dann gleich um `min` Wortwechsel. Zwischen zwei Schnitten ist der
 * Schnittpunkt konstant, der Prefix also byte-identisch — der Cache trifft.
 *
 * Beispiel mit min 6 / max 12:
 *   10 Wortwechsel -> alle 10 (kein Schnitt noetig)
 *   13 Wortwechsel -> die letzten 7   (6 verworfen)
 *   18 Wortwechsel -> die letzten 12  (6 verworfen, SELBER Schnittpunkt)
 *   19 Wortwechsel -> die letzten 7   (12 verworfen, neuer Schnittpunkt)
 * Der Schnittpunkt bewegt sich also nur jeden sechsten Turn statt jeden.
 *
 * Nebeneffekt, der in dieselbe Richtung zeigt: das Fenster ist nie KLEINER als
 * bisher (min statt fix 6) und meistens groesser. Die dokumentierte Beschwerde
 * lautete "der Coach verliert den Faden" — kuerzen waere der falsche Weg.
 */
export function sliceSteppedByUserTurns<T extends StoredMessage>(
  history: T[],
  min: number = COACH_USER_TURNS,
  max: number = COACH_USER_TURNS_MAX,
): T[] {
  const gesamt = history.reduce((n, m) => n + (m.role === "user" ? 1 : 0), 0);
  if (gesamt <= max) return history;

  // Wie viele der aeltesten Wortwechsel fallen weg — immer ein Vielfaches von
  // `min`, damit der Schnittpunkt zwischen den Stufen stehenbleibt.
  const verworfen = Math.ceil((gesamt - max) / min) * min;
  return sliceByUserTurns(history, gesamt - verworfen);
}

export function toAlternatingMessages(history: StoredMessage[]): StoredMessage[] {
  const cleaned = history.filter((m) => m.content.trim().length > 0);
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
