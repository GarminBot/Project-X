// Der Chat sah am 26.10.2026 bei Erich 17 von 46 Erinnerungen — und gerade
// die juengste Abmachung ("Di und Do Doppeltag, morgens Lauf, abends Kraft")
// nicht. Die Grenzen bei voller Tiefe stammten aus einer Messung vom August
// (4 bis 10 Eintraege), und der Satz fiel in keine harte Kategorie.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { selectRelevantMemory, kategorisiere } = await import("../lib/engines/memory.ts");
const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Gedaechtnis im Chat: bei voller Tiefe fehlt bei einem Konto wie Erichs nichts mehr", () => {
  // Die Grenzen werden aus lib/coach.ts gelesen, nicht abgeschrieben — sonst
  // pruefte der Test eine Zahl, die dort laengst anders steht.
  const coach = lies("../lib/coach.ts");
  const zahl = (name) => Number(new RegExp(`const ${name} = ([\\d_]+);`).exec(coach)[1].replace(/_/g, ""));
  const opts = {
    basisAnzahl: zahl("MEMORY_VOLL_BASIS"),
    trefferAnzahl: zahl("MEMORY_VOLL_TREFFER"),
    maxZeichen: zahl("MEMORY_VOLL_MAX_ZEICHEN"),
    budgetZeichen: zahl("MEMORY_VOLL_BUDGET"),
    jetzt: Date.parse("2026-10-26T00:00:00Z"),
  };
  // 46 Eintraege wie bei Erich: 44 verschiedene Notizen mit je ~300 Zeichen
  // (Koerperanalysen, Schwellen, Vorlieben) aus August bis Oktober, die zwei
  // Doppeltag-Abmachungen vom 22.10. dazwischen.
  // JEDE Notiz mit eigenen Woertern (ab 4 Zeichen): sonst fasst das
  // Entdoppeln sie zu einer zusammen, und der Test prueft die Grenze nicht —
  // genau so war er zuerst gebaut und blieb mit der alten Grenze gruen.
  const eigen = (i, k) => `merk${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}${"xyzw"[k]}`;
  const memory = [];
  for (let i = 0; i < 44; i++) {
    const tag = new Date(Date.UTC(2026, 7, 10 + i * 1.6)).toISOString().slice(0, 10);
    const inhalt = `Notiz ${eigen(i, 0)} ${eigen(i, 1)} ${eigen(i, 2)}: ${"Beobachtung mit eigenem Inhalt ".repeat(9)}${eigen(i, 3)}`;
    memory.push({ id: `n${i}`, source: i % 2 ? "coach-memo" : "chat", createdAt: new Date(`${tag}T08:00:00Z`), content: inhalt });
  }
  memory.push({ id: "doppel-1", source: "coach-memo", createdAt: new Date("2026-10-22T04:52:31Z"), content: "Feste Doppeltage-Abmachung (22.10.2026): Di und Do sind Doppeleinheiten — morgens Lauf (Di: Sub-Schwelle/Intervalle, Do: langer Grundlauf Z2), abends Kraft, mindestens 6 h Abstand." });
  memory.push({ id: "doppel-2", source: "coach-memo", createdAt: new Date("2026-10-22T04:53:39Z"), content: "Feste Doppeltag-Struktur Erich: Dienstag und Donnerstag sind Doppeltage — morgens der Lauf, abends Krafttraining (Maximalkraft), mindestens 6 Stunden Abstand dazwischen." });
  memory.sort((a, b) => b.createdAt - a.createdAt); // neueste zuerst, wie der Tresor liefert
  const sel = selectRelevantMemory(memory, "", opts);
  assert.ok(sel.eintraege.some((e) => e.id === "doppel-1") && sel.eintraege.some((e) => e.id === "doppel-2"), "die Doppeltag-Abmachung ist im Kontext");
  assert.equal(sel.entdoppelt, 0, "die Testdaten sind wirklich verschieden");
  assert.equal(sel.ausgewaehlt + sel.abgelaufen, sel.gesamt, "alles, was nicht ueberholt ist, geht mit");
});

test("Gedaechtnis: eine Wochenabmachung ist eine harte Kategorie, eine Sonntagsmessung nicht", () => {
  assert.equal(kategorisiere("Feste Doppeltage-Abmachung (22.10.2026): Di und Do sind Doppeleinheiten — morgens Lauf, abends Kraft"), "termin");
  assert.equal(kategorisiere("Mo und Fr Ruhetag"), "termin");
  assert.equal(kategorisiere("Keine Doppeleinheiten Dienstag bis Donnerstag, Ausnahme gekoppelte Einheiten am Dienstagnachmittag."), "termin");
  assert.notEqual(kategorisiere("Hume-Körperanalyse 25.10.2026 (Sonntagsmessung): Skelettmuskulatur 44.7 kg"), "termin");
});

test("Gedaechtnis: eine Daueraussage mit vergangenem Datum bleibt sichtbar — eine Episode nicht", async () => {
  const { pruefeEpisodisch } = await import("../lib/engines/episodisch.ts");
  const jetzt = Date.parse("2026-10-26T00:00:00Z");
  const am = new Date("2026-10-01T08:00:00Z");
  assert.equal(pruefeEpisodisch("Ab 01.10.2026 kein MX mehr, nur noch Rad.", "manual", am, jetzt).abgelaufen, false);
  assert.equal(pruefeEpisodisch("Erich meldet am 01.10.2026, dass der Social Ride (Mittwoch) nicht mehr stattfindet.", "chat", am, jetzt).abgelaufen, false);
  assert.equal(pruefeEpisodisch("Ferien in Bodrum vom 03.10. bis 10.10.2026, kein Rad mehr bis dahin.", "chat", am, jetzt).abgelaufen, true, "ein Ende macht es zur Episode");
  assert.equal(pruefeEpisodisch("Longrun am Sonntag 04.10. war hart, heute nicht mehr.", "chat", am, jetzt).abgelaufen, true, "relativ und datiert");
  assert.equal(pruefeEpisodisch("Der Longrun findet am Sonntag 04.10. statt.", "manual", am, jetzt).abgelaufen, true, "ohne Dauerwort wie bisher");
});

test("Gedaechtnis: das Entdoppeln unterscheidet Wochentage — 'Mi Ruhetag' geht nicht in 'So kein Ruhetag mehr' auf", () => {
  const jetzt = Date.parse("2026-10-26T00:00:00Z");
  const memory = [
    { id: "neu", source: "chat", createdAt: new Date("2026-10-26T08:00:00Z"), content: "So ist kein Ruhetag mehr." },
    { id: "alt", source: "manual", createdAt: new Date("2026-10-20T08:00:00Z"), content: "Mi Ruhetag" },
  ];
  const sel = selectRelevantMemory(memory, "", { jetzt, basisAnzahl: 200, budgetZeichen: 30_000 });
  assert.equal(sel.entdoppelt, 0);
  assert.deepEqual(sel.eintraege.map((e) => e.id).sort(), ["alt", "neu"]);
  // Wirklich Gleiches faellt weiter weg.
  const gleich = selectRelevantMemory(
    [
      { id: "neu", source: "chat", createdAt: new Date("2026-10-26T08:00:00Z"), content: "Mo und Fr Ruhetag, fest." },
      { id: "alt", source: "manual", createdAt: new Date("2026-10-20T08:00:00Z"), content: "Mo und Fr Ruhetag" },
    ],
    "",
    { jetzt, basisAnzahl: 200, budgetZeichen: 30_000 },
  );
  assert.equal(gleich.entdoppelt, 1);
});
