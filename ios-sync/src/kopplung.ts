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

export type Kopplung = { token: string; url: string };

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
  return { token, url };
}

/** Adresse des Sync-Endpunkts fuer eine Kopplung. */
export function syncUrl(k: Kopplung): string {
  return `${k.url}/api/connections/apple-health/sync`;
}

/** Fuer die Anzeige: Server ohne Protokoll, Token nur angedeutet. */
export function kopplungKurz(k: Kopplung): string {
  return `${k.url.replace(/^https?:\/\//, "")} · Token …${k.token.slice(-4)}`;
}
