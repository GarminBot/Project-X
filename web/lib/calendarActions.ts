"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import { fetchIcsFeed, feedName, IcsFeedError, normalisiereFeedUrl } from "./calendar/icsFeed";
import { syncCalendarForUser } from "./calendar/sync";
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

/** Freigabe umschalten — der einzige Schreibweg auf die Zugriffs-Flags. */
export async function setCalendarAccessAction(_prev: unknown, formData: FormData) {
  const user = await requireUser();
  const calendarId = String(formData.get("calendarId") ?? "");
  const feld = String(formData.get("feld") ?? "");
  const wert = String(formData.get("wert") ?? "") === "1";
  const patch =
    feld === "read" ? { readEnabled: wert } : feld === "titles" ? { includeTitles: wert } : feld === "write" ? { writeTarget: wert } : null;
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
  await deleteCalendarsForProvider(user.sub, provider as CalendarProvider);
  const { deleteConnection } = await import("./repo");
  await deleteConnection(user.sub, provider);
  aktualisiere();
  return { ok: "Getrennt. Kalender und gespeicherte Termine wurden entfernt." };
}
