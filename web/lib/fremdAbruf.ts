// Fremde Adressen abrufen — sicher (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 2).
//
// ── WARUM ES DAS BRAUCHT ────────────────────────────────────────────────────
// Bis hierher rief der Server nur bekannte Anbieter ab (Strava, Garmin, Google
// …). Die Streckensuche holt dagegen Seiten und Dateien von Adressen, die aus
// einer Websuche stammen — also von Adressen, die jemand anderes bestimmt.
// Eine Seite kann auf http://169.254.169.254/ (Metadaten-Dienst der Cloud),
// auf localhost oder auf ein internes Netz umleiten, oder einen Hostnamen
// benutzen, der auf eine solche Adresse aufloest. Das ist der klassische
// Server-Side-Request-Forgery-Weg.
//
// ── DIE PRUEFUNG SITZT IM VERBINDEN, NICHT DAVOR ────────────────────────────
// Den Namen vorher aufzuloesen und dann `fetch` zu rufen, liesse eine Luecke:
// fetch loest ein ZWEITES Mal auf, und ein boeswilliger DNS-Server antwortet
// beim ersten Mal oeffentlich, beim zweiten Mal intern (DNS-Rebinding).
// Deshalb laeuft der Abruf ueber node:https mit eigenem `lookup` — geprueft
// wird genau die Adresse, zu der verbunden wird. Keine neue Abhaengigkeit:
// undici liesse sich so einstellen, ist aber kein Teil der Projekt-Pakete.
//
// ── WAS SONST GILT ─────────────────────────────────────────────────────────
// Nur https. Umleitungen von Hand, hoechstens 3, jede neu geprueft. Ein festes
// Zeitlimit fuer den ganzen Abruf und ein Groessenlimit beim Lesen (nicht erst
// danach). Nur GET, keine Cookies, ein ehrlicher User-Agent. robots.txt wird
// beachtet (Vorschlag 3 des Auftrags, bestaetigt am 23.09.2026).

import dns from "node:dns";
import https from "node:https";
import net from "node:net";

/** Ehrlich: wer abruft, wozu, und wo man nachlesen kann. */
export const FREMD_USER_AGENT = "SniixxCoach/1.0 (+https://sniixx.com; Wettkampfstrecke fuer angemeldete Athleten)";
/** Der Name, unter dem robots.txt uns ansprechen kann. */
export const ROBOTS_NAME = "sniixxcoach";

export const MAX_UMLEITUNGEN = 3;
export const FREMD_ZEIT_MS = 10_000;

export type FremdFehler = "adresse" | "robots" | "zeit" | "zu_gross" | "status" | "umleitungen" | "netz";

export type FremdAntwort =
  | { ok: true; url: string; status: number; contentType: string | null; daten: Buffer }
  | { ok: false; url: string; fehler: FremdFehler; text: string };

// ── Adressen ────────────────────────────────────────────────────────────────

/**
 * Netze, in die ein Abruf nie gehen darf. Eine unveraenderliche
 * Nachschlagetabelle, einmal gebaut — kein Zustand.
 */
const INTERNE_NETZE: net.BlockList = (() => {
  const liste = new net.BlockList();
  const v4: [string, number][] = [
    ["0.0.0.0", 8], // "dieses Netz"
    ["10.0.0.0", 8],
    ["100.64.0.0", 10], // CGNAT
    ["127.0.0.0", 8],
    ["169.254.0.0", 16], // Link-Local, darin der Metadaten-Dienst der Clouds
    ["172.16.0.0", 12],
    ["192.0.0.0", 24],
    ["192.0.2.0", 24],
    ["192.168.0.0", 16],
    ["198.18.0.0", 15],
    ["198.51.100.0", 24],
    ["203.0.113.0", 24],
    ["224.0.0.0", 4], // Multicast
    ["240.0.0.0", 4], // reserviert, samt 255.255.255.255
  ];
  for (const [adresse, praefix] of v4) liste.addSubnet(adresse, praefix, "ipv4");
  const v6: [string, number][] = [
    ["::", 128],
    ["::1", 128],
    ["100::", 64], // Discard
    ["2001:db8::", 32], // Dokumentation
    ["fc00::", 7], // ULA
    ["fe80::", 10], // Link-Local
    ["ff00::", 8], // Multicast
  ];
  for (const [adresse, praefix] of v6) liste.addSubnet(adresse, praefix, "ipv6");
  return liste;
})();

