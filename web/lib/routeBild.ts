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
import { zeichneAufKarte, zeichneRoute, type Route } from "./route";
import { holeKarte, type KartenStil } from "./kartenHintergrund";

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

// ── Mit Kartenhintergrund ──────────────────────────────────────────────────

/**
 * Die Linienfuehrung auf einer Karte — und warum sie eine andere ist.
 *
 * Auf dem gedeckten Hintergrund von oben traegt die Markenfarbe allein. Auf
 * einer Karte nicht: gegen jedes Pixel echter Ausschnitte gemessen liegt
 * #3ba676 auf 77-92 % der Flaeche unter dem WCAG-Mindestmass von 3:1 fuer
 * grafische Objekte — am schlimmsten ueber Wald, also genau dort, wo
 * Trainingsrunden verlaufen.
 *
 * Deshalb ZWEI Striche statt einem: ein breiter weisser darunter, ein
 * dunkelgruener darueber. Gemessen traegt auf der hellen Landeskarte die
 * dunkle Linie (4.07:1, nur 32 % der Flaeche darunter), auf dem dunklen
 * Luftbild der weisse Saum (6.12:1, 12 %). Zusammen ist die Spur auf beidem
 * lesbar — einzeln auf jeweils einem von beiden nicht.
 */
const KARTE_LINIE = "#1f6f4e";
const KARTE_SAUM = "#ffffff";
/**
 * Wie gross die Quellenangabe im Bild steht — zwei Faelle, und der Unterschied
 * ist kein Geschmack.
 *
 * "foto" ist das Telegram-Bild: es wird in voller Groesse angezeigt, 14 px
 * Schrift sind dort 14 px.
 *
 * "vorschau" ist die Anzeige in der App. Dort steckt ein 900 px breites Bild
 * in einer viel schmaleren Flaeche — im Browser GEMESSEN: 456 px im
 * Aktivitaets-Popup am Rechner (Faktor 0.51), 287 px auf dem Handy bei 375 px
 * Viewport (Faktor 0.32). Eine 14-px-Schrift waere dort real 7.1 bzw. 4.5 px
 * und damit unlesbar. swisstopos Bedingungen verlangen die Angabe "bei
 * digitalen Darstellungen in jedem Fall"; eine, die niemand entziffern kann,
 * erfuellt das nicht.
 *
 * 30 px ergeben real 15.2 px am Rechner und 9.6 px auf dem Handy — das Handy
 * ist der bindende Fall, und auf dessen hoher Pixeldichte steht die Schrift
 * physisch schaerfer als dieselbe Zahl am Rechner. Weiter zu erhoehen wuerde
 * den Balken ueber ein Zehntel der Bildhoehe treiben, ohne dass die Angabe
 * dadurch besser lesbar wird.
 */
/**
 * Wie breit der abgedunkelte Kasten hinter der Quellenangabe ist.
 *
 * Beim FOTO laeuft er ueber die volle Breite: er traegt links die Angabe und
 * rechts die Laenge, und bei 26 px Hoehe sind das 4.6 % des Bildes.
 *
 * Bei der VORSCHAU steht die Angabe doppelt so gross da, der Kasten waere ueber
 * die volle Breite ein 54 px hoher schwarzer Streifen (10 % der Karte) — im
 * Rueckblick auf /plan, wo das Bild fast in Originalgroesse steht, ist das
 * sofort das Erste, was auffaellt. Deshalb dort nur so breit wie der Text.
 *
 * Die Breite wird GESCHAETZT (0.58 em je Zeichen, plus Polster), nicht
 * gemessen: librsvg misst erst beim Rastern, und die Schaetzung muss nur
 * grosszuegig genug sein, damit kein Buchstabe ueber den Kasten hinausragt.
 */
function attributionsKasten(text: string, breite: number, schrift: number, voll: boolean) {
  if (voll) return { x: 0, w: breite };
  return { x: 0, w: Math.min(breite, Math.round(text.length * schrift * 0.58) + 24) };
}

