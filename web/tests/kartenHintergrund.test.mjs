// Die Karte unter der Streckenlinie.
//
// ── WAS HIER SCHIEFGEHEN KANN, OHNE DASS ES AUFFAELLT ──────────────────────
// Drei Fehlerarten, die alle still sind:
//
//   1. DAS SEITENVERHAELTNIS. Ein WMS streckt jede Bounding-Box klaglos auf
//      die angeforderte Pixelgroesse. Passt es nicht, ist die Karte verzerrt
//      UND die Linie sitzt daneben — HTTP 200, kein Fehler, nur ein falsches
//      Bild.
//   2. DIE ABDECKUNG. swisstopo antwortet ausserhalb der Schweiz mit HTTP 200
//      und einer weissen Flaeche. Gemessen: Kuenten 205 KB / Streuung 73.9,
//      Rixheim im Elsass 2'934 Bytes / Streuung 0.0.
//   3. DIE QUELLENANGABE. Text in einem SVG braucht beim Rastern eine
//      installierte Schrift. Fehlt sie, rendert librsvg nichts — lautlos. Bei
//      einer Bildunterschrift waere das ein Schoenheitsfehler, bei einer
//      Lizenzbedingung eine Verletzung, die niemand bemerkt.
//
// Dazu die Regel, die ueber allem steht: eine Karte ist eine Verbesserung der
// Darstellung, kein Bestandteil der Nachricht. KEIN Fehlerfall darf eine
// Post-Workout-Nachricht aufhalten oder verhindern.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { baueRoute, bboxFuer, punktImBild, zeichneAufKarte, mercX, mercY, leereRoute } = await import("../lib/route.ts");
const { wmsAdresse, holeKarte } = await import("../lib/kartenHintergrund.ts");

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

// Eine Runde bei Kuenten AG, rund 1.2 km — klein genug zum Nachrechnen.
const PUNKTE = Array.from({ length: 12 }, (_, i) => ({ lat: 47.42 + i * 0.0009, lon: 8.28 + i * 0.0004 }));
const CH = baueRoute(PUNKTE, "garmin");
// Rixheim im Elsass — 20 km von Basel, also INNERHALB von swisstopos grobem
// Gebiet, aber ausserhalb seiner Abdeckung: gemessen 2'934 Bytes, Streuung 0.0.
// Genau der Fall, fuer den es den Rueckfall gibt.
const FR = baueRoute(
  Array.from({ length: 12 }, (_, i) => ({ lat: 47.75 + i * 0.0009, lon: 7.4 + i * 0.0004 })),
  "strava",
);
// Lyon — weit weg von jeder Schweizer Grenze, damit die REIHENFOLGE pruefbar
// wird. Bei einer grenznahen Strecke passen beide Gebiete, und dann ist
// swisstopo-zuerst richtig, nicht falsch.
const FR_TIEF = baueRoute(
  Array.from({ length: 12 }, (_, i) => ({ lat: 45.76 + i * 0.0009, lon: 4.84 + i * 0.0004 })),
  "strava",
);

// ── 1. Das Seitenverhaeltnis ───────────────────────────────────────────────

test("bboxFuer weitet auf das Bildformat auf, statt zuzuschneiden", async (t) => {
  await t.test("das Verhaeltnis der Box entspricht dem des Bildes", () => {
    for (const [b, h] of [
      [900, 490],
      [600, 340],
      [400, 400],
      [1200, 300],
    ]) {
      const box = bboxFuer(CH, b, h);
      const ist = (box.x1 - box.x0) / (box.y1 - box.y0);
      assert.ok(
        Math.abs(ist / (b / h) - 1) < 1e-9,
        `${b}x${h}: Box-Verhaeltnis ${ist.toFixed(4)} statt ${(b / h).toFixed(4)} — die Karte waere verzerrt`,
      );
    }
  });

  await t.test("die ganze Strecke bleibt drin — aufgeweitet, nie zugeschnitten", () => {
    for (const [b, h] of [
      [900, 490],
      [300, 900],
    ]) {
      const box = bboxFuer(CH, b, h);
      assert.ok(box.x0 <= mercX(CH.minLon) && box.x1 >= mercX(CH.maxLon), "Laenge abgeschnitten");
      assert.ok(box.y0 <= mercY(CH.minLat) && box.y1 >= mercY(CH.maxLat), "Breite abgeschnitten");
    }
  });

  await t.test("eine Strecke ohne Ausdehnung ergibt keine Box der Groesse null", () => {
    // Kaputtes GPS: alle Punkte am selben Ort. Ohne Mindestausdehnung waere
    // der Massstab unendlich und jede Koordinate NaN.
    const stand = baueRoute([{ lat: 47.42, lon: 8.28 }, { lat: 47.42, lon: 8.28 }], "garmin");
    const box = bboxFuer(stand, 900, 490);
    assert.ok(box.x1 - box.x0 > 0 && box.y1 - box.y0 > 0);
    const p = punktImBild({ lat: 47.42, lon: 8.28 }, box, 900, 490);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), "NaN statt Koordinate");
  });
});