/**
 * Darf zu dieser IP verbunden werden?
 *
 * IPv4 in IPv6 verpackt (::ffff:127.0.0.1) und NAT64 (64:ff9b::7f00:1) werden
 * ausgepackt — sonst liefe "localhost" als IPv6 durch die v4-Liste hindurch.
 */
export function istInterneAdresse(ip: string): boolean {
  const familie = net.isIP(ip);
  if (familie === 4) return INTERNE_NETZE.check(ip, "ipv4");
  if (familie !== 6) return true; // keine IP: nicht verbinden
  const klein = ip.toLowerCase();
  const verpackt = /^(?:::ffff:|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(klein);
  if (verpackt) return INTERNE_NETZE.check(verpackt[1], "ipv4");
  const hex = /^(?:::ffff:|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(klein);
  if (hex) {
    const hoch = parseInt(hex[1], 16);
    const tief = parseInt(hex[2], 16);
    return INTERNE_NETZE.check(`${hoch >> 8}.${hoch & 255}.${tief >> 8}.${tief & 255}`, "ipv4");
  }
  return INTERNE_NETZE.check(ip, "ipv6");
}

class AdressFehler extends Error {}

type LookupAntwort = { address: string; family: number };
type Aufloeser = (host: string) => Promise<LookupAntwort[]>;

const dnsAlle: Aufloeser = (host) => dns.promises.lookup(host, { all: true, verbatim: true });

/**
 * Der `lookup` fuer node:https: loest auf und verweigert, sobald AUCH NUR EINE
 * Adresse intern ist. Nicht "die erste oeffentliche nehmen" — ein Name, der
 * gleichzeitig auf eine interne Adresse zeigt, ist kein Versehen.
 */
export function sichererLookup(aufloesen: Aufloeser = dnsAlle) {
  return (
    host: string,
    optionen: { all?: boolean } | number | undefined,
    callback: (err: Error | null, adresse?: string | LookupAntwort[], familie?: number) => void,
  ) => {
    aufloesen(host).then(
      (adressen) => {
        if (adressen.length === 0 || adressen.some((a) => istInterneAdresse(a.address))) {
          callback(new AdressFehler(`${host} zeigt auf eine interne Adresse`));
          return;
        }
        if (typeof optionen === "object" && optionen?.all) callback(null, adressen);
        else callback(null, adressen[0].address, adressen[0].family);
      },
      (err: unknown) => callback(err instanceof Error ? err : new Error(String(err))),
    );
  };
}

/**
 * Taugt die Adresse ueberhaupt? Nur https, kein Benutzer:Passwort im Link,
 * und eine IP-Adresse direkt im Link wird hier geprueft — dafuer ruft Node
 * den `lookup` gar nicht erst auf.
 */
export function pruefeAdresse(roh: string): { ok: true; url: URL } | { ok: false; text: string } {
  let url: URL;
  try {
    url = new URL(roh);
  } catch {
    return { ok: false, text: "keine gueltige Adresse" };
  }
  if (url.protocol !== "https:") return { ok: false, text: "nur https" };
  if (url.username || url.password) return { ok: false, text: "Zugangsdaten im Link" };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && istInterneAdresse(host)) return { ok: false, text: "interne Adresse" };
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, text: "interner Name" };
  }
  return { ok: true, url };
}

// ── Ein einzelner Abruf ─────────────────────────────────────────────────────

export type EinzelAntwort = { status: number; headers: Record<string, string | string[] | undefined>; daten: Buffer };

/** Ein GET ohne Umleitung — austauschbar fuer Tests. */
export type Anfrage = (url: URL, opts: { signal: AbortSignal; maxBytes: number }) => Promise<EinzelAntwort>;

export class GroessenFehler extends Error {}

/**
 * Einen Strom lesen, aber hoechstens `maxBytes` — beim Lesen abgebrochen,
 * nicht erst danach. Eine angekuendigte Laenge ueber der Grenze bricht sofort
 * ab. Eigene Funktion, damit sich die Grenze ohne HTTPS-Server pruefen laesst.
 */
export function sammleBegrenzt(
  strom: NodeJS.ReadableStream & { destroy?: () => void },
  maxBytes: number,
  angekuendigt?: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (angekuendigt != null && Number.isFinite(angekuendigt) && angekuendigt > maxBytes) {
      strom.destroy?.();
      reject(new GroessenFehler());
      return;
    }
    const teile: Buffer[] = [];
    let summe = 0;
    let fertig = false;
    strom.on("data", (stueck: Buffer) => {
      if (fertig) return;
      summe += stueck.length;
      if (summe > maxBytes) {
        fertig = true;
        strom.destroy?.();
        reject(new GroessenFehler());
        return;
      }
      teile.push(stueck);
    });
    strom.on("end", () => {
      if (!fertig) resolve(Buffer.concat(teile));
    });
    strom.on("error", (err) => {
      if (!fertig) reject(err);
    });
  });
}

