// Die Website verspricht nichts, was die App nicht deckt.
//
// Drei Familien von Pruefungen: (1) eine Verbotsliste ueber ALLE Texte der
// Website — die Formulierungen, die der Betreiber nicht im Kopf hat, wenn er
// eine Datei auf GitHub bearbeitet; (2) Zahlen kommen aus dem Code der App:
// Probezeit, Preise, Bonus-Tage, Sportarten stehen im Markdown NUR als
// Platzhalter und werden aus lib/zahlen.ts gefuellt — eine getippte Zahl
// faellt hier; (3) die Struktur, die AUFTRAG-MARKETING-SEITE.md Abschnitt 3
// verlangt: jeder Abschnitt als Datei, die FAQ mit mindestens zwanzig Fragen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fuelle, PLATZHALTER, ZAHLEN } from "../lib/zahlen.ts";
import { trenneKopf, abschnitte } from "../lib/kopf.ts";
import { appUrl } from "../lib/app.ts";

// Dieselben Zusatz-Platzhalter wie lib/inhalte.ts (das selbst nicht ohne
// Bundler laedt, weil es Importe ohne Endung hat).
const EXTRA = { app_url: appUrl() };

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const WEB = path.join(SITE, "..", "web");

/**
 * Konstanten der App, aus dem QUELLTEXT gelesen — dieselbe Methode wie
 * lib/zahlen.ts, aber unabhaengig davon: der Test soll auch dann fallen,
 * wenn zahlen.ts selbst das Falsche liest.
 */
function konstante(datei, muster) {
  const roh = readFileSync(path.join(WEB, "lib", datei), "utf8");
  const m = muster.exec(roh);
  assert.ok(m, `${datei}: Muster ${muster} nicht gefunden — Definition verschoben?`);
  return m[1];
}

function alleTexte(dir = path.join(SITE, "content"), aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) alleTexte(p, aus);
    else if (name.endsWith(".md")) aus.push(p);
  }
  return aus;
}

const roh = (datei) => readFileSync(datei, "utf8");
/** Der Text, wie er auf der Seite steht: Platzhalter gefuellt. */
const gerendert = (datei) => fuelle(roh(datei), EXTRA);
const rel = (datei) => path.relative(SITE, datei);

// Die Liste der App (web/tests/startseite.test.mjs) plus das, was die
// Website zusaetzlich nicht behaupten darf. "medizinisch" steht bewusst nur
// in den Formen, die eine Pruefung BEHAUPTEN — "keine medizinische Beratung"
// ist eine Grenze, keine Zusage.
const VERBOTEN = [
  "dsgvo",
  "datenschutzkonform",
  "kostenlos registrieren",
  "kostenlos starten",
  "powered by",
  "offizielle garmin",
  "whatsapp",
  "iphone-app",
  "suunto",
  "wahoo",
  "in echtzeit",
  "vergisst nichts",
  "jede uhr",
  "athleten vertrauen",
  "trusted by",
  "weltweit",
  "marktführer",
  "revolution",
  "ki-gestützt",
  "künstliche intelligenz",
  "medizinisch geprüft",
  "medizinisch validiert",
  "medizinisch fundiert",
  "klinisch geprüft",
  "klinisch validiert",
  "garantiert",
  "kostenlos für immer",
];

test("keine Textdatei der Website enthaelt eine unbelegte Zusage", () => {
  const treffer = [];
  for (const datei of alleTexte()) {
    const text = gerendert(datei).toLowerCase();
    for (const v of VERBOTEN) if (text.includes(v)) treffer.push(`${rel(datei)}: „${v}"`);
  }
  assert.deepEqual(treffer, [], `unbelegte Zusage: ${treffer.join(", ")}`);
});

