// Strukturierte Daten (JSON-LD), Titel, robots und Cache — was die Website
// Suchmaschinen zusagt (SEO-Runde vom 12.11.2026).
//
// Die reinen Bausteine stehen in lib/strukturdaten.ts und werden hier direkt
// mit erfundenen Werten geprueft; alles Weitere am gebauten Export (out/).
// Ohne Bau werden die Export-Tests uebersprungen, wie in export.test.mjs.
//
// Die Zusagen:
// - jeder Datenblock ist gueltiges JSON;
// - die Startseite traegt Website, Organisation und App, mit den Preisen aus
//   dem Code und dem Schnitt nur, wenn die Seite ihn zeigt (ab drei);
// - jede Unterseite hat genau eine Brotkrumen-Liste, von der Startseite bis
//   zu ihrer kanonischen Adresse;
// - Artikel tragen ihr Datum als volle Zuercher Zeit;
// - Website und Organisation stehen ausgeschrieben nur auf der Startseite;
// - jedes Review gehoert zu einer echten Stimme mit Name und Text;
// - /ueber nennt genau die Menschen aus content/team.md;
// - Titel passen ins Suchergebnis, Hash-Dateien werden lange gecacht,
//   indexierbare Seiten erlauben grosse Vorschaubilder, 404 bleibt draussen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIRMA, artikelDaten, bewertungsSchnitt, bewertungsseitenDaten, startseitenDaten, zuercherZeit } from "../lib/strukturdaten.ts";
import { leseBewertungen, zeigeBewertungen } from "../lib/bewertungen.ts";
import { abschnitte, trenneKopf } from "../lib/kopf.ts";
import { ZAHLEN } from "../lib/zahlen.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = path.join(SITE, "out");
const gebaut = existsSync(OUT) && existsSync(path.join(OUT, "sitemap.xml"));
const ohneBau = gebaut ? false : "out/ fehlt — erst `npm run build`";

const lies = (...teile) => readFileSync(path.join(SITE, ...teile), "utf8");
const seite = (n) => readFileSync(path.join(OUT, n), "utf8");

/** Die HTML-Seiten des Exports (wie export.test.mjs), ohne Nexts eigene Notseite. */
const htmlSeiten = () =>
  readdirSync(OUT, { recursive: true })
    .map((n) => String(n).split(path.sep).join("/"))
    .filter((n) => n.endsWith(".html") && !n.startsWith("_next/") && n !== "_not-found.html");