test("die Linie sitzt dort, wo die Karte sie zeigt", async (t) => {
  await t.test("die Mitte der Box ist die Mitte des Bildes", () => {
    const b = bboxFuer(CH, 900, 490);
    const mLat = (CH.minLat + CH.maxLat) / 2;
    const mLon = (CH.minLon + CH.maxLon) / 2;
    const p = punktImBild({ lat: mLat, lon: mLon }, b, 900, 490);
    // Mercator ist in y nicht linear zur Breite; die Mitte der BOX ist nicht
    // exakt die Mitte der Breitengrade. Bei dieser Ausdehnung liegt der
    // Unterschied weit unter einem Pixel.
    assert.ok(Math.abs(p.x - 450) < 1, `x=${p.x.toFixed(2)} statt 450`);
    assert.ok(Math.abs(p.y - 245) < 1, `y=${p.y.toFixed(2)} statt 245`);
  });

  await t.test("alle Punkte liegen im Bild, mit Rand", () => {
    const z = zeichneAufKarte(CH, 900, 490);
    const zahlen = z.pfad.match(/[\d.]+/g).map(Number);
    for (let i = 0; i < zahlen.length; i += 2) {
      assert.ok(zahlen[i] > 0 && zahlen[i] < 900, `x ausserhalb: ${zahlen[i]}`);
      assert.ok(zahlen[i + 1] > 0 && zahlen[i + 1] < 490, `y ausserhalb: ${zahlen[i + 1]}`);
    }
    assert.ok(z.pfad.startsWith("M"), "kein gueltiger Pfad");
  });

  await t.test("eine Route ohne Spur ergibt keinen Pfad", () => {
    assert.equal(zeichneAufKarte(leereRoute("garmin"), 900, 490).pfad, "");
  });
});

// ── 2. Die Adresse ─────────────────────────────────────────────────────────

test("die WMS-Adresse traegt, was sie tragen muss", async (t) => {
  const anbieter = {
    name: "T",
    dienst: "https://beispiel.test/wms",
    gebiet: [0, 0, 20, 60],
    layer: { karte: "test.karte", luftbild: "test.luft" },
    attribution: { karte: "© T", luftbild: "© T" },
  };
  const b = bboxFuer(CH, 900, 490);

  await t.test("CRS ist gesetzt — ohne faellt swisstopo auf LV03 zurueck", () => {
    const u = new URL(wmsAdresse(anbieter, "karte", b, 900, 490));
    assert.equal(u.searchParams.get("CRS"), "EPSG:3857");
    assert.equal(u.searchParams.get("REQUEST"), "GetMap");
    assert.equal(u.searchParams.get("LAYERS"), "test.karte");
    assert.equal(u.searchParams.get("WIDTH"), "900");
    assert.equal(u.searchParams.get("HEIGHT"), "490");
  });

  await t.test("die Bounding-Box steht in der Reihenfolge, die der Dienst erwartet", () => {
    const u = new URL(wmsAdresse(anbieter, "karte", b, 900, 490));
    const [x0, y0, x1, y1] = u.searchParams.get("BBOX").split(",").map(Number);
    assert.ok(x0 < x1 && y0 < y1, "BBOX nicht aufsteigend");
    assert.ok(Math.abs(x0 - b.x0) < 1e-6 && Math.abs(y1 - b.y1) < 1e-6);
  });

  await t.test("der Stil waehlt den Layer", () => {
    assert.match(wmsAdresse(anbieter, "luftbild", b, 900, 490), /LAYERS=test\.luft/);
  });
});

// ── 3. Der stille Leerfall und die Fehlerpfade ─────────────────────────────

/** Ersetzt fetch und protokolliert, wer gefragt wurde. */
async function mitFetch(antwort, fn) {
  const echt = globalThis.fetch;
  const gefragt = [];
  globalThis.fetch = async (u) => {
    gefragt.push(String(u));
    const a = typeof antwort === "function" ? antwort(String(u)) : antwort;
    if (a instanceof Error) throw a;
    return a;
  };
  try {
    return { ergebnis: await fn(), gefragt };
  } finally {
    globalThis.fetch = echt;
  }
}

/** Ein einfarbiges JPEG — genau das, was swisstopo ausserhalb der Abdeckung liefert. */
async function leeresBild(breite = 60, hoehe = 40) {
  const { default: sharp } = await import("sharp");
  return sharp({ create: { width: breite, height: hoehe, channels: 3, background: "#ffffff" } })
    .jpeg()
    .toBuffer();
}

/** Ein Bild mit Inhalt. */
async function buntesBild(breite = 60, hoehe = 40) {
  const { default: sharp } = await import("sharp");
  const roh = Buffer.alloc(breite * hoehe * 3);
  for (let i = 0; i < roh.length; i++) roh[i] = (i * 37) % 256;
  return sharp(roh, { raw: { width: breite, height: hoehe, channels: 3 } }).jpeg().toBuffer();
}

