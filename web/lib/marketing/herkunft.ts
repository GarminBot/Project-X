// Woher ein Konto kam — die Regeln, rein und OHNE Importe.
//
// Ohne Importe, weil drei Seiten dieselben Namen und Regeln brauchen: proxy.ts
// (setzt das Cookie aus den Kampagnen-Parametern), die Registrierung (liest es)
// und die Tests. Die Website reicht die Parameter in public/bewegung.js weiter;
// dort steht dieselbe Liste noch einmal, weil das Skript nichts laden darf —
// tests/marketingHerkunft.test.mjs haelt beide gleich.
//
// ── DER WEG ────────────────────────────────────────────────────────────────
//
//   Anzeige/Beitrag → sniixx.com/?utm_…&gclid=… (Website)
//     bewegung.js merkt sich die Parameter fuer den Tab (sessionStorage) und
//     haengt sie an jeden Knopf in die App
//   → app.sniixx.com/login?neu=1&utm_…           (App)
//     proxy.ts schreibt sie ins Cookie sx_herkunft (30 Tage, erster und
//     letzter Kontakt)
//   → Registrierung per E-Mail oder Google
//     lib/marketing/herkunftRepo.ts legt die Zeile in marketing_herkunft an
//
// ── WAS NICHT HIER STEHT ───────────────────────────────────────────────────
//
// Keine Personendaten: das Cookie traegt nur Parameter, die in der Adresse
// standen, und die Seite, auf der jemand ankam. Kein Pixel, kein Dritter.

export const HERKUNFT_COOKIE = "sx_herkunft";

/** 30 Tage — so lange zaehlt ein Werbeklick fuer eine Registrierung (Zuordnungsfenster). */
export const HERKUNFT_COOKIE_SEKUNDEN = 30 * 24 * 60 * 60;
export const ZUORDNUNG_FENSTER_MS = HERKUNFT_COOKIE_SEKUNDEN * 1000;

/** Die Parameter, die gelesen werden — dieselbe Liste wie in site/public/bewegung.js. */
export const KAMPAGNEN_PARAMETER = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "gclid",
  "gbraid",
  "wbraid",
  "fbclid",
  "ttclid",
] as const;

/** Von der Website angehaengt: die Seite, auf der jemand ankam, und der Host, von dem er kam. */
export const SEITE_PARAMETER = "h_seite";
export const VERWEIS_PARAMETER = "h_ref";

const MAX_LAENGE = 200;

export type Kontakt = {
  quelle?: string;
  medium?: string;
  kampagne?: string;
  inhalt?: string;
  begriff?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  ttclid?: string;
  /** Landeseite auf der Website, z. B. "/preise". */
  seite?: string;
  /** Host der verweisenden Seite (nie die volle Adresse), z. B. "www.google.com". */
  verweis?: string;
  /** ISO-Zeitpunkt des Kontakts. */
  am: string;
};

export type Herkunft = { erster: Kontakt; letzter: Kontakt };

const FELD_VON: Record<string, keyof Kontakt> = {
  utm_source: "quelle",
  utm_medium: "medium",
  utm_campaign: "kampagne",
  utm_content: "inhalt",
  utm_term: "begriff",
  gclid: "gclid",
  gbraid: "gbraid",
  wbraid: "wbraid",
  fbclid: "fbclid",
  ttclid: "ttclid",
};

/** Ein Wert aus der Adresse: getrimmt, ohne Steuerzeichen, begrenzt. Leer = nicht da. */
function sauber(wert: unknown): string | undefined {
  if (typeof wert !== "string") return undefined;
  const s = wert.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_LAENGE);
  return s || undefined;
}

