// Der Markdown-Leser fuer /framework — geprueft an genau den Formen, die
// in den beiden Referenzdokumenten vorkommen, plus den Fallen, die ein
// Trainingsdokument stellt ("3 * 4 Runden" ist kein Kursiv-Marker).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inline, nurText, parseMarkdown, zielErlaubt } from "../lib/markdownLeicht.ts";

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

// ── Ueberschriften-Ebenen und Links ───────────────────────────────────────
// Nachtraeglich dazugekommen fuer die oeffentliche Startseite. Der Renderer
// kannte vorher nur "### " und keine Links; eine "## Ueberschrift" verschmolz
// still mit dem folgenden Absatz zu EINEM Satz.

test("die Rautenzahl bestimmt die Ebene, ab vier faellt sie auf h3 zusammen", () => {
  assert.deepEqual(parseMarkdown("# Eins").map((b) => b.art), ["h1"]);
  assert.deepEqual(parseMarkdown("## Zwei").map((b) => b.art), ["h2"]);
  assert.deepEqual(parseMarkdown("### Drei").map((b) => b.art), ["h3"]);
  assert.deepEqual(parseMarkdown("#### Vier").map((b) => b.art), ["h3"]);
  assert.deepEqual(parseMarkdown("###### Sechs").map((b) => b.art), ["h3"]);
});

test("eine Ueberschrift verklebt nicht mehr mit dem Absatz darunter", () => {
  const b = parseMarkdown("## Was es tut\nEin Satz danach.");
  assert.deepEqual(b.map((x) => x.art), ["h2", "p"]);
  assert.equal(nurText(b[0].inhalt), "Was es tut");
  assert.equal(nurText(b[1].inhalt), "Ein Satz danach.");
});

test("Link mit erlaubtem Ziel wird ein Link", () => {
  assert.deepEqual(inline("Jetzt [starten](/login) los."), [
    { art: "text", text: "Jetzt " },
    { art: "link", text: "starten", ziel: "/login" },
    { art: "text", text: " los." },
  ]);
  assert.deepEqual(inline("[Zugang](mailto:a@b.ch)"), [{ art: "link", text: "Zugang", ziel: "mailto:a@b.ch" }]);
  assert.deepEqual(inline("[Strava](https://strava.com)"), [{ art: "link", text: "Strava", ziel: "https://strava.com" }]);
  assert.deepEqual(inline("[hoch](#oben)"), [{ art: "link", text: "hoch", ziel: "#oben" }]);
});

test("ein unerlaubtes Ziel bleibt SICHTBAR stehen statt still zu Text zu werden", () => {
  // Der ganze Ausdruck muss lesbar bleiben — wer so etwas in die Datei
  // schreibt, soll es auf der Seite sehen.
  for (const roh of [
    "[klick](javascript:alert(1))",
    "[x](data:text/html,<script>)",
    "[x](//fremde.example)",
    "[x](/\\fremde.example)",
    "[x](http://ungesichert.example)",
    "[x](vbscript:msgbox)",
  ]) {
    const teile = inline(roh);
    assert.ok(!teile.some((t) => t.art === "link"), `${roh}: wurde faelschlich ein Link`);
    assert.equal(teile.map((t) => t.text).join(""), roh, `${roh}: Text ging verloren`);
  }
});

test("zielErlaubt laesst nur die vier vorgesehenen Formen durch", () => {
  for (const gut of ["/", "/login", "/a/b?c=1", "#oben", "https://a.ch", "HTTPS://A.CH", "mailto:a@b.ch"]) {
    assert.ok(zielErlaubt(gut), `${gut} sollte erlaubt sein`);
  }
  for (const boese of ["javascript:alert(1)", "JaVaScRiPt:x", "data:text/html,x", "vbscript:x", "file:///etc/passwd", "//host", "/\\host", "http://a.ch", "a.ch", ""]) {
    assert.ok(!zielErlaubt(boese), `${boese} haette abgelehnt werden muessen`);
  }
});

test("Code schlaegt Link: eine Linkschreibweise in Backticks bleibt Code", () => {
  assert.deepEqual(inline("`[a](/b)`"), [{ art: "code", text: "[a](/b)" }]);
});

test("REGRESSION /framework: die gerenderten Abschnitte erzeugen keine h1 und keine h2", async () => {
  // Geprueft wird GENAU das, was die Seite rendert: die Abschnitte aus
  // frameworkDoc, jeweils ohne ihre eigene "## N. Titel"-Zeile
  // (app/framework/page.tsx). Der Vorspann des Dokuments (Titelzeile,
  // Vorwort) gehoert bewusst NICHT dazu — er wird nie gerendert. Ein Test,
  // der das Dokument selbst zerlegt, misst deshalb das Falsche und schlaegt
  // an einer Stelle an, die kein Besucher je sieht.
  const { frameworkSections, athletinnenSections } = await import("../lib/frameworkDoc.ts");
  for (const [datei, abschnitte] of [
    ["TRAININGSWISSENSCHAFT.md", frameworkSections()],
    ["TRAININGSWISSENSCHAFT-ATHLETINNEN.md", athletinnenSections()],
  ]) {
    assert.ok(abschnitte.length > 0, `${datei}: keine Abschnitte`);
    for (const s of abschnitte) {
      const arten = parseMarkdown(s.inhalt.replace(/^\s*##\s.*\n/, "").trim()).map((b) => b.art);
      const neu = arten.filter((a) => a === "h1" || a === "h2");
      assert.deepEqual(neu, [], `${datei} Abschnitt ${s.nummer}: unerwartet ${neu.join(",")}`);
    }
  }
});
