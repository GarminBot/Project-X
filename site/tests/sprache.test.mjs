// Zwei Wortregeln der Website (18.10.2026, Fynn):
//
//   1. Kein «ß» — Schweizer Schreibweise, immer «ss». Gilt für alles, was ein
//      Besucher liest: die Texte unter content/, die Seiten und Komponenten
//      (ohne Kommentare), die Rechtstexte aus web/content und der Export.
//      Code darf «ß» kennen (lib/slug.ts ersetzt es, lib/wissenBild.ts
//      erkennt «Fußball»), deshalb ist lib/ nicht dabei.
//   2. Kein «Begleiter» — "nach Begleiter sucht niemand": Google schlägt zu
//      «trainingsbegleiter» nichts vor, zu «trainingsplan» Dutzende Varianten
//      (gemessen am 18.10.2026). Ausgenommen sind AGB und Datenschutz: dort
//      steht, was der Athlet unterschrieben hat, und ein Wort für die Suche
//      ist kein Grund, einen Vertragstext zu ändern.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const WEB_CONTENT = path.join(SITE, "..", "web", "content");

function dateien(dir, endung, aus = []) {
  if (!existsSync(dir)) return aus;
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) dateien(p, endung, aus);
    else if (endung.test(name)) aus.push(p);
  }
  return aus;
}

/** Kommentare raus: was im Quelltext erklärt wird, sieht kein Besucher. */
function ohneKommentare(text) {
  return text
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}
/** Im Markdown sind Zeilen mit # im Kopf Kommentare (lib/kopf.ts). */
const ohneKopfKommentare = (text) => text.replace(/^#(?!#).*$/gm, "");

const rel = (p) => path.relative(path.join(SITE, ".."), p);

function texte({ mitRechtstexten }) {
  const liste = [];
  for (const p of dateien(path.join(SITE, "content"), /\.md$/)) liste.push([p, ohneKopfKommentare(readFileSync(p, "utf8"))]);
  for (const p of [...dateien(path.join(SITE, "app"), /\.tsx?$/), ...dateien(path.join(SITE, "components"), /\.tsx?$/)]) {
    liste.push([p, ohneKommentare(readFileSync(p, "utf8"))]);
  }
  const recht = mitRechtstexten ? ["impressum.md", "agb.md", "datenschutz.md"] : ["impressum.md"];
  for (const n of recht) liste.push([path.join(WEB_CONTENT, n), readFileSync(path.join(WEB_CONTENT, n), "utf8")]);
  return liste;
}

function funde(liste, muster) {
  const aus = [];
  for (const [p, t] of liste) {
    const m = t.match(muster);
    if (m) aus.push(`${rel(p)}: „${t.slice(Math.max(0, m.index - 30), m.index + 30).replace(/\s+/g, " ")}“`);
  }
  return aus;
}

test("kein «ß» in allem, was ein Besucher liest", () => {
  assert.deepEqual(funde(texte({ mitRechtstexten: true }), /ß/), []);
});

// Nur das Nomen (Begleiter, Trainingsbegleiter, Begleiterin): „Begleiterscheinung“
// steht in einem Trainingsartikel zu Recht. Kein \b dahinter — neben Umlauten
// sieht \b eine Grenze, wo keine ist.
const BEGLEITER = /begleiter(?:in|innen)?(?![a-zäöüß])/i;

test("kein «Begleiter» in den Texten der Website (ausser AGB und Datenschutz)", () => {
  assert.deepEqual(funde(texte({ mitRechtstexten: false }), BEGLEITER), []);
});

const OUT = path.join(SITE, "out");
const gebaut = existsSync(path.join(OUT, "index.html"));

test("auch im Export: kein «ß», kein «Begleiter»", { skip: gebaut ? false : "out/ fehlt — erst `npm run build`" }, () => {
  const html = dateien(OUT, /\.html$/).map((p) => [p, readFileSync(p, "utf8")]);
  assert.deepEqual(funde(html, /ß/), []);
  const ohneVertraege = html.filter(([p]) => !/[\\/](agb|datenschutz)\.html$/.test(p));
  assert.deepEqual(funde(ohneVertraege, BEGLEITER), []);
});