/** Jeder JSON-LD-Block einer Seite, roh (Text) — geparst wird im Test. */
const rohBloecke = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const bloecke = (html) => rohBloecke(html).map((t) => JSON.parse(t));
/** Die obersten Knoten aller Bloecke (ein Block ist ein Knoten oder eine Liste). */
const knoten = (html) => bloecke(html).flatMap((b) => (Array.isArray(b) ? b : [b]));
const kanonischVon = (html) => /rel="canonical" href="([^"]+)"/.exec(html)?.[1] ?? null;
const robotsVon = (html) => [...html.matchAll(/<meta name="robots" content="([^"]*)"/g)].map((m) => m[1]);
const titelVon = (html) =>
  (/<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const RECHTSTEXTE = ["datenschutz.html", "impressum.html", "agb.html"];

/** Eine erfundene Bewertungsdatei mit n Fuenfern. */
const erfunden = (n) => ({
  anzahl: n,
  schnitt: n ? 5 : null,
  verteilung: { 1: 0, 2: 0, 3: 0, 4: 0, 5: n },
  stimmen: [
    { wert: 5, text: "Erfundener Text.", name: "Testperson", sportart: "Laufsport", monat: "2026-10" },
    { wert: 5, text: "Ohne Namen.", name: null, sportart: null, monat: "2026-10" },
    { wert: 5, text: null, name: "Nur Note", sportart: null, monat: "2026-10" },
  ],
});
const APP = { start: "https://example.test", preise: { monat: 39, jahr: 399, url: "https://example.test/preise" } };

// --- Reine Funktionen ---------------------------------------------------

test("zuercherZeit: volle ISO-Zeit, Sommer +02:00, Winter +01:00", () => {
  assert.equal(zuercherZeit("2026-11-05"), "2026-11-05T08:00:00+01:00");
  assert.equal(zuercherZeit("2026-07-01"), "2026-07-01T08:00:00+02:00");
  // Die Umstellung 2026: Sommerzeit ab So 29.03., Winterzeit ab So 25.10.
  assert.equal(zuercherZeit("2026-03-28"), "2026-03-28T08:00:00+01:00");
  assert.equal(zuercherZeit("2026-03-29"), "2026-03-29T08:00:00+02:00");
  assert.equal(zuercherZeit("2026-10-24"), "2026-10-24T08:00:00+02:00");
  assert.equal(zuercherZeit("2026-10-25"), "2026-10-25T08:00:00+01:00");
  assert.throws(() => zuercherZeit("5.11.2026"), /kein Datum/);
});

test("Schnitt erst ab drei Bewertungen — mit zwei kein aggregateRating", () => {
  const zwei = startseitenDaten({ ...APP, logo: "https://example.test/logo.png", bewertungen: erfunden(2) });
  const app2 = zwei.find((k) => k["@type"] === "WebApplication");
  assert.ok(app2, "WebApplication steht auch ohne Schnitt da");
  assert.equal("aggregateRating" in app2, false, "mit zwei Bewertungen kein Schnitt");
  assert.equal(bewertungsSchnitt(null), null);

  const drei = startseitenDaten({ ...APP, logo: "https://example.test/logo.png", bewertungen: erfunden(3) });
  const app3 = drei.find((k) => k["@type"] === "WebApplication");
  assert.deepEqual(app3.aggregateRating, { "@type": "AggregateRating", ratingValue: 5, ratingCount: 3, bestRating: 5, worstRating: 1 });
  assert.deepEqual(
    app3.offers.map((o) => o.price),
    ["39.00", "399.00"],
    "Preise als Zeichenkette mit zwei Nachkommastellen",
  );
});

test("Reviews nur fuer Stimmen mit Name UND Text, unter drei gar keine Daten", () => {
  assert.equal(bewertungsseitenDaten({ ...APP, bewertungen: erfunden(2) }), null);
  const d = bewertungsseitenDaten({ ...APP, bewertungen: erfunden(3) });
  assert.deepEqual(
    d.review.map((r) => r.author.name),
    ["Testperson"],
    "die Stimme ohne Namen und die ohne Text bekommen kein Review",
  );
});

test("Artikel ohne Aenderungsdatum: dateModified = datePublished", () => {
  const a = artikelDaten({ start: "https://x.test", url: "https://x.test/wissen/a", titel: "T", datum: "2026-07-01", bild: "b", logo: "l" });
  assert.equal(a.datePublished, "2026-07-01T08:00:00+02:00");
  assert.equal(a.dateModified, a.datePublished);
  const b = artikelDaten({ start: "https://x.test", url: "https://x.test/wissen/a", titel: "T", datum: "2026-07-01", geaendert: "2026-12-01", bild: "b", logo: "l" });
  assert.equal(b.dateModified, "2026-12-01T08:00:00+01:00");
});

test("vercel.json: Dateien unter /_next/static werden ein Jahr gecacht (immutable)", () => {
  const v = JSON.parse(lies("vercel.json"));
  const regel = v.headers.find((h) => h.source === "/_next/static/(.*)");
  assert.ok(regel, "keine Regel fuer /_next/static");
  const cache = regel.headers.find((h) => h.key === "Cache-Control")?.value ?? "";
  assert.match(cache, /max-age=31536000/);
  assert.match(cache, /immutable/);
});

test("das Layout erlaubt indexierten Seiten grosse Vorschaubilder und volle Ausschnitte", () => {
  // Am Quelltext, weil ein lokaler Bau standardmaessig nicht indexiert
  // (lib/app.ts, indexieren) und der Export-Test dann nichts zu messen hat.
  const src = lies("app", "layout.tsx");
  assert.match(src, /indexieren\(\)\s*\?\s*\{[^}]*"max-image-preview": "large"[^}]*"max-snippet": -1/);
  assert.match(src, /:\s*\{ index: false, follow: false \}/, "ohne Indexierung bleibt noindex");
});

// --- Am Export ----------------------------------------------------------

test("jeder JSON-LD-Block jeder Seite ist gueltiges JSON", { skip: ohneBau }, () => {
  const kaputt = htmlSeiten().flatMap((n) =>
    rohBloecke(seite(n)).flatMap((t, i) => {
      try {
        JSON.parse(t);
        return [];
      } catch {
        return [`${n}#${i + 1}`];
      }
    }),
  );
  assert.deepEqual(kaputt, []);
});

