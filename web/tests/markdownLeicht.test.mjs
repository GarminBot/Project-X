// Der Markdown-Leser fuer /framework — geprueft an genau den Formen, die
// in den beiden Referenzdokumenten vorkommen, plus den Fallen, die ein
// Trainingsdokument stellt ("3 * 4 Runden" ist kein Kursiv-Marker).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inline, nurText, parseMarkdown } from "../lib/markdownLeicht.ts";

test("fett und code im Fliesstext, ein einzelnes Sternchen bleibt Text", () => {
  const t = inline("Mo **HIT** und `BMR = 10 × kg` bei 3 * 4 Runden");
  assert.deepEqual(t, [
    { art: "text", text: "Mo " },
    { art: "fett", text: "HIT" },
    { art: "text", text: " und " },
    { art: "code", text: "BMR = 10 × kg" },
    { art: "text", text: " bei 3 * 4 Runden" },
  ]);
  assert.equal(nurText(t), "Mo HIT und BMR = 10 × kg bei 3 * 4 Runden");
});

test("Tabelle: Kopf, Ausrichtungszeile weg, Zellen mit Auszeichnung", () => {
  const b = parseMarkdown("| ID | Aktion |\n|---|:---:|\n| R-01 | **HIT-Block** (70 %) |\n| R-02 | Deload |");
  assert.equal(b.length, 1);
  const t = b[0];
  assert.equal(t.art, "tabelle");
  assert.deepEqual(t.kopf.map(nurText), ["ID", "Aktion"]);
  assert.equal(t.zeilen.length, 2);
  assert.equal(t.zeilen[0][1][0].art, "fett");
  assert.deepEqual(t.zeilen[1].map(nurText), ["R-02", "Deload"]);
});

test("Tabelle ohne Ausrichtungszeile hat keinen Kopf", () => {
  const [t] = parseMarkdown("| a | b |\n| c | d |");
  assert.equal(t.art, "tabelle");
  assert.equal(t.kopf.length, 0);
  assert.equal(t.zeilen.length, 2);
});

test("Listen: verschachtelt ueber Einrueckung, nummeriert und nicht, Fortsetzungszeile", () => {
  const [b] = parseMarkdown(
    "1. Zyklus-Plan ist der Default.\n2. Check:\n   - Maenner: `x`\n   - **Wichtig:** Alter\n     ist Pflicht.\n3. Ende",
  );
  assert.equal(b.art, "liste");
  assert.equal(b.liste.art, "ol");
  assert.equal(b.liste.punkte.length, 3);
  const kinder = b.liste.punkte[1].kinder;
  assert.ok(kinder);
  assert.equal(kinder.art, "ul");
  assert.equal(kinder.punkte.length, 2);
  assert.equal(nurText(kinder.punkte[1].inhalt), "Wichtig: Alter ist Pflicht.");
  assert.equal(b.liste.punkte[2].kinder, null);
});

test("Ueberschrift, Trennlinie, Codeblock und zusammengefuegter Absatz", () => {
  const b = parseMarkdown("### 0.1 Wochendosierung\nErste Zeile\nzweite Zeile\n\n---\n\n```\nTSB = CTL - ATL\n  eingerueckt\n```\nDanach");
  assert.deepEqual(
    b.map((x) => x.art),
    ["h3", "p", "hr", "code", "p"],
  );
  assert.equal(nurText(b[0].inhalt), "0.1 Wochendosierung");
  assert.equal(nurText(b[1].inhalt), "Erste Zeile zweite Zeile");
  assert.equal(b[3].text, "TSB = CTL - ATL\n  eingerueckt");
});

test("die echten Dokumente laufen ohne Rest durch: kein Absatz beginnt mit | oder ###", () => {
  for (const datei of ["docs/TRAININGSWISSENSCHAFT.md", "docs/TRAININGSWISSENSCHAFT-ATHLETINNEN.md"]) {
    const text = readFileSync(new URL(`../${datei}`, import.meta.url), "utf8");
    const bloecke = parseMarkdown(text.replace(/^## .*$/gm, ""));
    const absaetze = bloecke.filter((b) => b.art === "p").map((b) => nurText(b.inhalt));
    const rest = absaetze.filter((t) => /^(\||###|- |\d+\. )/.test(t));
    assert.deepEqual(rest, [], `${datei}: ${rest.slice(0, 3).join(" // ")}`);
    assert.ok(bloecke.some((b) => b.art === "tabelle"), `${datei}: keine Tabelle erkannt`);
    assert.ok(bloecke.some((b) => b.art === "liste"), `${datei}: keine Liste erkannt`);
    // Jede Tabellenzeile hat so viele Zellen wie der Kopf — sonst verrutscht die Spalte.
    for (const b of bloecke) {
      if (b.art !== "tabelle" || b.kopf.length === 0) continue;
      for (const z of b.zeilen) assert.equal(z.length, b.kopf.length, `${datei}: Zeile "${nurText(z[0])}" hat ${z.length} statt ${b.kopf.length} Zellen`);
    }
  }
});
