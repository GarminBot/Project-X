// Serverseitige Abrufe an Adressen, die der Athlet (oder ein fremder Server)
// bestimmt hat.
//
// ── DAS PROBLEM ────────────────────────────────────────────────────────────
// Drei Stellen holen sich Daten von einer Adresse, die nicht wir gewaehlt
// haben: das ICS-Abo, der CalDAV-Server und die Kalender-Adressen, die dieser
// Server in seiner Antwort nennt. Alle drei laufen SERVERSEITIG, wiederholt
// (bei jedem Sync) und teils MIT ZUGANGSDATEN im Header.
//
// Ohne Schranke laesst sich der Server damit dazu bringen, interne Adressen
// abzurufen — allen voran die Metadaten-Endpunkte der Cloud-Anbieter unter
// 169.254.169.254, die Zugangsdaten ausliefern. Und bei CalDAV wuerde das
// Basic-Auth-Passwort des Athleten gleich mitgeschickt.
//
// ── DREI LUECKEN, DIE ES VORHER GAB ────────────────────────────────────────
// 1. Die Pruefung existierte NUR fuer das ICS-Abo. Die CalDAV-Server-Adresse
//    kam vollstaendig ungeprueft aus dem Formular.
// 2. Beide Abrufe folgten Weiterleitungen (`redirect: "follow"` bzw. der
//    Vorgabe). Ein oeffentlicher Host konnte also mit einer 302 auf
//    169.254.169.254 zeigen, und die Pruefung sah nur den ersten Hop.
// 3. Der Groessendeckel des ICS-Abos griff erst NACH `res.text()`, also nach
//    dem vollstaendigen Download. CalDAV hatte gar keinen.
//
// ── WAS DAS HIER NICHT LEISTET ─────────────────────────────────────────────
// Es ist eine Sperrliste auf Namens- und IP-Ebene, KEINE DNS-Aufloesung. Eine
// Aufloesung waere nur eine Momentaufnahme und per DNS-Rebind zu umgehen (erst
// oeffentlich antworten, beim eigentlichen Verbindungsaufbau intern). Sie
// haelt die offensichtlichen Faelle ab; vollstaendiger Schutz braucht einen
// Proxy, der die Ziel-IP beim Verbindungsaufbau prueft. Das steht hier, damit
// niemand die Schranke fuer mehr haelt, als sie ist.

import { anbieterFetch } from "./anbieterFetch";

/** Vorgabe je Sprung, wenn der Aufrufer keine nennt. */
const SICHER_FRIST_MS = 20_000;

export class ZielVerbotenError extends Error {}

/** Zeigt der Hostname auf das eigene oder ein privates Netz? */
export function istInternerHost(hostname: string): boolean {
  // Der abschliessende Punkt muss WEG, bevor verglichen wird: "localhost."
  // ist derselbe Host wie "localhost" (die Wurzel der Namenshierarchie
  // explizit benannt), aber kein einziger Vergleich hier trifft ihn. Zwei
  // Zeichen im Formular reichten damit, um an der ganzen Sperrliste
  // vorbeizukommen.
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return true;
  // IPv6: Loopback, link-local (fe80::/10), unique-local (fc00::/7).
  if (h === "::1" || h === "::" || /^fe[89ab]/.test(h) || /^f[cd]/.test(h)) return true;
  // ── IPv4 IN IPv6 VERPACKT ────────────────────────────────────────────────
  //
  // Zwei Schreibweisen, und die zweite ist die gefaehrliche: der URL-Parser
  // normalisiert `[::ffff:169.254.169.254]` zu `::ffff:a9fe:a9fe` — also HEX.
  // Ein Vergleich, der nur die punktierte Form kennt, laesst genau den
  // Metadaten-Endpunkt durch. Live gegen die echte Pruefung aufgefallen,
  // nachdem der Einzeltest mit der punktierten Form noch grün war.
  const punktiert = h.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  const hex = h.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  const ausHex = hex
    ? [
        (parseInt(hex[1], 16) >> 8) & 0xff,
        parseInt(hex[1], 16) & 0xff,
        (parseInt(hex[2], 16) >> 8) & 0xff,
        parseInt(hex[2], 16) & 0xff,
      ].join(".")
    : null;
  const kandidat = punktiert?.[1] ?? ausHex ?? h;
  const v4 = kandidat.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!v4) return false;
  const [a, b] = [Number(v4[1]), Number(v4[2])];
  if (a === 127 || a === 0 || a === 10) return true; // Loopback, "dieses Netz", privat
  if (a === 169 && b === 254) return true; // Link-local — hier liegen die Cloud-Metadaten
  if (a === 172 && b >= 16 && b <= 31) return true; // privat
  if (a === 192 && b === 168) return true; // privat
  if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-NAT
  return false;
}

