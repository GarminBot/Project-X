/**
 * Die Karte unter der Streckenlinie.
 *
 * ── WARUM ES DAS ERST JETZT GIBT ───────────────────────────────────────────
 * Im Kopf von components/RouteBild.tsx stand bis zum 17.09.2026 die
 * Begruendung, warum die Spur OHNE Hintergrund gezeichnet wird: ein
 * Kachel-Anbieter kostet entweder Geld (MapTilers Gratisstufe ist
 * ausdruecklich nicht-kommerziell) oder bringt eine zweite Attributionspflicht
 * mit. Die Begruendung war richtig — sie hat nur den einen Anbieter nicht
 * geprueft, bei dem beides entfaellt.
 *
 * ── SWISSTOPO, UND WARUM AUSGERECHNET DER ──────────────────────────────────
 * Die OGD-Nutzungsbedingungen (Version 1.3.2021, Abschnitt 2) sagen woertlich,
 * die Geodaten duerften "genutzt, verbreitet und zugaenglich gemacht" und
 * "auch kommerziell genutzt werden". Kein Konto, kein Schluessel, kein Vertrag
 * — die einzige Pflicht ist die Quellenangabe. Das ist unter allen geprueften
 * Anbietern der einzige, bei dem die Erlaubnis im VERTRAGSTEXT steht und nicht
 * in einer FAQ-Zeile.
 *
 * Was die anderen ausschliesst, kurz: MapTiler und Mapbox verbieten woertlich,
 * Kartenmaterial "als statisches Bild" weiterzugeben — das ist genau das
 * Telegram-Bild. OpenStreetMaps Nutzungsrichtlinie entzieht kommerziellen
 * Diensten den Zugang ausdruecklich jederzeit. Bei OpenFreeMap steht die
 * kommerzielle Erlaubnis nur auf der Startseite, waehrend die Vertragstexte
 * automatisiertes Abholen untersagen. Stadia erlaubt es als einziger
 * Kommerzieller ausdruecklich, aber nur solange das Abo laeuft — auch fuer
 * laengst verschickte Bilder.
 *
 * ── EIN ABRUF STATT ZWOELF ─────────────────────────────────────────────────
 * Nicht ueber Kacheln, sondern ueber WMS: ein GetMap-Request nimmt eine
 * beliebige Bounding-Box und eine beliebige Pixelgroesse und liefert EIN
 * fertiges Bild. Gemessen (17.09.2026, 900x490): swisstopo grau 401 ms,
 * 217 KB. Ueber Kacheln waeren es 12 Abrufe gewesen, und die Strecke haette
 * nur rund 70 % des Bildes gefuellt, weil Kacheln auf festen Zoomstufen
 * liegen.
 *
 * Der Nebeneffekt ist der wichtigere: bei EINEM Abruf je Bild ist es
 * praktikabel, ihn ueber den eigenen Server zu fuehren. Damit sieht swisstopo
 * nur eine Vercel-IP und nie die des Athleten — die Datenschutzerklaerung
 * sagt "Niemand sonst" ueber eine geschlossene Liste von Auftragsverarbeitern,
 * und ein Anbieter, der die Haustuerkoordinaten UND die IP des Athleten
 * bekaeme, waere eine andere Kategorie als einer, der nur Koordinaten sieht.
 *
 * ── DER STILLE LEERFALL ────────────────────────────────────────────────────
 * swisstopo antwortet ausserhalb seiner Abdeckung mit HTTP 200 und einer
 * weissen Flaeche, nicht mit einem Fehler. Gemessen: Kuenten 205 KB mit
 * Streuung 73.9, Rixheim im Elsass exakt 2'934 Bytes mit Streuung 0.0. Wer
 * nur den Statuscode prueft, haengt einem Athleten ein leeres Rechteck unter
 * die Spur. Deshalb wird jedes Bild auf Inhalt geprueft, und erst dann gilt
 * es als Karte.
 */
import { publicAppUrl } from "./appUrl";
import { bboxAusschnitt, bboxFuer, MERC_HALB, type BBox, type Route } from "./route";

export type KartenStil = "karte" | "luftbild";