test("der stille Leerfall wird erkannt", async (t) => {
  await t.test("ein einfarbiges Bild gilt NICHT als Karte", async () => {
    const leer = await leeresBild();
    const { ergebnis } = await mitFetch(
      () => new Response(leer, { status: 200, headers: { "content-type": "image/jpeg" } }),
      () => holeKarte(FR, "karte", 60, 40),
    );
    assert.equal(ergebnis, null, "eine weisse Flaeche waere als Karte durchgegangen");
  });

  await t.test("ein Bild mit Inhalt schon — samt Quellenangabe und Quelle: die Strassenkarte kommt von OpenStreetMap", async () => {
    const kachel = await buntesBild(256, 256);
    const { ergebnis, gefragt } = await mitFetch(
      () => new Response(kachel, { status: 200, headers: { "content-type": "image/png" } }),
      () => holeKarte(CH, "karte", 60, 40),
    );
    assert.ok(ergebnis, "kein Kartenbild");
    assert.equal(ergebnis.quelle, "OpenStreetMap", "die Strassenkarte kommt seit dem 24.10.2026 zuerst von OpenStreetMap");
    assert.equal(ergebnis.attribution, "© OpenStreetMap");
    assert.ok(gefragt.length >= 1 && gefragt.every((u) => u.startsWith("https://tile.openstreetmap.org/")), "bei Erfolg darf kein zweiter Dienst gefragt werden");
  });

  await t.test("sperrt OpenStreetMap, kommt fuer eine Schweizer Strecke swisstopo", async () => {
    // "Commercial services ... access may be withdrawn at any point" — genau
    // dafuer der Rueckfall. Niemand verliert ein Bild, es wird nur grau.
    const bunt = await buntesBild();
    const { ergebnis } = await mitFetch(
      (u) => (u.includes("tile.openstreetmap.org") ? new Response("gesperrt", { status: 403 }) : new Response(bunt, { status: 200, headers: { "content-type": "image/jpeg" } })),
      () => holeKarte(CH, "karte", 60, 40),
    );
    assert.ok(ergebnis, "kein Rueckfall auf swisstopo");
    assert.equal(ergebnis.quelle, "swisstopo", "fuer eine Schweizer Strecke muss danach swisstopo gefragt werden");
    assert.equal(ergebnis.attribution, "© swisstopo");
  });

  await t.test("das Luftbild traegt die laengere Pflichtangabe — und fragt OpenStreetMap nie", async () => {
    const bunt = await buntesBild();
    const { ergebnis, gefragt } = await mitFetch(
      () => new Response(bunt, { status: 200, headers: { "content-type": "image/jpeg" } }),
      () => holeKarte(CH, "luftbild", 60, 40),
    );
    // swissimage enthaelt SPOT-Satellitenbilder; die offizielle
    // Layer-Konfiguration verlangt genau diese vier Namen.
    assert.equal(ergebnis.attribution, "© CNES, Spot Image, swisstopo, NPOC");
    assert.ok(!gefragt.some((u) => u.includes("openstreetmap")), "OpenStreetMap hat kein Luftbild");
  });

  await t.test("liefert der erste Anbieter nichts, wird der zweite gefragt", async () => {
    const leer = await leeresBild();
    const bunt = await buntesBild();
    const { ergebnis, gefragt } = await mitFetch(
      (u) =>
        u.includes("tile.openstreetmap.org")
          ? new Response("", { status: 503 })
          : new Response(u.includes("geo.admin.ch") ? leer : bunt, { status: 200, headers: { "content-type": "image/jpeg" } }),
      () => holeKarte(FR, "karte", 60, 40),
    );
    assert.ok(ergebnis, "kein Rueckfall auf den zweiten Anbieter");
    assert.equal(ergebnis.quelle, "IGN");
    assert.ok(gefragt.length >= 1);
  });

  await t.test("fuer eine Strecke tief in Frankreich wird IGN ZUERST gefragt", async () => {
    const bunt = await buntesBild();
    const { gefragt } = await mitFetch(
      (u) => (u.includes("tile.openstreetmap.org") ? new Response("", { status: 503 }) : new Response(bunt, { status: 200, headers: { "content-type": "image/jpeg" } })),
      () => holeKarte(FR_TIEF, "karte", 60, 40),
    );
    const wms = gefragt.filter((u) => !u.includes("tile.openstreetmap.org"));
    assert.match(wms[0], /geopf\.fr/, "der geografisch passende Anbieter gehoert an die erste Stelle");
    assert.equal(wms.length, 1, "bei Erfolg darf kein zweiter Dienst gefragt werden");
  });
});

