/**
 * Was Stravas Markenrichtlinien fuer Strava-Daten verlangen, an EINER Stelle.
 *
 * Quelle: developers.strava.com/guidelines (gelesen am 24.09.2026) und die
 * API Policy 2.4 ("clear links for users to navigate to their Strava
 * accounts"). Verlangt ist ein Link zurueck zu Strava mit genau dem Text
 * "View on Strava" — lesbar und als Link erkennbar, fett, unterstrichen
 * oder in Stravas Orange. Bis zum 24.09.2026 gab es keinen einzigen.
 *
 * Die offiziellen Grafiken ("Powered by Strava", "Connect with Strava")
 * liegen noch nicht im Repo; sie kommen aus Stravas Markenpaket
 * (RELEASE-CHECKLISTE.md, Abschnitt 5).
 *
 * Nur Ziffern als Kennung: die Adresse entsteht aus Daten, die ein Anbieter
 * geliefert hat, und ein Link darf nie etwas anderes werden als der zu Strava.
 */
export const STRAVA_ORANGE = "#FC5200";
export const VIEW_ON_STRAVA = "View on Strava";

const NUR_ZIFFERN = /^\d{1,20}$/;

/** Die Einheit bei Strava — nur fuer Einheiten, die von Strava stammen. */
export function stravaAktivitaetUrl(a: { source?: string | null; externalId?: string | null }): string | null {
  if (a.source?.trim().toLowerCase() !== "strava") return null;
  const id = a.externalId?.trim() ?? "";
  return NUR_ZIFFERN.test(id) ? `https://www.strava.com/activities/${id}` : null;
}

/** Das Strava-Profil des Athleten (connections.external_id der Strava-Verbindung). */
export function stravaAthletUrl(externalId?: string | null): string | null {
  const id = externalId?.trim() ?? "";
  return NUR_ZIFFERN.test(id) ? `https://www.strava.com/athletes/${id}` : null;
}
