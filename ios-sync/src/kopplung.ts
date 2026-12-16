// Kopplung: der Link, den /verbindungen erzeugt (web/lib/syncAppLink.ts),
// wird hier wieder zerlegt. Dieselbe Regel wie dort, nur rueckwaerts —
// und ohne Import ueber die Ordnergrenze (siehe wire.ts, Kopf).
//
// Zwei Wege kommen hier an: der Knopf "Auf diesem iPhone koppeln" (iOS
// oeffnet die App mit dem Link) und ein von Hand eingefuegter Link, falls der
// QR-Code am Laptop nicht von der Kamera-App angeboten wird.
//
// Importiert nichts aus React Native — pruefbar mit node:test.

export const SCHEMA = "aicoach-sync";

/**
 * Fuer welche Plattform der Code ausgestellt ist. Seit dem 31.10.2026 laeuft
 * dieselbe App auch auf Android (Health Connect) — mit einem EIGENEN Token
 * beim Server (connections health_connect statt apple_health). Der Link traegt
 * dafuer `p=android`; ohne ist es ein iPhone-Code, wie alle Links davor.
 */
export type Plattform = "ios" | "android";

export type Kopplung = { token: string; url: string; plattform: Plattform };

export function kopplungAus(link: string | null | undefined): Kopplung | null {
  if (!link) return null;
  const m = link.trim().match(/^aicoach-sync:\/\/pair\?(.*)$/i);
  if (!m) return null;
  const p = new URLSearchParams(m[1]);
  const token = p.get("token")?.trim();
  const url = p.get("url")?.trim().replace(/\/+$/, "");
  if (!token || !url) return null;
  // Nur https gegen den Server — ausser localhost fuer den Entwicklungs-Build,
  // der ueber Metro auf denselben Rechner zeigt.
  if (!/^https:\/\//.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.)/.test(url)) return null;
  // Token-Form wie beim Erzeugen (randomBytes(24).toString("base64url")).
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) return null;
  return { token, url, plattform: p.get("p") === "android" ? "android" : "ios" };
}

/** Adresse des Sync-Endpunkts fuer eine Kopplung — je Plattform ein eigener Empfaenger. */
export function syncUrl(k: Kopplung): string {
  return k.plattform === "android" ? `${k.url}/api/connections/health-connect/sync` : `${k.url}/api/connections/apple-health/sync`;
}

/**
 * Adresse der Widget-Daten (web/app/api/connections/apple-health/widget) —
 * dasselbe Token wie beim Sync. Nur iPhone: das Widget gibt es nur dort.
 */
export function widgetUrl(k: Kopplung): string {
  return `${k.url}/api/connections/apple-health/widget`;
}

/**
 * Passt der Code zur Plattform, auf der die App laeuft? Ein iPhone-Code in
 * der Android-App (oder umgekehrt) faende beim Server kein Konto: jeder Lauf
 * endete mit "Token ungueltig". Die App sagt es deshalb schon beim Koppeln.
 */
export function falschePlattform(k: Kopplung, laeuftAuf: Plattform): string | null {
  if (k.plattform === laeuftAuf) return null;
  return laeuftAuf === "android"
    ? "Das ist ein Code für das iPhone (Apple Health). Hol dir in Sniixx unter Verbindungen › Health Connect einen Android-Code."
    : "Das ist ein Code für Android (Health Connect). Hol dir in Sniixx unter Verbindungen › Apple Health einen iPhone-Code.";
}

/** Fuer die Anzeige: Server ohne Protokoll, Token nur angedeutet. */
export function kopplungKurz(k: Kopplung): string {
  return `${k.url.replace(/^https?:\/\//, "")} · Token …${k.token.slice(-4)}`;
}