test("OpenStreetMap: die Kacheln, der Ausschnitt und die Bedingungen der Nutzungsregeln", async (t) => {
  const { osmKacheln, MAX_KACHELN } = await import("../lib/kartenHintergrund.ts");
  const { default: sharp } = await import("sharp");
  /** Eine einfarbige Kachel — so laesst sich im fertigen Bild ablesen, welche wo liegt. */
  const kachel = (farbe) => sharp({ create: { width: 256, height: 256, channels: 3, background: farbe } }).png().toBuffer();
  const ROT = await kachel("#ff0000");
  const BLAU = await kachel("#0000ff");

  await t.test("die Zoomstufe passt zur Bildbreite — doppelter Massstab ist eine Stufe tiefer", () => {
    const box = bboxFuer(CH, 960, 560);
    const eins = osmKacheln(box, 960, 1);
    const zwei = osmKacheln(box, 960, 2);
    assert.equal(zwei.z, eins.z - 1, "Massstab 2 heisst Schrift doppelt so gross, also eine Zoomstufe tiefer");
    const faktor = 960 / (eins.px1 - eins.px0);
    assert.ok(faktor > 0.7 && faktor < 1.42, `die Kacheln werden um ${faktor.toFixed(2)} gestreckt — mehr als eine halbe Zoomstufe daneben`);
    assert.ok(eins.anzahl <= MAX_KACHELN);
  });

  await t.test("nie mehr als MAX_KACHELN fuer ein Bild — lieber eine Stufe groeber", () => {
    const k = osmKacheln(bboxFuer(CH, 20000, 12000), 20000, 1);
    assert.ok(k.anzahl <= MAX_KACHELN, `${k.anzahl} Kacheln fuer ein Bild waeren ein Abruf auf Vorrat`);
  });

  await t.test("Kennung, Referer und Zwischenspeicher fuer 7 Tage gehen mit jeder Kachel", async () => {
    const echt = globalThis.fetch;
    const anfragen = [];
    globalThis.fetch = async (u, init) => {
      anfragen.push({ u: String(u), init });
      return new Response(ROT, { status: 200, headers: { "content-type": "image/png" } });
    };
    try {
      await holeKarte(CH, "karte", 300, 200);
    } finally {
      globalThis.fetch = echt;
    }
    const osm = anfragen.filter((a) => a.u.startsWith("https://tile.openstreetmap.org/"));
    assert.ok(osm.length >= 1);
    for (const { u, init } of osm) {
      assert.match(u, /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/, "in der Adresse steht nur die Kachel, nie eine Koordinate der Strecke");
      assert.match(init.headers["User-Agent"], /^Sniixx /, "ohne eigene Kennung sperrt OSM (Abschnitt 3.1)");
      assert.match(init.headers.Referer, /^https?:\/\//);
      assert.equal(init.cache, "force-cache");
      assert.equal(init.next?.revalidate, 7 * 24 * 3600, "die Nutzungsregeln verlangen mindestens 7 Tage");
    }
  });

  await t.test("der Ausschnitt sitzt dort, wo bboxFuer die Spur hinlegt", async () => {
    // Rote Kacheln bei gerader, blaue bei ungerader x-Nummer: die erste Grenze
    // muss im fertigen Bild genau dort liegen, wo die Rechnung sie erwartet.
    const breite = 600, hoehe = 350;
    const box = bboxFuer(CH, breite, hoehe);
    const k = osmKacheln(box, breite, 1);
    const echt = globalThis.fetch;
    globalThis.fetch = async (u) => {
      const [, , x] = String(u).match(/\/(\d+)\/(\d+)\/(\d+)\.png$/);
      return new Response(Number(x) % 2 ? BLAU : ROT, { status: 200, headers: { "content-type": "image/png" } });
    };
    let bild;
    try {
      bild = (await holeKarte(CH, "karte", breite, hoehe)).bild;
    } finally {
      globalThis.fetch = echt;
    }
    assert.ok(k.tx1 > k.tx0, "der Ausschnitt braucht fuer diesen Test mindestens zwei Kachelspalten");
    const grenze = Math.round((((k.tx0 + 1) * 256 - k.px0) * breite) / (k.px1 - k.px0));
    const { data, info } = await sharp(bild).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const farbe = (x) => {
      const i = (Math.round(hoehe / 2) * info.width + x) * 3;
      return data[i] > data[i + 2] ? "rot" : "blau";
    };
    const links = (k.tx0 % 2) ? "blau" : "rot";
    const rechts = links === "rot" ? "blau" : "rot";
    assert.equal(farbe(grenze - 4), links, "links der Kachelgrenze liegt die falsche Kachel — Karte und Spur liegen auseinander");
    assert.equal(farbe(grenze + 4), rechts, "rechts der Kachelgrenze liegt die falsche Kachel — Karte und Spur liegen auseinander");
  });
});

test("kein Fehlerfall haelt eine Nachricht auf", async (t) => {
  await t.test("Netzfehler ergibt null, nicht eine Ausnahme", async () => {
    const { ergebnis } = await mitFetch(new Error("Netz weg"), () => holeKarte(CH, "karte", 60, 40));
    assert.equal(ergebnis, null);
  });

  await t.test("HTTP-Fehler ergibt null", async () => {
    const { ergebnis } = await mitFetch(
      () => new Response("kaputt", { status: 500 }),
      () => holeKarte(CH, "karte", 60, 40),
    );
    assert.equal(ergebnis, null);
  });

  await t.test("etwas, das kein Bild ist, ergibt null", async () => {
    const { ergebnis } = await mitFetch(
      () => new Response("<ServiceExceptionReport/>", { status: 200, headers: { "content-type": "text/xml" } }),
      () => holeKarte(CH, "karte", 60, 40),
    );
    assert.equal(ergebnis, null);
  });

  await t.test("eine Route ohne Spur fragt gar nicht erst", async () => {
    const { ergebnis, gefragt } = await mitFetch(
      () => new Response("", { status: 200 }),
      () => holeKarte(leereRoute("garmin"), "karte", 60, 40),
    );
    assert.equal(ergebnis, null);
    assert.equal(gefragt.length, 0, "ein Abruf fuer eine Strecke, die es nicht gibt");
  });
});

// ── 4. Die Quellenangabe im fertigen Bild ──────────────────────────────────

test("die Quellenangabe steht im Bild — und wird geprueft", async (t) => {
  const { kartenAusschnitt, attributionLesbar } = await import("../lib/routeBild.ts");
  // Dieselbe Schrift wie im Produktivcode — sonst misst der Test, was der
  // Entwicklerrechner zufaellig installiert hat (siehe lib/schrift.ts).
  (await import("../lib/schrift.ts")).schriftBereitstellen();

  /** Derselbe Balken wie im Produktivcode, einmal mit und einmal ohne Text. */
  async function balkenBild(text) {
    const { default: sharp } = await import("sharp");
    const b = 900, h = 560, bar = 26;
    const roh = Buffer.alloc(b * h * 3);
    for (let i = 0; i < roh.length; i += 3) {
      const pix = i / 3, x = pix % b, y = (pix / b) | 0;
      // Eine helle, strukturierte Flaeche — so sieht eine Landeskarte aus, und
      // genau sie liess die alte Streuungs-Pruefung durchgehen.
      const w = ((x >> 4) + (y >> 4)) % 3 === 0 ? 235 : 150 + ((x * 7 + y * 13) % 60);
      roh[i] = roh[i + 1] = roh[i + 2] = w;
    }
    const karte = await sharp(roh, { raw: { width: b, height: h, channels: 3 } }).jpeg().toBuffer();
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${h}">` +
      `<rect x="0" y="${h - bar}" width="${b}" height="${bar}" fill="#000" fill-opacity="0.5"/>` +
      (text
        ? `<text x="10" y="${h - 8}" fill="#ffffff" font-family="Geist, sans-serif" font-size="14">${text}</text>`
        : "") +
      "</svg>";
    return sharp(karte).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 88 }).toBuffer();
  }

  await t.test("ein Bild OHNE gerenderten Text faellt durch", async () => {
    assert.equal(await attributionLesbar(await balkenBild(""), 900, 560), false);
  });

  await t.test("mit Text besteht es — auch bei der KUERZESTEN Angabe", async () => {
    // "© IGN" ist die kuerzeste Angabe im Projekt und damit der Fall, an dem
    // eine zu hohe Schwelle als Erstes scheitern wuerde.
    assert.equal(await attributionLesbar(await balkenBild("© IGN"), 900, 560), true);
    assert.equal(await attributionLesbar(await balkenBild("© swisstopo"), 900, 560), true);
  });

  await t.test("die Streuung allein wuerde den Leerfall NICHT erkennen", async () => {
    // Der Beleg dafuer, warum diese Pruefung die Helligkeit misst: derselbe
    // Ausschnitt hat mit und ohne Text praktisch dieselbe Streuung.
    const { default: sharp } = await import("sharp");
    const streuung = async (bild) =>
      (await sharp(bild).extract({ left: 0, top: 560 - 26, width: 400, height: 26 }).greyscale().stats())
        .channels[0].stdev;
    const mit = await streuung(await balkenBild("© swisstopo"));
    const ohne = await streuung(await balkenBild(""));
    assert.ok(mit > 1 && ohne > 1, `Streuung mit ${mit.toFixed(2)}, ohne ${ohne.toFixed(2)}`);
    assert.ok(Math.abs(mit - ohne) < 5, "die Streuung unterscheidet die beiden Faelle nicht");
  });

  await t.test("das fertige Bild traegt die Angabe lesbar", async () => {
    const bunt = await buntesBild(900, 560);
    const { ergebnis } = await mitFetch(
      () => new Response(bunt, { status: 200, headers: { "content-type": "image/jpeg" } }),
      () => kartenAusschnitt(CH, "karte", 900, 560, true),
    );
    assert.ok(ergebnis, "kein Bild — entweder kein sharp oder die Pruefung schlug an");
    assert.equal(await attributionLesbar(ergebnis, 900, 560), true);
  });

  await t.test("ohne Karte kein Bild — dann gibt es auch nichts zu attribuieren", async () => {
    const leer = await leeresBild(900, 560);
    const { ergebnis } = await mitFetch(
      () => new Response(leer, { status: 200, headers: { "content-type": "image/jpeg" } }),
      () => kartenAusschnitt(CH, "karte", 900, 560, true),
    );
    assert.equal(ergebnis, null);
  });

  await t.test("mitLinie: false liefert die Karte ohne Spur, aber MIT Angabe", async () => {
    const bunt = await buntesBild(900, 510);
    const { ergebnis } = await mitFetch(
      () => new Response(bunt, { status: 200, headers: { "content-type": "image/jpeg" } }),
      () => kartenAusschnitt(CH, "karte", 900, 510, false),
    );
    assert.ok(ergebnis, "kein Bild");
    assert.equal(await attributionLesbar(ergebnis, 900, 510), true);
  });
});

