/**
 * GPX-Streckenprofile lesen — Grundlage fuer Abschnitt 13.5 (Fueling entlang
 * der Strecke) und 7.3 (Pacing je Abschnitt).
 *
 * WARUM KEIN XML-PARSER ALS ABHAENGIGKEIT:
 * Wir brauchen aus einer GPX-Datei genau drei Dinge — Breite, Laenge, Hoehe je
 * Streckenpunkt. Das ist ein winziger Ausschnitt eines grossen Formats. Eine
 * XML-Bibliothek dafuer einzuziehen waere neue Lieferketten-Oberflaeche fuer
 * eine Funktion, die in 150 Zeilen selbst geschrieben ist.
 *
 * SICHERHEIT: Die klassischen XML-Angriffe (XXE, Billion Laughs) sind Angriffe
 * auf einen ENTITY-aufloesenden Parser. Dieser Code loest keine Entities auf,
 * folgt keinen externen Verweisen und baut keinen Baum — er sucht Textmuster.
 * Damit sind sie hier per Konstruktion wirkungslos. Was BLEIBT und deshalb
 * ausdruecklich behandelt wird: Groesse (MAX_ZEICHEN, MAX_PUNKTE) und
 * katastrophales Backtracking. Deshalb wird unten mit Index-Scannen statt mit
 * einem grossen Muster ueber den ganzen Text gearbeitet: jede Stelle der Datei
 * wird eine feste Anzahl Male angeschaut, nie exponentiell oft.
 *
 * ISOMORPH: Dieses Modul benutzt weder Node- noch Browser-APIs (nur String und
 * Math). Es laeuft absichtlich auf beiden Seiten — der Browser kann eine grosse
 * Datei damit auf die Streckenpunkte eindampfen, bevor sie hochgeladen wird
 * (Vercel deckelt den Anfragekoerper bei ~4.5 MB, eine Marathon-GPX liegt
 * darueber), und der Server rechnet trotzdem selbst nach, statt dem Browser zu
 * glauben.
 */

import {
  dekodiereHoehen,
  dekodierePolyline,
  kodiereHoehen,
  kodierePolyline,
  MAX_PUNKTE as SPUR_PUNKTE,
  MIN_ABSTAND_M,
} from "./route";

/** Roher Streckenpunkt aus der Datei. */
export type GpxPunkt = {
  lat: number;
  lon: number;
  /** Meter ueber Meer. null, wenn die Datei fuer diesen Punkt keine Hoehe fuehrt. */
  ele: number | null;
};

/** Ein auf festen Distanzabstand gebrachter Profilpunkt. */
export type Profilpunkt = {
  /** Distanz ab Start in Kilometern. */
  km: number;
  /** Meter ueber Meer. null nur, wenn die ganze Datei keine Hoehen hat. */
  ele: number | null;
};

export type GpxLesefehler =
  | "leer"
  | "zu_gross"
  | "kein_gpx"
  | "keine_punkte"
  | "zu_viele_punkte"
  | "unbrauchbar";

export type GpxLeseergebnis =
  | { ok: true; punkte: GpxPunkt[]; quelle: "trkpt" | "rtept"; hinweise: string[] }
  | { ok: false; fehler: GpxLesefehler; text: string };

/**
 * 8 MB. Eine reale Wettkampf-GPX liegt weit darunter (die Veranstalter-Dateien
 * sind meist stark vereinfacht); 8 MB deckt auch eine ungefilterte Aufzeichnung
 * einer Ironman-Radstrecke ab. Die Grenze steht hier und nicht nur im Formular,
 * damit auch der Server-Pfad sie hat.
 */
export const MAX_ZEICHEN = 8_000_000;

/**
 * Obergrenze fuer Streckenpunkte. Eine Sekunden-Aufzeichnung eines 12-Stunden-
 * Ultras hat rund 43'000 Punkte; alles jenseits davon ist entweder keine
 * einzelne Strecke oder ein Versuch, die Verarbeitung zu ueberlasten.
 */
export const MAX_PUNKTE = 200_000;

/** Plausibilitaetsgrenzen fuer Hoehen: Totes Meer -430 m, Everest 8849 m. */
const ELE_MIN = -500;
const ELE_MAX = 9000;

/**
 * Weiteste Luecke, ueber die eine fehlende Hoehe noch interpoliert wird.
 *
 * Der Unterschied ist wichtig: zwischen zwei bekannten Hoehen 30 m auseinander
 * zu interpolieren ist dasselbe, was das Resampling ohnehin tut — die Strecke
 * dazwischen ist geometrisch festgelegt. Ueber 3 km hinweg zu interpolieren
 * heisst dagegen, ein Hoehenprofil zu ERFINDEN, das genauso aussieht wie ein
 * gemessenes. Genau davor warnt Abschnitt 7.3 ("keine Uebergenauigkeit
 * vortaeuschen"). Ueber dieser Grenze bleibt die Hoehe deshalb unbekannt, und
 * der Abschnitt wird im Profil ehrlich als solcher gefuehrt.
 */
export const MAX_HOEHENLUECKE_M = 250;

/**
 * Findet die oeffnenden Tags eines Elementnamens, inklusive optionalem
 * Namensraum-Praefix (<gpx:trkpt>). Der Ausdruck hat keine verschachtelten
 * Quantoren und ist auf "<" verankert — er laeuft linear ueber den Text.
 */
