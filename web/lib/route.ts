/**
 * Die aufgezeichnete Strecke einer Einheit — speichern, zeichnen, messen.
 *
 * WARUM EINE KODIERTE POLYLINE UND KEINE PUNKTLISTE: eine Stunde Aufzeichnung
 * mit 1 Hz sind 3'600 Punkte. Als JSON-Array von {lat, lon} sind das rund
 * 40 Byte je Punkt, also 140 KB fuer EINE Einheit — bei 500 Einheiten mehr als
 * die gesamte Datenbank heute gross ist (53 MB, gemessen 17.09.2026). Der
 * Google-Polyline-Algorithmus (Genauigkeit 5, also ~1 m) braucht fuer dieselbe
 * Spur 5-8 Byte je Punkt. Ein 12-km-Lauf auf 10-m-Raster sind damit rund 10 KB.
 *
 * ISOMORPH: nur String und Math, keine Node- und keine Browser-APIs. Das Modul
 * laeuft auf dem Server (Speichern, Telegram-Bild) und im Browser (Anzeige)
 * — eine zweite Fassung fuer die andere Seite waere genau die Stelle, an der
 * die beiden Zeichnungen irgendwann auseinanderlaufen.
 */

/** Ein Streckenpunkt, wie er aus der Aufzeichnung kommt. */
export type RoutePunkt = { lat: number; lon: number };

export type Route = {
  version: 1;
  /** Google Encoded Polyline, Genauigkeit 5. */
  polyline: string;
  /** Anzahl Punkte NACH dem Ausduennen — die Zahl, die im Polyline steckt. */
  punkte: number;
  /** Begrenzungsrechteck: erlaubt Zuschnitt und Vorschau ohne Dekodieren. */
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  /** Laenge der Spur in Metern — aus den Punkten gerechnet, nicht vom Geraet. */
  laengeM: number;
  /**
   * Abstand vom ersten zum letzten Punkt in Metern (Abschnitt 19, R-74d).
   *
   * Liegen Start und Ziel hoechstens 200 m auseinander, ist die Einheit ein
   * Rundlauf, und ihr Abstieg ist ihr Aufstieg — Strava liefert nie einen
   * Abstieg, die Spur aber fast immer. Optional: Spuren von vor dem
   * 24.09.2026 bekommen ihn ueber den Nachtrag (repo.ergaenzeStartZiel).
   */
  startZielM?: number;
  /**
   * Kennung der daraus bei Garmin angelegten Strecke (lib/garminStrecke.ts): ein
   * zweites Senden ersetzt sie, statt eine zweite danebenzulegen.
   *
   * HIER und nicht in connections.meta: das baut jedes Neu-Verbinden neu auf, die
   * Kennung waere weg, und die Liste wuechse mit jeder Einheit. Der Sync
   * ueberschreibt eine vorhandene Spur nie (coalesce), sie ueberlebt ihn also.
   */
  garminCourseId?: string;
  quelle: "garmin" | "apple" | "coros" | "strava";
};

/**
 * Mindestabstand zweier gespeicherter Punkte in Metern.
 *
 * 10 m ist die Grenze, unterhalb derer die Zeichnung nichts gewinnt: auf einem
 * Bild von 600 px Breite deckt ein 12-km-Lauf rund 20 m je Pixel ab. Mehr
 * Punkte kosten Platz und aendern die Linie nicht sichtbar. Fuer die Laenge
 * ist die Ausduennung unerheblich, weil sie aus den ROHEN Punkten gerechnet
 * wird, bevor ausgeduennt wird.
 */
export const MIN_ABSTAND_M = 10;

/** Harte Obergrenze je Einheit. Eine Ironman-Radstrecke bleibt darunter. */
export const MAX_PUNKTE = 5000;

const ERDRADIUS_M = 6_371_000;

