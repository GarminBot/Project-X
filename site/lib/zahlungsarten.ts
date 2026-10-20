/**
 * Die Zahlungsarten ganz unten in der Fusszeile (Entscheid Fynn, 20.10.2026:
 * „ganz unten in der Fusszeile die Zahlungsarten … die logischen und groessten
 * wie auf anderen Websites“, als echte Logos). Unter den Preisen stehen sie
 * seither nicht mehr.
 *
 * NUR, WAS IN STRIPE EINGESCHALTET IST. Sonst steht hier ein Logo, das der
 * Athlet an der Kasse nicht findet. Stand 20.10.2026 laut Fynn: TWINT, Karte
 * (Visa, Mastercard, American Express), Apple Pay, Google Pay. PayPal ist aus,
 * PostFinance gibt es ueber Stripe nicht. Was die Kasse wirklich anbietet,
 * zeigt die App auf /admin/technik unter „Kasse und Zahlungsarten“. Wer dort
 * etwas ein- oder ausschaltet, aendert diese Liste mit.
 *
 * Die Logos sind die Zeichen der Anbieter, unveraendert aus Shopifys
 * payment_icons (MIT, Herkunft und Lizenz in public/zahlung/LIZENZ.txt).
 * Nie selbst zeichnen, nie umfaerben: tests/zahlungsarten.test.mjs prueft
 * jede Datei gegen ihren Fingerabdruck.
 */
export const ZAHLUNGSARTEN: readonly { name: string; datei: string }[] = [
  { name: "TWINT", datei: "twint.svg" },
  { name: "Visa", datei: "visa.svg" },
  { name: "Mastercard", datei: "master.svg" },
  { name: "American Express", datei: "american_express.svg" },
  { name: "Apple Pay", datei: "apple_pay.svg" },
  { name: "Google Pay", datei: "google_pay.svg" },
];