const BESCHRIFTUNG = {
  foto: { schrift: 14, balken: 26 },
  vorschau: { schrift: 30, balken: 54 },
} as const;
export type Beschriftung = keyof typeof BESCHRIFTUNG;

/**
 * Das, was ueber den Kartenausschnitt gelegt wird.
 *
 * `mitLinie` trennt die beiden Verwendungen: das Telegram-Bild braucht die
 * Spur eingebrannt, weil es ein fertiges Foto ist. Die Anzeige im Browser
 * legt sie als eigenes SVG darueber — dort bleibt sie bei jeder Bildschirm-
 * groesse scharf. Die Quellenangabe kommt in BEIDEN Faellen ins Bild: sie ist
 * Lizenzbedingung, und ein Bild, das ohne sie ausgeliefert wird, waere auch
 * dann eine Verletzung, wenn daneben im HTML etwas stuende.
 */
function kartenAufsatzSvg(
  route: Route,
  breite: number,
  hoehe: number,
  attribution: string,
  mitLinie: boolean,
  gr: (typeof BESCHRIFTUNG)[Beschriftung],
): string {
  const linie: string[] = [];
  // EINMAL rechnen: die Geometrie speist die Spur UND die Angabe, ob es ein
  // Rundkurs ist. Zwei Aufrufe waeren bei 700 Punkten je Bild zweimal
  // dieselbe Arbeit.
  const z = mitLinie ? zeichneAufKarte(route, breite, hoehe) : null;
  if (z) {
    // zeichneAufKarte, NICHT zeichneRoute: die eine legt die Spur genau
    // dorthin, wo die Karte sie zeigt (dieselbe Bounding-Box), die andere
    // passt sie frei ins Rechteck ein. Zwei Einpassungen fuer ein Bild waeren
    // die Stelle, an der Linie und Karte um ein paar Meter auseinanderliegen.
    if (!z.pfad) return "";
    linie.push(
      `<path d="${z.pfad}" fill="none" stroke="${KARTE_SAUM}" stroke-width="10" stroke-opacity="0.9" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="${z.pfad}" fill="none" stroke="${KARTE_LINIE}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<circle cx="${z.start.x.toFixed(1)}" cy="${z.start.y.toFixed(1)}" r="8" fill="${KARTE_LINIE}" stroke="${KARTE_SAUM}" stroke-width="3"/>`,
      z.rundkurs
        ? ""
        : `<circle cx="${z.ende.x.toFixed(1)}" cy="${z.ende.y.toFixed(1)}" r="8" fill="${KARTE_SAUM}" stroke="${KARTE_LINIE}" stroke-width="3"/>`,
    );
  }
  const sicher = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // Der Kasten laeuft nur beim fertigen Foto ueber die volle Breite — dort
  // steht rechts noch die Laenge, und der Balken ist niedrig genug dafuer.
  const kasten = attributionsKasten(attribution, breite, gr.schrift, mitLinie);

  // Rechts im selben Balken die Laenge — so, wie sie im Bild ohne Karte
  // stand. Ein weitergeleitetes Foto traegt sonst nur die Quellenangabe und
  // nicht mehr, worum es geht. Sie steht NUR auf dem fertigen Foto: die
  // Anzeige in der App hat die Zahl ohnehin daneben, und zweimal dieselbe
  // Angabe im selben Blickfeld ist keine.
  const rechts = z ? [laengeText(route.laengeM), z.rundkurs ? "Rundkurs" : null].filter(Boolean).join(" · ") : "";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${breite}" height="${hoehe}">`,
    ...linie,
    // Die Quellenangabe ist Lizenzpflicht, kein Schmuck: swisstopos
    // Bedingungen verlangen sie "bei digitalen Darstellungen sowie bei der
    // Weitergabe in jedem Fall". Ein Telegram-Bild wird weitergeleitet und
    // traegt dann nichts ausser sich selbst.
    `<rect x="${kasten.x}" y="${hoehe - gr.balken}" width="${kasten.w}" height="${gr.balken}" fill="#000" fill-opacity="0.5"/>`,
    `<text x="10" y="${hoehe - Math.round(gr.balken * 0.31)}" fill="#ffffff" font-family="DejaVu Sans, Liberation Sans, system-ui, sans-serif" font-size="${gr.schrift}">${sicher(attribution)}</text>`,
    rechts
      ? `<text x="${breite - 10}" y="${hoehe - Math.round(gr.balken * 0.31)}" text-anchor="end" fill="#ffffff" font-family="DejaVu Sans, Liberation Sans, system-ui, sans-serif" font-size="${gr.schrift}" font-weight="600">${sicher(rechts)}</text>`
      : "",
    `</svg>`,
  ].join("");
}