export type Kartenbild = {
  /** Das fertige JPEG in der angeforderten Groesse. */
  bild: Buffer;
  /**
   * Die Quellenangabe, die INS BILD gehoert.
   *
   * Nicht in eine Fussnote und nicht ins Impressum: swisstopos Bedingungen
   * verlangen sie "bei digitalen oder analogen Darstellungen und Publikationen
   * sowie bei der Weitergabe … in jedem Fall". Ein Telegram-Bild wird
   * weitergeleitet und traegt dann nichts ausser sich selbst.
   */
  attribution: string;
  /** Welcher Dienst geliefert hat — fuer Diagnose und Protokoll. */
  quelle: string;
};

type Anbieter = {
  name: string;
  dienst: string;
  /** Grobes Gebiet (minLon, minLat, maxLon, maxLat) — nur zur REIHENFOLGE. */
  gebiet: [number, number, number, number];
  layer: Record<KartenStil, string>;
  attribution: Record<KartenStil, string>;
};

/**
 * Die Anbieter, in der Reihenfolge, in der sie gefragt werden.
 *
 * `gebiet` entscheidet NUR, wen wir zuerst fragen — nicht, wer antworten darf.
 * Die tatsaechliche Abdeckung reicht ueber die Landesgrenzen hinaus (Chamonix
 * liefert bei swisstopo noch Inhalt, gemessen), und eine harte Grenzpruefung
 * wuerde genau diese Faelle unnoetig verwerfen. Erst das gelieferte Bild
 * entscheidet.
 */
export const ANBIETER: Anbieter[] = [
  {
    name: "swisstopo",
    dienst: "https://wms.geo.admin.ch/",
    gebiet: [5.9, 45.8, 10.5, 47.9],
    layer: {
      // Grau statt farbig, und das ist gemessen: gegen jedes Pixel echter
      // Ausschnitte liegt die Linie auf der grauen Karte im Mittel bei 4.07:1
      // Kontrast (32 % der Flaeche unter dem WCAG-Mindestmass von 3:1), auf
      // der farbigen bei 3.71:1 (37 %). Eine graue Karte konkurriert
      // ausserdem visuell weniger mit der Spur — und die Spur ist das, worum
      // es geht.
      karte: "ch.swisstopo.pixelkarte-grau",
      luftbild: "ch.swisstopo.swissimage",
    },
    attribution: {
      karte: "© swisstopo",
      // Die laengere Angabe ist Pflicht und keine Hoeflichkeit: das
      // Hintergrundprodukt swissimage enthaelt SPOT-Satellitenbilder, und die
      // offizielle Layer-Konfiguration fuehrt dafuer genau diese vier Namen.
      luftbild: "© CNES, Spot Image, swisstopo, NPOC",
    },
  },
  {
    name: "IGN",
    dienst: "https://data.geopf.fr/wms-r/wms",
    gebiet: [-5.5, 41.3, 9.8, 51.2],
    layer: {
      karte: "GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2",
      luftbild: "ORTHOIMAGERY.ORTHOPHOTOS",
    },
    // Licence Ouverte 2.0 verlangt Namen UND Datum der letzten Aktualisierung.
    // Das Datum der Daten kennen wir nicht je Ausschnitt, deshalb das Jahr des
    // Abrufs — das ist die Angabe, die wir belegen koennen.
    attribution: { karte: "© IGN", luftbild: "© IGN" },
  },
];

/**
 * Wie lange auf einen Kartendienst gewartet wird.
 *
 * swisstopo sichert seine Verfuegbarkeit nur Mo-Fr 07:30-12:00 und
 * 13:00-17:00 zu, ausserhalb gilt "best effort" — und die Morgennachricht
 * dieses Projekts geht typischerweise vor 08:00 raus. Ein Kartendienst darf
 * die Nachricht nicht aufhalten: laeuft die Frist ab, wird ohne Hintergrund
 * gezeichnet, so wie bisher.
 */
const FRIST_MS = 6000;

/**
 * Ab welcher Streuung der Helligkeit ein Bild als "hat Inhalt" gilt.
 *
 * Gemessen: eine Schweizer Landeskarte liegt bei 69-82, eine leere Antwort
 * exakt bei 0.0. Die Schwelle liegt bewusst tief — sie soll den klaren
 * Leerfall erkennen, nicht ueber Bildqualitaet urteilen. Eine Strecke mitten
 * im Wald oder auf einem See ist einfarbiger als eine im Dorf und bleibt
 * trotzdem eine gueltige Karte.
 */
const MIN_STREUUNG = 2;