test("Startseite: ein Block mit WebSite, Organization und WebApplication, Preise und Schnitt aus dem Code", { skip: ohneBau }, () => {
  const html = seite("index.html");
  const b = bloecke(html);
  assert.equal(b.length, 1, "genau ein Datenblock auf der Startseite");
  const typen = knoten(html).map((k) => k["@type"]);
  assert.deepEqual(typen, ["WebSite", "Organization", "WebApplication"]);
  const [website, organisation, app] = knoten(html);
  const kanon = kanonischVon(html);
  assert.equal(website["@id"], `${kanon}/#website`);
  assert.equal(organisation["@id"], `${kanon}/#organisation`);
  assert.equal(app["@id"], `${kanon}/#app`);
  assert.deepEqual(website.publisher, { "@id": organisation["@id"] });
  assert.deepEqual(app.publisher, { "@id": organisation["@id"] });

  // Die Firma steht genau so sichtbar in der Fusszeile.
  assert.equal(organisation.legalName, FIRMA);
  assert.ok(html.includes(`${FIRMA}, Schweiz.`), "legalName steht nicht in der Fusszeile");

  // Die Beschreibung ist die der Startseite (content/start/hero.md).
  assert.equal(app.description, trenneKopf(lies("content", "start", "hero.md")).kopf.beschreibung);

  assert.deepEqual(
    app.offers.map((o) => [o.name, o.price, o.priceCurrency]),
    [
      ["Monatsabo", ZAHLEN.preis_monat.toFixed(2), "CHF"],
      ["Jahresabo", ZAHLEN.preis_jahr.toFixed(2), "CHF"],
    ],
  );

  const stand = leseBewertungen(path.join(SITE, "content"));
  if (zeigeBewertungen(stand)) {
    assert.equal(app.aggregateRating?.ratingValue, stand.schnitt);
    assert.equal(app.aggregateRating?.ratingCount, stand.anzahl);
    // Google verlangt, dass die Zahl sichtbar ist.
    assert.match(html, new RegExp(`aus ${stand.anzahl} Bewertungen`), "die Anzahl steht nicht sichtbar auf der Startseite");
  } else {
    assert.equal("aggregateRating" in app, false, "ein Schnitt, den die Seite nicht zeigt");
  }
});

test("jede indexierbare Unterseite hat genau eine BreadcrumbList, von der Startseite bis zu sich", { skip: ohneBau }, () => {
  const start = kanonischVon(seite("index.html"));
  const seiten = htmlSeiten().filter((n) => n !== "index.html" && n !== "404.html" && kanonischVon(seite(n)));
  assert.ok(seiten.length >= 10, `nur ${seiten.length} Unterseiten`);
  const falsch = seiten.flatMap((n) => {
    const html = seite(n);
    const listen = knoten(html).filter((k) => k["@type"] === "BreadcrumbList");
    if (listen.length !== 1) return [`${n}: ${listen.length} BreadcrumbList`];
    const e = listen[0].itemListElement;
    const f = [];
    if (e[0]?.item !== start) f.push(`${n}: erster Eintrag ${e[0]?.item}`);
    if (e.at(-1)?.item !== kanonischVon(html)) f.push(`${n}: letzter Eintrag ${e.at(-1)?.item}, canonical ${kanonischVon(html)}`);
    if (e.some((x, i) => x.position !== i + 1)) f.push(`${n}: Positionen ${e.map((x) => x.position).join(",")}`);
    if (e.some((x) => !x.name)) f.push(`${n}: Eintrag ohne Namen`);
    if (n.startsWith("wissen/") && e[1]?.item !== `${start}/wissen`) f.push(`${n}: in der Mitte steht nicht /wissen`);
    return f;
  });
  assert.deepEqual(falsch, []);
});

test("Artikel: datePublished als volle Zuercher Zeit mit dem Datum des Kopfs, Logo im Export", { skip: ohneBau }, () => {
  const artikel = htmlSeiten().filter((n) => n.startsWith("wissen/") && n !== "wissen/bald.html");
  assert.ok(artikel.length > 0, "kein Artikel im Export");
  for (const n of artikel) {
    const a = knoten(seite(n)).find((k) => k["@type"] === "Article");
    assert.ok(a, `${n}: kein Article`);
    assert.match(a.datePublished, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/, `${n}: ${a.datePublished}`);
    assert.match(a.dateModified, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/, `${n}: ${a.dateModified}`);
    const kopf = trenneKopf(lies("content", "wissen", `${path.basename(n, ".html")}.md`)).kopf;
    assert.equal(a.datePublished.slice(0, 10), kopf.datum, `${n}: Datum weicht vom Kopf ab`);
    assert.equal(a.dateModified.slice(0, 10), kopf.geaendert || kopf.datum, `${n}: dateModified`);
    const logo = a.publisher?.logo?.url ?? "";
    const start = kanonischVon(seite("index.html"));
    assert.ok(logo.startsWith(`${start}/`), `${n}: Logo ${logo}`);
    assert.ok(existsSync(path.join(OUT, logo.slice(start.length + 1))), `${n}: ${logo} fehlt im Export`);
  }
});

