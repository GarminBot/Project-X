// Die Zahlungsarten ganz unten in der Fusszeile (Entscheid Fynn, 20.10.2026:
// unter den Preisen „rausnehmen“, „ganz unten in der Fusszeile die
// Zahlungsarten hinzufügen … wie auf anderen Websites“, als echte Logos).
//
// Festgehalten wird:
//   - Jedes Logo ist die Datei, wie sie aus Shopifys payment_icons kam
//     (Fingerabdruck). Umgefärbt oder nachgezeichnet wäre es nicht mehr das
//     Zeichen, das die Marke erlaubt.
//   - Kein Logo führt ein Skript aus oder lädt etwas von fremden Servern
//     (die Website verspricht: kein Tracker).
//   - In public/zahlung liegt nichts ohne Eintrag, und die Lizenz liegt dabei.
//   - Die Preis-Tafeln tragen keine Zahlungsarten mehr, die Fusszeile jeder
//     Seite trägt alle.
//
// Welche Zahlungsarten Stripe anbietet, kann dieser Test nicht wissen — das
// zeigt die App auf /admin/technik („Kasse und Zahlungsarten“).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZAHLUNGSARTEN } from "../lib/zahlungsarten.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const ORDNER = path.join(SITE, "public", "zahlung");
const OUT = path.join(SITE, "out");
const ohneBau = existsSync(path.join(OUT, "sitemap.xml")) ? false : "out/ fehlt — erst `npm run build`";

// SHA-256 der Dateien aus github.com/activemerchant/payment_icons,
// app/assets/images/payment_icons, Commit fc8c830 (geholt am 20.10.2026).
const FINGERABDRUCK = {
  "twint.svg": "0e9b3c0b1466a3b6badb4af5fc391da372eac8a95bf141474bbe7795dd5e4ac8",
  "visa.svg": "229b859539b38737ab4f47d3422aef50480a7b361d9b01ea47c0afc86b24854f",
  "master.svg": "769f705370cbc2e6e5be851ac34e0bdf7767e52b4257f4db05ddef684ad548eb",
  "american_express.svg": "3034ff7531fb0ccf3c0b0b0dd8aa812729b1eead6989aaadb6da2becf7db9c74",
  "apple_pay.svg": "ed3c7ae2536acff4ab8d97dbe7d56ca4dd003e3b81c3a899f7dcdf13df114e2d",
  "google_pay.svg": "c3f1b78332d113e30371854cab1b5250bc36259cb6d0d81146617d30d9be4abf",
};

test("jede Zahlungsart hat ihr Logo, unverändert aus payment_icons", () => {
  assert.ok(ZAHLUNGSARTEN.length >= 2, "kaum Zahlungsarten in lib/zahlungsarten.ts");
  assert.equal(new Set(ZAHLUNGSARTEN.map((z) => z.datei)).size, ZAHLUNGSARTEN.length, "eine Datei steht doppelt");
  for (const z of ZAHLUNGSARTEN) {
    const datei = path.join(ORDNER, z.datei);
    assert.ok(existsSync(datei), `${z.name}: public/zahlung/${z.datei} fehlt`);
    const soll = FINGERABDRUCK[z.datei];
    assert.ok(soll, `${z.name}: für ${z.datei} ist kein Fingerabdruck hinterlegt — nur Dateien der Anbieter, unverändert`);
    const ist = createHash("sha256").update(readFileSync(datei)).digest("hex");
    assert.equal(ist, soll, `${z.name}: ${z.datei} ist nicht mehr die Datei aus payment_icons — nie umfärben, nie nachzeichnen`);
  }
});

