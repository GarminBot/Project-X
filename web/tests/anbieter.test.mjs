// Eine Kontaktadresse, ueberall dieselbe (Entscheid vom 24.09.2026).
//
// Vorher standen drei nebeneinander: die private iCloud-Adresse in den
// Rechtstexten, info@ als Antwortadresse der Mails, hallo@ auf der Website.
// lib/anbieter.ts ist die Stelle im Code; die Texte nennen dieselben Angaben,
// und dieser Test haelt sie gleich — auch die Dateien der Website.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANBIETER, anbieterZeile } from "../lib/anbieter.ts";

const lies = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const ADRESSE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

test("die Rechtstexte nennen genau EINE Mailadresse, die aus lib/anbieter.ts", () => {
  for (const datei of ["content/impressum.md", "content/datenschutz.md", "content/agb.md"]) {
    const adressen = [...new Set(lies(datei).match(ADRESSE) ?? [])];
    assert.ok(adressen.length > 0, `${datei} nennt gar keine Adresse`);
    assert.deepEqual(adressen, [ANBIETER.mail], `${datei}: ${adressen.join(", ")}`);
  }
});

test("Impressum und Datenschutz nennen Firma und Adresse wie lib/anbieter.ts", () => {
  for (const datei of ["content/impressum.md", "content/datenschutz.md"]) {
    const t = lies(datei);
    for (const teil of [ANBIETER.firma, ANBIETER.strasse, ANBIETER.ort]) assert.ok(t.includes(teil), `${datei} ohne „${teil}“`);
  }
  assert.equal(anbieterZeile(), `${ANBIETER.firma}, ${ANBIETER.strasse}, ${ANBIETER.ort}, ${ANBIETER.land}`);
});

test("Website und security.txt nennen dieselbe Adresse", () => {
  const kontakt = /^mail:\s*(\S+)\s*$/m.exec(lies("../site/content/kontakt.md"))?.[1];
  assert.equal(kontakt, ANBIETER.mail, "site/content/kontakt.md (Fusszeile und strukturierte Daten der Website)");
  for (const datei of ["public/.well-known/security.txt", "../site/public/.well-known/security.txt"]) {
    assert.match(lies(datei), new RegExp(`^Contact: mailto:${ANBIETER.mail.replace(/\./g, "\\.")}$`, "m"), datei);
  }
});

test("die Antwortadresse der Mails kommt aus lib/anbieter.ts, nicht aus einem zweiten Text", () => {
  const quelle = lies("lib/mail.ts");
  assert.match(quelle, /process\.env\.MAIL_ANTWORT_AN\?\.trim\(\) \|\| ANBIETER\.mail/);
  assert.doesNotMatch(quelle, /"info@sniixx\.com"/, "die Adresse steht als eigener Text in lib/mail.ts");
});