test("WebSite und Organization ausgeschrieben nur auf der Startseite — Unterseiten verweisen per @id", { skip: ohneBau }, () => {
  // Einzige Ausnahme: Autor und Herausgeber eines Artikels, dort liest
  // Google Name und Logo am Artikel selbst. Auch sie tragen die @id der Startseite.
  const start = kanonischVon(seite("index.html"));
  const funde = [];
  const geh = (n, wert, schluessel) => {
    if (Array.isArray(wert)) return wert.forEach((w) => geh(n, w, schluessel));
    if (!wert || typeof wert !== "object") return;
    const typ = wert["@type"];
    if (typ === "WebSite") funde.push(`${n}: WebSite`);
    if (typ === "Organization") {
      const erlaubt = (schluessel === "author" || schluessel === "publisher") && wert["@id"] === `${start}/#organisation`;
      if (!erlaubt) funde.push(`${n}: Organization unter „${schluessel ?? "oben"}“`);
    }
    for (const [k, v] of Object.entries(wert)) geh(n, v, k);
  };
  for (const n of htmlSeiten().filter((x) => x !== "index.html")) for (const k of knoten(seite(n))) geh(n, k, null);
  assert.deepEqual(funde, []);
});

test("/bewertungen: jedes Review gehoert zu einer Stimme mit Name und Text", { skip: ohneBau }, () => {
  const stand = leseBewertungen(path.join(SITE, "content"));
  const app = knoten(seite("bewertungen.html")).find((k) => k["@type"] === "WebApplication");
  if (!zeigeBewertungen(stand)) {
    assert.equal(app, undefined, "Daten zu Bewertungen, die die Seite nicht zeigt");
    return;
  }
  assert.ok(app, "/bewertungen ohne WebApplication");
  assert.equal(app["@id"], `${kanonischVon(seite("index.html"))}/#app`);
  assert.equal(app.aggregateRating?.ratingValue, stand.schnitt);
  assert.ok(app.offers?.length === 2, "Google verlangt offers.price fuer die Software-App");
  const mitNameUndText = stand.stimmen.filter((s) => s.name && s.text);
  const reviews = app.review ?? [];
  assert.equal(reviews.length, mitNameUndText.length);
  for (const r of reviews) {
    const s = mitNameUndText.find((x) => x.name === r.author?.name && x.text === r.reviewBody && x.wert === r.reviewRating?.ratingValue);
    assert.ok(s, `Review von ${r.author?.name} passt zu keiner Stimme`);
  }
  for (const s of stand.stimmen.filter((x) => !x.name)) {
    assert.ok(!reviews.some((r) => r.reviewBody === s.text), "eine Stimme ohne Namen hat ein Review");
  }
});

test("/ueber: die Personen sind genau die aus content/team.md", { skip: ohneBau }, () => {
  const namen = abschnitte(trenneKopf(lies("content", "team.md")).text).teile.map((t) => t.titel);
  const personen = knoten(seite("ueber.html")).filter((k) => k["@type"] === "Person");
  assert.deepEqual(
    personen.map((p) => p.name),
    namen,
  );
  assert.ok(knoten(seite("ueber.html")).some((k) => k["@type"] === "AboutPage"), "keine AboutPage");
});

