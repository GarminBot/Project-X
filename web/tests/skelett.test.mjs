// R-35 in der Fassung v5: das Skelett haelt JEDE wiederkehrende Vereinbarung.
//
// Der Praxisfall, um den es geht (woertlich aus dem Referenzdokument): "Ein
// einmalig vereinbarter woechentlicher Fixtermin (z. B. Social Ride) fiel nach
// einer Woche kommentarlos wieder weg." Die Ursache lag in rolleAusSessionTyp
// (lib/planEditTool.ts) — dort fehlte der Fall "fix", weshalb ein ausdruecklich
// als fremder Termin markierter Tag als "grundlage" gespeichert wurde. Nur
// "fix" wird von fehlenderFixTermin in jeder Folgewoche wieder eingesetzt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSkelett, normalisiereSkelett, verletztAusschluss, renderSkelett } from "../lib/skeleton.ts";
import { fehlenderFixTermin } from "../lib/planNormalize.ts";

test("ein einzelner wiederkehrender Termin ist eine vollwertige Vereinbarung", async (t) => {
  const s = normalisiereSkelett({
    eintraege: [{ tag: "Mi", rolle: "fix", sport: "cycling", hinweis: "Social Ride" }],
    gesetztAm: "2026-08-01T00:00:00Z",
    quelle: "chat",
  });

  await t.test("wird gespeichert, obwohl es nur EIN Tag ist", () => {
    assert.equal(s?.eintraege.length, 1);
    assert.equal(s?.eintraege[0].rolle, "fix");
    assert.equal(s?.eintraege[0].hinweis, "Social Ride");
  });

  await t.test("fehlt er in der Woche, wird er nachgetragen", () => {
    const fehlt = fehlenderFixTermin([{ title: "Grundlage 60 Min", detail: "locker" }], s, "Mi");
    assert.ok(fehlt, "der fehlende Termin wurde nicht erkannt");
    assert.match(fehlt.titel, /Social Ride/i);
  });

  await t.test("steht er drin, wird nichts nachgetragen", () => {
    assert.equal(fehlenderFixTermin([{ title: "Social Ride", detail: "", sessionTyp: "fix" }], s, "Mi"), null);
  });

  await t.test("ein Wettkampf an dem Tag ersetzt ihn", () => {
    assert.equal(fehlenderFixTermin([{ title: "Rennen", detail: "", sessionTyp: "wettkampf" }], s, "Mi"), null);
  });
});

test("Ausschlussregeln: freitags nie Schwelle", async (t) => {
  const s = mergeSkelett(null, [], [], { ausschluesse: [{ tag: "Fr", was: "intensitaet" }] });

  await t.test("ein Skelett NUR aus einem Ausschluss ist gültig", () => {
    assert.ok(s, "der Ausschluss allein hat kein Skelett ergeben");
    assert.equal(s.ausschluesse?.length, 1);
    assert.equal(s.eintraege.length, 0);
  });

  await t.test("eine harte Einheit am Freitag verstösst", () => {
    assert.equal(verletztAusschluss(s, "Fr", "schwelle"), true);
    assert.equal(verletztAusschluss(s, "Fr", "hit"), true);
  });

  await t.test("eine lockere Einheit am Freitag nicht", () => {
    assert.equal(verletztAusschluss(s, "Fr", "z1z2"), false);
    assert.equal(verletztAusschluss(s, "Fr", "kraft"), false);
    assert.equal(verletztAusschluss(s, "Fr", "ruhe"), false);
  });

  await t.test("ein WETTKAMPF ist ausgenommen — den hat der Athlet selbst gelegt", () => {
    assert.equal(verletztAusschluss(s, "Fr", "wettkampf"), false);
  });

  await t.test("ein anderer Tag ist unberührt", () => {
    assert.equal(verletztAusschluss(s, "Sa", "schwelle"), false);
  });

  await t.test("er steht im Kontext-Block, sonst weiss das Modell nichts davon", () => {
    assert.match(renderSkelett(s), /Ausgeschlossen: an Fr/);
  });
});

