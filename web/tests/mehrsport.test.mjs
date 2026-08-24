// Abschnitt 4.1 (Fassung v5) — R-41 und R-43.
//
// Der Kern des Abschnitts in einem Satz: die Sport-Cocktails definieren HIT
// und LIT PRO SPORTART, und fuer einen Mehrsport-Athleten fehlte die Regel,
// die verhindert, dass mehrere Disziplinen in derselben Woche gleichzeitig auf
// HIT stehen. Ein HIT-Reiz belastet systemisch, unabhaengig von der
// Muskelgruppe — "Rad-Schwelle" ist muskuloskelettal schonender als
// "Lauf-Schwelle", systemisch aber genauso fordernd.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  disziplinenVon,
  istMehrsport,
  kontingent,
  mehrsportRegeln,
  pruefeMehrsportWoche,
} from "../lib/mehrsport.ts";

const tag = (date, sessionTyp, watchSport, title = "Einheit") => ({ date, title, sessionTyp, watchSport });

test("wer gilt als Mehrsport-Athlet", async (t) => {
  await t.test("Triathlon IMMER — er ist drei Disziplinen", () => {
    assert.equal(istMehrsport("triathlon", []), true);
    assert.deepEqual(disziplinenVon("triathlon", []), ["running", "cycling", "swimming"]);
  });

  await t.test("Hybrid ueber die Zweitsportarten", () => {
    assert.equal(istMehrsport("laufsport", ["radsport"]), true);
    assert.deepEqual(disziplinenVon("laufsport", ["radsport"]), ["running", "cycling"]);
  });

  await t.test("eine Sportart ist kein Mehrsport (Regression)", () => {
    assert.equal(istMehrsport("laufsport", []), false);
    assert.equal(mehrsportRegeln({ sport: "laufsport", level: "amateur", disziplinen: ["running"], mehrsport: false, blockwoche: false }), "");
  });

  await t.test("Fussball + Kraft zaehlt als Mehrsport, auch ohne Uhr-Disziplin", () => {
    // Die Koordinationsregel gilt trotzdem — nur die Erhaltungsdosis-Pruefung
    // braucht die Abbildung auf eine Uhr-Disziplin.
    assert.equal(istMehrsport("fussball", ["fitness"]), true);
    assert.deepEqual(disziplinenVon("fussball", ["fitness"]), []);
  });
});

test("R-41: das Kontingent gilt fuer die SUMME", async (t) => {
  const basis = { sport: "laufsport", level: "amateur", mehrsport: true, disziplinen: ["running", "cycling"] };

  await t.test("in einer LIT-Woche traegt der Plan EINE harte Einheit", () => {
    assert.equal(kontingent("amateur", false), 1);
    assert.equal(kontingent("amateur", true), 3);
  });

  await t.test("Einsteiger sind gedeckelt, auch in einer formalen Blockwoche (R-03)", () => {
    assert.equal(kontingent("einsteiger", true), 1);
  });

  // DIE ZAEHLUNG SELBST LIEGT NICHT MEHR HIER, sondern in
  // pruefeQualitaetsreize (lib/planSanity.ts) — dort gilt sie seit R-51 fuer
  // ALLE Athleten, nicht nur fuer Mehrsport.
  //
  // Der Grund war ein WIDERSPRUCH in Produktion: fuer dasselbe Konto und
  // dieselbe Woche meldete diese Datei "2 harte Einheiten, die Woche traegt 1",
  // waehrend /plan gar nichts zeigte. Ursache: zwei verschiedene Ausnahmen
  // fuer denselben Wettkampf — hier faellt er nur aus der ZAEHLUNG, dort wird
  // die Wettkampfwoche GANZ uebersprungen. Eine Regel, zwei Urteile.
  await t.test("die Ueberschreitung meldet diese Datei nicht mehr", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-20", "hit", "running"), tag("2026-08-22", "z1z2", "cycling")],
      { ...basis, blockwoche: false },
    );
    assert.equal(b.filter((x) => /Kontingent/.test(x.text)).length, 0, JSON.stringify(b));
  });

  await t.test("aber die Zahl steht weiter im Kontext, damit der Coach sie beim Planen kennt", () => {
    assert.match(mehrsportRegeln({ ...basis, blockwoche: false }), /Kontingent harte Einheiten: 1/);
    assert.match(mehrsportRegeln({ ...basis, blockwoche: true }), /Kontingent harte Einheiten: 3/);
  });

  await t.test("Kraft zaehlt NICHT ins Kontingent", () => {
    // Woertlich: Kraft zaehlt "ueber ihre TSS-Naeherung mit in die GESAMTLAST,
    // nicht separat" — also nicht in die Zaehlung der Qualitaets-Slots.
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-18", "kraft", "strength"), tag("2026-08-20", "kraft", "strength"), tag("2026-08-22", "z1z2", "cycling")],
      { ...basis, blockwoche: false },
    );
    assert.equal(b.filter((x) => /Kontingent/.test(x.text)).length, 0, JSON.stringify(b));
  });

  await t.test("ein Wettkampf zaehlt auch nicht mit", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-23", "wettkampf", "running"), tag("2026-08-20", "z1z2", "cycling")],
      { ...basis, blockwoche: false },
    );
    assert.equal(b.filter((x) => /Kontingent/.test(x.text)).length, 0, JSON.stringify(b));
  });
});

