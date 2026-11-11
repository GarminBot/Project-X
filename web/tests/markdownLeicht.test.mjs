// Der Markdown-Leser fuer /start und die Rechtstexte — geprueft an den
// Formen, die dort und in Trainingstexten vorkommen, plus den Fallen, die ein
// Trainingstext stellt ("3 * 4 Runden" ist kein Kursiv-Marker). Bis zum
// 13.10.2026 las er auch die Trainingsgrundlagen auf /framework; die sind
// seither intern (lib/internesWissen.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inline, nurText, parseMarkdown, zielErlaubt } from "../lib/markdownLeicht.ts";

/**
 * Ein Absatz, der mit EINEM nummerierten Titel in Fett beginnt, der mit Doppelpunkt
 * endet ("**1. Rennserien-Mikrozyklus (…):** Text", 16.4.11). Zwei solche Titel in
 * einem Absatz oder ein Titel ohne Doppelpunkt ("**1.** Erstens") sind eine
 * verschluckte Liste (Pruefer-Befund 11.11.2026: vorher galt jeder Absatz mit Fett vorn).
 */
const zwischentitel = (b) =>
  b.inhalt[0]?.art === "fett" &&
  /^\d+\. .+:$/.test(b.inhalt[0].text) &&
  b.inhalt.filter((x) => x.art === "fett" && /^\d+\. /.test(x.text)).length === 1;

test("der Zwischentitel ist eng: eine verschluckte Liste mit Fett vorn faellt weiter auf", () => {
  const [titel] = parseMarkdown("**1. Rennserien-Mikrozyklus (neu):** Eine Rennserie bedeutet **jede Woche** ein Rennen.");
  assert.equal(zwischentitel(titel), true);
  const [kurz] = parseMarkdown("**1.** Erstens\n**2.** Zweitens");
  assert.equal(zwischentitel(kurz), false, "Nummern ohne Titel sind eine Liste");
  const [zwei] = parseMarkdown("**1. Punkt A:** Text\n**2. Punkt B:** Text");
  assert.equal(zwischentitel(zwei), false, "zwei Titel in einem Absatz sind verschluckt");
});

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
    // Ein Absatz mit EINEM nummerierten Zwischentitel in Fett ("**1. Rennserien-Mikrozyklus:** …",
    // 16.4.11) ist gewollt, keine verschluckte Liste — nur genau diese Form (zwischentitel unten).
    const absaetze = bloecke.filter((b) => b.art === "p" && !zwischentitel(b)).map((b) => nurText(b.inhalt));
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

// --- Harte Zeilenumbrueche (seit 18.10.2026) -----------------------------
// Bis dahin lief die Anschrift im Impressum und in der Datenschutzerklaerung
// in EINER Zeile durch, weil ein Absatz seine Zeilen mit einem Leerzeichen
// verbindet. Jetzt bricht eine Zeile um, die mit einem Backslash endet (wie
// in CommonMark). Der Backslash wird hier zur Laufzeit gebaut: ein
// Escape im Quelltext ist genau die Stelle, an der so etwas still kippt.
const BS = String.fromCharCode(92);
const zeilen = (...z) => z.join(String.fromCharCode(10));

test("eine Zeile mit Backslash am Ende bricht um, die anderen fliessen weiter", () => {
  const [p] = parseMarkdown(zeilen(`**Firma**${BS}`, `Strasse 1${BS}`, "1234 Ort", "Schweiz"));
  assert.equal(p.art, "p");
  assert.deepEqual(p.inhalt, [
    { art: "fett", text: "Firma" },
    { art: "umbruch", text: " " },
    { art: "text", text: "Strasse 1" },
    { art: "umbruch", text: " " },
    { art: "text", text: "1234 Ort Schweiz" },
  ]);
  // nurText liest den Umbruch als Leerzeichen — wie vor dem 18.10.2026.
  assert.equal(nurText(p.inhalt), "Firma Strasse 1 1234 Ort Schweiz");
});

test("ohne Backslash bleibt alles beim Alten, und der Backslash der letzten Zeile bleibt stehen", () => {
  const [p] = parseMarkdown(zeilen("eins", "zwei"));
  assert.deepEqual(p.inhalt, [{ art: "text", text: "eins zwei" }]);
  const [q] = parseMarkdown(zeilen("eins", `zwei${BS}`));
  assert.deepEqual(q.inhalt, [{ art: "text", text: `eins zwei${BS}` }], "am Absatzende gibt es nichts umzubrechen");
  const [r] = parseMarkdown(`a ${BS} b`);
  assert.deepEqual(r.inhalt, [{ art: "text", text: `a ${BS} b` }], "ein Backslash mitten in der Zeile ist Text");
});

test("fett ueber den Umbruch hinweg bleibt fett, auf beiden Seiten", () => {
  const [p] = parseMarkdown(zeilen(`**Inhaber:${BS}`, "Name**"));
  assert.deepEqual(p.inhalt, [
    { art: "fett", text: "Inhaber:" },
    { art: "umbruch", text: " " },
    { art: "fett", text: "Name" },
  ]);
});

test("die Anschrift in Impressum und Datenschutz steht Zeile fuer Zeile", () => {
  const lies = (n) => readFileSync(new URL(`../content/${n}.md`, import.meta.url), "utf8");
  const anschrift = (n) => parseMarkdown(lies(n)).find((b) => b.art === "p" && nurText(b.inhalt).includes("Haltenstrasse 10"));
  const imp = anschrift("impressum");
  assert.ok(imp, "Impressum: kein Absatz mit der Anschrift");
  assert.equal(imp.inhalt.filter((t) => t.art === "umbruch").length, 5, "Firma, Rechtsform, Inhaber, Strasse, Ort, Land: sechs Zeilen");
  const ds = anschrift("datenschutz");
  assert.ok(ds, "Datenschutz: kein Absatz mit der Anschrift");
  assert.equal(ds.inhalt.filter((t) => t.art === "umbruch").length, 4, "Firma, Inhaber, Strasse, Ort, E-Mail: fuenf Zeilen");
});

test("die App zeigt die Anschrift mit <br> — Impressum und Datenschutz, gerendert", async () => {
  // Der Leser allein beweist nichts ueber die Darstellung: ohne den Zweig fuer
  // "umbruch" in components/framework/MarkdownLeicht.tsx stuende dort wieder
  // ein Leerzeichen. Gerendert unter tsx (tests/markdownLeichtRender.mjs).
  const { execFileSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const web = fileURLToPath(new URL("..", import.meta.url));
  const html = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/markdownLeichtRender.mjs"], { cwd: web, encoding: "utf8" }));
  const ohneSpan = (h) => h.split("<span>").join("").split("</span>").join("");
  assert.ok(ohneSpan(html.impressum).includes("Haltenstrasse 10<br/>5444 Künten<br/>Schweiz"), "Impressum: Strasse, Ort und Land nicht auf eigenen Zeilen");
  assert.ok(ohneSpan(html.datenschutz).includes("Haltenstrasse 10<br/>5444 Künten, Schweiz<br/>E-Mail:"), "Datenschutz: Anschrift nicht Zeile fuer Zeile");
});
