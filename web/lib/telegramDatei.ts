// Was fuer eine Datei hat der Athlet geschickt — und was faengt der Coach
// damit an?
//
// EIGENES MODUL OHNE IMPORTE, aus zwei Gruenden. Erstens ist das hier reine
// Entscheidung ohne Netz und ohne Datenbank, waehrend lib/telegram.ts den
// halben Abhaengigkeitsgraphen mitzieht (Chat, Plan, Repo) — pruefbar ist es
// nur getrennt. Zweitens ist genau diese Entscheidung die Stelle, an der der
// Fehler sass, den das hier beseitigt: bis zum 18.08. gab es fuer Dokumente
// ueberhaupt keinen Zweig, der Handler endete mit `if (!text) return;`, und
// ein PDF ueber Telegram verschwand spurlos — keine Antwort, kein Log.

/** Was wir aus Telegram herunterladen und weiterreichen koennen. */
export type TgMediaType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

/** Bildtypen, die der Coach tatsaechlich verstehen kann (CoachImage). */
export type TgBildTyp = Extract<TgMediaType, "image/jpeg" | "image/png" | "image/webp">;

/**
 * Der Mime-Typ, wie Telegram ihn liefert — tolerant gelesen.
 *
 * Telegram haengt gelegentlich Parameter an ("application/pdf; qs=0.001"),
 * und die Gross-/Kleinschreibung ist nicht garantiert. Streng zu vergleichen
 * hiesse, ein gueltiges PDF als "unbekannt" abzuweisen.
 */
const normalisiert = (mimeType: string | undefined): string =>
  (mimeType ?? "").toLowerCase().split(";")[0].trim();

/**
 * Was ist das fuer eine Datei?
 *
 * DER DATEINAME ENTSCHEIDET BEI GPX, nicht der Mime-Typ. Streckendateien
 * kommen je nach Quelle als application/gpx+xml, als text/xml oder — am
 * haeufigsten — als application/octet-stream an. Nur die Endung ist
 * verlaesslich, und wer sie ignoriert, weist eine gueltige Strecke als
 * "unbekannt" ab.
 */
export function dokumentArt(mimeType: string | undefined, dateiname?: string): "bild" | "pdf" | "gpx" | "unbekannt" {
  const t = normalisiert(mimeType);
  if ((dateiname ?? "").toLowerCase().trim().endsWith(".gpx") || t.includes("gpx")) return "gpx";
  if (t === "image/jpeg" || t === "image/jpg" || t === "image/png" || t === "image/webp") return "bild";
  if (t === "application/pdf") return "pdf";
  return "unbekannt";
}

/**
 * Bildtyp fuer den Coach-Aufruf.
 *
 * `image/jpg` ist derselbe Typ wie `image/jpeg`, wird aber von manchen Geraeten
 * so gemeldet. Unbekanntes faellt auf jpeg zurueck statt zu werfen: erreichbar
 * ist das nur ueber den Bild-Zweig, der bereits geprueft hat — ein Rueckfall
 * ist dort trotzdem besser als eine Ausnahme mitten im Webhook.
 */
export function bildTypFuer(mimeType: string | undefined): TgBildTyp {
  const t = normalisiert(mimeType);
  return t === "image/png" ? "image/png" : t === "image/webp" ? "image/webp" : "image/jpeg";
}
