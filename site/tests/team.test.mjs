// Die Menschen hinter Sniixx (seit 18.10.2026).
//
// Fynn: "es kommt auf der ganzen Seite kein Mensch vor … Leute brauchen echte
// Menschen". Entschieden: voller Name und Foto, Erich Kohler als Mitgründer.
// Der Test hält fest, dass beide auf der Startseite und auf /ueber stehen,
// dass eine Karte ohne Foto Initialen zeigt statt eines kaputten Bildes, und
// dass im Team-Text keine Adresse steht.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { abschnitte, trenneKopf } from "../lib/kopf.ts";
import { mitgliedAus, teamAus } from "../lib/team.ts";

const SITE = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const lies = (p) => readFileSync(path.join(SITE, p), "utf8");

const { kopf, text } = trenneKopf(lies("content/team.md"));
const ohneFoto = () => false;

test("Fynn Zumstein und Erich Kohler stehen mit Rolle und Text im Team", () => {
  assert.ok(kopf.titel, "kein Titel");
  const team = teamAus(abschnitte(text).teile, ohneFoto);
  const nach = Object.fromEntries(team.map((m) => [m.name, m]));
  assert.equal(nach["Fynn Zumstein"]?.rolle, "Gründer");
  assert.equal(nach["Erich Kohler"]?.rolle, "Mitgründer");
  assert.match(nach["Erich Kohler"].text, /über 30 Jahre/i, "die Erfahrung, die Fynn genannt hat");
  for (const m of team) assert.ok(m.text.length > 30, `${m.name}: kein richtiger Text`);
});

test("im Team-Text steht keine Adresse und kein Wohnort", () => {
  // Dieselbe Grenze wie tests/inhaber.test.mjs: die Anschrift gehört ins Impressum.
  assert.doesNotMatch(text, /Haltenstrasse|5444|Künten|Kuenten|Aargau/i);
});

test("ohne Foto Initialen, mit Foto das Foto — nie ein leerer Rahmen", () => {
  const ohne = mitgliedAus("Fynn Zumstein", "rolle: Gründer\nfoto: fynn\n\nText über Fynn.", ohneFoto);
  assert.equal(ohne.foto, null);
  assert.equal(ohne.initialen, "FZ");
  const mit = mitgliedAus("Erich Kohler", "rolle: Mitgründer\nfoto: erich\n\nText über Erich.", (n) => n === "erich");
  assert.equal(mit.foto, "erich");
  assert.equal(mit.text, "Text über Erich.");
  // Ein Dateiname mit Pfadteilen wird nie zum Bild.
  assert.equal(mitgliedAus("X Y", "rolle: R\nfoto: ../geheim\n\nText.", () => true).foto, null);
  assert.throws(() => mitgliedAus("X Y", "foto: x\n\nText.", ohneFoto), /rolle/);
  assert.throws(() => mitgliedAus("X Y", "rolle: R", ohneFoto), /kein Text/);
});

test("Startseite und /ueber zeigen das Team", () => {
  assert.match(lies("app/page.tsx"), /<TeamAbschnitt \/>/, "die Startseite hat den Team-Abschnitt verloren");
  const ueber = lies("app/ueber/page.tsx");
  assert.match(ueber, /inhalt\("team\.md"\)/);
  assert.match(ueber, /<Team mitglieder=\{mitglieder\} \/>/);
});

const OUT = path.join(SITE, "out");
const gebaut = existsSync(path.join(OUT, "index.html")) && existsSync(path.join(OUT, "ueber.html"));

test("im Export stehen beide Namen auf der Startseite und auf /ueber", { skip: gebaut ? false : "out/ fehlt — erst `npm run build`" }, () => {
  for (const seite of ["index.html", "ueber.html"]) {
    const html = readFileSync(path.join(OUT, seite), "utf8");
    assert.ok(html.includes("Fynn Zumstein"), `${seite}: Fynn Zumstein fehlt`);
    assert.ok(html.includes("Erich Kohler"), `${seite}: Erich Kohler fehlt`);
  }
});
