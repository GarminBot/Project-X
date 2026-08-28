// CalDAV — deckt Apple/iCloud UND generische Server (Nextcloud, Fastmail,
// mailbox.org) mit demselben Code ab. Es ist dasselbe Protokoll, nur eine
// andere Adresse.
//
// WARUM SELBST GEBAUT statt einer Bibliothek: gebraucht werden genau vier
// Dinge — Kalenderliste, Termine im Zeitraum, Termin schreiben, Termin
// loeschen. Das sind vier HTTP-Anfragen mit XML-Rumpf. Eine Bibliothek dafuer
// bringt Discovery-Eigenheiten mit, die man bei Problemen erst recht selbst
// nachlesen muss (dieses Projekt hat mit dem Garmin-SDK genau diese Erfahrung
// gemacht und den SSO-Handshake am Ende von Hand nachgebaut).
//
// ANMELDUNG BEI ICLOUD: Apple-ID plus APP-SPEZIFISCHES PASSWORT von
// account.apple.com — das normale Kennwort funktioniert bei aktivierter
// Zwei-Faktor-Anmeldung nicht. WICHTIG UND IN DER UI GENANNT: dieses Passwort
// oeffnet auch iCloud Mail und Kontakte. Es ist einzeln widerrufbar.

import { encrypt } from "../vault";
import { gleicherAnbieter, pruefeZiel, sicherFetch, ZielVerbotenError } from "../sicherFetch";
import type { RohTermin } from "./normalize";
import { parseIcsEvents } from "./icsFeed";

export class CalDavError extends Error {}

/** Bekannte Server — erspart dem Athleten das Suchen der Adresse. */
export const CALDAV_VORLAGEN: Record<string, { name: string; url: string }> = {
  icloud: { name: "Apple iCloud", url: "https://caldav.icloud.com/" },
  fastmail: { name: "Fastmail", url: "https://caldav.fastmail.com/dav/calendars" },
  mailbox: { name: "mailbox.org", url: "https://dav.mailbox.org/caldav/" },
};

type Zugang = { serverUrl: string; benutzer: string; passwort: string };

/** Groessendeckel je Antwort. Eine Kalenderliste ist wenige KB, ein Monat Termine selten ueber 1 MB. */
const MAX_BYTES = 4 * 1024 * 1024;

function basicAuth(z: Zugang): string {
  return `Basic ${Buffer.from(`${z.benutzer}:${z.passwort}`).toString("base64")}`;
}

async function dav(
  z: Zugang,
  url: string,
  methode: string,
  body: string | null,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; text: string; headers: Headers }> {
  let res: { status: number; text: string; headers: Headers };
  try {
    // ── HIER GING DAS PASSWORT UNGEPRUEFT AUF DIE REISE ────────────────────
    //
    // Vorher stand hier ein blankes fetch mit redirect "follow" und ohne jede
    // Pruefung des Ziels. Die Adresse kommt aus einem Formular oder — schlimmer
    // — aus der Antwort des fremden Servers, und im Header steht das
    // Basic-Auth-Passwort des Athleten. Ein Server, der auf 169.254.169.254
    // weiterleitet, haette es mitbekommen.
    //
    // bleibtBei ist die zweite Lage: eine Discovery-Adresse darf innerhalb
    // desselben Anbieters wandern (iCloud antwortet auf caldav.icloud.com mit
    // Adressen unter p42-caldav.icloud.com), aber nicht auf einen fremden Host.
    res = await sicherFetch(
      url,
      {
        method: methode,
        headers: {
          authorization: basicAuth(z),
          "content-type": body ? "application/xml; charset=utf-8" : "text/plain",
          ...extraHeaders,
        },
        body,
        signal: AbortSignal.timeout(20_000),
      },
      { maxBytes: MAX_BYTES, bleibtBei: z.serverUrl },
    );
  } catch (err) {
    if (err instanceof ZielVerbotenError) throw new CalDavError(err.message);
    throw new CalDavError(
      err instanceof Error && err.name === "TimeoutError"
        ? "Der Kalender-Server hat nicht rechtzeitig geantwortet."
        : "Der Kalender-Server ist nicht erreichbar — Adresse prüfen.",
    );
  }
  if (res.status === 401) {
    throw new CalDavError(
      "Anmeldung abgelehnt. Bei iCloud brauchst du ein app-spezifisches Passwort von account.apple.com, nicht dein normales Kennwort.",
    );
  }
  if (res.status === 403) throw new CalDavError("Der Server verweigert den Zugriff auf diesen Kalender.");
  return { status: res.status, text: res.text, headers: res.headers };
}