/**
 * Prueft eine Zieladresse und gibt sie normalisiert zurueck.
 *
 * Wirft ZielVerbotenError mit einem Text, der einem Athleten etwas sagt — die
 * Meldung landet in der Oberflaeche.
 */
export function pruefeZiel(eingabe: string, opts: { nurHttps?: boolean } = {}): URL {
  let u: URL;
  try {
    u = new URL(eingabe);
  } catch {
    throw new ZielVerbotenError("Das sieht nicht nach einer gültigen Adresse aus.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new ZielVerbotenError("Nur https:// oder http:// werden unterstützt.");
  }
  // nurHttps fuer Zugaenge, bei denen ein Passwort mitgeht: CalDAV
  // authentifiziert per Basic-Auth, ueber http: ginge es im Klartext durchs
  // Netz. Es geht dabei kein funktionierender Zugang verloren — alle
  // Vorlagen sind https, und CalDAV ueber http im eigenen Netz scheitert
  // ohnehin schon an istInternerHost.
  if (opts.nurHttps && u.protocol !== "https:") {
    throw new ZielVerbotenError("Für CalDAV ist nur https:// erlaubt — sonst ginge dein Passwort im Klartext durchs Netz.");
  }
  if (istInternerHost(u.hostname)) {
    throw new ZielVerbotenError("Diese Adresse zeigt auf ein internes Netz und kann nicht abgerufen werden.");
  }
  return u;
}

/**
 * Bleibt `ziel` beim selben Anbieter wie `basis`?
 *
 * Zweite Lage fuer die Adressen, die ein FREMDER SERVER in seiner Antwort
 * nennt (CalDAV-Discovery): die werden gespeichert und danach bei jedem Sync
 * MIT DEM PASSWORT abgerufen. Ein Server, der uns auf einen fremden Host
 * schickt, hat dafuer keinen legitimen Grund.
 *
 * Verglichen werden die letzten beiden Namensteile, nicht der ganze Host —
 * iCloud antwortet auf caldav.icloud.com mit Adressen unter
 * p42-caldav.icloud.com, ein strenger Hostvergleich wuerde Apple aussperren.
 * Das ist bewusst grob (bei Endungen wie .co.uk zu grosszuegig) und nur die
 * ZWEITE Lage — die erste ist pruefeZiel oben.
 */
export function gleicherAnbieter(basis: string, ziel: string): boolean {
  const teile = (h: string) => h.toLowerCase().split(".").slice(-2).join(".");
  try {
    return teile(new URL(basis).hostname) === teile(new URL(ziel).hostname);
  } catch {
    return false;
  }
}

export type SicherFetchOpts = {
  /** Hoechstzahl Bytes im Rumpf. Darueber wird der Abruf ABGEBROCHEN. */
  maxBytes: number;
  /** Wie viele Weiterleitungen gefolgt wird. Jede wird einzeln geprueft. */
  maxHops?: number;
  /** Zusaetzlich: das Ziel muss beim selben Anbieter bleiben wie diese Adresse. */
  bleibtBei?: string;
  /**
   * Zeitlimit je Sprung. Beide heutigen Aufrufer geben eines ueber
   * `init.signal` mit — ein dritter haette keines, und es fiele niemandem auf.
   * Diese Vorgabe ist die Untergrenze; ein mitgegebenes Signal gilt zusaetzlich.
   */
  fristMs?: number;
};

export type SicherAntwort = { status: number; text: string; headers: Headers; url: string };

/**
 * Wie fetch, aber: jede Weiterleitung wird einzeln geprueft, und der Rumpf
 * wird STROEMEND gelesen und beim Ueberschreiten abgebrochen.
 *
 * Warum stroemend: `res.text()` laedt erst vollstaendig und prueft danach. Ein
 * Server, der 5 GB schickt, haette den Speicher der Function gefuellt, bevor
 * die Groessenpruefung ueberhaupt lief — der Deckel war ein Kommentar, keine
 * Schranke.
 */
export async function sicherFetch(
  eingabe: string,
  init: RequestInit,
  opts: SicherFetchOpts,
): Promise<SicherAntwort> {
  const maxHops = opts.maxHops ?? 3;
  let ziel = pruefeZiel(eingabe).toString();
  if (opts.bleibtBei && !gleicherAnbieter(opts.bleibtBei, ziel)) {
    throw new ZielVerbotenError("Diese Adresse gehört nicht zum angegebenen Server.");
  }

  for (let hop = 0; ; hop++) {
    // Ueber anbieterFetch: die Frist gilt damit auch dann, wenn ein Aufrufer
    // keine mitgibt. Ein vorhandenes init.signal bleibt erhalten.
    const res = await anbieterFetch(ziel, { ...init, redirect: "manual" }, opts.fristMs ?? SICHER_FRIST_MS);
    const umleitung = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!umleitung) return { status: res.status, text: await leseBegrenzt(res, opts.maxBytes), headers: res.headers, url: ziel };

    if (hop >= maxHops) throw new ZielVerbotenError("Die Adresse leitet zu oft weiter.");
    // Die Weiterleitung wird gegen DIESELBEN Regeln geprueft wie die erste
    // Adresse. Genau das fehlte: `redirect: "follow"` fuehrte die Pruefung ins
    // Leere, weil sie nur den ersten Hop sah.
    const naechste = pruefeZiel(new URL(umleitung, ziel).toString()).toString();
    if (opts.bleibtBei && !gleicherAnbieter(opts.bleibtBei, naechste)) {
      throw new ZielVerbotenError("Die Weiterleitung führt zu einem fremden Server.");
    }
    ziel = naechste;
  }
}

/** Liest den Rumpf und bricht ab, sobald die Grenze gerissen ist. */
async function leseBegrenzt(res: Response, maxBytes: number): Promise<string> {
  // Wenn der Server die Groesse selbst nennt, gar nicht erst anfangen.
  const angekuendigt = Number(res.headers.get("content-length") ?? "0");
  if (angekuendigt > maxBytes) {
    await res.body?.cancel();
    throw new ZielVerbotenError(`Die Antwort ist zu gross (${Math.round(angekuendigt / 1024)} KB).`);
  }
  if (!res.body) return "";

  const leser = res.body.getReader();
  const stuecke: Uint8Array[] = [];
  let gesamt = 0;
  try {
    for (;;) {
      const { done, value } = await leser.read();
      if (done) break;
      gesamt += value.byteLength;
      if (gesamt > maxBytes) {
        await leser.cancel();
        throw new ZielVerbotenError(`Die Antwort ist zu gross (über ${Math.round(maxBytes / 1024)} KB).`);
      }
      stuecke.push(value);
    }
  } finally {
    leser.releaseLock();
  }
  return new TextDecoder().decode(await new Blob(stuecke as BlobPart[]).arrayBuffer());
}
