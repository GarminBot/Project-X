// Kopplungs-Link der iOS-Sync-App (AUFTRAG-IOS-SYNC-APP.md, 2.2).
//
// Eigenes URL-Schema, kein Universal Link: ein Universal Link braucht eine
// Datei auf der Domain UND ein Entitlement in der App, und jede
// Entitlement-Aenderung kostet einen EAS-Build (20-90 Minuten ohne Mac).
// Das Schema reicht fuer den ersten Weg; ist die App nicht installiert,
// passiert beim Tippen nichts — deshalb steht der TestFlight-Link daneben.
//
// Abhaengigkeitsfrei, damit die App dieselbe Datei importieren und den Link
// mit demselben Code wieder zerlegen kann (Phase 2).

export const SYNC_APP_SCHEMA = "aicoach-sync";
export const SYNC_APP_NAME = "Sniixx Sync";

/**
 * Der oeffentliche TestFlight-Einladungslink der externen Gruppe, angelegt
 * am 08.09.2026. Er ist per Definition oeffentlich (Apple verteilt ihn genau
 * dafuer), darf also im Code stehen; SYNC_APP_TESTFLIGHT_URL ueberschreibt
 * ihn, falls Apple je einen neuen ausgibt.
 */
const TESTFLIGHT_LINK = "https://testflight.apple.com/join/gAkA1J9m";

/** TestFlight-Einladungslink — Umgebungsvariable vor Vorgabe. */
export function testflightLink(): string | null {
  return process.env.SYNC_APP_TESTFLIGHT_URL?.trim() || TESTFLIGHT_LINK;
}

/**
 * aicoach-sync://pair?token=…&url=…
 *
 * encodeURIComponent statt URLSearchParams: Letzteres kodiert Leerzeichen als
 * "+", und ob iOS das in einem eigenen Schema als Leerzeichen liest, ist
 * nirgends dokumentiert.
 */
export function syncAppPairLink(token: string, serverUrl: string): string {
  return `${SYNC_APP_SCHEMA}://pair?token=${encodeURIComponent(token)}&url=${encodeURIComponent(serverUrl)}`;
}

/**
 * Der Kopplungs-Link fuer ANDROID (Health Connect): derselbe Link mit
 * `p=android`. Dieselbe App laeuft auf beiden Plattformen, aber das Token
 * gehoert zu GENAU einer Verbindung (apple_health oder health_connect). Ohne
 * die Kennung liesse sich ein iPhone-Code in die Android-App einlesen, und
 * jeder Lauf scheiterte mit "Token ungueltig" — die App sagt statt dessen
 * beim Koppeln, welcher Code fehlt (ios-sync/src/kopplung.ts).
 */
export function syncAppAndroidPairLink(token: string, serverUrl: string): string {
  return `${syncAppPairLink(token, serverUrl)}&p=android`;
}

/**
 * Wo es die Android-App gibt (Test-Link von Google Play oder Download). Kein
 * Vorgabewert wie bei TestFlight: solange der Betreiber keinen gesetzt hat,
 * sagt die Karte, dass die App noch nicht bereitsteht.
 */
export function androidAppLink(): string | null {
  return process.env.SYNC_APP_ANDROID_URL?.trim() || null;
}

/** Zerlegt den Link wieder — die App braucht genau diese Umkehrung. */
export function syncAppPairAus(link: string): { token: string; url: string; plattform: "ios" | "android" } | null {
  const m = link.match(/^aicoach-sync:\/\/pair\?(.*)$/);
  if (!m) return null;
  const p = new URLSearchParams(m[1]);
  const token = p.get("token")?.trim();
  const url = p.get("url")?.trim();
  if (!token || !url || !/^https?:\/\//.test(url)) return null;
  return { token, url, plattform: p.get("p") === "android" ? "android" : "ios" };
}

/**
 * Inhalt des QR-Codes: derselbe Link. Ein QR-Code mit https-Adresse waere
 * am Laptop klickbar, oeffnete aber nicht die App — der Scanner der App
 * versteht das Schema, Apples Kamera-App bietet es als Link an.
 */
export const syncAppQrInhalt = syncAppPairLink;
