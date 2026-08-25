"use server";

import { revalidatePath } from "next/cache";
import { pruefeZiel, ZielVerbotenError } from "./sicherFetch";
import { requireUser } from "./auth";
import { fetchIcsFeed, feedName, IcsFeedError, normalisiereFeedUrl } from "./calendar/icsFeed";
import { CALDAV_VORLAGEN, CalDavError, caldavVerbinden } from "./calendar/caldav";
import { syncCalendarForUser } from "./calendar/sync";
import { entferneCoachTermine, entferneGeschriebeneTermine, schreibePlanInKalender } from "./calendar/write";
import {
  deleteCalendarsForProvider,
  getConnection,
  setCalendarAccess,
  upsertCalendars,
  upsertConnection,
  type CalendarProvider,
  istKalenderProvider,
} from "./repo";

const aktualisiere = () => {
  revalidatePath("/verbindungen");
  revalidatePath("/plan");
};

/**
 * ICS-Abo hinzufuegen — der einzige Weg ohne Registrierung, Passwort und OAuth.
 *
 * Die Adresse wird SOFORT abgerufen: ein Tippfehler oder ein nicht
 * oeffentlicher Kalender soll hier auffallen, nicht Stunden spaeter als leere
 * Datenlage. Dieselbe Haltung wie bei Polars Pflicht-Registrierung.
 */
export async function connectIcsFeedAction(_prev: unknown, formData: FormData) {
  const user = await requireUser();
  const eingabe = String(formData.get("feedUrl") ?? "");
  try {
    const url = normalisiereFeedUrl(eingabe);
    const ics = await fetchIcsFeed(url);
    const name = String(formData.get("name") ?? "").trim() || feedName(ics, url);

    // Eine Verbindung als Behaelter, beliebig viele Feeds darin.
    await upsertConnection(user.sub, "ics_feed", {});
    const conn = await getConnection(user.sub, "ics_feed");
    if (!conn) return { error: "Verbindung konnte nicht angelegt werden." };
    await upsertCalendars(user.sub, "ics_feed", conn.id, [
      { externalId: url, name, writable: false },
    ]);
    aktualisiere();
    return { ok: `„${name}" hinzugefügt. Jetzt unten freigeben, damit der Coach ihn sehen darf.` };
  } catch (err) {
    return { error: err instanceof IcsFeedError ? err.message : "Der Kalender liess sich nicht hinzufügen." };
  }
}

/**
 * Apple/iCloud oder generisches CalDAV verbinden.
 *
 * Kein OAuth — CalDAV kennt keins. Bei iCloud braucht es ein
 * APP-SPEZIFISCHES Passwort von account.apple.com; das normale Kennwort
 * funktioniert mit Zwei-Faktor-Anmeldung nicht. Die Zugangsdaten werden sofort
 * gegen den Server geprueft, damit ein Tippfehler hier auffaellt und nicht
 * Stunden spaeter als leerer Kalender.
 */
export async function connectCalDavAction(_prev: unknown, formData: FormData) {
  const user = await requireUser();
  const art = String(formData.get("art") ?? "icloud");
  const benutzer = String(formData.get("benutzer") ?? "").trim();
  const passwort = String(formData.get("passwort") ?? "").trim();
  const eigeneUrl = String(formData.get("serverUrl") ?? "").trim();
  const vorlage = CALDAV_VORLAGEN[art];
  const serverUrl = vorlage?.url ?? eigeneUrl;
  const provider: CalendarProvider = art === "icloud" ? "apple_calendar" : "caldav";

  if (!benutzer || !passwort) return { error: "Benutzername und Passwort werden gebraucht." };
  if (!serverUrl) return { error: "Bitte die Server-Adresse eintragen." };
  // Die Adresse kommt bei "eigener Server" direkt aus dem Formular und wurde
  // vorher NICHT geprueft — waehrend im naechsten Schritt das Passwort des
  // Athleten im Header dorthin geht. Die Vorlagen sind unkritisch, der Aufruf
  // schadet ihnen aber auch nicht.
  try {
    // nurHttps: hier geht im naechsten Schritt das Passwort des Athleten im
    // Header dorthin — ueber http: waere das Klartext.
    pruefeZiel(serverUrl, { nurHttps: true });
  } catch (err) {
    return { error: err instanceof ZielVerbotenError ? err.message : "Diese Server-Adresse ist nicht nutzbar." };
  }

  try {
    const { kalender, tokenEnc } = await caldavVerbinden({ serverUrl, benutzer, passwort });
    await upsertConnection(user.sub, provider, { accessTokenEnc: tokenEnc, externalId: benutzer });
    const conn = await getConnection(user.sub, provider);
    if (!conn) return { error: "Verbindung konnte nicht angelegt werden." };
    await upsertCalendars(user.sub, provider, conn.id, kalender);
    aktualisiere();
    return { ok: `${kalender.length} Kalender gefunden. Jetzt unten auswählen, welche der Coach sehen darf.` };
  } catch (err) {
    return { error: err instanceof CalDavError ? err.message : "Verbindung fehlgeschlagen." };
  }
}

