// Rollen in athlete_profiles.role — und was jede darf.
//
// Bis zum 03.11.2026 gab es ein einziges Admin-Konto, und zwei Fragen hatten
// deshalb dieselbe Antwort:
//
//   1. Wer sieht den Admin-Bereich (/admin, Finanzen, Export, Buchungen)?
//        → hatAdminZugang()
//   2. Wer ist der Betreiber: an wen gehen Freigaben, Berichte, Bewertungen
//      und Betriebsalarme per Telegram, und auf wessen Konto laufen die
//      Modellkosten des Marketings?
//        → nur die Rolle BETREIBER_ROLLE (lib/marketing/betreiber.ts,
//          getBetreiberTelegramZiele in lib/repo.ts)
//
// Seit Erich als Mitgruender den Admin-Bereich sieht, sind die beiden Fragen
// getrennt (Fynn: „er soll auch zugriff auf den admin bereich haben. vorallem
// auf die finanzen … so wie ich“). Mit der Rolle "admin" waere er auch
// Betreiber geworden: sein Konto ist aelter als Fynns, und der Betreiber ist
// das aelteste Konto dieser Rolle. Die Freigaben des Marketings, die
// Bewertungen und die Alarme waeren in seinen Coach-Chat gewandert.
//
// Wer den Zugang prueft, nimmt hatAdminZugang, nie `role === "admin"`
// (Waechter: tests/adminRollen.test.mjs). Ohne Imports, damit auch auth.ts
// und Client-Code es ohne Importkreis nehmen koennen.

/** Der Betreiber: Admin-Bereich, dazu Freigaben und Alarme per Telegram und das Kostenkonto des Marketings. */
export const BETREIBER_ROLLE = "admin";

/** Mitgruender: derselbe Admin-Bereich mit demselben zweiten Faktor — aber nichts per Telegram. */
export const MITGRUENDER_ROLLE = "mitgruender";

/** Sieht dieses Konto den Admin-Bereich? Den zweiten Faktor verlangt requireAdmin zusaetzlich. */
export function hatAdminZugang(role: string | null | undefined): boolean {
  return role === BETREIBER_ROLLE || role === MITGRUENDER_ROLLE;
}

/**
 * Nur der Betreiber — fuer Hinweise, die nur er umsetzen kann (Schluessel in
 * Vercel, Entwicklerportale, Hintergrund-Takt auf /verbindungen; Fynn:
 * „diese bemerkungen in gelb sollen nur in meinem konto erscheinen“).
 */
export function istBetreiber(role: string | null | undefined): boolean {
  return role === BETREIBER_ROLLE;
}

/** Die Beschriftung neben dem Namen auf /admin und /admin/technik — null fuer alle anderen Konten. */
export function rollenBeschriftung(role: string | null | undefined): string | null {
  if (role === BETREIBER_ROLLE) return "Admin";
  if (role === MITGRUENDER_ROLLE) return "Mitgründer";
  return null;
}
