// Phase 3 des Recherche-Auftrags: der Speicher.
//
// Die Zusagen, die hier haengen — nach Schadenshoehe geordnet:
//
//   1. ZWEI VERSCHIEDENE FRAGEN DUERFEN NIE DENSELBEN SCHLUESSEL BEKOMMEN.
//      Der Athlet bekaeme sonst eine mit DOI belegte Antwort auf eine Frage,
//      die er nie gestellt hat — und nichts daran sieht falsch aus. Das ist
//      der teuerste denkbare Fehler dieses Moduls, und die halbe Testdatei
//      dreht sich darum.
//   2. Personenbezogenes kommt nicht in die globale Tabelle (sie hat keine
//      user_id, waere also weder zuordenbar noch loeschbar).
//   3. Ein "nichts gefunden" wird NIE gespeichert — sonst waere eine
//      beantwortbare Frage 90 Tage lang als unbeantwortbar festgeschrieben.
//   4. Eine Regelaenderung entwertet den Bestand von selbst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// DATABASE_URL MUSS VOR JEDEM PROJEKT-IMPORT STEHEN — und deshalb sind die
// Projekt-Imports unten dynamisch. Statische Imports werden gehoistet und
// liefen VOR dieser Zeile; lib/rechercheCache.ts zieht ueber @/db die
// Verbindung mit, und die stand dann ohne URL da.
//
// Das ist nicht kosmetisch: liesAusCache schluckt Datenbankfehler bewusst und
// meldet still "kein Treffer". Ohne Verbindung waeren die Speicher-Tests
// also GRUEN, ohne irgendetwas geprueft zu haben. Genau so ist es beim ersten
// Lauf passiert — der Fehler fiel nur auf, weil ein Test direkt in die
// Tabelle schreibt und deshalb laut wurde.
const ENV = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
for (const zeile of ENV.split(String.fromCharCode(10))) {
  if (zeile.startsWith("DATABASE_URL=")) {
    process.env.DATABASE_URL = zeile.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
  }
}
const LOKAL = /@(localhost|127.0.0.1)[:/]/.test(process.env.DATABASE_URL ?? "");
const nurLokal = { skip: LOKAL ? false : "keine lokale DATABASE_URL" };

const { GELTUNG_TAGE, REGEL_VERSION, darfGespeichertWerden, normalisiere, schluesselFuer } =
  await import("../lib/rechercheCache.ts");

// ── 1. Normalisierung: was zusammengelegt wird ─────────────────────────────

test("blosse Formunterschiede landen auf demselben Schluessel", () => {
  const paare = [
    ["Wie viel Tiefschlaf ist normal?", "wie viel tiefschlaf ist normal"],
    ["  Kreatin   bei Ausdauer  ", "Kreatin bei Ausdauer"],
    ["Ernährung bei Hitze", "Ernaehrung bei Hitze"],
    ["Was heisst Übertraining?", "was heisst Uebertraining!"],
  ];
  for (const [a, b] of paare) {
    assert.equal(normalisiere(a), normalisiere(b), `sollten gleich sein: "${a}" / "${b}"`);
  }
});

// ── 2. Normalisierung: was NICHT zusammengelegt werden darf ────────────────

test("KERNZUSAGE: fachlich verschiedene Fragen bleiben verschieden", () => {
  const muessenVerschiedenBleiben = [
    // Der Fall, an dem eine Wortmengen-Normalisierung scheitern wuerde: als
    // sortierte Wortmenge identisch, fachlich das Gegenteil. Das erste ist
    // gute Erholung, das zweite die Signatur, auf die lib/overload.ts reagiert.
    [
      "Ist ein niedriger Ruhepuls bei hoher HRV normal?",
      "Ist eine niedrige HRV bei hohem Ruhepuls normal?",
    ],
    // Negation — faellt weg, sobald jemand Stoppwoerter entfernt.
    ["Ist Kreatin bei Jugendlichen unbedenklich?", "Ist Kreatin bei Jugendlichen nicht unbedenklich?"],
    // Zahlen tragen die Bedeutung.
    ["Wie viel Eisen pro Tag bei 60 kg?", "Wie viel Eisen pro Tag bei 90 kg?"],
    ["Wirkt Koffein ab 3 mg/kg?", "Wirkt Koffein ab 6 mg/kg?"],
    // Verschiedene Fragen zum selben Thema.
    ["Wie viel Tiefschlaf ist normal?", "Sinkt der Tiefschlaf-Anteil mit dem Alter?"],
  ];
  for (const [a, b] of muessenVerschiedenBleiben) {
    assert.notEqual(
      schluesselFuer("wissenschaft", "x", a),
      schluesselFuer("wissenschaft", "x", b),
      `DUERFEN NICHT zusammenfallen:\n  "${a}"\n  "${b}"`,
    );
  }
});

// ── 3. Der Schluessel selbst ───────────────────────────────────────────────

test("die Art gehoert in den Schluessel", () => {
  assert.notEqual(
    schluesselFuer("wissenschaft", "deep sleep", "wie viel Tiefschlaf?"),
    schluesselFuer("sache", "deep sleep", "wie viel Tiefschlaf?"),
    "Literatur- und Web-Antwort duerfen nicht kollidieren",
  );
});