/** Abstand zweier Punkte in Metern (Haversine). */
export function abstandM(a: RoutePunkt, b: RoutePunkt): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * ERDRADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Plausibel? Koordinaten (0,0) sind der bekannte Platzhalter fuer "kein Fix". */
export function istPunkt(p: unknown): p is RoutePunkt {
  if (!p || typeof p !== "object") return false;
  const { lat, lon } = p as Record<string, unknown>;
  if (typeof lat !== "number" || typeof lon !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return false;
  // Genau 0/0 liegt im Golf von Guinea — als echte Trainingsstrecke so gut wie
  // ausgeschlossen, als Ausfall eines GPS-Empfaengers dagegen der Normalfall.
  if (lat === 0 && lon === 0) return false;
  return true;
}

// ── Google Encoded Polyline ──────────────────────────────────────────────────
//
// Der Algorithmus schreibt die DIFFERENZ zum Vorgaenger in Fuenferbloecken,
// jeder Block um 63 angehoben und ASCII-druckbar. Deshalb ist er fuer eine
// Spur so sparsam: aufeinanderfolgende Punkte unterscheiden sich in den ersten
// Stellen nicht, und die Differenz braucht ein bis zwei Zeichen statt zehn.

function schreibeZahl(wert: number, aus: string[]): void {
  let v = wert < 0 ? ~(wert << 1) : wert << 1;
  while (v >= 0x20) {
    aus.push(String.fromCharCode((0x20 | (v & 0x1f)) + 63));
    v >>= 5;
  }
  aus.push(String.fromCharCode(v + 63));
}

export function kodierePolyline(punkte: readonly RoutePunkt[]): string {
  const aus: string[] = [];
  let letzteLat = 0;
  let letzteLon = 0;
  for (const p of punkte) {
    const lat = Math.round(p.lat * 1e5);
    const lon = Math.round(p.lon * 1e5);
    schreibeZahl(lat - letzteLat, aus);
    schreibeZahl(lon - letzteLon, aus);
    letzteLat = lat;
    letzteLon = lon;
  }
  return aus.join("");
}

/**
 * Start-Ziel-Abstand einer gespeicherten Spur, fuer den Nachtrag.
 *
 * Die Polyline behaelt den ersten und den letzten Rohpunkt (baueRoute
 * duennt nur dazwischen aus), der Wert ist also derselbe wie beim Bau.
 */
export function startZielAusRoute(route: Route): number | null {
  if (!hatSpur(route)) return null;
  const p = dekodierePolyline(route.polyline);
  return p.length >= 2 ? Math.round(abstandM(p[0], p[p.length - 1])) : null;
}

export function dekodierePolyline(text: string): RoutePunkt[] {
  const punkte: RoutePunkt[] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  while (i < text.length) {
    let ergebnis = 0;
    let verschiebung = 0;
    let byte = 0;
    do {
      byte = text.charCodeAt(i++) - 63;
      ergebnis |= (byte & 0x1f) << verschiebung;
      verschiebung += 5;
    } while (byte >= 0x20 && i < text.length);
    lat += ergebnis & 1 ? ~(ergebnis >> 1) : ergebnis >> 1;

    ergebnis = 0;
    verschiebung = 0;
    do {
      byte = text.charCodeAt(i++) - 63;
      ergebnis |= (byte & 0x1f) << verschiebung;
      verschiebung += 5;
    } while (byte >= 0x20 && i < text.length);
    lon += ergebnis & 1 ? ~(ergebnis >> 1) : ergebnis >> 1;

    punkte.push({ lat: lat / 1e5, lon: lon / 1e5 });
  }
  return punkte;
}

/** Hoehen in Metern, auf den Dezimeter genau, im selben Alphabet: ein bis zwei Zeichen je Punkt. */
export function kodiereHoehen(meter: readonly number[]): string {
  const aus: string[] = [];
  let letzte = 0;
  for (const m of meter) {
    const dm = Math.round(m * 10);
    schreibeZahl(dm - letzte, aus);
    letzte = dm;
  }
  return aus.join("");
}

export function dekodiereHoehen(text: string): number[] {
  const meter: number[] = [];
  let i = 0;
  let dm = 0;
  while (i < text.length) {
    let ergebnis = 0;
    let verschiebung = 0;
    let byte = 0;
    do {
      byte = text.charCodeAt(i++) - 63;
      ergebnis |= (byte & 0x1f) << verschiebung;
      verschiebung += 5;
    } while (byte >= 0x20 && i < text.length);
    dm += ergebnis & 1 ? ~(ergebnis >> 1) : ergebnis >> 1;
    meter.push(dm / 10);
  }
  return meter;
}

/**
 * Aus rohen Punkten eine speicherbare Route bauen.
 *
 * Die Laenge wird aus den ROHEN Punkten gerechnet, die Polyline aus den
 * ausgeduennten — sonst waere die gespeicherte Laenge systematisch zu kurz,
 * weil jede weggelassene Kurve die Strecke abschneidet.
 */
export function baueRoute(roh: readonly unknown[], quelle: Route["quelle"]): Route | null {
  const punkte = roh.filter(istPunkt);
  if (punkte.length < 2) return null;

  let laengeM = 0;
  for (let i = 1; i < punkte.length; i++) laengeM += abstandM(punkte[i - 1], punkte[i]);

  const behalten: RoutePunkt[] = [punkte[0]];
  for (const p of punkte.slice(1, -1)) {
    if (abstandM(behalten[behalten.length - 1], p) >= MIN_ABSTAND_M) behalten.push(p);
  }
  behalten.push(punkte[punkte.length - 1]);

  // Immer noch zu viele (sehr lange Einheit): gleichmaessig weiter ausduennen.
  const fertig =
    behalten.length <= MAX_PUNKTE
      ? behalten
      : behalten.filter((_, i) => i % Math.ceil(behalten.length / MAX_PUNKTE) === 0 || i === behalten.length - 1);

  const lats = fertig.map((p) => p.lat);
  const lons = fertig.map((p) => p.lon);
  return {
    version: 1,
    polyline: kodierePolyline(fertig),
    punkte: fertig.length,
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats),
    minLon: Math.min(...lons),
    maxLon: Math.max(...lons),
    laengeM: Math.round(laengeM),
    startZielM: Math.round(abstandM(punkte[0], punkte[punkte.length - 1])),
    quelle,
  };
}

