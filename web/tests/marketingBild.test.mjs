// Jede Vorlage der Marketing-Bilder rendert wirklich — in beiden Formaten.
//
// WARUM: Satori (next/og) wirft erst beim Rendern, nicht beim Bauen. Ein
// <div> mit mehreren Kindknoten ohne display: flex laesst die Antwort mitten
// im Strom abreissen: der Status ist schon 200, das Bild kommt nie an. Am
// 09.10.2026 so in der Vorlage "liste" gefunden (Sichtpruefung) — jede
// Listen-Folie eines Instagram-Karussells waere gescheitert, und weder tsc,
// Lint noch `next build` sehen das.
//
// Die Route ist JSX mit "@/"-Pfaden, deshalb rendert ein Helfer unter tsx
// (tests/marketingBildRender.mjs); das Netz ist dort abgefangen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const roh = execFileSync(process.execPath, ["--import", "tsx", "tests/marketingBildRender.mjs"], {
  cwd: WEB,
  encoding: "utf8",
  timeout: 240_000,
  stdio: ["ignore", "pipe", "pipe"],
});
const { ergebnis, ohneSignatur, abrufe, vorlageJpeg, eigen } = JSON.parse(roh.trim().split("\n").at(-1));

const MASSE = { hoch: [1080, 1350], quadrat: [1080, 1080] };

test("alle sechs Vorlagen in beiden Formaten", () => {
  assert.deepEqual(
    ergebnis.map((e) => `${e.vorlage}/${e.format}`).sort(),
    ["foto", "liste", "screenshot", "titel", "zahl", "zitat"].flatMap((v) => [`${v}/hoch`, `${v}/quadrat`]).sort(),
  );
});

for (const vorlage of ["titel", "zahl", "liste", "zitat", "screenshot", "foto"]) {
  test(`Vorlage ${vorlage}: ein ganzes PNG in der richtigen Groesse`, () => {
    for (const e of ergebnis.filter((x) => x.vorlage === vorlage)) {
      assert.equal(e.fehler, undefined, `${vorlage}/${e.format} bricht beim Rendern ab: ${e.fehler}`);
      assert.equal(e.status, 200);
      assert.equal(e.png, true, `${vorlage}/${e.format} ist kein PNG`);
      assert.deepEqual([e.breite, e.hoehe], MASSE[e.format]);
    }
  });
}

test("Screenshot und Foto holen ihr Bild von der Website (der Weg ueber sharp laeuft mit)", () => {
  assert.ok(abrufe.some((u) => /\/bilder\/plan-woche-hell\.webp$/.test(u)), abrufe.join(", "));
  assert.ok(abrufe.some((u) => /\/fotos\/panorama-\d+\.webp$/.test(u)), abrufe.join(", "));
});

test("ohne gueltige Signatur kein Bild", () => {
  assert.equal(ohneSignatur, 403);
});

test("Fuer Instagram als JPEG — Instagram nimmt nichts anderes", () => {
  assert.equal(vorlageJpeg.status, 200);
  assert.equal(vorlageJpeg.typ, "image/jpeg");
  assert.equal(vorlageJpeg.jpeg, true, "die Bytes sind ein JPEG, nicht nur der Kopf");
});

test("Eigene Folie (Claude Code): genau das hochgeladene PNG, als JPEG fuer Instagram, nur in ihrem Format", () => {
  assert.ok(eigen, "der Render-Helfer lief ohne lokale Datenbank");
  assert.equal(eigen.png, true, "byte-gleich das gespeicherte PNG");
  assert.equal(eigen.jpeg, true);
  assert.equal(eigen.jpegTyp, "image/jpeg");
  assert.equal(eigen.falschesFormat, 404, "ein Hochformat-Bild gibt es nicht als Quadrat");
});
