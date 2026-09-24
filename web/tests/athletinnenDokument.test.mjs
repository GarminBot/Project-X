// Das Athletinnen-Begleitdokument ist erreichbar — und kollidiert nicht mit
// dem Hauptdokument.
//
// ── DER FALLSTRICK, GEGEN DEN DIESER TEST GEBAUT IST ───────────────────────
//
// Beide Dokumente nummerieren ab 0, und mehrere Nummern kommen doppelt vor:
// 0 (Regel-Register / Vererbungsprinzip), 6 (RED-S / Energieverfuegbarkeit),
// 8 (Krafttraining / Hormonelle Verhuetung). splitSections schneidet hart auf
// "^## <n>." — waeren beide Dokumente aneinandergehaengt, wuerden diese
// Abschnitte zu je EINEM verschmelzen, und frameworkSection(6) gaebe je nach
// Reihenfolge das eine oder das andere zurueck. nutritionSections() haette
// das nicht gemeldet: .filter(Boolean) schluckt genau diese Sorte Fehler.
//
// Dieselbe Fehlerklasse hat im gelieferten Export uebrigens erneut
// zugeschlagen: dort FEHLT die Ueberschrift "## 6." des Hauptdokuments. Der
// letzte Test unten haelt fest, dass die Fassung im Repo sie hat.
import { test } from "node:test";
import assert from "node:assert/strict";

const {
  athletinnenSection,
  athletinnenSections,
  athletinnenRegelRegister,
  frameworkSection,
  frameworkSections,
  nutritionSections,
} = await import("../lib/frameworkDoc.ts");
const { executeFrameworkTool, FRAMEWORK_TOOL } = await import("../lib/frameworkTool.ts");

test("das Begleitdokument ist vollstaendig geladen", () => {
  const s = athletinnenSections();
  assert.equal(s.length, 13, "13 Abschnitte (0 bis 12) erwartet");
  assert.equal(athletinnenSection(0)?.titel.startsWith("Verhältnis zum Hauptframework"), true);
  assert.equal(athletinnenSection(10)?.titel.startsWith("Regel-Register-Ergänzung"), true);
});

test("alle 16 RF-Regeln stehen im Register", () => {
  const reg = athletinnenRegelRegister();
  for (let i = 1; i <= 16; i++) {
    const id = `RF-${String(i).padStart(2, "0")}`;
    assert.ok(reg.includes(id), `${id} fehlt im Regel-Register (Abschnitt 10)`);
  }
});

test("gleiche Nummer, zwei verschiedene Abschnitte — kein Verschmelzen", () => {
  // Das ist der Kern: 6 gibt es in beiden Dokumenten, mit verschiedenem Inhalt.
  const haupt6 = frameworkSection(6);
  const athl6 = athletinnenSection(6);
  assert.ok(haupt6 && athl6);
  assert.notEqual(haupt6.titel, athl6.titel);
  assert.ok(haupt6.titel.includes("Ernährungs-Screening"), haupt6.titel);
  assert.ok(athl6.titel.includes("Energieverfügbarkeit"), athl6.titel);
  // Und keiner der beiden traegt den Inhalt des anderen.
  assert.ok(!haupt6.inhalt.includes("RF-08"));
  assert.ok(!athl6.inhalt.includes("LEAM-Q"));
});

test("das Werkzeug liefert das richtige Dokument", async () => {
  const haupt = await executeFrameworkTool("x", { abschnitt: 6 });
  const athl = await executeFrameworkTool("x", { abschnitt: 6, dokument: "athletinnen" });
  assert.ok(haupt.includes("Ernährungs-Screening"));
  assert.ok(athl.includes("Energieverfügbarkeit"));
  assert.notEqual(haupt, athl);
  // Ohne Angabe gilt das Hauptdokument — die bestehenden Aufrufer aendern sich nicht.
  assert.equal(await executeFrameworkTool("x", { abschnitt: 6, dokument: "haupt" }), haupt);
});

test("ohne Abschnitt kommt das jeweilige Inhaltsverzeichnis", async () => {
  const ohne = await executeFrameworkTool("x", { dokument: "athletinnen" });
  assert.ok(ohne.includes("Kein Abschnitt angegeben"));
  assert.ok(ohne.includes("Hormonelle Verhütung"), "das Athletinnen-Verzeichnis fehlt");
  assert.ok(!ohne.includes("Sport-Cocktails"), "das Hauptverzeichnis gehoert hier nicht hin");
});

test("das zweite Inhaltsverzeichnis geht NICHT bei jeder Nachricht mit", () => {
  // Es steht in der Werkzeug-Beschreibung, und die liegt im gecachten Prefix
  // jedes Athleten — auch der maennlichen. Ein Satz ja, die Liste nein.
  const d = FRAMEWORK_TOOL.description;
  assert.ok(d.includes("athletinnen"), "der Hinweis auf das zweite Dokument fehlt");
  assert.ok(!d.includes("Hormonelle Verhütung"), "das Athletinnen-Verzeichnis steht im Prefix");
  assert.ok(!d.includes("Perimenopause und Menopause (Masters"), "Abschnittstitel im Prefix");
});

test("das Hauptdokument im Repo hat seine Ueberschrift '## 6.'", () => {
  // Im gelieferten Export fehlt sie. Ohne sie verliert nutritionSections()
  // den RED-S-Abschnitt still — und genau der ist die Grundlage von RF-08,
  // RF-09 und RF-12.
  assert.ok(frameworkSection(6), "Abschnitt 6 fehlt im Hauptdokument");
  assert.ok(nutritionSections().includes("RED-S"), "der RED-S-Abschnitt fehlt in nutritionSections()");
  // 0 bis 19: Abschnitt 19 (Gelaende) kam am 24.09.2026 dazu.
  assert.equal(frameworkSections().length, 20, "0 bis 19 erwartet");
});
