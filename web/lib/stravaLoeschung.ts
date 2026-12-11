// Strava-Daten loeschen, wie Stravas API-Policy es verlangt (Fassung vom
// 01.06.2026, strava.com/legal/api_policy, am 10.12.2026 nachgelesen):
//
//   2.5 / 7.4  Entzieht der Athlet die Freigabe — bei uns mit «Trennen» oder
//              bei Strava unter Einstellungen › Meine Apps —, loescht Sniixx
//              alle Strava-Daten dieses Athleten und bestaetigt es ihm
//              schriftlich.
//   6.3        Eine Aktivitaet, die der Athlet bei Strava loescht, verschwindet
//              bei uns innert 48 Stunden.
//
// Bis zum 10.12.2026 galt beides nicht: der Webhook nahm beim Entzug nur die
// Verbindung weg (die Einheiten blieben), und ein Loesch-Ereignis wurde
// ignoriert. Strava hatte den Antrag auf mehr Plaetze am selben Tag
// abgelehnt.
//
// ── ZWEI WEGE, DAMIT NICHTS LIEGEN BLEIBT ─────────────────────────────────
// 1. Das Ereignis (app/api/webhooks/strava/route.ts): sofort.
// 2. Der Abgleich nach jedem Abruf (syncStravaForUser, lib/sync.ts): was
//    Strava fuer das abgerufene Fenster nicht mehr liefert, ist dort
//    geloescht. Kostet keinen zusaetzlichen Aufruf und faengt ein Ereignis,
//    das nie ankam (Strava stellt hoechstens dreimal zu).
//
// ── NIE AUF EIN UNGEPRUEFTES EREIGNIS HIN ─────────────────────────────────
// Strava signiert seine Ereignisse nicht, und Athleten-IDs sind oeffentlich.
// Vor jedem Loeschen fragt Sniixx deshalb bei Strava nach
// (stravaFreigabeLebt / stravaAktivitaetBesteht in lib/strava.ts). Nur eine
// ausdrueckliche Bestaetigung, dass es noch da ist, haelt das Loeschen auf —
// eine Stoerung nicht, damit ein echtes Ereignis nie liegen bleibt.

import { frischesToken } from "./anbieterZugang";
import { meldeAthleten } from "./athletenMeldung";
import { anrede, baueMail } from "./mailLayout";
import { deleteActivitiesByExternalIds, getConnectionOhneToken, getExternalIdsSeit, hatAktivitaetMitKennung } from "./repo";
import { STRAVA_LISTE_GRENZE, stravaAktivitaetBesteht, stravaFreigabeLebt } from "./strava";
import { loescheVerbindungUndDaten } from "./verbindungTrennen";

/** Unter diesem Namen schreibt der Sync Strava-Einheiten (SOURCE_BY_PROVIDER). */
const QUELLE = "Strava";

// ── ENTZUG DER FREIGABE ───────────────────────────────────────────────────

/**
 * Hat der Athlet die Freigabe wirklich entzogen? Nein nur, wenn Strava mit
 * seinem Token noch das Profil liefert — dann war das Ereignis gefaelscht
 * oder veraltet. Scheitert schon die Erneuerung des Tokens, ist die Freigabe
 * weg. Wirft nie.
 */
export async function stravaEntzugBestaetigt(userId: string): Promise<boolean> {
  let token: string;
  try {
    token = await frischesToken(userId, "strava");
  } catch {
    return true;
  }
  return !(await stravaFreigabeLebt(token));
}

/**
 * Der Athlet hat Sniixx bei Strava den Zugriff entzogen: Verbindung und alle
 * Strava-Daten weg, dann die Bestaetigung. Ohne Rueckfrage bei Strava — die
 * Freigabe gibt es dort ja nicht mehr. Die Pruefung davor macht der Aufrufer
 * (stravaEntzugBestaetigt).
 */
export async function loescheStravaNachEntzug(userId: string): Promise<void> {
  const verbindung = await getConnectionOhneToken(userId, "strava");
  await loescheVerbindungUndDaten(userId, "strava");
  await bestaetigeStravaLoeschung(userId, "entzogen", verbindung?.id ?? null);
}

// ── EINZELNE GELOESCHTE AKTIVITAET ────────────────────────────────────────

/**
 * Eine bei Strava geloeschte Aktivitaet auch hier loeschen — erst, wenn
 * Strava sie nicht mehr bestaetigt. Gibt zurueck, ob eine Zeile weg ist.
 */
export async function loescheBeiStravaGeloeschte(userId: string, stravaId: string): Promise<boolean> {
  // Schon die Anfrage an Strava waere Verschwendung, wenn es die Zeile bei
  // uns gar nicht gibt (eine Aktivitaet, die nie ankam).
  if (!(await hatAktivitaetMitKennung(userId, QUELLE, stravaId))) return false;
  let besteht = false;
  try {
    besteht = await stravaAktivitaetBesteht(await frischesToken(userId, "strava"), stravaId);
  } catch {
    besteht = false;
  }
  if (besteht) {
    console.warn(`Strava-Löschung: Aktivität ${stravaId} besteht bei Strava noch — nicht gelöscht.`);
    return false;
  }
  return (await deleteActivitiesByExternalIds(userId, QUELLE, [stravaId])) > 0;
}