/**
 * Ab wie vielen deutlich hellen Pixeln die Quellenangabe als gerendert gilt.
 *
 * Gemessen an einem strukturierten Kartenausschnitt (900x560, JPEG 88): die
 * KUERZESTE Angabe "© IGN" ergibt 86 solche Pixel, "© swisstopo" 179, die
 * lange swissimage-Angabe 582. Ohne Text sind es exakt 0. Die Schwelle liegt
 * bei 40 — ueber dem Rauschen, mit Faktor zwei Abstand zum kuerzesten echten
 * Fall.
 */
const ATTRIBUTION_MIN_PIXEL = 40;
/** Ab dieser Helligkeit gilt ein Pixel als Schrift, nicht als Karte. */
const ATTRIBUTION_HELL = 200;
/**
 * Die obersten Zeilen des Balkens bleiben ungemessen.
 *
 * Dort trifft die helle Karte auf den dunklen Balken, und JPEG erzeugt an
 * einer solchen Kante Ueberschwinger. Der Text sitzt auf der Grundlinie
 * (hoehe-8) und reicht nach oben bis etwa hoehe-18, liegt also vollstaendig
 * unterhalb dieser Zone.
 */
const ATTRIBUTION_KANTE = 4;

/**
 * Steht die Quellenangabe wirklich lesbar im Bild?
 *
 * DER GRUND FUER DIESE PRUEFUNG steht schon im Kommentar von routeAlsSvg:
 * Text in einem SVG braucht beim Rastern eine installierte Schrift, und ein
 * Linux-Container bringt nicht zwingend eine mit. Fehlt sie, rendert librsvg
 * nichts — lautlos. Bei einer Bildunterschrift waere das ein
 * Schoenheitsfehler; bei einer Quellenangabe, die Lizenzbedingung ist, waere
 * es eine Verletzung, die niemand bemerkt.
 *
 * GEMESSEN WIRD DIE HELLIGKEIT, NICHT DIE STREUUNG. Die erste Fassung dieser
 * Funktion nahm die Streuung im Balken und begruendete das damit, der Balken
 * sei ohne Text einfarbig. Das stimmt nicht: er ist halbtransparent, also
 * schlaegt die Karte darunter durch. Nachgemessen ergab derselbe Ausschnitt
 * 36.03 Streuung MIT Text und 36.11 OHNE — die Pruefung bestand in beiden
 * Faellen und konnte den Fall, fuer den sie gebaut ist, gar nicht sehen.
 *
 * Der Riegel ist stattdessen die Abdunklung selbst: der Balken nimmt allem
 * darunter die halbe Helligkeit, ein Kartenpixel kann darin also nie heller
 * als 128 werden (gemessen 124 inklusive JPEG-Ueberschwingern). Alles deutlich
 * darueber kann nur die weisse Schrift sein.
 *
 * Faellt die Pruefung durch, liefert der Aufrufer das Bild OHNE Karte aus —
 * dann gibt es auch nichts zu attribuieren.
 */
