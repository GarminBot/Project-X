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

export function sliceByUserTurns<T extends StoredMessage>(history: T[], userTurns: number): T[] {
  let seen = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role !== "user") continue;
    seen++;
    if (seen >= userTurns) return history.slice(i);
  }
  return history;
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
