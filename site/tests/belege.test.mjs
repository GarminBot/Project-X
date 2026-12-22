// „Was du nachprüfen kannst“ auf /ueber (content/belege.md, seit 18.10.2026).
//
// Die Seite soll „sehr glaubwürdig rüber kommen“ (Fynn) — glaubwürdig ist nur,
// was am Ort des Links wirklich steht. Deshalb liest dieser Test für jede
// Aussage an ihrem Beleg nach: ändert jemand das Impressum, die
// Datenschutzerklärung oder die Preise, wird die Kachel hier rot, statt still
// etwas zu behaupten, das nicht mehr gilt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abschnitte, trenneKopf } from "../lib/kopf.ts";
import { belegeAus } from "../lib/belege.ts";
import { ZAHLEN } from "../lib/zahlen.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const WEB = path.join(SITE, "..", "web");
const roh = readFileSync(path.join(SITE, "content", "belege.md"), "utf8");
const { kopf, text } = trenneKopf(roh);
const belege = belegeAus(abschnitte(text).teile);
const nach = Object.fromEntries(belege.map((b) => [b.titel, b]));
const lies = (...p) => readFileSync(path.join(...p), "utf8");
const IMPRESSUM = lies(WEB, "content", "impressum.md");
const DATENSCHUTZ = lies(WEB, "content", "datenschutz.md");
const PREISE = lies(SITE, "content", "preise.md");

test("sechs Aussagen, jede mit Satz und einem Beleg auf eine eigene Seite", () => {
  assert.ok(kopf.titel, "kein Titel");
  assert.equal(belege.length, 6, "das Raster hat drei Spalten — sechs Kacheln füllen es");
  for (const b of belege) {
    assert.match(b.ziel, /^\/[a-z]/, `${b.titel}: Beleg ${b.ziel}`);
    assert.ok(b.text.length > 40, `${b.titel}: kein richtiger Satz`);
    const seite = b.ziel.split("#")[0].slice(1);
    assert.ok(existsSync(path.join(SITE, "app", seite, "page.tsx")), `${b.titel}: ${b.ziel} gibt es nicht`);
  }
});

test("der Leser bricht laut ab: ohne Beleg, mit fremdem Beleg, ohne Satz", () => {
  assert.throws(() => belegeAus([{ titel: "X", text: "Nur ein Satz ohne Beleg." }]), /link:/);
  assert.throws(() => belegeAus([{ titel: "X", text: "link: https://example.com | Fremd\n\nSatz." }]), /keine eigene Seite/);
  assert.throws(() => belegeAus([{ titel: "X", text: "link: //example.com | Fremd\n\nSatz." }]), /keine eigene Seite/);
  assert.throws(() => belegeAus([{ titel: "X", text: "link: /impressum | Impressum" }]), /kein Satz/);
  assert.deepEqual(belegeAus([{ titel: "X", text: "link: /preise#oben | Zu den Preisen\n\nSatz." }]), [
    { titel: "X", text: "Satz.", ziel: "/preise#oben", linkText: "Zu den Preisen" },
  ]);
});

test("jede Aussage steht dort, wohin ihr Link zeigt", () => {
  const firma = nach["Eine echte Firma"];
  assert.equal(firma?.ziel, "/impressum");
  assert.match(IMPRESSUM, /Einzelfirma nach Schweizer Recht/);
  assert.match(IMPRESSUM, /Inhaber: \*\*/);

  const daten = nach["Deine Daten liegen in Zürich"];
  assert.equal(daten?.ziel, "/datenschutz");
  assert.match(DATENSCHUTZ, /Die Datenbank läuft bei \*\*Supabase\*\* \(Supabase Inc\.\) im Rechenzentrum \*\*Zürich, Schweiz\*\*/, "die Datenbank steht nicht mehr in Zürich — die Kachel auf /ueber anpassen");
  assert.match(DATENSCHUTZ, /alle deine Daten als Datei herunterladen — jederzeit, ohne Anfrage/);
  assert.match(DATENSCHUTZ, /\*\*Löschung:\*\* ebenfalls auf der Profilseite/);

  const regeln = nach["Regeln statt Bauchgefühl"];
  assert.equal(regeln?.ziel, "/wissenschaft#grundsaetze");
  assert.match(lies(SITE, "app", "wissenschaft", "page.tsx"), /<section id="grundsaetze"/, "/wissenschaft hat den Anker #grundsaetze nicht mehr");

  const medizin = nach["Keine medizinische App"];
  assert.equal(medizin?.ziel, "/impressum");
  assert.match(IMPRESSUM, /keine medizinische Anwendung\*\*, stellt keine Diagnosen und ersetzt keinen Arzt/);

  const testen = nach["Ohne Risiko testen"];
  assert.equal(testen?.ziel, "/preise");
  assert.match(testen.text, /\{\{probezeit_tage\}\} Tage kostenlos, ohne Karte/);
  assert.match(PREISE, /\{\{probezeit_tage\}\} Tage kostenlos, ohne Karte/);
  assert.match(PREISE, /Kündbar jederzeit zum Ende der laufenden Periode/);

  const cookie = nach["Kein Cookie, kein Werbe-Tracker"];
  assert.equal(cookie?.ziel, "/datenschutz");
  assert.match(DATENSCHUTZ, /kein Pixel, kein Skript einer Werbeplattform/);
  assert.match(lies(SITE, "components", "Fuss.tsx"), /setzt kein Cookie/);
});

test("Zahlen kommen aus dem Code, nie getippt", () => {
  // lib/zahlen.ts füllt die Platzhalter beim Bauen aus web/lib (Preis, Probezeit).
  // Die heutigen Zahlen aus dem Code und die frueheren (Probezeit 30 bis zum
  // 05.11.2026, Preise 39 und 399 CHF bis zum 20.11.2026): weder die einen
  // noch die anderen duerfen hier getippt stehen.
  const zahlen = [ZAHLEN.probezeit_tage, ZAHLEN.preis_monat, ZAHLEN.preis_jahr, 30, 39, 399];
  assert.doesNotMatch(text, new RegExp(`\\b(${zahlen.join("|")})\\b`), "eine getippte Zahl in content/belege.md — Platzhalter nehmen");
});

const OUT = path.join(SITE, "out");
const gebaut = existsSync(path.join(OUT, "ueber.html"));

test("im Export: sechs Kacheln mit gefüllten Zahlen und ihren Links", { skip: gebaut ? false : "out/ fehlt — erst `npm run build`" }, () => {
  const html = readFileSync(path.join(OUT, "ueber.html"), "utf8");
  assert.ok(!html.includes("{{"), "ein Platzhalter blieb ungefüllt");
  const band = /<section id="nachpruefen"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
  assert.ok(band, "der Abschnitt #nachpruefen fehlt");
  for (const b of belege) {
    assert.ok(band.includes(`href="${b.ziel}"`), `${b.titel}: Link ${b.ziel} fehlt`);
    assert.ok(band.includes(b.titel), `${b.titel}: Titel fehlt`);
  }
  assert.match(band, /\d+ Tage kostenlos, ohne Karte\. Danach \d+ CHF im Monat/);
});
