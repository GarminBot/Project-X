// ICS-Abo — der einzige Weg, der OHNE Registrierung, OHNE Passwort und OHNE
// OAuth funktioniert.
//
// Jeder grosse Kalender kann eine oeffentliche .ics-Adresse ausgeben (Google:
// "Geheime Adresse im iCal-Format", iCloud: "Oeffentlicher Kalender", Outlook:
// "Kalender veroeffentlichen"). Der Athlet kopiert eine Adresse in ein Feld —
// mehr braucht es nicht. Dafuer ist es NUR-LESEN; schreiben geht ueber einen
// Feed prinzipiell nicht.
//
// Weil hier keine Zugangsdaten noetig sind, ist das der Weg, mit dem sich die
// gesamte Kette (Verbinden, Abrufen, Freigeben, Kontext) beweisen laesst, ohne
// auf die Freigabe eines Anbieters zu warten.

import ICAL from "ical.js";
import { pruefeZiel, sicherFetch, ZielVerbotenError } from "../sicherFetch";
import type { RohTermin } from "./normalize";

export class IcsFeedError extends Error {}

/** Groessendeckel: Googles Feiertagsfeed ist ~166 KB, echte Kalender bleiben darunter. */
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * webcal:// ist schema-identisch zu https:// — nur ein Hinweis fuer das
 * Betriebssystem, welche App die Adresse oeffnen soll.
 */
