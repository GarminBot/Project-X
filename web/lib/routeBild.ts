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
import { alsZeile } from "./garminNennung";
import { holeKarte, type KartenStil } from "./kartenHintergrund";
import { SCHRIFT_FAMILIE, schriftBereitstellen } from "./schrift";

/**
 * Feste Farben statt CSS-Variablen.
 *
 * Der Grund ist der dunkle Hintergrund: Telegram zeigt Bilder auf hellem UND
 * dunklem Grund, ein transparentes PNG waere mal so, mal so lesbar. Ein
 * eigener, gedeckter Hintergrund macht die Darstellung in beiden Faellen
 * gleich — und nimmt dem Bild das Ausgeschnittene.
 */
// Russ, Hellrot ("auf dunkel") und der gedaempfte Text der dunklen
// Fassung aus app/globals.css — seit Signalrot (25.09.2026).
const HINTERGRUND = "#1a0f0e";
const LINIE = "#ff5a4f";
const TEXT = "#bba9a6";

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
      `<text x="28" y="${textOben}" fill="#f7efee" font-family="${SCHRIFT_FAMILIE}, sans-serif" font-size="22" font-weight="600">${sicher(titel)}</text>`,
    );
  }
  const rechts = [laengeText(route.laengeM), z.rundkurs ? "Rundkurs" : null, untertitel ?? null]
    .filter(Boolean)
    .join(" · ");
  zeilen.push(
    `<text x="${BILD_BREITE - 28}" y="${textOben}" text-anchor="end" fill="${TEXT}" font-family="${SCHRIFT_FAMILIE}, sans-serif" font-size="18">${sicher(rechts)}</text>`,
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
 * dunkler darueber. Gemessen (mit dem Gruen #1f6f4e bis zum 25.09.2026)
 * traegt auf der hellen Landeskarte die dunkle Linie (4.07:1, nur 32 % der
 * Flaeche darunter), auf dem dunklen Luftbild der weisse Saum (6.12:1, 12 %).
 * Zusammen ist die Spur auf beidem lesbar — einzeln auf jeweils einem von
 * beiden nicht.
 *
 * Seit Signalrot ist die Linie das DUNKLE Signalrot (rose-700 in
 * globals.css), nicht Signalrot selbst: #b0231a hat die Leuchtdichte 0.105
 * gegen 0.122 beim alten Gruen, der Kontrast zur hellen Karte ist also
 * mindestens so gut; Signalrot (0.166) laege darunter. Gegen echte
 * Ausschnitte neu gemessen ist das nicht.
 */
const KARTE_LINIE = "#b0231a";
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

/**
 * "kachel" ist die Karte im Bild nach der Einheit (lib/einheitBild.ts): ein
 * fertiges Foto mit eingebrannter Spur wie "foto", aber die Laenge steht dort
 * schon in den Kennzahlen darueber — der Kasten traegt deshalb nur die
 * Quellenangabe und ist nur so breit wie sie. 18 px auf 960 px Kartenbreite
 * sind derselbe Anteil wie 14 px auf den 900 px des Telegram-Bilds.
 *
 * `dichte: 2` holt die Karte in doppelter Aufloesung und rechnet sie danach
 * herunter. Der Grund ist swisstopo: der Dienst waehlt die Landeskarte nach
 * Metern je Pixel, und bei 960 px fuer eine 10-km-Runde (rund 8 m/px) kam
 * die Uebersichtskarte mit Ortsnamen in Schlagzeilengroesse — "Mellingen"
 * ueber ein Viertel der Breite. Bei 4 m/px liefert er die feine Karte mit
 * Hoehenkoten und Flurnamen, und halbiert stehen die Namen in Lesegroesse
 * (24.10.2026 nebeneinander gerendert, 960x420 gegen 1920x840).
 */
export type Beschriftung = "foto" | "vorschau" | "kachel";
/**
 * `osm` ist der Massstab fuer OpenStreetMap (lib/kartenHintergrund.ts
 * osmKacheln): wie viele Bildpunkte ein Kachelpunkt einnimmt. OSM-Kacheln
 * tragen ihre Schrift fest in Originalgroesse — doppelte Dichte wie bei
 * swisstopo wuerde sie halbieren. Deshalb: das Foto 1:1; die Vorschau 2,
 * weil die App das Bild auf rund ein Drittel verkleinert (siehe oben); die
 * Kachel 2, weil sie in doppelter Groesse bestellt und danach halbiert wird —
 * am Ende also wieder 1:1.
 */
const BESCHRIFTUNG: Record<Beschriftung, { schrift: number; balken: number; nurAngabe?: boolean; dichte?: number; osm: number }> = {
  foto: { schrift: 14, balken: 26, osm: 1 },
  vorschau: { schrift: 30, balken: 54, osm: 2 },
  kachel: { schrift: 18, balken: 32, nurAngabe: true, dichte: 2, osm: 2 },
};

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
  ausschnitt?: { zoom: number; cx: number; cy: number },
): string {
  const voll = mitLinie && !gr.nurAngabe;
  // Bei doppelter Dichte bleibt die Zeichnung in einfachen Massen, und die
  // viewBox vergroessert sie samt Strichen und Schrift aufs Kartenbild.
  const dichte = gr.dichte ?? 1;
  const linie: string[] = [];
  // EINMAL rechnen: die Geometrie speist die Spur UND die Angabe, ob es ein
  // Rundkurs ist. Zwei Aufrufe waeren bei 700 Punkten je Bild zweimal
  // dieselbe Arbeit.
  const z = mitLinie ? zeichneAufKarte(route, breite, hoehe, ausschnitt) : null;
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
  const kasten = attributionsKasten(attribution, breite, gr.schrift, voll);

  // Rechts im selben Balken die Laenge — so, wie sie im Bild ohne Karte
  // stand. Ein weitergeleitetes Foto traegt sonst nur die Quellenangabe und
  // nicht mehr, worum es geht. Sie steht NUR auf dem fertigen Foto: die
  // Anzeige in der App hat die Zahl ohnehin daneben, und zweimal dieselbe
  // Angabe im selben Blickfeld ist keine.
  const rechts = z && voll ? [laengeText(route.laengeM), z.rundkurs ? "Rundkurs" : null].filter(Boolean).join(" · ") : "";

  return [
    dichte === 1
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${breite}" height="${hoehe}">`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="${breite * dichte}" height="${hoehe * dichte}" viewBox="0 0 ${breite} ${hoehe}">`,
    ...linie,
    // Die Quellenangabe ist Lizenzpflicht, kein Schmuck: swisstopos
    // Bedingungen verlangen sie "bei digitalen Darstellungen sowie bei der
    // Weitergabe in jedem Fall". Ein Telegram-Bild wird weitergeleitet und
    // traegt dann nichts ausser sich selbst.
    `<rect x="${kasten.x}" y="${hoehe - gr.balken}" width="${kasten.w}" height="${gr.balken}" fill="#000" fill-opacity="0.5"/>`,
    `<text x="10" y="${hoehe - Math.round(gr.balken * 0.31)}" fill="#ffffff" font-family="${SCHRIFT_FAMILIE}, sans-serif" font-size="${gr.schrift}">${sicher(attribution)}</text>`,
    rechts
      ? `<text x="${breite - 10}" y="${hoehe - Math.round(gr.balken * 0.31)}" text-anchor="end" fill="#ffffff" font-family="${SCHRIFT_FAMILIE}, sans-serif" font-size="${gr.schrift}" font-weight="600">${sicher(rechts)}</text>`
      : "",
    `</svg>`,
  ].join("");
}

/**
 * Ab wie vielen deutlich hellen Pixeln die Quellenangabe als gerendert gilt.
 *
 * Gemessen an einem strukturierten Kartenausschnitt (900x560, JPEG 88) mit der
 * mitgelieferten Schrift, kleinste Groesse (14 px): die KUERZESTE Angabe
 * "© IGN" ergibt 25 solche Pixel, "© swisstopo" 45, die lange
 * swissimage-Angabe 187.
 *
 * OHNE Text sind es exakt 0 — und zwar ueber jeden Hintergrund, den wir
 * nachstellen konnten (strukturierte Karte, gleichmaessig hell, harter
 * Kontrast, reines Weiss, in beiden Balkenhoehen). Die Abdunklung haelt
 * zuverlaessig unter der Schwelle. Deshalb reicht ein kleiner Sicherheitsrand:
 * 12 hat Faktor zwei zum kuerzesten echten Fall.
 *
 * DIE ZAHLEN HAENGEN AN DER SCHRIFT. Bis zum 19.09.2026 standen hier 86/179/582
 * bei einer Schwelle von 40 — gemessen mit der Schrift, die der Entwickler-
 * rechner zufaellig auswaehlte. Seit die Schrift mitgeliefert wird (Geist, siehe
 * lib/schrift.ts), ist sie in jeder Umgebung dieselbe, und die Werte sind
 * niedriger, weil Geist schmaler zeichnet. Wer die Schrift wechselt, misst
 * diese drei Faelle neu.
 */
const ATTRIBUTION_MIN_PIXEL = 12;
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
 * Ab welcher Streuung der Spalten-Oberkanten es Schrift ist und kein Raster
 * aus Ersatzrechtecken. Herleitung im Kopf von attributionLesbar.
 */
const ATTRIBUTION_MIN_STREUUNG = 1;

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
 * UND DIE HELLIGKEIT ALLEIN REICHT AUCH NICHT. Findet der Container eine
 * Schrift, der die lateinischen Glyphen fehlen — genau das tut Vercels
 * Node-Container —, zeichnet librsvg ein Ersatzrechteck je Zeichen. Live am
 * 19.09.2026: elf Kaestchen statt "© swisstopo", und die Pruefung bestand,
 * weil deren Raender 396 helle Pixel ergeben (Schwelle 40). Der dritte hohle
 * Waechter in dieser einen Funktion.
 *
 * Deshalb zusaetzlich die FORM. Ersatzrechtecke sind per Konstruktion alle
 * gleich hoch: jede Spalte mit hellen Pixeln beginnt auf derselben Zeile.
 * Schrift ist das nie — das © ist rund, Grossbuchstaben reichen hoeher, das
 * "p" haengt unten heraus. Gemessen an denselben Ausschnitten:
 *
 *   Ersatzrechtecke   Oberkante 27-27   Streuung 0.00
 *   "© swisstopo"     Oberkante 17-37   Streuung 3.67
 *
 * Ueber alle vorkommenden Angaben und beide Schriftgroessen liegt der
 * schlechteste echte Fall bei 2.65 ("© swisstopo", 14 px) — die Schwelle 1.0
 * hat nach beiden Seiten Abstand.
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
    const w = Math.max(1, Math.min(Math.round(kastenBreite), breite));
    const h = Math.max(1, balken - ATTRIBUTION_KANTE);
    const px = await sharp(bild)
      .extract({ left: 0, top: hoehe - balken + ATTRIBUTION_KANTE, width: w, height: h })
      .greyscale()
      .raw()
      .toBuffer();

    // In EINEM Durchlauf: wie viele helle Pixel, und wo beginnt jede Spalte.
    let hell = 0;
    const oberkanten: number[] = [];
    for (let x = 0; x < w; x++) {
      let oben = -1;
      for (let y = 0; y < h; y++) {
        if (px[y * w + x] > ATTRIBUTION_HELL) {
          if (oben < 0) oben = y;
          hell++;
        }
      }
      if (oben >= 0) oberkanten.push(oben);
    }

    if (hell < ATTRIBUTION_MIN_PIXEL) return false;
    if (oberkanten.length < 2) return false;
    const mittel = oberkanten.reduce((s, v) => s + v, 0) / oberkanten.length;
    const streuung = Math.sqrt(
      oberkanten.reduce((s, v) => s + (v - mittel) ** 2, 0) / oberkanten.length,
    );
    return streuung >= ATTRIBUTION_MIN_STREUUNG;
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
  // Muss vor dem ersten Rastern stehen: fontconfig liest seine Konfiguration
  // genau einmal (siehe lib/schrift.ts).
  schriftBereitstellen();
  try {
    const { default: sharp } = await import("sharp");
    return await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  } catch (err) {
    console.warn(`[routeBild] PNG nicht erzeugt: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

/**
 * Schrift und Zeilenhoehe der Quellenzeile: 30 px auf 900 px Breite, wie die
 * Angabe des Kartendienstes in der "vorschau" (dort gemessen: auch verkleinert
 * auf dem Handy noch lesbar).
 */
const QUELLENZEILE = { schrift: 30, zeile: 40, rand: 9 };

/**
 * Das fertige Streckenbild mit der Quelle der Spur in einer Kopfzeile darueber
 * (lib/garminNennung.ts).
 *
 * UEBER dem Bild statt darin: unten links steht schon die Angabe des
 * Kartendienstes, und jede andere Stelle traefe irgendwann die Spur.
 *
 * null, wenn die Zeile nicht lesbar gerendert ist — dieselbe Pruefung und
 * dieselbe Folge wie bei der Karte: lieber kein Bild als eins ohne seine Quelle.
 */
export async function mitQuellenzeile(bild: Buffer, nennung: string): Promise<Buffer | null> {
  // librsvg bricht nicht um. Die Breite ist geschaetzt wie in attributionsKasten.
  const platz = Math.floor((BILD_BREITE - 40) / (QUELLENZEILE.schrift * 0.58));
  const zeilen: string[] = [];
  for (const wort of alsZeile(nennung).split(" ")) {
    const letzte = zeilen[zeilen.length - 1];
    if (letzte != null && letzte.length + 1 + wort.length <= platz) zeilen[zeilen.length - 1] = `${letzte} ${wort}`;
    else zeilen.push(wort);
  }
  const hoehe = zeilen.length * QUELLENZEILE.zeile + 2 * QUELLENZEILE.rand;
  const sicher = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${BILD_BREITE}" height="${hoehe}">`,
    `<rect width="${BILD_BREITE}" height="${hoehe}" fill="${HINTERGRUND}"/>`,
    ...zeilen.map(
      (t, i) =>
        `<text x="20" y="${QUELLENZEILE.rand + i * QUELLENZEILE.zeile + 30}" fill="#ffffff" font-family="${SCHRIFT_FAMILIE}, sans-serif" font-size="${QUELLENZEILE.schrift}">${sicher(t)}</text>`,
    ),
    `</svg>`,
  ].join("");
  schriftBereitstellen();
  try {
    const { default: sharp } = await import("sharp");
    const kopf = await sharp(Buffer.from(svg)).png().toBuffer();
    if (!(await attributionLesbar(kopf, BILD_BREITE, hoehe, hoehe, BILD_BREITE))) {
      console.warn("[routeBild] Quelle nicht lesbar gerendert — Bild wird nicht ausgeliefert.");
      return null;
    }
    const { format } = await sharp(bild).metadata();
    const fertig = sharp(bild)
      .extend({ top: hoehe, background: HINTERGRUND })
      .composite([{ input: kopf, left: 0, top: 0 }]);
    return await (format === "png" ? fertig.png({ compressionLevel: 9 }) : fertig.jpeg({ quality: 88 })).toBuffer();
  } catch (err) {
    console.warn(`[routeBild] Quellenzeile nicht erzeugt: ${err instanceof Error ? err.message : String(err)}`);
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
  /** Beim Hineinzoomen — Karte UND Spur rechnen aus derselben Box. */
  ausschnitt?: { zoom: number; cx: number; cy: number },
): Promise<Buffer | null> {
  const gr = BESCHRIFTUNG[beschriftung];
  const dichte = gr.dichte ?? 1;
  const karte = await holeKarte(route, stil, breite * dichte, hoehe * dichte, ausschnitt, gr.osm);
  if (!karte) return null;
  const svg = kartenAufsatzSvg(route, breite, hoehe, karte.attribution, mitLinie, gr, ausschnitt);
  if (!svg) return null;
  schriftBereitstellen();
  try {
    const { default: sharp } = await import("sharp");
    const bild = await sharp(karte.bild)
      .composite([{ input: Buffer.from(svg) }])
      .jpeg({ quality: 88 })
      .toBuffer();
    // Gemessen wird GENAU der abgedunkelte Kasten: daneben liegt ungedimmte
    // Karte, und die hat helle Pixel, die nichts mit der Schrift zu tun haben.
    // Bei doppelter Dichte am grossen Bild, VOR dem Verkleinern: dort sind
    // die Schwellen gemessen, und eine Schrift aus Ersatzrechtecken bleibt
    // auch verkleinert eine.
    const kasten = attributionsKasten(karte.attribution, breite, gr.schrift, mitLinie && !gr.nurAngabe);
    if (!(await attributionLesbar(bild, breite * dichte, hoehe * dichte, gr.balken * dichte, kasten.w * dichte))) {
      console.warn("[routeBild] Quellenangabe nicht lesbar gerendert — Karte wird nicht ausgeliefert.");
      return null;
    }
    if (dichte === 1) return bild;
    return await sharp(bild).resize(breite, hoehe, { kernel: "lanczos3" }).jpeg({ quality: 88 }).toBuffer();
  } catch (err) {
    console.warn(`[routeBild] Kartenbild nicht erzeugt: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}
