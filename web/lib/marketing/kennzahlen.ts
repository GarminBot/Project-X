// Die Stripe-Gebuehr und die Schreibweise von Franken — rein, ohne Datenbank.
//
// Bis zum 28.12.2026 rechnete diese Datei auch Kosten je Abo, Rohertrag und
// Bilanz fuer das Marketing-Team. Geblieben ist, was /admin/finanzen braucht.

/** Stripe Schweiz, Karten: 2.9 % + 30 Rappen (Stand Oktober 2026). TWINT ist guenstiger — so wird die Gebuehr eher zu hoch geschaetzt als zu tief. */
export const STRIPE_PROZENT = 0.029;
export const STRIPE_FIX_RAPPEN = 30;

/** Nur fuer Zeiten, in denen Stripes Buchungsliste nicht lesbar ist (lib/finanzen.ts). */
export function stripeGebuehrRappen(betragRappen: number): number {
  return betragRappen > 0 ? Math.round(betragRappen * STRIPE_PROZENT) + STRIPE_FIX_RAPPEN : 0;
}

/** Franken mit Apostroph, wie auf /admin — "1'234.50 CHF". */
export function chf(rappen: number): string {
  const betrag = Math.abs(Math.round(rappen));
  const ganz = Math.floor(betrag / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  const rest = (betrag % 100).toString().padStart(2, "0");
  return `${rappen < 0 && betrag > 0 ? "−" : ""}${ganz}.${rest} CHF`;
}