/**
 * Der Vermerk "geprueft, keine Spur".
 *
 * Eine leere Polyline ist als Route unbrauchbar — genau deshalb taugt sie als
 * Markierung: zeichneRoute liefert dafuer keinen Pfad, die Anzeige zeigt also
 * nichts, und jede Nachlauf-Auswahl (route IS NULL) greift nicht mehr. Ohne
 * so einen Vermerk stuende jede Indoor-Einheit in jedem Durchlauf erneut an
 * und verbrauchte dauerhaft Anfragen gegen ein knappes Limit.
 *
 * Die Quelle bleibt dran: sie sagt, WER nachgesehen hat. Fragt spaeter eine
 * zweite Quelle dieselbe Einheit, ist an ihr ablesbar, dass der leere Befund
 * von woanders stammt.
 */
export function leereRoute(quelle: Route["quelle"]): Route {
  return { version: 1, polyline: "", punkte: 0, minLat: 0, maxLat: 0, minLon: 0, maxLon: 0, laengeM: 0, quelle };
}

/**
 * Traegt diese Route ueberhaupt eine Linie?
 *
 * `route != null` reicht dafuer NICHT — der Vermerk aus leereRoute() ist eine
 * gueltige Route ohne Punkte. Wer nur auf Vorhandensein prueft, rendert fuer
 * jede Indoor-Einheit einen leeren Rahmen (genau das tat die Detailkarte, bis
 * das am 17.09.2026 auffiel) oder haelt bei der Zusammenfuehrung die Suche an
 * und verdeckt damit die echte Spur der Zweitquelle.
 */
export function hatSpur(route: unknown): route is Route {
  return Boolean(route) && typeof route === "object" && (route as Route).punkte > 0;
}

/** Darf diese Spur als Strecke auf die Uhr? Was von Strava kommt, geben wir nicht weiter (REGELN.md, Strava). */
export function darfAufUhr(route: unknown): route is Route {
  return hatSpur(route) && route.quelle !== "strava";
}

// ── Web-Mercator: das Koordinatensystem jeder Karte ──────────────────────────
//
// Die Zeichnung unten benutzt eine cos(Breitengrad)-Naeherung. Fuer eine Spur
// allein reicht sie: an den vier laengsten Strecken in Produktion gemessen
// (bis 36 km Nord-Sued-Ausdehnung) weicht sie um hoechstens 0.24 Pixel von
// echtem Web-Mercator ab. Sobald aber eine KARTE darunterliegt, zaehlt die
// exakte Rechnung — die Kacheln und WMS-Ausschnitte jedes Anbieters liegen in
// EPSG:3857, und die Linie muss darauf sitzen, nicht ungefaehr.

export const MERC_HALB = 20037508.34;

