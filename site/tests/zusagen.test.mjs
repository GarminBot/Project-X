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
//
// "whatsapp" stand hier bis zum 18.10.2026: damals war WhatsApp gebaut, aber
// nicht eingerichtet. Seit dem 12.10. laeuft es in Produktion (ein Athlet
// verbunden, Nachrichten in beide Richtungen, Vorlagen nach 24 h Stille —
// nachgemessen am 18.10., nur lesend), und es soll ueberall neben Telegram
// stehen (Entscheid des Inhabers).
const VERBOTEN = [
  "dsgvo",
  "datenschutzkonform",
  "kostenlos registrieren",
  "kostenlos starten",
  "powered by",
  "offizielle garmin",
  "iphone-app",
  // suunto und wahoo standen hier bis zum 29.10.2026: seither nennt die
  // Website alle gebauten Geraete unter „Bald“ (Entscheid des Inhabers).
  // Gesperrt ist jetzt die Aussage „laesst sich verbinden“, nicht der Name —
  // tests/geraete.test.mjs mit baldOhneBald() aus web/lib/geraeteStand.ts.
  // (Ohne gerade Anfuehrungszeichen: web/tests/marketingPruefung liest die
  // Liste per Regex und zaehlte sie sonst mit.)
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
  // Das Abo fuer KI-Apps (MCP, web/lib/mcp/zugang.ts, seit 16.11.2026) — ein
  // eigenes Produkt mit eigenen zwei Preisen; auch sie nur aus dem Code.
  const mcpMonat = Number(konstante("mcp/zugang.ts", /monat:\s*\{\s*chf:\s*(\d+)/));
  const mcpJahr = Number(konstante("mcp/zugang.ts", /jahr:\s*\{\s*chf:\s*(\d+)/));
  assert.equal(ZAHLEN.mcp_preis_monat, mcpMonat);
  assert.equal(ZAHLEN.mcp_preis_jahr, mcpJahr);
  // Dazu die Empfehlungspraemie: der Wert von WERBER_TAGE Tagen im Monatsabo
  // (seit dem 28.11.2026 ein halber Monatspreis, vorher ein ganzer).
  const werberTage = Number(konstante("empfehlungen.ts", /export const WERBER_TAGE\s*=\s*(\d+)/));
  const praemie = Math.round((monat * 100 * werberTage) / 30) / 100;
  const erlaubt = [monat, jahr, jeMonat, monat * 12 - jahr, 0, mcpMonat, mcpJahr, praemie];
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
  const werberTage = Number(konstante("empfehlungen.ts", /export const WERBER_TAGE\s*=\s*(\d+)/));
  assert.equal(ZAHLEN.belohnung_tage, werberTage);
  assert.equal(
    ZAHLEN.belohnung_chf,
    Math.round((ZAHLEN.preis_monat * 100 * werberTage) / 30) / 100,
    "die Belohnung ist der Wert von WERBER_TAGE Tagen im Monatsabo (lib/empfehlungen.ts belohnungRappen)",
  );
  const preise = gerendert(path.join(SITE, "content", "preise.md"));
  // Seit dem 28.11.2026 beim Abschluss des Abos, nicht mehr als Probetage.
  assert.ok(preise.includes(`${bonus} Tage gratis dazu`), "preise.md nennt die Bonus-Tage nicht");
  assert.ok(preise.includes(`${haltefrist} Tage`), "preise.md nennt die Haltefrist nicht");
  assert.ok(preise.includes(`${werberTage} Gratistage`), "preise.md nennt nicht, wie viele Tage der Werber bekommt");
});

test("die Sportarten auf der Website sind die der App, vollstaendig", () => {
  const block = konstante("sportProfil.ts", /const EIGENE[^=]*=\s*\{([\s\S]*?)\n\};/);
  const SPORTS = [...block.matchAll(/^    name: "([^"]+)",$/gm)].map((m) => m[1]);
  assert.ok(SPORTS.length >= 9, `nur ${SPORTS.length} Sportarten aus sportProfil.ts gelesen`);
  assert.deepEqual(ZAHLEN.sportarten, SPORTS);
  // Bis zum 01.12.2026 stand die Liste ({{sportarten}}) im Text der
  // Startseite. Seither stehen die Sportarten dort als Kacheln, gebaut aus
  // derselben Liste; geprueft wird das im Export (Test unten).
  assert.equal(PLATZHALTER.sportarten_anzahl, String(SPORTS.length));
});

test("im Export: die Startseite nennt jede Sportart der App mit Namen, und jeder Name führt auf ihre Seite", { skip: existsSync(path.join(SITE, "out", "index.html")) ? false : "out/ fehlt — erst `npm run build`" }, () => {
  const block = konstante("sportProfil.ts", /const EIGENE[^=]*=\s*\{([\s\S]*?)\n\};/);
  const SPORTS = [...block.matchAll(/^    name: "([^"]+)",$/gm)].map((m) => m[1]);
  const html = readFileSync(path.join(SITE, "out", "index.html"), "utf8").split("<!-- -->").join("");
  const start = html.indexOf('<section id="fuer-wen"');
  assert.ok(start >= 0, "der Abschnitt „Für wen“ fehlt");
  const teil = html.slice(start, html.indexOf("</section>", start));
  const verlinkt = new Map([...teil.matchAll(/<a[^>]*href="\/trainingsplan\/([a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[2].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim(), m[1]]));
  for (const label of SPORTS) assert.ok(verlinkt.has(label), `Sportart „${label}“ steht nicht als Link auf der Startseite`);
  assert.equal(verlinkt.size, SPORTS.length, "mehr oder weniger Sportarten-Links als in der App");
});

test("wie weit der Plan reicht, kommt aus dem Code", () => {
  assert.equal(ZAHLEN.plan_tage, Number(konstante("plan.ts", /export const PLAN_TAGE\s*=\s*(\d+)/)));
  assert.ok(ZAHLEN.plan_tage >= 7, "der Plan reicht weniger als eine Woche — Definition verschoben?");
});

// Die Trainingsgrundlagen sind seit dem 13.10.2026 intern (web/lib/
// internesWissen.ts): die Website nennt sie nicht, verlinkt sie nicht und
// zitiert keine ihrer Nummern — weder in den Texten noch in den Seiten und
// Grafiken, noch in einem Wissensartikel der Marketing-Zentrale.
const DOKUMENT_VERWEISE = [
  /Referenzdokument/i,
  /Trainings-?wissenschafts?-?(Framework|Dokument)/i,
  /Regelwerk/i,
  /(?<![\w-])RF?-\d{2}[a-z]?(?!\w)/,
  /Abschnitt(e|s)? \d/,
  /\/framework\b/,
  /\bFramework\b/,
  /nummerierte Regeln/i,
  /\{\{regeln/,
  /Regelnummer/i,
  // "nach Regeln, die du nachlesen kannst" stand bis zum 13.10. im Untertitel und im Vorschaubild.
  /nachles|nachzules|zum Nachlesen/i,
  // Jedes alleinstehende "Dokument" — "Einzelne Teile des Dokuments" kam am
  // 13.10. ohne "Referenzdokument" durch. "Dokumentation" und "dokumentiert" bleiben frei.
  /\bDokument(s|e|en)?\b/,
  // "die Regeln, auf denen er steht", "der Regel, aus der sie kommt" (Artikel und Startseite, 13.10.).
  /Regeln?, (auf|aus) (der|denen) (er|sie|es)\b/i,
];

function quellen(dir, aus = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) quellen(p, aus);
    else if (/\.(md|tsx?|txt|xml|json)$/.test(name)) aus.push(p);
  }
  return aus;
}

/** Kommentare raus: was im Quelltext erklaert wird, sieht kein Besucher. */
function ohneKommentare(text) {
  return text
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/^#.*$/gm, "");
}

test("keine Seite, kein Text und keine Grafik der Website nennt die Trainingsgrundlagen", () => {
  const funde = [];
  const dateien = [
    ...alleTexte(),
    ...quellen(path.join(SITE, "app")),
    ...quellen(path.join(SITE, "components")),
    ...quellen(path.join(SITE, "public")).filter((p) => !p.includes(`${path.sep}bilder${path.sep}`) && !p.includes(`${path.sep}fotos${path.sep}`)),
  ];
  for (const datei of dateien) {
    const text = ohneKommentare(datei.endsWith(".md") ? gerendert(datei) : roh(datei));
    for (const muster of DOKUMENT_VERWEISE) {
      const m = text.match(muster);
      if (m) funde.push(`${rel(datei)}: „${m[0]}" — …${text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, " ")}…`);
    }
  }
  assert.deepEqual(funde, []);
});

test("kein Wissensartikel traegt mehr Regelnummern im Kopf", () => {
  const dir = path.join(SITE, "content", "wissen");
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".md"))) {
    const { kopf } = trenneKopf(roh(path.join(dir, name)));
    assert.equal(kopf.regeln, undefined, `wissen/${name}: Feld "regeln" im Kopf`);
  }
});

test("jeder Abschnitt aus AUFTRAG-MARKETING-SEITE.md, Abschnitt 3, existiert als Datei", () => {
  // "geraete" stand hier bis zum 29.10.2026: die Datei trug nur noch die
  // getippte Liste im_einsatz fuer die vierte Zahl. Seither kommt die Liste
  // aus web/lib/geraeteStand.ts (lib/zahlen.ts) — tests/geraete.test.mjs
  // verlangt, dass die Datei NICHT zurueckkommt.
  // "wissenschaft" und "daten" standen hier bis zum 01.12.2026: die Startseite
  // zeigt seither keinen eigenen Wissenschafts- und Daten-Abschnitt mehr, ihr
  // Inhalt steht auf /wissenschaft, in der FAQ und der Datenschutzerklaerung.
  const start = ["hero", "fakten", "problem", "schritte", "unterschiede", "funktionen", "sportarten", "schluss"];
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
  for (const f of ["Brauche ich eine Uhr?", "Ersetzt Sniixx einen Trainer oder Arzt?", "Wer sieht meine Daten?", "Was passiert nach der Probezeit?", "Was ist mit der Apple Watch?", "Was passiert bei Verletzung oder Krankheit?", "Wie kommt das Training auf die Uhr?", "Was, wenn ich weder Telegram noch WhatsApp nutze?"]) {
    assert.ok(titel.has(f), `Frage aus dem Auftrag fehlt: „${f}"`);
  }
});