/** Alle Werte eines XML-Tags — bewusst ohne XML-Parser-Abhaengigkeit. */
function tagWerte(xml: string, tag: string): string[] {
  // Namensraum-Praefix beliebig: <d:href>, <D:href>, <href>.
  const re = new RegExp(`<(?:[a-zA-Z0-9]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[a-zA-Z0-9]+:)?${tag}>`, "gi");
  const out: string[] = [];
  for (const m of xml.matchAll(re)) out.push(m[1]);
  return out;
}
const entschaerfe = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').trim();

/**
 * Absolute Adresse aus einem href, das relativ sein darf — UND GEPRUEFT.
 *
 * Der href kommt aus der Antwort des FREMDEN Servers. Er wird als externalId
 * gespeichert und danach bei JEDEM Sync mit dem Passwort abgerufen; ein
 * einziger boesartiger href haette also einen dauerhaften Abrufauftrag
 * hinterlassen. Deshalb hier dieselbe Schranke wie bei der Eingabe, plus die
 * Bindung an denselben Anbieter.
 */
function absolut(basis: string, href: string): string {
  let ziel: string;
  try {
    ziel = new URL(entschaerfe(href), basis).toString();
  } catch {
    // Unlesbarer href: unveraendert zurueckgeben wie bisher. Er wird nie
    // ungeprueft abgerufen — sicherFetch prueft ihn beim naechsten Aufruf
    // ohnehin und lehnt ihn dann mit einer verstaendlichen Meldung ab.
    return href;
  }
  // ── DIESE PRUEFUNG DARF NICHT IM catch LANDEN ──────────────────────────
  // Eine frueher Fassung hatte beides in einem try mit `catch { return href }`
  // — damit haette der Riegel sich selbst verschluckt und genau die Adresse
  // zurueckgegeben, die er ablehnen wollte.
  // nurHttps auch hier: die vom Server genannte Adresse wird gespeichert und
  // bei JEDEM Sync erneut mit den Zugangsdaten abgerufen.
  pruefeZiel(ziel, { nurHttps: true });
  if (!gleicherAnbieter(basis, ziel)) {
    throw new CalDavError("Der Server verweist auf eine fremde Adresse — dorthin gehen die Zugangsdaten nicht.");
  }
  return ziel;
}

/**
 * Discovery: current-user-principal -> calendar-home-set -> Kalenderliste.
 *
 * Der Umweg ist noetig, weil die Kalender NICHT unter der eingegebenen Adresse
 * liegen. Bei iCloud landet man am Ende auf einem partitionierten Host
 * (p<NN>-caldav.icloud.com) — dessen Adresse wird unveraendert uebernommen und
 * nie selbst zusammengebaut.
 */