// ── 5. Der Rueckfall ───────────────────────────────────────────────────────

test("ohne Karte bleibt es bei der bisherigen Darstellung", async () => {
  const { routeAlsPng, routeAlsSvg } = await import("../lib/routeBild.ts");
  const { ergebnis } = await mitFetch(new Error("kein Kartendienst"), () => routeAlsPng(CH, "Testlauf"));
  assert.ok(ergebnis, "gar kein Bild — der Rueckfall fehlt");
  // PNG statt JPEG: der Kartenzweig liefert JPEG, der alte Zweig PNG.
  assert.equal(ergebnis[0], 0x89, "kein PNG — der alte Zweig ist nicht gelaufen");
  assert.ok(routeAlsSvg(CH, "Testlauf").includes("#ff5a4f"), "die alte Darstellung nutzt weiterhin die Markenfarbe (Hellrot auf Russ)");
});

// ── 6. Waechter ────────────────────────────────────────────────────────────

test("die Zusagen halten (Waechter)", async (t) => {
  await t.test("der Browser laedt die Karte NIE direkt beim Anbieter", () => {
    // JEDE Komponente, die eine Karte zeigt — nicht nur die, in der der
    // Ladecode gerade steht. Er ist am 19.09.2026 von RouteBild.tsx nach
    // RouteKarte.tsx gewandert (Umschalter und Zoom brauchen Zustand), und ein
    // Waechter, der nur die alte Datei liest, haette die neue nie geprueft:
    // eine fremde Kachel-Adresse waere dort unbemerkt durchgegangen.
    const anzeigen = ["../components/RouteBild.tsx", "../components/RouteKarte.tsx"];
    let ladend = 0;
    for (const pfad of anzeigen) {
      const quelle = lies(pfad);
      if (/\/api\/karte\//.test(quelle)) ladend++;
      assert.ok(
        !/geo\.admin\.ch|geopf\.fr|tile\.openstreetmap|wms\.|\/wmts\//.test(quelle),
        `eine fremde Kartenadresse in ${pfad} — der Anbieter saehe die IP des Athleten`,
      );
    }
    assert.ok(ladend >= 1, "keine Anzeige laedt ueber den eigenen Server");
  });

  await t.test("die Bildroute nimmt die Koordinaten aus der Datenbank, nicht aus der Adresse", () => {
    const route = lies("../app/api/karte/[id]/route.ts");
    assert.match(route, /requireExistingUser\(\)/, "keine Anmeldepruefung");
    assert.match(route, /getActivityById\(user\.sub, id\)/, "die Zeile wird nicht gegen den Athleten geprueft");
    assert.ok(
      !/searchParams\.get\("bbox"\)|searchParams\.get\("BBOX"\)/i.test(route),
      "eine Bounding-Box aus der Adresse waere ein offener Bildabruf fuer beliebige Ausschnitte auf unsere Rechnung",
    );
  });

  await t.test("der Kartenzweig nutzt NICHT dieselbe Linienfuehrung wie der alte", () => {
    const rb = lies("../lib/routeBild.ts");
    assert.match(rb, /KARTE_SAUM = "#ffffff"/, "ohne weissen Saum ist die Spur auf dem Luftbild unlesbar");
    assert.match(rb, /attributionLesbar/, "die Lesbarkeitspruefung fehlt");
  });

  await t.test("die Frist ist gesetzt — ein langsamer Dienst darf keine Nachricht aufhalten", () => {
    assert.match(lies("../lib/kartenHintergrund.ts"), /AbortSignal\.timeout\(FRIST_MS\)/);
  });
});

// ── 7. Was den Dienst erreicht — und was die Erklaerung dazu zusagt ────────

test("die Zusagen der Datenschutzerklaerung halten", async (t) => {
  await t.test("jeder Kartendienst steht in der Datenschutzerklaerung", async () => {
    // Die Erklaerung nennt eine GESCHLOSSENE Liste und endet mit "Niemand
    // sonst." — ein dritter Kartenanbieter im Code waere dort ein Empfaenger,
    // den der Text nicht kennt. Deshalb liest dieser Waechter die echte Liste
    // aus dem Code und keine abgeschriebene.
    const { ANBIETER, OSM } = await import("../lib/kartenHintergrund.ts");
    const text = lies("../content/datenschutz.md");
    for (const a of [...ANBIETER, OSM]) {
      assert.ok(text.includes(a.name), a.name + " fehlt in der Datenschutzerklaerung");
    }
    assert.match(text, /Niemand sonst/);
    // OpenStreetMap verlangt den Zwischenspeicher, und die Erklaerung sagt ihn zu.
    assert.match(text, /OpenStreetMap[^\n]*sieben Tage zwischen/, "der Zwischenspeicher der Kacheln steht nicht in der Datenschutzerklaerung");
  });

  await t.test("an den Kartendienst geht NUR das Rechteck, nie die Spur", () => {
    // Genau das sagt die Erklaerung zu: "Die gefahrene oder gelaufene Linie
    // selbst geht nicht mit." Gepruefte Form: die BBOX traegt vier Zahlen, und
    // keine Zwischenkoordinate der Strecke taucht in der Adresse auf.
    const box = bboxFuer(CH, 900, 510);
    const u = new URL(
      wmsAdresse(
        {
          name: "T",
          dienst: "https://beispiel.test/wms",
          gebiet: [0, 0, 20, 60],
          layer: { karte: "l", luftbild: "l" },
          attribution: { karte: "a", luftbild: "a" },
        },
        "karte",
        box,
        900,
        510,
      ),
    );
    assert.equal(u.searchParams.get("BBOX").split(",").length, 4);
    // Die Randpunkte spannen die Box auf und stehen ihr naturgemaess nahe;
    // alles dazwischen darf nirgends in der Adresse stehen.
    for (const p of PUNKTE.slice(1, -1)) {
      assert.ok(!u.search.includes(String(mercX(p.lon))), "eine Laengenkoordinate der Spur steht in der Adresse");
      assert.ok(!u.search.includes(String(mercY(p.lat))), "eine Breitenkoordinate der Spur steht in der Adresse");
    }
    // Und keine Kennung: der Dienst darf den Ausschnitt niemandem zuordnen.
    // Als ERLAUBNISLISTE, nicht als Verbotsliste — eine Verbotsliste muesste
    // jeden kuenftigen Namen erraten (und "WIDTH" enthaelt schon "id").
    const ERLAUBT = ["SERVICE", "VERSION", "REQUEST", "LAYERS", "STYLES", "CRS", "BBOX", "WIDTH", "HEIGHT", "FORMAT"];
    for (const schluessel of [...u.searchParams.keys()]) {
      assert.ok(ERLAUBT.includes(schluessel), "unerwarteter Parameter in der Kartenadresse: " + schluessel);
    }
  });
});

// ── 8. Die Quellenangabe muss auch in der App lesbar sein ──────────────────

test("die Beschriftung passt zu der Groesse, in der das Bild gezeigt wird", async (t) => {
  const { kartenAusschnitt, attributionLesbar } = await import("../lib/routeBild.ts");
  const quelle = lies("../lib/routeBild.ts");

  await t.test("die Vorschau schreibt groesser als das Foto", () => {
    // IM BROWSER GEMESSENE Anzeigebreiten eines 900 px breiten Kartenbilds:
    // 456 px im Aktivitaets-Popup am Rechner, 287 px auf dem Handy bei 375 px
    // Viewport. Die Handy-Breite ist der bindende Fall — eine zu optimistische
    // Annahme (340 px) haette hier eine Groesse durchgelassen, die real nur
    // 8.9 px ergibt.
    const foto = /foto: \{ schrift: (\d+), balken: (\d+)[, ]/.exec(quelle);
    const vorschau = /vorschau: \{ schrift: (\d+), balken: (\d+)[, ]/.exec(quelle);
    assert.ok(foto && vorschau, "beide Groessen muessen benannt sein");
    for (const [wo, breite, minimum] of [
      ["Rechner", 456, 12],
      ["Handy", 287, 9],
    ]) {
      const real = Number(vorschau[1]) * (breite / 900);
      assert.ok(real >= minimum, `${wo}: nur ${real.toFixed(1)} px — unter ${minimum}`);
    }
    assert.ok(Number(vorschau[2]) > Number(foto[2]), "der Balken muss mitwachsen");
    // Und nicht ins andere Extrem: ein Balken ueber einem Achtel der Bildhoehe
    // (510) verdeckt mehr Karte, als die Angabe wert ist.
    assert.ok(Number(vorschau[2]) <= 0.125 * 510, "der Balken verdeckt zu viel Karte");
    // Dasselbe fuer die Schrift von OpenStreetMap, die fest in den Kacheln
    // steht: in der Vorschau doppelt so gross, sonst ist sie auf dem Handy
    // (Faktor 0.32) bei rund 4 px.
    const osm = (name) => Number(new RegExp(`${name}: \\{[^}]*osm: (\\d+)`).exec(quelle)?.[1]);
    assert.ok(osm("vorschau") >= 2 * osm("foto"), "die OSM-Schrift ist in der Vorschau nicht groesser als im Foto");
  });

  await t.test("die Bildroute fordert die Vorschau-Groesse an", () => {
    // Auf das Argument geprueft, nicht auf die Klammer dahinter: der Aufruf
    // hat seit dem Zoom ein weiteres Argument NACH "vorschau", und ein
    // Waechter, der `...)"vorschau")` verlangt, faellt bei jeder harmlosen
    // Erweiterung um — oder jemand lockert ihn dabei.
    assert.match(lies("../app/api/karte/[id]/route.ts"), /kartenAusschnitt\([^;]*"vorschau"/s);
  });

  await t.test("die Pruefung misst den Balken der Vorschau, nicht den des Fotos", async () => {
    const bunt = await buntesBild(900, 510);
    const { ergebnis } = await mitFetch(
      () => new Response(bunt, { status: 200, headers: { "content-type": "image/jpeg" } }),
      () => kartenAusschnitt(CH, "karte", 900, 510, false, "vorschau"),
    );
    assert.ok(ergebnis, "kein Vorschau-Bild");
    const vorschau = /vorschau: \{ schrift: \d+, balken: (\d+)[, ]/.exec(quelle);
    assert.equal(await attributionLesbar(ergebnis, 900, 510, Number(vorschau[1])), true);
  });
});

test("der abgedunkelte Kasten ist so breit wie noetig — und die Pruefung misst genau ihn", async (t) => {
  const { attributionLesbar } = await import("../lib/routeBild.ts");
  const { default: sharp } = await import("sharp");

  /**
   * Helle Karte, Kasten nur links, KEIN Text — der Fall, der durchfallen muss.
   *
   * STRUKTURIERT, nicht uniform. Eine gleichmaessig helle Flaeche hat in jeder
   * Spalte dieselbe Oberkante; seit die Pruefung auch die Form wertet, faellt
   * so ein Bild schon deswegen durch, und der Beleg unten wuerde etwas anderes
   * messen als er behauptet. Eine Landeskarte sieht aus wie hier: helle
   * Flaechen, durchzogen von Linien und Beschriftung.
   */
  async function nurKasten(kastenBreite) {
    const b = 900, h = 510, bar = 54;
    const roh = Buffer.alloc(b * h * 3);
    for (let i = 0; i < roh.length; i += 3) {
      const pix = i / 3, x = pix % b, y = (pix / b) | 0;
      const v = ((x >> 3) + (y >> 5)) % 4 === 0 ? 250 : 120 + ((x * 11 + y * 17) % 90);
      roh[i] = roh[i + 1] = roh[i + 2] = v;
    }
    const karte = await sharp(roh, { raw: { width: b, height: h, channels: 3 } }).jpeg().toBuffer();
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${b}" height="${h}">` +
      `<rect x="0" y="${h - bar}" width="${kastenBreite}" height="${bar}" fill="#000" fill-opacity="0.5"/></svg>`;
    return sharp(karte).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 88 }).toBuffer();
  }

  await t.test("misst sie den Kasten, faellt ein textloses Bild durch", async () => {
    assert.equal(await attributionLesbar(await nurKasten(220), 900, 510, 54, 220), false);
  });

  await t.test("misst sie zu breit, besteht dasselbe Bild faelschlich", async () => {
    // Der Beleg, warum die Breite mitgegeben werden MUSS: neben dem Kasten
    // liegt ungedimmte Karte, und die sieht in JEDER Hinsicht wie Schrift aus
    // — reichlich Pixel ueber der Schwelle (gemessen 4825) und unregelmaessige
    // Oberkanten (Streuung 4.47). Auch die Formpruefung rettet hier nichts.
    assert.equal(await attributionLesbar(await nurKasten(220), 900, 510, 54, 500), true);
  });

  await t.test("der Kasten der Vorschau bleibt deutlich schmaler als das Bild", () => {
    const quelle = lies("../lib/routeBild.ts");
    // Die Schaetzformel steht im Code; hier wird nachgerechnet, was sie fuer
    // die laengste Angabe des Projekts ergibt.
    const schrift = Number(/vorschau: \{ schrift: (\d+)/.exec(quelle)[1]);
    const laengste = "© CNES, Spot Image, swisstopo, NPOC";
    const w = Math.round(laengste.length * schrift * 0.58) + 24;
    assert.ok(w < 900, `der Kasten waere ${w} px breit`);
  });
});

test("Beschriftung Kachel: doppelte Dichte beim Kartendienst, Bild in einfacher Groesse, Kasten nur so breit wie die Angabe", async () => {
  // Fuer das Bild nach der Einheit (lib/einheitBild.ts). swisstopo waehlt die
  // Landeskarte nach Metern je Pixel — bei einfacher Dichte kam fuer eine
  // 10-km-Runde die Uebersichtskarte mit Ortsnamen in Schlagzeilengroesse.
  const { kartenAusschnitt } = await import("../lib/routeBild.ts");
  (await import("../lib/schrift.ts")).schriftBereitstellen();
  const { default: sharp } = await import("sharp");
  /** Hell und gleichmaessig strukturiert: so sieht man, wo der dunkle Kasten liegt. */
  const hell = async (b, h) => {
    const roh = Buffer.alloc(b * h * 3);
    for (let i = 0; i < roh.length; i += 3) {
      const pix = i / 3, x = pix % b, y = (pix / b) | 0;
      roh[i] = roh[i + 1] = roh[i + 2] = ((x >> 3) + (y >> 3)) % 2 ? 222 : 242;
    }
    return sharp(roh, { raw: { width: b, height: h, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
  };
  // Die doppelte Dichte gilt den WMS-Diensten; OpenStreetMap hat seinen
  // eigenen Massstab (osmKacheln) und ist hier gesperrt.
  const { ergebnis, gefragt } = await mitFetch(async (u) => {
    if (u.includes("tile.openstreetmap.org")) return new Response("", { status: 503 });
    const q = new URL(u).searchParams;
    return new Response(await hell(Number(q.get("WIDTH")), Number(q.get("HEIGHT"))), { status: 200, headers: { "content-type": "image/jpeg" } });
  }, () => kartenAusschnitt(CH, "karte", 480, 300, true, "kachel"));
  assert.ok(ergebnis, "kein Kartenbild");
  const q = new URL(gefragt.find((u) => !u.includes("tile.openstreetmap.org"))).searchParams;
  assert.equal(`${q.get("WIDTH")}x${q.get("HEIGHT")}`, "960x600", "nicht in doppelter Dichte geholt");
  const m = await sharp(ergebnis).metadata();
  assert.equal(`${m.width}x${m.height}`, "480x300", "nicht auf die bestellte Groesse heruntergerechnet");
  const { data } = await sharp(ergebnis).greyscale().raw().toBuffer({ resolveWithObject: true });
  const hellRechtsUnten = data[(300 - 4) * 480 + 470];
  assert.ok(hellRechtsUnten > 180, `rechts unten abgedunkelt (${hellRechtsUnten}) — der Kasten laeuft ueber die volle Breite`);
});