test("die Logos führen nichts aus und laden nichts nach", () => {
  for (const name of readdirSync(ORDNER).filter((n) => n.endsWith(".svg"))) {
    const svg = readFileSync(path.join(ORDNER, name), "utf8");
    assert.match(svg, /^<svg[\s>]/, `${name}: kein SVG`);
    assert.doesNotMatch(svg, /<script|<foreignObject|\son[a-z]+\s*=|href\s*=|url\(\s*["']?(https?:|\/\/)/i, `${name}: Skript, Ereignis oder Verweis nach aussen`);
  }
});

test("in public/zahlung liegt nur, was die Fusszeile zeigt, und die Lizenz", () => {
  const erwartet = [...ZAHLUNGSARTEN.map((z) => z.datei), "LIZENZ.txt"].sort();
  assert.deepEqual(readdirSync(ORDNER).sort(), erwartet);
  const lizenz = readFileSync(path.join(ORDNER, "LIZENZ.txt"), "utf8");
  assert.match(lizenz, /activemerchant\/payment_icons/, "die Herkunft fehlt");
  assert.match(lizenz, /Copyright 2015 Shopify Inc/, "der Urheberrechtsvermerk fehlt (MIT verlangt ihn)");
  assert.match(lizenz, /Permission is hereby granted, free of charge/, "der Lizenztext fehlt (MIT verlangt ihn)");
});

test("die Preis-Tafeln tragen keine Zahlungsarten mehr, die Fusszeile alle", () => {
  const ohneKommentare = (t) => t.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const preise = ohneKommentare(readFileSync(path.join(SITE, "components", "Preise.tsx"), "utf8"));
  for (const z of ZAHLUNGSARTEN) assert.ok(!preise.includes(z.name), `Preise.tsx nennt ${z.name} — die Zahlungsarten stehen in der Fusszeile`);
  assert.doesNotMatch(preise, /Bezahlen mit|\bKarte\b|Stripe|zahlungsarten/i, "Preise.tsx zeigt wieder Zahlungsarten");
  const fuss = ohneKommentare(readFileSync(path.join(SITE, "components", "Fuss.tsx"), "utf8"));
  assert.match(fuss, /ZAHLUNGSARTEN\.map/, "die Fusszeile zeigt die Zahlungsarten nicht");
});

function seiten(dir, aus = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== "_next") seiten(p, aus);
    } else if (n.endsWith(".html")) aus.push(p);
  }
  return aus;
}

test("im Export: jede Seite zeigt alle Logos in der Fusszeile, mit Namen und fester Grösse", { skip: ohneBau }, () => {
  const alle = seiten(OUT);
  assert.ok(alle.length > 10, "kaum Seiten im Export");
  for (const p of alle) {
    const name = path.relative(OUT, p).split(path.sep).join("/");
    // Die LETZTE <footer> ist die der Seite: ein Wissensartikel hat davor seinen eigenen.
    const html = readFileSync(p, "utf8");
    const ab = html.lastIndexOf("<footer");
    const fuss = ab < 0 ? "" : html.slice(ab, html.indexOf("</footer>", ab) + "</footer>".length);
    assert.ok(fuss, `${name}: keine Fusszeile`);
    assert.match(fuss, />Bezahlen mit</, `${name}: „Bezahlen mit“ fehlt`);
    for (const z of ZAHLUNGSARTEN) {
      const bild = new RegExp(`<img[^>]*src="/zahlung/${z.datei}"[^>]*>`).exec(fuss)?.[0];
      assert.ok(bild, `${name}: ${z.name} fehlt in der Fusszeile`);
      assert.match(bild, new RegExp(`alt="${z.name}"`), `${name}: ${z.name} ohne Namen für Vorleser`);
      assert.match(bild, /width="38"/, `${name}: ${z.name} ohne feste Breite — die Zeile springt beim Laden`);
      assert.match(bild, /height="24"/, `${name}: ${z.name} ohne feste Höhe — die Zeile springt beim Laden`);
    }
    // Die Datei, auf die die Seite zeigt, liegt auch im Export.
    for (const z of ZAHLUNGSARTEN) assert.ok(existsSync(path.join(OUT, "zahlung", z.datei)), `out/zahlung/${z.datei} fehlt`);
  }
});