export async function caldavKalenderListe(
  z: Zugang,
): Promise<{ externalId: string; name: string; writable: boolean }[]> {
  // 1. Wer bin ich?
  const p1 = await dav(
    z,
    z.serverUrl,
    "PROPFIND",
    `<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>`,
    { depth: "0" },
  );
  const principalHref = tagWerte(tagWerte(p1.text, "current-user-principal").join(""), "href")[0];
  if (!principalHref) {
    throw new CalDavError("Der Server hat kein Benutzerkonto zurückgemeldet — ist die Adresse richtig?");
  }
  const principal = absolut(z.serverUrl, principalHref);

  // 2. Wo liegen meine Kalender?
  const p2 = await dav(
    z,
    principal,
    "PROPFIND",
    `<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>`,
    { depth: "0" },
  );
  const homeHref = tagWerte(tagWerte(p2.text, "calendar-home-set").join(""), "href")[0];
  if (!homeHref) throw new CalDavError("Der Server hat keinen Kalender-Ordner zurückgemeldet.");
  const home = absolut(principal, homeHref);

  // 3. Was liegt drin?
  const p3 = await dav(
    z,
    home,
    "PROPFIND",
    `<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>` +
      `<d:displayname/><d:resourcetype/><d:current-user-privilege-set/>` +
      `<c:supported-calendar-component-set/></d:prop></d:propfind>`,
    { depth: "1" },
  );

  const out: { externalId: string; name: string; writable: boolean }[] = [];
  // Jede <response> ist ein Eintrag im Ordner.
  for (const antwort of tagWerte(p3.text, "response")) {
    const href = tagWerte(antwort, "href")[0];
    if (!href) continue;
    const typ = tagWerte(antwort, "resourcetype").join("");
    // Nur echte Kalender: der Ordner selbst hat kein <calendar/>.
    if (!/(?:[a-zA-Z0-9]+:)?calendar[\s/>]/i.test(typ)) continue;
    // Apple liefert Erinnerungslisten als "Kalender" mit — die tragen VTODO
    // statt VEVENT und haben hier nichts verloren.
    const komponenten = tagWerte(antwort, "supported-calendar-component-set").join("");
    if (komponenten && !/VEVENT/i.test(komponenten)) continue;
    // Abonnierte Fremdkalender lassen sich nicht beschreiben und aendern sich
    // ohnehin nur beim Anbieter.
    if (/subscribed/i.test(typ)) continue;

    const name = entschaerfe(tagWerte(antwort, "displayname")[0] ?? "") || "Kalender";
    const rechte = tagWerte(antwort, "current-user-privilege-set").join("");
    out.push({
      externalId: absolut(home, href),
      name: name.slice(0, 80),
      // Ohne ausdrueckliches Schreibrecht gilt "nur lesen" — der sichere Fehler.
      writable: /write-content|(?:[a-zA-Z0-9]+:)?write[\s/>]/i.test(rechte),
    });
  }
  if (out.length === 0) throw new CalDavError("Es wurden keine Kalender gefunden.");
  return out;
}

/** Zugangsdaten pruefen und gleich die Kalenderliste holen. */
export async function caldavVerbinden(z: Zugang): Promise<{ kalender: { externalId: string; name: string; writable: boolean }[]; tokenEnc: string }> {
  const kalender = await caldavKalenderListe(z);
  // Benutzername UND Passwort verschluesselt im Vault — bei CalDAV gibt es
  // kein Token, die Zugangsdaten SIND der Schluessel. Deshalb landen sie im
  // selben AES-256-GCM-Tresor wie die OAuth-Tokens der anderen Anbieter.
  return { kalender, tokenEnc: encrypt(JSON.stringify(z)) };
}

// icsZeit() und feld() standen hier, solange CalDAV die VEVENTs selbst per
// Regex las. Seit der Umstellung auf parseIcsEvents sind sie verwaist —
// und ihr Wegfall behebt nebenbei einen dokumentierten Mangel: icsZeit
// konnte TZID nicht aufloesen ("braeuchte eine Zeitzonen-Datenbank") und
// behandelte eine Ortszeit ohne Z als lokal. ical.js loest sie korrekt auf.