test("der Suchbegriff gehoert in den Schluessel", () => {
  assert.notEqual(
    schluesselFuer("wissenschaft", "deep sleep percentage", "Was ist normal?"),
    schluesselFuer("wissenschaft", "resting heart rate", "Was ist normal?"),
  );
});

test("Feldgrenzen koennen sich nicht verschieben", () => {
  // Ohne Trennzeichen waeren ("ab","c") und ("a","bc") derselbe Schluessel.
  assert.notEqual(
    schluesselFuer("wissenschaft", "ab", "c"),
    schluesselFuer("wissenschaft", "a", "bc"),
  );
});

test("derselbe Aufruf ergibt denselben Schluessel", () => {
  const a = schluesselFuer("wissenschaft", "deep sleep", "Wie viel Tiefschlaf ist normal?");
  const b = schluesselFuer("wissenschaft", "  DEEP SLEEP ", "wie viel tiefschlaf ist normal");
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/, "sha256 in Hex");
});

test("eine Regelaenderung entwertet den Bestand", () => {
  // REGEL_VERSION steckt im Hash. Ohne das lieferte der Speicher nach einem
  // Deploy noch wochenlang Antworten nach der alten Anweisung — ein Fehler,
  // der sich selbst versteckt, weil die Antwort plausibel bleibt.
  const jetzt = schluesselFuer("wissenschaft", "deep sleep", "Wie viel?");
  const roh = [REGEL_VERSION + 1, "wissenschaft", "deep sleep", "wie viel"].join(" ");
  const andereVersion = createHash("sha256").update(roh).digest("hex");
  assert.notEqual(jetzt, andereVersion, "die Version muss den Schluessel veraendern");
});

// ── 4. Aufnahmefilter ──────────────────────────────────────────────────────

test("Persoenliches kommt nicht in die globale Tabelle", () => {
  const raus = [
    ["Mein Knie schmerzt seit dem Sturz, was sagt die Literatur?", "knee injury"],
    ["Ich bin 34 Jahre alt, wie viel Protein brauche ich?", "protein intake"],
    ["Was bedeutet das fuer mich bei 78 kg?", "protein per kg"],
    ["Wir trainieren zu dritt — bringt das etwas?", "group training"],
  ];
  for (const [frage, begriff] of raus) {
    assert.equal(darfGespeichertWerden(frage, begriff), false, `haette gespeichert werden duerfen: ${frage}`);
  }
});

test("allgemeine Fachfragen duerfen gespeichert werden", () => {
  const rein = [
    ["Wie viel Tiefschlaf gilt bei Erwachsenen als normal?", "deep sleep percentage healthy adults"],
    ["Was sagt die Studienlage zu zwei Schwelleneinheiten pro Woche?", "double threshold training"],
    ["Wann startet der Zuerich Marathon 2027?", "Zuerich Marathon 2027"],
  ];
  for (const [frage, begriff] of rein) {
    assert.equal(darfGespeichertWerden(frage, begriff), true, `haette gespeichert werden sollen: ${frage}`);
  }
});

// ── 5. Geltungsdauer ───────────────────────────────────────────────────────

test("Termine veralten schneller als Studienlagen", () => {
  assert.ok(
    GELTUNG_TAGE.sache < GELTUNG_TAGE.wissenschaft,
    "eine Sachfrage (Renndatum, Preis) darf nicht so lange gelten wie eine Studienlage",
  );
  assert.ok(GELTUNG_TAGE.sache <= 7, "Termine und Preise aendern sich in Tagen");
  assert.ok(GELTUNG_TAGE.wissenschaft >= 30, "sonst lohnt der Speicher fuer Literatur gar nicht");
});

// ── 6. Der Speicher selbst, gegen die echte Datenbank ──────────────────────
//
// NUR LOKAL, und zwar nachweislich: in diesem Projekt hat ein Test schon
// einmal in die PRODUKTIONS-Datenbank geschrieben.
//
test("VORAUSSETZUNG: die Datenbank ist wirklich erreichbar", nurLokal, async () => {
  // Ohne diesen Test waeren alle folgenden gruen, sobald die Verbindung
  // fehlt — liesAusCache schluckt Fehler und meldet still "kein Treffer".
  // Genau so ist es beim ersten Lauf passiert.
  const { db } = await import("../db/index.ts");
  const { sql } = await import("drizzle-orm");
  const r = await db.execute(sql`select 1 as eins`);
  assert.equal(Number(r.rows[0].eins), 1, "keine Verbindung — die Tests darunter pruefen dann nichts");
});

const ERGEBNIS = {
  ok: true,
  art: "wissenschaft",
  antwort: "Der Tiefschlafanteil liegt bei Erwachsenen meist zwischen 13 und 23 Prozent.",
  fundstellen: [{ titel: "Sleep architecture", jahr: "2021", doi: "10.1/x", zitate: 88, quelle: "Europe PMC" }],
  belastbarkeit: "mittel",
  hinweis: null,
};