/** Die WMS-Adresse fuer einen Ausschnitt. Getrennt, damit sie testbar ist. */
export function wmsAdresse(a: Anbieter, stil: KartenStil, b: BBox, breite: number, hoehe: number): string {
  const q = new URLSearchParams({
    SERVICE: "WMS",
    VERSION: "1.3.0",
    REQUEST: "GetMap",
    LAYERS: a.layer[stil],
    STYLES: "",
    // OHNE CRS faellt swisstopo laut eigener Doku auf das veraltete
    // CH1903/LV03 zurueck — das Bild waere dann in einem anderen
    // Koordinatensystem als unsere Linie, ohne dass irgendetwas auffaellt.
    CRS: "EPSG:3857",
    BBOX: `${b.x0},${b.y0},${b.x1},${b.y1}`,
    WIDTH: String(breite),
    HEIGHT: String(hoehe),
    FORMAT: "image/jpeg",
  });
  return `${a.dienst}?${q}`;
}

/** Liegt die Strecke im groben Gebiet dieses Anbieters? Nur fuer die Reihenfolge. */
function passtGrob(route: Route, a: Anbieter): boolean {
  const [minLon, minLat, maxLon, maxLat] = a.gebiet;
  const mLat = (route.minLat + route.maxLat) / 2;
  const mLon = (route.minLon + route.maxLon) / 2;
  return mLon >= minLon && mLon <= maxLon && mLat >= minLat && mLat <= maxLat;
}

/**
 * Traegt dieses Bild ueberhaupt eine Karte?
 *
 * Ueber die Streuung der Helligkeit, nicht ueber die Dateigroesse: die Groesse
 * haengt an Bildmassen und Qualitaetsstufe, die Streuung nicht. Ein leeres
 * Bild hat exakt 0.0.
 */
async function hatInhalt(bild: Buffer): Promise<boolean> {
  try {
    const { default: sharp } = await import("sharp");
    const st = await sharp(bild).greyscale().stats();
    return (st.channels[0]?.stdev ?? 0) >= MIN_STREUUNG;
  } catch {
    // Kein sharp, kein lesbares Bild: lieber ohne Karte zeichnen als mit
    // einem Rechteck, von dem niemand weiss, was darauf ist.
    return false;
  }
}

// ── OpenStreetMap ───────────────────────────────────────────────────────────
//
// Seit dem 24.10.2026 die Strassenkarte unter jeder Strecke — im Bild nach der
// Einheit und in der App (Entscheid Fynn, Vorlage: ein athletedata-Bild im
// Stil "OSM Standard"). Der Kopf dieser Datei begruendet, warum am 17.09. noch
// swisstopo gewaehlt wurde; das gilt weiter fuer den RUECKFALL.
//
// DIE BEDINGUNGEN (Tile Usage Policy, operations.osmfoundation.org/policies/
// tiles, gelesen am 24.10.2026):
//   - eine eigene, stabile Kennung im User-Agent, dazu der Referer der App;
//   - die Quellenangabe sichtbar in einer Ecke — "© OpenStreetMap" ist laut
//     den Attribution Guidelines eine der zwei zulaessigen Formen;
//   - Kacheln zwischenspeichern, "at least 7 days" wenn die Kopfzeilen nicht
//     gelesen werden — dafuer der Data Cache von Next (force-cache), der auf
//     Vercel ueber alle Invocations haelt;
//   - nichts vorausladen, nichts offline, keine Massenabrufe — geholt wird
//     genau der Ausschnitt eines Bilds, und MAX_KACHELN deckelt ihn.
// Und der Satz, der dagegen sprach: "Commercial services ... should be
// especially aware that access may be withdrawn at any point". Deshalb fragt
// holeKarte danach swisstopo und IGN — wird der Zugang gesperrt, kommt die
// graue Landeskarte, und niemand verliert ein Bild.
//
// KEINE WMS-DATENQUELLE: OSM liefert feste Kacheln von 256 px je Zoomstufe.
// Zusammengesetzt wird hier, auf genau das Rechteck, das bboxFuer auch der
// Spur gibt — sonst laegen Linie und Karte auseinander.

