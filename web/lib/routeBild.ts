/**
 * Die Strecke als Bilddatei — fuer den Messenger.
 *
 * WARUM UEBERHAUPT EIN BILD: Telegram zeigt SVG nicht als Foto an, sondern
 * bestenfalls als Datei zum Herunterladen. Ein PNG erscheint direkt im Chat,
 * und genau darum geht es — die Runde nach dem Training sehen, ohne die App zu
 * oeffnen.
 *
 * DIESELBE ZEICHNUNG WIE IN DER APP: die Geometrie kommt aus zeichneRoute
 * (lib/route.ts), die auch components/RouteBild.tsx benutzt. Unterschiedlich
 * sind nur die Farben — im Browser CSS-Variablen, die sich Hell und Dunkel
 * anpassen, hier feste Werte, weil das PNG keinen Modus kennt.
 *
 * sharp ist eine DIREKTE Abhaengigkeit, obwohl Next es ohnehin mitbringt: eine
 * Funktion, die nur wegen einer transitiven Abhaengigkeit laeuft, bricht beim
 * naechsten Update eines fremden Pakets.
 */
import { zeichneRoute, type Route } from "./route";

/**
 * Feste Farben statt CSS-Variablen.
 *
 * Der Grund ist der dunkle Hintergrund: Telegram zeigt Bilder auf hellem UND
 * dunklem Grund, ein transparentes PNG waere mal so, mal so lesbar. Ein
 * eigener, gedeckter Hintergrund macht die Darstellung in beiden Faellen
 * gleich — und nimmt dem Bild das Ausgeschnittene.
 */
const HINTERGRUND = "#0b1210";
const LINIE = "#3ba676";
const TEXT = "#8fa39b";

export const BILD_BREITE = 900;
export const BILD_HOEHE = 560;

/** Meter als Text, wie im Rest der App: unter 1 km in Metern. */
function laengeText(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

/**
 * Das SVG der Strecke als Zeichenkette.
 *
 * Getrennt von der PNG-Erzeugung, damit es ohne sharp testbar ist — sharp ist
 * ein natives Modul, und ein Test, der es laden muss, prueft am Ende die
 * Bildbibliothek statt unserer Geometrie.
 *
 * ZUR BESCHRIFTUNG: `titel` und `untertitel` sind optional und werden vom
 * Telegram-Weg BEWUSST NICHT genutzt. Text in einem SVG braucht beim Rastern
 * eine installierte Schrift, und ein Linux-Container bringt nicht zwingend
 * eine mit — fehlt sie, rendert librsvg entweder nichts oder Ersatzkaestchen.
 * Telegram kann die Bildunterschrift selbst setzen (sendPhoto caption), mit
 * garantiert lesbarer Schrift und kopierbarem Text. Die Parameter bleiben fuer
 * Faelle, in denen die Schrift gesichert ist.
 */
export function routeAlsSvg(route: Route, titel?: string, untertitel?: string): string {
  const z = zeichneRoute(route, BILD_BREITE, BILD_HOEHE - 70, 28);
  if (!z.pfad) return "";

  // Der Text sitzt UNTER der Zeichnung, nicht darueber: eine Beschriftung im
  // Bild verdeckt irgendwann die Spur, und welche Stelle sie trifft, haengt
  // von der Form der Runde ab.
  const textOben = BILD_HOEHE - 42;
  const sicher = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const zeilen: string[] = [];
  if (titel) {
    zeilen.push(
      `<text x="28" y="${textOben}" fill="#e8f0ec" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="600">${sicher(titel)}</text>`,
    );
  }
  const rechts = [laengeText(route.laengeM), z.rundkurs ? "Rundkurs" : null, untertitel ?? null]
    .filter(Boolean)
    .join(" · ");
  zeilen.push(
    `<text x="${BILD_BREITE - 28}" y="${textOben}" text-anchor="end" fill="${TEXT}" font-family="system-ui, -apple-system, sans-serif" font-size="18">${sicher(rechts)}</text>`,
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BILD_BREITE}" height="${BILD_HOEHE}" viewBox="0 0 ${BILD_BREITE} ${BILD_HOEHE}">`,
    `<rect width="${BILD_BREITE}" height="${BILD_HOEHE}" fill="${HINTERGRUND}"/>`,
    `<path d="${z.pfad}" fill="none" stroke="${LINIE}" stroke-width="9" stroke-opacity="0.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<path d="${z.pfad}" fill="none" stroke="${LINIE}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    `<circle cx="${z.start.x.toFixed(1)}" cy="${z.start.y.toFixed(1)}" r="7" fill="${LINIE}"/>`,
    z.rundkurs
      ? ""
      : `<circle cx="${z.ende.x.toFixed(1)}" cy="${z.ende.y.toFixed(1)}" r="7" fill="none" stroke="${LINIE}" stroke-width="3.5"/>`,
    ...zeilen,
    `</svg>`,
  ].join("");
}

/**
 * Das fertige PNG. null, wenn die Route keine zeichenbare Spur hat — oder wenn
 * sharp nicht geladen werden kann.
 *
 * DYNAMISCHER IMPORT MIT RUECKFALL, obwohl sharp in package.json steht: die
 * plattformspezifischen Binaerpakete (@img/sharp-*) sind bei sharp per Design
 * OPTIONAL, npm installiert nur das zur Plattform passende. Schlaegt das auf
 * einem Ziel fehl, soll der Athlet seine Nachricht trotzdem bekommen und nur
 * das Bild fehlen — ein Absturz an dieser Stelle wuerde die ganze
 * Post-Workout-Nachricht mitreissen.
 */
export async function routeAlsPng(route: Route, titel?: string, untertitel?: string): Promise<Buffer | null> {
  const svg = routeAlsSvg(route, titel, untertitel);
  if (!svg) return null;
  try {
    const { default: sharp } = await import("sharp");
    return await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  } catch (err) {
    console.warn(`[routeBild] PNG nicht erzeugt: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}
