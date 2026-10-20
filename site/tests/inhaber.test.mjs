// Name und Anschrift des Inhabers auf der Website (Entscheid des Inhabers,
// 18.10.2026: sein Name raus aus der Fusszeile, der Wohnort dort und auf
// Startseite und /ueber durch „Schweiz“ ersetzt).
//
// Zwei Regeln, bewusst verschieden streng:
//   - Die ANSCHRIFT (Strasse, Postleitzahl, Wohnort) steht nur in den
//     Rechtstexten. Impressum, Datenschutz und AGB kommen aus web/content
//     und bleiben vollstaendig — dort ist sie Pflicht.
//   - Der NAME fehlt in der Fusszeile, auf jeder Seite. Gesperrt ist er nicht:
//     ein Team-Abschnitt mit echten Menschen ist am selben Tag gewuenscht
//     worden (Session „Marketing-Seite Glaubwürdigkeit“).
//
// Und die Bildnachweise nennen keine Fotografen mehr („namen raus. braucht es
// nicht, sagen dass wir von unsplash nehmen ist gut“). Die Namen bleiben als
// Nachweis in lib/fotos.ts und public/fotos/QUELLEN.md (tests/fotos.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";

const ANSCHRIFT = [/haltenstrasse/i, /\b5444\b/, /k(ü|ue)nten/i, /aargau/i];
const NAME = [/zumstein/i, /\bfynn\b/i, /\binhaber\b/i];
const RECHTSTEXTE = new Set(["impressum.html", "datenschutz.html", "agb.html"]);

function dateien(dir, endung, aus = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (["node_modules", ".next", "out", "_next"].includes(n)) continue;
      dateien(p, endung, aus);
    } else if (endung.test(n)) aus.push(p);
  }
  return aus;
}

const kurz = (p, wurzel = SITE) => path.relative(wurzel, p).split(path.sep).join("/");

test("Quelltext und Inhalte der Website nennen die Anschrift des Inhabers nicht", () => {
  const quellen = [
    ...dateien(path.join(SITE, "app"), /\.(tsx?|css)$/),
    ...dateien(path.join(SITE, "components"), /\.tsx?$/),
    ...dateien(path.join(SITE, "lib"), /\.ts$/),
    ...dateien(path.join(SITE, "content"), /\.md$/),
    ...dateien(path.join(SITE, "public"), /\.(js|txt|md|svg)$/),
  ];
  assert.ok(quellen.length > 30, "kaum Dateien gefunden — stimmt der Pfad?");
  for (const f of quellen) {
    // Pfaddaten eines SVG sind Koordinaten, kein Text: im Visa-Logo steht
    // „14.5444 16.9278“, und das ist keine Postleitzahl (20.10.2026).
    let roh = readFileSync(f, "utf8");
    if (f.endsWith(".svg")) roh = roh.replace(/\sd="[^"]*"/g, "");
    for (const re of ANSCHRIFT) assert.doesNotMatch(roh, re, `${kurz(f)} nennt ${re} — die Anschrift steht nur im Impressum`);
  }
});

test("die Fusszeile nennt weder Inhaber noch Wohnort, nur „Schweiz“", () => {
  const fuss = readFileSync(path.join(SITE, "components", "Fuss.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const re of [...NAME, ...ANSCHRIFT]) assert.doesNotMatch(fuss, re, `die Fusszeile nennt ${re}`);
  assert.match(fuss, /aus der Schweiz/);
  assert.match(fuss, /Sniixx Intelligence, Schweiz\./);
});

test("die Bildnachweise nennen Unsplash, aber keinen Fotografen", () => {
  const ueber = readFileSync(path.join(SITE, "app", "ueber", "page.tsx"), "utf8");
  assert.match(ueber, /id="bildnachweise"/);
  assert.match(ueber, /Unsplash-Lizenz/);
  assert.doesNotMatch(ueber, /fotograf|@\/lib\/fotos/, "die Seite liest die Namen wieder aus lib/fotos.ts");
});

test("im Export: Anschrift nur in den Rechtstexten, Fusszeile ohne Inhaber, kein Fotograf auf irgendeiner Seite", { skip: ohneBau }, () => {
  const fotos = readFileSync(path.join(SITE, "lib", "fotos.ts"), "utf8");
  const fotografen = [...new Set([...fotos.matchAll(/fotograf: "((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]))];
  assert.ok(fotografen.length > 5, "keine Fotografen in lib/fotos.ts gefunden — stimmt das Muster?");
  const seiten = dateien(OUT, /\.html$/);
  assert.ok(seiten.length > 5, "kaum Seiten im Export");
  const impressum = readFileSync(path.join(OUT, "impressum.html"), "utf8");
  assert.match(impressum, /Zumstein/, "das Impressum hat den Namen verloren — der gehoert dort hin");
  assert.match(impressum, /Haltenstrasse/, "das Impressum hat die Anschrift verloren — die gehoert dort hin");
  for (const p of seiten) {
    const html = readFileSync(p, "utf8");
    const name = kurz(p, OUT);
    if (!RECHTSTEXTE.has(name)) {
      for (const re of ANSCHRIFT) assert.doesNotMatch(html, re, `${name} nennt ${re}`);
    }
    // Die LETZTE <footer>: ein Wissensartikel hat davor seinen eigenen.
    const ab = html.lastIndexOf("<footer");
    const fuss = ab < 0 ? "" : html.slice(ab, html.indexOf("</footer>", ab) + "</footer>".length);
    assert.ok(fuss.length > 0, `${name}: keine Fusszeile im Export`);
    for (const re of [...NAME, ...ANSCHRIFT]) assert.doesNotMatch(fuss, re, `${name}: die Fusszeile nennt ${re}`);
    for (const f of fotografen) assert.ok(!html.includes(f), `${name} nennt den Fotografen ${f}`);
  }
});
