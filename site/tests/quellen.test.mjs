// Das Quellenverzeichnis auf /wissenschaft#quellen (seit 20.10.2026).
//
// Fynn und Erich: „nur wissenschaften zeigen“ — die Studien, nicht was Sniixx
// mit ihnen rechnet. Glaubwürdig ist ein Verzeichnis nur, wenn jede Angabe
// stimmt; beim ersten Abgleich standen im internen Verzeichnis zwei falsch
// (Erstautor, Jahr). Deshalb:
//   1. Jeder Eintrag hat einen Schlüssel (DOI, PMID oder ISBN) und stimmt mit
//      dem Abgleich überein (tests/quellen.geprueft.json, geschrieben von
//      werkzeug/quellen/erzeuge.cjs) — eine Änderung von Hand fällt hier auf.
//   2. Jede Studie der Grundsätze steht auch im Verzeichnis.
//   3. Jeder Eintrag steht in den internen Trainingsgrundlagen — die Seite
//      zeigt nur, worauf sich der Plan wirklich stützt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { QUELLEN_GRUPPEN, QUELLEN_STAND } from "../lib/quellen.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const REPO = path.join(SITE, "..");
const GEPRUEFT = JSON.parse(readFileSync(path.join(SITE, "tests", "quellen.geprueft.json"), "utf8"));
const alle = QUELLEN_GRUPPEN.flatMap((g) => g.teile.flatMap((t) => t.quellen));
const schluessel = (q) => q.doi || (q.pmid ? `pmid:${q.pmid}` : `isbn:${q.isbn}`);
const erstAus = (q) => q.autoren.split(",")[0].trim();

test("jeder Eintrag hat genau einen Schlüssel, keiner kommt doppelt", () => {
  assert.ok(alle.length > 50, "kaum Einträge — stimmt der Pfad?");
  const gesehen = new Set();
  for (const q of alle) {
    const k = schluessel(q);
    assert.ok(q.doi ? /^10[.][0-9]{4,9}[/][^ ]+$/.test(q.doi) : q.pmid ? /^[0-9]{6,9}$/.test(q.pmid) : /^97[89][0-9]{10}$/.test(q.isbn ?? ""), `${q.autoren} ${q.jahr}: Schlüssel „${k}“`);
    assert.ok(!gesehen.has(k), `doppelt: ${k}`);
    gesehen.add(k);
    assert.ok(q.titel && q.jahr > 1900 && q.autoren, `${k}: Angabe unvollständig`);
  }
});

test("jeder Eintrag stimmt mit dem Abgleich bei Crossref, PubMed oder Open Library", () => {
  for (const q of alle) {
    const g = GEPRUEFT.quellen[schluessel(q)];
    assert.ok(g, `${schluessel(q)} („${q.titel.slice(0, 50)}“) ist nicht abgeglichen — mit werkzeug/quellen/erzeuge.cjs erzeugen, nicht abtippen`);
    assert.equal(erstAus(q), g.erst, `${schluessel(q)}: Erstautor`);
    assert.equal(q.jahr, g.jahr, `${schluessel(q)}: Jahr`);
    assert.equal(q.zeitschrift || q.verlag, g.zeitschrift, `${schluessel(q)}: Zeitschrift bzw. Verlag`);
  }
  assert.equal(Object.keys(GEPRUEFT.quellen).length, alle.length, "im Abgleich steht ein Eintrag, den die Seite nicht mehr zeigt");
  assert.equal(GEPRUEFT.stand, QUELLEN_STAND);
});

test("jede Studie der Grundsätze steht auch im Verzeichnis", () => {
  const grundsaetze = readFileSync(path.join(SITE, "content", "grundsaetze.md"), "utf8");
  const dois = [...grundsaetze.matchAll(/10[.][0-9]{4,9}[/][^ |)]+/g)].map((m) => m[0].toLowerCase().replace(/[.,;]$/, ""));
  assert.ok(dois.length > 10, "keine DOIs in content/grundsaetze.md gefunden — stimmt das Muster?");
  const imVerzeichnis = new Set(alle.filter((q) => q.doi).map((q) => q.doi.toLowerCase()));
  for (const d of new Set(dois)) assert.ok(imVerzeichnis.has(d), `${d} steht in den Grundsätzen, aber nicht im Quellenverzeichnis`);
});

test("jeder Eintrag steht in den internen Trainingsgrundlagen", () => {
  const intern = ["web/docs/TRAININGSWISSENSCHAFT.md", "web/docs/TRAININGSWISSENSCHAFT-ATHLETINNEN.md"].map((p) => readFileSync(path.join(REPO, p), "utf8")).join("\n");
  const kl = intern.toLowerCase();
  // Wo das interne Verzeichnis die Arbeit unter einem anderen Namen führt.
  const ANDERS = { Calvert: "Banister", "American College of Sports Medicine": "Sawka", "EFSA Panel on Dietetic Products": "EFSA", "Schuster Brandt Frandsen": "Frandsen", Allen: "Coggan" };
  for (const q of alle) {
    const erst = erstAus(q);
    const name = ANDERS[erst] ?? erst;
    const da = (q.doi && kl.includes(q.doi.toLowerCase())) || intern.includes(name);
    assert.ok(da, `${q.autoren} (${q.jahr}) steht nicht in den internen Grundlagen — Seite zeigt nur, worauf der Plan sich stützt`);
  }
});

const OUT = path.join(SITE, "out", "wissenschaft.html");
test("im Export: jeder Eintrag mit Link auf /wissenschaft#quellen", { skip: existsSync(OUT) ? false : "out/ fehlt — erst `npm run build`" }, () => {
  const html = readFileSync(OUT, "utf8");
  const abschnitt = /<section id="quellen"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
  assert.ok(abschnitt, "der Abschnitt #quellen fehlt");
  for (const q of alle) {
    if (q.doi) assert.ok(abschnitt.includes(`href="https://doi.org/${q.doi}"`), `${q.doi}: Link fehlt`);
    else if (q.pmid) assert.ok(abschnitt.includes(`href="https://pubmed.ncbi.nlm.nih.gov/${q.pmid}/"`), `PMID ${q.pmid}: Link fehlt`);
    else assert.ok(abschnitt.includes(q.isbn), `ISBN ${q.isbn} fehlt`);
  }
  assert.ok(html.includes('href="#quellen"'), "von den Grundsätzen führt kein Link ins Verzeichnis");
  // React trennt Textteile im Export mit leeren Kommentaren („Athletes?<!-- -->.“) — ohne sie vergleichen, sonst sieht die Prüfung den Fehler nie.
  assert.doesNotMatch(abschnitt.split("<!-- -->").join(""), /[?!][.]/, "ein Titel mit Fragezeichen bekam einen Punkt dazu");
});
