// Die reinen Teile des Google-Health-Webhooks — ohne next/server, damit sie
// ohne Request pruefbar sind (dasselbe Muster wie lib/whoopWebhook.ts und
// lib/corosWebhook.ts).

import { timingSafeEqual } from "node:crypto";

export type GeheimnisPruefung = { ok: true } | { ok: false; status: 401 | 503; grund: string };

/**
 * Das beim Anlegen des Subscribers hinterlegte Geheimnis, wie Google es im
 * Authorization-Header mitschickt. Die Referenz sagt "sent with each
 * notification using the Authorization header", nicht in welcher Form —
 * angenommen werden der nackte Wert und "Bearer <Wert>".
 *
 * Ohne eingerichtetes Geheimnis antwortet die Route mit 503, nicht mit 401:
 * "nicht eingerichtet" ist etwas anderes als "falsch", und ein 503 laesst
 * Google die Zustellung wiederholen, statt sie als abgelehnt zu verbuchen.
 */
export function pruefeGeheimnis(header: string | null, geheimnis: string | undefined): GeheimnisPruefung {
  if (!geheimnis) return { ok: false, status: 503, grund: "GOOGLE_HEALTH_WEBHOOK_SECRET ist nicht gesetzt" };
  if (!header) return { ok: false, status: 401, grund: "kein Authorization-Header" };
  const wert = header.replace(/^Bearer\s+/i, "").trim();
  const a = Buffer.from(wert);
  const b = Buffer.from(geheimnis);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, status: 401, grund: "Geheimnis stimmt nicht" };
  return { ok: true };
}

const ID_FELDER = ["healthUserId", "health_user_id", "userId", "user_id", "user", "name"];

/**
 * Alle healthUserIds aus einer Nutzlast unbekannten Formats.
 *
 * Gelesen werden die bekannten Feldnamen auf JEDER Ebene (Objekt, Array,
 * verschachtelt), und ein Ressourcenname "users/abc123" wird auf "abc123"
 * gekuerzt. Doppelte fallen weg. Eine ID ist eine Zeichenkette aus Buchstaben,
 * Ziffern, Binde- und Unterstrichen bis 63 Zeichen (Referenz: "up to 63").
 */
export function healthUserIdsAus(payload: unknown): string[] {
  const out = new Set<string>();
  const besuche = (v: unknown, tiefe: number) => {
    if (tiefe > 6 || v == null) return;
    if (Array.isArray(v)) {
      for (const x of v) besuche(x, tiefe + 1);
      return;
    }
    if (typeof v !== "object") return;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (ID_FELDER.includes(k) && typeof x === "string") {
        const id = x.replace(/^users\//, "").split("/")[0];
        if (/^[A-Za-z0-9_-]{1,63}$/.test(id) && id !== "me") out.add(id);
      } else {
        besuche(x, tiefe + 1);
      }
    }
  };
  besuche(payload, 0);
  return [...out];
}
