// Ein `git checkout` durfte keine Tests mehr kippen.
//
// ── DER FEHLALARM ──────────────────────────────────────────────────────────
// Dieses Projekt prueft an Dutzenden Stellen den QUELLTEXT auf exakte
// Zeichenketten. Manche dieser Muster gehen ueber mehrere Zeilen. Im Commit
// liegt alles mit LF — aber `core.autocrlf` steht auf dieser Maschine auf
// true, und dann schreibt JEDES `git checkout -- <datei>` CRLF in den
// Arbeitsbaum.
//
// Am 26.08.2026 hat genau das zwei Behauptungen in
// tests/kleineBefunde.test.mjs scheitern lassen, mit der Meldung "der zweite
// Verbraucher wurde mitveraendert" — obwohl sich kein einziges Zeichen
// geaendert hatte. Der Code war korrekt, die Messung war es nicht. Dieselbe
// Familie wie die anderen Diagnose-Fehlgriffe in diesem Projekt: nicht "es
// gibt keine Diagnose", sondern die Diagnose misst das Falsche.
//
// `.gitattributes` mit eol=lf beseitigt die Ursache, ohne am gespeicherten
// Inhalt etwas zu aendern (der ist bereits LF). Dieser Test haelt sie fest.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const CRLF = "\r\n";

test(".gitattributes erzwingt LF im Arbeitsbaum", () => {
  let s;
  try {
    s = readFileSync(new URL("../../.gitattributes", import.meta.url), "utf8");
  } catch {
    assert.fail(".gitattributes fehlt — ein git checkout schreibt dann wieder CRLF und kippt die Quelltext-Tests");
  }
  assert.match(s, /eol=lf/, ".gitattributes erzwingt kein LF");
});

test("die Dateien mit zeilenuebergreifenden Quelltext-Pruefungen sind LF", () => {
  // BEWUSST NUR DIESE. Rund 25 Dateien im Repo tragen seit Langem CRLF, ohne
  // dass es je gestoert haette — die Tests, die sie lesen, pruefen einzeilige
  // Muster, und die sind gegen Zeilenenden unempfindlich. Sie alle jetzt zu
  // normalisieren waere ein grosser Diff ohne inhaltliche Aenderung; die
  // .gitattributes oben erledigt das beim naechsten Auschecken von selbst.
  //
  // Hier steht nur, wogegen ein Test ein mehrzeiliges Muster haelt.
  const kandidaten = ["../lib/coach.ts"];
  const kaputt = kandidaten.filter((p) =>
    readFileSync(new URL(p, import.meta.url), "latin1").includes(CRLF),
  );
  assert.deepEqual(
    kaputt,
    [],
    `CRLF im Arbeitsbaum: ${kaputt.join(", ")} — auf LF normalisieren, sonst schlagen Quelltext-Tests grundlos fehl`,
  );
});

test("der Pfad stimmt — sonst waere der Test still gruen", () => {
  // Gegenprobe: ein Tippfehler im Pfad wuerde die Pruefung oben lautlos
  // wirkungslos machen, weil filter() dann nie etwas findet.
  assert.throws(() => readFileSync(new URL("../lib/gibtesnicht.ts", import.meta.url)));
  assert.ok(readFileSync(new URL("../lib/coach.ts", import.meta.url), "utf8").length > 1000);
  assert.ok(readdirSync(new URL("../tests", import.meta.url)).length > 50);
});