function tagPositionen(text: string, name: string): number[] {
  const re = new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${name}(?=[\\s/>])`, "g");
  const treffer: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    treffer.push(m.index);
    if (treffer.length > MAX_PUNKTE) break;
  }
  return treffer;
}

/** Liest ein Attribut aus dem Text eines oeffnenden Tags. Anfuehrungszeichen beider Arten. */
function attribut(tagText: string, name: string): number | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tagText);
  if (!m) return null;
  const roh = (m[2] ?? m[3] ?? "").trim();
  if (!roh) return null;
  const wert = Number(roh);
  return Number.isFinite(wert) ? wert : null;
}

/** Liest <ele>…</ele> aus einem begrenzten Fenster (dem Rumpf EINES Punktes). */
function hoeheAus(fenster: string): number | null {
  const m = /<(?:[A-Za-z_][\w.-]*:)?ele(?:\s[^>]*)?>([^<]*)</.exec(fenster);
  if (!m) return null;
  const roh = m[1].trim();
  // Number("") ist 0, nicht NaN — ein leeres <ele></ele> waere sonst als
  // "0 m ueber Meer" durchgegangen. Umgekehrt gilt eine ECHTE 0 weiterhin als
  // gueltig: eine Kuestenstrecke (Amsterdam, Kopenhagen) liegt tatsaechlich auf
  // Meereshoehe, und sie als "fehlend" zu werten waere der schlimmere Fehler.
  if (!roh) return null;
  const wert = Number(roh);
  if (!Number.isFinite(wert)) return null;
  // Ein Ausreisser ausserhalb jeder irdischen Hoehe ist ein Datenfehler, kein
  // Berg — er wuerde sonst einen Phantom-Anstieg von mehreren Kilometern
  // erzeugen und die gesamte Hoehenmeter-Summe unbrauchbar machen.
  if (wert < ELE_MIN || wert > ELE_MAX) return null;
  return wert;
}

/**
 * Zieht die Streckenpunkte aus einer GPX-Datei.
 *
 * Bevorzugt <trkpt> (aufgezeichnete Spur, fein aufgeloest). Nur wenn es keine
 * gibt, werden <rtept> genommen (geplante Route — so liefern viele Veranstalter
 * ihre Strecke aus). <wpt> wird bewusst NICHT verwendet: das sind einzelne
 * Wegpunkte (Verpflegungsstelle, Start, Ziel), keine Linie — sie als Strecke zu
 * lesen wuerde eine voellig falsche Distanz ergeben.
 */
export function parseGpxPunkte(rohtext: string): GpxLeseergebnis {
  // BOM entfernen; sonst steht sie vor dem ersten "<" und der Formattest schlaegt fehl.
  // Kommentare und CDATA-Inhalte entfernen: dieser Code sucht Textmuster statt
  // XML zu verstehen, also waere ein auskommentierter <trkpt> sonst ein echter
  // Punkt — ein realer Fall bei von Hand bearbeiteten Dateien. Beide Muster
  // enden auf einem festen Abschluss und laufen deshalb linear.
  const text = rohtext
    .replace(/^﻿/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");

  if (!text.trim()) return { ok: false, fehler: "leer", text: "Die Datei ist leer." };
  if (text.length > MAX_ZEICHEN) {
    return {
      ok: false,
      fehler: "zu_gross",
      text: `Die Datei ist groesser als ${Math.round(MAX_ZEICHEN / 1_000_000)} MB. Bitte eine vereinfachte Streckendatei nehmen — die vom Veranstalter reicht.`,
    };
  }
  if (!/<(?:[A-Za-z_][\w.-]*:)?gpx[\s>]/.test(text)) {
    return {
      ok: false,
      fehler: "kein_gpx",
      text: "Das sieht nicht nach einer GPX-Datei aus. Erwartet wird eine .gpx-Streckendatei.",
    };
  }

  const hinweise: string[] = [];
  let quelle: "trkpt" | "rtept" = "trkpt";
  let positionen = tagPositionen(text, "trkpt");
  if (positionen.length === 0) {
    positionen = tagPositionen(text, "rtept");
    quelle = "rtept";
    if (positionen.length > 0) hinweise.push("Die Datei enthaelt eine geplante Route (rtept) statt einer Aufzeichnung.");
  }

  if (positionen.length === 0) {
    return {
      ok: false,
      fehler: "keine_punkte",
      text: "In der Datei stehen keine Streckenpunkte (weder trkpt noch rtept).",
    };
  }
  if (positionen.length > MAX_PUNKTE) {
    return {
      ok: false,
      fehler: "zu_viele_punkte",
      text: `Die Datei hat mehr als ${MAX_PUNKTE.toLocaleString("de-CH")} Streckenpunkte — das ist mehr als eine einzelne Wettkampfstrecke.`,
    };
  }

  const punkte: GpxPunkt[] = [];
  let ohneHoehe = 0;

  for (let i = 0; i < positionen.length; i++) {
    const start = positionen[i];
    const tagEnde = text.indexOf(">", start);
    if (tagEnde < 0) break; // abgeschnittene Datei

    const tagText = text.slice(start, tagEnde);
    const lat = attribut(tagText, "lat");
    const lon = attribut(tagText, "lon");
    // Ein Punkt ohne verwertbare Koordinaten wird uebersprungen statt die ganze
    // Datei scheitern zu lassen — eine einzelne kaputte Zeile darf eine sonst
    // gute Strecke nicht mitreissen.
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;

    // Das Fenster fuer <ele> endet spaetestens beim naechsten Punkt. Dadurch
    // wird jede Stelle der Datei genau einmal angeschaut (kein O(n²)), und die
    // Hoehe eines Punktes kann nicht faelschlich vom naechsten gelesen werden.
    let ele: number | null = null;
    if (!tagText.endsWith("/")) {
      const fensterEnde = i + 1 < positionen.length ? positionen[i + 1] : text.length;
      ele = hoeheAus(text.slice(tagEnde + 1, fensterEnde));
    }
    if (ele === null) ohneHoehe++;

    punkte.push({ lat, lon, ele });
  }

  if (punkte.length < 2) {
    return {
      ok: false,
      fehler: "unbrauchbar",
      text: "Die Datei enthält weniger als zwei verwertbare Streckenpunkte.",
    };
  }

  const uebersprungen = positionen.length - punkte.length;
  if (uebersprungen > 0) hinweise.push(`${uebersprungen} Punkte ohne verwertbare Koordinaten uebersprungen.`);
  if (ohneHoehe === punkte.length) {
    // Kein Fehler: die Distanz allein ist weiterhin nuetzlich. Ohne Hoehen
    // bleibt es aber beim zeitbasierten Schema aus 13.4 — 13.5 ist ausdruecklich
    // eine VERFEINERUNG, kein Ersatz, und ohne Topografie gibt es nichts zu
    // verfeinern. Das wird dem Athleten so gesagt statt etwas zu erfinden.
    hinweise.push("Die Datei enthaelt keine Hoehenangaben — es bleibt beim zeitbasierten Verpflegungsschema.");
  } else if (ohneHoehe > 0) {
    hinweise.push(`${ohneHoehe} von ${punkte.length} Punkten ohne Hoehenangabe.`);
  }

  return { ok: true, punkte, quelle, hinweise };
}

/**
 * Horizontale Distanz zwischen zwei Punkten in Metern (Haversine).
 *
 * Bewusst 2D: eine Wettkampfdistanz ist die Strecke auf der Karte. Die
 * schraege Distanz mitzurechnen wuerde einen Marathon rechnerisch laenger als
 * 42.195 km machen und jeden Vergleich mit der offiziellen Distanz kaputt
 * machen.
 */
export function haversineMeter(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6_371_008.8; // WGS84-Mittelwert
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const lat1 = a.lat * rad;
  const lat2 = b.lat * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Kumulierte Distanz ab Start, in Metern, je Punkt. */
export function kumulierteDistanz(punkte: GpxPunkt[]): number[] {
  const out = new Array<number>(punkte.length);
  out[0] = 0;
  for (let i = 1; i < punkte.length; i++) {
    out[i] = out[i - 1] + haversineMeter(punkte[i - 1], punkte[i]);
  }
  return out;
}

/**
 * Bringt die Strecke auf einen festen Distanzabstand.
 *
 * Das ist nicht nur Datensparen, sondern der erste Schritt jeder serioesen
 * Hoehenauswertung: rohe GPX-Punkte liegen unregelmaessig (mal 2 m, mal 40 m
 * auseinander, je nach Tempo bei der Aufzeichnung). Eine Steigung aus zwei
 * benachbarten Rohpunkten ist deshalb fast reines Rauschen. Erst auf festem
 * Raster sind Steigung und Hoehenmeter ueberhaupt vergleichbar.
 *
 * Fehlende Hoehen werden linear zwischen den bekannten Nachbarn interpoliert;
 * fehlt sie am Rand, wird der naechste bekannte Wert fortgeschrieben. Fehlt sie
 * ueberall, bleibt sie null und der Aufrufer arbeitet ohne Topografie weiter.
 */
export function resampleNachDistanz(punkte: GpxPunkt[], intervallMeter: number): Profilpunkt[] {
  const dist = kumulierteDistanz(punkte);
  const gesamt = dist[dist.length - 1];
  if (!(gesamt > 0)) return [];

  // Hoehen zuerst luecken los machen, damit die Interpolation unten nicht auf
  // ein null trifft.
  //
  // WICHTIG: die Nachbarsuche laeuft ueber das UNVERAENDERTE Ausgangsarray.
  // Schreibt man in dasselbe Array, das man durchsucht, findet der naechste
  // Durchlauf den gerade selbst gesetzten Wert als "bekannten Nachbarn" — die
  // Fuellung wandert dann in 10-m-Schritten durch eine beliebig lange Luecke
  // und MAX_HOEHENLUECKE_M ist wirkungslos. Genau so entsteht ein komplett
  // erfundenes Hoehenprofil, das aussieht wie ein gemessenes.
  const roh = punkte.map((p) => p.ele);
  const ele = [...roh];
  const bekannt = roh.map((e, i) => (e === null ? -1 : i)).filter((i) => i >= 0);
  if (bekannt.length > 0) {
    for (let i = 0; i < ele.length; i++) {
      if (roh[i] !== null) continue;
      // naechsten bekannten Nachbarn links und rechts suchen
      let l = i - 1;
      while (l >= 0 && roh[l] === null) l--;
      let r = i + 1;
      while (r < roh.length && roh[r] === null) r++;
      if (l >= 0 && r < roh.length) {
        // Nur ueber kurze Luecken. Sonst bliebe die Hoehe unbekannt-aber-
        // plausibel-aussehend — siehe MAX_HOEHENLUECKE_M.
        if (dist[r] - dist[l] > MAX_HOEHENLUECKE_M) continue;
        const t = (dist[i] - dist[l]) / Math.max(1e-9, dist[r] - dist[l]);
        ele[i] = roh[l]! + (roh[r]! - roh[l]!) * t;
      } else if (l >= 0) {
        // Rand: den letzten bekannten Wert fortschreiben, aber ebenfalls nur
        // ueber eine kurze Strecke — ein 4 km langes flaches Endstueck zu
        // behaupten, weil die Datei dort keine Hoehen mehr hat, waere falsch.
        if (dist[i] - dist[l] <= MAX_HOEHENLUECKE_M) ele[i] = roh[l];
      } else if (r < roh.length) {
        if (dist[r] - dist[i] <= MAX_HOEHENLUECKE_M) ele[i] = roh[r];
      }
    }
  }

  const out: Profilpunkt[] = [];
  let j = 0;
  for (let ziel = 0; ziel < gesamt; ziel += intervallMeter) {
    while (j < dist.length - 2 && dist[j + 1] < ziel) j++;
    const d0 = dist[j];
    const d1 = dist[j + 1];
    const t = d1 > d0 ? (ziel - d0) / (d1 - d0) : 0;
    const e0 = ele[j];
    const e1 = ele[j + 1];
    // Faellt die Stelle genau auf eine Stuetzstelle (beim ersten Punkt immer
    // der Fall), gilt deren Hoehe — das ist Ablesen, nicht Interpolieren, und
    // darf deshalb auch am Rand einer Luecke stehenbleiben.
    if (t <= 0 || t >= 1) {
      out.push({ km: ziel / 1000, ele: t <= 0 ? e0 : e1 });
      continue;
    }
    out.push({
      km: ziel / 1000,
      // Bewusst streng: ist eine der beiden Stuetzstellen unbekannt, liegt der
      // Punkt in einer LANGEN Luecke (kurze sind oben schon gefuellt). Den
      // bekannten Nachbarwert zu nehmen waere genau das Fortschreiben, das ein
      // erfundenes Profil erzeugt.
      ele: e0 === null || e1 === null ? null : e0 + (e1 - e0) * t,
    });
  }
  // Den echten Endpunkt immer mitnehmen, sonst ist die Gesamtdistanz um bis zu
  // ein Intervall zu kurz — bei einem Marathon waere das sonst sichtbar falsch.
  out.push({ km: gesamt / 1000, ele: ele[ele.length - 1] });
  return out;
}

/**
 * Duennt die Punktfolge aus, ohne die Geometrie zu veraendern: behaelt einen
 * Punkt nur, wenn er mindestens minAbstandM vom zuletzt behaltenen entfernt
 * ist. Erster und letzter Punkt bleiben immer.
 *
 * Bewusst AUSWAHL statt Interpolation — es wird kein Punkt erfunden, nur
 * weggelassen. Zweck: eine Marathon-GPX mit 40'000 Punkten ist rund 3.5 MB und
 * damit ueber der Plattformgrenze fuer Anfragekoerper (~4.5 MB bei Vercel, und
 * die laesst sich nicht konfigurieren). Der Browser liest die Datei deshalb
 * selbst ein und schickt nur die ausgeduennte Punktfolge — bei 8 m Abstand sind
 * das rund 5'300 Punkte statt 40'000, und das Gelaende ist um Groessenordnungen
 * groeber als 8 m, es geht also nichts Relevantes verloren.
 */
export function verdichte(punkte: GpxPunkt[], minAbstandM: number): GpxPunkt[] {
  if (punkte.length <= 2) return punkte;
  const out: GpxPunkt[] = [punkte[0]];
  for (let i = 1; i < punkte.length - 1; i++) {
    if (haversineMeter(out[out.length - 1], punkte[i]) >= minAbstandM) out.push(punkte[i]);
  }
  out.push(punkte[punkte.length - 1]);
  return out;
}

// ---------------------------------------------------------------------------
// Streckenprofil: aus den Rohpunkten das, was 13.5 und 7.3 tatsaechlich brauchen
// ---------------------------------------------------------------------------

/**
 * Rasterweite. Alle Folgezahlen werden dadurch unabhaengig davon, mit welchem
 * Geraet und welcher Aufzeichnungsfrequenz die Datei entstanden ist — eine
 * 1-Sekunden-Aufzeichnung hat sonst doppelt so viele Punkte wie eine
 * 2-Sekunden-Aufzeichnung derselben Strecke und ergibt andere Hoehenmeter.
 * 25 m liegt im ueblichen Fensterbereich von 20-50 m.
 */
export const RASTER_M = 25;

/**
 * Hysterese-Schwelle fuer kumulierte Hoehenmeter.
 *
 * Eine naive Summe aller positiven Hoehendifferenzen ueberschaetzt den Anstieg
 * massiv, weil sie das GPS-Rauschen mitsummiert. Gezaehlt wird deshalb erst,
 * wenn ein Punkt mindestens 10 m von der zuletzt AKZEPTIERTEN Stuetzstelle
 * abweicht — und die Basislinie wandert nur bei akzeptierten Punkten mit.
 */
export const SCHWELLE_M = 10;

/**
 * Fensterbreite fuer die Steigungsberechnung — ein ZWEITER, getrennter Pfad.
 *
 * Reine Fehlerfortpflanzung, keine Meinung: der Steigungsfehler ist rund
 * sqrt(2)·sigma_h/ds. Bei einer Resthoehenunsicherheit von etwa 3 m ergibt eine
 * 10-m-Basis ±42 Prozentpunkte Steigungsrauschen (unbrauchbar), 100 m ergeben
 * ±4.2, erst 200 m ergeben ±2.1 — und damit weniger als die 3-%-Schwelle,
 * gegen die unten klassifiziert wird. Eine Steigung aus zwei benachbarten
 * Rasterzellen waere fast reines Rauschen.
 */
export const GLAETTUNG_M = 200;

/** Ab dieser Steigung gilt ein Abschnitt als Anstieg bzw. Abfahrt (Strava-Kategorisierung). */
export const ANSTIEG_PROZENT = 3;

/**
 * Kuerzestes eigenstaendiges Segment. Rund eine Minute Laufzeit — kuerzere
 * Abschnitte sind fuers Fueling praktisch wertlos und wuerden die Segmentliste
 * mit Rauschen fuellen. Eigene Setzung, kein publizierter Wert.
 */
export const MIN_SEGMENT_M = 200;

/**
 * Steilheitsklassen fuer die Streckenanforderung (AUFTRAG-STRECKE-UND-
 * HOEHENMETER.md, Phase 3): laufbar ab ANSTIEG_PROZENT, steil ab 10 %, sehr
 * steil ab 20 % — bergauf wie bergab, gemessen an derselben 200-m-Steigung
 * wie die Segmente. Ein VORSCHLAG, keine Literaturgrenze: Phase 4 ersetzt
 * sie, sobald die Recherche sagt, ab wo Gehen oekonomischer wird als Laufen.
 * Deshalb benannt und an einer Stelle.
 */
export const STEIL_AB_PROZENT = 10;
export const SEHR_STEIL_AB_PROZENT = 20;

/**
 * Ein Anstieg "am Stueck" endet erst, wenn es mehr als so viele Meter wieder
 * abwaerts geht (und eine Abfahrt, wenn es so viel hinaufgeht). Kleinere
 * Dellen, eine Querung, ein kurzes Gegengefaelle gehoeren zum selben Berg —
 * fuer die Beine ist es derselbe Anstieg. Dreimal die Hoehenmeter-Schwelle,
 * damit das Rauschen des Profils ihn nie teilt. Eigene Setzung.
 */
export const AM_STUECK_UNTERBRUCH_M = 30;

/** Steigungsdeckel, deckungsgleich mit dem gemessenen Bereich in lib/gap.ts. */
const GRADIENT_DECKEL = 0.45;

/** Ab diesem Anteil gedeckelter Zellen gilt das Hoehenprofil als unsicher. */
const UNSICHER_AB_ANTEIL = 0.05;

/** Unter dieser Hoehen-Abdeckung wird gar kein Profil erstellt. */
const MIN_ABDECKUNG = 0.98;

export type Streckenklasse = "anstieg" | "flach" | "abfahrt";

export type Streckensegment = {
  vonM: number;
  bisM: number;
  laengeM: number;
  hoehendiffM: number;
  steigungProzent: number;
  klasse: Streckenklasse;
};

/** Kilometer je Steilheitsklasse (STEIL_AB_PROZENT, SEHR_STEIL_AB_PROZENT). */
export type SteilheitKm = { laufbar: number; steil: number; sehrSteil: number };

/** Ein Anstieg oder eine Abfahrt am Stueck; hm und steigungProzent als Betrag. */
export type AmStueck = { vonM: number; bisM: number; laengeM: number; hm: number; steigungProzent: number };

/** Die Linie der Strecke samt Hoehen, ausgeduennt wie die Spur einer Einheit (lib/route.ts). */
export type Streckenspur = {
  /** Google Encoded Polyline, Genauigkeit 5. */
  polyline: string;
  punkte: number;
  /** kodiereHoehen, Punkt fuer Punkt zur Polyline. Fehlt, wenn die Datei nicht jedem Punkt eine gibt. */
  hoehen?: string;
};

export type Streckenprofil = {
  version: 1;
  dateiname: string;
  quelle: "trkpt" | "rtept";
  punkteRoh: number;
  /**
   * Messparameter. Gehoeren zwingend mitgespeichert: kumulierte Hoehenmeter
   * sind ein Skalenproblem wie die Laenge einer Kuestenlinie — es gibt keinen
   * "richtigen" Wert ohne Angabe der Messskala. Ohne diese Felder waere die
   * Zahl weder reproduzierbar noch mit einem spaeter importierten Profil
   * vergleichbar.
   */
  rasterM: number;
  schwelleM: number;
  glaettungM: number;
  distanzM: number;
  hatHoehen: boolean;
  hmAuf: number | null;
  hmAb: number | null;
  hoeheMinM: number | null;
  hoeheMaxM: number | null;
  segmente: Streckensegment[];
  /** Zusammenhaengende Abschnitte ohne Steigung — die Ess-Fenster aus 13.5. */
  essFenster: { vonM: number; bisM: number }[];
  /** Stark reduzierte Anzeigekurve (nicht das Raster). */
  kurve: { km: number; ele: number }[];
  /** Anteil der Zellen, deren Steigung gedeckelt werden musste. */
  gedeckeltAnteil: number;
  /** true = das Hoehenprofil ist zu verrauscht, um darauf zu steuern. */
  unsicher: boolean;
  /**
   * Kilometer je Steilheitsklasse, bergauf und bergab (Phase 3) — aus dem
   * VOLLEN 25-m-Raster gezaehlt, nicht aus der Anzeigekurve: die hat rund
   * 200 Punkte, bei 100 km also einen alle 500 m, und ein 400 m langer
   * 25-%-Stich faellt darin weg. Fehlt bei Profilen, die vor dem 24.09.2026
   * gebaut wurden (optional, deshalb bleibt version 1), und ohne Hoehen.
   */
  steilheit?: { auf: SteilheitKm; ab: SteilheitKm };
  /** Groesster Anstieg und groesste Abfahrt am Stueck (AM_STUECK_UNTERBRUCH_M); null = keiner. */
  groessterAnstieg?: AmStueck | null;
  groessteAbfahrt?: AmStueck | null;
  hinweise: string[];
  erstelltAm: string;
  /**
   * Woher die Datei kam, wenn der Coach sie selbst gefunden hat
   * (lib/streckenSuche.ts). Fehlt bei Upload und Telegram — dort weiss der
   * Athlet, woher sie ist.
   *
   * Das Jahr steht dabei, weil Veranstalter alte Dateien stehen lassen
   * ("Originalstrecke_2024.gpx" fuer das Rennen 2026): passt sie trotzdem zu
   * den offiziellen Zahlen, wird sie genommen — aber der Athlet soll es wissen.
   */
  fundort?: {
    /** Die Datei selbst. */
    url: string;
    /** Die Seite des Veranstalters, auf der sie verlinkt war. */
    seite: string;
    abgerufenAm: string;
    /** Jahr aus Datei- oder Pfadname, wenn eins darin steht. */
    jahr: number | null;
    /** "Schlechtwetter" o.ae., wenn es eine Ersatzstrecke ist. */
    variante: string | null;
  };
  /**
   * Die Linie selbst, fuer die Uhr (lib/garminStrecke.ts). Bis zu 40 KB:
   * getRaces laesst sie weg, gelesen wird sie nur ueber getRennstrecke.
   * Fehlt bei Profilen von vor dem 23.12.2026.
   */
  spur?: Streckenspur;
  /**
   * Kennung der daraus bei Garmin angelegten Strecke, wie Route.garminCourseId.
   * Eine neue Datei uebernimmt sie (setRaceCourse): dann ersetzt das naechste
   * Senden die alte Strecke auf der Uhr.
   */
  garminCourseId?: string;
};

/** Median dreier Werte — entfernt Einzelspitzen, statt sie wie ein Mittelwert zu verteilen. */
function median3(a: number, b: number, c: number): number {
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
}

/**
 * Kumulierte Hoehenmeter per Hysterese-Schwellenfilter.
 *
 * Entscheidend ist der Vergleich gegen die zuletzt AKZEPTIERTE Stuetzstelle,
 * nicht gegen den direkten Vorgaenger: ein Zickzack von je 9 m um dieselbe
 * Hoehe erzeugt sonst bei jedem Schritt einen "Anstieg".
 */
function hoehenmeter(ele: number[], schwelle: number): { auf: number; ab: number } {
  let auf = 0;
  let ab = 0;
  let basis = ele[0];
  for (const h of ele) {
    if (h - basis > schwelle) {
      auf += h - basis;
      basis = h;
    } else if (basis - h > schwelle) {
      ab += basis - h;
      basis = h;
    }
  }
  return { auf: Math.round(auf), ab: Math.round(ab) };
}

/**
 * Steigung je Rasterzelle als zentrierte Differenz ueber GLAETTUNG_M.
 * Rueckgabe als Bruch (0.05 = 5 %), gedeckelt auf ±GRADIENT_DECKEL.
 */
function steigungen(ele: number[], rasterM: number, fensterM: number): { werte: number[]; gedeckelt: number } {
  const halb = Math.max(1, Math.round(fensterM / rasterM / 2));
  const werte: number[] = [];
  let gedeckelt = 0;
  for (let k = 0; k < ele.length; k++) {
    const a = Math.max(0, k - halb);
    const b = Math.min(ele.length - 1, k + halb);
    const dh = ele[b] - ele[a];
    const ds = (b - a) * rasterM;
    const roh = ds > 0 ? dh / ds : 0;
    const wert = Math.min(GRADIENT_DECKEL, Math.max(-GRADIENT_DECKEL, roh));
    if (wert !== roh) gedeckelt++;
    werte.push(wert);
  }
  return { werte, gedeckelt };
}

function klassifiziere(gradient: number): Streckenklasse {
  const p = gradient * 100;
  if (p >= ANSTIEG_PROZENT) return "anstieg";
  if (p <= -ANSTIEG_PROZENT) return "abfahrt";
  return "flach";
}

/**
 * Kilometer je Steilheitsklasse aus den Zellsteigungen (Bruch, 0.05 = 5 %).
 * Unter ANSTIEG_PROZENT ist es flach und zaehlt nirgends mit.
 */
export function steilheitKm(grad: number[], rasterM: number): { auf: SteilheitKm; ab: SteilheitKm } {
  const auf = [0, 0, 0];
  const ab = [0, 0, 0];
  for (const g of grad) {
    const p = Math.abs(g) * 100;
    if (p < ANSTIEG_PROZENT) continue;
    const klasse = p >= SEHR_STEIL_AB_PROZENT ? 2 : p >= STEIL_AB_PROZENT ? 1 : 0;
    (g > 0 ? auf : ab)[klasse]++;
  }
  const km = (zellen: number) => Math.round((zellen * rasterM) / 100) / 10;
  const als = (z: number[]): SteilheitKm => ({ laufbar: km(z[0]), steil: km(z[1]), sehrSteil: km(z[2]) });
  return { auf: als(auf), ab: als(ab) };
}

/**
 * Groesster Anstieg und groesste Abfahrt am Stueck — Wendepunkte per
 * Zickzack mit Hysterese: die Richtung kehrt erst, wenn es von der bisherigen
 * Spitze (bzw. Senke) mehr als `unterbruchM` zurueckgeht.
 *
 * Die HOEHE zaehlt von Wendepunkt zu Wendepunkt, also netto samt Querungen
 * und kleinen Dellen. Die LAENGE aber erst ab der ersten Zelle, die wirklich
 * steigt (bzw. faellt, `grad` jenseits von ANSTIEG_PROZENT), bis zur letzten:
 * der Wendepunkt liegt am tiefsten Punkt, und der kann am Ende eines flachen
 * Talbodens liegen — oder in dessen Mitte, sobald das Profil ein wenig
 * rauscht. Ein 3.5 km langer Anstieg nach einem flachen Kilometer war sonst
 * 4.5 km lang und entsprechend flacher (beim Durchrechnen der Testfaelle
 * gefunden, 24.09.2026).
 */
export function amStueck(
  ele: number[],
  grad: number[],
  rasterM: number,
  unterbruchM: number,
): { anstieg: AmStueck | null; abfahrt: AmStueck | null } {
  if (ele.length < 2) return { anstieg: null, abfahrt: null };
  const wende: number[] = [];
  let richtung = 0;
  let tief = 0;
  let hoch = 0;
  let extrem = 0;
  for (let k = 1; k < ele.length; k++) {
    if (richtung === 0) {
      if (ele[k] > ele[hoch]) hoch = k;
      if (ele[k] < ele[tief]) tief = k;
      if (ele[hoch] - ele[tief] > unterbruchM) {
        // Die Richtung ergibt sich aus der Reihenfolge: lag die Senke vorn,
        // beginnt die Strecke mit einem Anstieg.
        richtung = hoch > tief ? 1 : -1;
        wende.push(richtung === 1 ? tief : hoch);
        extrem = richtung === 1 ? hoch : tief;
      }
      continue;
    }
    if (richtung === 1) {
      if (ele[k] >= ele[extrem]) extrem = k;
      else if (ele[extrem] - ele[k] > unterbruchM) {
        wende.push(extrem);
        richtung = -1;
        extrem = k;
      }
    } else {
      if (ele[k] <= ele[extrem]) extrem = k;
      else if (ele[k] - ele[extrem] > unterbruchM) {
        wende.push(extrem);
        richtung = 1;
        extrem = k;
      }
    }
  }
  if (richtung !== 0) wende.push(extrem);

  let anstieg: AmStueck | null = null;
  let abfahrt: AmStueck | null = null;
  for (let i = 0; i + 1 < wende.length; i++) {
    const von = wende[i];
    const bis = wende[i + 1];
    const diff = ele[bis] - ele[von];
    const zieht = (k: number) => (diff > 0 ? grad[k] * 100 >= ANSTIEG_PROZENT : grad[k] * 100 <= -ANSTIEG_PROZENT);
    let a = von;
    while (a < bis && !zieht(a)) a++;
    let b = bis;
    while (b > a && !zieht(b)) b--;
    // Nirgends steil genug (ein langer, sanfter Anstieg): dann die ganze Strecke.
    if (b <= a) {
      a = von;
      b = bis;
    }
    const laengeM = (b - a) * rasterM;
    if (laengeM <= 0) continue;
    const stueck: AmStueck = {
      vonM: Math.round(a * rasterM),
      bisM: Math.round(b * rasterM),
      laengeM: Math.round(laengeM),
      hm: Math.round(Math.abs(diff)),
      steigungProzent: Math.round((Math.abs(diff) / laengeM) * 1000) / 10,
    };
    if (diff > 0 && (!anstieg || stueck.hm > anstieg.hm)) anstieg = stueck;
    if (diff < 0 && (!abfahrt || stueck.hm > abfahrt.hm)) abfahrt = stueck;
  }
  return { anstieg, abfahrt };
}

/** Zellen gleicher Klasse zusammenfassen und zu kurze Segmente dem Nachbarn zuschlagen. */
function baueSegmente(klassen: Streckenklasse[], ele: number[], rasterM: number, gesamtM: number): Streckensegment[] {
  if (klassen.length === 0) return [];
  // Lauflaengen bilden
  let laeufe: { klasse: Streckenklasse; von: number; bis: number }[] = [];
  let start = 0;
  for (let k = 1; k <= klassen.length; k++) {
    if (k === klassen.length || klassen[k] !== klassen[start]) {
      laeufe.push({ klasse: klassen[start], von: start, bis: k - 1 });
      start = k;
    }
  }

  // Zu kurze Laeufe verschmelzen: immer den kuerzesten zuerst, damit das
  // Ergebnis nicht von der Reihenfolge abhaengt.
  const laengeVon = (l: { von: number; bis: number }) => (l.bis - l.von + 1) * rasterM;
  let sicherung = 0;
  while (laeufe.length > 1 && sicherung++ < 10_000) {
    let kuerzester = -1;
    for (let k = 0; k < laeufe.length; k++) {
      if (laengeVon(laeufe[k]) >= MIN_SEGMENT_M) continue;
      if (kuerzester < 0 || laengeVon(laeufe[k]) < laengeVon(laeufe[kuerzester])) kuerzester = k;
    }
    if (kuerzester < 0) break;
    const links = kuerzester > 0 ? laeufe[kuerzester - 1] : null;
    const rechts = kuerzester < laeufe.length - 1 ? laeufe[kuerzester + 1] : null;
    // Dem laengeren Nachbarn zuschlagen — der praegt den Abschnitt.
    const zielIstLinks = links && (!rechts || laengeVon(links) >= laengeVon(rechts));
    const ziel = zielIstLinks ? links! : rechts!;
    ziel.von = Math.min(ziel.von, laeufe[kuerzester].von);
    ziel.bis = Math.max(ziel.bis, laeufe[kuerzester].bis);
    laeufe.splice(kuerzester, 1);
    // Nach dem Verschmelzen koennen gleiche Klassen benachbart sein.
    laeufe = laeufe.reduce<typeof laeufe>((acc, l) => {
      const vor = acc[acc.length - 1];
      if (vor && vor.klasse === l.klasse) vor.bis = l.bis;
      else acc.push({ ...l });
      return acc;
    }, []);
  }

  return laeufe.map((l) => {
    const vonM = l.von * rasterM;
    const bisM = Math.min(gesamtM, (l.bis + 1) * rasterM);
    const laengeM = Math.max(rasterM, bisM - vonM);
    const hoehendiffM = ele[l.bis] - ele[l.von];
    return {
      vonM: Math.round(vonM),
      bisM: Math.round(bisM),
      laengeM: Math.round(laengeM),
      hoehendiffM: Math.round(hoehendiffM),
      // Aus den tatsaechlichen Endpunkten neu gerechnet, nicht aus den
      // gemittelten Zellwerten — sonst passt die ausgewiesene Steigung nicht
      // zur ausgewiesenen Hoehendifferenz.
      steigungProzent: Math.round((hoehendiffM / laengeM) * 1000) / 10,
      klasse: l.klasse,
    };
  });
}

function baueStreckenspur(punkte: GpxPunkt[], distanzM: number): Streckenspur {
  const duenn = verdichte(punkte, Math.max(MIN_ABSTAND_M, distanzM / SPUR_PUNKTE));
  const hoehen = duenn.flatMap((p) => (p.ele === null ? [] : [p.ele]));
  return {
    polyline: kodierePolyline(duenn),
    punkte: duenn.length,
    // Ganz oder gar nicht: ein Profil mit Luecken haette Stufen, die es im
    // Gelaende nicht gibt. Ueberall dieselbe Hoehe ist ein Platzhalter des
    // Programms, das die Datei schrieb.
    ...(hoehen.length === duenn.length && new Set(hoehen).size > 1 ? { hoehen: kodiereHoehen(hoehen) } : {}),
  };
}

export function leseStreckenspur(spur: Streckenspur): GpxPunkt[] {
  const hoehen = spur.hoehen ? dekodiereHoehen(spur.hoehen) : [];
  return dekodierePolyline(spur.polyline).map((p, i) => ({ ...p, ele: hoehen[i] ?? null }));
}

/**
 * Baut aus Rohpunkten das Streckenprofil.
 *
 * Ohne verwertbare Hoehen wird KEINE Topografie erfunden: das Profil traegt
 * dann hatHoehen=false, und 13.5 faellt auf das reine Zeitschema aus 13.4
 * zurueck. Das ist der dokumentierte Normalfall, nicht der Fehlerfall.
 */
export function baueStreckenprofil(
  punkte: GpxPunkt[],
  meta: { dateiname: string; quelle: "trkpt" | "rtept"; hinweise?: string[] },
): Streckenprofil | null {
  const raster = resampleNachDistanz(punkte, RASTER_M);
  if (raster.length < 2) return null;

  const distanzM = Math.round(raster[raster.length - 1].km * 1000);
  const hinweise = [...(meta.hinweise ?? [])];
  const basis = {
    version: 1 as const,
    dateiname: meta.dateiname,
    quelle: meta.quelle,
    punkteRoh: punkte.length,
    rasterM: RASTER_M,
    schwelleM: SCHWELLE_M,
    glaettungM: GLAETTUNG_M,
    distanzM,
    erstelltAm: new Date().toISOString(),
    spur: baueStreckenspur(punkte, distanzM),
  };

  const mitHoehe = raster.filter((p) => p.ele !== null).length;
  const abdeckung = mitHoehe / raster.length;
  if (abdeckung < MIN_ABDECKUNG) {
    hinweise.push(
      mitHoehe === 0
        ? "Die Datei enthaelt keine Hoehenangaben."
        : `Nur ${Math.round(abdeckung * 100)} % der Strecke haben Hoehenangaben — zu wenig fuer ein Streckenprofil.`,
    );
    return {
      ...basis,
      hatHoehen: false,
      hmAuf: null,
      hmAb: null,
      hoeheMinM: null,
      hoeheMaxM: null,
      segmente: [],
      essFenster: [],
      kurve: [],
      gedeckeltAnteil: 0,
      unsicher: false,
      hinweise,
    };
  }

  // Restluecken unter 2 % der Strecke linear ueberbruecken. Das ist bewusst die
  // einzige Stelle, an der eine unbekannte Hoehe ersetzt wird: bei unter 2 %
  // kann sie das Segmentbild nicht kippen, waehrend Loecher in der
  // Segmentliste fuer den Athleten deutlich schlechter waeren.
  const ele: number[] = [];
  for (let k = 0; k < raster.length; k++) {
    if (raster[k].ele !== null) {
      ele.push(raster[k].ele!);
      continue;
    }
    let l = k - 1;
    while (l >= 0 && raster[l].ele === null) l--;
    let r = k + 1;
    while (r < raster.length && raster[r].ele === null) r++;
    const links = l >= 0 ? raster[l].ele! : null;
    const rechts = r < raster.length ? raster[r].ele! : null;
    if (links !== null && rechts !== null) ele.push(links + ((rechts - links) * (k - l)) / (r - l));
    else ele.push(links ?? rechts ?? 0);
  }
  if (abdeckung < 1) hinweise.push(`${Math.round((1 - abdeckung) * 100)} % der Strecke ohne eigene Hoehenangabe, ueberbrueckt.`);

  // Median ueber 3 Zellen gegen Einzelspitzen (Median, nicht Mittelwert — ein
  // Mittelwert verteilt den Ausreisser, statt ihn zu entfernen).
  const geglaettet = ele.map((h, k) => (k === 0 || k === ele.length - 1 ? h : median3(ele[k - 1], h, ele[k + 1])));

  const { auf, ab } = hoehenmeter(geglaettet, SCHWELLE_M);
  const { werte: grad, gedeckelt } = steigungen(geglaettet, RASTER_M, GLAETTUNG_M);
  const gedeckeltAnteil = gedeckelt / grad.length;
  const unsicher = gedeckeltAnteil > UNSICHER_AB_ANTEIL;
  if (unsicher) {
    hinweise.push(
      `Das Hoehenprofil ist stark verrauscht (${Math.round(gedeckeltAnteil * 100)} % der Abschnitte mit unplausibler Steigung) — die Abschnittsangaben sind entsprechend unsicher.`,
    );
  }

  const segmente = baueSegmente(grad.map(klassifiziere), geglaettet, RASTER_M, distanzM);
  // Phase 3: aus dem vollen Raster, solange es noch da ist — gespeichert wird
  // nur die reduzierte Kurve.
  const steilheit = steilheitKm(grad, RASTER_M);
  const { anstieg: groessterAnstieg, abfahrt: groessteAbfahrt } = amStueck(geglaettet, grad, RASTER_M, AM_STUECK_UNTERBRUCH_M);

  // Ess-Fenster (13.5): zusammenhaengende Abschnitte, die KEIN Anstieg sind —
  // also flach oder bergab. Genau dieselbe Schwelle wie die Segment-
  // Klassifikation darueber, damit die beiden sich nicht widersprechen koennen.
  //
  // Bewusst NICHT "Steigung <= 0": das waere physiologisch begruendbar (laut
  // Minetti kostet ein Meter zwischen etwa -40 % und 0 % hoechstens so viel wie
  // in der Ebene), zerfranst aber an echten Daten. Eine reale flache Strecke
  // pendelt um die Null, und die Fenster zerfielen in lauter Stuecke unter der
  // Mindestlaenge — im Test blieben von 13 km flachem Gelaende NULL Ess-Fenster
  // uebrig, obwohl 13.5 flache Abschnitte ausdruecklich dazuzaehlt.
  const essFenster: { vonM: number; bisM: number }[] = [];
  let offen: number | null = null;
  for (let k = 0; k <= grad.length; k++) {
    const passt = k < grad.length && grad[k] * 100 < ANSTIEG_PROZENT;
    if (passt && offen === null) offen = k;
    if (!passt && offen !== null) {
      const vonM = offen * RASTER_M;
      const bisM = Math.min(distanzM, k * RASTER_M);
      if (bisM - vonM >= MIN_SEGMENT_M) essFenster.push({ vonM: Math.round(vonM), bisM: Math.round(bisM) });
      offen = null;
    }
  }

  // Anzeigekurve stark reduzieren — das Raster selbst gehoert nicht in die DB.
  const schritt = Math.max(1, Math.ceil(geglaettet.length / 200));
  const kurve = geglaettet
    .map((h, k) => ({ km: Math.round(((k * RASTER_M) / 1000) * 1000) / 1000, ele: Math.round(h * 10) / 10 }))
    .filter((_, k) => k % schritt === 0);

  return {
    ...basis,
    hatHoehen: true,
    hmAuf: auf,
    hmAb: ab,
    hoeheMinM: Math.round(Math.min(...geglaettet)),
    hoeheMaxM: Math.round(Math.max(...geglaettet)),
    segmente,
    essFenster,
    kurve,
    gedeckeltAnteil: Math.round(gedeckeltAnteil * 1000) / 1000,
    unsicher,
    steilheit,
    groessterAnstieg,
    groessteAbfahrt,
    hinweise,
  };
}
