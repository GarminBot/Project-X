// Die EINE Stelle, an der Anbieter-Rohformen zu unserer Form werden.
//
// Google, Microsoft, CalDAV und ICS beschreiben denselben Termin auf vier
// Arten. Wer das je Anbieter umrechnet, hat den teuersten Fehler dieses
// Themas viermal — deshalb bilden alle Anbieter auf `RohTermin` ab, und die
// eigentliche Rechnung passiert genau hier.
//
// DER TEUERSTE OFF-BY-ONE: Bei ganztaegigen Terminen ist das Ende laut
// RFC 5545 EXKLUSIV. Ein Termin am 10.08. traegt DTEND 11.08.; Google druckt
// das als `end.date`, Microsoft als Mitternacht des Folgetags. Wer das nicht
// begradigt, rechnet JEDE Abwesenheit einen Tag zu lang — und meldet eine
// Reise, die am Vortag schon vorbei ist.

import { shiftIsoDate } from "../time";

/** Was ein Anbieter mindestens liefern muss. */
export type RohTermin = {
  externalId: string;
  /** Roh, ungefiltert — ob er uebernommen wird, entscheidet `titelErlaubt`. */
  title: string | null;
  location: string | null;
  /** Ganztaegig: nur `date`. Sonst `dateTime` als ISO-Zeitpunkt mit Versatz. */
  start: { date: string } | { dateTime: string };
  /** Bei ganztaegig EXKLUSIV, wie vom Anbieter geliefert. */
  end: { date: string } | { dateTime: string };
  /** Belegt der Termin die Zeit? free/transparent -> false. */
  busy: boolean;
  /**
   * Ist der Athlet selbst Organisator/Ersteller? Nur dann darf ein Titel
   * uebernommen werden — der Betreff einer fremden Einladung ist von Dritten
   * geschriebener Text.
   */
  vomAthleten: boolean;
};

export type KalenderTermin = {
  externalId: string;
  startDate: string;
  startTime: string | null;
  /** INKLUSIV — der letzte Tag, an dem der Termin tatsaechlich liegt. */
  endDate: string;
  endTime: string | null;
  allDay: boolean;
  busy: boolean;
  title: string | null;
  location: string | null;
};

const istGanztags = (v: { date: string } | { dateTime: string }): v is { date: string } => "date" in v;

/** Zeitpunkt in Datum und Uhrzeit der Athleten-Zeitzone zerlegen. */
function inOrtszeit(iso: string, zeitzone: string): { datum: string; zeit: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const teile = new Intl.DateTimeFormat("en-CA", {
    timeZone: zeitzone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const hol = (t: string) => teile.find((p) => p.type === t)?.value ?? "";
  // Intl liefert um Mitternacht je nach Laufzeit "24" statt "00".
  const stunde = hol("hour") === "24" ? "00" : hol("hour");
  return { datum: `${hol("year")}-${hol("month")}-${hol("day")}`, zeit: `${stunde}:${hol("minute")}` };
}

const ISO_TAG = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Rohform -> unsere Form. Gibt `null` zurueck, wenn der Termin unbrauchbar
 * ist — lieber weglassen als eine erfundene Zeit in die Datenbank schreiben.
 *
 * `titelErlaubt` kommt aus `calendars.includeTitles` UND wird zusaetzlich
 * gegen `vomAthleten` geprueft: beide muessen zutreffen.
 */
export function normalisiereTermin(
  roh: RohTermin,
  zeitzone: string,
  opts: { titelErlaubt: boolean },
): KalenderTermin | null {
  const startGanz = istGanztags(roh.start);
  const ganztags = startGanz;
  let startDate: string;
  let startTime: string | null = null;
  let endDate: string;
  let endTime: string | null = null;

  if (istGanztags(roh.start)) {
    startDate = roh.start.date.slice(0, 10);
    if (!ISO_TAG.test(startDate)) return null;
    // Das Ende ist EXKLUSIV. Ein Tag zurueck macht daraus den letzten Tag, an
    // dem der Termin wirklich liegt. shiftIsoDate rechnet rein auf dem
    // Datums-Label (Date.UTC) und ueberlebt damit die Zeitumstellungen.
    const rohEnde = istGanztags(roh.end) ? roh.end.date.slice(0, 10) : inOrtszeit(roh.end.dateTime, zeitzone)?.datum;
    if (!rohEnde || !ISO_TAG.test(rohEnde)) return null;
    endDate = shiftIsoDate(rohEnde, -1);
    // Ein eintaegiger Termin darf nicht rueckwaerts enden.
    if (endDate < startDate) endDate = startDate;
  } else {
    const s = istGanztags(roh.start) ? null : inOrtszeit(roh.start.dateTime, zeitzone);
    if (!s) return null;
    startDate = s.datum;
    startTime = s.zeit;
    const e = istGanztags(roh.end) ? null : inOrtszeit(roh.end.dateTime, zeitzone);
    // Ohne lesbares Ende: Start als Ende nehmen statt den Termin zu verwerfen —
    // fuer "an diesem Tag ist etwas" reicht das, und ein fehlendes Ende ist
    // bei manchen ICS-Feeds normal (dort gilt dann DTSTART als Zeitpunkt).
    endDate = e?.datum ?? startDate;
    endTime = e?.zeit ?? startTime;
    if (endDate < startDate) endDate = startDate;
  }

  const titel = opts.titelErlaubt && roh.vomAthleten ? (roh.title?.trim().slice(0, 120) || null) : null;
  return {
    externalId: roh.externalId,
    startDate,
    startTime,
    endDate,
    endTime,
    allDay: ganztags,
    busy: roh.busy,
    title: titel,
    // Der Ort wird ebenfalls vom Einladenden geschrieben — gleiche Schranke.
    location: opts.titelErlaubt && roh.vomAthleten ? (roh.location?.trim().slice(0, 120) || null) : null,
  };
}

/** Wie viele Tage ein Termin umspannt (inklusive beider Enden). */
export function tageDazwischen(startDate: string, endDate: string): number {
  const ms = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`);
  return Math.max(1, Math.round(ms / 86_400_000) + 1);
}
