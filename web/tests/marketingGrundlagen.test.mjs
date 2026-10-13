// Marke & Recht im Code: was nach aussen geht, nennt die internen
// Trainingsgrundlagen nie und uebernimmt sie nie woertlich (13.10.2026,
// lib/internesWissen.ts nenntGrundlagen, lib/marketing/grundlagenSchutz.ts).
// Die Rollen sollen sie lesen — das Werkzeug bleibt, nur der Ausgang ist zu.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pruefeText, urteil } from "../lib/marketing/pruefung.ts";
import { WOERTLICH_AB, woertlichAusGrundlagen } from "../lib/marketing/grundlagenSchutz.ts";
import { fullFrameworkDoc } from "../lib/frameworkDoc.ts";
import { nenntGrundlagen } from "../lib/internesWissen.ts";
import { ROLLEN } from "../lib/marketing/rollen.ts";
import { eintragVon } from "../lib/marketing/aktionen.ts";
import { artikelDatei } from "../lib/marketing/plattformen/github.ts";

const WEB = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const JETZT = new Date("2026-10-13T08:00:00Z");
const grundlagenBefunde = (text, art = "artikel") =>
  pruefeText(text, { art, jetzt: JETZT }).filter((b) => /Trainingsgrundlagen/.test(b.regel));

test("ein Text, der die Grundlagen nennt, wird gesperrt — in jeder Form", async (t) => {
  for (const text of [
    "Laut unserem Referenzdokument kommt nach drei Aufbauwochen eine Entlastungswoche.",
    "Der Reiz rotiert bewusst (R-52), damit sich der Körper nicht gewöhnt.",
    "So steht es in Abschnitt 2: drei Bereiche reichen.",
    "Hinter Sniixx liegen 81 nummerierte Regeln.",
    "Ein Plan, der sich anpasst — nach Regeln, die du nachlesen kannst.",
    "Unser Trainings-Framework rechnet jeden Morgen nach.",
    "Jede Aussage mit Regelnummer belegt.",
  ]) {
    await t.test(text.slice(0, 50), () => {
      const b = grundlagenBefunde(text, "instagram");
      assert.equal(b.length, 1, text);
      assert.equal(b[0].stufe, "sperren");
      assert.equal(urteil(pruefeText(text, { art: "instagram", jetzt: JETZT })), "sperren");
    });
  }
});

/** Woerter so gezaehlt wie in grundlagenSchutz.ts: "2026-08-10" sind drei. */
const woerter = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

/** Ein echter Satz aus dem Dokument — der erste Absatz des Abschnitts 2 mit mindestens zwoelf Woertern. */
function satzAusDemDokument() {
  const ab = fullFrameworkDoc().split(/^## 2\./m)[1];
  assert.ok(ab, "Abschnitt 2 nicht gefunden");
  for (const zeile of ab.split("\n")) {
    const z = zeile.trim();
    if (!z || z.startsWith("|") || z.startsWith("#") || z.startsWith(">")) continue;
    const w = woerter(z);
    if (w.length >= 12) return w.slice(0, 12).join(" ");
  }
  throw new Error("kein Absatz im Dokument gefunden");
}

test(`ein Satz im Wortlaut wird gesperrt — ab ${WOERTLICH_AB} Woertern am Stueck`, () => {
  const satz = satzAusDemDokument();
  const text = `Was im Training wirklich zählt. ${satz} Und genau das rechnet Sniixx jeden Tag nach.`;
  assert.ok(woertlichAusGrundlagen(text), "der kopierte Satz muss gefunden werden");
  const b = grundlagenBefunde(text);
  assert.equal(b.length, 1);
  assert.match(b[0].regel, /wörtlich/);
});

test("sieben Woerter am Stueck sind noch keine Kopie", () => {
  const sieben = satzAusDemDokument().split(" ").slice(0, 7).join(" ");
  const text = `${sieben} xylophon quarkbrot zebrastreifen, sagt niemand.`;
  assert.equal(woertlichAusGrundlagen(text), null);
});

test("die veroeffentlichten Wissensartikel bestehen die Pruefung der Grundlagen", () => {
  const ordner = path.join(WEB, "..", "site", "content", "wissen");
  const dateien = readdirSync(ordner).filter((n) => n.endsWith(".md"));
  assert.ok(dateien.length >= 2);
  for (const name of dateien) {
    const text = readFileSync(path.join(ordner, name), "utf8");
    assert.deepEqual(grundlagenBefunde(text), [], name);
  }
});

test("die Rollen duerfen lesen — und wissen, dass nichts davon hinausgeht", () => {
  for (const id of ["seo", "social"]) {
    const rolle = ROLLEN.find((r) => r.id === id);
    assert.match(rolle.auftrag, /regeln_lesen/, `${id}: soll weiter lesen`);
    assert.match(rolle.auftrag, /intern/i, `${id}: die Grenze fehlt`);
    assert.doesNotMatch(rolle.auftrag, /mit Regel-Nummer aus dem Referenzdokument|Trainingswissen aus dem Referenzdokument/);
  }
});

test("ein Artikel traegt keine Regelnummern mehr — weder im Schema noch in der Datei", () => {
  const artikel = eintragVon("website.artikel");
  const roh = { slug: "test-artikel", titel: "Ein Titel mit genug Zeichen", beschreibung: "B".repeat(60), suchbegriff: "test", markdown: "x".repeat(2600), bild: "hero", regeln: ["R-14"] };
  const geprueft = artikel.schema.parse(roh);
  assert.equal("regeln" in geprueft, false, "ein mitgeschicktes Feld faellt weg");
  const datei = artikelDatei({ titel: "T", beschreibung: "B", suchbegriff: "s", markdown: "# M", datum: "2026-10-13" });
  assert.doesNotMatch(datei, /^regeln:/m);
});

test("nenntGrundlagen sieht keine Gesundheits- oder Streckentexte als Verweis", () => {
  for (const text of [
    "Nach dem Swiss-US Data Privacy Framework, soweit zertifiziert.",
    "Der zweite Teil der Strecke steigt an, danach flach.",
    "Ruhepuls 46, HRV 50.2 ms — sauber in Zone 2.",
  ]) {
    assert.equal(nenntGrundlagen(text), null, text);
  }
});
