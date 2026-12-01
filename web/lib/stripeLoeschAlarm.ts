// Scheitert beim Loeschen eines Kontos das Loeschen des Stripe-Kunden, laeuft
// ein Abo womoeglich weiter, und die Kundennummer ist mit der Zeile weg
// (Chlauslauf-Audit, 01.12.2026). Bis dahin stand es nur im Log. Jetzt geht
// ein Betriebsalarm mit der Kundennummer an den Betreiber, damit er bei Stripe
// von Hand kuendigen kann. Ohne Importe oben, damit ein Test es pruefen kann.

/** Wirft nie. Gibt zurueck, ob ein Alarm noetig war. */
export async function meldeStripeLoeschung(
  customerId: string,
  ergebnis: { ok: boolean; fehler?: string },
  alarm?: (art: string, text: string) => Promise<boolean>,
): Promise<boolean> {
  if (ergebnis.ok) return false;
  try {
    const senden = alarm ?? (await import("./opsAlarm")).sendeOpsAlarm;
    // Je Kunde eine eigene Art: sendeOpsAlarm meldet jede Art nur einmal am Tag.
    await senden(
      `stripe-kunde-${customerId}`,
      `Konto gelöscht, aber der Stripe-Kunde ${customerId} liess sich nicht löschen (${ergebnis.fehler ?? "unbekannter Grund"}). Ein Abo läuft womöglich weiter — bitte bei Stripe nachsehen und von Hand kündigen bzw. löschen.`,
    );
  } catch (err) {
    console.error(`[Stripe] Alarm zum Kunden ${customerId} nicht zugestellt:`, err);
  }
  return true;
}
