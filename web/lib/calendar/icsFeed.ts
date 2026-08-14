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
  if (geparst.protocol !== "https:" && geparst.protocol !== "http:") {
    throw new IcsFeedError("Nur https:// oder webcal:// werden unterstützt.");
  }
  if (istInternerHost(geparst.hostname)) {
    // SSRF: die Adresse kommt vom Athleten, der Abruf laeuft aber SERVERSEITIG
    // und wiederholt (bei jedem Sync). Ohne diese Schranke liesse sich der
    // Server dazu bringen, interne Adressen abzurufen — allen voran die
    // Metadaten-Endpunkte der Cloud-Anbieter (169.254.169.254), die
    // Zugangsdaten ausliefern. Das Protokoll wurde hier schon geprueft, der
    // ZIELHOST nicht.
    throw new IcsFeedError("Diese Adresse zeigt auf ein internes Netz und kann nicht abgerufen werden.");
  }
  return geparst.toString();
}

/**
 * Zeigt der Hostname auf das eigene oder ein privates Netz?
 *
 * Bewusst eine Sperrliste auf Namens- und IP-Ebene, KEINE DNS-Aufloesung: eine
 * Aufloesung hier waere nur eine Momentaufnahme und liesse sich per DNS-Rebind
 * umgehen (erst oeffentlich antworten, beim eigentlichen Abruf intern). Sie
 * haelt die offensichtlichen Faelle ab; ein vollstaendiger Schutz braucht
 * einen Proxy, der die Ziel-IP beim Verbindungsaufbau prueft.
 */
function istInternerHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return true;
  // IPv6-Loopback und link-local (fe80::/10), dazu unique-local (fc00::/7).
  if (h === "::1" || h.startsWith("fe8") || h.startsWith("fe9") || h.startsWith("fea") || h.startsWith("feb")) return true;
  if (h.startsWith("fc") || h.startsWith("fd")) return true;
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!v4) return false;
  const [a, b] = [Number(v4[1]), Number(v4[2])];
  if (a === 127 || a === 0 || a === 10) return true; // Loopback, "dieses Netz", privat
  if (a === 169 && b === 254) return true; // Link-local — hier liegen die Cloud-Metadaten
  if (a === 172 && b >= 16 && b <= 31) return true; // privat
  if (a === 192 && b === 168) return true; // privat
  if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-NAT
  return false;
}

export async function fetchIcsFeed(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { accept: "text/calendar, text/plain;q=0.9, */*;q=0.5" },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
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
  if (!res.ok) throw new IcsFeedError(`Der Kalender antwortete mit Fehler ${res.status}.`);

  const text = await res.text();
  if (text.length > MAX_BYTES) throw new IcsFeedError("Der Kalender ist zu gross (über 2 MB).");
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
    const anhaengen = (start: ICAL.Time, ende: ICAL.Time, suffix = "") => {
      out.push({
        externalId: `${ev.uid ?? ersatzId}${suffix}`,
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