/** Termine im Zeitraum. Ein REPORT, danach lokal auswerten. */
export async function caldavTermine(z: Zugang, kalenderUrl: string, vonIso: string, bisIso: string): Promise<RohTermin[]> {
  const stempel = (iso: string, ende = false) => `${iso.replace(/-/g, "")}T${ende ? "235959" : "000000"}Z`;
  const res = await dav(
    z,
    kalenderUrl,
    "REPORT",
    `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">` +
      `<d:prop><c:calendar-data/></d:prop>` +
      `<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">` +
      `<c:time-range start="${stempel(vonIso)}" end="${stempel(bisIso, true)}"/>` +
      `</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`,
    { depth: "1" },
  );
  if (res.status >= 400) throw new CalDavError(`Der Kalender antwortete mit Fehler ${res.status}.`);

  // ── WIEDERHOLUNGEN AUFLOESEN, MIT DEM ICS-PARSER ──────────────────────────
  //
  // Hier stand eine eigene Regex-Schleife, die DTSTART roh las. Eine RRULE
  // wurde damit NICHT ausgerollt: ein woechentliches Vereinstraining lieferte
  // genau EINE Zeile mit dem Ursprungsdatum, die Vorkommen im Planungsfenster
  // gab es nirgends. Ausgerechnet der planungsrelevanteste Kalenderinhalt
  // fehlte also — waehrend Google (singleEvents=true), Microsoft
  // (calendarView) und das ICS-Abo (ical.js) laengst auflösten.
  //
  // Sichtbar war das an Terminen mit Datum 2019 und 2022 in der
  // Produktionsdatenbank: jaehrliche Gedenk- und Geburtstage, deren
  // Serien-Kopf mit dem Ursprungsdatum gespeichert wurde.
  //
  // Statt einer ZWEITEN Auflösung nutzt CalDAV jetzt dieselbe Funktion wie das
  // ICS-Abo. CalDAV liefert in <calendar-data> vollstaendige VCALENDAR-Bloecke,
  // also genau das, was parseIcsEvents erwartet — inklusive CANCELLED,
  // TRANSP/busy, Ganztags und der UID-Ersatzbildung. Eine eigene Kopie waere
  // die naechste Stelle gewesen, an der die beiden auseinanderlaufen.
  const out: RohTermin[] = [];
  for (const daten of tagWerte(res.text, "calendar-data")) {
    try {
      out.push(...parseIcsEvents(entschaerfe(daten), vonIso, bisIso));
    } catch {
      // Ein unlesbarer Eintrag darf nicht den ganzen Kalender kosten — dieselbe
      // Haltung wie im ICS-Pfad.
      continue;
    }
  }
  return out;
}

/**
 * Termin schreiben oder aktualisieren.
 *
 * IDEMPOTENT ueber die UID: dieselbe UID ueberschreibt denselben Termin, statt
 * einen zweiten anzulegen. Genau das unterscheidet einen Sync von einem
 * Duplikat-Erzeuger — und dieses Projekt hat mit doppelten Eintraegen bereits
 * Erfahrung.
 */
export async function caldavSchreiben(
  z: Zugang,
  kalenderUrl: string,
  termin: { uid: string; startDate: string; startTime: string | null; endDate: string; endTime: string | null; titel: string; beschreibung?: string },
): Promise<void> {
  const url = `${kalenderUrl.replace(/\/$/, "")}/${encodeURIComponent(termin.uid)}.ics`;
  const kompakt = (d: string, t: string | null) =>
    t ? `${d.replace(/-/g, "")}T${t.replace(":", "")}00` : d.replace(/-/g, "");
  const wert = (d: string, t: string | null) => (t ? `:${kompakt(d, t)}` : `;VALUE=DATE:${kompakt(d, null)}`);
  // Zeilen mit \r\n und maskierten Sonderzeichen — RFC 5545 ist da streng.
  const esc = (s: string) => s.replace(/([,;\\])/g, "\\$1").replace(/\r?\n/g, "\\n");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AI-Coach//Training//DE",
    "BEGIN:VEVENT",
    `UID:${termin.uid}`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").split(".")[0]}Z`,
    `DTSTART${wert(termin.startDate, termin.startTime)}`,
    `DTEND${wert(termin.endDate, termin.endTime)}`,
    `SUMMARY:${esc(termin.titel)}`,
    ...(termin.beschreibung ? [`DESCRIPTION:${esc(termin.beschreibung)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const res = await dav(z, url, "PUT", ics, { "content-type": "text/calendar; charset=utf-8" });
  if (res.status >= 400) throw new CalDavError(`Termin konnte nicht geschrieben werden (Fehler ${res.status}).`);
}

export async function caldavLoeschen(z: Zugang, kalenderUrl: string, uid: string): Promise<void> {
  const url = `${kalenderUrl.replace(/\/$/, "")}/${encodeURIComponent(uid)}.ics`;
  const res = await dav(z, url, "DELETE", null);
  // 404 heisst: schon weg. Kein Fehler.
  if (res.status >= 400 && res.status !== 404) {
    throw new CalDavError(`Termin konnte nicht gelöscht werden (Fehler ${res.status}).`);
  }
}