export const httpsAnfrage: Anfrage = (url, { signal, maxBytes }) =>
  new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        lookup: sichererLookup() as unknown as typeof dns.lookup,
        headers: {
          "user-agent": FREMD_USER_AGENT,
          accept: "text/html,application/xhtml+xml,application/gpx+xml,application/xml;q=0.9,*/*;q=0.5",
          // Unkomprimiert: das Groessenlimit zaehlt dann die echten Bytes.
          "accept-encoding": "identity",
        },
        signal,
      },
      (res) => {
        sammleBegrenzt(res, maxBytes, Number(res.headers["content-length"])).then(
          (daten) => resolve({ status: res.statusCode ?? 0, headers: res.headers, daten }),
          reject,
        );
      },
    );
    req.on("error", reject);
  });

/**
 * Eine fremde Adresse holen — mit Umleitungen, Zeit- und Groessenlimit.
 *
 * Gibt IMMER ein Ergebnis zurueck statt zu werfen: die Streckensuche
 * probiert mehrere Adressen, und eine kaputte darf die anderen nicht
 * mitreissen.
 */
export async function holeFremd(
  roh: string,
  opts: { maxBytes: number; zeitMs?: number; anfrage?: Anfrage },
): Promise<FremdAntwort> {
  const anfrage = opts.anfrage ?? httpsAnfrage;
  const signal = AbortSignal.timeout(opts.zeitMs ?? FREMD_ZEIT_MS);
  let aktuell = roh;
  for (let schritt = 0; schritt <= MAX_UMLEITUNGEN; schritt++) {
    const geprueft = pruefeAdresse(aktuell);
    if (!geprueft.ok) return { ok: false, url: aktuell, fehler: "adresse", text: geprueft.text };
    let antwort: EinzelAntwort;
    try {
      antwort = await anfrage(geprueft.url, { signal, maxBytes: opts.maxBytes });
    } catch (err) {
      if (err instanceof GroessenFehler) return { ok: false, url: aktuell, fehler: "zu_gross", text: `mehr als ${opts.maxBytes} Bytes` };
      if (err instanceof AdressFehler || (err instanceof Error && err.cause instanceof AdressFehler)) {
        return { ok: false, url: aktuell, fehler: "adresse", text: err.message };
      }
      if (signal.aborted) return { ok: false, url: aktuell, fehler: "zeit", text: "Zeitlimit" };
      return { ok: false, url: aktuell, fehler: "netz", text: err instanceof Error ? err.message : String(err) };
    }
    if (antwort.status >= 300 && antwort.status < 400) {
      const ziel = antwort.headers.location;
      const naechste = Array.isArray(ziel) ? ziel[0] : ziel;
      if (!naechste) return { ok: false, url: aktuell, fehler: "status", text: `Umleitung ohne Ziel (${antwort.status})` };
      aktuell = new URL(naechste, geprueft.url).toString();
      continue;
    }
    if (antwort.status < 200 || antwort.status >= 300) {
      return { ok: false, url: aktuell, fehler: "status", text: `HTTP ${antwort.status}` };
    }
    const typ = antwort.headers["content-type"];
    return { ok: true, url: aktuell, status: antwort.status, contentType: (Array.isArray(typ) ? typ[0] : typ) ?? null, daten: antwort.daten };
  }
  return { ok: false, url: aktuell, fehler: "umleitungen", text: `mehr als ${MAX_UMLEITUNGEN} Umleitungen` };
}

/**
 * Text aus einer Antwort — im Zeichensatz, den die Seite angibt, sonst UTF-8.
 * Genau genug fuer die Belegpflicht: "2'609" muss als "2'609" ankommen und
 * nicht als Ersatzzeichen, sonst faende sich eine echte Zahl nicht wieder.
 */
