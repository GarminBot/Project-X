// Wer die Runclubs sieht.
//
// Auf Wunsch des Betreibers (23.09.2026) ist das Feature vorerst NUR fuer ihn
// sichtbar — wie /admin: kein Menuepunkt, die Seiten antworten mit 404, und
// /freunde verweist nicht darauf. Was schon gebaut ist (Overlay im Plan,
// Kontext, Eintraege), bleibt unangetastet: ohne Mitgliedschaft entsteht
// ohnehin nichts, und Mitglied kann nur werden, wer die Seite sieht.
//
// Ein Schalter, eine Stelle. Auf `false` ist das Feature fuer alle offen —
// dann verschwindet nur die Admin-Pruefung, sonst aendert sich nichts.
//
// Eigenes Modul OHNE Importe, damit ein Waechter-Test es ohne Datenbank lesen
// kann und die Navigation (Client-Komponente) es mitziehen darf.

export const RUNCLUBS_NUR_ADMIN = true;

/** Sieht dieser Athlet die Runclubs? `istAdmin` liefert der Aufrufer (Server) bzw. das Layout (Nav). */
export function darfRunclubsSehen(istAdmin: boolean): boolean {
  return RUNCLUBS_NUR_ADMIN ? istAdmin : true;
}
