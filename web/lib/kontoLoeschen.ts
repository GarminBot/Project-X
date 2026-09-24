/**
 * Wann darf ein Konto sich selbst loeschen? (lib/actions.ts loescheEigenesKontoAction)
 *
 * Bis zum 24.09.2026 verlangte das Loeschen IMMER ein Passwort, geprueft ueber
 * Supabase. Wer sich nur mit Google anmeldet, HAT keins — er konnte sein
 * Konto nicht selbst loeschen, der einzige Umweg war "Passwort vergessen".
 * Das widerspricht der Datenschutzerklaerung ("Loeschung auf der
 * Profilseite") und Stravas API Policy 2.5.
 *
 * Die Regel jetzt: mit Passwort wie bisher das Passwort; ohne Passwort eine
 * FRISCHE Anmeldung (hoechstens 15 Minuten her). Die getippte E-Mail-Adresse
 * verlangt die Aktion in beiden Faellen. Die frische Anmeldung ersetzt das
 * Passwort als Beweis, dass wirklich die Person selbst am Geraet sitzt — und
 * nicht jemand vor einem offen gelassenen Laptop.
 *
 * Importfrei, damit der Test die Regel direkt ausfuehrt.
 */
export const FRISCHE_ANMELDUNG_MS = 15 * 60 * 1000;

export type LoeschFreigabe = { ok: true } | { ok: false; text: string };

export function pruefeLoeschFreigabe(p: {
  mitPasswort: boolean;
  /** Nur bei mitPasswort ausgewertet. */
  passwortStimmt: boolean | null;
  letzteAnmeldung: Date | null;
  jetzt: Date;
}): LoeschFreigabe {
  if (p.mitPasswort) {
    return p.passwortStimmt === true ? { ok: true } : { ok: false, text: "Das Passwort stimmt nicht." };
  }
  const alter = p.letzteAnmeldung ? p.jetzt.getTime() - p.letzteAnmeldung.getTime() : Number.POSITIVE_INFINITY;
  // Eine Minute Spielraum nach vorn: die Uhr von Supabase und unsere gehen
  // nicht auf die Millisekunde gleich, und eine Anmeldung "in der Zukunft"
  // ist in Wahrheit eine gerade eben.
  if (alter >= -60_000 && alter <= FRISCHE_ANMELDUNG_MS) return { ok: true };
  return {
    ok: false,
    text: "Zur Sicherheit: melde dich einmal ab und wieder mit Google an — danach kannst du dein Konto 15 Minuten lang ohne Passwort löschen.",
  };
}