export function normalisiereFeedUrl(eingabe: string): string {
  const roh = eingabe.trim();
  if (!roh) throw new IcsFeedError("Bitte eine Kalender-Adresse eintragen.");
  const url = roh.replace(/^webcal:\/\//i, "https://");
  let geparst: URL;
  try {
    geparst = new URL(url);
  } catch {
    throw new IcsFeedError("Das sieht nicht nach einer Adresse aus. Sie beginnt mit https:// oder webcal://.");
  }
  // Protokoll UND Zielhost pruefen — beides liegt jetzt zentral in
  // lib/sicherFetch.ts, weil CalDAV dieselbe Schranke braucht und sie dort
  // vollstaendig fehlte.
  try {
    return pruefeZiel(geparst.toString()).toString();
  } catch (err) {
    throw new IcsFeedError(err instanceof ZielVerbotenError ? err.message : "Diese Adresse kann nicht abgerufen werden.");
  }
}

export async function fetchIcsFeed(url: string): Promise<string> {
  let res: { status: number; text: string };
  try {
    // Weiterleitungen werden einzeln geprueft und der Rumpf stroemend
    // begrenzt — vorher folgte fetch blind und der Deckel griff erst NACH dem
    // vollstaendigen Download.
    res = await sicherFetch(
      url,
      { headers: { accept: "text/calendar, text/plain;q=0.9, */*;q=0.5" }, signal: AbortSignal.timeout(20_000) },
      { maxBytes: MAX_BYTES },
    );
  } catch (err) {
    if (err instanceof ZielVerbotenError) throw new IcsFeedError(err.message);
    throw new IcsFeedError(
      err instanceof Error && err.name === "TimeoutError"
        ? "Der Kalender hat nicht rechtzeitig geantwortet."
        : "Die Kalender-Adresse ist nicht erreichbar.",
    );
  }
  if (res.status === 401 || res.status === 403) {
    throw new IcsFeedError("Der Kalender ist nicht öffentlich — bitte die geheime/öffentliche iCal-Adresse verwenden.");
  }
  if (res.status === 404) throw new IcsFeedError("Unter dieser Adresse liegt kein Kalender (404).");
  if (res.status < 200 || res.status >= 300) throw new IcsFeedError(`Der Kalender antwortete mit Fehler ${res.status}.`);

  const text = res.text;
  if (!text.includes("BEGIN:VCALENDAR")) {
    throw new IcsFeedError("Die Adresse liefert keinen Kalender im iCal-Format.");
  }
  return text;
}

/** Anzeigename aus X-WR-CALNAME, sonst aus der Adresse. */
export function feedName(ics: string, url: string): string {
  const treffer = ics.match(/^X-WR-CALNAME(?:;[^:]*)?:(.+)$/im);
  const name = treffer?.[1]?.trim().replace(/\\,/g, ",");
  if (name) return name.slice(0, 80);
  try {
    return new URL(url).hostname;
  } catch {
    return "Kalender-Abo";
  }
}

const zuIso = (t: ICAL.Time): string => t.toJSDate().toISOString();

/**
 * VEVENTs im Fenster, Wiederholungen aufgeloest.
 *
 * Ein Feed liefert rohe RRULEs — anders als Googles `singleEvents=true`. Ohne
 * eigene Aufloesung fehlten ausgerechnet die woechentlichen Fixtermine
 * (Vereinstraining), also genau das, was fuer die Planung zaehlt.
 */
export function parseIcsEvents(ics: string, vonIso: string, bisIso: string): RohTermin[] {
  let comp: ICAL.Component;
  try {
    comp = new ICAL.Component(ICAL.parse(ics));
  } catch {
    throw new IcsFeedError("Der Kalender liess sich nicht lesen (ungültiges iCal-Format).");
  }
  const von = ICAL.Time.fromJSDate(new Date(`${vonIso}T00:00:00Z`), true);
  const bis = ICAL.Time.fromJSDate(new Date(`${bisIso}T23:59:59Z`), true);
  const out: RohTermin[] = [];

  for (const roh of comp.getAllSubcomponents("vevent")) {
    let ev: ICAL.Event;
    try {
      ev = new ICAL.Event(roh);
    } catch {
      continue; // Ein kaputter Termin darf den Feed nicht mitreissen.
    }
    if (roh.getFirstPropertyValue("status") === "CANCELLED") continue;

    // TRANSP:TRANSPARENT heisst "belegt die Zeit nicht" — Geburtstage,
    // Feiertage. Als Abwesenheit taugt das nicht.
    const busy = String(roh.getFirstPropertyValue("transp") ?? "OPAQUE").toUpperCase() !== "TRANSPARENT";
    const titel = ev.summary ?? null;
    const ort = ev.location ?? null;
    const ganztags = Boolean(ev.startDate?.isDate);

    // Ohne UID darf NICHT jeder Termin dieselbe Kennung bekommen: die Kennung
    // ist der Abgleich-Schluessel des Wettkampf-Imports (races.source_event_id,
    // unique) und der Termin-Tabelle. Zwei UID-lose Termine mit derselben
    // Zeichenkette waeren ununterscheidbar — einer davon fiele beim naechsten
    // Abgleich weg. Der Ersatz leitet sich aus Titel und Startzeit ab, ist
    // damit stabil ueber Abrufe hinweg und trotzdem eindeutig.
    // (Wiederholungen sind davon nicht betroffen, sie tragen unten ohnehin
    // schon das Vorkommensdatum als Zusatz.)
    const ersatzId = `ohne-uid-${(titel ?? "").slice(0, 40)}-${ev.startDate?.toString() ?? ""}`.replace(/\s+/g, "_");
    // EIN AUSGEROLLTES VORKOMMEN traegt dieselbe UID wie die Serie und
    // unterscheidet sich nur durch RECURRENCE-ID. CalDAV-Server (iCloud) rollen
    // Ausnahmen so aus. Ohne diesen Zusatz bekaemen zwei Vorkommen dieselbe
    // externalId — und weil die Termine in EINEM Rutsch geschrieben werden,
    // liesse ein einziger wiederkehrender Termin den GANZEN Kalender scheitern.
    const wiederholungsId = roh.getFirstPropertyValue("recurrence-id");
    const ausgerollt = wiederholungsId ? `-${String(wiederholungsId).slice(0, 19)}` : "";
    const anhaengen = (start: ICAL.Time, ende: ICAL.Time, suffix = "") => {
      out.push({
        externalId: `${ev.uid ?? ersatzId}${ausgerollt}${suffix}`,
        title: titel,
        location: ort,
        start: ganztags ? { date: start.toString().slice(0, 10) } : { dateTime: zuIso(start) },
        end: ganztags ? { date: ende.toString().slice(0, 10) } : { dateTime: zuIso(ende) },
        busy,
        // ── BEI EINEM ABO IST DIE TITEL-FREIGABE DIE EINWILLIGUNG ──────────
        //
        // Hier stand `false`, mit der Begruendung, der Ersteller sei unbekannt.
        // Das hat den Titel in `normalisiereTermin` immer verworfen — an einem
        // echten Konto hatten ALLE fuenf Termine des Vereins-Abos title=null,
        // obwohl die Titel-Freigabe an war. Damit konnte ein Abo per
        // Konstruktion nie ein Wettkampfkalender sein.
        //
        // Der Schutz, um den es bei `vomAthleten` geht, sind FREMDE
        // EINLADUNGEN: ein Betreff, den jemand anders geschrieben und in
        // deinen Kalender gelegt hat. In einem Abo gibt es das nicht — der
        // Athlet hat die Adresse selbst eingetragen UND die Titel-Freigabe
        // selbst eingeschaltet (beides standardmaessig aus). Das ist eine
        // doppelte, bewusste Zustimmung genau fuer diese Termine.
        vomAthleten: true,
      });
    };

    if (!ev.isRecurring()) {
      if (!ev.startDate || !ev.endDate) continue;
      if (ev.endDate.compare(von) < 0 || ev.startDate.compare(bis) > 0) continue;
      anhaengen(ev.startDate, ev.endDate);
      continue;
    }

    // Wiederholungen: nur im Fenster ausrollen, mit hartem Deckel gegen
    // endlose Regeln (RRULE ohne UNTIL/COUNT ist zulaessig und haeufig).
    try {
      const it = ev.iterator();
      let n = 0;
      for (let t = it.next(); t && n < 400; t = it.next()) {
        n++;
        if (t.compare(bis) > 0) break;
        const { startDate, endDate } = ev.getOccurrenceDetails(t);
        if (endDate.compare(von) < 0) continue;
        anhaengen(startDate, endDate, `-${t.toString().slice(0, 10)}`);
      }
    } catch {
      // Unlesbare Wiederholungsregel: den Grundtermin nehmen statt alles zu
      // verlieren.
      if (ev.startDate && ev.endDate) anhaengen(ev.startDate, ev.endDate);
    }
  }
  return out;
}
