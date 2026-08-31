// Phase 4 des Recherche-Auftrags: die Bruecke von der Regel zur Evidenz.
//
// Der teuerste Fehler dieser Datei waere eine ERFUNDENE Quelle. Eine DOI im
// Coach-Kontext sieht immer glaubwuerdig aus, und der Athlet hat keine
// Moeglichkeit, sie zu pruefen. Alle zehn DOIs wurden bei der Recherche gegen
// Crossref geprueft; die Tests hier halten die Form fest, damit ein spaeterer
// Eintrag nicht ohne Pruefung dazukommt.
//
// Die zweite Zusage ist inhaltlich wichtiger: DIE GRENZE MUSS MITGEHEN. Eine
// Quelle, die nur das Thema beruehrt, als Beleg auszugeben waere schlimmer als
// gar keine Quelle — der Athlet hielte eine Konvention fuer ein Messergebnis.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EVIDENZ_HINWEIS,
  REGEL_BELEGE,
  belegFuer,
  renderBeleg,
  renderBelegListe,
} from "../lib/regelEvidenz.ts";
import { FRAMEWORK_TOOL, executeFrameworkTool } from "../lib/frameworkTool.ts";

test("jeder Beleg ist vollstaendig", () => {
  assert.ok(REGEL_BELEGE.length >= 10, "die zehn im Code wirkenden Regeln fehlen");
  for (const b of REGEL_BELEGE) {
    assert.match(b.regel, /^R-\d+$/, `ungueltige Regelnummer: ${b.regel}`);
    assert.ok(b.wofuer.length > 20, `${b.regel}: 'wofuer' zu duenn`);
    assert.ok(b.zeigt.length > 40, `${b.regel}: 'zeigt' zu duenn`);
    // Das wichtigste Feld: wo die Quelle die Regel NICHT deckt.
    assert.ok(b.grenze.length > 40, `${b.regel}: die GRENZE fehlt oder ist zu knapp`);
    assert.ok(["gut", "mittel", "duenn", "keine"].includes(b.beleglage), `${b.regel}: unbekannte Beleglage`);
  }
});

test("DOIs haben die richtige Form — oder es steht ausdruecklich keine da", () => {
  for (const b of REGEL_BELEGE) {
    if (b.doi === null) {
      assert.equal(b.beleglage, "keine", `${b.regel}: ohne DOI darf die Beleglage nicht besser als 'keine' sein`);
      continue;
    }
    // Eine DOI beginnt immer mit 10. und einem Registranten-Praefix.
    assert.match(b.doi, /^10\.\d{4,9}\/\S+$/, `${b.regel}: '${b.doi}' sieht nicht wie eine DOI aus`);
  }
});

test("eine Quelle ohne Beleg gibt es nicht", () => {
  for (const b of REGEL_BELEGE) {
    if (b.beleglage === "keine") continue;
    assert.ok(b.quelle.length > 20, `${b.regel}: Beleglage '${b.beleglage}' ohne Quellenangabe`);
    assert.match(b.quelle, /\(?\d{4}\)?/, `${b.regel}: der Quelle fehlt das Jahr`);
  }
});

test("die Beleglage wird ehrlich wiedergegeben, nicht geschoent", () => {
  const duenn = REGEL_BELEGE.find((b) => b.beleglage === "duenn");
  assert.ok(duenn, "kein einziger duenner Beleg — das waere nach der Recherche verdaechtig");
  const t = renderBeleg(duenn);
  assert.match(t, /duenn belegt/, "die Einstufung muss im Text stehen");
  assert.match(t, /die konkrete Schwelle steht dort nicht/);
  assert.match(t, /Wo es die Regel NICHT deckt/, "die Grenze muss mitgehen");
  assert.match(t, /ehrliche Konvention/, "der Auftrag zur Ehrlichkeit fehlt");
});

test("die Nachschlage-Funktion ist tolerant bei der Schreibweise", () => {
  assert.ok(belegFuer("R-14"));
  assert.ok(belegFuer("r-14"), "Kleinschreibung muss gehen");
  assert.ok(belegFuer("  R-14  "), "Leerzeichen muessen gehen");
  assert.equal(belegFuer("R-99"), undefined);
});

test("die Liste nennt jede Regel mit ihrer Beleglage", () => {
  const l = renderBelegListe();
  for (const b of REGEL_BELEGE) {
    assert.ok(l.includes(b.regel), `${b.regel} fehlt in der Liste`);
  }
  assert.match(l, /\(duenn\)/, "die Beleglage muss in der Uebersicht stehen");
});

test("der Prompt-Hinweis sagt die Gesamtlage, ohne sie zu beschoenigen", () => {
  assert.match(EVIDENZ_HINWEIS, /KONVENTION/);
  assert.match(EVIDENZ_HINWEIS, /drei werden von ihrer Quelle wirklich getragen, sieben nur im Thema/);
  // Und der Gegenpol: die Regeln gelten trotzdem.
  assert.match(EVIDENZ_HINWEIS, /Wende sie trotzdem an/);
  assert.match(EVIDENZ_HINWEIS, /consult_framework/, "der Weg zur Einzelquelle fehlt");
});

// ── Das Werkzeug ───────────────────────────────────────────────────────────

test("Weg 3: eine Regelnummer liefert die Quelle", async () => {
  const t = await executeFrameworkTool("egal", { regel: "R-14" });
  assert.match(t, /R-14/);
  assert.match(t, /10\.3389\/fphys\.2014\.00073/, "die DOI muss mitgehen");
  assert.match(t, /Wo es die Regel NICHT deckt/);
});

test("Weg 3: eine unbekannte Regel liefert die Liste statt eines Fehlers", async () => {
  const t = await executeFrameworkTool("egal", { regel: "R-99" });
  assert.match(t, /keine Quelle hinterlegt/);
  assert.match(t, /R-14/, "die Liste muss folgen, damit der Coach weiterkommt");
});

test("REGRESSION: die anderen beiden Wege funktionieren unveraendert", async () => {
  // Weg 1 — Abschnitt.
  const abschnitt = await executeFrameworkTool("egal", { abschnitt: 7 });
  assert.match(abschnitt, /Tapering/i);
  // Ohne alles — Inhaltsverzeichnis.
  const verzeichnis = await executeFrameworkTool("egal", {});
  assert.match(verzeichnis, /Kein Abschnitt angegeben/);
});

test("die Werkzeugbeschreibung nennt alle drei Wege", () => {
  const d = FRAMEWORK_TOOL.description;
  assert.match(d, /DREI Wege/);
  assert.match(d, /regel/, "Weg 3 fehlt in der Beschreibung");
  assert.ok(FRAMEWORK_TOOL.input_schema.properties.regel, "das Feld fehlt im Schema");
});
