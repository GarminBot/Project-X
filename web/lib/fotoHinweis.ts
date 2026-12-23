// Was zu einem Foto aus dem Messenger gehoert — getrennt nach WER es liest.
//
// ── WARUM (F-24, R-154, 23.12.2026) ────────────────────────────────────────
//
// Das Referenzmass fuer Portionsgroessen hing bis dahin als «(Hinweis für
// dich: …)» an der Nachricht des Athleten. Damit stand eine Anweisung an den
// Coach im Verlauf, als haette der Athlet sie geschrieben (15 Nachrichten in
// der Produktion), auch unter einem abfotografierten Plan. Seither ist die
// Nachricht nur, was er schrieb; der Hinweis geht als eigener Block in die
// eine Anfrage, zu der das Foto gehoert.
//
// Ob das Foto Essen zeigt, erkennt nur, wer es sieht: das Modell. Eine eigene
// Erkennung davor waere ein zweiter Bildaufruf je Foto. Deshalb steht die
// Bedingung im Block, zuerst und ausdruecklich.
//
// Rein, ohne Datenbank. Telegram und WhatsApp nehmen dieselben zwei Funktionen.

/** Steht im Verlauf fuer ein Foto ohne Bildunterschrift (lib/chatAuftrag.ts laesst es weg). */
export const FOTO_OHNE_TEXT = "(Foto ohne Text geschickt)";

/** Was gespeichert wird und was der Athlet im Web-Chat wieder sieht. */
export function fotoNachricht(caption: string | null | undefined): string {
  return caption?.trim() || FOTO_OHNE_TEXT;
}

/**
 * Nur fuer das Modell, nur in dieser Anfrage. Fehlt das Mass, fragt der Coach
 * bei unklarer Menge selbst nach — natuerlicher als eine feste Rueckfrage vor
 * jeder ersten Analyse.
 */
export function portionsHinweis(indexFingerCm: number | null | undefined): string {
  const essen =
    indexFingerCm != null
      ? `Referenzmass für die Portionsgrösse — der Zeigefinger des Athleten ist ${indexFingerCm} cm lang.`
      : "Es ist kein Referenzmass für Portionsgrössen hinterlegt. Bleibt die Menge unklar, frag kurz nach der Portionsgrösse.";
  return (
    `<portionsmass>\nNUR wenn auf dem Foto Essen oder Trinken zu sehen ist: ${essen}\n` +
    "Zeigt es etwas anderes (Trainingsplan, Screenshot, Ausrüstung, Strecke), gilt dieser Block nicht. " +
    "Der Athlet sieht ihn nie, also erwähn ihn nicht.\n</portionsmass>"
  );
}