export const mercX = (lon: number) => (lon * MERC_HALB) / 180;
export const mercY = (lat: number) => {
  const y = Math.log(Math.tan(((90 + lat) * Math.PI) / 360)) / (Math.PI / 180);
  return (y * MERC_HALB) / 180;
};

/** Ein Kartenfenster in Web-Mercator-Metern. */
export type BBox = { x0: number; y0: number; x1: number; y1: number };

/** Wieviel Luft um die Strecke herum bleibt. */
const RAND_ANTEIL = 0.12;

/**
 * Das Kartenfenster fuer eine Strecke.
 *
 * DAS SEITENVERHAELTNIS MUSS STIMMEN, und das ist die Stelle, an der ein
 * Kartendienst unbarmherziger ist als eine freie Zeichnung: ein WMS streckt
 * jede Bounding-Box klaglos auf die angeforderte Pixelgroesse. Passt das
 * Verhaeltnis nicht, ist die Karte verzerrt UND die Linie sitzt daneben —
 * beides ohne Fehlermeldung.
 *
 * Aufgeweitet wird, nie zugeschnitten: zuschneiden wuerde Teile der Strecke
 * aus dem Bild draengen.
 *
 * Reine Funktion und hier statt in lib/kartenHintergrund.ts, weil beide Seiten
 * sie brauchen — der Server, der die Karte anfordert, und die Anzeige, die die
 * Linie daraufsetzt. Zwei Rechnungen waeren die Stelle, an der Karte und Spur
 * auseinanderlaufen.
 */
export function bboxFuer(route: Route, breite: number, hoehe: number): BBox {
  let x0 = mercX(route.minLon);
  let x1 = mercX(route.maxLon);
  let y0 = mercY(route.minLat);
  let y1 = mercY(route.maxLat);

  // Eine Strecke, die praktisch auf der Stelle verlief (kaputtes GPS), haette
  // eine Box der Groesse null — dann waere der Massstab unendlich.
  const px = (x1 - x0) * RAND_ANTEIL || 200;
  const py = (y1 - y0) * RAND_ANTEIL || 200;
  x0 -= px;
  x1 += px;
  y0 -= py;
  y1 += py;

  const soll = breite / hoehe;
  const ist = (x1 - x0) / (y1 - y0);
  if (ist < soll) {
    const neu = (y1 - y0) * soll;
    const mitte = (x0 + x1) / 2;
    x0 = mitte - neu / 2;
    x1 = mitte + neu / 2;
  } else {
    const neu = (x1 - x0) / soll;
    const mitte = (y0 + y1) / 2;
    y0 = mitte - neu / 2;
    y1 = mitte + neu / 2;
  }
  return { x0, y0, x1, y1 };
}

/** Die groesste Vergroesserung. Darueber zeigt die Landeskarte keine neuen Details. */
export const ZOOM_MAX = 8;

export type Ausschnitt = { zoom: number; cx: number; cy: number };

/**
 * Ein Ausschnitt, gerundet und in die Grenzen gebracht — fuer die BILDADRESSE.
 *
 * Wofuer die Rundung da ist: jeder neue Wert ist ein neuer Kartenabruf. Sie
 * deckelt also die Zahl der Abrufe und laesst den Browser-Zwischenspeicher
 * wirken.
 *
 * Wofuer sie NICHT (mehr) da ist: die Anzeige muss nicht mehr mit demselben
 * gerundeten Wert zeichnen. Frueher schon — damals lag das Bild unveraendert
 * in der Flaeche, und eine andere Rundung haette die Linie neben die Strasse
 * gelegt. Seit die Anzeige jedes Bild ueber `bildLage` an seinen Platz rechnet,
 * faengt sie die Differenz zwischen rohem Zeigerwert und gerundeter Adresse
 * selbst auf. Deshalb zeichnet sie roh (fluessig, keine Stufen) und rundet nur,
 * was in die Adresse geht.
 *
 * Drei Nachkommastellen statt zwei: die zwei stammen aus der Zeit, als jede
 * Mausbewegung einen Abruf ausloeste. Heute entsteht einer je Geste, und eine
 * Stufe von 0.01 waere bei achtfachem Zoom ein sichtbarer Sprung von 36 Pixeln,
 * wenn die Anzeige beim Loslassen auf den gerundeten Wert schnappt (0.9 bis 3.6
 * Pixel bei drei Stellen — unsichtbar).
 */