/** Nur ein Pfad, nie eine fremde Adresse — die Landeseite ist immer unsere. */
function sauberePfad(wert: unknown): string | undefined {
  const s = sauber(wert);
  if (!s || !s.startsWith("/") || s.startsWith("//")) return undefined;
  return s.split(/[?#]/)[0].slice(0, 120);
}

/** Nur ein Hostname ("www.google.com"), nie Pfad oder Query — die koennten Suchbegriffe tragen. */
function sauberHost(wert: unknown): string | undefined {
  const s = sauber(wert)?.toLowerCase();
  if (!s) return undefined;
  const host = s.replace(/^[a-z]+:\/\//, "").split(/[/?#:]/)[0];
  return /^[a-z0-9.-]{3,100}$/.test(host) ? host : undefined;
}

/**
 * Der Kontakt aus einer Adresse — oder null, wenn sie keinen Kampagnen-
 * Parameter traegt. Ein blosser Verweis-Host (h_ref) zaehlt auch: so wird
 * eine Registrierung aus der Google-Suche sichtbar, ohne dass je ein Klick-
 * Parameter existiert hat.
 */
export function kontaktAus(params: URLSearchParams, jetzt: Date): Kontakt | null {
  const k: Kontakt = { am: jetzt.toISOString() };
  let etwas = false;
  for (const name of KAMPAGNEN_PARAMETER) {
    const w = sauber(params.get(name));
    if (w) {
      (k as Record<string, string>)[FELD_VON[name]] = w;
      etwas = true;
    }
  }
  const verweis = sauberHost(params.get(VERWEIS_PARAMETER));
  if (verweis && !istEigenerHost(verweis)) {
    k.verweis = verweis;
    etwas = true;
  }
  if (!etwas) return null;
  const seite = sauberePfad(params.get(SEITE_PARAMETER));
  if (seite) k.seite = seite;
  return k;
}

function istEigenerHost(host: string): boolean {
  return host === "sniixx.com" || host.endsWith(".sniixx.com") || host === "localhost";
}

/** Der erste Kontakt bleibt, der letzte wird ersetzt. */
export function fuehreZusammen(alt: Herkunft | null, neu: Kontakt): Herkunft {
  return alt ? { erster: alt.erster, letzter: neu } : { erster: neu, letzter: neu };
}

// ── DAS COOKIE ─────────────────────────────────────────────────────────────
//
// base64url(JSON). Gelesen wird misstrauisch: das Cookie kommt vom Browser,
// und was darin steht, landet in der Datenbank. Nur bekannte Felder, nur
// Texte, begrenzt — ein manipuliertes Cookie ergibt null, nie einen Fehler.

function zuBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function ausBase64Url(text: string): string | null {
  try {
    const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

export function codiereHerkunft(h: Herkunft): string {
  return zuBase64Url(JSON.stringify(h));
}

function pruefeKontakt(roh: unknown): Kontakt | null {
  if (!roh || typeof roh !== "object") return null;
  const r = roh as Record<string, unknown>;
  const am = sauber(r.am);
  if (!am || !Number.isFinite(Date.parse(am))) return null;
  const k: Kontakt = { am };
  for (const feld of Object.values(FELD_VON)) {
    const w = sauber(r[feld]);
    if (w) (k as Record<string, string>)[feld] = w;
  }
  const seite = sauberePfad(r.seite);
  if (seite) k.seite = seite;
  const verweis = sauberHost(r.verweis);
  if (verweis) k.verweis = verweis;
  return k;
}

export function dekodiereHerkunft(wert: string | null | undefined): Herkunft | null {
  if (!wert || wert.length > 4000) return null;
  const json = ausBase64Url(wert);
  if (!json) return null;
  try {
    const roh = JSON.parse(json) as { erster?: unknown; letzter?: unknown };
    const erster = pruefeKontakt(roh?.erster);
    const letzter = pruefeKontakt(roh?.letzter);
    if (!erster || !letzter) return null;
    return { erster, letzter };
  } catch {
    return null;
  }
}

// ── DER KANAL ──────────────────────────────────────────────────────────────

export const KANAELE = [
  "google-ads",
  "meta-ads",
  "tiktok-ads",
  "andere-anzeige",
  "google-suche",
  "andere-suche",
  "instagram",
  "facebook",
  "tiktok",
  "strava",
  "empfehlung",
  "runclub",
  "newsletter",
  "verweis",
  "unbekannt",
] as const;
export type Kanal = (typeof KANAELE)[number];

/** Bezahlte Kanaele — nur sie zaehlen fuer die Selbstfinanzierungs-Regel der Werbung. */
export const BEZAHLTE_KANAELE: readonly Kanal[] = ["google-ads", "meta-ads", "tiktok-ads", "andere-anzeige"];

export const KANAL_NAMEN: Record<Kanal, string> = {
  "google-ads": "Google-Anzeigen",
  "meta-ads": "Meta-Anzeigen",
  "tiktok-ads": "TikTok-Anzeigen",
  "andere-anzeige": "Andere Anzeigen",
  "google-suche": "Google-Suche",
  "andere-suche": "Andere Suchmaschine",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  strava: "Strava",
  empfehlung: "Empfehlung",
  runclub: "Runclub/Verein",
  newsletter: "E-Mail",
  verweis: "Andere Website",
  unbekannt: "Unbekannt",
};

/** Die Antworten auf „Wie hast du von Sniixx erfahren?“. */
export const SELBSTAUSKUNFT = [
  { id: "instagram", text: "Instagram" },
  { id: "tiktok", text: "TikTok" },
  { id: "google", text: "Google-Suche" },
  { id: "strava", text: "Strava" },
  { id: "empfehlung", text: "Freund oder Empfehlung" },
  { id: "runclub", text: "Runclub oder Verein" },
  { id: "anzeige", text: "Eine Anzeige" },
  { id: "anderes", text: "Anderes" },
] as const;
export type Selbstauskunft = (typeof SELBSTAUSKUNFT)[number]["id"];

export function istSelbstauskunft(v: unknown): v is Selbstauskunft {
  return typeof v === "string" && SELBSTAUSKUNFT.some((s) => s.id === v);
}

const SELBST_ZU_KANAL: Record<Selbstauskunft, Kanal> = {
  instagram: "instagram",
  tiktok: "tiktok",
  google: "google-suche",
  strava: "strava",
  empfehlung: "empfehlung",
  runclub: "runclub",
  anzeige: "andere-anzeige",
  anderes: "unbekannt",
};

const BEZAHLT_MEDIUM = /^(cpc|ppc|paid|paid[_-]?social|paidsocial|display|ads?|sem|cpm)$/i;
const META_QUELLE = /^(meta|facebook|fb|instagram|ig)$/i;
const GOOGLE_QUELLE = /^(google|adwords|google[_-]?ads)$/i;
const TIKTOK_QUELLE = /^(tiktok|tt)$/i;

/** Was ein einzelner Kontakt ueber den Kanal sagt — null, wenn er nichts sagt. */
export function kanalAusKontakt(k: Kontakt): Kanal | null {
  // Klick-IDs der Werbeplattformen. fbclid fehlt hier mit Absicht: Meta haengt
  // es an JEDEN ausgehenden Link, auch an einen Link in einem gewoehnlichen
  // Beitrag. Bezahlt ist ein Meta-Klick nur, wenn unsere Anzeige es im
  // utm_medium sagt (die Meta-Rolle setzt die Parameter selbst).
  if (k.gclid || k.gbraid || k.wbraid) return "google-ads";
  if (k.ttclid) return "tiktok-ads";
  const quelle = k.quelle ?? "";
  const medium = k.medium ?? "";
  if (BEZAHLT_MEDIUM.test(medium)) {
    if (GOOGLE_QUELLE.test(quelle)) return "google-ads";
    if (META_QUELLE.test(quelle)) return "meta-ads";
    if (TIKTOK_QUELLE.test(quelle)) return "tiktok-ads";
    return "andere-anzeige";
  }
  if (/^(empfehlung|referral|einladung)$/i.test(quelle) || /^referral$/i.test(medium)) return "empfehlung";
  if (/^(e-?mail|newsletter)$/i.test(medium) || /^newsletter$/i.test(quelle)) return "newsletter";
  if (/instagram|^ig$/i.test(quelle)) return "instagram";
  if (/facebook|^fb$/i.test(quelle)) return "facebook";
  if (/tiktok/i.test(quelle)) return "tiktok";
  if (/strava/i.test(quelle)) return "strava";
  if (/runclub|verein|club/i.test(quelle)) return "runclub";
  if (/^google$/i.test(quelle) && /^organic$/i.test(medium)) return "google-suche";
  const v = k.verweis ?? "";
  if (v) {
    if (/(^|\.)google\.[a-z.]+$/.test(v)) return "google-suche";
    if (/(^|\.)(bing\.com|duckduckgo\.com|ecosia\.org|yahoo\.com|startpage\.com|qwant\.com|search\.brave\.com)$/.test(v)) return "andere-suche";
    if (/(^|\.)instagram\.com$/.test(v)) return "instagram";
    if (/(^|\.)(facebook\.com|fb\.com)$/.test(v)) return "facebook";
    if (/(^|\.)tiktok\.com$/.test(v)) return "tiktok";
    if (/(^|\.)strava\.(com|app\.link)$/.test(v)) return "strava";
    return "verweis";
  }
  if (k.fbclid) return "facebook";
  if (quelle) return "verweis";
  return null;
}

export type Zuordnung = { kanal: Kanal; kampagne: string | null };

/**
 * Der Kanal einer Registrierung. Die Reihenfolge ist die Regel:
 *
 *   1. Ein bezahlter Klick im Zuordnungsfenster (30 Tage vor der Registrierung)
 *      — der LETZTE vor dem ersten, weil er die Registrierung ausgeloest hat.
 *      Bezahlt schlaegt alles andere: nur so laesst sich ehrlich sagen, was
 *      die Werbung gebracht hat (Budget-Regel in lib/marketing/leitplanken.ts).
 *   2. Ein Empfehlungscode.
 *   3. Die Selbstauskunft — fuer Mundpropaganda, Runclub und Strava-Signatur
 *      ist sie die einzige Quelle; sie schlaegt den blossen Verweis-Host.
 *   4. Was die Kontakte sonst sagen (letzter vor erstem).
 *   5. Unbekannt.
 */
export function kanalAus(a: {
  herkunft: Herkunft | null;
  selbstauskunft?: Selbstauskunft | null;
  empfohlen?: boolean;
  registriertAm: Date;
}): Zuordnung {
  const kontakte = a.herkunft ? [a.herkunft.letzter, a.herkunft.erster] : [];
  const imFenster = (k: Kontakt) => {
    const t = Date.parse(k.am);
    return t <= a.registriertAm.getTime() + 60_000 && a.registriertAm.getTime() - t <= ZUORDNUNG_FENSTER_MS;
  };
  for (const k of kontakte) {
    const kanal = kanalAusKontakt(k);
    if (kanal && BEZAHLTE_KANAELE.includes(kanal) && imFenster(k)) {
      return { kanal, kampagne: k.kampagne ?? null };
    }
  }
  if (a.empfohlen) return { kanal: "empfehlung", kampagne: null };
  if (a.selbstauskunft && a.selbstauskunft !== "anderes" && a.selbstauskunft !== "anzeige") {
    return { kanal: SELBST_ZU_KANAL[a.selbstauskunft], kampagne: null };
  }
  for (const k of kontakte) {
    const kanal = kanalAusKontakt(k);
    if (kanal && !BEZAHLTE_KANAELE.includes(kanal)) return { kanal, kampagne: k.kampagne ?? null };
  }
  // "Eine Anzeige" ohne Klick-ID: wir wissen nicht, welche — zaehlt nicht fuer
  // einen bestimmten Kanal, damit kein Budget auf ein Geruecht hin waechst.
  if (a.selbstauskunft === "anzeige") return { kanal: "andere-anzeige", kampagne: null };
  return { kanal: "unbekannt", kampagne: null };
}

/** Hat der Kontakt eine Klick-ID, die sich an eine Plattform zurueckmelden liesse? */
export function rueckmeldbarePlattformen(h: Herkunft | null): ("google" | "meta")[] {
  if (!h) return [];
  const p = new Set<"google" | "meta">();
  for (const k of [h.letzter, h.erster]) {
    if (k.gclid || k.gbraid || k.wbraid) p.add("google");
    if (k.fbclid) p.add("meta");
  }
  return [...p];
}

/**
 * Wen die Einwilligungsfrage nennt — "Google", "Meta", "Google und Meta" —
 * oder null: dann gibt es nichts zurueckzumelden, und die Frage entfaellt.
 */
export function einwilligungsPlattform(h: Herkunft | null): string | null {
  const p = rueckmeldbarePlattformen(h);
  if (p.length === 0) return null;
  return p.map((x) => (x === "google" ? "Google" : "Meta")).sort().join(" und ");
}

/**
 * Metas Klick-Kennung im Format der Conversions API: fb.1.<ms>.<fbclid>.
 * Der Zeitpunkt ist der des Klicks (Ankunft auf der Website), nicht der der
 * Meldung — so verlangt es Meta.
 */
export function fbcAus(k: Kontakt): string | null {
  if (!k.fbclid) return null;
  const ms = Date.parse(k.am);
  return Number.isFinite(ms) ? `fb.1.${ms}.${k.fbclid}` : null;
}