/** Plan von Hand in den gewaehlten Kalender spiegeln. */
export async function schreibeKalenderAction() {
  const user = await requireUser();
  const r = await schreibePlanInKalender(user.sub);
  aktualisiere();
  if (r.fehler) return { error: r.fehler };
  return { ok: `${r.geschrieben} Trainings eingetragen, ${r.geloescht} Tage freigeräumt.` };
}

/** Freigabe umschalten — der einzige Schreibweg auf die Zugriffs-Flags. */
export async function setCalendarAccessAction(_prev: unknown, formData: FormData) {
  const user = await requireUser();
  const calendarId = String(formData.get("calendarId") ?? "");
  const feld = String(formData.get("feld") ?? "");
  const wert = String(formData.get("wert") ?? "") === "1";
  const patch =
    feld === "read"
      ? { readEnabled: wert }
      : feld === "titles"
        ? { includeTitles: wert }
        : feld === "write"
          ? { writeTarget: wert }
          : feld === "race"
            ? { raceSource: wert }
            : feld === "prio"
              ? { racePriority: String(formData.get("prio") ?? "C") }
              : // Eigenes Feld statt des generischen `wert`: die Sportart ist
                // eine Zeichenkette, kein Schalter.
                feld === "sport"
                ? { raceSport: String(formData.get("sport") ?? "") || null }
                : null;
  if (!calendarId || !patch) return { error: "Ungültige Anfrage." };

  const r = await setCalendarAccess(user.sub, calendarId, patch);
  aktualisiere();
  return r.ok ? { ok: "Gespeichert." } : { error: r.error };
}

export async function syncCalendarAction(_prev: unknown, formData: FormData) {
  const user = await requireUser();
  const provider = String(formData.get("provider") ?? "");
  if (!istKalenderProvider(provider)) return { error: "Unbekannter Anbieter." };
  try {
    await syncCalendarForUser(user.sub, provider);
    aktualisiere();
    return { ok: "Kalender abgerufen." };
  } catch (err) {
    aktualisiere();
    return { error: err instanceof Error ? err.message : "Abruf fehlgeschlagen." };
  }
}

/**
 * Kalender-Verbindung trennen.
 *
 * `calendars` und `calendar_events` haengen per Cascade an der Verbindung —
 * sie verschwinden also mit. Der ausdrueckliche Aufruf steht trotzdem hier,
 * damit die Absicht im Code sichtbar ist und ein spaeterer Umbau der
 * Fremdschluessel nicht stillschweigend Daten stehen laesst.
 */
export async function disconnectCalendarAction(_prev: unknown, formData: FormData) {
  const user = await requireUser();
  const provider = String(formData.get("provider") ?? "");
  if (!istKalenderProvider(provider)) return { error: "Unbekannter Anbieter." };
  // Zuerst aufraeumen, DANN trennen: nach deleteConnection ist der Zugang
  // weg und die von uns geschriebenen Termine blieben fuer immer stehen.
  await entferneGeschriebeneTermine(user.sub);
  // Die frei angelegten Termine (manage_calendar) haben keine berechenbare
  // Kennung — sie muessen gelesen werden, sonst bliebe nach dem Trennen ein
  // Rest stehen, den niemand mehr zuordnen kann.
  await entferneCoachTermine(user.sub);
  await deleteCalendarsForProvider(user.sub, provider as CalendarProvider);
  const { deleteConnection } = await import("./repo");
  await deleteConnection(user.sub, provider);
  aktualisiere();
  return { ok: "Getrennt. Kalender und gespeicherte Termine wurden entfernt." };
}