export function rundeAusschnitt(a: Ausschnitt): Ausschnitt {
  const k = (v: number, min: number, max: number, vorgabe: number) =>
    Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v)) * 1000) / 1000 : vorgabe;
  return {
    zoom: k(a.zoom, 1, ZOOM_MAX, 1),
    cx: k(a.cx, 0, 1, 0.5),
    cy: k(a.cy, 0, 1, 0.5),
  };
}

/**
 * Ein Ausschnitt aus der Streckenbox — die Rechnung hinter dem Hineinzoomen.
 *
 * `zoom` ist der Faktor (1 = ganze Strecke), `cx`/`cy` der Mittelpunkt als
 * Anteil der Gesamtbox (0..1, cy von OBEN gezaehlt wie im Bild).
 *
 * DER AUSSCHNITT VERLAESST DIE BOX NIE. Das ist keine Kosmetik, sondern die
 * Bedingung, unter der die Karten-Route ueberhaupt Parameter annehmen darf:
 * sie begruendet ausdruecklich, dass die Bounding-Box aus der Datenbank kommt
 * und nicht aus der Adresse — sonst waere sie ein offener Bildabruf fuer
 * beliebige Ausschnitte der Welt, auf unsere Rechnung und unter unserem
 * Fair-Use-Kontingent. Ein relativer Ausschnitt haelt das: jeder erreichbare
 * Kartenausschnitt ist Teil der eigenen, gespeicherten Strecke.
 *
 * Liegt der gewuenschte Mittelpunkt so weit am Rand, dass der Ausschnitt
 * hinausragen wuerde, wird er nach innen geschoben statt beschnitten — ein
 * beschnittener Ausschnitt haette ein anderes Seitenverhaeltnis, und die Spur
 * laege danach neben der Karte.
 */
export function bboxAusschnitt(b: BBox, zoom: number, cx: number, cy: number): BBox {
  const z = Math.min(ZOOM_MAX, Math.max(1, Number.isFinite(zoom) ? zoom : 1));
  if (z <= 1) return b;

  const ganzB = b.x1 - b.x0;
  const ganzH = b.y1 - b.y0;
  const w = ganzB / z;
  const h = ganzH / z;

  const ax = Math.min(1, Math.max(0, Number.isFinite(cx) ? cx : 0.5));
  const ay = Math.min(1, Math.max(0, Number.isFinite(cy) ? cy : 0.5));

  // Mittelpunkt in Weltkoordinaten, dann so weit nach innen, dass der ganze
  // Ausschnitt in der Box liegt.
  let mx = b.x0 + ganzB * ax;
  let my = b.y1 - ganzH * ay;
  mx = Math.min(b.x1 - w / 2, Math.max(b.x0 + w / 2, mx));
  my = Math.min(b.y1 - h / 2, Math.max(b.y0 + h / 2, my));

  return { x0: mx - w / 2, y0: my - h / 2, x1: mx + w / 2, y1: my + h / 2 };
}

/**
 * Der Mittelpunkt, den `bboxAusschnitt` fuer diese Eingabe TATSAECHLICH benutzt.
 *
 * Warum das noetig ist: `bboxAusschnitt` schiebt den Mittelpunkt so weit nach
 * innen, dass der ganze Ausschnitt in der Box liegt — bei zweifachem Zoom wirkt
 * cx also nur zwischen 0.25 und 0.75. Wer den ungeklemmten Wert weiterfuehrt,
 * baut eine tote Zone: am Anschlag laeuft der Zeiger weiter, der gespeicherte
 * Wert driftet weg, und auf dem Rueckweg passiert die halbe Ziehstrecke lang
 * nichts. Gemessen: 450 Pixel Leerlauf bei zweifachem Zoom.
 *
 * Bewusst aus der fertigen Box zurueckgerechnet statt die Klemmregel ein
 * zweites Mal zu schreiben — sonst laufen die beiden Stellen auseinander,
 * sobald jemand an einer davon etwas aendert.
 */
export function klemmeMitte(ganz: BBox, zoom: number, cx: number, cy: number): { cx: number; cy: number } {
  const b = bboxAusschnitt(ganz, zoom, cx, cy);
  const breite = ganz.x1 - ganz.x0;
  const hoehe = ganz.y1 - ganz.y0;
  if (breite <= 0 || hoehe <= 0) return { cx: 0.5, cy: 0.5 };
  return {
    cx: ((b.x0 + b.x1) / 2 - ganz.x0) / breite,
    cy: (ganz.y1 - (b.y0 + b.y1) / 2) / hoehe,
  };
}

