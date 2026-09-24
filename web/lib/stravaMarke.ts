/**
 * Was Stravas Markenrichtlinien fuer Strava-Daten verlangen, an EINER Stelle.
 *
 * Quelle: developers.strava.com/guidelines (gelesen am 24.09.2026) und die
 * API Policy 2.4 ("clear links for users to navigate to their Strava
 * accounts"). Verlangt ist ein Link zurueck zu Strava mit genau dem Text
 * "View on Strava" — lesbar und als Link erkennbar, fett, unterstrichen
 * oder in Stravas Orange. Bis zum 24.09.2026 gab es keinen einzigen.
 *
 * Die offiziellen Grafiken liegen seit dem 24.09.2026 in public/strava/,
 * byte-gleich aus Stravas Paketen (developers.strava.com/downloads/
 * 1.1-Connect-with-Strava-Buttons.zip und 1.2-Strava-API-Logos.zip). Die
 * Richtlinien verlangen sie nicht; wer sie zeigt, darf sie aber nicht
 * veraendern, und der Knopf muss zu Stravas Anmeldung fuehren
 * (oauth/authorize). Vorher stand ein nachgebauter Knopf in Stravas altem
 * Orange #FC4C02 da. tests/stravaMarke.test.mjs prueft die Pruefsummen.
 *
 * Nur Ziffern als Kennung: die Adresse entsteht aus Daten, die ein Anbieter
 * geliefert hat, und ein Link darf nie etwas anderes werden als der zu Strava.
 */
export const STRAVA_ORANGE = "#FC5200";
export const VIEW_ON_STRAVA = "View on Strava";

/**
 * Die offiziellen Grafiken mit ihrer Eigengroesse. Der Knopf ist genau so
 * hoch, wie die Richtlinien ihn verlangen (48 px bei 1x); als SVG bleibt er
 * auf jedem Bildschirm scharf. „Powered by Strava" gibt es schwarz fuer die
 * helle und weiss fuer die dunkle Fassung.
 */
export const STRAVA_GRAFIK = {
  verbinden: { src: "/strava/btn_strava_connect_with_orange.svg", breite: 237, hoehe: 48, alt: "Connect with Strava" },
  poweredHell: { src: "/strava/api_logo_pwrdBy_strava_horiz_black.svg", breite: 365, hoehe: 37, alt: "Powered by Strava" },
  poweredDunkel: { src: "/strava/api_logo_pwrdBy_strava_horiz_white.svg", breite: 365, hoehe: 37, alt: "Powered by Strava" },
} as const;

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