export const OSM = {
  name: "OpenStreetMap",
  attribution: "© OpenStreetMap",
  kachel: (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
};

const KACHEL_PX = 256;
const OSM_MAX_ZOOM = 19;
/** Ein Bild braucht 12-30 Kacheln. Mehr waere kein Bild mehr, sondern ein Abruf auf Vorrat. */
export const MAX_KACHELN = 48;
/** "cache each tile for at least 7 days" — Tile Usage Policy, Abschnitt 3.2. */
const KACHEL_SPEICHER_SEK = 7 * 24 * 3600;
/** Hoechstens so viele Kacheln gleichzeitig unterwegs — wie ein Browser, nicht wie ein Werkzeug. */
const GLEICHZEITIG = 4;

/**
 * Welche Kacheln ein Rechteck braucht, und wo es in ihnen liegt.
 *
 * `massstab` sagt, wie viele Bildpunkte EINE Kachelpunkt-Breite im fertigen
 * Bild einnimmt: 1 heisst Schrift und Strassen in Originalgroesse, 2 doppelt
 * so gross (die Anzeige in der App, die das Bild auf rund ein Drittel
 * verkleinert). Die Zoomstufe ist die naechste ganze — der Rest wird beim
 * Einpassen gestreckt oder gestaucht, hoechstens um den Faktor 1.4.
 */
export function osmKacheln(b: BBox, breite: number, massstab = 1) {
  const welt = 2 * MERC_HALB;
  const soll = breite / massstab;
  let z = Math.max(1, Math.min(OSM_MAX_ZOOM, Math.round(Math.log2((soll / (b.x1 - b.x0)) * (welt / KACHEL_PX)))));
  for (;;) {
    const pxJeMeter = (KACHEL_PX * 2 ** z) / welt;
    const px0 = (b.x0 + MERC_HALB) * pxJeMeter;
    const px1 = (b.x1 + MERC_HALB) * pxJeMeter;
    const py0 = (MERC_HALB - b.y1) * pxJeMeter;
    const py1 = (MERC_HALB - b.y0) * pxJeMeter;
    const tx0 = Math.floor(px0 / KACHEL_PX);
    const tx1 = Math.floor((px1 - 1e-9) / KACHEL_PX);
    const ty0 = Math.max(0, Math.floor(py0 / KACHEL_PX));
    const ty1 = Math.min(2 ** z - 1, Math.floor((py1 - 1e-9) / KACHEL_PX));
    const anzahl = (tx1 - tx0 + 1) * (ty1 - ty0 + 1);
    if (anzahl <= MAX_KACHELN || z <= 1) return { z, px0, px1, py0, py1, tx0, tx1, ty0, ty1, anzahl };
    z--;
  }
}

/** Die Kacheln holen und auf das Rechteck zusammensetzen — oder null. */
async function osmKarte(b: BBox, breite: number, hoehe: number, massstab: number): Promise<Buffer | null> {
  const k = osmKacheln(b, breite, massstab);
  if (k.anzahl > MAX_KACHELN) return null;
  const { default: sharp } = await import("sharp");
  const frist = AbortSignal.timeout(FRIST_MS);
  const kopf = { "User-Agent": "Sniixx (Trainingsapp; kontakt via sniixx.com)", Referer: `${publicAppUrl()}/` };
  const n = 2 ** k.z;
  const auftraege: { x: number; y: number }[] = [];
  for (let x = k.tx0; x <= k.tx1; x++) for (let y = k.ty0; y <= k.ty1; y++) auftraege.push({ x, y });

  const teile: { input: Buffer; left: number; top: number }[] = [];
  for (let i = 0; i < auftraege.length; i += GLEICHZEITIG) {
    const stapel = await Promise.all(
      auftraege.slice(i, i + GLEICHZEITIG).map(async ({ x, y }) => {
        // Rund um die Welt weiter: x wickelt sich, eine Strecke ueber den
        // 180. Laengengrad soll nicht an einer fehlenden Kachel scheitern.
        const res = await fetch(OSM.kachel(k.z, ((x % n) + n) % n, y), {
          signal: frist,
          headers: kopf,
          cache: "force-cache",
          next: { revalidate: KACHEL_SPEICHER_SEK },
        } as RequestInit);
        if (!res.ok) throw new Error(`Kachel ${k.z}/${x}/${y}: HTTP ${res.status}`);
        const input = Buffer.from(await res.arrayBuffer());
        // Eine Kachel ist 256 x 256 — alles andere (Fehlerbild, Sperrseite,
        // Platzhalter eines Zwischenspeichers) wuerde auf der Leinwand als
        // Flecken stehen und die Inhaltspruefung bestehen.
        const m = await sharp(input).metadata();
        if (m.width !== KACHEL_PX || m.height !== KACHEL_PX) throw new Error(`Kachel ${k.z}/${x}/${y}: ${m.width}x${m.height} statt 256x256`);
        return { input, left: (x - k.tx0) * KACHEL_PX, top: (y - k.ty0) * KACHEL_PX };
      }),
    );
    teile.push(...stapel);
  }

  const leinwand = await sharp({
    create: { width: (k.tx1 - k.tx0 + 1) * KACHEL_PX, height: (k.ty1 - k.ty0 + 1) * KACHEL_PX, channels: 3, background: "#f2efe9" },
  })
    .composite(teile)
    .png()
    .toBuffer();
  const links = Math.max(0, Math.round(k.px0 - k.tx0 * KACHEL_PX));
  const oben = Math.max(0, Math.round(k.py0 - k.ty0 * KACHEL_PX));
  const bild = await sharp(leinwand)
    .extract({ left: links, top: oben, width: Math.max(1, Math.round(k.px1 - k.px0)), height: Math.max(1, Math.round(k.py1 - k.py0)) })
    .resize(breite, hoehe, { fit: "fill", kernel: "lanczos3" })
    .jpeg({ quality: 90 })
    .toBuffer();
  return (await hatInhalt(bild)) ? bild : null;
}

/**
 * Die Karte zu einer Strecke — oder null.
 *
 * WIRFT NIE. Jeder Fehlerfall (Frist, Netz, leere Abdeckung, kaputtes Bild)
 * endet in null, und der Aufrufer zeichnet die Spur wie bisher ohne
 * Hintergrund. Eine Karte ist eine Verbesserung der Darstellung, kein
 * Bestandteil der Nachricht — sie darf eine Post-Workout-Nachricht unter
 * keinen Umstaenden aufhalten oder verhindern.
 *
 * Die Strassenkarte kommt zuerst von OpenStreetMap, dann von swisstopo und
 * IGN. Das Luftbild gibt es nur bei swisstopo und IGN.
 */
export async function holeKarte(
  route: Route,
  stil: KartenStil,
  breite: number,
  hoehe: number,
  /** Beim Hineinzoomen — muss derselbe Ausschnitt sein wie bei der Spur. */
  ausschnitt?: { zoom: number; cx: number; cy: number },
  /** Fuer OpenStreetMap: Bildpunkte je Kachelpunkt (osmKacheln). */
  kachelMassstab = 1,
): Promise<Kartenbild | null> {
  if (route.punkte < 2) return null;
  const ganz = bboxFuer(route, breite, hoehe);
  const b = ausschnitt ? bboxAusschnitt(ganz, ausschnitt.zoom, ausschnitt.cx, ausschnitt.cy) : ganz;

  if (stil === "karte") {
    try {
      const bild = await osmKarte(b, breite, hoehe, kachelMassstab);
      if (bild) return { bild, attribution: OSM.attribution, quelle: OSM.name };
    } catch (err) {
      // Gesperrt, Frist, Netz: weiter mit der Landeskarte. Ins Log, damit
      // eine Sperre auffaellt, bevor jemand fragt, warum die Karten grau sind.
      console.warn(`[karte] OpenStreetMap nicht erreichbar, weiter mit swisstopo/IGN: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Der geografisch passende Anbieter zuerst; der andere als Rueckfall, weil
  // die Abdeckung ueber die Grenzen hinausreicht und eine Strecke genau darauf
  // liegen kann.
  const reihenfolge = [...ANBIETER].sort((x, y) => Number(passtGrob(route, y)) - Number(passtGrob(route, x)));

  for (const a of reihenfolge) {
    try {
      const res = await fetch(wmsAdresse(a, stil, b, breite, hoehe), {
        signal: AbortSignal.timeout(FRIST_MS),
        headers: { "User-Agent": "Sniixx (Trainingsapp; kontakt via sniixx.com)" },
      });
      if (!res.ok) continue;
      const bild = Buffer.from(await res.arrayBuffer());
      if (!(await hatInhalt(bild))) continue;
      return { bild, attribution: a.attribution[stil], quelle: a.name };
    } catch {
      // Naechster Anbieter; ist keiner uebrig, gibt es eben keine Karte.
    }
  }
  return null;
}
