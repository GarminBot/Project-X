// Dokument A, Abschnitt 3: strukturierte Extraktion aus hochgeladenen Dokumenten.
//
// "Strukturierte Extraktion statt grober Zusammenfassung: Konkrete Zahlen
// (Testergebnisse, Zonen, PRs, Diagnosen mit Trainingsrelevanz) muessen
// extrahiert und mit den bestehenden Athletendaten abgeglichen werden."
//
// "Medizinische Inhalte: Aerztliche Einschraenkungen aus einem PDF sind BINDEND
// und uebersteuern jede Wissenschafts-Regel des Frameworks — Sicherheit vor
// Optimierung."
//
// VORHER: der Extraktionsaufruf hatte gar kein Schema und lieferte Fliesstext.
// Ein Testprotokoll mit LTHR 168 oder FTP 245 W landete nur als Prosa im
// Gedaechtnis; `hatSchwellenwerte` blieb false, und der Coach bekam die
// Anweisung "Keine Schwellenwerte hinterlegt — gib KEINE generische
// Prozent-Zone aus", obwohl der Athlet den Test gerade hochgeladen hatte.
//
// ZWEI SORTEN INHALT, ZWEI WEGE — die tragende Entscheidung dabei:
// Schwellenwerte werden NICHT automatisch uebernommen (sie entscheiden ueber
// jede Zone und die gesamte Trainingslast; ein stiller Schreibzugriff wuerde
// sie ohne Zustimmung verschieben), aerztliche Einschraenkungen dagegen gelten
// sofort und brauchen nur Sichtbarkeit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { vorschlagsText, arztText, arztBlock, QUELLE_ARZT, QUELLE_VORSCHLAG } from "../lib/dokumentWerte.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const ohneKommentare = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");

test("Testwerte werden als VORSCHLAG hinterlegt, nicht uebernommen", async (t) => {
  const t1 = vorschlagsText({ ftpWatts: 245, lthrRun: 168, quelleDatum: "2026-03-15" }, "Leistungstest.pdf");

  await t.test("die Zahlen stehen drin", () => {
    assert.match(t1, /FTP 245 W/);
    assert.match(t1, /Schwellenpuls Laufen 168 bpm/);
  });

  await t.test("und das Datum der Quelle", () => {
    // Dokument A: "bei Widerspruch hat die NEUERE, SPEZIFISCHERE Quelle Vorrang"
    assert.match(t1, /Stand 2026-03-15/);
  });

  await t.test("der Text sagt ausdruecklich, dass NICHTS uebernommen wurde", () => {
    assert.match(t1, /NOCH NICHT UEBERNOMMEN/);
    assert.match(t1, /update_performance_settings/);
  });

  await t.test("und verlangt die Rueckfrage nach dem Testprotokoll", () => {
    // Ohne Protokoll fehlt der Korrekturfaktor (Framework 3.2) — der Rohwert
    // eines 20-Minuten-Tests ist nicht die Schwelle.
    assert.match(t1, /Testprotokoll/);
  });

  await t.test("ohne verwertbare Zahl entsteht gar kein Eintrag", () => {
    assert.equal(vorschlagsText(undefined, "x.pdf"), "");
    assert.equal(vorschlagsText({}, "x.pdf"), "");
    assert.equal(vorschlagsText({ quelleDatum: "2026-01-01" }, "x.pdf"), "", "ein blosses Datum ist kein Wert");
  });
});

test("aerztliche Einschraenkungen gelten sofort", async (t) => {
  const werte = { aerztlicheEinschraenkungen: ["Keine Sprungbelastung fuer 6 Wochen", "Maximalpuls 150 nicht ueberschreiten"] };

  await t.test("beide werden woertlich uebernommen", () => {
    const s = arztText(werte, "Befund.pdf");
    assert.match(s, /Keine Sprungbelastung fuer 6 Wochen/);
    assert.match(s, /Maximalpuls 150 nicht ueberschreiten/);
  });

  await t.test("ohne Einschraenkung kein Eintrag", () => {
    assert.equal(arztText({ ftpWatts: 200 }, "x.pdf"), "");
    assert.equal(arztText(undefined, "x.pdf"), "");
  });
});

