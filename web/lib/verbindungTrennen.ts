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

import type { PerformanceSettings } from "@/db/schema";
import {
  deleteActivitiesBySource,
  deleteConnection,
  deleteHealthMetricsBySource,
  deleteHealthkitTresor,
  deleteGarminTresor,
  deleteMealsBySource,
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
  wahoo: "Wahoo",
  coros: "Coros",
  zwift: "Zwift",
  mywhoosh: "MyWhoosh",
  apple_health: "Apple Health",
  health_connect: "Health Connect",
  google_health: "Google Health",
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

/**
 * Beim Trennen die Schwellenwerte entfernen, die AUS GARMIN stammen.
 *
 * uebernehmeSchwellenwerte (lib/garminMetrics.ts) schreibt FTP,
 * Laktatschwellen-Puls und Schwellenpace aus dem taeglichen Schnappschuss ins
 * Profil und vermerkt in `performanceSettings.__garmin`, welcher Wert von dort
 * kam. Genau diese Notiz macht den Unterschied zwischen "der Athlet hat den
 * Wert selbst gesetzt" und "wir haben ihn uebernommen".
 *
 * Ohne diesen Schritt ueberlebten die uebernommenen Werte das Trennen: die
 * Aktivitaeten und Gesundheitsdaten waren weg, aber die Trainingszonen liefen
 * unveraendert auf einer Schwelle weiter, die niemand mehr aktualisiert und
 * die der Athlet nie eingetragen hat — und er haette nicht erkennen koennen,
 * woher sie stammt.
 *
 * Selbst gesetzte Werte bleiben unangetastet: entfernt wird nur, was in
 * __garmin steht UND heute noch denselben Wert traegt. Hat der Athlet einen
 * uebernommenen Wert inzwischen ueberschrieben, ist es seiner.
 *
 * "Heute" heisst: im Moment des Schreibens, unter der Sperre von
 * aendereLeistungsschwellen. Bis zum 17.10.2026 wurde das Profil vorher
 * gelesen und das Ergebnis danach zurueckgeschrieben. Der Coach trennt Garmin
 * ueber update_athlete_settings (verbindungTrennen) — setzte er in derselben
 * Antwort eine Schwelle (update_performance_settings, die Werkzeugaufrufe
 * laufen parallel), war sie nach dem Trennen weg.
 */
async function entferneGarminSchwellen(userId: string): Promise<void> {
  try {
    // Dynamisch wie im Garmin-Zweig unten: lib/repo.ts zieht das halbe Schema
    // mit, und diese Datei wird auch aus Pfaden importiert, die es nicht
    // brauchen.
    const { aendereLeistungsschwellen } = await import("./repo");
    await aendereLeistungsschwellen(userId, (bisher) => {
      const settings = bisher as Record<string, unknown> | null;
      const vonGarmin = settings?.__garmin as Record<string, number> | undefined;
      if (!settings || !vonGarmin) return null;

      const neu: Record<string, unknown> = { ...settings };
      delete neu.__garmin;
      for (const [feld, wert] of Object.entries(vonGarmin)) {
        if (neu[feld] === wert) delete neu[feld];
      }
      return neu as PerformanceSettings;
    });
  } catch (err) {
    // Nur die Aufraeumarbeit, nie das Trennen selbst.
    console.error("Garmin-Schwellenwerte konnten nicht entfernt werden:", err);
  }
}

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

  // Google Health: die Freigabe bei Google zurueckziehen. Ohne diesen Schritt
  // stuende sniixx im Google-Konto des Athleten weiter unter "Apps mit
  // Zugriff", obwohl wir kein Token mehr haben — eine Behauptung, die nicht
  // mehr stimmt. Best-effort wie bei Polar: der Widerruf darf das Trennen
  // nicht verhindern.
  if (provider === "google_health") {
    try {
      const conn = await getConnection(userId, "google_health");
      if (conn?.refreshTokenEnc || conn?.accessTokenEnc) {
        const { decrypt } = await import("./vault");
        const { revokeGoogleHealthToken } = await import("./googleHealth");
        // Das Refresh-Token widerrufen entwertet auch alle Zugriffs-Tokens.
        await revokeGoogleHealthToken(decrypt((conn.refreshTokenEnc ?? conn.accessTokenEnc)!));
      }
    } catch (err) {
      console.warn("Google-Health-Widerruf beim Trennen fehlgeschlagen:", err);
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
    await entferneGarminSchwellen(userId);
    // Offiziell verbunden: bei Garmin abmelden. NACH dem Raeumen der Uhr (das
    // braucht das Token noch) und VOR deleteConnection. Garmin verlangt es —
    // sonst schickte es weiter Gesundheitsdaten eines Athleten, der getrennt
    // hat. Tut beim alten Weg nichts und wirft nie.
    const { meldeOffiziellAb } = await import("./garminOffiziell");
    await meldeOffiziellAb(userId);
    // Was Garmin schon geschickt hat und noch nicht verarbeitet ist, legte sonst
    // nach dem Loeschen wieder Einheiten an.
    const { leereEingang } = await import("./garminEingang");
    await leereEingang(userId);
  }

  // ── FERN-ZIELE: dieselbe Reihenfolge wie oben ────────────────────────────
  //
  // Was wir bei Intervals.icu, Wahoo oder COROS angelegt haben, laesst sich nur
  // solange entfernen, wie der Zugang noch da ist. Danach steht es fuer immer
  // in ihrem Kalender bzw. ihrer Plan-Bibliothek, ohne dass ihnen das jemand
  // sagt. Bei Wahoo sind es zwei Eintraege je Einheit (Plan und Termin) —
  // umso wichtiger, dass sie hier wegkommen.
  //
  // Die Kennung des Ziels ist hier dieselbe wie die des Anbieters; sobald das
  // einmal nicht mehr gilt, gehoert daraus eine Zuordnung statt einer Menge.
  if (provider === "intervals" || provider === "wahoo" || provider === "coros") {
    const { entferneAllesVomZiel } = await import("./uhr/zieleLauf");
    // uhrReste sind ausdruecklich die, die NICHT weggekommen sind.
    uhrReste += (await entferneAllesVomZiel(userId, provider)).reste;
  }

  // ── COROS: FREIGABE ZURUECKZIEHEN (Referenz 3.4) ─────────────────────────
  //
  // NACH dem Abraeumen der geplanten Einheiten (oben — das braucht noch ein
  // gueltiges Token) und VOR deleteConnection (danach ist keines mehr da).
  // Zieht Zugriffs- und Refresh-Token zurueck; COROS pusht dann auch keine
  // Trainings mehr fuer einen Athleten, der uns nichts mehr geben will.
  // Best-effort wie bei Polar: der Athlet hat "Trennen" gedrueckt, das muss
  // in jedem Fall wirken.
  if (provider === "coros") {
    try {
      const conn = await getConnection(userId, "coros");
      if (conn?.accessTokenEnc) {
        const { decrypt } = await import("./vault");
        const { deauthorizeCoros } = await import("./coros");
        await deauthorizeCoros(decrypt(conn.accessTokenEnc));
      }
    } catch (err) {
      console.warn("COROS-Abmeldung beim Trennen fehlgeschlagen:", err);
    }
  }

  // ── STRAVA: FREIGABE ZURUECKZIEHEN (31.10.2026) ──────────────────────────
  //
  // Stravas Standardstufe hat nur zehn Plaetze (lib/stravaKapazitaet.ts),
  // und Strava zaehlt jede nicht zurueckgezogene Freigabe weiter — auch eines
  // getrennten Kontos. Ohne diesen Schritt waere die App bei Strava voll,
  // waehrend unsere Zaehlung freie Plaetze sah. Ein frisches Token, weil das
  // gespeicherte nach sechs Stunden abgelaufen ist. Best effort.
  if (provider === "strava") {
    try {
      const { frischesToken } = await import("./anbieterZugang");
      const { deauthorizeStrava } = await import("./strava");
      await deauthorizeStrava(await frischesToken(userId, "strava"));
    } catch (err) {
      console.warn("Strava-Freigabe beim Trennen nicht zurueckgezogen:", err);
    }
  }

  // Telegram: das Menue des Athleten (/heute, /woche …) aus dem Chat nehmen —
  // danach sieht er wieder /start und /link, wie jeder unverknuepfte Chat.
  // Best-effort wie oben: das Trennen muss in jedem Fall wirken.
  if (provider === "telegram") {
    try {
      const conn = await getConnection(userId, "telegram");
      if (conn?.externalId) {
        const { entferneChatBefehle } = await import("./telegramProfil");
        const grund = await entferneChatBefehle(conn.externalId);
        if (grund) console.warn("Telegram-Menue beim Trennen nicht entfernt:", grund);
      }
    } catch (err) {
      console.warn("Telegram-Menue beim Trennen nicht entfernt:", err);
    }
  }

  // Die Kennung VOR dem Loeschen: an ihr haengt die eine Bestaetigung je
  // Verbindung (lib/stravaLoeschung.ts).
  const stravaVerbindungId = provider === "strava" ? ((await getConnection(userId, "strava"))?.id ?? null) : null;
  await loescheVerbindungUndDaten(userId, provider);

  // Strava verlangt, dass der Athlet das Loeschen schriftlich bestaetigt
  // bekommt (API-Policy 2.5). Nach dem Loeschen, sonst bestaetigte die
  // Nachricht etwas, das noch nicht geschehen ist. Wirft nie.
  if (provider === "strava") {
    const { bestaetigeStravaLoeschung } = await import("./stravaLoeschung");
    await bestaetigeStravaLoeschung(userId, "getrennt", stravaVerbindungId);
  }
  return { uhrReste };
}

/**
 * Die Verbindung und alles, was aus ihr stammt, aus der Datenbank nehmen —
 * ohne den Anbieter noch einmal zu fragen.
 *
 * Eigene Funktion, weil es zwei Wege dorthin gibt: «Trennen» bei uns
 * (trenneVerbindung oben, das vorher beim Anbieter aufraeumt) und den Entzug
 * beim Anbieter selbst (Strava-Webhook, lib/stravaLoeschung.ts). Bis zum
 * 10.12.2026 loeschte der Webhook nur die Verbindung, die Strava-Einheiten
 * blieben stehen — Stravas Policy (2.5, 7.4) verlangt dort dasselbe Loeschen
 * wie beim Trennen.
 */
export async function loescheVerbindungUndDaten(userId: string, provider: ConnectionProvider): Promise<void> {
  await deleteConnection(userId, provider);
  const source = SOURCE_BY_PROVIDER[provider];
  if (source) {
    await deleteActivitiesBySource(userId, source);
    await deleteHealthMetricsBySource(userId, source);
  }
  // Apple Health hat zwei Datenschichten mehr als jede andere Quelle: den
  // Rohtresor der Sync-App (jeder einzelne Sample) und die Cronometer-
  // Tagesbilanzen, die ueber Apple Health hereinkommen. Beide blieben bis zum
  // 08.09.2026 beim Trennen stehen — die Datenschutzerklaerung sagt das
  // Gegenteil zu, und der Tresor ist ausgerechnet der empfindlichste Datensatz.
  if (provider === "apple_health") {
    await deleteHealthkitTresor(userId);
    await deleteMealsBySource(userId, "Cronometer");
  }
  if (provider === "garmin") {
    await deleteGarminTresor(userId);
    await deleteMealsBySource(userId, "Garmin");
  }
}