export function alsText(a: { contentType: string | null; daten: Buffer }): string {
  const ausKopf = /charset=["']?([\w-]+)/i.exec(a.contentType ?? "")?.[1];
  const anfang = a.daten.subarray(0, 2048).toString("latin1");
  const ausSeite = /<meta[^>]+charset=["']?([\w-]+)/i.exec(anfang)?.[1] ?? /encoding=["']([\w-]+)["']/i.exec(anfang)?.[1];
  const satz = (ausKopf ?? ausSeite ?? "utf-8").toLowerCase();
  try {
    return new TextDecoder(satz === "iso-8859-1" || satz === "latin1" ? "windows-1252" : satz).decode(a.daten);
  } catch {
    return new TextDecoder("utf-8").decode(a.daten);
  }
}

// ── robots.txt ──────────────────────────────────────────────────────────────

type Regel = { erlaubt: boolean; muster: string };

/**
 * robots.txt lesen (RFC 9309, das Noetige): die Gruppe fuer unseren Namen,
 * sonst die fuer "*"; laengste passende Regel gewinnt, bei Gleichstand Allow.
 * Leere Disallow-Zeilen verbieten nichts.
 */
export function robotsErlaubt(robots: string, pfad: string, name = ROBOTS_NAME): boolean {
  const gruppen: { agenten: string[]; regeln: Regel[] }[] = [];
  let aktuelle: { agenten: string[]; regeln: Regel[] } | null = null;
  let letzteWarAgent = false;
  for (const rohzeile of robots.split(/\r?\n/)) {
    const zeile = rohzeile.replace(/#.*$/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(zeile);
    if (!m) continue;
    const feld = m[1].toLowerCase();
    const wert = m[2].trim();
    if (feld === "user-agent") {
      if (!aktuelle || !letzteWarAgent) {
        aktuelle = { agenten: [], regeln: [] };
        gruppen.push(aktuelle);
      }
      aktuelle.agenten.push(wert.toLowerCase());
      letzteWarAgent = true;
      continue;
    }
    letzteWarAgent = false;
    if (!aktuelle) continue;
    if (feld === "allow" || feld === "disallow") {
      if (feld === "disallow" && wert === "") continue;
      aktuelle.regeln.push({ erlaubt: feld === "allow", muster: wert });
    }
  }
  const unsere = gruppen.filter((g) => g.agenten.some((a) => a !== "*" && name.includes(a)));
  const gewaehlt = unsere.length > 0 ? unsere : gruppen.filter((g) => g.agenten.includes("*"));
  const regeln = gewaehlt.flatMap((g) => g.regeln);

  let beste: Regel | null = null;
  for (const r of regeln) {
    if (!passt(r.muster, pfad)) continue;
    if (!beste || r.muster.length > beste.muster.length || (r.muster.length === beste.muster.length && r.erlaubt)) beste = r;
  }
  return beste ? beste.erlaubt : true;
}

/**
 * Ein robots-Muster gegen einen Pfad: `*` steht fuer beliebig viel, ein `$`
 * am Ende verankert. Muster aus einer fremden Datei — deshalb begrenzt, sonst
 * liesse sich mit vielen Sternen die Pruefung selbst lahmlegen.
 */
function passt(muster: string, pfad: string): boolean {
  if (muster.length > 500 || (muster.match(/\*/g)?.length ?? 0) > 10) return false;
  const anker = muster.endsWith("$");
  const kern = anker ? muster.slice(0, -1) : muster;
  const quelle = kern
    .split("*")
    .map((t) => t.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${quelle}${anker ? "$" : ""}`).test(pfad);
}

/**
 * Darf dieser Pfad abgerufen werden? Fragt robots.txt des Hosts — einmal je
 * Host und Suche (`merker` gehoert dem Aufrufer, siehe lib/streckenSuche.ts:
 * ein Zwischenspeicher im Modul waere Zustand ueber Invocations hinweg).
 *
 * RFC 9309: nicht erreichbar wegen 4xx → alles erlaubt; wegen 5xx oder Netz
 * → nichts erlaubt. Hoeflich im Zweifel.
 */
export async function darfAbrufen(
  url: URL,
  merker: Map<string, string | null>,
  opts: { anfrage?: Anfrage } = {},
): Promise<boolean> {
  const host = url.host;
  if (!merker.has(host)) {
    const r = await holeFremd(`https://${host}/robots.txt`, { maxBytes: 200_000, zeitMs: 5_000, anfrage: opts.anfrage });
    if (r.ok) merker.set(host, alsText(r));
    else if (r.fehler === "status" && /HTTP 4\d\d/.test(r.text)) merker.set(host, "");
    else merker.set(host, null); // unerreichbar: nichts erlaubt
  }
  const robots = merker.get(host);
  if (robots == null) return false;
  return robotsErlaubt(robots, url.pathname + url.search);
}
