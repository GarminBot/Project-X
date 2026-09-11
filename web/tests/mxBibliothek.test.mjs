// R-54 / Abschnitt 16.4.7: die On-Bike-Trainingsbibliothek MX01 bis MX12.

import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

import { frameworkSection } from "../lib/frameworkDoc.ts";
import {
  CARDIO_VORLAST_TAGE,
  MX_BIBLIOTHEK,
  MX_SICHERHEIT,
  MX_ZWECK,
  mxBibliothekBlock,
  mxSessionHinweis,
} from "../lib/mxBibliothek.ts";
import { buildFrameworkContext } from "../lib/framework.ts";

test("der Katalog im Code deckt sich mit der Tabelle im Dokument", () => {
  // Zwei Kopien derselben Liste driften auseinander — deshalb wird hier die
  // Dokumenttabelle gelesen und Zeile fuer Zeile gegen den Code gehalten.
  const sechzehn = frameworkSection(16)?.inhalt ?? "";
  const zeilen = sechzehn.split("\n").map((z) => z.trim());

  for (const b of MX_BIBLIOTHEK) {
    const zeile = zeilen.find((z) => z.startsWith("| " + b.id + " |"));
    assert.ok(zeile, `${b.id} steht nicht in der Dokumenttabelle`);
    // Der NAME muss uebereinstimmen — beim Protokoll erlaubt der Code
    // Umlaut-Transliteration, deshalb wird es nicht Zeichen fuer Zeichen
    // verglichen.
    assert.ok(
      zeile.includes(b.name),
      `${b.id}: der Code nennt ihn "${b.name}", das Dokument nicht`,
    );
  }

  // Und die Gegenrichtung: keine Zeile im Dokument ohne Eintrag im Code.
  const imDokument = zeilen
    .filter((z) => /^\| MX\d\d \|/.test(z))
    .map((z) => z.slice(2, 6));
  const imCode = new Set(MX_BIBLIOTHEK.map((b) => b.id));
  for (const id of imDokument) {
    assert.ok(imCode.has(id), `${id} steht im Dokument, aber nicht im Code`);
  }
  assert.equal(imDokument.length, MX_BIBLIOTHEK.length);
});

test("jeder Zweck zeigt auf Bausteine, die es gibt", () => {
  const ids = new Set(MX_BIBLIOTHEK.map((b) => b.id));
  for (const [zweck, liste] of Object.entries(MX_ZWECK)) {
    assert.ok(liste.length > 0, `${zweck} hat keinen Baustein`);
    for (const id of liste) assert.ok(ids.has(id), `${zweck} nennt ${id}, den es nicht gibt`);
  }
  // Jeder Baustein muss mindestens einen Zweck haben, sonst ist er im
  // Katalog, aber fuer die Auswahl unerreichbar.
  const zugeordnet = new Set(Object.values(MX_ZWECK).flat());
  for (const b of MX_BIBLIOTHEK) {
    assert.ok(zugeordnet.has(b.id), `${b.id} ist keinem Zweck zugeordnet`);
  }
});

test("die Sicherheitsregel steht im Block — woertlich", () => {
  const block = mxBibliothekBlock();
  assert.ok(block.includes(MX_SICHERHEIT), "Sicherheitsregel fehlt im Block");
  assert.match(MX_SICHERHEIT, /NIEMALS/);
  assert.match(MX_SICHERHEIT, /Brems-/);
  // Race Motos bleiben der Kern — sonst liest das Modell die Drills als Ersatz.
  assert.match(block, /MX09.*KERN|KERN.*MX09/s);
});

test("nur der MX-Athlet bekommt die Bibliothek", () => {
  const phase = { label: "Aufbau", focus: "Grundlage" };
  const mx = buildFrameworkContext("mx", "amateur", phase, [], "2026-09-11");
  assert.match(mx, /MX01/);
  assert.match(mx, /MX12/);
  assert.ok(mx.includes(MX_SICHERHEIT));

  // Ein Laeufer darf davon nichts sehen — der Block geht in JEDEN Kontext.
  const lauf = buildFrameworkContext("laufsport", "amateur", phase, [], "2026-09-11");
  assert.doesNotMatch(lauf, /MX01/);
  assert.doesNotMatch(lauf, /Race Moto/);
});

test("hohe Cardio-Vorlast schlaegt Technik vor — ohne die Motos zu streichen", () => {
  const h = mxSessionHinweis({ lastLetzteTage: 300, normLetzteTage: 200, ueberlastung: "ok" });
  assert.ok(h, "kein Hinweis bei 50 % ueber der Norm");
  assert.match(h, /Technik|Starts/);
  assert.match(h, /MX01-MX06/);
  // Der entscheidende Halbsatz: es ist KEINE Reduktion (R-53).
  assert.match(h, /keine Reduktion/);
  assert.match(h, /ZUSAETZLICHEN/);
});

test("normale Vorlast, Ueberlastung oder fehlende Norm ergeben keinen Hinweis", () => {
  assert.equal(mxSessionHinweis({ lastLetzteTage: 200, normLetzteTage: 200, ueberlastung: "ok" }), null);
  assert.equal(mxSessionHinweis({ lastLetzteTage: 250, normLetzteTage: 200, ueberlastung: "ok" }), null,
    "25 % ueber der Norm ist noch normal");

  // Bei "reduzieren" gilt die Downgrade-Leiter aus R-47, und die ist
  // strenger. Zwei Empfehlungen nebeneinander waeren ein Widerspruch.
  assert.equal(
    mxSessionHinweis({ lastLetzteTage: 400, normLetzteTage: 200, ueberlastung: "reduzieren" }),
    null,
  );
  // Ohne Vergleichsbasis wird nichts behauptet.
  assert.equal(mxSessionHinweis({ lastLetzteTage: 400, normLetzteTage: 0, ueberlastung: "ok" }), null);
});

test("das Vorlast-Fenster ist so lang wie das Dokument sagt", () => {
  // 16.4.7 nennt "48-72h" — drei Tage.
  assert.equal(CARDIO_VORLAST_TAGE, 3);
});

test("der Hinweis ist im Athletenkontext verdrahtet, nicht nur gebaut", () => {
  // Eine reine Funktion ohne Aufrufer ist von einer fehlenden nicht zu
  // unterscheiden — adaptiveControlSection() steht seit Wochen ungenutzt im
  // Projekt, ohne dass es jemandem auffiel.
  const s = readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8");
  assert.ok(s.includes("mxSessionHinweis("), "coach.ts ruft mxSessionHinweis nicht auf");
  assert.ok(s.includes("const mxHinweis ="), "kein mxHinweis-Block in coach.ts");
  // Und das Ergebnis muss in der Ausgabe landen, sonst rechnet er ins Leere.
  const i = s.lastIndexOf("return " + String.fromCharCode(96));
  assert.ok(i > 0, "kein Template fuer die Ausgabe gefunden");
  assert.ok(s.slice(i).includes("${mxHinweis"), "mxHinweis wird nicht ausgegeben");
});