/**
 * Wohin ein fertiges Kartenbild gehoert, wenn die Anzeige inzwischen einen
 * ANDEREN Ausschnitt zeigt.
 *
 * Das Bild deckt die Weltbox `bild` ab (der WMS bildet die Bounding-Box auf die
 * volle Bildflaeche ab, Ecke auf Ecke). Gezeigt werden soll `sicht`. Die
 * Rueckgabe ist das Rechteck, in das dieses Bild im Koordinatensystem
 * 0..breite / 0..hoehe gelegt werden muss, damit jeder Weltpunkt dort landet,
 * wo `punktImBild(p, sicht, …)` ihn hinzeichnet.
 *
 * DAS IST DER GRUND, WARUM KARTE UND SPUR BEIM ZIEHEN ZUSAMMENBLEIBEN. Die
 * Spur zeichnet der Browser sofort neu, das Bild kommt vom Server — ohne diese
 * Rechnung bewegt sich die Linie und der Hintergrund kommt Sekunden spaeter
 * hinterher. So wandert das bereits geladene Bild mit, bis das scharfe da ist.
 *
 * Die Funktion liest AUSSCHLIESSLICH die zwei Boxen, nie zoom/cx/cy. Damit ist
 * jede Eigenheit der Abbildung Parameter -> Box (Klemmen, Runden, der
 * Frueh-Ausstieg bei zoom 1) automatisch konsistent, solange beide Seiten
 * dieselbe Funktion fahren. Wer hier "abkuerzt" und cx/cy direkt verrechnet,
 * bricht genau das.
 *
 * `hoehe` kommt aus der Y-Richtung, nicht aus der X-Skalierung. Beide sind
 * heute gleich (bboxFuer erzwingt das Seitenverhaeltnis, bboxAusschnitt teilt
 * beide Achsen durch dasselbe z) — aber das ist eine Eigenschaft zweier
 * fremder Funktionen, keine dieser hier. Gegengerechnet: waere die Zielbox je
 * unten beschnitten, laege die Karte mit der X-Skalierung 173 Pixel neben der
 * Spur, mit dieser Rechnung exakt.
 */
export function bildLage(
  bild: BBox,
  sicht: BBox,
  breite: number,
  hoehe: number,
): { x: number; y: number; breite: number; hoehe: number } {
  const sB = sicht.x1 - sicht.x0;
  const sH = sicht.y1 - sicht.y0;
  if (sB <= 0 || sH <= 0) return { x: 0, y: 0, breite, hoehe };
  return {
    x: ((bild.x0 - sicht.x0) / sB) * breite,
    // y1 ist OBEN (Mercator waechst nach Norden), im Bild ist y0 oben.
    y: ((sicht.y1 - bild.y1) / sH) * hoehe,
    breite: ((bild.x1 - bild.x0) / sB) * breite,
    hoehe: ((bild.y1 - bild.y0) / sH) * hoehe,
  };
}

/** Ein Punkt in Bildkoordinaten — dieselbe Box, dieselbe Rechnung wie die Karte. */
export function punktImBild(p: RoutePunkt, b: BBox, breite: number, hoehe: number): { x: number; y: number } {
  return {
    x: ((mercX(p.lon) - b.x0) / (b.x1 - b.x0)) * breite,
    y: ((b.y1 - mercY(p.lat)) / (b.y1 - b.y0)) * hoehe,
  };
}

/**
 * Die Spur als SVG-Pfad auf einem Kartenausschnitt.
 *
 * Getrennt von zeichneRoute, weil die Einpassung eine andere ist: dort wird
 * die Spur frei ins Rechteck gelegt, hier muss sie exakt dorthin, wo die
 * Karte sie zeigt.
 */
