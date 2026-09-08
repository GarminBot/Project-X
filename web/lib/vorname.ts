// Der Vorname aus `users.name` — an EINER Stelle.
//
// ── WARUM EIN EIGENES MODUL FUER EINE ZEILE ────────────────────────────────
//
// Weil es die Zeile dreimal gab: in lib/briefing.ts (die Gruss-Regel des
// Morgengrusses), in lib/einrichtenAbschluss.ts (die Willkommensnachricht) und
// zuletzt haette das Dashboard eine vierte gebraucht. Genau dort war der
// Bruch sichtbar, den ein Testkonto am 08.09.2026 gezeigt hat: die Kopfzeile
// gruesste »Hallo, Lena Brunner.«, waehrend der Coach zwei Zeilen darunter
// »Hallo Lena« schrieb. Zwei Anreden fuer dieselbe Person auf demselben
// Bildschirm.
//
// Importfrei wie lib/oeffentlichePfade.ts und lib/fehlerText.ts: das Modul
// wird von Server-Seiten UND von Bibliotheken gebraucht, und ein Import in
// die falsche Richtung waere hier ein Zyklus.
//
// ── WAS ES NICHT TUT ───────────────────────────────────────────────────────
//
// Es raet nicht. »Anna-Lena Brunner« bleibt »Anna-Lena« (Bindestrich ist Teil
// des Vornamens), »van der Meer« wird nicht auseinandergenommen, und ein
// leerer Name gibt leer zurueck statt eines Platzhalters — der Aufrufer
// entscheidet, ob er dann ganz ohne Anrede schreibt.

/**
 * Der erste Wortteil eines Namens. Leerer String, wenn nichts brauchbar ist —
 * NIE ein erfundener Platzhalter, denn eine falsche Anrede ist schlimmer als
 * gar keine.
 */
export function vorname(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

/**
 * Vorname, oder null wenn keiner da ist — die Form, die eine Prompt-Regel
 * braucht ("er heisst exakt »…«" gegen "aus dem Athletenprofil").
 */
export function vornameOderNull(name: string | null | undefined): string | null {
  return vorname(name) || null;
}
