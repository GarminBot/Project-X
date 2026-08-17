// Eine Geräte-/Messenger-Verbindung trennen — samt der Daten, die daraus
// stammen.
//
// Lag bisher ausschliesslich in disconnectProviderAction (lib/actions.ts) und
// war damit an eine Browser-Sitzung gebunden: "trenn mal Strava, das doppelt
// meine Garmin-Einheiten" ging im Chat nicht. Der Ablauf selbst hat mit dem
// Formular aber nichts zu tun — er hängt nur an userId und provider. Deshalb
// hier, damit Formular UND Coach-Werkzeug dieselbe Logik nutzen, statt sie zu
// verdoppeln (und beim nächsten neuen Anbieter eine der beiden zu vergessen).
//
// BEWUSST NICHT hier: das VERBINDEN. Das braucht entweder einen
// OAuth-Weiterleitungsablauf oder ein Passwort (Garmin) — beides gehört in den
// Browser und nicht in einen Chatverlauf.

import {
  deleteActivitiesBySource,
  deleteConnection,
  deleteHealthMetricsBySource,
  getConnection,
  type ConnectionProvider,
} from "./repo";

// provider -> source-Label in activities/health_metrics, damit beim Trennen
// auch importierte Daten dieser Quelle gelöscht werden (Datenhoheit,
// KONZEPT.md §3.2 — bei Strava zusätzlich sauberer, weil deren API Agreement
// keine unbegrenzte Aufbewahrung nach Verbindungstrennung vorsieht).
//
// WICHTIG beim Ergänzen einer neuen Quelle: der Eintrag hier gehört zwingend
// dazu, sonst überleben ihre Aktivitäten und Gesundheitswerte das Trennen der
// Verbindung und tauchen später ohne zugehöriges Konto wieder auf. Der Name
// muss exakt der sein, unter dem der Sync schreibt (siehe
// lib/sourcePriority.ts DEFAULT_SOURCE_PRIORITY).
export const SOURCE_BY_PROVIDER: Partial<Record<ConnectionProvider, string>> = {
  strava: "Strava",
  garmin: "Garmin",
  whoop: "Whoop",
  oura: "Oura",
  polar: "Polar",
  suunto: "Suunto",
  apple_health: "Apple Health",
};

export async function trenneVerbindung(userId: string, provider: ConnectionProvider): Promise<void> {
  // Polar verlangt ein ausdrückliches Abmelden, bevor die Verbindung
  // verschwindet — und zwar nicht nur aus Höflichkeit: unsere "member-id" ist
  // die userId, und Polar lehnt eine zweite Registrierung mit derselben
  // member-id mit 409 ab. Ohne diesen Schritt könnte derselbe Athlet später
  // KEIN anderes Polar-Konto mehr verbinden. Der Aufruf widerruft laut Polars
  // Spezifikation zugleich das Token.
  //
  // Best-effort: schlägt er fehl (Netzwerk, bereits widerrufen), wird die
  // Verbindung trotzdem getrennt — der Athlet hat "Trennen" gedrückt, und
  // das muss in jedem Fall wirken.
  if (provider === "polar") {
    try {
      const conn = await getConnection(userId, "polar");
      if (conn?.accessTokenEnc && conn.externalId) {
        const { decrypt } = await import("./vault");
        const { deregisterPolarUser } = await import("./polar");
        await deregisterPolarUser(decrypt(conn.accessTokenEnc), conn.externalId);
      }
    } catch (err) {
      console.warn("Polar-Abmeldung beim Trennen fehlgeschlagen:", err);
    }
  }

  await deleteConnection(userId, provider);
  const source = SOURCE_BY_PROVIDER[provider];
  if (source) {
    await deleteActivitiesBySource(userId, source);
    await deleteHealthMetricsBySource(userId, source);
  }
}
