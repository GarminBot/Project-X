// Die Website verspricht nichts, was die App nicht deckt.
//
// Zwei Familien von Pruefungen: (1) eine Verbotsliste ueber ALLE Texte der
// Website — die Formulierungen, die der Betreiber nicht im Kopf hat, wenn er
// eine Datei auf GitHub bearbeitet; (2) Zahlen, die aus dem Code der App
// kommen muessen: Probezeit, Preise, Bonus-Tage, die Sportarten. Nennt die
// Website eine andere Zahl als die App, hat ein Athlet eine Zusage gelesen,
// die die App nicht einloest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const WEB = path.join(SITE, "..", "web");

/**
 * Konstanten der App, aus dem QUELLTEXT gelesen. Die Module der App loesen
 * ihre Importe ueber einen eigenen Hook auf (web/tests/hook.mjs) — den
 * hier einzuhaengen wuerde die Website an die Test-Infrastruktur der App
 * koppeln. Ein Regex auf die Zeile, die den Wert definiert, ist ehrlicher:
 * faellt sie weg oder aendert die Form, scheitert der Test laut.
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

// Die Liste der App (web/tests/startseite.test.mjs) plus das, was die
// Website zusaetzlich nicht behaupten darf.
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
  "medizinisch",
  "garantiert",
  "kostenlos für immer",
];

test("keine Textdatei der Website enthaelt eine unbelegte Zusage", () => {
  const treffer = [];
  for (const datei of alleTexte()) {
    const roh = readFileSync(datei, "utf8").toLowerCase();
    for (const v of VERBOTEN) if (roh.includes(v)) treffer.push(`${path.relative(SITE, datei)}: „${v}"`);
  }
  assert.deepEqual(treffer, [], `unbelegte Zusage: ${treffer.join(", ")}`);
});

test("keine Textdatei nennt eine Anzahl Athleten oder Kunden", () => {
  // "über 500 Athleten", "1'000 Kunden" — es gibt keine solche Zahl, die stimmt.
  const treffer = [];
  for (const datei of alleTexte()) {
    const roh = readFileSync(datei, "utf8");
    const m = roh.match(/\d[\d'.]*\s*(athlet|kund|nutzer|sportler)/i);
    if (m) treffer.push(`${path.relative(SITE, datei)}: „${m[0]}"`);
  }
  assert.deepEqual(treffer, []);
});

test("die Probezeit auf der Website ist so lang wie im Code", () => {
  const PROBEZEIT_TAGE = Number(konstante("probezeit.ts", /export const PROBEZEIT_TAGE\s*=\s*(\d+)/));
  let genannt = 0;
  for (const datei of alleTexte()) {
    const roh = readFileSync(datei, "utf8");
    for (const m of roh.matchAll(/(\d+)\s*Tage\s+kostenlos/gi)) {
      genannt++;
      assert.equal(Number(m[1]), PROBEZEIT_TAGE, `${path.relative(SITE, datei)} verspricht ${m[1]} Tage, der Code gibt ${PROBEZEIT_TAGE}`);
    }
  }
  assert.ok(genannt > 0, "die Website nennt die Probezeit gar nicht");
});

test("Preise auf der Website sind die Preise im Code", () => {
  const monat = Number(konstante("abo.ts", /monat:\s*\{\s*chf:\s*(\d+)/));
  const jahr = Number(konstante("abo.ts", /jahr:\s*\{\s*chf:\s*(\d+)/));
  const PREISE = { jahr: { jeMonat: Math.round((jahr / 12) * 100) / 100 } };
  let genannt = 0;
  for (const datei of alleTexte()) {
    const roh = readFileSync(datei, "utf8");
    // Jede CHF-Zahl im Text muss einer der zwei Preise, dem Monatsaequivalent
    // des Jahrespreises oder null sein. Andere Betraege gibt es nicht.
    for (const m of roh.matchAll(/(\d+(?:[.,]\d+)?)\s*CHF/g)) {
      genannt++;
      const wert = Number(m[1].replace(",", "."));
      const erlaubt = [monat, jahr, PREISE.jahr.jeMonat, 0];
      assert.ok(erlaubt.includes(wert), `${path.relative(SITE, datei)} nennt ${m[0]}, erlaubt sind ${erlaubt.join(", ")}`);
    }
  }
  // Sobald es eine Preis-Seite gibt, muss sie die Preise auch nennen. Vorher
  // (Phase 0) gibt es nichts, was falsch sein koennte.
  let preisSeite = false;
  try {
    statSync(path.join(SITE, "content", "preise.md"));
    preisSeite = true;
  } catch {}
  if (preisSeite) assert.ok(genannt > 0, "content/preise.md nennt keinen Preis");
});

test("die Sportarten auf der Website sind die der App, vollstaendig", () => {
  const block = konstante("framework.ts", /export const SPORTS[^=]*=\s*\[([\s\S]*?)\n\];/);
  const SPORTS = [...block.matchAll(/label:\s*"([^"]+)"/g)].map((m) => ({ label: m[1] }));
  assert.ok(SPORTS.length >= 9, `nur ${SPORTS.length} Sportarten aus framework.ts gelesen`);
  const datei = path.join(SITE, "content", "start", "sportarten.md");
  let roh = "";
  try {
    roh = readFileSync(datei, "utf8");
  } catch {
    // Phase 0: die Datei gibt es noch nicht — dann gibt es auch keine Liste,
    // die falsch sein koennte.
    return;
  }
  for (const s of SPORTS) {
    const kurz = s.label.split(" ")[0].replace(/[()]/g, "");
    assert.ok(roh.includes(kurz), `Sportart „${s.label}" fehlt auf der Website`);
  }
});