export function zeichneAufKarte(
  route: Route,
  breite: number,
  hoehe: number,
  /**
   * Beim Hineinzoomen: derselbe Ausschnitt, den die Karte darunter zeigt.
   * Ohne ihn liefe die Spur neben der Karte — beide muessen aus DERSELBEN
   * Box rechnen.
   */
  ausschnitt?: { zoom: number; cx: number; cy: number },
): Zeichnung {
  const punkte = dekodierePolyline(route.polyline);
  if (punkte.length < 2) {
    return { pfad: "", breite, hoehe, start: { x: 0, y: 0 }, ende: { x: 0, y: 0 }, rundkurs: false };
  }
  const ganz = bboxFuer(route, breite, hoehe);
  const b = ausschnitt ? bboxAusschnitt(ganz, ausschnitt.zoom, ausschnitt.cx, ausschnitt.cy) : ganz;
  const teile: string[] = [];
  for (let i = 0; i < punkte.length; i++) {
    const { x, y } = punktImBild(punkte[i], b, breite, hoehe);
    // Zwei Nachkommastellen, nicht eine: die Anzeige zeichnet die Spur EINMAL
    // fuer die ganze Box und skaliert sie beim Zoomen (siehe bildLage). Aus
    // 0.1 Pixel Quantisierung wuerden bei achtfachem Zoom 0.8 — sichtbar.
    teile.push(`${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  const start = punktImBild(punkte[0], b, breite, hoehe);
  const ende = punktImBild(punkte[punkte.length - 1], b, breite, hoehe);
  return {
    pfad: teile.join(" "),
    breite,
    hoehe,
    start,
    ende,
    rundkurs: abstandM(punkte[0], punkte[punkte.length - 1]) < 100,
  };
}

// ── Zeichnen ─────────────────────────────────────────────────────────────────

export type Zeichnung = {
  /** SVG-Pfad ("M x y L x y …") im Koordinatensystem 0..breite / 0..hoehe. */
  pfad: string;
  breite: number;
  hoehe: number;
  /** Start- und Endpunkt im selben System — fuer die Markierungen. */
  start: { x: number; y: number };
  ende: { x: number; y: number };
  /** true, wenn Start und Ende praktisch zusammenfallen (Rundkurs). */
  rundkurs: boolean;
};

/**
 * Die Spur in ein Rechteck legen.
 *
 * WARUM DIE LAENGE MIT cos(lat) GESTAUCHT WIRD: ein Grad Laenge ist auf 47°
 * Nord nur noch rund 76 km statt 111 km. Ohne diese Korrektur ist jede
 * Schweizer Runde um ein Drittel in die Breite gezogen — die Strecke sieht
 * dann schlicht falsch aus. Das ist die Mercator-Naeherung fuer kleine
 * Ausschnitte; fuer eine Trainingsrunde ist der Fehler unter einem Promille.
 */
export function zeichneRoute(route: Route, breite = 600, hoehe = 400, rand = 12): Zeichnung {
  const punkte = dekodierePolyline(route.polyline);
  if (punkte.length < 2) {
    return { pfad: "", breite, hoehe, start: { x: 0, y: 0 }, ende: { x: 0, y: 0 }, rundkurs: false };
  }
  const mittelLat = (route.minLat + route.maxLat) / 2;
  const stauchung = Math.cos((mittelLat * Math.PI) / 180);

  const spanX = Math.max(1e-9, (route.maxLon - route.minLon) * stauchung);
  const spanY = Math.max(1e-9, route.maxLat - route.minLat);
  const nutzbarX = breite - 2 * rand;
  const nutzbarY = hoehe - 2 * rand;
  // EIN Massstab fuer beide Achsen, sonst waere die Form verzerrt.
  const massstab = Math.min(nutzbarX / spanX, nutzbarY / spanY);
  const versatzX = rand + (nutzbarX - spanX * massstab) / 2;
  const versatzY = rand + (nutzbarY - spanY * massstab) / 2;

  const xy = (p: RoutePunkt) => ({
    x: versatzX + (p.lon - route.minLon) * stauchung * massstab,
    // y waechst nach unten, Breitengrad nach oben — deshalb gespiegelt.
    y: versatzY + (route.maxLat - p.lat) * massstab,
  });

  const teile: string[] = [];
  for (let i = 0; i < punkte.length; i++) {
    const { x, y } = xy(punkte[i]);
    teile.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  const start = xy(punkte[0]);
  const ende = xy(punkte[punkte.length - 1]);
  return {
    pfad: teile.join(" "),
    breite,
    hoehe,
    start,
    ende,
    rundkurs: abstandM(punkte[0], punkte[punkte.length - 1]) < 100,
  };
}