test("R-41: nur EINE fuehrende Disziplin — ausser bei Triathlon", async (t) => {
  const zweiDisziplinenHart = [
    tag("2026-08-17", "schwelle", "running"),
    tag("2026-08-20", "hit", "cycling"),
    tag("2026-08-22", "z1z2", "running"),
  ];

  await t.test("Hybrid: harte Einheiten in zwei Disziplinen schlagen an", () => {
    const b = pruefeMehrsportWoche(zweiDisziplinenHart, {
      sport: "laufsport",
      level: "amateur",
      blockwoche: true,
      mehrsport: true,
      disziplinen: ["running", "cycling"],
    });
    const d = b.filter((x) => /Disziplinen gleichzeitig/.test(x.text));
    assert.equal(d.length, 1, JSON.stringify(b));
    assert.match(d[0].text, /running, cycling/);
  });

  await t.test("Triathlon ist die Ausnahme — verteilen ist dort richtig", () => {
    const b = pruefeMehrsportWoche(zweiDisziplinenHart, {
      sport: "triathlon",
      level: "amateur",
      blockwoche: true,
      mehrsport: true,
      disziplinen: ["running", "cycling", "swimming"],
    });
    assert.equal(b.filter((x) => /Disziplinen gleichzeitig/.test(x.text)).length, 0, JSON.stringify(b));
  });

  await t.test("beide harten Einheiten in DERSELBEN Disziplin sind in Ordnung", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-20", "hit", "running"), tag("2026-08-22", "z1z2", "cycling")],
      { sport: "laufsport", level: "amateur", blockwoche: true, mehrsport: true, disziplinen: ["running", "cycling"] },
    );
    assert.equal(b.filter((x) => /Disziplinen gleichzeitig/.test(x.text)).length, 0, JSON.stringify(b));
  });
});

test("R-43-Leitplanke: keine Disziplin faellt ganz weg", async (t) => {
  await t.test("fehlt eine Disziplin komplett, ist das ein Hinweis", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-20", "z1z2", "running")],
      { sport: "laufsport", level: "amateur", blockwoche: false, mehrsport: true, disziplinen: ["running", "cycling"] },
    );
    const e = b.filter((x) => x.regel === "R-43");
    assert.equal(e.length, 1, JSON.stringify(b));
    assert.match(e[0].text, /cycling/);
    assert.equal(e[0].stufe, "hinweis");
  });

  await t.test("Erhaltungsdosis erfuellt: eine lockere Einheit reicht", () => {
    const b = pruefeMehrsportWoche(
      [tag("2026-08-17", "schwelle", "running"), tag("2026-08-20", "z1z2", "cycling")],
      { sport: "laufsport", level: "amateur", blockwoche: false, mehrsport: true, disziplinen: ["running", "cycling"] },
    );
    assert.equal(b.filter((x) => x.regel === "R-43").length, 0, JSON.stringify(b));
  });

  await t.test("eine LEERE Woche loest nichts aus", () => {
    // Ferien, Krankheit, Saisonpause — daraus "du vernachlaessigst das Rad" zu
    // machen waere eine Unterstellung.
    const b = pruefeMehrsportWoche([], {
      sport: "laufsport",
      level: "amateur",
      blockwoche: false,
      mehrsport: true,
      disziplinen: ["running", "cycling"],
    });
    assert.equal(b.length, 0);
  });
});

test("der Regelblock fuer den Prompt", async (t) => {
  await t.test("Hybrid bekommt die Ein-Disziplin-Regel", () => {
    const r = mehrsportRegeln({ sport: "laufsport", level: "amateur", disziplinen: ["running", "cycling"], mehrsport: true, blockwoche: false });
    assert.match(r, /Nur EINE Disziplin/);
    assert.match(r, /R-41/);
    assert.match(r, /LIMITER/);
  });

  await t.test("Triathlon bekommt stattdessen den Verteilungs-Satz", () => {
    const r = mehrsportRegeln({ sport: "triathlon", level: "amateur", disziplinen: ["running", "cycling", "swimming"], mehrsport: true, blockwoche: false });
    assert.match(r, /Ausnahme von "eine fuehrende Disziplin"/);
    assert.doesNotMatch(r, /Nur EINE Disziplin traegt/);
  });

  await t.test("KEIN erfundener Limiter — nur die Regel und die Rueckfrage", () => {
    const r = mehrsportRegeln({ sport: "laufsport", level: "amateur", disziplinen: ["running", "cycling"], mehrsport: true, blockwoche: false });
    assert.match(r, /frag den Athleten/);
  });
});