// ── ABGLEICH NACH DEM ABRUF ───────────────────────────────────────────────

/**
 * Ab welchem Tag die abgerufene Liste sicher alles enthaelt.
 *
 * Strava filtert `after` nach der Startzeit in UTC, wir speichern das Datum in
 * Ortszeit. Zwei Tage Rand, damit eine Einheit kurz vor Mitternacht oder in
 * einer anderen Zeitzone nie als "fehlt" gilt, obwohl sie nur knapp ausserhalb
 * des Fensters lag.
 */
export function abgleichAb(afterUnix: number): string {
  return new Date((afterUnix + 2 * 86_400) * 1000).toISOString().slice(0, 10);
}

/**
 * Welche gespeicherten Kennungen hat Strava nicht mehr geliefert?
 *
 * Leer, wenn die Liste nicht als vollstaendig gelten kann: eine leere Antwort
 * (eine Stoerung saehe genau so aus und loeschte zwei Wochen Training) oder
 * eine, die an der Seitengrenze abgeschnitten sein kann.
 */
export function fehlendeStravaKennungen(gespeichert: readonly string[], geliefert: readonly string[]): string[] {
  if (geliefert.length === 0 || geliefert.length >= STRAVA_LISTE_GRENZE) return [];
  const da = new Set(geliefert);
  return gespeichert.filter((k) => !da.has(k));
}

/**
 * Nach dem Abruf: was im Fenster bei uns steht, aber nicht mehr von Strava
 * kam, ist dort geloescht (oder privat ohne Freigabe, Policy 7.1) — weg damit.
 * Wirft nie: der Abgleich darf den Abruf nicht kippen.
 */
export async function gleicheStravaLoeschungenAb(userId: string, geliefert: readonly string[], afterUnix: number): Promise<number> {
  try {
    const gespeichert = await getExternalIdsSeit(userId, QUELLE, abgleichAb(afterUnix));
    const weg = fehlendeStravaKennungen(gespeichert, geliefert);
    if (weg.length === 0) return 0;
    const n = await deleteActivitiesByExternalIds(userId, QUELLE, weg);
    console.info(`Strava-Abgleich: ${n} bei Strava gelöschte Aktivität(en) für ${userId} entfernt.`);
    return n;
  } catch (err) {
    console.error("Strava-Abgleich fehlgeschlagen:", err);
    return 0;
  }
}

// ── SCHRIFTLICHE BESTAETIGUNG (Policy 2.5) ────────────────────────────────

export type LoeschAnlass = "getrennt" | "entzogen";

/** Der Satz an den Athleten — fest, ohne Modell. */
export function stravaLoeschText(anlass: LoeschAnlass): string {
  const was = "Ich habe alles gelöscht, was Sniixx von Strava hatte: deine Aktivitäten samt Strecken, Segmenten und Messwerten.";
  return anlass === "entzogen"
    ? `**Du hast Sniixx bei Strava den Zugriff entzogen.** ${was} Bei Strava selbst bleibt alles, wie es war. Verbinden kannst du Strava jederzeit wieder unter Verbindungen.`
    : `**Strava ist getrennt.** ${was} Bei Strava selbst bleibt alles, wie es war.`;
}

/**
 * Die Bestaetigung zustellen: Telegram, sonst WhatsApp, sonst Mail, immer im
 * Chat (lib/athletenMeldung.ts). Wirft nie — die Daten sind zu diesem
 * Zeitpunkt schon weg, und daran darf eine gescheiterte Nachricht nichts
 * aendern.
 */
export async function bestaetigeStravaLoeschung(userId: string, anlass: LoeschAnlass, verbindungId: string | null): Promise<void> {
  try {
    const text = stravaLoeschText(anlass);
    const r = await meldeAthleten(userId, {
      kind: "strava-geloescht",
      // EINE Bestaetigung je Verbindung. Trennt der Athlet bei uns, ziehen wir
      // die Freigabe bei Strava zurueck — und Strava meldet darauf selbst
      // "Zugriff entzogen". Kommt das an, bevor die Verbindung weg ist,
      // laufen beide Wege; derselbe Schluessel laesst nur den ersten senden.
      // Wer neu verbindet, hat eine neue Verbindung und bekommt sie wieder.
      dedupKey: verbindungId ?? `${anlass}:${new Date().toISOString()}`,
      text,
      mail: (name) => ({
        betreff: "Deine Strava-Daten sind bei Sniixx gelöscht",
        ...baueMail({
          titel: "Deine Strava-Daten sind gelöscht",
          vorschau: "Alles, was Sniixx von Strava hatte, ist weg.",
          bloecke: [{ art: "text", inhalt: `${anrede(name)} — ${text.replace(/\*\*/g, "")}` }],
          fussnote: "Diese Mail kommt, weil die Verbindung zwischen deinem Sniixx-Konto und Strava aufgehoben wurde.",
        }),
      }),
    });
    if (r.status === "fehler") console.warn(`Strava-Löschbestätigung für ${userId} nicht zugestellt: ${r.grund}`);
  } catch (err) {
    console.error("Strava-Löschbestätigung fehlgeschlagen:", err);
  }
}
