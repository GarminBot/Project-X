// Signaturprüfung für WHOOP-Webhooks (siehe app/api/webhooks/whoop/route.ts).
//
// WHOOP signiert jeden Event-POST mit zwei Headern:
//   X-WHOOP-Signature           = base64(HMAC-SHA256(timestamp + rawBody, client_secret))
//   X-WHOOP-Signature-Timestamp = Millisekunden seit Epoche
// (Quelle: developer.whoop.com/docs/developing/webhooks, abgerufen 2026-07-30.)
//
// Anders als bei Strava (dessen Events unsigniert sind und nur einen Sync
// anstossen können) ist hier also eine echte Authentizitätsprüfung möglich —
// gefälschte Aufrufe werden abgewiesen, bevor irgendetwas passiert.

import { createHmac, timingSafeEqual } from "node:crypto";

// Toleranzfenster gegen Wiedereinspielen alter, abgefangener Requests.
const MAX_TIMESTAMP_SKEW_MS = 5 * 60 * 1000;

export function verifyWhoopSignature(
  rawBody: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
): { ok: true } | { ok: false; grund: string } {
  const secret = process.env.WHOOP_CLIENT_SECRET;
  if (!secret) return { ok: false, grund: "WHOOP_CLIENT_SECRET ist nicht konfiguriert." };
  if (!timestampHeader || !signatureHeader) return { ok: false, grund: "Signatur-Header fehlen." };

  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > MAX_TIMESTAMP_SKEW_MS) {
    return { ok: false, grund: "Zeitstempel ausserhalb des Toleranzfensters." };
  }

  const erwartet = createHmac("sha256", secret).update(timestampHeader + rawBody).digest();
  let geliefert: Buffer;
  try {
    geliefert = Buffer.from(signatureHeader, "base64");
  } catch {
    return { ok: false, grund: "Signatur ist kein gültiges Base64." };
  }
  if (geliefert.length !== erwartet.length || !timingSafeEqual(geliefert, erwartet)) {
    return { ok: false, grund: "Signatur stimmt nicht überein." };
  }
  return { ok: true };
}