test("Teil-Änderungen verlieren nichts (Regression)", async (t) => {
  const eins = mergeSkelett(null, [{ tag: "Di", rolle: "schluessel" }]);
  const zwei = mergeSkelett(eins, [{ tag: "Sa", rolle: "grundlage" }]);

  await t.test("der erste Zug überlebt den zweiten", () => {
    assert.deepEqual(zwei?.eintraege.map((e) => e.tag).sort(), ["Di", "Sa"]);
  });

  await t.test("ein Ausschluss kommt dazu, ohne die Einträge zu verlieren", () => {
    const drei = mergeSkelett(zwei, [], [], { ausschluesse: [{ tag: "Fr", was: "intensitaet" }] });
    assert.equal(drei?.eintraege.length, 2);
    assert.equal(drei?.ausschluesse?.length, 1);
  });

  await t.test("und lässt sich einzeln wieder aufheben", () => {
    const mit = mergeSkelett(zwei, [], [], { ausschluesse: [{ tag: "Fr", was: "intensitaet" }] });
    const ohne = mergeSkelett(mit, [], [], { ausschluesseEntfernen: ["Fr"] });
    assert.equal(ohne?.ausschluesse, undefined);
    assert.equal(ohne?.eintraege.length, 2);
  });

  await t.test("derselbe Ausschluss zweimal ergibt einen", () => {
    const doppelt = mergeSkelett(null, [], [], {
      ausschluesse: [
        { tag: "Fr", was: "intensitaet" },
        { tag: "Fr", was: "intensitaet" },
      ],
    });
    assert.equal(doppelt?.ausschluesse?.length, 1);
  });
});

test("Müll in der Datenbank wirft nicht", () => {
  for (const roh of [null, 42, "x", {}, { eintraege: "nein" }, { eintraege: [], ausschluesse: "nein" }]) {
    assert.doesNotThrow(() => normalisiereSkelett(roh));
  }
  // Ein unbekannter Ausschluss-Typ wird verworfen, nicht uebernommen.
  const s = normalisiereSkelett({
    eintraege: [{ tag: "Mo", rolle: "ruhe" }],
    ausschluesse: [{ tag: "Fr", was: "irgendwas" }],
    gesetztAm: "2026-08-01T00:00:00Z",
    quelle: "chat",
  });
  assert.equal(s?.ausschluesse, undefined);
});

test("der Praxisfall selbst: welche Rolle bekommt ein wiederkehrender Termin?", async (t) => {
  const { rolleAusSessionTyp } = await import("../lib/skeleton.ts");

  await t.test("sessionTyp 'fix' ergibt die Rolle 'fix' — das war der Fehler", () => {
    assert.equal(rolleAusSessionTyp("fix", "Social Ride"), "fix");
    // Vor der Korrektur fiel dieser Fall durch bis zur Titel-Heuristik.
    assert.notEqual(rolleAusSessionTyp("fix", "Social Ride"), "grundlage");
  });

  await t.test("ein Termin mit anderen Leuten wird auch ohne sessionTyp erkannt", () => {
    for (const titel of ["Social Ride", "Lauftreff", "Vereinstraining", "Gruppenausfahrt", "Yoga-Kurs", "Stammtisch-Ride"]) {
      assert.equal(rolleAusSessionTyp(undefined, titel), "fix", titel);
    }
  });

  await t.test("normale Trainings bleiben, was sie sind (Regression)", () => {
    assert.equal(rolleAusSessionTyp("hit", "Intervalle"), "schluessel");
    assert.equal(rolleAusSessionTyp("schwelle", "Schwelle 4x8"), "schluessel");
    assert.equal(rolleAusSessionTyp("z1z2", "Grundlage"), "grundlage");
    assert.equal(rolleAusSessionTyp("kraft", "Athletik"), "athletik");
    assert.equal(rolleAusSessionTyp("ruhe", "Ruhetag"), "ruhe");
    assert.equal(rolleAusSessionTyp(undefined, "Longrun"), "grundlage");
  });
});