test("keine Textdatei nennt eine Anzahl Athleten oder Kunden", () => {
  // "über 500 Athleten", "1'000 Kunden" — es gibt keine solche Zahl, die stimmt.
  const treffer = [];
  for (const datei of alleTexte()) {
    const m = gerendert(datei).match(/\d[\d'.]*\s*(athlet|kund|nutzer|sportler)/i);
    if (m) treffer.push(`${rel(datei)}: „${m[0]}"`);
  }
  assert.deepEqual(treffer, []);
});

test("jeder Platzhalter in den Texten ist bekannt, und keiner bleibt stehen", () => {
  for (const datei of alleTexte()) {
    // fuelle() wirft bei einem unbekannten Namen — das ist der Test.
    const text = gerendert(datei);
    assert.ok(!/\{\{/.test(text), `${rel(datei)}: Platzhalter nicht aufgeloest`);
  }
});

test("Preise und Probezeit stehen im Markdown nur als Platzhalter, nie getippt", () => {
  const treffer = [];
  for (const datei of alleTexte()) {
    const text = roh(datei);
    const preis = text.match(/\d+(?:[.,]\d+)?\s*CHF/);
    if (preis) treffer.push(`${rel(datei)}: „${preis[0]}" — {{preis_monat}} oder {{preis_jahr}} benutzen`);
    const tage = text.match(/\b\d+\s*Tage\s+kostenlos/i);
    if (tage) treffer.push(`${rel(datei)}: „${tage[0]}" — {{probezeit_tage}} benutzen`);
    const bonus = text.match(/\b\d+\s*(zusätzliche|extra)?\s*Probetage/i);
    if (bonus) treffer.push(`${rel(datei)}: „${bonus[0]}" — {{bonus_tage}} benutzen`);
  }
  assert.deepEqual(treffer, []);
});

test("die Probezeit auf der Website ist so lang wie im Code", () => {
  const PROBEZEIT_TAGE = Number(konstante("probezeit.ts", /export const PROBEZEIT_TAGE\s*=\s*(\d+)/));
  assert.equal(ZAHLEN.probezeit_tage, PROBEZEIT_TAGE, "lib/zahlen.ts liest eine andere Probezeit als der Test");
  let genannt = 0;
  for (const datei of alleTexte()) {
    for (const m of gerendert(datei).matchAll(/(\d+)\s*Tage\s+kostenlos/gi)) {
      genannt++;
      assert.equal(Number(m[1]), PROBEZEIT_TAGE, `${rel(datei)} verspricht ${m[1]} Tage, der Code gibt ${PROBEZEIT_TAGE}`);
    }
  }
  assert.ok(genannt > 0, "die Website nennt die Probezeit gar nicht");
});

test("Preise auf der Website sind die Preise im Code", () => {
  const monat = Number(konstante("abo.ts", /monat:\s*\{\s*chf:\s*(\d+)/));
  const jahr = Number(konstante("abo.ts", /jahr:\s*\{\s*chf:\s*(\d+)/));
  assert.equal(ZAHLEN.preis_monat, monat);
  assert.equal(ZAHLEN.preis_jahr, jahr);
  const jeMonat = Math.round((jahr / 12) * 100) / 100;
  const erlaubt = [monat, jahr, jeMonat, monat * 12 - jahr, 0];
  let genannt = 0;
  for (const datei of alleTexte()) {
    // Jede CHF-Zahl im gerenderten Text muss einer der zwei Preise, dem
    // Monatsaequivalent, der Ersparnis oder null sein. Andere Betraege gibt es nicht.
    for (const m of gerendert(datei).matchAll(/(\d+(?:[.,]\d+)?)\s*CHF/g)) {
      genannt++;
      const wert = Number(m[1].replace(",", "."));
      assert.ok(erlaubt.includes(wert), `${rel(datei)} nennt ${m[0]}, erlaubt sind ${erlaubt.join(", ")}`);
    }
  }
  assert.ok(genannt > 0, "content/preise.md nennt keinen Preis");
  assert.ok(existsSync(path.join(SITE, "content", "preise.md")), "content/preise.md fehlt");
});

test("Bonus-Tage und Belohnung sind die des Codes", () => {
  const bonus = Number(konstante("empfehlungen.ts", /export const BONUS_TAGE\s*=\s*(\d+)/));
  const haltefrist = Number(konstante("empfehlungen.ts", /export const HALTEFRIST_TAGE\s*=\s*(\d+)/));
  const max = Number(konstante("empfehlungen.ts", /export const MAX_BELOHNUNGEN_PRO_JAHR\s*=\s*(\d+)/));
  assert.equal(ZAHLEN.bonus_tage, bonus);
  assert.equal(ZAHLEN.haltefrist_tage, haltefrist);
  assert.equal(ZAHLEN.max_belohnungen_jahr, max);
  assert.equal(ZAHLEN.belohnung_chf, ZAHLEN.preis_monat, "die Belohnung ist ein Monatspreis (lib/empfehlungen.ts BELOHNUNG_RAPPEN)");
  const preise = gerendert(path.join(SITE, "content", "preise.md"));
  assert.ok(preise.includes(`${bonus} zusätzliche Probetage`), "preise.md nennt die Bonus-Tage nicht");
  assert.ok(preise.includes(`${haltefrist} Tage`), "preise.md nennt die Haltefrist nicht");
});

test("die Sportarten auf der Website sind die der App, vollstaendig", () => {
  const block = konstante("framework.ts", /export const SPORTS[^=]*=\s*\[([\s\S]*?)\n\];/);
  const SPORTS = [...block.matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(SPORTS.length >= 9, `nur ${SPORTS.length} Sportarten aus framework.ts gelesen`);
  assert.deepEqual(ZAHLEN.sportarten, SPORTS);
  const text = gerendert(path.join(SITE, "content", "start", "sportarten.md"));
  for (const label of SPORTS) assert.ok(text.includes(label), `Sportart „${label}" fehlt auf der Website`);
  assert.equal(PLATZHALTER.sportarten_anzahl, String(SPORTS.length));
});

test("die Anzahl Regeln kommt aus dem Referenzdokument", () => {
  const doc = readFileSync(path.join(WEB, "docs", "TRAININGSWISSENSCHAFT.md"), "utf8");
  const zeilen = new Set([...doc.matchAll(/^\| (R-\d{2}) \|/gm)].map((m) => m[1]));
  assert.equal(ZAHLEN.regeln, zeilen.size);
  assert.ok(ZAHLEN.regeln >= 50, "das Register ist kleiner als erwartet — Tabellenformat geaendert?");
  const start = gerendert(path.join(SITE, "content", "start", "fakten.md"));
  assert.ok(start.includes(`${zeilen.size} nummerierte Regeln`), "fakten.md nennt die Regelzahl nicht aus dem Dokument");
});

test("jeder Abschnitt aus AUFTRAG-MARKETING-SEITE.md, Abschnitt 3, existiert als Datei", () => {
  const start = ["hero", "geraete", "fakten", "problem", "schritte", "unterschiede", "funktionen", "sportarten", "wissenschaft", "daten", "schluss"];
  for (const n of start) assert.ok(existsSync(path.join(SITE, "content", "start", `${n}.md`)), `content/start/${n}.md fehlt`);
  for (const n of ["preise", "funktionen", "geraete", "wissenschaft", "ueber", "kontakt"]) {
    assert.ok(existsSync(path.join(SITE, "content", `${n}.md`)), `content/${n}.md fehlt`);
  }
  // Die Startseite hat vier Schritte, drei Unterschiede, sechs Karten, drei Fakten.
  const zaehle = (n) => abschnitte(trenneKopf(roh(path.join(SITE, "content", "start", `${n}.md`))).text).teile.length;
  assert.equal(zaehle("schritte"), 4);
  assert.equal(zaehle("unterschiede"), 3);
  assert.equal(zaehle("funktionen"), 6);
  assert.equal(zaehle("fakten"), 3);
});

test("die FAQ hat mindestens zwanzig Fragen, acht davon fuer die Startseite", () => {
  const dir = path.join(SITE, "content", "faq");
  let fragen = 0;
  let start = 0;
  const titel = new Set();
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".md"))) {
    const { kopf, text } = trenneKopf(roh(path.join(dir, name)));
    assert.ok(kopf.titel, `faq/${name}: kein Gruppentitel im Kopf`);
    for (const t of abschnitte(text).teile) {
      fragen++;
      if (/\[start\]\s*$/.test(t.titel)) start++;
      const frage = t.titel.replace(/\s*\[start\]\s*$/, "");
      assert.ok(frage.endsWith("?"), `faq/${name}: „${frage}" ist keine Frage`);
      assert.ok(!titel.has(frage), `Frage doppelt: „${frage}"`);
      titel.add(frage);
      assert.ok(t.text.trim().length > 60, `faq/${name}: „${frage}" hat keine Antwort`);
    }
  }
  assert.ok(fragen >= 20, `nur ${fragen} Fragen — AUFTRAG verlangt mindestens zwanzig`);
  assert.equal(start, 8, `${start} Fragen fuer die Startseite markiert, verlangt sind acht`);
  // Die Fragen, die der Auftrag ausdruecklich nennt.
  for (const f of ["Brauche ich eine Uhr?", "Ersetzt Sniixx einen Trainer oder Arzt?", "Wer sieht meine Daten?", "Was passiert nach der Probezeit?", "Was ist mit der Apple Watch?", "Was passiert bei Verletzung oder Krankheit?", "Wie kommt das Training auf die Uhr?", "Was, wenn ich Telegram nicht nutze?"]) {
    assert.ok(titel.has(f), `Frage aus dem Auftrag fehlt: „${f}"`);
  }
});
