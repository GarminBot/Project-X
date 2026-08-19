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

/**
 * Was der Athlet nach dem Trennen wissen muss.
 *
 * `uhrReste` sind Trainings, die wir bei Garmin NICHT mehr entfernen konnten
 * (Sitzung abgelaufen, Rate-Limit, Netzwerk). Ohne diese Zahl waere das
 * Trennen die naechste stille Falschaussage: die App zeigt danach nichts mehr
 * auf der Uhr an, waehrend die Eintraege dort tatsaechlich stehenbleiben — und
 * ohne Token kann sie NIE wieder etwas daran aendern.
 */
export type TrennErgebnis = { uhrReste: number };

export async function trenneVerbindung(
  userId: string,
  provider: ConnectionProvider,
): Promise<TrennErgebnis> {
  let uhrReste = 0;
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

  // ── GARMIN: ERST AUFRAEUMEN, DANN TRENNEN ─────────────────────────────────
  //
  // Die schwerste Folge des Trennens war nicht die Oberflaeche, sondern dass
  // gepushte Trainings PHYSISCH auf der Uhr stehenbleiben: nach
  // `deleteConnection` gibt es kein Token mehr, `restoreGarminSession`
  // scheitert, und weder `removeWorkoutFromWatch` noch `raeumeWatchWaisen`
  // koennen je wieder etwas entfernen. Der Athlet muesste sie von Hand in
  // Garmin Connect loeschen, ohne dass ihm das jemand sagt.
  //
  // Dieselbe Reihenfolge und dieselbe Best-effort-Begruendung wie beim
  // Polar-Zweig darueber: solange die Verbindung steht, kann noch beim
  // Anbieter aufgeraeumt werden — danach nie mehr. Ein Fehler dabei darf das
  // Trennen NIE verhindern; der Athlet hat es gedrueckt.
  if (provider === "garmin") {
    try {
      const { getPlannedWorkouts } = await import("./repo");
      const { todayIsoZurich } = await import("./time");
      const heute = todayIsoZurich();
      // Zwei Deckel, beide gegen die Laufzeit: nur Zeilen ab heute
      // (Vergangenes steht in Garmins Kalender ohnehin als erledigt) und
      // hoechstens 15. `removeStaleWatchEntries` macht pro Zeile bis zu zwei
      // sequenzielle Requests gegen eine inoffizielle Schnittstelle — ohne
      // Deckel laeuft eine Server Action mit vielen Einheiten ins Zeitlimit,
      // und dann bricht Vercel sie ab, bevor `deleteConnection` je laeuft.
      const aufDerUhr = (await getPlannedWorkouts(userId))
        .filter((z) => (z.garminWorkoutId || z.garminScheduleId) && z.date >= heute)
        .slice(0, 15);
      if (aufDerUhr.length > 0) {
        const { removeStaleWatchEntries } = await import("./garminWorkouts");
        await removeStaleWatchEntries(userId, aufDerUhr);
      }
    } catch (err) {
      console.warn("Garmin: Uhr-Aufraeumen beim Trennen fehlgeschlagen:", err);
    }
    const { getAthleteProfile, loescheGarminSnapshots, setzeUhrFelderZurueck, updateAthleteProfile } =
      await import("./repo");
    // Reihenfolge zwingend NACH removeStaleWatchEntries: das schreibt bei
    // Misserfolg in diese Liste. Erst auslesen — sie ist die einzige Quelle
    // dafuer, wie viel auf der Uhr stehenblieb — dann leeren, denn ohne Token
    // koennte sie nie abgearbeitet werden und laege ewig herum (samt einer
    // Profilabfrage bei jedem proaktiven Lauf).
    try {
      const prof = await getAthleteProfile(userId);
      uhrReste = Array.isArray(prof?.watchOrphans) ? prof.watchOrphans.length : 0;
    } catch {
      // Nur die Rueckmeldung, nie das Trennen.
    }
    await updateAthleteProfile(userId, { watchOrphans: null });
    await setzeUhrFelderZurueck(userId);
    await loescheGarminSnapshots(userId);
  }

  await deleteConnection(userId, provider);
  const source = SOURCE_BY_PROVIDER[provider];
  if (source) {
    await deleteActivitiesBySource(userId, source);
    await deleteHealthMetricsBySource(userId, source);
  }
  return { uhrReste };
}