export async function attributionLesbar(
  bild: Buffer,
  breite: number,
  hoehe: number,
  balken: number = BESCHRIFTUNG.foto.balken,
  kastenBreite: number = 500,
): Promise<boolean> {
  try {
    const { default: sharp } = await import("sharp");
    const px = await sharp(bild)
      .extract({
        left: 0,
        top: hoehe - balken + ATTRIBUTION_KANTE,
        width: kastenBreite,
        height: balken - ATTRIBUTION_KANTE,
      })
      .greyscale()
      .raw()
      .toBuffer();
    let hell = 0;
    for (const v of px) if (v > ATTRIBUTION_HELL) hell++;
    return hell >= ATTRIBUTION_MIN_PIXEL;
  } catch {
    return false;
  }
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
  // Erst die Karte versuchen. Sie ist eine Verbesserung der Darstellung, kein
  // Bestandteil der Nachricht — schlaegt sie fehl, bleibt es bei der Spur auf
  // gedecktem Grund, so wie vor dem 17.09.2026.
  const mitKarte = await routeAufKartePng(route, "karte");
  if (mitKarte) return mitKarte;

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

/**
 * Die Spur auf einer Karte, als fertiges Bild — oder null.
 *
 * JEDER Fehlerfall endet in null, und der Aufrufer faellt auf die Darstellung
 * ohne Karte zurueck: kein Kartendienst erreichbar, ausserhalb der Abdeckung,
 * sharp fehlt, oder die Quellenangabe nicht lesbar. Die letzte Bedingung ist
 * die wichtigste — lieber gar keine Karte als eine ohne die Angabe, die ihre
 * Nutzung erlaubt.
 *
 * JPEG statt PNG: eine Luftbild- oder Kartenflaeche ist ein Foto, kein
 * Strichbild. Gemessen 160-230 KB gegen deutlich mehr als das Doppelte als
 * PNG, bei einem Unterschied, den auf einer Karte niemand sieht.
 */
export async function routeAufKartePng(route: Route, stil: KartenStil = "karte"): Promise<Buffer | null> {
  return kartenAusschnitt(route, stil, BILD_BREITE, BILD_HOEHE, true);
}

/**
 * Ein Kartenausschnitt zu dieser Strecke, mit eingebrannter Quellenangabe.
 *
 * `mitLinie: false` liefert nur die Karte — das ist der Weg fuer die Anzeige
 * im Browser, die ihre Spur als eigenes SVG darueberlegt und damit bei jeder
 * Bildschirmgroesse scharf bleibt.
 */
export async function kartenAusschnitt(
  route: Route,
  stil: KartenStil,
  breite: number,
  hoehe: number,
  mitLinie: boolean,
  beschriftung: Beschriftung = "foto",
): Promise<Buffer | null> {
  const gr = BESCHRIFTUNG[beschriftung];
  const karte = await holeKarte(route, stil, breite, hoehe);
  if (!karte) return null;
  const svg = kartenAufsatzSvg(route, breite, hoehe, karte.attribution, mitLinie, gr);
  if (!svg) return null;
  try {
    const { default: sharp } = await import("sharp");
    const bild = await sharp(karte.bild)
      .composite([{ input: Buffer.from(svg) }])
      .jpeg({ quality: 88 })
      .toBuffer();
    // Gemessen wird GENAU der abgedunkelte Kasten: daneben liegt ungedimmte
    // Karte, und die hat helle Pixel, die nichts mit der Schrift zu tun haben.
    const kasten = attributionsKasten(karte.attribution, breite, gr.schrift, mitLinie);
    if (!(await attributionLesbar(bild, breite, hoehe, gr.balken, kasten.w))) {
      console.warn("[routeBild] Quellenangabe nicht lesbar gerendert — Karte wird nicht ausgeliefert.");
      return null;
    }
    return bild;
  } catch (err) {
    console.warn(`[routeBild] Kartenbild nicht erzeugt: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}