test("der Kontextblock ist unmissverstaendlich", async (t) => {
  const block = arztBlock([
    { content: "Aerztliche Einschraenkung aus Befund.pdf: Keine Sprungbelastung", source: QUELLE_ARZT },
    { content: "Irgendein Gedaechtnis-Eintrag", source: "chat" },
  ]);

  await t.test("nur Arzt-Eintraege landen darin", () => {
    assert.match(block, /Keine Sprungbelastung/);
    assert.doesNotMatch(block, /Irgendein Gedaechtnis/);
  });

  await t.test("er sagt, dass er ALLES uebersteuert", () => {
    assert.match(block, /übersteuern JEDE Regel/);
    assert.match(block, /Sicherheit vor Optimierung/);
  });

  await t.test("und was bei Unsicherheit gilt", () => {
    // "ohne Abwaegung" — im Zweifel NICHT planen, nicht abwaegen.
    assert.match(block, /plan sie NICHT und frag nach/);
  });

  await t.test("ohne Einschraenkung ist er leer", () => {
    assert.equal(arztBlock([{ content: "x", source: "chat" }]), "");
    assert.equal(arztBlock([]), "");
  });
});

test("der Block steht in BEIDEN Kontextmodi", () => {
  // Der Plan-Prompt erreicht den Chat nicht: `edit_planned_workouts` ist seit
  // Session 25 der Standardweg fuer Planaenderungen und laeuft mit compact.
  // Stuende der Block nur im vollen Kontext, koennte eine Einzeltag-Aenderung
  // im Gespraech die Einschraenkung ungehindert uebergehen.
  const s = ohneKommentare(lies("../lib/coach.ts"));
  const i = s.indexOf("arztBlock(memory)");
  assert.ok(i > 0, "der Block ist nicht eingehaengt");
  // Kein `compact ? "" :` unmittelbar davor.
  assert.doesNotMatch(s.slice(Math.max(0, i - 60), i), /compact \? "" :/, "der Block haengt am Kontextmodus");
});

test("die neuen Quellen verfallen nicht", async (t) => {
  const s = ohneKommentare(lies("../lib/engines/episodisch.ts"));

  await t.test("aerztliche Einschraenkungen", () => {
    // Eine bindende Aussage, die nach Tagen aus dem Kontext faellt, waere
    // schlimmer als gar keine — der Coach saehe sie einmal und plante danach
    // wieder dagegen.
    assert.match(s, /quelle === "arzt"/);
  });

  await t.test("und Testwert-Vorschlaege", () => {
    // Sie tragen fast immer ein Datum im Text ("Stand 2026-03-15"), auf das die
    // Kalenderdatums-Regel anschlaegt. Ein Testwert vom Maerz ist im August
    // aber immer noch der aktuellste — das Datum sagt, WANN gemessen wurde.
    assert.match(s, /quelle === "testwerte-vorschlag"/);
  });
});

test("alle drei Upload-Wege erfassen die Werte", async (t) => {
  for (const [name, pfad, muster] of [
    ["Wissens-Formular und Phasenplan", "../lib/actions.ts", /merkeDokumentWerte\(user\.sub, /],
    ["Chat-Anhang", "../app/api/coach/route.ts", /arztText\(result\.werte, pdf\.name\)/],
  ]) {
    await t.test(name, () => {
      assert.match(ohneKommentare(lies(pfad)), muster, `${pfad}: die Werte werden nicht erfasst`);
    });
  }

  await t.test("und im Formular an BEIDEN Stellen", () => {
    // Ein vierter Weg, der es vergisst, faellt niemandem auf — deshalb steht
    // die Logik in einem Helfer, aber jeder Aufrufer muss ihn rufen.
    const s = ohneKommentare(lies("../lib/actions.ts"));
    const treffer = s.match(/merkeDokumentWerte\(/g) ?? [];
    // Definition plus zwei Aufrufe.
    assert.ok(treffer.length >= 3, `nur ${treffer.length} Vorkommen — ein Upload-Weg fehlt`);
  });
});

test("die Extraktion erfindet keine Zahlen", async (t) => {
  const s = ohneKommentare(lies("../lib/trainingHistory.ts"));

  await t.test("unplausible Werte werden verworfen", () => {
    // Ein aus einem Scan falsch gelesenes "FTP 2450" soll gar nicht erst als
    // Vorschlag erscheinen.
    assert.match(s, /schwelleIstPlausibel\(feld, v\)/);
  });

  await t.test("das Gewicht hat eigene Grenzen", () => {
    assert.match(s, /gewichtKg >= 25 && w\.gewichtKg <= 250/);
  });

  await t.test("und ein kaputtes Datum wird nicht uebernommen", () => {
    assert.match(s, /\\d\{4\}-\\d\{2\}-\\d\{2\}/);
  });

  await t.test("faellt das JSON-Parsen aus, bleibt der Rohtext", () => {
    // Ein Dokument ohne extrahierte Zahlen ist immer noch besser als gar
    // keines — und genau so verhielt es sich vorher.
    assert.match(s, /nutze den Rohtext/);
  });
});
