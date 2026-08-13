// Signaturpruefung fuer eingehende WhatsApp-/Meta-Webhooks.
//
// WARUM DAS NOETIG IST: der POST-Handler nahm bis hierher JEDEN Body
// ungeprueft an und reichte ihn an handleWhatsAppUpdate weiter. Wer die URL
// kennt — sie steht in der Meta-Konsole und wandert durch Logs —, konnte damit
// eine Nachricht im Namen eines beliebigen verknuepften Athleten einschleusen.
// Das ist nicht bloss Spam: der Coach hat Werkzeuge mit SCHREIBZUGRIFF
// (Trainingsplan aendern, Mahlzeiten erfassen, Gedaechtnis schreiben), und
// jeder eingeschleuste Text kostet ausserdem Modell-Tokens auf Rechnung des
// Betreibers. Der WHOOP-Webhook prueft seine Signatur seit dem ersten Tag
// (lib/whoopWebhook.ts) — hier fehlte sie.
//
// Meta signiert mit `X-Hub-Signature-256: sha256=<hex>`, HMAC-SHA256 ueber den
// ROHEN Body mit dem App Secret. Der rohe Body ist entscheidend: schon ein
// JSON.parse + JSON.stringify aendert Reihenfolge oder Escaping und laesst die
// Signatur scheitern.
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyWhatsAppSignature(
  rawBody: string,
  signatureHeader: string | null,
): { ok: true } | { ok: false; grund: string } {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) {
    // Bewusst ABLEHNEN statt durchlassen: ein ungeprueftes Webhook, das den
    // Coach mit Schreibrechten ansteuert, ist gefaehrlicher als ein
    // voruebergehend nicht funktionierender Kanal. Die Meldung nennt die
    // fehlende Variable, damit das beim Einrichten sofort auffaellt.
    return { ok: false, grund: "WHATSAPP_APP_SECRET ist nicht gesetzt — Webhook wird abgelehnt." };
  }
  if (!signatureHeader) return { ok: false, grund: "Header X-Hub-Signature-256 fehlt." };

  const [algo, hex] = signatureHeader.split("=", 2);
  if (algo !== "sha256" || !hex) return { ok: false, grund: "Signatur-Header hat ein unerwartetes Format." };

  const erwartet = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  let geliefert: Buffer;
  try {
    geliefert = Buffer.from(hex, "hex");
  } catch {
    return { ok: false, grund: "Signatur ist kein gültiges Hex." };
  }
  // Laengenpruefung VOR timingSafeEqual: die Funktion wirft bei
  // unterschiedlicher Laenge, statt false zu liefern.
  if (geliefert.length !== erwartet.length || !timingSafeEqual(geliefert, erwartet)) {
    return { ok: false, grund: "Signatur stimmt nicht überein." };
  }
  return { ok: true };
}