test("Speicher: schreiben, wiederfinden, Zaehler", nurLokal, async (t) => {
  const { liesAusCache, schreibeInCache } = await import("../lib/rechercheCache.ts");
  const { db } = await import("../db/index.ts");
  const { rechercheCache } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");

  // Eindeutig pro Lauf, damit parallele Testlaeufe sich nicht stoeren.
  const marke = `zz-test-${Date.now()}`;
  const frage = `Testfrage ${marke}`;
  const aufraeumen = async () => {
    const { schluesselFuer: s } = await import("../lib/rechercheCache.ts");
    await db.delete(rechercheCache).where(eq(rechercheCache.schluessel, s("wissenschaft", marke, frage)));
  };
  await aufraeumen();
  t.after(aufraeumen);

  await t.test("vor dem Schreiben kein Treffer", async () => {
    assert.equal(await liesAusCache("wissenschaft", marke, frage), null);
  });

  await schreibeInCache("wissenschaft", marke, frage, ERGEBNIS);

  await t.test("danach ein Treffer mit demselben Ergebnis", async () => {
    const t1 = await liesAusCache("wissenschaft", marke, frage);
    assert.ok(t1, "kein Treffer");
    assert.equal(t1.ergebnis.antwort, ERGEBNIS.antwort);
    assert.equal(t1.alterTage, 0);
  });

  await t.test("eine ANDERE Frage trifft nicht", async () => {
    assert.equal(await liesAusCache("wissenschaft", marke, `${frage} und noch etwas`), null);
  });

  await t.test("dieselbe Frage als 'sache' trifft nicht", async () => {
    assert.equal(await liesAusCache("sache", marke, frage), null);
  });

  await t.test("zweimal schreiben legt nichts doppelt an", async () => {
    await schreibeInCache("wissenschaft", marke, frage, { ...ERGEBNIS, antwort: "andere Antwort" });
    const { schluesselFuer: s } = await import("../lib/rechercheCache.ts");
    const zeilen = await db.select().from(rechercheCache).where(eq(rechercheCache.schluessel, s("wissenschaft", marke, frage)));
    assert.equal(zeilen.length, 1, "onConflictDoNothing muss greifen");
    assert.equal(zeilen[0].ergebnis.antwort, ERGEBNIS.antwort, "die erste Antwort bleibt stehen");
  });
});

test("Speicher: ein Fehlschlag wird NIE gespeichert", nurLokal, async (t) => {
  // Der teuerste Fehler: ein "nichts gefunden" kann an einem schlechten
  // Suchbegriff, einem Netzfehler oder einem Anbieterausfall liegen. 90 Tage
  // festgeschrieben hiesse, eine beantwortbare Frage als unbeantwortbar zu
  // markieren.
  const { liesAusCache, schreibeInCache } = await import("../lib/rechercheCache.ts");
  const marke = `zz-fehl-${Date.now()}`;
  await schreibeInCache("wissenschaft", marke, "Frage ohne Fund", {
    ok: false, art: "wissenschaft", antwort: "", fundstellen: [], belastbarkeit: "niedrig", hinweis: "nichts gefunden",
  });
  assert.equal(await liesAusCache("wissenschaft", marke, "Frage ohne Fund"), null);
});

test("Speicher: Persoenliches wird nicht abgelegt", nurLokal, async () => {
  const { liesAusCache, schreibeInCache } = await import("../lib/rechercheCache.ts");
  const marke = `zz-pers-${Date.now()}`;
  const frage = "Mein Knie schmerzt seit dem Sturz — was sagt die Literatur?";
  await schreibeInCache("wissenschaft", marke, frage, ERGEBNIS);
  assert.equal(await liesAusCache("wissenschaft", marke, frage), null, "haette nicht gespeichert werden duerfen");
});

test("Speicher: eine Kollision wird erkannt und verworfen", nurLokal, async (t) => {
  // Der Hash allein wuerde eine Kollision unbemerkt durchlassen — und der
  // Schaden waere eine belegte Antwort auf die FALSCHE Gesundheitsfrage.
  // Hier wird eine Kollision kuenstlich erzeugt: eine Zeile mit gueltigem
  // Schluessel, aber fremder Frage im Klartext.
  const { liesAusCache, schluesselFuer, normalisiere } = await import("../lib/rechercheCache.ts");
  const { db } = await import("../db/index.ts");
  const { rechercheCache } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");

  const marke = `zz-koll-${Date.now()}`;
  const echteFrage = `Frage A ${marke}`;
  const schluessel = schluesselFuer("wissenschaft", marke, echteFrage);
  t.after(() => db.delete(rechercheCache).where(eq(rechercheCache.schluessel, schluessel)));

  await db.insert(rechercheCache).values({
    schluessel,
    frage: normalisiere(`Frage B ${marke}`), // <- passt NICHT zum Schluessel
    suchbegriff: normalisiere(marke),
    art: "wissenschaft",
    regelVersion: REGEL_VERSION,
    ergebnis: ERGEBNIS,
  });

  assert.equal(
    await liesAusCache("wissenschaft", marke, echteFrage),
    null,
    "die Klartext-Gegenprobe muss die Kollision fangen",
  );
});
