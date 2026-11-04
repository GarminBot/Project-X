// Eine Sprachnachricht aus dem Browser — die Pruefung vor der Transkription.
//
// Getrennt von der Route (app/api/coach/sprachnachricht/route.ts), damit sie
// ohne Sitzung pruefbar ist: die Route macht Auth und Spur, hier steht die
// Fachlogik. Derselbe Ablauf wie bei Telegram (lib/telegram.ts,
// handleSprachnachricht), nur dass die Datei nicht heruntergeladen, sondern
// hochgeladen wird. Zurueck geht NUR der Text — das Senden an den Coach
// uebernimmt der Client ueber /api/coach, damit Streaming, Marker und
// Fehlerpfade dort unveraendert bleiben.

import { audioFormatAus } from "./telegramDatei";
import { MAX_AUFNAHME_SEKUNDEN, MAX_WEB_AUFNAHME_BYTES } from "./sprachAufnahme";
import { sprachFehlerText, transkribiere } from "./transkription";
import { aboPauseHinweis } from "./budget";

export type WebTranskriptAntwort = {
  status: number;
  body: { ok: true; text: string; dauerMs: number } | { ok: false; grund: string; meldung: string };
};

const nein = (status: number, grund: string, meldung: string): WebTranskriptAntwort => ({
  status,
  body: { ok: false, grund, meldung },
});

/**
 * Formulardaten: `audio` (die Aufnahme als Datei) und `dauer` (Sekunden,
 * vom Client gemessen — der Server kann die Laenge einer komprimierten
 * Aufnahme nicht ohne Decoder bestimmen; die Groesse prueft er selbst).
 */
export async function verarbeiteSprachnachricht(userId: string, form: FormData): Promise<WebTranskriptAntwort> {
  const datei = form.get("audio");
  if (!(datei instanceof Blob)) return nein(400, "keine-datei", "Keine Aufnahme erhalten.");
  const name = datei instanceof File ? datei.name : undefined;
  const format = audioFormatAus(datei.type, name);
  if (!format) {
    return nein(415, "format", `Dieses Audioformat (${datei.type || "unbekannt"}) kann ich nicht lesen — versuch es in einem anderen Browser oder schreib es mir als Text.`);
  }
  const dauer = Number(form.get("dauer") ?? 0);
  if (Number.isFinite(dauer) && dauer > MAX_AUFNAHME_SEKUNDEN) {
    return nein(413, "zu-lang", `Ich höre bis ${MAX_AUFNAHME_SEKUNDEN / 60} Minuten zu — sag es in zwei Teilen.`);
  }
  if (datei.size > MAX_WEB_AUFNAHME_BYTES) return nein(413, "zu-gross", "Die Aufnahme ist zu gross — sag es in zwei Teilen.");
  if (datei.size < 100) return nein(422, "leer", "Die Aufnahme war leer — versuch es nochmal.");
  // In einer Abo-Pause hoert der Coach nicht zu — die Transkription kostet ein
  // Modell (lib/aboPause.ts). Der Satz sagt, wo es weitergeht.
  const pause = await aboPauseHinweis(userId);
  if (pause) return nein(403, "pausiert", pause);

  const base64 = Buffer.from(await datei.arrayBuffer()).toString("base64");
  const t = await transkribiere(userId, {
    base64,
    format: format.format,
    dauerSek: Number.isFinite(dauer) && dauer > 0 ? dauer : undefined,
  });
  if (!t.ok) {
    const status = t.grund === "nicht-verfuegbar" ? 503 : t.grund === "leer" ? 422 : 502;
    return nein(status, t.grund, sprachFehlerText(t));
  }
  return { status: 200, body: { ok: true, text: t.text, dauerMs: t.dauerMs } };
}