test("Titel: hoechstens 62 Zeichen, Seiten der Sitemap mindestens 25 (ausser Rechtstexte)", { skip: ohneBau }, () => {
  const zuLang = htmlSeiten()
    .map((n) => [n, titelVon(seite(n))])
    .filter(([, t]) => [...t].length > 62)
    .map(([n, t]) => `${n}: ${[...t].length} „${t}“`);
  assert.deepEqual(zuLang, []);

  const start = kanonischVon(seite("index.html"));
  const sitemap = [...readFileSync(path.join(OUT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const zuKurz = sitemap
    .map((u) => {
      const pfad = u.slice(start.length);
      return pfad === "" ? "index.html" : `${pfad.slice(1)}.html`;
    })
    .filter((n) => !RECHTSTEXTE.includes(n))
    .map((n) => [n, titelVon(seite(n))])
    .filter(([, t]) => [...t].length < 25)
    .map(([n, t]) => `${n}: „${t}“`);
  assert.deepEqual(zuKurz, []);
});

test("unter out/_next/static liegt keine Datei ohne Hash im Pfad (sonst waere immutable falsch)", { skip: ohneBau }, () => {
  const wurzel = path.join(OUT, "_next", "static");
  if (!existsSync(wurzel)) return;
  // Ein Hash-Teil: ein Abschnitt (zwischen / und .) aus mindestens zehn
  // Zeichen, mit Ziffer UND Buchstabe.
  const hash = (s) => /^[A-Za-z0-9_-]{10,}$/.test(s) && /\d/.test(s) && /[a-z]/i.test(s);
  // Dazu der Ordner der Build-ID, direkt unter static/ neben chunks, css und
  // media. Next wuerfelt ihn je Bau aus Buchstaben, Ziffern, _ und -, und
  // gelegentlich enthaelt er keine Ziffer: am 12.11.2026 hiess er
  // "SLL_fQU_gjbBfZNQctfvO", und der Test war rot, ohne dass etwas falsch
  // war. Er zaehlt deshalb an seiner Stelle, nicht an seinen Zeichen.
  const FESTE_ORDNER = new Set(["chunks", "css", "media"]);
  const imBuildOrdner = (n) => {
    const erster = n.split("/")[0];
    return n.includes("/") && !FESTE_ORDNER.has(erster) && /^[A-Za-z0-9_-]{16,}$/.test(erster);
  };
  const dateien = readdirSync(wurzel, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => path.relative(wurzel, path.join(d.parentPath, d.name)).split(path.sep).join("/"));
  assert.ok(dateien.length > 0, "out/_next/static ist leer");
  // Die Regel selbst, an erfundenen Namen: ein Ordner ohne Ziffer zaehlt als
  // Build-ID, eine Datei ohne Hash unter chunks/ faellt weiter auf.
  assert.equal(imBuildOrdner("SLL_fQU_gjbBfZNQctfvO/_buildManifest.js"), true);
  assert.equal(imBuildOrdner("chunks/app.js"), false);
  assert.equal(imBuildOrdner("ohneOrdner.js"), false);
  const ohne = dateien.filter((n) => !imBuildOrdner(n) && !n.split(/[/.]/).some(hash));
  assert.deepEqual(ohne, []);
});

test("robots: indexierbare Seiten erlauben grosse Vorschaubilder, 404 bleibt noindex", { skip: ohneBau }, () => {
  const falsch = htmlSeiten().flatMap((n) => {
    const r = robotsVon(seite(n));
    if (n === "404.html") return r.length && r.every((x) => /noindex/.test(x)) ? [] : [`404: ${r.join(" | ") || "kein robots"}`];
    if (r.some((x) => /noindex/.test(x))) return [];
    return r.some((x) => /max-image-preview:large/.test(x)) ? [] : [`${n}: ${r.join(" | ") || "kein robots"}`];
  });
  assert.deepEqual(falsch, []);
});

test("Instagram fuer sameAs: zuerst content/kontakt.md, sonst instagram.json, nur ein gueltiger Name", async () => {
  const { instagramKonto } = await import("../lib/metadaten.ts");
  assert.equal(instagramKonto("sniixx_coach", "anderes.konto"), "sniixx_coach", "kontakt.md geht vor");
  assert.equal(instagramKonto(undefined, "anderes.konto"), "anderes.konto", "ohne Feld wie bisher instagram.json");
  assert.equal(instagramKonto("", null), null);
  assert.equal(instagramKonto(" sniixx.coach ", null), "sniixx.coach", "Leerzeichen stoeren nicht");
  for (const kaputt of ["@sniixx_coach", "sniixx coach", "sniixx/../x", "https://instagram.com/sniixx", "a".repeat(31)]) {
    assert.equal(instagramKonto(kaputt, null), null, `„${kaputt}“ ist kein Instagram-Name`);
  }
});

test("Startseite: content/kontakt.md nennt das Instagram-Konto, und sameAs zeigt genau darauf", { skip: ohneBau }, () => {
  const konto = trenneKopf(lies("content", "kontakt.md")).kopf.instagram?.trim();
  const organisation = knoten(seite("index.html")).find((k) => k["@type"] === "Organization");
  assert.ok(organisation, "keine Organization auf der Startseite");
  // Das Feld ist Pflicht: fehlt es, faellt sameAs still weg (so stand es am
  // 12.11.2026 nach der ersten Runde), und Google verliert die Verbindung
  // zwischen Website und Profil. Wer das Konto aufgibt, streicht Feld UND Test.
  assert.ok(konto, "content/kontakt.md: das Feld instagram fehlt — ohne es hat die Organization kein sameAs");
  assert.deepEqual(organisation.sameAs, [`https://www.instagram.com/${konto}/`]);
});
