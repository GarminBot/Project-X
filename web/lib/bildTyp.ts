/**
 * JPEG oder PNG — aus den ersten Bytes, nicht aus dem Namen der Funktion, die
 * das Bild gemacht hat.
 *
 * Anlass (24.10.2026): `routeAlsPng` liefert seit der Karte (17.09.2026) in
 * aller Regel ein JPEG, und Telegram wie WhatsApp bekamen es als "image/png"
 * angeschrieben. Telegram schaut selbst nach; worauf sich Metas Medien-Upload
 * verlaesst, ist nirgends zugesagt. Das Bild nach der Einheit ist immer JPEG.
 */
export function bildTyp(b: Uint8Array): { mime: "image/jpeg" | "image/png"; endung: "jpg" | "png" } {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", endung: "jpg" };
  return { mime: "image/png", endung: "png" };
}
